/**
 * Conversores de cada fonte ADS-B para um formato único de aeronave.
 * Todos devolvem objetos com as mesmas chaves (veja `aircraft`), o formato
 * consumido pelo Web App.
 */

import { toIcao } from "../domain/airports.js";

export const GROUND = "ground";

/** Aeronave no formato unificado, com todos os campos presentes. */
function aircraft(source, fields) {
  return {
    hex: "",
    flight: "",
    lat: null,
    lon: null,
    alt_baro: null,
    alt_geom: null,
    gs: null,
    track: null,
    baro_rate: null,
    squawk: null,
    r: null,
    t: null,
    origin: null,
    destination: null,
    source,
    seen: 0,
    ...fields
  };
}

const text = (value) => String(value ?? "").trim();
const upperOrNull = (value) => text(value).toUpperCase() || null;
const isNum = (value) => typeof value === "number" && Number.isFinite(value);
const roundOrNull = (value, digits = 0) => {
  if (!isNum(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

// --- Flightradar24 -----------------------------------------------------------
// Cada aeronave é uma lista posicional:
// [0]hex [1]lat [2]lon [3]track [4]alt [5]gs [6]squawk [8]type [9]reg
// [11]origin(IATA) [12]destination(IATA) [13]flight [14]on_ground [15]vrate [16]callsign
const FR24 = Object.freeze({
  HEX: 0, LAT: 1, LON: 2, TRACK: 3, ALT: 4, SPEED: 5, SQUAWK: 6, TYPE: 8, REG: 9,
  ORIGIN: 11, DESTINATION: 12, FLIGHT_NUMBER: 13, ON_GROUND: 14, VRATE: 15, CALLSIGN: 16,
  MIN_FIELDS: 17
});

export function normalizeFr24(payload) {
  const out = [];
  for (const row of Object.values(payload ?? {})) {
    if (!Array.isArray(row) || row.length < FR24.MIN_FIELDS) continue;
    const lat = row[FR24.LAT];
    const lon = row[FR24.LON];
    if (!isNum(lat) || !isNum(lon)) continue;

    const hex = text(row[FR24.HEX]).toLowerCase();
    const registration = upperOrNull(row[FR24.REG]);
    const onGround = Boolean(row[FR24.ON_GROUND]);
    out.push(
      aircraft("FR24", {
        hex,
        flight: text(row[FR24.CALLSIGN] || row[FR24.FLIGHT_NUMBER] || registration || hex).toUpperCase(),
        lat,
        lon,
        alt_baro: onGround ? GROUND : roundOrNull(row[FR24.ALT]),
        gs: roundOrNull(row[FR24.SPEED], 1),
        track: roundOrNull(row[FR24.TRACK], 1),
        baro_rate: roundOrNull(row[FR24.VRATE]),
        squawk: text(row[FR24.SQUAWK]) || null,
        r: registration,
        t: upperOrNull(row[FR24.TYPE]),
        origin: toIcao(row[FR24.ORIGIN]),
        destination: toIcao(row[FR24.DESTINATION])
      })
    );
  }
  return out;
}

// --- Formato "v2" do ADS-B Exchange (adsb.fi, adsb.lol) ---------------------
export function normalizeAdsbV2(payload, source) {
  const items = payload?.ac ?? payload?.aircraft ?? [];
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (item?.lat == null || item?.lon == null) continue;
    out.push(
      aircraft(source, {
        hex: text(item.hex).toLowerCase(),
        flight: text(item.flight || item.r).toUpperCase(),
        lat: item.lat,
        lon: item.lon,
        alt_baro: item.alt_baro ?? null,
        alt_geom: item.alt_geom ?? null,
        gs: item.gs ?? null,
        track: item.track ?? null,
        // A adsb.fi manda só geom_rate em parte das aeronaves
        baro_rate: item.baro_rate ?? item.geom_rate ?? null,
        squawk: item.squawk ?? null,
        r: upperOrNull(item.r),
        t: upperOrNull(item.t),
        seen: item.seen ?? 0
      })
    );
  }
  return out;
}
