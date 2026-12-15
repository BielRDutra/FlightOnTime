/**
 * Faixa de METAR, risco meteorológico e pista ativa estimada.
 */

import { assessMeteoRisk, classifyWeather, estimateActiveRunway, metarRawText, metarStation } from "../domain/weather.js";
import { byId, setText } from "../utils/dom.js";

const OFFLINE_MESSAGE = "METAR ao vivo indisponível offline — ative Simulação para testar condições CB/TS em SBBR.";

/**
 * Mostra os METAR e devolve o de SBBR (ou null).
 * @param {object[]} metars
 */
export function renderMetarStrip(metars) {
  const strip = byId("metarStrip");
  let sbbr = null;
  const pills = metars.map((metar) => {
    const station = metarStation(metar);
    const raw = metarRawText(metar);
    if (station === "SBBR") sbbr = metar;

    const pill = document.createElement("div");
    pill.className = `metar-pill ${classifyWeather(metar)}`;
    pill.title = raw;
    pill.textContent = raw || `${station}: Sem dados`;
    return pill;
  });
  strip.replaceChildren(...pills);

  if (sbbr) renderMeteoRisk(sbbr);
  return sbbr;
}

export function renderMetarOffline() {
  byId("metarStrip").innerHTML = `<div class="metar-pill">${OFFLINE_MESSAGE}</div>`;
}

function renderMeteoRisk(sbbrMetar) {
  const risk = assessMeteoRisk(sbbrMetar);
  const el = byId("meteoRisk");
  el.className = `stat-value ${risk.cssClass}`;
  el.textContent = risk.label;
}

export function renderActiveRunway(flights, sbbrMetar) {
  setText("activeRunway", estimateActiveRunway(flights, sbbrMetar));
}
