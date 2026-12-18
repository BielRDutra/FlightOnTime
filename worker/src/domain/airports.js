/**
 * Aeroportos de referência: área monitorada por base, estações METAR e IATA -> ICAO.
 * O catálogo é o mesmo usado pelo Web App (public/js/config/airport-catalog.js).
 */

import { AIRPORT_CATALOG, MAIN_METAR_STATIONS } from "../../../public/js/config/airport-catalog.js";

export const DEFAULT_BASE = "SBBR";
export const MONITOR_RADIUS_NM = 250;
const NM_PER_DEGREE = 60;

const CATALOG_BY_ICAO = new Map(AIRPORT_CATALOG.map((apt) => [apt.icao, apt]));

/**
 * @typedef {{icao: string, lat: number, lon: number, radiusNm: number,
 *   bounds: {latMin: number, latMax: number, lonMin: number, lonMax: number}}} MonitorArea
 */

const round2 = (value) => Math.round(value * 100) / 100;

function areaAround(icao, lat, lon) {
  const latSpan = MONITOR_RADIUS_NM / NM_PER_DEGREE;
  const lonSpan = latSpan / Math.cos((lat * Math.PI) / 180);
  return Object.freeze({
    icao,
    lat,
    lon,
    radiusNm: MONITOR_RADIUS_NM,
    bounds: Object.freeze({
      latMin: round2(lat - latSpan),
      latMax: round2(lat + latSpan),
      lonMin: round2(lon - lonSpan),
      lonMax: round2(lon + lonSpan)
    })
  });
}

// Brasília mantém o centro e o retângulo usados desde a primeira versão.
const BRASILIA = Object.freeze({
  icao: DEFAULT_BASE,
  lat: -15.8711,
  lon: -47.9186,
  radiusNm: MONITOR_RADIUS_NM,
  bounds: Object.freeze({ latMin: -21.5, latMax: -9.5, lonMin: -54.5, lonMax: -42.0 })
});

/** Área da base pedida; código desconhecido ou vazio volta para Brasília. */
export function monitorArea(icao) {
  const code = String(icao ?? "").trim().toUpperCase();
  const apt = CATALOG_BY_ICAO.get(code);
  if (code === DEFAULT_BASE || !apt) return BRASILIA;
  return areaAround(code, apt.lat, apt.lon);
}

// --- METAR -------------------------------------------------------------------
/** SBBR e seus alternados principais (Goiânia, Confins, Uberlândia, Palmas). */
export const DEFAULT_METAR_STATIONS = Object.freeze(["SBBR", "SBGO", "SBCF", "SBUL", "SBPJ"]);
export const MAX_METAR_STATIONS = 8;
const METAR_SCOPE_BRAZIL = "br";
const ICAO_RE = /^[A-Z]{4}$/;

/**
 * Estações pedidas em `ids=SBGR,SBSP` e, com `scope=br`, as principais bases do Brasil.
 * Em `ids` entram só códigos ICAO, sem repetir, no máximo 8 (base e vizinhos).
 * Sem nenhuma estação válida, volta para as de Brasília.
 */
export function parseMetarStations(rawIds, scope = "") {
  const requested = parseIds(rawIds);
  if (String(scope ?? "").trim().toLowerCase() === METAR_SCOPE_BRAZIL) {
    return [...requested, ...MAIN_METAR_STATIONS.filter((code) => !requested.includes(code))];
  }
  return requested.length ? requested : [...DEFAULT_METAR_STATIONS];
}

function parseIds(raw) {
  const codes = [];
  for (const part of String(raw ?? "").toUpperCase().split(",")) {
    const code = part.trim();
    if (ICAO_RE.test(code) && !codes.includes(code)) codes.push(code);
  }
  return codes.slice(0, MAX_METAR_STATIONS);
}

// --- IATA -> ICAO (rotas do FR24 chegam em IATA) -----------------------------
/** Aeroportos fora do catálogo brasileiro que aparecem nas rotas. */
const EXTRA_IATA_TO_ICAO = Object.freeze({
  PLU: "SBBH", VDC: "SBVC", BRA: "SNBR", AUX: "SWGN", ROO: "SWRD", OPS: "SWSI", RVD: "SWLC", JTC: "SBAE", CLV: "SBCN",
  MIA: "KMIA", MCO: "KMCO", ATL: "KATL", IAH: "KIAH", DFW: "KDFW", JFK: "KJFK",
  BOG: "SKBO", PTY: "MPTO", LIM: "SPJC", SCL: "SCEL", EZE: "SAEZ", AEP: "SABE",
  MVD: "SUMU", ASU: "SGAS", VVI: "SLVR", LIS: "LPPT", MAD: "LEMD", CDG: "LFPG",
  FRA: "EDDF", LHR: "EGLL", DOH: "OTHH", DXB: "OMDB", CUN: "MMUN", PUJ: "MDPC"
});

export const IATA_TO_ICAO = Object.freeze({
  ...Object.fromEntries(AIRPORT_CATALOG.filter((apt) => apt.iata).map((apt) => [apt.iata, apt.icao])),
  ...EXTRA_IATA_TO_ICAO
});

/** Converte IATA para ICAO; outros códigos voltam normalizados; vazio vira null. */
export function toIcao(code) {
  const clean = String(code ?? "").trim().toUpperCase();
  if (!clean) return null;
  return clean.length === 3 ? IATA_TO_ICAO[clean] || clean : clean;
}
