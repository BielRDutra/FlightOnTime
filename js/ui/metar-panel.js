/**
 * Faixa de METAR, risco meteorológico e pista ativa estimada.
 */

import { assessMeteoRisk, classifyWeather, estimateActiveRunway, metarRawText, metarStation } from "../domain/weather.js";
import { BASE } from "../config/base-airport.js";
import { byId, setText } from "../utils/dom.js";

const OFFLINE_MESSAGE = `METAR ao vivo indisponível offline — ative Simulação para testar condições CB/TS em ${BASE.icao}.`;

/**
 * Mostra os METAR e devolve o da base (ou null).
 * @param {object[]} metars
 */
export function renderMetarStrip(metars) {
  const strip = byId("metarStrip");
  let baseMetar = null;
  const pills = metars.map((metar) => {
    const station = metarStation(metar);
    const raw = metarRawText(metar);
    if (station === BASE.icao) baseMetar = metar;

    const pill = document.createElement("div");
    pill.className = `metar-pill ${classifyWeather(metar)}`;
    pill.title = raw;
    pill.textContent = raw || `${station}: Sem dados`;
    return pill;
  });
  strip.replaceChildren(...pills);

  if (baseMetar) renderMeteoRisk(baseMetar);
  return baseMetar;
}

export function renderMetarOffline() {
  byId("metarStrip").innerHTML = `<div class="metar-pill">${OFFLINE_MESSAGE}</div>`;
}

function renderMeteoRisk(baseMetar) {
  const risk = assessMeteoRisk(baseMetar);
  const el = byId("meteoRisk");
  el.className = `stat-value ${risk.cssClass}`;
  el.textContent = risk.label;
}

export function renderActiveRunway(flights, baseMetar) {
  setText("activeRunway", estimateActiveRunway(flights, baseMetar));
}
