/* Woo Brothers offline cache.
   - The page (index.html) and the app list (apps.json): network first, so people online
     always get the newest list; if the network is down or slower than 1 s, the saved copy is used (and the newer
     copy is still saved when it arrives, for the next visit). When the saved app list was shown, the newer
     one is also sent to the open page, which redraws itself (index.html, "apps-fresh").
   - Fonts and the brand images: saved once at install, served from the phone after that.
   - App logos, covers and screenshots: shown from the phone straight away and refreshed in
     the background, so they open instantly and still pick up a replaced image later.
   Only this site's own files are handled; GoatCounter and app links go to the network as usual.
   Bump VERSION only when the list of PRECACHE files changes. */
const VERSION = "wb-v1";
const CORE = VERSION + "-core";
const IMAGES = VERSION + "-img";
const MAX_IMAGES = 400;
const PRECACHE = [
  "./",
  "apps.json",
  "fonts/bricolage-grotesque-latin.woff2",
  "fonts/figtree-latin-400.woff2",
  "fonts/figtree-latin-500.woff2",
  "fonts/figtree-latin-600.woff2",
  "fonts/jetbrains-mono-latin-500.woff2",
  "img/brand/emblem-108.webp",
  "img/brand/wordmark.webp",
  "img/brand/favicon-32.png",
  "img/qr-woobrothers.svg"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function networkFirst(e, cacheKey, onLate) {
  const cached = caches.open(CORE);
  let usedSaved = false;
  const fromNet = fetch(e.request);
  // Keep the worker alive until the newer copy is saved, even when the page was already answered;
  // otherwise the phone may stop it halfway and the old copy stays for good.
  e.waitUntil(fromNet.then(async res => {
    if (!res.ok) return;
    const copy = res.clone(), late = onLate && res.clone();
    await (await cached).put(cacheKey, copy);
    if (late && usedSaved) await onLate(late);
  }).catch(() => {}));
  const saved = () => cached.then(c => c.match(cacheKey)).then(hit => { if (hit) usedSaved = true; return hit; });
  const timeout = new Promise(resolve => setTimeout(resolve, 1000));
  // Whichever comes first: a network answer, or (after 1 s / on failure) the saved copy.
  let answered = false;
  const net = fromNet.then(res => { answered = true; return res; }, () => null);
  return Promise.race([net, timeout.then(() => answered ? net : saved())])
    .then(res => res || net)
    .then(res => res || saved())
    .then(res => res || Response.error());
}

// The saved app list was shown and the newer one has now arrived: hand it to that page.
const sendFreshApps = clientId => async res => {
  const page = clientId && await self.clients.get(clientId);
  if (page) page.postMessage({ type: "apps-fresh", text: await res.text() });
};

function trim(cache) {
  cache.keys().then(keys => {
    if (keys.length > MAX_IMAGES) keys.slice(0, keys.length - MAX_IMAGES).forEach(k => cache.delete(k));
  });
}

function staleWhileRevalidate(e) {
  return caches.open(IMAGES).then(cache => cache.match(e.request).then(hit => {
    const refresh = fetch(e.request).then(res => {
      if (res.ok) { cache.put(e.request, res.clone()); trim(cache); }
      return res;
    }).catch(() => hit);
    if (hit) { e.waitUntil(refresh); return hit; }
    return refresh;
  }));
}

// On the very first visit the page loads before this worker is running, so the images it already
// showed are not saved. The page sends their addresses once the worker is ready; save them now.
self.addEventListener("message", e => {
  const urls = (e.data && e.data.cacheImages) || [];
  e.waitUntil(caches.open(IMAGES).then(cache => Promise.all(urls
    .filter(u => { try { const x = new URL(u); return x.origin === self.location.origin && x.pathname.includes("/img/"); } catch (_) { return false; } })
    .map(u => cache.match(u).then(hit => hit || fetch(u).then(res => res.ok && cache.put(u, res)).catch(() => {}))))));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // The home page, and the plain app pages (app/<id>/, apps/, ms/…, zh/…) each under their own address,
    // so opening an app page never shows the home page instead.
    const home = url.pathname === "/" || url.pathname.endsWith("/index.html") && url.pathname.split("/").length === 2;
    e.respondWith(networkFirst(e, home ? "./" : url.pathname));
  } else if (url.pathname.endsWith("/apps.json")) {
    e.respondWith(networkFirst(e, "apps.json", sendFreshApps(e.clientId)));
  } else if (url.pathname.includes("/fonts/") || url.pathname.includes("/img/brand/")) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
  } else if (url.pathname.includes("/img/")) {
    e.respondWith(staleWhileRevalidate(e));
  }
});

// New-app notifications (sent by the push worker in push/). The message is {title, body, url, tag}.
self.addEventListener("push", e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) {}
  e.waitUntil(self.registration.showNotification(m.title || "Woo Brothers", {
    body: m.body || "",
    icon: "img/brand/icon-192.png",
    badge: "img/brand/favicon-32.png",
    tag: m.tag || "wb",
    data: { url: m.url || "/" }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  let url = self.location.origin + "/";
  try { const u = new URL(e.notification.data.url, self.location.origin); if (u.origin === self.location.origin) url = u.href; } catch (_) {}
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).origin === self.location.origin);
    if (open) return open.navigate(url).then(c => (c || open).focus()).catch(() => open.focus());
    return clients.openWindow(url);
  }));
});
