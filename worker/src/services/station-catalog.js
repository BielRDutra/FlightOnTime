/**
 * Catálogo das estações VHF e dos avisos que o site público mostra.
 *
 * Lê do banco D1 (editado no painel de administração) com cache curto. Se o
 * banco não existir, falhar ou estiver sem estações, usa a lista embutida:
 * o rádio nunca fica sem estação por causa do painel.
 */

import { AdminRepository } from "../data/admin-repository.js";
import { safeStreamUrl } from "../domain/admin-records.js";
import { KeyedTtlCache } from "../infra/cache.js";
import { logError } from "../infra/http.js";

export const CATALOG_CACHE_TTL_MS = 30_000;

/** Estações embutidas (as mesmas da semente do banco). */
export const DEFAULT_STATIONS = Object.freeze([
  { id: "BSB_1285", region: "BSB", name: "Centro Brasília", description: "Área Brasília (ACC-BS)", freq: "128.500", stream_url: "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB" },
  { id: "BSB_1340", region: "BSB", name: "Brasília Setor", description: "Setor Brasília", freq: "134.000", stream_url: "https://ssl1.transmissaodigital.com:20107/134.0RCB" },
  { id: "SP_1349", region: "SP", name: "Aproximação SP Setor 1", description: "APP São Paulo", freq: "134.900", stream_url: "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB" },
  { id: "SP_13385", region: "SP", name: "Aproximação SP Setor 2", description: "APP São Paulo", freq: "133.850", stream_url: "https://ssl1.transmissaodigital.com:20106/APP133.85RCB" },
  { id: "SP_12905", region: "SP", name: "Controle SP", description: "Controle São Paulo", freq: "129.050", stream_url: "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB" },
  { id: "SP_12045", region: "SP", name: "Controle SP 2", description: "Controle São Paulo", freq: "120.450", stream_url: "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB" },
  { id: "CWB_1351", region: "CWB", name: "Centro Curitiba", description: "ACC Curitiba", freq: "135.100", stream_url: "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta" },
  { id: "VCP_13625", region: "VCP", name: "Campinas Viracopos", description: "Pátio Azul / SBKP", freq: "136.250", stream_url: "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB" }
].map(Object.freeze));

/** Só os campos que o público precisa ver. */
const publicStation = ({ id, region, name, description, freq, stream_url }) => ({ id, region, name, description, freq, stream_url });

export class StationCatalog {
  constructor({ cacheTtlMs = CATALOG_CACHE_TTL_MS, now = Date.now } = {}) {
    this.now = now;
    this.stationCache = new KeyedTtlCache(cacheTtlMs, { maxKeys: 1, now });
    this.noticeCache = new KeyedTtlCache(cacheTtlMs, { maxKeys: 1, now });
  }

  /** Estações ativas, na ordem do painel. */
  async listStations(env) {
    if (!env?.DB) return DEFAULT_STATIONS;
    return this.stationCache.getOrCompute("stations", async () => {
      try {
        const rows = await new AdminRepository(env.DB, { now: this.now }).listStations({ onlyEnabled: true });
        // Confere o link de novo na leitura: o servidor só abre endereços seguros
        const stations = rows.filter((row) => safeStreamUrl(row.stream_url)).map(publicStation);
        return stations.length ? stations : DEFAULT_STATIONS;
      } catch (error) {
        logError("catálogo de estações", error);
        return DEFAULT_STATIONS;
      }
    });
  }

  async findStreamUrl(env, stationId) {
    const station = (await this.listStations(env)).find((s) => s.id === stationId);
    return station ? station.stream_url : null;
  }

  /** Avisos ativos agora (lista vazia sem banco). */
  async listNotices(env) {
    if (!env?.DB) return [];
    return this.noticeCache.getOrCompute("notices", async () => {
      try {
        return await new AdminRepository(env.DB, { now: this.now }).listLiveNotices();
      } catch (error) {
        logError("avisos", error);
        return [];
      }
    });
  }
}
