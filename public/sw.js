const CACHE_NAME = "bsb-alternados-v29";
const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/manifest.json",
  "/icon.svg",
  "/logo-sylva.png",
  // Módulos do app (js/)
  "/js/app.js",
  "/js/config/airlines.js",
  "/js/config/airport-catalog.js",
  "/js/config/airports.js",
  "/js/config/alerts.js",
  "/js/config/atc-channels.js",
  "/js/config/base-airport.js",
  "/js/config/map-layers.js",
  "/js/data/adsb-repository.js",
  "/js/data/catalog-repository.js",
  "/js/data/http.js",
  "/js/data/metar-repository.js",
  "/js/data/local-document-repository.js",
  "/js/data/settings-repository.js",
  "/js/data/tracker-state-repository.js",
  "/js/data/route-repository.js",
  "/js/data/server-status-repository.js",
  "/js/domain/flight-tracker.js",
  "/js/domain/runway-geometry.js",
  "/js/domain/settings.js",
  "/js/domain/simulation.js",
  "/js/domain/weather.js",
  "/js/main.js",
  "/js/services/alert-dispatcher.js",
  "/js/services/screen-wake-lock.js",
  "/js/services/widget-publisher.js",
  "/js/ui/alerts-panel.js",
  "/js/ui/apk-modal.js",
  "/js/ui/base-labels.js",
  "/js/ui/base-picker.js",
  "/js/ui/atc/atc-radio-controller.js",
  "/js/ui/atc/radio-log.js",
  "/js/ui/atc/ring-buffer.js",
  "/js/ui/atc/spectrum-view.js",
  "/js/ui/atc/station-list-view.js",
  "/js/ui/atc/vhf-audio-graph.js",
  "/js/ui/atc/wav-export.js",
  "/js/ui/flights-panel.js",
  "/js/ui/initial-loader.js",
  "/js/ui/map-panel.js",
  "/js/ui/map/aircraft-icon.js",
  "/js/ui/map/canvas-radar.js",
  "/js/ui/map/leaflet-radar.js",
  "/js/ui/map/radar-map.js",
  "/js/ui/metar-panel.js",
  "/js/ui/notice-bar.js",
  "/js/ui/rules-panel.js",
  "/js/ui/selected-flight-card.js",
  "/js/utils/dom.js",
  "/js/utils/format.js",
  "/js/utils/geo.js",
  "/js/utils/native-bridge.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Só intercepta arquivos do próprio site. Tiles do mapa, Leaflet (unpkg), APIs externas
  // e streams seguem direto para a rede — assim o navegador aplica as regras normais (img-src etc.).
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }
  event.respondWith(
    fetch(req).catch(async () => {
      const cached = await caches.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === "navigate") {
        const index = await caches.match("/index.html");
        if (index) return index;
      }
      return Response.error();
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      if (clients.length > 0) {
        return clients[0].focus();
      }
      return self.clients.openWindow("/");
    })
  );
});
