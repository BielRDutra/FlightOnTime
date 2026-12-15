/**
 * Companhias aéreas: nomes por prefixo ICAO e categorias usadas nos filtros.
 */

export const AIRLINE_NAMES = Object.freeze({
  TAM: "LATAM Brasil",
  LAN: "LATAM Airlines",
  GLO: "GOL Linhas Aéreas",
  AZU: "Azul Linhas Aéreas",
  ACN: "Azul Conecta",
  PTB: "Voepass",
  FAB: "Força Aérea Brasileira",
  BRS: "Força Aérea Brasileira",
  TTL: "Total Linhas Aéreas",
  SID: "Sideral Air Cargo",
  DAE: "DHL Aero Expreso",
  DHK: "DHL Air",
  MGL: "Modern Logistics",
  GTI: "Atlas Air",
  FDX: "FedEx Express",
  UPS: "UPS Airlines",
  ONE: "Avianca",
  AVA: "Avianca",
  TAP: "TAP Air Portugal",
  CMP: "Copa Airlines",
  AAL: "American Airlines",
  IBE: "Iberia",
  AEA: "Air Europa",
  QTR: "Qatar Airways",
  ARG: "Aerolíneas Argentinas",
  AFR: "Air France",
  KLM: "KLM",
  DLH: "Lufthansa",
  UAL: "United Airlines",
  DAL: "Delta Air Lines",
  BOV: "Boliviana de Aviación"
});

/** Rótulos de cada categoria no seletor do mapa e nas pílulas de filtro. */
export const AIRLINE_FILTER_META = Object.freeze({
  all: { selectLabel: "Cias: Todas", pillLabel: "Todas" },
  LATAM: { selectLabel: "LATAM", pillLabel: "LATAM" },
  GOL: { selectLabel: "GOL", pillLabel: "GOL" },
  AZUL: { selectLabel: "Azul", pillLabel: "Azul" },
  VOEPASS: { selectLabel: "Voepass", pillLabel: "Voepass" },
  INTL: { selectLabel: "Internacionais", pillLabel: "Internac." },
  CARGO: { selectLabel: "Cargueiros", pillLabel: "Cargo" },
  MIL: { selectLabel: "Militar / FAB", pillLabel: "FAB" },
  GA: { selectLabel: "Executiva / Geral", pillLabel: "Executiva" }
});

export const ALL_FILTER = "all";
export const ALL_AIRLINE_CATEGORIES = Object.freeze(["LATAM", "GOL", "AZUL", "VOEPASS", "INTL", "CARGO", "MIL", "GA"]);
export const COMMERCIAL_AIRLINE_CATEGORIES = Object.freeze(["LATAM", "GOL", "AZUL", "VOEPASS", "INTL"]);

/** Prefixos considerados comerciais no filtro "Comerciais" da lista de voos. */
export const COMMERCIAL_CALLSIGN_RE = /^(TAM|GLO|AZU|PTB|TAP|CMP|AAL|SID|TTL|QTR|DAE|LAN|ABJ|AVA|AFR|IBE|KLM|DLH|UAL|DAL)/;

const CATEGORY_BY_PREFIX = new Map([
  ...["TAM", "LAN", "LPE"].map((p) => [p, "LATAM"]),
  ["GLO", "GOL"],
  ...["AZU", "ACN"].map((p) => [p, "AZUL"]),
  ["PTB", "VOEPASS"],
  ...["SID", "TTL", "DAE", "DHK", "MGL", "GTI", "FDX", "UPS", "ABJ"].map((p) => [p, "CARGO"]),
  ...["FAB", "BRS"].map((p) => [p, "MIL"]),
  ...["AAL", "TAP", "CMP", "IBE", "AEA", "QTR", "ARG", "AVA", "ONE", "AFR", "KLM", "DLH", "UAL", "DAL", "BOV",
    "SKU", "TPA", "BAW", "AZA", "SWR", "UAE"].map((p) => [p, "INTL"])
]);

const DEFAULT_CATEGORY = "GA";
const PREFIX_LENGTH = 3;

export function getAirlineCategory(callsign) {
  const prefix = String(callsign || "").trim().toUpperCase().slice(0, PREFIX_LENGTH);
  return CATEGORY_BY_PREFIX.get(prefix) || DEFAULT_CATEGORY;
}

export function getAirlineName(callsign) {
  if (!callsign || callsign.length < PREFIX_LENGTH) return "Aviação Geral / Privado";
  return AIRLINE_NAMES[callsign.slice(0, PREFIX_LENGTH).toUpperCase()] || "Operador Comercial / Executivo";
}

/** Mantém só categorias válidas, sem repetição. Lista vazia volta como "todas". */
export function normalizeAirlineCategories(list) {
  const valid = Array.isArray(list) ? [...new Set(list.filter((k) => ALL_AIRLINE_CATEGORIES.includes(k)))] : [];
  return valid.length > 0 ? valid : [...ALL_AIRLINE_CATEGORIES];
}

/** Conta voos/alertas por categoria. */
export function countByAirlineCategory(items, getCallsign = (item) => item.callsign) {
  const counts = Object.fromEntries(ALL_AIRLINE_CATEGORIES.map((key) => [key, 0]));
  counts[ALL_FILTER] = items.length;
  for (const item of items) {
    const category = item.airlineCategory || getAirlineCategory(getCallsign(item));
    if (counts[category] != null) counts[category] += 1;
  }
  return counts;
}
