/* Woo Brothers push: "a new app is out" notifications for woobrothers.my.

   - The site subscribes a phone with POST /subscribe {sub, lang} and removes it with
     POST /unsubscribe {endpoint}. A subscription is one KV key; everything needed to send
     to it lives in the key's metadata, so one KV list reads every subscriber at once.
   - Every 5 minutes the cron reads https://woobrothers.my/apps.json. An app id it has
     not seen before is announced to every subscriber, in the language they chose.
     The first run only records the ids that already exist, so nobody is sent the whole list.
   - Sending fans out: the subscriber list is split into small groups and each group is
     sent by its own invocation of this worker (a service binding to itself), all at the
     same time. Each invocation stays within the free plan's per-request limits, so 200
     people get the message within seconds, and thousands still get it in one round. */
import {buildPushPayload} from '@block65/webcrypto-web-push';

const SITE = 'https://woobrothers.my';
const APPS_URL = SITE + '/apps.json';
/* A group this small is sent directly; a bigger one is split again. Small enough that the
   encryption for one group stays well inside the free plan's CPU time per invocation. */
const LEAF = 5;
/* How many groups one invocation starts at once: under the free plan's 50 outgoing
   requests per invocation, with room for its own KV calls. */
const FANOUT = 40;
/* At most this many single "new app" messages per run; more becomes one summary. */
const MAX_SINGLE = 3;
const LANGS = ['zh', 'en', 'ms'];
/* Push services that browsers hand out today. Anything else is refused, so this worker
   cannot be used to send signed requests to arbitrary hosts. */
const PUSH_HOST = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const B64URL = /^[A-Za-z0-9_-]+=*$/;

const TEXT = {
  newApp: {zh: '新 App：', en: 'New app: ', ms: 'Aplikasi baharu: '},
  many: {
    zh: n => `${n} 个新 App`, en: n => `${n} new apps`, ms: n => `${n} aplikasi baharu`
  },
  manyBody: {
    zh: 'Woo Brothers 上架了新的免费 App，点这里看看。',
    en: 'New free apps are on Woo Brothers. Tap to have a look.',
    ms: 'Aplikasi percuma baharu di Woo Brothers. Ketik untuk melihat.'
  },
  testTitle: {zh: '测试通知', en: 'Test notification', ms: 'Pemberitahuan ujian'},
  testBody: {
    zh: '通知已开启。有新 App 时，你会收到这样的通知。',
    en: 'Notifications are on. You will get one like this when a new app comes out.',
    ms: 'Pemberitahuan dihidupkan. Anda akan menerima seperti ini apabila ada aplikasi baharu.'
  }
};

/* ---------- helpers ---------- */

const CJK = /[㐀-鿿豈-﫿]/;
/* The name the site shows in each language: Chinese shows the full bilingual name,
   English and Malay drop the Chinese part, and an app may give its own Malay name. */
function appName(app, lang){
  if(lang === 'zh') return app.name;
  if(app[lang] && app[lang].name) return app[lang].name;
  const kept = String(app.name).split(' · ').filter(s => !CJK.test(s)).join(' · ');
  return kept || app.name;
}
function tagline(app, lang){
  const t = (app[lang] && app[lang].tagline) || (app.en && app.en.tagline) || (app.zh && app.zh.tagline) || '';
  return t.length > 160 ? t.slice(0, 157) + '…' : t;
}

/* One message per language, as the phone will show it. */
function appMessages(app){
  const out = {};
  for(const l of LANGS) out[l] = {
    title: TEXT.newApp[l] + appName(app, l),
    body: tagline(app, l),
    url: `${SITE}/?from=push-${encodeURIComponent(app.id)}#app-${encodeURIComponent(app.id)}`,
    tag: 'wb-app-' + app.id
  };
  return out;
}
function summaryMessages(n){
  const out = {};
  for(const l of LANGS) out[l] = {title: TEXT.many[l](n), body: TEXT.manyBody[l], url: `${SITE}/?from=push-apps#apps`, tag: 'wb-apps'};
  return out;
}
function testMessages(){
  const out = {};
  for(const l of LANGS) out[l] = {title: TEXT.testTitle[l], body: TEXT.testBody[l], url: `${SITE}/?from=push-test`, tag: 'wb-test'};
  return out;
}

async function subId(endpoint){
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return [...h.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* Checks a subscription from the browser. Returns the stored form or null. */
function cleanSub(sub, lang){
  if(!sub || typeof sub !== 'object' || typeof sub.endpoint !== 'string' || sub.endpoint.length > 800) return null;
  let u;
  try{ u = new URL(sub.endpoint); }catch(e){ return null; }
  if(u.protocol !== 'https:' || !PUSH_HOST.test(u.hostname)) return null;
  const k = sub.keys || {};
  if(typeof k.p256dh !== 'string' || typeof k.auth !== 'string') return null;
  if(k.p256dh.length < 80 || k.p256dh.length > 100 || !B64URL.test(k.p256dh)) return null;
  if(k.auth.length < 16 || k.auth.length > 32 || !B64URL.test(k.auth)) return null;
  return {e: sub.endpoint, p: k.p256dh, a: k.auth, l: LANGS.includes(lang) ? lang : 'en'};
}

function cors(env, request){
  const allowed = String(env.ALLOW_ORIGINS || SITE).split(',').map(s => s.trim());
  const origin = request.headers.get('origin');
  return {
    'access-control-allow-origin': allowed.includes(origin) ? origin : allowed[0],
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin'
  };
}
const json = (status, body, headers) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json', ...(headers || {})}});

async function readJson(request, max){
  const text = await request.text();
  if(text.length > max) throw new Error('too big');
  return JSON.parse(text);
}

/* Constant-time comparison for the admin and internal keys. */
function sameKey(a, b){
  if(typeof a !== 'string' || typeof b !== 'string' || !b || a.length !== b.length) return false;
  let x = 0;
  for(let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
const bearer = request => (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');

/* ---------- subscribers ---------- */

async function allSubs(env){
  const subs = [];
  let cursor;
  do{
    const page = await env.KV.list({prefix: 'sub:', cursor});
    for(const k of page.keys) if(k.metadata && k.metadata.e) subs.push({id: k.name.slice(4), ...k.metadata});
    cursor = page.list_complete ? null : page.cursor;
  }while(cursor);
  return subs;
}

/* Subscribers matching optional filters {host, lang, id (start of the short id)}. */
function pick(subs, f){
  return subs.filter(s =>
    (!f.lang || s.l === f.lang) &&
    (!f.host || (() => { try{ return new URL(s.e).hostname === f.host; }catch(e){ return false; } })()) &&
    (!f.id || String(s.id).startsWith(String(f.id))));
}

/* ---------- sending ---------- */

/* The Topic header (a newer message with the same topic replaces one still waiting) must be at most
   32 characters of URL-safe base64. Apple also decodes it as base64 and refuses a length of 4n+1
   ("wb-app-durianleaf", 17 characters: BadWebPushTopic), so the tag is base64url-encoded instead:
   up to 24 bytes give at most 32 characters, always of a valid length. */
export function pushTopic(tag){
  const b = new TextEncoder().encode(String(tag)).slice(0, 24);
  let bin = ''; for(const x of b) bin += String.fromCharCode(x);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/* Sends one message to one subscriber. Returns {r: 'sent' | 'expired' (removed) | 'failed'}
   plus what the log keeps about it: the push service (h), language (l), a short id of the
   subscription (i), the push service's answer code (c) and, when it refused, its reason (w).
   `post` replaces fetch in tests; `dry` encrypts but does not send. */
async function sendOne(env, s, msg, opts){
  let host = '?';
  try{ host = new URL(s.e).hostname; }catch(e){}
  const out = (r, c, w) => ({r, h: host, l: s.l, i: String(s.id || '').slice(0, 6), c, ...(w ? {w} : {})});
  let built;
  try{
    built = await buildPushPayload(
      {data: msg, options: {ttl: 86400, urgency: 'high', topic: pushTopic(msg.tag)}},
      {endpoint: s.e, expirationTime: null, keys: {p256dh: s.p, auth: s.a}},
      {subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY}
    );
  }catch(e){
    console.log('encrypt error', e && e.name);
    return out('failed', 0, 'encrypt ' + (e && e.name));
  }
  if(opts.dry) return out('sent', 0, 'dry run');
  let res;
  try{
    res = await (opts.post || fetch)(s.e, {method: built.method, headers: built.headers, body: built.body, redirect: 'manual'});
  }catch(e){
    console.log('push error', e && e.name);
    return out('failed', 0, 'network ' + (e && e.name));
  }
  if(res.status === 404 || res.status === 410){
    if(s.id) await env.KV.delete('sub:' + s.id);
    return out('expired', res.status);
  }
  if(res.status >= 200 && res.status < 300) return out('sent', res.status);
  let why = '';
  try{ why = (await res.text()).slice(0, 120); }catch(e){}
  console.log('push rejected', res.status, why);
  return out('failed', res.status, why || 'refused');
}

/* Counts, plus one line per phone (d) for the log; d is capped so a big send stays small. */
const MAX_DETAIL = 300;
const add = (a, b) => ({sent: a.sent + b.sent, expired: a.expired + b.expired, failed: a.failed + b.failed,
  d: [...(a.d || []), ...(b.d || [])].slice(0, MAX_DETAIL)});
const ZERO = {sent: 0, expired: 0, failed: 0};
const counts = r => ({sent: r.sent, expired: r.expired, failed: r.failed});

/* ---------- log ----------
   The last LOG_KEEP sends are kept in KV under "log", newest first: when, what, how many
   phones, and each phone's result (push service, language, short id, answer code, reason).
   No addresses or keys are kept. Read it with POST /admin/log. */
const LOG_KEEP = 30;
async function writeLog(env, entry){
  try{
    const old = JSON.parse(await env.KV.get('log') || '[]');
    await env.KV.put('log', JSON.stringify([{at: new Date().toISOString(), ...entry}, ...old].slice(0, LOG_KEEP)));
  }catch(e){ console.log('log error', e && e.name); }
}

/* Sends `msgs` (one per language) to `subs`. A small group is sent here; a bigger one is
   split into up to FANOUT groups that are each sent by a new invocation at the same time. */
async function deliver(env, subs, msgs, opts){
  if(subs.length <= LEAF){
    const r = await Promise.all(subs.map(s => sendOne(env, s, msgs[s.l] || msgs.en, opts)));
    return r.reduce((t, x) => ({...t, [x.r]: t[x.r] + 1}), {...ZERO, d: r.slice(0, MAX_DETAIL)});
  }
  const groups = Math.min(FANOUT, Math.ceil(subs.length / LEAF));
  const size = Math.ceil(subs.length / groups);
  const parts = [];
  for(let i = 0; i < subs.length; i += size) parts.push(subs.slice(i, i + size));
  const results = await Promise.all(parts.map(async part => {
    try{
      const res = await (opts.self || env.SELF).fetch('https://self/deliver', {
        method: 'POST',
        headers: {'content-type': 'application/json', authorization: 'Bearer ' + env.INTERNAL_KEY},
        body: JSON.stringify({subs: part, msgs, dry: !!opts.dry})
      });
      if(!res.ok) return {...ZERO, failed: part.length, d: [{r: 'failed', h: 'group', c: res.status, w: part.length + ' phones'}]};
      return await res.json();
    }catch(e){
      return {...ZERO, failed: part.length, d: [{r: 'failed', h: 'group', c: 0, w: part.length + ' phones: ' + (e && e.name)}]};
    }
  }));
  return results.reduce(add, {...ZERO});
}

/* ---------- new apps ---------- */

async function checkNewApps(env, opts){
  const res = await (opts.getApps || (() => fetch(APPS_URL, {cf: {cacheTtl: 0}})))();
  if(!res.ok) return {skipped: 'apps.json ' + res.status};
  const apps = await res.json();
  if(!Array.isArray(apps)) return {skipped: 'apps.json is not a list'};
  const ids = apps.map(a => a && a.id).filter(id => typeof id === 'string');
  const knownRaw = await env.KV.get('known');
  if(knownRaw === null){
    await env.KV.put('known', JSON.stringify(ids));
    return {first: ids.length};
  }
  const known = new Set(JSON.parse(knownRaw));
  const added = apps.filter(a => a && typeof a.id === 'string' && !known.has(a.id));
  if(!added.length) return {fresh: 0};
  /* An app marked "notify": false in apps.json is recorded as known but not announced
     (Bryan decides for each new app whether a notification goes out). */
  const fresh = added.filter(a => a.notify !== false);
  /* Recorded before sending: a failed or repeated run must never announce the same app twice. */
  await env.KV.put('known', JSON.stringify([...new Set([...known, ...ids])]));
  if(!fresh.length){
    await writeLog(env, {kind: 'silent', apps: added.map(a => a.id)});
    return {fresh: 0, silent: added.map(a => a.id)};
  }
  const subs = await allSubs(env);
  const rounds = fresh.length > MAX_SINGLE ? [summaryMessages(fresh.length)] : fresh.map(appMessages);
  let total = {...ZERO};
  for(const msgs of rounds) total = add(total, await deliver(env, subs, msgs, opts));
  const result = {fresh: fresh.map(a => a.id), subscribers: subs.length, ...counts(total)};
  await writeLog(env, {kind: 'new app', apps: result.fresh, subscribers: subs.length, ...counts(total), phones: total.d});
  return result;
}

/* ---------- HTTP ---------- */

async function handle(request, env, opts = {}){
  const url = new URL(request.url);
  const h = cors(env, request);
  if(request.method === 'OPTIONS') return new Response(null, {status: 204, headers: h});
  if(request.method === 'GET' && url.pathname === '/') return json(200, {ok: true, publicKey: env.VAPID_PUBLIC_KEY}, h);
  if(request.method !== 'POST') return json(405, {error: 'method'}, h);

  try{
    if(url.pathname === '/subscribe'){
      const body = await readJson(request, 4096);
      const s = cleanSub(body.sub, body.lang);
      if(!s) return json(400, {error: 'subscription'}, h);
      const id = await subId(s.e);
      const isNew = (await env.KV.get('sub:' + id)) === null;
      await env.KV.put('sub:' + id, '1', {metadata: s});
      // Logged so a phone that just turned notifications on can be found (and tested) by its short id
      if(isNew) await writeLog(env, {kind: 'turned on', h: new URL(s.e).hostname, l: s.l, i: id.slice(0, 6)});
      return json(200, {ok: true}, h);
    }
    if(url.pathname === '/unsubscribe'){
      const body = await readJson(request, 4096);
      if(typeof body.endpoint !== 'string' || body.endpoint.length > 800) return json(400, {error: 'endpoint'}, h);
      const id = await subId(body.endpoint);
      if((await env.KV.get('sub:' + id)) !== null){
        await env.KV.delete('sub:' + id);
        await writeLog(env, {kind: 'turned off', i: id.slice(0, 6)});
      }
      return json(200, {ok: true}, h);
    }
    /* A phone that failed to turn notifications on reports why (step and error, no address or keys).
       At most one report per 2 minutes is written, so this cannot use up the day's KV writes. */
    if(url.pathname === '/client-error'){
      const body = await readJson(request, 1024);
      const last = Number(await env.KV.get('client-error-at')) || 0;
      if(Date.now() - last < 120000) return json(200, {ok: true, kept: false}, h);
      await env.KV.put('client-error-at', String(Date.now()));
      const t = (v, n) => String(v == null ? '' : v).slice(0, n);
      await writeLog(env, {kind: 'phone error', step: t(body.step, 20), name: t(body.name, 40), msg: t(body.msg, 120),
        ios: !!body.ios, home: !!body.home, perm: t(body.perm, 10)});
      return json(200, {ok: true, kept: true}, h);
    }
    /* internal: one group of a fan-out */
    if(url.pathname === '/deliver'){
      if(!sameKey(bearer(request), env.INTERNAL_KEY)) return json(403, {error: 'forbidden'});
      const body = await readJson(request, 2_000_000);
      return json(200, await deliver(env, body.subs || [], body.msgs, {...opts, dry: !!body.dry}));
    }
    /* admin: send a test message to everyone, or check the fan-out with n made-up
       subscribers without sending anything ({selftest: n}) */
    if(url.pathname === '/admin/test'){
      if(!sameKey(bearer(request), env.ADMIN_KEY)) return json(403, {error: 'forbidden'});
      const body = await readJson(request, 4096);
      if(body.selftest){
        const n = Math.min(Number(body.selftest) || 0, 5000);
        const fake = await fakeSub();
        const subs = Array.from({length: n}, (_, i) => ({...fake, e: fake.e + i, l: LANGS[i % 3]}));
        const t0 = Date.now();
        const r = await deliver(env, subs, testMessages(), {...opts, dry: true});
        return json(200, {selftest: n, ...counts(r), ms: Date.now() - t0});
      }
      /* Optional filters, to test one kind of phone without bothering the rest:
         {host: 'web.push.apple.com', lang: 'zh', id: '<short id from the log>'} */
      const subs = pick(await allSubs(env), body);
      const r = await deliver(env, subs, testMessages(), opts);
      const filter = {host: body.host, lang: body.lang, id: body.id};
      await writeLog(env, {kind: 'test', filter, subscribers: subs.length, ...counts(r), phones: r.d});
      return json(200, {subscribers: subs.length, ...counts(r), phones: r.d});
    }
    /* admin: send one app's "new app" notification again, to the phones that match {host, lang, id}
       (at least one filter is required, so a resend never goes to everyone by mistake) */
    if(url.pathname === '/admin/resend'){
      if(!sameKey(bearer(request), env.ADMIN_KEY)) return json(403, {error: 'forbidden'});
      const body = await readJson(request, 4096);
      if(!body.host && !body.lang && !body.id) return json(400, {error: 'filter needed'});
      const res = await (opts.getApps || (() => fetch(APPS_URL, {cf: {cacheTtl: 0}})))();
      const app = res.ok ? (await res.json()).find(a => a && a.id === body.app) : null;
      if(!app) return json(404, {error: 'no such app'});
      const subs = pick(await allSubs(env), body);
      const r = await deliver(env, subs, appMessages(app), opts);
      await writeLog(env, {kind: 'resend', apps: [app.id], filter: {host: body.host, lang: body.lang, id: body.id}, subscribers: subs.length, ...counts(r), phones: r.d});
      return json(200, {app: app.id, subscribers: subs.length, ...counts(r), phones: r.d});
    }
    if(url.pathname === '/admin/log'){
      if(!sameKey(bearer(request), env.ADMIN_KEY)) return json(403, {error: 'forbidden'});
      return json(200, JSON.parse(await env.KV.get('log') || '[]'));
    }
    if(url.pathname === '/admin/check'){
      if(!sameKey(bearer(request), env.ADMIN_KEY)) return json(403, {error: 'forbidden'});
      return json(200, await checkNewApps(env, opts));
    }
  }catch(e){
    return json(400, {error: 'bad request'}, h);
  }
  return json(404, {error: 'not found'}, h);
}

/* A made-up subscriber with real keys, for /admin/test selftest (never sent). */
async function fakeSub(){
  const kp = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return {e: 'https://fcm.googleapis.com/fcm/send/selftest-', p: b64(raw), a: b64(auth)};
}

export default {
  fetch: (request, env) => handle(request, env),
  scheduled: (event, env, ctx) => { ctx.waitUntil(checkNewApps(env, {}).then(r => console.log('check', JSON.stringify(r)))); }
};
export {handle, checkNewApps, deliver, cleanSub, appMessages, appName, subId, LEAF, FANOUT};
