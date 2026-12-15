/**
 * Consulta origem/destino de voos ainda sem rota conhecida (POST /api/routes).
 */

import { postJson } from "./http.js";

const MAX_QUERY_SIZE = 30;
const MIN_CALLSIGN_LENGTH = 4;

/**
 * Busca rotas das aeronaves que ainda não têm uma.
 * @param {object[]} aircraftList aeronaves cruas do ADS-B
 * @param {(callsign: string) => boolean} hasRoute
 * @returns {Promise<Array<{callsign: string, origin: string, destination: string, stops: string[]}>>}
 */
export async function fetchMissingRoutes(aircraftList, hasRoute) {
  const planes = selectPlanesWithoutRoute(aircraftList, hasRoute);
  if (!planes.length) return [];
  try {
    const json = await postJson("/api/routes", { planes });
    return json.ok && Array.isArray(json.routes) ? json.routes.map(parseRoute).filter(Boolean) : [];
  } catch (_err) {
    return []; // A detecção continua funcionando sem as rotas
  }
}

function selectPlanesWithoutRoute(aircraftList, hasRoute) {
  const planes = [];
  for (const ac of aircraftList) {
    const callsign = String(ac.flight || "").trim().toUpperCase();
    if (callsign.length >= MIN_CALLSIGN_LENGTH && !hasRoute(callsign) && ac.lat != null && ac.lon != null) {
      planes.push({ callsign, lat: ac.lat, lng: ac.lon });
    }
    if (planes.length >= MAX_QUERY_SIZE) break;
  }
  return planes;
}

/**
 * O routeset pode responder em dois formatos: ``airport_codes`` ou ``_airports``.
 * Rotas com escala (ex.: SBGR → SBBR → SBGO) guardam as escalas em ``stops``:
 * pousar numa escala não é alternado.
 */
function parseRoute(item) {
  const codes = item.airport_codes;
  if (item.callsign && Array.isArray(codes) && codes.length >= 2) {
    return toRoute(item.callsign, codes);
  }
  const callsign = item.callsign || item._airports?.[0]?.callsign;
  const airports = item._airports || codes || [];
  if (callsign && airports.length >= 2 && airports[0].icao) {
    return toRoute(callsign, airports.map((apt) => apt.icao));
  }
  return null;
}

function toRoute(callsign, codes) {
  return { callsign, origin: codes[0], destination: codes[codes.length - 1], stops: codes.slice(1, -1) };
}
