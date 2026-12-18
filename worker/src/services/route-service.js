/**
 * Origem/destino de voos sem rota no feed, pelo routeset do adsb.lol.
 * (O FR24 já traz a rota da maioria dos voos; isto cobre o resto.)
 */

import { MAX_ROUTE_PLANES } from "../config.js";
import { fetchJson, logError } from "../infra/http.js";

const ROUTESET_URL = "https://api.adsb.lol/api/0/routeset";
const ROUTESET_TIMEOUT_MS = 6000;
const CALLSIGN_RE = /^[A-Z0-9]{2,10}$/;

const isCoordinate = (value, limit) => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;

/** Valida o pedido antes de repassá-lo ao adsb.lol. */
export function sanitizePlanes(rawPlanes) {
  if (!Array.isArray(rawPlanes)) return [];
  const clean = [];
  for (const item of rawPlanes.slice(0, MAX_ROUTE_PLANES)) {
    if (!item || typeof item !== "object") continue;
    const callsign = String(item.callsign ?? "").trim().toUpperCase();
    if (!CALLSIGN_RE.test(callsign) || !isCoordinate(item.lat, 90) || !isCoordinate(item.lng, 180)) continue;
    clean.push({ callsign, lat: item.lat, lng: item.lng });
  }
  return clean;
}

/** Recurso `/api/routes`: consulta (o POST carrega a lista de voos, não cria nada). */
export class RouteService {
  constructor({ fetcher = fetchJson } = {}) {
    this.fetcher = fetcher;
  }

  async findRoutes(body) {
    const planes = sanitizePlanes(body?.planes);
    if (!planes.length) return { ok: true, routes: [] };
    try {
      const data = await this.fetcher(ROUTESET_URL, { method: "POST", body: { planes }, timeoutMs: ROUTESET_TIMEOUT_MS });
      return { ok: true, routes: Array.isArray(data) ? data : [] };
    } catch (error) {
      logError("routeset", error);
      return { ok: false, fallback_client: true, error: "Rotas indisponíveis", routes: [] };
    }
  }
}
