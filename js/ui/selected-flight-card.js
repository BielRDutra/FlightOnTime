/**
 * Cartão do voo selecionado: rota, progresso e telemetria.
 */

import { AIRPORTS_LOOKUP } from "../config/airports.js";
import { BASE } from "../config/base-airport.js";
import { getAlertMeta, isAlertStatus } from "../config/alerts.js";
import { byId, setHidden, setText } from "../utils/dom.js";
import { escapeHtml, formatAlt, formatVerticalRate, orUnknown, UNKNOWN } from "../utils/format.js";
import { haversineNM } from "../utils/geo.js";

const DEFAULT_PROGRESS = 50;

export function renderSelectedFlight(fl) {
  const meta = getAlertMeta(fl.statusType);
  const isAlert = isAlertStatus(fl.statusType);

  byId("selHeader")?.classList.toggle("alert-header", isAlert);
  const badge = byId("selBadge");
  badge.textContent = meta.label;
  badge.style.color = isAlert ? "#ffffff" : "#fbbf24";
  badge.style.background = isAlert ? "rgba(0,0,0,0.35)" : "rgba(15,23,42,0.9)";

  setText("selCallsign", fl.callsign);
  setText("selMeta", `${fl.airline} • ${fl.aircraftType} • ${fl.registration}`);
  renderRouteProgress(fl);

  byId("selGrid").innerHTML = `
        <div class="sel-cell"><span>Rota</span><strong>${escapeHtml(fl.origin)} → ${escapeHtml(fl.destination)}</strong></div>
        <div class="sel-cell"><span>Dist. ${BASE.icao}</span><strong>${fl.distBase.toFixed(1)} NM</strong></div>
        <div class="sel-cell"><span>Altitude</span><strong>${formatAlt(fl.alt)}</strong></div>
        <div class="sel-cell"><span>Veloc. / Proa</span><strong>${Math.round(fl.gs)} kt / ${fl.track != null ? Math.round(fl.track) + "°" : UNKNOWN}</strong></div>
        <div class="sel-cell"><span>Razão Vert.</span><strong>${formatVerticalRate(fl.vrate)}</strong></div>
        <div class="sel-cell"><span>Squawk</span><strong>${escapeHtml(fl.squawk)}</strong></div>
      `;
  setText("selReason", fl.reason);
  setHidden("selectedFlightCard", false);
}

export function hideSelectedFlight() {
  setHidden("selectedFlightCard", true);
}

/** Barra de progresso origem → destino (quando os dois aeroportos são conhecidos). */
function renderRouteProgress(fl) {
  const originCode = orUnknown(fl.origin);
  const destCode = orUnknown(fl.destination);
  setText("selRouteOrigin", originCode);
  setText("selRouteDest", destCode);

  let progress = DEFAULT_PROGRESS;
  const origin = AIRPORTS_LOOKUP[originCode];
  const dest = AIRPORTS_LOOKUP[destCode];
  if (origin && dest) {
    const total = haversineNM(origin.lat, origin.lon, dest.lat, dest.lon);
    const remaining = haversineNM(fl.lat, fl.lon, dest.lat, dest.lon);
    if (total > 1) progress = Math.max(5, Math.min(98, Math.round((1 - remaining / total) * 100)));
    setText("selRouteSub", `${progress}% da rota • ${remaining.toFixed(0)} NM para ${destCode}`);
  } else {
    setText("selRouteSub", `Distância de ${BASE.city}: ${fl.distBase.toFixed(1)} NM`);
  }
  const fill = byId("selProgressFill");
  if (fill) fill.style.width = `${progress}%`;
}
