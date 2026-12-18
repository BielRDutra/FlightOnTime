/**
 * Textos fixos da página que mostram a base (ICAO, cidade e estações METAR).
 */

import { BASE, METAR_STATION_IDS } from "../config/base-airport.js";
import { queryAll } from "../utils/dom.js";

const LABELS = Object.freeze({
  "[data-base-icao]": BASE.icao,
  "[data-base-city]": BASE.city,
  "[data-base-city-upper]": BASE.city.toLocaleUpperCase("pt-BR"),
  "[data-base-metar]": METAR_STATION_IDS.join(", ")
});

export function applyBaseLabels() {
  Object.entries(LABELS).forEach(([selector, text]) => {
    queryAll(selector).forEach((el) => {
      el.textContent = text;
    });
  });
  document.title = `Flight on time — Radar ${BASE.icao} (${BASE.city})`;
}
