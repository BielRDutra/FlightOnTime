/**
 * Leitura dos METAR: pelo servidor (/api/metar) e, em último caso, direto da aviationweather.gov.
 */

import { METAR_STATION_IDS } from "../config/airports.js";
import { getJson } from "./http.js";

const DIRECT_METAR_URL = `https://aviationweather.gov/api/data/metar?ids=${METAR_STATION_IDS.join(",")}&format=json`;

/** @returns {Promise<object[] | null>} lista de METAR ou null se nenhuma fonte respondeu */
export async function fetchMetars() {
  try {
    const proxy = await getJson("/api/metar", { cache: "no-store" });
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
