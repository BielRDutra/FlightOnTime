/**
 * Leitura dos METAR da base, dos vizinhos e das principais bases do Brasil: pelo
 * servidor (/api/metar?scope=br) e, em último caso, direto da aviationweather.gov.
 */

import { MAIN_METAR_STATIONS } from "../config/airport-catalog.js";
import { METAR_STATION_IDS } from "../config/base-airport.js";
import { getJson } from "./http.js";

/** Base e vizinhos (podem não estar entre as principais) + principais bases do Brasil. */
const LOCAL_STATIONS = METAR_STATION_IDS.join(",");
const STATIONS = [...new Set([...METAR_STATION_IDS, ...MAIN_METAR_STATIONS])].join(",");
const DIRECT_METAR_URL = `https://aviationweather.gov/api/data/metar?ids=${STATIONS}&format=json`;

/** @returns {Promise<object[] | null>} lista de METAR ou null se nenhuma fonte respondeu */
export async function fetchMetars() {
  try {
    const proxy = await getJson(`/api/metar?scope=br&ids=${LOCAL_STATIONS}`, { cache: "no-store" });
    if (proxy.ok && Array.isArray(proxy.metars) && proxy.metars.length) {
      return proxy.metars;
    }
    const direct = await fetch(DIRECT_METAR_URL);
    if (direct.ok) {
      const list = await direct.json();
      if (Array.isArray(list) && list.length) return list;
    }
  } catch (_err) {
    // Offline
  }
  return null;
}
