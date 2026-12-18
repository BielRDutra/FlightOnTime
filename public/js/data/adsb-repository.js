/**
 * Leitura das aeronaves: primeiro pelo servidor (/api/adsb), depois direto pelo navegador.
 */

import { BASE } from "../config/base-airport.js";
import { getJson, getJsonIfOk } from "./http.js";

const MONITOR_RADIUS_NM = 250;

// Fonte aberta com CORS liberado, consultada quando o servidor não responde.
// (adsb.fi não libera CORS; Flightradar24, OpenSky e airplanes.live foram removidos por termos de uso.)
const DIRECT_SOURCE = { name: "adsb.lol", url: `https://api.adsb.lol/v2/point/${BASE.lat}/${BASE.lon}/${MONITOR_RADIUS_NM}` };

/**
 * @returns {Promise<{aircraft: object[], sourceLabel: string}>}
 */
export async function fetchAircraft() {
  const proxy = await getJson(`/api/adsb?base=${BASE.icao}`, { cache: "no-store" });
  if (proxy.ok && Array.isArray(proxy.ac)) {
    return { aircraft: proxy.ac, sourceLabel: `ADS-B Ao Vivo (${proxy.source})` };
  }
  const json = await getJsonIfOk(DIRECT_SOURCE.url, { mode: "cors" });
  if (!Array.isArray(json.ac)) throw new Error("Fonte ADS-B sem dados");
  return { aircraft: json.ac, sourceLabel: `ADS-B Direto (${DIRECT_SOURCE.name})` };
}
