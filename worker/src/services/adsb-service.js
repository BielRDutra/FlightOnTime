/**
 * Leitura agregada de aeronaves ao redor de uma base, de várias fontes ADS-B em paralelo.
 *
 * - Flightradar24: maior cobertura no Brasil e origem/destino dos voos.
 * - adsb.lol: dados abertos (ODbL 1.0); 500 consultas/dia por IP sem chave, mais com
 *   `ADSBLOL_API_KEY` (chave gratuita em https://www.adsb.lol/mmb).
 * - adsb.fi: open data com citação.
 * Quando uma fonte responde 429, ela fica em pausa pelo tempo pedido e as outras seguem.
 */

import { ADSB_CACHE_TTL_MS } from "../config.js";
import { monitorArea } from "../domain/airports.js";
import { KeyedTtlCache, isOkPayload } from "../infra/cache.js";
import { UpstreamError, fetchJson, logError } from "../infra/http.js";
import { normalizeAdsbV2, normalizeFr24 } from "./adsb-normalizers.js";

const SOURCE_TIMEOUT_MS = 5500;
/** Sem Retry-After, espera 10 min antes de tentar de novo uma fonte que limitou. */
const DEFAULT_COOLDOWN_MS = 10 * 60_000;
const HTTP_TOO_MANY_REQUESTS = 429;

function fr24Url({ bounds: b }) {
  return (
    "https://data-cloud.flightradar24.com/zones/fcgi/feed.js" +
    `?bounds=${b.latMax},${b.latMin},${b.lonMin},${b.lonMax}&faa=1&satellite=1&mlat=1&flarm=1` +
    "&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=14400&gliders=0&stats=1"
  );
}

/** @typedef {{name: string, url: (area: object) => string, normalize: (payload: any) => object[], headers?: (env: object) => Record<string,string>}} AdsbSource */

/** Ordem de mesclagem: cada fonte seguinte sobrescreve a telemetria das anteriores. */
export const ADSB_SOURCES = Object.freeze([
  { name: "FR24", url: fr24Url, normalize: normalizeFr24 },
  {
    name: "ADSB.lol",
    url: (a) => `https://api.adsb.lol/v2/point/${a.lat}/${a.lon}/${a.radiusNm}`,
    normalize: (payload) => normalizeAdsbV2(payload, "ADSB.lol"),
    headers: (env) => (env?.ADSBLOL_API_KEY ? { "x-api-key": env.ADSBLOL_API_KEY } : {})
  },
  {
    name: "ADSB.fi",
    url: (a) => `https://opendata.adsb.fi/api/v3/lat/${a.lat}/lon/${a.lon}/dist/${a.radiusNm}`,
    normalize: (payload) => normalizeAdsbV2(payload, "ADSB.fi")
  }
]);

/** Ordem em que as fontes ativas aparecem para o usuário. */
export const DISPLAY_ORDER = Object.freeze(["FR24", "ADSB.fi", "ADSB.lol"]);

// Campos de posição/telemetria: atualizados sempre que a fonte traz um valor.
const TELEMETRY_FIELDS = ["lat", "lon", "alt_baro", "gs", "track", "baro_rate", "source"];
// Metadados: só atualizados quando a fonte traz um valor não vazio.
const METADATA_FIELDS = ["flight", "alt_geom", "squawk", "r", "t", "origin", "destination"];

/** Deduplica aeronaves por hex/callsign/matrícula, combinando os dados das fontes. */
export function mergeAircraft(listsInPriorityOrder) {
  const merged = new Map();
  for (const list of listsInPriorityOrder) {
    for (const item of list) {
      const key = item.hex || item.flight || item.r;
      if (!key) continue;
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, { ...item });
        continue;
      }
      for (const name of TELEMETRY_FIELDS) if (item[name] != null) existing[name] = item[name];
      for (const name of METADATA_FIELDS) if (item[name]) existing[name] = item[name];
    }
  }
  return [...merged.values()];
}

/** Recurso `/api/adsb`: somente leitura, com cache por base. */
export class AdsbService {
  /**
   * @param {{sources?: AdsbSource[], cacheTtlMs?: number, fetcher?: typeof fetchJson, now?: () => number}} [options]
   */
  constructor({ sources = ADSB_SOURCES, cacheTtlMs = ADSB_CACHE_TTL_MS, fetcher = fetchJson, now = () => Date.now() } = {}) {
    this.sources = sources;
    this.fetcher = fetcher;
    this.now = now;
    this.cooldownUntil = new Map(); // fonte -> instante (ms) até quando não consultar
    this.cache = new KeyedTtlCache(cacheTtlMs, { shouldStore: isOkPayload, now });
  }

  listAircraft(base, env = {}) {
    const area = monitorArea(base);
    return this.cache.getOrCompute(area.icao, () => this._fetchAll(area, env));
  }

  async _fetchAll(area, env) {
    const { results, errors } = await this._fetchSources(area, env);
    const active = this.sources.map((s) => s.name).filter((name) => results.get(name)?.length);
    if (!results.size) return { ok: false, fallback_client: true, errors, ac: [] };

    const display = DISPLAY_ORDER.filter((name) => active.includes(name));
    return {
      ok: true,
      source: display.length ? display.join(" + ") : "Sem fontes",
      sources_active: display,
      base: area.icao,
      now: this.now() / 1000,
      ac: mergeAircraft(active.map((name) => results.get(name))),
      errors
    };
  }

  async _fetchSources(area, env) {
    const results = new Map();
    const errors = [];
    const now = this.now();
    const available = this.sources.filter((s) => (this.cooldownUntil.get(s.name) || 0) <= now);
    for (const s of this.sources) if (!available.includes(s)) errors.push(`${s.name}: limite diário atingido`);

    const settled = await Promise.allSettled(
      available.map((s) =>
        this.fetcher(s.url(area), { timeoutMs: SOURCE_TIMEOUT_MS, headers: s.headers?.(env) ?? {} }).then(s.normalize)
      )
    );
    settled.forEach((outcome, i) => {
      const { name } = available[i];
      if (outcome.status === "fulfilled") {
        results.set(name, outcome.value);
      } else if (outcome.reason instanceof UpstreamError && outcome.reason.status === HTTP_TOO_MANY_REQUESTS) {
        // Respeita o limite da fonte em vez de insistir
        const waitMs = outcome.reason.retryAfterS ? outcome.reason.retryAfterS * 1000 : DEFAULT_COOLDOWN_MS;
        this.cooldownUntil.set(name, this.now() + waitMs);
        errors.push(`${name}: limite diário atingido`);
      } else {
        logError(`fonte ${name}`, outcome.reason);
        errors.push(`${name}: indisponível`);
      }
    });
    return { results, errors };
  }
}
