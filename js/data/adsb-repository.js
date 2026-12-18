/**
 * Leitura das aeronaves: primeiro pelo servidor (/api/adsb), depois direto pelo navegador.
 */

import { BASE } from "../config/base-airport.js";
import { GROUND } from "../utils/format.js";
import { getJson, getJsonIfOk } from "./http.js";

const MONITOR_RADIUS_NM = 250;
const FEET_PER_METER = 3.28084;
const KNOTS_PER_MS = 1.94384;
const FPM_PER_MS = 196.8504;

// Fontes com CORS liberado, consultadas quando o servidor não responde
const DIRECT_SOURCES = [
  { name: "adsb.lol", url: `https://api.adsb.lol/v2/point/${BASE.lat}/${BASE.lon}/${MONITOR_RADIUS_NM}` },
  { name: "airplanes.live", url: `https://api.airplanes.live/v2/point/${BASE.lat}/${BASE.lon}/${MONITOR_RADIUS_NM}` }
];
/** Retângulo de ~250 NM ao redor da base (graus de longitude encolhem com a latitude). */
const LAT_SPAN_DEG = MONITOR_RADIUS_NM / 60;
const LON_SPAN_DEG = LAT_SPAN_DEG / Math.cos((BASE.lat * Math.PI) / 180);
const OPENSKY_URL = "https://opensky-network.org/api/states/all" +
  `?lamin=${(BASE.lat - LAT_SPAN_DEG).toFixed(2)}&lomin=${(BASE.lon - LON_SPAN_DEG).toFixed(2)}` +
  `&lamax=${(BASE.lat + LAT_SPAN_DEG).toFixed(2)}&lomax=${(BASE.lon + LON_SPAN_DEG).toFixed(2)}`;

/**
 * @returns {Promise<{aircraft: object[], sourceLabel: string}>}
 */
export async function fetchAircraft() {
  const proxy = await getJson(`/api/adsb?base=${BASE.icao}`, { cache: "no-store" });
  if (proxy.ok && Array.isArray(proxy.ac)) {
    return { aircraft: proxy.ac, sourceLabel: `ADS-B Ao Vivo (${proxy.source})` };
  }
  const direct = await fetchAircraftFromBrowser();
  return { aircraft: direct.ac, sourceLabel: `ADS-B Direto (${direct.source})` };
}

async function fetchAircraftFromBrowser() {
  for (const source of DIRECT_SOURCES) {
    try {
      const json = await getJsonIfOk(source.url, { mode: "cors" });
      if (Array.isArray(json.ac)) return { source: source.name, ac: json.ac };
    } catch (_err) {
      // Tenta a próxima fonte
    }
  }
  return { source: "opensky", ac: await fetchOpenSky() };
}

async function fetchOpenSky() {
  const response = await fetch(OPENSKY_URL);
  if (!response.ok) throw new Error("Todas as fontes ADS-B falharam");
  const json = await response.json();
  return (json.states || [])
    .filter((s) => s[5] != null && s[6] != null)
    .map(openSkyStateToAircraft);
}

// Estado OpenSky: [0]icao24 [1]callsign [5]lon [6]lat [7]alt(m) [8]on_ground
// [9]velocidade(m/s) [10]proa [11]razão vertical(m/s) [14]squawk
function openSkyStateToAircraft(s) {
  return {
    hex: String(s[0] || "").trim().toLowerCase(),
    flight: String(s[1] || "").trim(),
    lon: s[5],
    lat: s[6],
    alt_baro: s[8] ? GROUND : (s[7] != null ? Math.round(s[7] * FEET_PER_METER) : null),
    gs: s[9] != null ? Math.round(s[9] * KNOTS_PER_MS) : null,
    track: s[10],
    baro_rate: s[11] != null ? Math.round(s[11] * FPM_PER_MS) : null,
    squawk: s[14]
  };
}
