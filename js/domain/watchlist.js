/**
 * Voos monitorados: o usuário cadastra callsigns, matrículas ou códigos hex
 * e o app destaca e avisa quando essas aeronaves aparecem no radar.
 *
 * Aqui ficam só as regras (validação, comparação e detecção de chegada);
 * a gravação é feita por ``data/watchlist-repository.js``.
 */

export const WatchField = Object.freeze({
  CALLSIGN: "callsign",
  REGISTRATION: "registration",
  HEX: "hex"
});

export const WATCH_FIELD_LABELS = Object.freeze({
  [WatchField.CALLSIGN]: "Voo (callsign)",
  [WatchField.REGISTRATION]: "Matrícula",
  [WatchField.HEX]: "Código hex (ICAO 24 bits)"
});

export const WATCHLIST_LIMIT = 50;
const NOTE_MAX_LENGTH = 60;

/** Regras de formato de cada tipo de identificador (já normalizado). */
const FIELD_RULES = Object.freeze({
  [WatchField.CALLSIGN]: { pattern: /^[A-Z0-9]{2,8}$/, hint: "use de 2 a 8 letras ou números, ex.: GLO1234" },
  [WatchField.REGISTRATION]: { pattern: /^[A-Z0-9]{3,10}$/, hint: "use de 3 a 10 letras ou números, ex.: PR-GXA" },
  [WatchField.HEX]: { pattern: /^[0-9A-F]{6}$/, hint: "use 6 dígitos hexadecimais, ex.: E48C3A" }
});

/** Erro de validação com mensagem pronta para mostrar ao usuário. */
export class WatchlistValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "WatchlistValidationError";
  }
}

/**
 * Forma canônica usada na comparação: maiúsculas, só letras e números.
 * "pr-gxa" e "PRGXA" viram a mesma matrícula.
 */
export function normalizeIdentifier(value) {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function isWatchField(field) {
  return Object.values(WatchField).includes(field);
}

function cleanNote(note) {
  return String(note ?? "").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX_LENGTH);
}

/**
 * Valida os dados digitados e devolve os campos limpos de um item.
 * @throws {WatchlistValidationError}
 */
export function validateWatchInput({ field, value, note = "", notify = true }) {
  if (!isWatchField(field)) throw new WatchlistValidationError("Escolha o tipo de identificador.");
  const normalized = normalizeIdentifier(value);
  if (!normalized) throw new WatchlistValidationError("Informe o identificador a monitorar.");
  const rule = FIELD_RULES[field];
  if (!rule.pattern.test(normalized)) {
    throw new WatchlistValidationError(`${WATCH_FIELD_LABELS[field]} inválido: ${rule.hint}.`);
  }
  return { field, value: normalized, note: cleanNote(note), notify: notify !== false };
}

/** Item gravado válido, ou ``null`` se estiver corrompido. */
export function sanitizeWatchEntry(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null;
  try {
    const clean = validateWatchInput(raw);
    const createdAt = typeof raw.createdAt === "string" ? raw.createdAt : new Date(0).toISOString();
    const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : createdAt;
    return { id: raw.id, ...clean, createdAt, updatedAt };
  } catch (_err) {
    return null;
  }
}

/** Lista gravada válida: descarta itens corrompidos e repetidos e respeita o limite. */
export function sanitizeWatchlist(raw) {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  const seenIds = new Set();
  const seenKeys = new Set();
  const clean = [];
  for (const item of items) {
    const entry = sanitizeWatchEntry(item);
    if (!entry || seenIds.has(entry.id) || seenKeys.has(entryKey(entry))) continue;
    seenIds.add(entry.id);
    seenKeys.add(entryKey(entry));
    clean.push(entry);
    if (clean.length >= WATCHLIST_LIMIT) break;
  }
  return { items: clean };
}

/** Chave que identifica um item repetido (mesmo tipo e mesmo valor). */
export function entryKey({ field, value }) {
  return `${field}:${value}`;
}

/** Valor do voo comparado com cada tipo de identificador. */
function flightValue(flight, field) {
  return normalizeIdentifier(flight[field]);
}

/**
 * Índice dos itens para comparar muitos voos sem percorrer a lista toda a cada voo.
 * @param {object[]} entries
 */
export function buildWatchIndex(entries) {
  const index = new Map();
  for (const entry of entries) index.set(entryKey(entry), entry);
  return index;
}

/** Itens da lista que batem com o voo (pode haver mais de um, ex.: callsign e matrícula). */
export function matchFlight(flight, index) {
  if (index.size === 0) return [];
  const matches = [];
  for (const field of Object.values(WatchField)) {
    const value = flightValue(flight, field);
    if (!value) continue;
    const entry = index.get(entryKey({ field, value }));
    if (entry) matches.push(entry);
  }
  return matches;
}

/**
 * Detecta quando um voo monitorado entra no radar.
 *
 * Avisa uma vez por aeronave e item enquanto ela continuar visível; se ela sair
 * do radar e voltar, avisa de novo.
 */
export class WatchlistDetector {
  constructor() {
    this.present = new Set(); // "hex|id" vistos na última leitura
  }

  reset() {
    this.present.clear();
  }

  /**
   * Marca os voos monitorados e devolve as chegadas novas.
   * @param {object[]} flights voos da leitura atual
   * @param {object[]} entries itens da lista
   * @returns {{ watched: Map<string, object[]>, arrivals: {flight: object, entry: object}[] }}
   */
  process(flights, entries) {
    const index = buildWatchIndex(entries);
    const watched = new Map();
    const arrivals = [];
    const nowPresent = new Set();

    for (const flight of flights) {
      const matches = matchFlight(flight, index);
      if (matches.length === 0) continue;
      watched.set(flight.hex, matches);
      for (const entry of matches) {
        const key = `${flight.hex}|${entry.id}`;
        nowPresent.add(key);
        if (!this.present.has(key)) arrivals.push({ flight, entry });
      }
    }

    this.present = nowPresent;
    return { watched, arrivals };
  }
}
