/**
 * APK Android: o arquivo fica na última release do GitHub (publicada pelo
 * workflow "Build Android APK"); o servidor informa o status e redireciona o download.
 */

import {
  APK_DOWNLOAD_URL,
  APK_FILENAME,
  APK_STATUS_CACHE_TTL_MS,
  GITHUB_ACTIONS_URL,
  GITHUB_RAW_APK_URL,
  GITHUB_RELEASES_URL,
  USER_AGENT
} from "../config.js";
import { KeyedTtlCache } from "../infra/cache.js";
import { logError } from "../infra/http.js";

const BYTES_PER_MB = 1024 * 1024;
const PROBE_TIMEOUT_MS = 6000;

export const SyncNote = Object.freeze({
  READY: "APK pronto para download direto.",
  NOT_PUBLISHED: "APK ainda não publicado. Aguarde o GitHub Actions terminar (~2 min) e tente atualizar.",
  FETCH_FAILED: "Falha temporária ao consultar o GitHub; tente novamente em instantes."
});

/** Recurso `/api/apk-status` (leitura) e redirecionamento do download. */
export class ApkService {
  constructor({ cacheTtlMs = APK_STATUS_CACHE_TTL_MS } = {}) {
    this.cache = new KeyedTtlCache(cacheTtlMs, { maxKeys: 1, shouldStore: (info) => info.ready });
  }

  /** Tamanho do APK publicado (0 se ainda não houver release). */
  getInfo(force = false) {
    if (force) this.cache.entries.clear();
    return this.cache.getOrCompute("apk", async () => {
      try {
        const response = await fetch(APK_DOWNLOAD_URL, {
          method: "HEAD",
          redirect: "follow",
          headers: { "User-Agent": USER_AGENT },
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
        });
        const size = Number(response.headers.get("Content-Length") || 0);
        return { ready: response.ok, sizeBytes: response.ok ? size : 0, failed: false };
      } catch (error) {
        logError("status do APK", error);
        return { ready: false, sizeBytes: 0, failed: true };
      }
    });
  }

  async getStatus(origin, force = false) {
    const info = await this.getInfo(force);
    const note = info.ready ? SyncNote.READY : info.failed ? SyncNote.FETCH_FAILED : SyncNote.NOT_PUBLISHED;
    return {
      ok: true,
      ready: info.ready,
      filename: APK_FILENAME,
      size_bytes: info.sizeBytes,
      size_mb: info.sizeBytes > 0 ? Math.round((info.sizeBytes / BYTES_PER_MB) * 100) / 100 : 0,
      source_kind: info.ready ? "github-release" : "none",
      download_url: `/${APK_FILENAME}`,
      lan_url: `${origin}/${APK_FILENAME}`,
      lan_app_url: `${origin}/`,
      github_raw_url: GITHUB_RAW_APK_URL,
      github_releases_url: GITHUB_RELEASES_URL,
      github_actions_url: GITHUB_ACTIONS_URL,
      sync_note: note
    };
  }

  /** O download sai direto do GitHub: o Worker só redireciona. */
  downloadResponse() {
    return Response.redirect(APK_DOWNLOAD_URL, 302);
  }
}
