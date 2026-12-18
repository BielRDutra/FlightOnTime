/**
 * Boletins METAR (aviationweather.gov), com cache por conjunto de estações.
 */

import { METAR_CACHE_TTL_MS } from "../config.js";
import { KeyedTtlCache, isOkPayload } from "../infra/cache.js";
import { fetchJson, logError } from "../infra/http.js";

export const METAR_SOURCE = "aviationweather.gov";
const METAR_TIMEOUT_MS = 6000;
const metarUrl = (ids) => `https://aviationweather.gov/api/data/metar?ids=${ids}&format=json`;

/** Recurso `/api/metar`: somente leitura. */
export class MetarService {
  constructor({ cacheTtlMs = METAR_CACHE_TTL_MS, fetcher = fetchJson } = {}) {
    this.fetcher = fetcher;
    this.cache = new KeyedTtlCache(cacheTtlMs, { shouldStore: isOkPayload });
  }

  /** @param {string[]} stations */
  listMetars(stations) {
    const ids = stations.join(",");
    return this.cache.getOrCompute(ids, () => this._fetch(ids));
  }

  async _fetch(ids) {
    try {
      const data = await this.fetcher(metarUrl(ids), { timeoutMs: METAR_TIMEOUT_MS });
      if (!Array.isArray(data)) throw new Error("Formato METAR inesperado");
      return { ok: true, source: METAR_SOURCE, metars: data };
    } catch (error) {
      logError("METAR", error);
      return { ok: false, fallback_client: true, error: "METAR indisponível", metars: [] };
    }
  }
}
