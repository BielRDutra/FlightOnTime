/**
 * Interpretação de METAR: categoria de tempo, risco de alternância e pista ativa estimada em SBBR.
 */

import { SBBR, SBBR_RUNWAY_HEADING_11, SBBR_RUNWAY_HEADING_29 } from "../config/airports.js";
import { angleDiff, bearingDeg } from "../utils/geo.js";

export const WeatherClass = Object.freeze({ STORM: "wx-storm", IFR: "wx-ifr", VFR: "wx-vfr" });

export const MeteoRisk = Object.freeze({
  HIGH: { label: "ALTO - CB/TS", cssClass: "badge-risk-high" },
  MEDIUM: { label: "MODERADO", cssClass: "badge-risk-med" },
  LOW: { label: "BAIXO", cssClass: "badge-risk-low" }
});

const RUNWAYS_11 = "11L / 11R";
const RUNWAYS_29 = "29L / 29R";

export function metarStation(metar) {
  return metar.icaoId || metar.station_id || "---";
}

export function metarRawText(metar) {
  return metar.rawOb || metar.raw_text || "";
}

/** Cor do METAR na faixa superior: tempestade, IFR (teto/visibilidade baixos) ou VFR. */
export function classifyWeather(metar) {
  const raw = metarRawText(metar);
  if (/TS|CB|SQ|\+RA|FC|GR/i.test(raw)) return WeatherClass.STORM;
  const lowVisibility = (metar.visib != null && Number(metar.visib) < 3) || /BKN00|OVC00|OVC01/i.test(raw);
  return lowVisibility ? WeatherClass.IFR : WeatherClass.VFR;
}

/** Risco meteorológico de alternância em SBBR. */
export function assessMeteoRisk(sbbrMetar) {
  const raw = sbbrMetar.rawOb || "";
  if (/TS|CB|SQ|\+RA/i.test(raw)) return MeteoRisk.HIGH;
  const lowVisibility = sbbrMetar.visib != null && Number(sbbrMetar.visib) < 5;
  if (lowVisibility || Number(sbbrMetar.wgst || 0) >= 22) return MeteoRisk.MEDIUM;
  return MeteoRisk.LOW;
}

// ---------------------------------------------------------------------------
// Pista ativa
// ---------------------------------------------------------------------------
const FINAL_APPROACH = Object.freeze({
  maxDistNM: 16, minAltFt: 3400, maxAltFt: 7200, minGs: 95, corridorDeg: 28, trackDeg: 25
});
/** Vento de cauda (kt) na 11 a partir do qual a 29 passa a ser preferida. */
const TAILWIND_LIMIT_KT = 6;
const MIN_WIND_FOR_RUNWAY_KT = 6;

/**
 * Estima a cabeceira em uso: primeiro pelo fluxo real de aproximações,
 * depois pelo vento do METAR (a 11 é a preferencial).
 * @returns {string} ex.: "29L / 29R (270°/12kt)"
 */
export function estimateActiveRunway(flights, sbbrMetar) {
  const { score11, score29 } = scoreApproachFlow(flights);
  const wind = parseWind(sbbrMetar);

  let runways = RUNWAYS_11;
  if (score11 !== score29) {
    runways = score11 > score29 ? RUNWAYS_11 : RUNWAYS_29;
  } else if (!wind.isVariable && Number.isFinite(wind.dir) && wind.speed > MIN_WIND_FOR_RUNWAY_KT) {
    const tailwind11 = wind.speed * Math.cos(((wind.dir - SBBR_RUNWAY_HEADING_29) * Math.PI) / 180);
    runways = tailwind11 > TAILWIND_LIMIT_KT ? RUNWAYS_29 : RUNWAYS_11;
  }
  return `${runways}${sbbrMetar ? describeWind(wind) : ""}`;
}

/** Conta aeronaves em final alinhadas a cada cabeceira. */
function scoreApproachFlow(flights) {
  let score11 = 0;
  let score29 = 0;
  for (const fl of Array.isArray(flights) ? flights : []) {
    if (!isOnFinalApproach(fl)) continue;
    if (angleDiff(fl.track, SBBR_RUNWAY_HEADING_11) <= FINAL_APPROACH.trackDeg) score11 += 1;
    else if (angleDiff(fl.track, SBBR_RUNWAY_HEADING_29) <= FINAL_APPROACH.trackDeg) score29 += 1;
  }
  return { score11, score29 };
}

function isOnFinalApproach(fl) {
  if (fl.distSBBR == null || fl.distSBBR > FINAL_APPROACH.maxDistNM) return false;
  if (fl.alt == null || fl.alt < FINAL_APPROACH.minAltFt || fl.alt > FINAL_APPROACH.maxAltFt) return false;
  if (fl.gs == null || fl.gs < FINAL_APPROACH.minGs || fl.track == null) return false;
  const bearing = bearingDeg(SBBR.lat, SBBR.lon, fl.lat, fl.lon);
  return angleDiff(bearing, SBBR_RUNWAY_HEADING_29) <= FINAL_APPROACH.corridorDeg ||
    angleDiff(bearing, SBBR_RUNWAY_HEADING_11) <= FINAL_APPROACH.corridorDeg;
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
