/**
 * Receptores de fonia VHF (Icecast/MP3): status e repasse do áudio.
 */

import { ATC_STATUS_CACHE_TTL_MS, USER_AGENT } from "../config.js";
import { KeyedTtlCache } from "../infra/cache.js";

export const DEFAULT_STATION_ID = "BSB_1285";

export const ATC_STREAMS = Object.freeze({
  BSB_1285: "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB",
  BSB_1340: "https://ssl1.transmissaodigital.com:20107/134.0RCB",
  SP_12905: "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB",
  SP_12045: "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB",
  SP_1349: "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB",
  SP_13385: "https://ssl1.transmissaodigital.com:20106/APP133.85RCB",
  CWB_1351: "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta",
  VCP_13625: "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB"
});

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
  constructor({ stations = ATC_STREAMS, cacheTtlMs = ATC_STATUS_CACHE_TTL_MS } = {}) {
    this.stations = stations;
    this.cache = new KeyedTtlCache(cacheTtlMs, { maxKeys: 1 });
  }

  getStatus() {
    return this.cache.getOrCompute("all", async () => {
      const results = await Promise.all(Object.entries(this.stations).map(([id, url]) => probeStation(id, url)));
      return { ok: true, checked_at: Date.now() / 1000, stations: Object.fromEntries(results.map((r) => [r.station, r])) };
    });
  }

  findStreamUrl(stationId) {
    return Object.hasOwn(this.stations, stationId) ? this.stations[stationId] : null;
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
