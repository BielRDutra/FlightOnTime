/**
 * Formatação de valores para exibição e saneamento de dados externos.
 */

export const GROUND = "ground";
export const UNKNOWN = "---";

export function formatAlt(alt) {
  if (alt === GROUND) return "SOLO";
  if (alt == null || Number.isNaN(alt)) return UNKNOWN;
  return `${Math.round(alt).toLocaleString("pt-BR")} ft`;
}

export function formatTime(ts) {
  return new Date(ts).toLocaleTimeString("pt-BR", { hour12: false });
}

/** "+1200 fpm" / "-800 fpm" */
export function formatVerticalRate(vrate) {
  return `${vrate >= 0 ? "+" : ""}${Math.round(vrate)} fpm`;
}

/** Nível de voo ("FL350") ou "GND" no solo. */
export function formatFlightLevel(alt, isGround) {
  return isGround ? "GND" : `FL${String(Math.round(alt / 100)).padStart(3, "0")}`;
}

/** Valor conhecido ou "---". */
export function orUnknown(value) {
  return value && value !== UNKNOWN ? value : UNKNOWN;
}

// Segurança: escapa dados vindos de APIs externas antes de inseri-los em HTML (anti-XSS)
const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

/** Aceita somente URLs http(s) para streams externos colados pelo usuário. */
export function sanitizeStreamUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch (_err) {
    return "";
  }
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
