// Le contenu des espaces connectés n’est jamais mis en cache.
// Le service worker sert uniquement à rendre l’installation Chrome disponible.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
