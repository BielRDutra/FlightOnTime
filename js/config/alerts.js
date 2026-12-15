/**
 * Tipos de alerta detectados e como cada um é exibido/anunciado.
 */

export const AlertType = Object.freeze({
  GO_AROUND: "GO_AROUND_SBBR",
  HOLDING: "HOLDING_SBBR",
  DIVERT_FROM: "DIVERT_FROM_SBBR",
  DIVERT_TO: "DIVERT_TO_SBBR",
  NORMAL: "NORMAL"
});

export const ALERT_META = Object.freeze({
  [AlertType.DIVERT_FROM]: {
    label: "ALTERNOU DE SBBR",
    color: "#c084fc",
    ttsPrefix: "Alerta de alternado saindo de Brasília",
    priority: 3
  },
  [AlertType.DIVERT_TO]: {
    label: "ALTERNOU PARA SBBR",
    color: "#38bdf8",
    ttsPrefix: "Alerta de alternado para Brasília",
    priority: 3
  },
  [AlertType.GO_AROUND]: {
    label: "ARREMETIDA EM SBBR",
    color: "#fb7185",
    ttsPrefix: "Alerta de arremetida em Brasília",
    priority: 2
  },
  [AlertType.HOLDING]: {
    label: "EM ÓRBITA / ESPERA",
    color: "#f59e0b",
    ttsPrefix: "Atenção, aeronave em órbita de espera em Brasília",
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
