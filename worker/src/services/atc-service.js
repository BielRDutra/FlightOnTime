/**
 * Receptores de fonia VHF (Icecast/MP3): status e repasse do áudio.
 * A lista de estações vem do catálogo (banco do painel ou lista embutida).
 */

import { ATC_STATUS_CACHE_TTL_MS, USER_AGENT } from "../config.js";
import { KeyedTtlCache } from "../infra/cache.js";

export const DEFAULT_STATION_ID = "BSB_1285";

const PROBE_TIMEOUT_MS = 3500;
const STREAM_CONNECT_TIMEOUT_MS = 20_000;
const DEFAULT_AUDIO_TYPE = "audio/mpeg";
const ALLOWED_AUDIO_PREFIXES = ["audio/", "application/ogg", "application/octet-stream"];
const STREAM_HEADERS = { "User-Agent": USER_AGENT, "Icy-MetaData": "0" };

/** Só repassa Content-Type de áudio; qualquer outro vira audio/mpeg. */
export function safeAudioContentType(upstreamType) {
  const type = String(upstreamType || "");
  return ALLOWED_AUDIO_PREFIXES.some((prefix) => type.toLowerCase().startsWith(prefix)) ? type : DEFAULT_AUDIO_TYPE;
}

/** Testa conectividade e latência de um receptor (lê só o primeiro pedaço do áudio). */
async function probeStation(stationId, url) {
  const startedAt = Date.now();
  const elapsed = () => Math.max(1, Date.now() - startedAt);
  try {
    const response = await fetch(url, { headers: STREAM_HEADERS, signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    const reader = response.body?.getReader();
    const first = reader ? await reader.read() : { value: null };
    reader?.cancel().catch(() => {});
    return {
      station: stationId,
      online: response.status === 200 && Boolean(first.value?.length),
      latency_ms: elapsed(),
      status: response.status
    };
  } catch (error) {
    return { station: stationId, online: false, latency_ms: elapsed(), error: error?.name || "Error" };
  }
}

/** Recurso `/api/atc-status` (com cache) e abertura dos streams. */
export class AtcService {
  /**
   * @param {{catalog: {listStations: (env: object) => Promise<Array<{id: string, stream_url: string}>>}, cacheTtlMs?: number}} options
   */
  constructor({ catalog, cacheTtlMs = ATC_STATUS_CACHE_TTL_MS }) {
    this.catalog = catalog;
    this.cache = new KeyedTtlCache(cacheTtlMs, { maxKeys: 1 });
  }

  getStatus(env) {
    return this.cache.getOrCompute("all", async () => {
      const stations = await this.catalog.listStations(env);
      const results = await Promise.all(stations.map((s) => probeStation(s.id, s.stream_url)));
      return { ok: true, checked_at: Date.now() / 1000, stations: Object.fromEntries(results.map((r) => [r.station, r])) };
    });
  }

  /** Abre o stream de áudio; o corpo é repassado ao cliente sem passar pela CPU do Worker. */
  async openStation(url) {
    // O tempo limite vale só para conectar: depois o áudio segue enquanto o cliente ouvir.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), STREAM_CONNECT_TIMEOUT_MS);
    try {
      const response = await fetch(url, { headers: STREAM_HEADERS, signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
      return response;
    } finally {
      clearTimeout(timer);
    }
  }
}
