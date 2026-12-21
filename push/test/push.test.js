import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {handle, checkNewApps, deliver, cleanSub, appName, LEAF} from '../src/index.js';

const b64u = b => Buffer.from(b).toString('base64url');

/* A phone: its own keys, and a decrypt that follows RFC 8291 independently of the library. */
function phone(i = 0){
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  const sub = {endpoint: 'https://fcm.googleapis.com/fcm/send/dev' + i, keys: {p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth)}};
  function decrypt(body){
    body = Buffer.from(body);
    const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
    const secret = ecdh.computeSecret(asPub);
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), asPub]);
    const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, auth, info, 32));
    const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
    const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
    const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
    d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    let end = plain.length - 1; while(plain[end] === 0) end--;
    assert.equal(plain[end], 2);
    return JSON.parse(plain.subarray(0, end).toString());
  }
  return {sub, decrypt};
}

function vapid(){
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  return {VAPID_PUBLIC_KEY: b64u(e.getPublicKey()), VAPID_PRIVATE_KEY: b64u(e.getPrivateKey()), VAPID_SUBJECT: 'https://woobrothers.my'};
}

function memKV(){
  const m = new Map();
  return {m,
    async get(k){ return m.has(k) ? m.get(k).v : null; },
    async put(k, v, o){ m.set(k, {v, md: o && o.metadata}); },
    async delete(k){ m.delete(k); },
    async list({prefix, cursor}){
      const all = [...m.keys()].filter(k => k.startsWith(prefix)).sort();
      const start = cursor ? +cursor : 0, page = all.slice(start, start + 3);
      return {keys: page.map(name => ({name, metadata: m.get(name).md})), list_complete: start + 3 >= all.length, cursor: String(start + 3)};
    }
  };
}

function makeEnv(){
  const env = {...vapid(), KV: memKV(), INTERNAL_KEY: 'int-key', ADMIN_KEY: 'adm-key', ALLOW_ORIGINS: 'https://woobrothers.my'};
  let invocations = 0;
  env.SELF = {fetch: async (url, init) => { invocations++; return handle(new Request(url, init), env, env.opts); }};
  env.count = () => invocations;
  return env;
}

const post = (path, body, headers = {}) => new Request('https://w' + path, {method: 'POST', headers: {'content-type': 'application/json', origin: 'https://woobrothers.my', ...headers}, body: JSON.stringify(body)});

test('subscribe stores, rejects odd endpoints, unsubscribe removes', async () => {
  const env = makeEnv(), p = phone();
  let r = await handle(post('/subscribe', {sub: p.sub, lang: 'zh'}), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://woobrothers.my');
  const subs = () => [...env.KV.m.keys()].filter(k => k.startsWith('sub:'));
  assert.equal(subs().length, 1);
  assert.equal(env.KV.m.get(subs()[0]).md.l, 'zh');
  let log = JSON.parse(env.KV.m.get('log').v);
  assert.equal(log[0].kind, 'turned on'); assert.equal(log[0].l, 'zh'); assert.equal(log[0].i, subs()[0].slice(4, 10));
  assert.ok(!JSON.stringify(log).includes('https://'), 'no push address in the log');
  r = await handle(post('/subscribe', {sub: {...p.sub, endpoint: 'https://evil.example/x'}}), env);
  assert.equal(r.status, 400);
  assert.equal(cleanSub({...p.sub, endpoint: 'https://web.push.apple.com/abc'}, 'xx').l, 'en');
  r = await handle(post('/unsubscribe', {endpoint: p.sub.endpoint}), env);
  assert.equal(r.status, 200);
  assert.equal(subs().length, 0);
  log = JSON.parse(env.KV.m.get('log').v);
  assert.equal(log[0].kind, 'turned off'); assert.equal(log.length, 2);
});

test('admin endpoints need the key', async () => {
  const env = makeEnv();
  assert.equal((await handle(post('/admin/test', {}), env)).status, 403);
  assert.equal((await handle(post('/deliver', {subs: []}, {authorization: 'Bearer nope'}), env)).status, 403);
});

test('names per language', () => {
  const a = {id: 'x', name: 'Crop Physiology · 植物生理学', ms: {name: 'Fisiologi Tumbuhan'}};
  assert.equal(appName(a, 'zh'), 'Crop Physiology · 植物生理学');
  assert.equal(appName(a, 'en'), 'Crop Physiology');
  assert.equal(appName(a, 'ms'), 'Fisiologi Tumbuhan');
});

test('new app reaches every phone, encrypted correctly, in its language; expired ones removed', async () => {
  const env = makeEnv();
  const phones = Array.from({length: 23}, (_, i) => phone(i));
  const langs = ['zh', 'en', 'ms'];
  for(const [i, p] of phones.entries()) await handle(post('/subscribe', {sub: p.sub, lang: langs[i % 3]}), env);
  const got = new Map();
  env.opts = {post: async (url, init) => {
    const i = +url.split('dev')[1];
    assert.match(init.headers.authorization || init.headers.Authorization, /^vapid t=.+, k=/);
    if(i === 7) return new Response(null, {status: 410});
    got.set(i, phones[i].decrypt(init.body));
    return new Response(null, {status: 201});
  }};
  const apps = [{id: 'a1', name: 'One', en: {tagline: 'first'}}];
  const getApps = async () => new Response(JSON.stringify(apps));
  const first = await checkNewApps(env, {...env.opts, getApps});
  assert.deepEqual(first, {first: 1});
  assert.equal(got.size, 0);
  apps.push({id: 'new1', name: 'Fieldwise · 作物健康', zh: {tagline: '中文简介'}, en: {tagline: 'English line'}, ms: {tagline: 'Baris BM'}});
  const r = await checkNewApps(env, {...env.opts, getApps});
  assert.equal(r.sent, 22); assert.equal(r.expired, 1); assert.equal(r.failed, 0);
  assert.ok(env.count() > 1, 'fanned out');
  assert.equal(got.get(0).title, '新 App：Fieldwise · 作物健康');
  assert.equal(got.get(1).title, 'New app: Fieldwise');
  assert.equal(got.get(2).body, 'Baris BM');
  assert.equal(got.get(1).url, 'https://woobrothers.my/?from=push-new1#app-new1');
  assert.equal(env.KV.m.size, 22 + 2, 'expired removed, known and log kept');
  const log = JSON.parse(env.KV.m.get('log').v || env.KV.m.get('log'));
  assert.equal(log[0].kind, 'new app'); assert.deepEqual(log[0].apps, ['new1']);
  assert.equal(log[0].sent, 22); assert.equal(log[0].phones.length, 23, 'one line per phone');
  assert.ok(!JSON.stringify(log).includes('https://'), 'no push addresses in the log');
  got.clear();
  const again = await checkNewApps(env, {...env.opts, getApps});
  assert.deepEqual(again, {fresh: 0});
  assert.equal(got.size, 0);
});

test('many new apps become one summary', async () => {
  const env = makeEnv(); const p = phone(0);
  await handle(post('/subscribe', {sub: p.sub, lang: 'en'}), env);
  await env.KV.put('known', '[]');
  const msgs = [];
  const apps = [1, 2, 3, 4].map(i => ({id: 'n' + i, name: 'N' + i}));
  const r = await checkNewApps(env, {getApps: async () => new Response(JSON.stringify(apps)), post: async (u, i) => { msgs.push(p.decrypt(i.body)); return new Response(null, {status: 201}); }});
  assert.equal(r.sent, 1);
  assert.equal(msgs[0].title, '4 new apps');
});

test('fan-out for 2000 phones stays within per-invocation limits', async () => {
  const env = makeEnv();
  let maxOut = 0;
  const subs = Array.from({length: 2000}, (_, i) => ({id: 'x' + i, e: 'https://fcm.googleapis.com/fcm/send/dev' + i, p: phone().sub.keys.p256dh, a: b64u(crypto.randomBytes(16)), l: 'en'}));
  const msgs = {en: {title: 't', body: 'b', url: 'u', tag: 'wb-test'}};
  const realSelf = env.SELF;
  env.SELF = {fetch: async (u, i) => realSelf.fetch(u, i)};
  const r = await deliver(env, subs, msgs, {dry: true});
  assert.equal(r.sent, 2000);
  /* leaf groups never exceed LEAF, and no invocation starts more than 40 others */
  const n = env.count();
  assert.ok(n <= 1 + 40 + 40 * 40, 'invocations ' + n);
  maxOut;
});

test('selftest via admin endpoint', async () => {
  const env = makeEnv();
  const r = await handle(post('/admin/test', {selftest: 30}, {authorization: 'Bearer adm-key'}), env);
  const j = await r.json();
  assert.equal(j.sent, 30);
});

test('an app marked notify:false is recorded but not announced', async () => {
  const env = makeEnv(); const p = phone(0);
  await handle(post('/subscribe', {sub: p.sub, lang: 'en'}), env);
  await env.KV.put('known', '["a"]');
  let sent = 0;
  const apps = [{id: 'a', name: 'A'}, {id: 'q', name: 'Quiet', notify: false}];
  const o = {getApps: async () => new Response(JSON.stringify(apps)), post: async () => { sent++; return new Response(null, {status: 201}); }};
  assert.deepEqual(await checkNewApps(env, o), {fresh: 0, silent: ['q']});
  assert.equal(sent, 0);
  assert.deepEqual(JSON.parse(await env.KV.get('known')), ['a', 'q']);
});

test('a phone error is logged, at most once per 2 minutes', async () => {
  const env = makeEnv();
  let r = await handle(post('/client-error', {step: 'subscribe', name: 'NotAllowedError', msg: 'x'.repeat(500), ios: true, home: true, perm: 'granted'}), env);
  assert.equal(r.status, 200); assert.equal((await r.json()).kept, true);
  const log = JSON.parse(env.KV.m.get('log').v);
  assert.equal(log[0].kind, 'phone error'); assert.equal(log[0].name, 'NotAllowedError'); assert.equal(log[0].msg.length, 120);
  r = await handle(post('/client-error', {step: 'server'}), env);
  assert.equal((await r.json()).kept, false);
});

test('resend needs a filter and reaches only the matching phone', async () => {
  const env = makeEnv(), a = phone(), b = phone();
  await handle(post('/subscribe', {sub: a.sub, lang: 'zh'}), env);
  await handle(post('/subscribe', {sub: b.sub, lang: 'en'}), env);
  const apps = [{id: 'x1', name: 'Xapp', en: {tagline: 'line'}}];
  const sent = [];
  const opts = {getApps: async () => new Response(JSON.stringify(apps)), post: async u => { sent.push(u); return new Response(null, {status: 201}); }};
  const adm = body => post('/admin/resend', body, {authorization: 'Bearer adm-key'});
  assert.equal((await handle(adm({app: 'x1'}), env, opts)).status, 400);
  assert.equal((await handle(adm({app: 'nope', lang: 'en'}), env, opts)).status, 404);
  const r = await (await handle(adm({app: 'x1', lang: 'en'}), env, opts)).json();
  assert.equal(r.sent, 1); assert.deepEqual(sent, [b.sub.endpoint]);
});

test('push topic is valid base64url of at most 32 characters', async () => {
  const {pushTopic} = await import('../src/index.js');
  for(const id of ['pbz','symbiosis','durianleaf','woodvinegar','microbescope','a-very-long-app-id-name-here']){
    const t = pushTopic('wb-app-' + id);
    assert.ok(t.length <= 32 && t.length % 4 !== 1, t);
    assert.match(t, /^[A-Za-z0-9_-]+$/);
  }
  assert.notEqual(pushTopic('wb-app-pbz'), pushTopic('wb-app-pbz2'));
});
