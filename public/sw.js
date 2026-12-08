// Service worker mínimo: permite instalar o app na tela inicial.
// Não guarda cache, para que cada atualização publicada apareça imediatamente.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
