/* Service worker : l'appli fonctionne hors-ligne.
 * Incrémente CACHE à chaque déploiement : c'est ce changement qui déclenche le bandeau « Nouvelle version ». */
const CACHE = "flammesport-v27";
const FILES = [
  "./", "index.html", "manifest.webmanifest",
  "src/style.css", "src/i18n.js", "src/i18n-es.js", "src/i18n-de.js", "src/logic.js", "src/backup.js", "src/app.js", "src/course.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  // Pas de skipWaiting automatique : la nouvelle version attend que l'utilisateur clique « Mettre à jour »
  // (sinon l'appli pourrait se recharger en pleine saisie).
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Réseau d'abord (toujours la dernière version en ligne), cache en secours (hors-ligne).
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        if (res.ok && new URL(e.request.url).origin === location.origin) caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) if ("focus" in c) return c.focus();
      return self.clients.openWindow("./");
    })
  );
});
