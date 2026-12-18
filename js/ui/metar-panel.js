/**
 * Faixa de METAR, risco meteorológico e pista ativa estimada.
 */

import {
  assessMeteoRisk,
  classifyWeather,
  estimateActiveRunway,
  metarRawText,
  metarStation,
  WeatherClass
} from "../domain/weather.js";
import { BASE, REGIONAL_AIRPORTS } from "../config/base-airport.js";
import { byId, setText } from "../utils/dom.js";

const OFFLINE_MESSAGE = `METAR ao vivo indisponível offline — ative Simulação para testar condições CB/TS em ${BASE.icao}.`;

/** Base e vizinhos vêm primeiro, nesta ordem. */
const PINNED_STATIONS = Object.freeze([BASE.icao, ...REGIONAL_AIRPORTS.map((apt) => apt.icao)]);
/** No resto do Brasil, o tempo pior aparece antes. */
const WEATHER_ORDER = Object.freeze({ [WeatherClass.STORM]: 0, [WeatherClass.IFR]: 1, [WeatherClass.VFR]: 2 });

/** Ordem da faixa: base, vizinhos, depois o resto do país (tempestade, IFR, VFR; e ICAO). */
export function sortMetarsForStrip(metars) {
  const pinRank = (station) => {
    const idx = PINNED_STATIONS.indexOf(station);
    return idx < 0 ? PINNED_STATIONS.length : idx;
  };
  return metars
    .map((metar) => ({ metar, station: metarStation(metar), wx: classifyWeather(metar) }))
    .sort((a, b) =>
      pinRank(a.station) - pinRank(b.station) ||
      WEATHER_ORDER[a.wx] - WEATHER_ORDER[b.wx] ||
      a.station.localeCompare(b.station)
    );
}

/**
 * Mostra os METAR (principais bases do Brasil, com a base na frente) e devolve o da base (ou null).
 * @param {object[]} metars
 */
export function renderMetarStrip(metars) {
  const strip = byId("metarStrip");
  let baseMetar = null;
  const pills = sortMetarsForStrip(metars).map(({ metar, station, wx }) => {
    const raw = metarRawText(metar);
    const isBase = station === BASE.icao;
    if (isBase) baseMetar = metar;

    const pill = document.createElement("div");
    pill.className = `metar-pill ${wx}${isBase ? " metar-base" : ""}`;
    pill.title = raw;
    pill.textContent = raw || `${station}: Sem dados`;
    return pill;
  });
  strip.replaceChildren(...pills);
  strip.scrollLeft = 0;
  setText("metarCount", `${metars.length} estações`);

  if (baseMetar) renderMeteoRisk(baseMetar);
  return baseMetar;
}

/** A roda do mouse rola a faixa para o lado (são dezenas de boletins). */
export function bindMetarStripScroll() {
  const strip = byId("metarStrip");
  if (!strip) return;
  strip.addEventListener("wheel", (ev) => {
    if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
    strip.scrollLeft += ev.deltaY;
    ev.preventDefault();
  }, { passive: false });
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
