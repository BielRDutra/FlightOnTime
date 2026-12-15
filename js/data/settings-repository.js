/**
 * Repositório das configurações do usuário (CRUD no localStorage do aparelho).
 *
 * Na primeira leitura, importa as preferências que versões anteriores gravavam
 * em chaves soltas (tela acesa, companhias dos alertas e camada do mapa) e apaga essas chaves.
 */

import { sanitizeSettings, sanitizeSettingsPatch } from "../domain/settings.js";
import { LocalDocumentRepository } from "./local-document-repository.js";

const SETTINGS_KEY = "bsb_settings";
const SETTINGS_VERSION = 1;

const LEGACY_KEYS = Object.freeze({
  keepScreenOn: "bsb_keep_screen_on",
  alertAirlines: "bsb_alert_airlines",
  mapLayer: "bsb_map_layer_v2"
});

/** Converte as chaves antigas num documento parcial e as remove. */
export function migrateLegacyPreferences(storage) {
  if (!storage) return null;
  const legacy = {};
  try {
    const keepScreenOn = storage.getItem(LEGACY_KEYS.keepScreenOn);
    if (keepScreenOn !== null) legacy.keepScreenOn = keepScreenOn === "1";

    const airlines = storage.getItem(LEGACY_KEYS.alertAirlines);
    if (airlines) {
      try {
        legacy.alertAirlines = JSON.parse(airlines);
      } catch (_err) {
        // valor antigo corrompido: fica o padrão
      }
    }
    const mapLayer = storage.getItem(LEGACY_KEYS.mapLayer);
    if (mapLayer) legacy.mapLayer = mapLayer;

    Object.values(LEGACY_KEYS).forEach((key) => storage.removeItem(key));
  } catch (_err) {
    return null;
  }
  return Object.keys(legacy).length > 0 ? legacy : null;
}

export function createSettingsRepository(storage) {
  const repository = new LocalDocumentRepository({
    key: SETTINGS_KEY,
    version: SETTINGS_VERSION,
    sanitize: sanitizeSettings,
    sanitizePatch: sanitizeSettingsPatch,
    migrateLegacy: () => migrateLegacyPreferences(repository.storage),
    storage
  });
  return repository;
}

export const settingsRepository = createSettingsRepository();
