/**
 * Regras dos dados editados no painel de administração.
 *
 * Tudo o que chega do painel passa por ``validateStation``/``validateNotice``
 * antes de tocar o banco: campos desconhecidos são ignorados, textos são
 * limpos e limitados, e um erro diz qual campo está errado.
 */

/** Erro de validação: vira resposta 400 com a lista de campos inválidos. */
export class ValidationError extends Error {
  constructor(fields) {
    super("Dados inválidos");
    this.fields = fields;
  }
}

/** IDs que o app usa para outra coisa e não podem virar estação. */
const RESERVED_STATION_IDS = new Set(["CUSTOM_STREAM"]);
const STATION_ID_RE = /^[A-Z0-9_]{3,24}$/;
const REGION_RE = /^[A-Z]{2,4}$/;
const FREQ_RE = /^\d{3}\.\d{3}$/;
// Faixa VHF aeronáutica de voz
const MIN_FREQ_MHZ = 118;
const MAX_FREQ_MHZ = 137;
const NOTICE_LEVELS = ["info", "warning", "critical"];
const MAX_URL_LENGTH = 300;

// Caracteres de controle (exceto quebra de linha no texto longo) não entram no banco
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g;

function cleanText(value, { min, max, multiline = false }) {
  if (typeof value !== "string") return undefined;
  let text = value.replace(CONTROL_CHARS_RE, "");
  text = multiline ? text.replace(/\r\n?/g, "\n").trim() : text.replace(/\s+/g, " ").trim();
  if (text.length < min || text.length > max) return undefined;
  return text;
}

function toBoolean(value) {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === 0) return value === 1;
  return undefined;
}

function toInteger(value, min, max) {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return Number.isInteger(number) && number >= min && number <= max ? number : undefined;
}

/** Nome de host que pode ser IP, máquina local ou rede interna. */
function isPrivateHostname(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (/\.(local|internal|lan|home|corp|intranet|arpa)$/.test(host)) return true;
  if (/^\d+(\.\d+){0,3}$/.test(host) || /^0x[0-9a-f]+/i.test(host)) return true; // IPv4 em qualquer forma
  if (host.startsWith("[") || host.includes(":")) return true; // IPv6
  return !host.includes(".");
}

/**
 * Endereço de stream que o servidor pode buscar: só https, nome de domínio
 * público, sem usuário/senha no link. Evita que o painel vire uma porta para
 * o servidor acessar endereços internos.
 */
export function safeStreamUrl(value) {
  if (typeof value !== "string" || value.length > MAX_URL_LENGTH) return undefined;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) return undefined;
  if (isPrivateHostname(url.hostname)) return undefined;
  return url.toString();
}

function validFreq(value) {
  const text = typeof value === "number" ? value.toFixed(3) : typeof value === "string" ? value.trim() : "";
  if (!FREQ_RE.test(text)) return undefined;
  const mhz = Number(text);
  return mhz >= MIN_FREQ_MHZ && mhz < MAX_FREQ_MHZ ? text : undefined;
}

/** Data ISO 8601 válida (ou null para "sem data"). */
function isoDateOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 40) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

/**
 * Confere os campos de um registro.
 * @param {object} input Dados recebidos.
 * @param {Record<string, (value: any) => any>} rules Campo -> função que devolve o valor limpo ou undefined.
 * @param {{partial: boolean, required: string[]}} options
 */
function validateRecord(input, rules, { partial, required }) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ValidationError({ _: "Envie um objeto JSON" });
  const clean = {};
  const errors = {};
  for (const [field, rule] of Object.entries(rules)) {
    if (!Object.hasOwn(input, field)) {
      if (!partial && required.includes(field)) errors[field] = "obrigatório";
      continue;
    }
    const value = rule(input[field]);
    if (value === undefined) errors[field] = "inválido";
    else clean[field] = value;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  if (partial && Object.keys(clean).length === 0) throw new ValidationError({ _: "Nada para alterar" });
  return clean;
}

const STATION_RULES = {
  id: (v) => (typeof v === "string" && STATION_ID_RE.test(v) && !RESERVED_STATION_IDS.has(v) ? v : undefined),
  region: (v) => (typeof v === "string" && REGION_RE.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : undefined),
  name: (v) => cleanText(v, { min: 2, max: 60 }),
  description: (v) => cleanText(v, { min: 0, max: 80 }),
  freq: validFreq,
  stream_url: safeStreamUrl,
  enabled: toBoolean,
  sort_order: (v) => toInteger(v, 0, 999)
};
const STATION_REQUIRED = ["id", "region", "name", "freq", "stream_url"];

/** Estação nova (``partial=false``) ou alteração de uma existente (``partial=true``, sem trocar o id). */
const { id: _stationId, ...STATION_EDIT_RULES } = STATION_RULES;

export function validateStation(input, { partial = false } = {}) {
  const clean = validateRecord(input, partial ? STATION_EDIT_RULES : STATION_RULES, { partial, required: STATION_REQUIRED });
  if (!partial) {
    clean.description ??= "";
    clean.enabled ??= true;
    clean.sort_order ??= 100;
  }
  return clean;
}

export function isValidStationId(id) {
  return typeof id === "string" && STATION_ID_RE.test(id);
}

const NOTICE_RULES = {
  title: (v) => cleanText(v, { min: 3, max: 80 }),
  message: (v) => cleanText(v, { min: 3, max: 500, multiline: true }),
  level: (v) => (NOTICE_LEVELS.includes(v) ? v : undefined),
  active: toBoolean,
  starts_at: isoDateOrNull,
  ends_at: isoDateOrNull
};
const NOTICE_REQUIRED = ["title", "message", "level"];

export function validateNotice(input, { partial = false } = {}) {
  const clean = validateRecord(input, NOTICE_RULES, { partial, required: NOTICE_REQUIRED });
  if (!partial) {
    clean.active ??= true;
    clean.starts_at ??= null;
    clean.ends_at ??= null;
  }
  if (clean.starts_at && clean.ends_at && clean.starts_at >= clean.ends_at) {
    throw new ValidationError({ ends_at: "deve ser depois do início" });
  }
  return clean;
}

/** Aviso visível agora (ativo e dentro do período, se houver). */
export function isNoticeLive(notice, nowIso) {
  return Boolean(notice.active) && (!notice.starts_at || notice.starts_at <= nowIso) && (!notice.ends_at || notice.ends_at > nowIso);
}
