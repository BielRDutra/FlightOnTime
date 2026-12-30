/**
 * Envia ao app Android o que os widgets da tela inicial mostram: base, últimos
 * alertas e METAR da base. No navegador não faz nada.
 */

import { BASE } from "../config/base-airport.js";
import { bridgeSupports, callBridge } from "../utils/native-bridge.js";

const BRIDGE_METHOD = "updateWidgets";
const MAX_ALERTS = 5;
/** Sem novidade, repete neste intervalo só para o widget mostrar a hora da última leitura. */
const HEARTBEAT_MS = 60 * 1000;

export class WidgetPublisher {
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.lastState = null;
    this.lastSentAt = 0;
  }

  /**
   * Chamar a cada leitura real do radar (nunca com dados da simulação).
   * @param {object[]} alerts alertas visíveis, mais recente primeiro
   * @param {object|null} baseMetar METAR da base
   */
  publish(alerts, baseMetar) {
    if (!bridgeSupports(BRIDGE_METHOD)) return;
    const state = JSON.stringify({
      icao: BASE.icao,
      city: BASE.city,
      alerts: alerts.slice(0, MAX_ALERTS).map(({ type, callsign, summary, ts }) => ({ type, callsign, summary, ts })),
      metar: toWidgetMetar(baseMetar)
    });
    const now = this.now();
    if (state === this.lastState && now - this.lastSentAt < HEARTBEAT_MS) return;
    this.lastState = state;
    this.lastSentAt = now;
    callBridge(BRIDGE_METHOD, state);
  }
}

function toWidgetMetar(metar) {
  if (!metar?.rawOb) return null;
  return { icaoId: BASE.icao, rawOb: metar.rawOb, visib: metar.visib ?? "", wgst: metar.wgst ?? "", obsTime: metar.obsTime ?? 0 };
}
