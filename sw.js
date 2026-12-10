// Estudio FM · lo mínimo para instalar la web como app. No guarda nada en caché ni intercepta:
// cada archivo se sigue pidiendo a la red, como en el navegador.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => ev.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
