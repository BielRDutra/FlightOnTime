/**
 * Configurações do usuário: campos, valores padrão e validação.
 *
 * Toda configuração que entra no app (do armazenamento, da interface ou de uma
 * versão antiga) passa por ``sanitizeSettings``/``sanitizeSettingsPatch``, então
 * o resto do código pode confiar nos tipos e limites.
 */

import { normalizeAirlineCategories } from "../config/airlines.js";
import { BRAZIL_AIRPORT_CODES, DEFAULT_BASE_ICAO } from "../config/airports.js";
import { DEFAULT_MAP_LAYER, MAP_LAYERS } from "../config/map-layers.js";

const bool = (defaultValue) => ({
  defaultValue,
  sanitize: (value) => (typeof value === "boolean" ? value : undefined)
});

const range = (defaultValue, min, max, step = 1) => ({
  defaultValue,
  min,
  max,
  step,
  sanitize(value) {
    const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
    if (typeof number !== "number" || !Number.isFinite(number)) return undefined;
    const clamped = Math.min(max, Math.max(min, number));
    return min + Math.round((clamped - min) / step) * step;
  }
});

const airlineList = () => ({
  get defaultValue() {
    return normalizeAirlineCategories([]);
  },
  sanitize: (value) => (Array.isArray(value) ? normalizeAirlineCategories(value) : undefined)
});

const oneOf = (defaultValue, allowed) => ({
  defaultValue,
  sanitize: (value) => (typeof value === "string" && allowed.includes(value) ? value : undefined)
});

/** Aeroportos favoritos: só códigos do catálogo, sem repetir, e Brasília sempre primeiro. */
const favoriteAirports = () => ({
  get defaultValue() {
    return [DEFAULT_BASE_ICAO];
  },
  sanitize(value) {
    if (!Array.isArray(value)) return undefined;
    const codes = value.filter((code) => typeof code === "string" && BRAZIL_AIRPORT_CODES.includes(code));
    return [...new Set([DEFAULT_BASE_ICAO, ...codes])];
  }
});

/** Esquema das configurações. Os limites dos sliders seguem os do HTML (aba Regras). */
export const SETTINGS_SCHEMA = Object.freeze({
  enableGoAround: bool(true),
  enableHolding: bool(true),
  enableDivert: bool(true),
  soundEnabled: bool(true),
  ttsEnabled: bool(true),
  keepScreenOn: bool(false),
  volume: range(80, 0, 100),
  goAroundAlt: range(5800, 4500, 7500, 100),
  holdingAngle: range(300, 220, 350, 10),
  pollIntervalSec: range(8, 5, 30),
  alertAirlines: airlineList(),
  mapLayer: oneOf(DEFAULT_MAP_LAYER, Object.keys(MAP_LAYERS)),
  baseAirport: oneOf(DEFAULT_BASE_ICAO, BRAZIL_AIRPORT_CODES),
  favoriteAirports: favoriteAirports()
});

export const SETTING_KEYS = Object.freeze(Object.keys(SETTINGS_SCHEMA));

/** Cópia nova dos valores padrão. */
export function defaultSettings() {
  return Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS_SCHEMA[key].defaultValue]));
}

/**
 * Mantém só os campos conhecidos e válidos de ``patch``.
 * Campos inválidos são descartados (não viram o valor padrão).
 */
export function sanitizeSettingsPatch(patch) {
  if (!patch || typeof patch !== "object") return {};
  const clean = {};
  for (const key of SETTING_KEYS) {
    if (!(key in patch)) continue;
    const value = SETTINGS_SCHEMA[key].sanitize(patch[key]);
    if (value !== undefined) clean[key] = value;
  }
  return clean;
}

/** Configurações completas: padrões com os valores válidos de ``raw`` por cima. */
export function sanitizeSettings(raw) {
  return { ...defaultSettings(), ...sanitizeSettingsPatch(raw) };
}
