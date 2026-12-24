// Keeps the studio working without a connection.
const cacheName = "setlight-/*version*/";
const files = [
  /*files*/
];
addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(files))
      .then(() => skipWaiting()),
  );
});
addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((all) => Promise.all(all.filter((n) => n !== cacheName).map((n) => caches.delete(n))))
      .then(() => clients.claim()),
  );
});
// Pages come from the network first, so a new version shows on the next visit.
// Hashed assets never change, so the cache answers for them.
addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate" && url.pathname === "/studio/")
    e.respondWith(fetch(e.request).catch(() => caches.match("/studio/")));
  else if (files.includes(url.pathname))
    e.respondWith(caches.match(url.pathname).then((hit) => hit || fetch(e.request)));
});
