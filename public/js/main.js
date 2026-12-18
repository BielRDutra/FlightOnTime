/**
 * Flight on time Radar — ponto de entrada do Web App / PWA.
 * Monitoramento ADS-B e METAR de órbitas, arremetidas e alternados no aeroporto base (favorito: Brasília).
 */

import { FlightOnTimeApp } from "./app.js";

function boot() {
  // Exposto para depuração pelo console do navegador
  window.bsbApp = new FlightOnTimeApp();
}

// Módulos rodam depois do HTML ser lido, mas antes do DOMContentLoaded
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
