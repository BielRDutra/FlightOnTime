/**
 * Tipos de alerta detectados e como cada um é exibido/anunciado.
 */

import { BASE } from "./base-airport.js";

export const AlertType = Object.freeze({
  GO_AROUND: "GO_AROUND",
  HOLDING: "HOLDING",
  DIVERT_FROM: "DIVERT_FROM_BASE",
  DIVERT_TO: "DIVERT_TO_BASE",
  NORMAL: "NORMAL"
});

export const ALERT_META = Object.freeze({
  [AlertType.DIVERT_FROM]: {
    label: `ALTERNOU DE ${BASE.icao}`,
    color: "#c084fc",
    ttsPrefix: `Alerta de alternado saindo de ${BASE.city}`,
    priority: 3
  },
  [AlertType.DIVERT_TO]: {
    label: `ALTERNOU PARA ${BASE.icao}`,
    color: "#38bdf8",
    ttsPrefix: `Alerta de alternado para ${BASE.city}`,
    priority: 3
  },
  [AlertType.GO_AROUND]: {
    label: `ARREMETIDA EM ${BASE.icao}`,
    color: "#fb7185",
    ttsPrefix: `Alerta de arremetida em ${BASE.city}`,
    priority: 2
  },
  [AlertType.HOLDING]: {
    label: "EM ÓRBITA / ESPERA",
    color: "#f59e0b",
    ttsPrefix: `Atenção, aeronave em órbita de espera em ${BASE.city}`,
    priority: 1
  },
  [AlertType.NORMAL]: {
    label: "NORMAL",
    color: "#fbbf24",
    priority: 0
  }
});

export function getAlertMeta(type) {
  return ALERT_META[type] || ALERT_META[AlertType.NORMAL];
}

export function isAlertStatus(type) {
  return type !== AlertType.NORMAL;
}
