/**
 * Textos fixos da página que mostram a base (ICAO e cidade) e o alcance do METAR.
 */

import { MAIN_METAR_STATIONS } from "../config/airport-catalog.js";
import { BASE } from "../config/base-airport.js";
import { queryAll } from "../utils/dom.js";

const LABELS = Object.freeze({
  "[data-base-icao]": BASE.icao,
  "[data-base-city]": BASE.city,
  "[data-base-city-upper]": BASE.city.toLocaleUpperCase("pt-BR"),
  "[data-base-metar]": `${BASE.icao} e principais bases do Brasil`
});

export function applyBaseLabels() {
  Object.entries(LABELS).forEach(([selector, text]) => {
    queryAll(selector).forEach((el) => {
      el.textContent = text;
    });
  });
  document.title = `Flight on time — Radar ${BASE.icao} (${BASE.city})`;
}
