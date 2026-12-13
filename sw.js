// Lilium çevrimdışı kabuğu: sayfa internetsizken de açılır (model zaten tarayıcıda saklı).
// Önce ağdan dener, böylece güncellemeler hemen gelir; ağ yoksa son kaydedilen sürümü verir.
const ONBELLEK = "lilium-kabuk-v2";
const KABUK = ["./", "index.html", "app.js", "sudoku.js", "worker.js", "simge.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(ONBELLEK).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((adlar) => Promise.all(adlar.filter((a) => a.startsWith("lilium-kabuk-") && a !== ONBELLEK).map((a) => caches.delete(a))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const istek = e.request;
  const url = new URL(istek.url);
  // Yalnızca bu sitenin kendi dosyaları; model, hava, Vikipedi vb. dokunulmaz. İndirme paketi de önbelleğe girmez.
  if (istek.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/indir/")) return;
  e.respondWith(
    fetch(istek)
      .then((yanit) => {
        if (yanit.ok) { const kopya = yanit.clone(); caches.open(ONBELLEK).then((c) => c.put(istek, kopya)); }
        return yanit;
      })
      .catch(() => caches.match(istek, { ignoreSearch: true }).then((y) => y || caches.match("index.html")))
  );
});
