/**
 * Interpretação de METAR: categoria de tempo, risco de alternância e pista ativa estimada na base.
 */

import { aboveBase, BASE } from "../config/base-airport.js";
import { angleDiff, bearingDeg } from "../utils/geo.js";

export const WeatherClass = Object.freeze({ STORM: "wx-storm", IFR: "wx-ifr", VFR: "wx-vfr" });

export const MeteoRisk = Object.freeze({
  HIGH: { label: "ALTO - CB/TS", cssClass: "badge-risk-high" },
  MEDIUM: { label: "MODERADO", cssClass: "badge-risk-med" },
  LOW: { label: "BAIXO", cssClass: "badge-risk-low" }
});


export function metarStation(metar) {
  return metar.icaoId || metar.station_id || "---";
}

export function metarRawText(metar) {
  return metar.rawOb || metar.raw_text || "";
}

/**
 * Parte do boletim que descreve o tempo: sem "METAR/SPECI", sem o código da
 * estação e sem as observações (RMK). Assim "GR" (granizo) não casa com SBGR.
 */
export function weatherSection(raw) {
  return String(raw || "")
    .replace(/^\s*(METAR|SPECI)\s+(COR\s+)?/i, "")
    .replace(/^\s*[A-Z]{4}\s+/i, "")
    .replace(/\sRMK\s.*$/i, "");
}

/** Cor do METAR na faixa superior: tempestade, IFR (teto/visibilidade baixos) ou VFR. */
export function classifyWeather(metar) {
  const raw = metarRawText(metar);
  if (/TS|CB|SQ|\+RA|FC|GR/i.test(weatherSection(raw))) return WeatherClass.STORM;
  const lowVisibility = (metar.visib != null && Number(metar.visib) < 3) || /BKN00|OVC00|OVC01/i.test(raw);
  return lowVisibility ? WeatherClass.IFR : WeatherClass.VFR;
}

/** Risco meteorológico de alternância na base. */
export function assessMeteoRisk(baseMetar) {
  const raw = weatherSection(baseMetar.rawOb || "");
  if (/TS|CB|SQ|\+RA/i.test(raw)) return MeteoRisk.HIGH;
  const lowVisibility = baseMetar.visib != null && Number(baseMetar.visib) < 5;
  if (lowVisibility || Number(baseMetar.wgst || 0) >= 22) return MeteoRisk.MEDIUM;
  return MeteoRisk.LOW;
}

// ---------------------------------------------------------------------------
// Pista ativa
// ---------------------------------------------------------------------------
const FINAL_APPROACH = Object.freeze({
  maxDistNM: 16, minAltFt: aboveBase(3400), maxAltFt: aboveBase(7200), minGs: 95, corridorDeg: 28, trackDeg: 25
});
/** Pistas paralelas ao eixo principal (até 10° de diferença) entram na mesma cabeceira. */
const PARALLEL_TOLERANCE_DEG = 10;

/**
 * Eixo principal da base e os nomes das cabeceiras em cada sentido.
 * O sentido "preferencial" é o da cabeceira de número menor (a 11 em Brasília).
 */
export function primaryRunwayAxis(airport) {
  const primary = airport.runways[0];
  const preferred = [];
  const opposite = [];
  for (const rwy of airport.runways) {
    if (angleDiff(rwy.hdg, primary.hdg) <= PARALLEL_TOLERANCE_DEG) {
      preferred.push(rwy.name1);
      opposite.push(rwy.name2);
    } else if (angleDiff(rwy.hdg, primary.hdg + 180) <= PARALLEL_TOLERANCE_DEG) {
      preferred.push(rwy.name2);
      opposite.push(rwy.name1);
    }
  }
  return {
    preferred: { label: preferred.sort().join(" / "), heading: primary.hdg },
    opposite: { label: opposite.sort().join(" / "), heading: (primary.hdg + 180) % 360 }
  };
}

const AXIS = primaryRunwayAxis(BASE);
/** Vento de cauda (kt) na cabeceira preferencial a partir do qual a oposta passa a ser usada. */
const TAILWIND_LIMIT_KT = 6;
const MIN_WIND_FOR_RUNWAY_KT = 6;

/**
 * Estima a cabeceira em uso: primeiro pelo fluxo real de aproximações,
 * depois pelo vento do METAR (a cabeceira de número menor é a preferencial).
 * @returns {string} ex.: "29L / 29R (270°/12kt)"
 */
export function estimateActiveRunway(flights, baseMetar) {
  const { preferred, opposite } = scoreApproachFlow(flights);
  const wind = parseWind(baseMetar);

  let runways = AXIS.preferred.label;
  if (preferred !== opposite) {
    runways = preferred > opposite ? AXIS.preferred.label : AXIS.opposite.label;
  } else if (!wind.isVariable && Number.isFinite(wind.dir) && wind.speed > MIN_WIND_FOR_RUNWAY_KT) {
    const tailwind = wind.speed * Math.cos(((wind.dir - AXIS.opposite.heading) * Math.PI) / 180);
    runways = tailwind > TAILWIND_LIMIT_KT ? AXIS.opposite.label : AXIS.preferred.label;
  }
  return `${runways}${baseMetar ? describeWind(wind) : ""}`;
}

/** Conta aeronaves em final alinhadas a cada sentido do eixo principal. */
function scoreApproachFlow(flights) {
  let preferred = 0;
  let opposite = 0;
  for (const fl of Array.isArray(flights) ? flights : []) {
    if (!isOnFinalApproach(fl)) continue;
    if (angleDiff(fl.track, AXIS.preferred.heading) <= FINAL_APPROACH.trackDeg) preferred += 1;
    else if (angleDiff(fl.track, AXIS.opposite.heading) <= FINAL_APPROACH.trackDeg) opposite += 1;
  }
  return { preferred, opposite };
}

function isOnFinalApproach(fl) {
  if (fl.distBase == null || fl.distBase > FINAL_APPROACH.maxDistNM) return false;
  if (fl.alt == null || fl.alt < FINAL_APPROACH.minAltFt || fl.alt > FINAL_APPROACH.maxAltFt) return false;
  if (fl.gs == null || fl.gs < FINAL_APPROACH.minGs || fl.track == null) return false;
  const bearing = bearingDeg(BASE.lat, BASE.lon, fl.lat, fl.lon);
  return angleDiff(bearing, AXIS.opposite.heading) <= FINAL_APPROACH.corridorDeg ||
    angleDiff(bearing, AXIS.preferred.heading) <= FINAL_APPROACH.corridorDeg;
}

/** Vento do METAR (campos numéricos ou texto bruto), tratando "VRB" sem gerar NaN. */
function parseWind(metar) {
  const raw = metar ? metarRawText(metar) : "";
  const match = raw.match(/\b(VRB|\d{3})(\d{2,3})(?:G\d{2,3})?KT\b/i);
  const rawDir = match ? match[1].toUpperCase() : null;
  const isVariable = Boolean((metar && String(metar.wdir).toUpperCase() === "VRB") || rawDir === "VRB");

  let dir = NaN;
  if (!isVariable && metar && metar.wdir != null && metar.wdir !== "") dir = Number(metar.wdir);
  else if (!isVariable && rawDir) dir = Number(rawDir);

  let speed = 0;
  if (metar && metar.wspd != null && Number.isFinite(Number(metar.wspd))) speed = Math.round(Number(metar.wspd));
  else if (match) speed = Math.round(Number(match[2]));

  return { dir, speed, isVariable };
}

function describeWind({ dir, speed, isVariable }) {
  if (isVariable) return ` (VRB ${speed}kt)`;
  if (speed === 0) return " (CALMO)";
  if (Number.isFinite(dir)) return ` (${String(Math.round(dir)).padStart(3, "0")}°/${speed}kt)`;
  return "";
}
