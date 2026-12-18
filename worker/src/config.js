/**
 * Configuração do servidor (Cloudflare Worker): constantes da aplicação.
 * Valores que variam por ambiente chegam em `env` (veja wrangler.toml).
 */

export const SERVICE_NAME = "flight-on-time";
export const USER_AGENT = "FlightOnTime/1.0 (+https://github.com/BielRDutra/FlightOnTime)";

// --- APK Android (publicado como asset da última release no GitHub) ---------
export const APK_FILENAME = "Flight-on-time.apk";
export const GITHUB_REPO_WEB = "https://github.com/BielRDutra/FlightOnTime";
export const GITHUB_RAW_APK_URL = `${GITHUB_REPO_WEB}/raw/main/${APK_FILENAME}`;
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_WEB}/releases/latest`;
export const GITHUB_ACTIONS_URL = `${GITHUB_REPO_WEB}/actions`;
export const APK_DOWNLOAD_URL = `${GITHUB_REPO_WEB}/releases/latest/download/${APK_FILENAME}`;

// --- Limites de proteção contra abuso --------------------------------------
export const MAX_POST_BYTES = 32 * 1024;
export const MAX_UPSTREAM_BYTES = 20 * 1024 * 1024;
export const MAX_ROUTE_PLANES = 40;
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_PER_MIN = 120;
export const MAX_TRACKED_IPS = 5000;
export const MAX_STREAMS_PER_IP = 2;

// --- Cache em memória (por instância do Worker) ----------------------------
export const ADSB_CACHE_TTL_MS = 4_000;
export const METAR_CACHE_TTL_MS = 120_000;
export const ATC_STATUS_CACHE_TTL_MS = 30_000;
export const APK_STATUS_CACHE_TTL_MS = 300_000;

// --- Cabeçalhos de segurança das respostas da API --------------------------
export const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains"
});
