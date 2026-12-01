/* Tageskreis: hält die App ohne Internet nutzbar. Speichert nur die Dateien der App, keine Einträge. */
var CACHE = "tageskreis-v10";
var FILES = [
  "./", "index.html", "app.css", "app.js", "manifest.webmanifest",
  "fonts/fonts.css",
  "fonts/figtree-latin-400-normal.woff2", "fonts/figtree-latin-500-normal.woff2", "fonts/figtree-latin-600-normal.woff2",
  "fonts/instrument-serif-latin-400-normal.woff2",
  "fonts/ibm-plex-mono-latin-400-normal.woff2", "fonts/ibm-plex-mono-latin-500-normal.woff2",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"
];
/* Immer beim Server nachfragen, ob es eine neuere Datei gibt. Sonst hält der Browser alte Dateien bis zu zehn Minuten fest. */
function fresh(url) { return fetch(url, { cache: "no-cache" }); }
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(FILES.map(function (f) {
      return fresh(f).then(function (res) { if (!res.ok) throw new Error(f); return c.put(f, res); });
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    /* Nur die eigenen alten Fassungen löschen. Unter derselben Adresse können weitere Apps liegen, deren Speicher bleibt unberührt. */
    return Promise.all(keys.filter(function (k) { return k.indexOf("tageskreis-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Erst das Netz fragen, damit neue Fassungen sofort ankommen. Ohne Netz kommt die gespeicherte Fassung. */
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fresh(req.url).then(function (res) {
      /* Eine umgeleitete Antwort darf nicht als Seite ausgeliefert werden: dann den gewöhnlichen Weg nehmen. */
      return res.redirected ? fetch(req) : res;
    }).then(function (res) {
      if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(req, copy); }); }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) { return hit || caches.match("index.html"); });
    })
  );
});
