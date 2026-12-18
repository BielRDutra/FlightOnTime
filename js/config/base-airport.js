/**
 * Aeroporto base: o aeroporto analisado agora (radar, METAR e detecções).
 *
 * Vem das configurações gravadas no aparelho e é resolvido uma vez, quando o app
 * abre: trocar de base grava a escolha e recarrega a página.
 *
 * As regras foram calibradas em Brasília (3.497 ft). Os limites de altitude são
 * levados para a base com ``aboveBase``, que mantém a mesma altura sobre a pista.
 */

import { settingsRepository } from "../data/settings-repository.js";
import { haversineNM } from "../utils/geo.js";
import { BRAZIL_AIRPORTS, DEFAULT_BASE_ICAO, findBrazilAirport } from "./airports.js";

/** Elevação de Brasília, onde os limites de altitude foram calibrados. */
const CALIBRATION_ELEVATION_FT = 3497;
const REGIONAL_COUNT = 4;
const REGIONAL_MAX_DIST_NM = 350;
/** Aeroportos cujo tráfego de chegada/saída cruza a faixa de órbitas (30–87 NM). */
const HOLDING_NEIGHBOR_MAX_DIST_NM = 107;
/** Alternado usado na simulação: longe o bastante para não ser "a mesma área". */
const SIM_ALTERNATE_MIN_NM = 60;
const SIM_ALTERNATE_MAX_NM = 300;

function readBaseIcao() {
  try {
    return settingsRepository.read().baseAirport;
  } catch (_err) {
    return DEFAULT_BASE_ICAO;
  }
}

const isMajor = (apt) => apt.size !== "small";

function byDistanceFrom(origin) {
  return BRAZIL_AIRPORTS
    .filter((apt) => apt.icao !== origin.icao)
    .map((apt) => ({ apt, distNM: haversineNM(origin.lat, origin.lon, apt.lat, apt.lon) }))
    .sort((a, b) => a.distNM - b.distNM);
}

/** Rumos das cabeceiras (os dois sentidos de cada pista, sem repetir). */
function runwayHeadings(airport) {
  const headings = [];
  for (const rwy of airport.runways) {
    for (const hdg of [rwy.hdg, (rwy.hdg + 180) % 360]) {
      const rounded = Math.round(hdg * 10) / 10;
      if (!headings.some((h) => Math.abs(((h - rounded + 540) % 360) - 180) < 3)) headings.push(rounded);
    }
  }
  return Object.freeze(headings);
}

function regionalAirports(airport, nearby) {
  if (airport.regional) return airport.regional.map(findBrazilAirport).filter(Boolean);
  const inRange = nearby.filter(({ distNM }) => distNM <= REGIONAL_MAX_DIST_NM);
  const major = inRange.filter(({ apt }) => isMajor(apt));
  const pick = major.length >= REGIONAL_COUNT ? major : [...major, ...inRange.filter(({ apt }) => !isMajor(apt))];
  return pick.slice(0, REGIONAL_COUNT).map(({ apt }) => apt);
}

const baseAirport = findBrazilAirport(readBaseIcao()) || findBrazilAirport(DEFAULT_BASE_ICAO);
const nearby = byDistanceFrom(baseAirport);

export const BASE = Object.freeze({
  ...baseAirport,
  isDefault: baseAirport.icao === DEFAULT_BASE_ICAO,
  runwayHeadings: runwayHeadings(baseAirport)
});

/** Diferença de elevação entre a base e Brasília (0 em Brasília). */
export const BASE_ALT_OFFSET_FT = BASE.elevFt - CALIBRATION_ELEVATION_FT;

/** Altitude calibrada em Brasília convertida para a mesma altura sobre a base. */
export function aboveBase(calibratedAltFt) {
  return calibratedAltFt + BASE_ALT_OFFSET_FT;
}

/** Aeroportos vizinhos mostrados no mapa e no METAR. */
export const REGIONAL_AIRPORTS = Object.freeze(regionalAirports(baseAirport, nearby));

/** Base + vizinhos, na ordem em que aparecem no mapa. */
export const MONITORED_AIRPORTS = Object.freeze([BASE, ...REGIONAL_AIRPORTS]);

/** Estações consultadas no METAR. */
export const METAR_STATION_IDS = Object.freeze(MONITORED_AIRPORTS.map((apt) => apt.icao));

/** Aeroportos cujo tráfego normal faz curvas parecidas com órbita (ex.: Goiânia para Brasília). */
export const HOLDING_NEIGHBORS = Object.freeze(
  nearby.filter(({ apt, distNM }) => isMajor(apt) && distNM <= HOLDING_NEIGHBOR_MAX_DIST_NM).map(({ apt }) => apt)
);

/** Alternado usado pelo simulador (Goiânia, em Brasília). */
export const SIMULATION_ALTERNATE = (
  nearby.find(({ apt, distNM }) => isMajor(apt) && distNM >= SIM_ALTERNATE_MIN_NM && distNM <= SIM_ALTERNATE_MAX_NM) ||
  nearby.find(({ distNM }) => distNM >= SIM_ALTERNATE_MIN_NM) ||
  nearby[0]
).apt;
