// Chhota service worker: sirf app ki shell cache hoti hai, videos / .mind nahi.
const CACHE = "ayzeshlive-shell-v2";
const SHELL = ["./", "./index.html", "./scan.html", "./style.css", "./app.js", "./manifest.json", "./assets/logo.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Bari files aur range requests SW se na guzarein
  if (url.pathname.endsWith(".mp4") || url.pathname.endsWith(".mind") || req.headers.has("range")) return;
  if (url.pathname.endsWith("targets.json")) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (url.origin === location.origin && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
