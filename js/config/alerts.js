/**
 * Tipos de alerta detectados e como cada um é exibido/anunciado.
 */

export const AlertType = Object.freeze({
  GO_AROUND: "GO_AROUND_SBBR",
  HOLDING: "HOLDING_SBBR",
  NORMAL: "NORMAL"
});

export const ALERT_META = Object.freeze({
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
