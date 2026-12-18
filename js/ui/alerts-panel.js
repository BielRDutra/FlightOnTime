/**
 * Aba Alertas: lista de eventos, filtro por companhia e banner crítico.
 */

import { AIRLINE_FILTER_META, ALL_AIRLINE_CATEGORIES, ALL_FILTER, countByAirlineCategory } from "../config/airlines.js";
import { ALERT_META } from "../config/alerts.js";
import { BASE } from "../config/base-airport.js";
import { byId, queryAll, setHidden, setText } from "../utils/dom.js";
import { escapeHtml, formatAlt, formatTime, formatVerticalRate } from "../utils/format.js";

/** Assinatura da última lista desenhada (quantidade e ids dos alertas). */
let lastRenderSignature = "";

/**
 * @param {{allAlerts: object[], visibleAlerts: object[], onSelect: (alert) => void, onShowAllAirlines: () => void}} params
 */
export function renderAlertsList({ allAlerts, visibleAlerts, onSelect, onShowAllAirlines }) {
  renderAlertAirlineCounts(allAlerts);
  setText("alertsBadge", String(visibleAlerts.length));
  setText("alertSummaryText", summaryText(allAlerts.length, visibleAlerts.length));

  // Mesmos alertas da última vez: nada a redesenhar (a lista é chamada a cada leitura do radar)
  const list = byId("alertsList");
  const signature = `${allAlerts.length}|${visibleAlerts.map((alert) => alert.id).join(",")}`;
  if (signature === lastRenderSignature && list.childElementCount > 0) return;
  lastRenderSignature = signature;

  if (visibleAlerts.length) {
    list.replaceChildren(...visibleAlerts.map((alert) => alertCard(alert, onSelect)));
  } else if (allAlerts.length) {
    list.innerHTML = hiddenByFilterHtml(allAlerts.length);
    byId("btnResetAlertAirlineFilter")?.addEventListener("click", onShowAllAirlines);
  } else {
    list.innerHTML = NO_ALERTS_HTML;
  }
}

function summaryText(total, visible) {
  if (visible > 0) {
    return total === visible
      ? `${visible} evento(s) detectado(s) na TMA ${BASE.city}`
      : `${visible} de ${total} evento(s) (filtrado por Cia)`;
  }
  if (total > 0) return `0 exibido(s) (${total} oculto(s) pelo filtro)`;
  return `Monitorando órbitas, arremetidas e alternados em ${BASE.icao}...`;
}

function alertCard(alert, onSelect) {
  const card = document.createElement("article");
  card.className = `alert-card type-${alert.type}`;
  card.innerHTML = `
          <div class="alert-card-top">
            <span class="alert-type-pill pill-${alert.type}">${ALERT_META[alert.type].label}</span>
            <span class="alert-time">${formatTime(alert.ts)}</span>
          </div>
          <div class="alert-flight-row">
            <span class="alert-callsign">${escapeHtml(alert.callsign)}</span>
            <span class="alert-airline">${escapeHtml(alert.airline)} • ${escapeHtml(alert.aircraftType)} (${escapeHtml(alert.registration)})</span>
          </div>
          <div class="alert-route-box">${routeHtml(alert)}</div>
          <div class="alert-metrics">
            <span>Dist ${BASE.icao}: ${alert.distBase.toFixed(1)} NM</span>
            <span>Alt: ${formatAlt(alert.alt)}</span>
            <span>V/S: ${formatVerticalRate(alert.vrate)}</span>
          </div>
          <p class="alert-desc">${escapeHtml(alert.reason)}</p>
        `;
  card.addEventListener("click", () => onSelect(alert));
  return card;
}

/** Rota do alerta; no alternado, o destino planejado aparece riscado antes do novo destino. */
function routeHtml(alert) {
  const origin = escapeHtml(alert.origin);
  if (alert.alternateDest && alert.alternateDest !== alert.originalDest) {
    return `${origin} → <s>${escapeHtml(alert.originalDest)}</s> → <strong>${escapeHtml(alert.alternateDest)}</strong>`;
  }
  return `${origin} → <strong>${escapeHtml(alert.originalDest)}</strong>`;
}

function hiddenByFilterHtml(hiddenCount) {
  return `
            <div class="empty-state">
              <div class="empty-icon">✈️</div>
              <h4>Nenhum alerta para as companhias selecionadas</h4>
              <p>Há <strong>${hiddenCount}</strong> alerta(s) ativo(s) de outras companhias ocultos pelo filtro atual.</p>
              <button id="btnResetAlertAirlineFilter" class="btn btn-sm btn-outline" type="button" style="margin-top:8px">Mostrar Todas as Companhias</button>
            </div>
          `;
}

const NO_ALERTS_HTML = `
            <div class="empty-state">
              <div class="empty-icon">📡</div>
              <h4>Nenhuma órbita ou arremetida detectada no momento</h4>
              <p>O radar está analisando trajetórias e cabeceiras na TMA ${BASE.city}. Você também pode clicar em <strong>Simular Alertas</strong> para testar os alertas agora.</p>
            </div>
          `;

// ---------------------------------------------------------------------------
// Filtro de alertas por companhia (pílulas na aba Alertas + checkboxes na aba Regras)
// ---------------------------------------------------------------------------
export function renderAlertAirlineFilter(selected, allAlerts) {
  const allActive = selected.length === ALL_AIRLINE_CATEGORIES.length;

  queryAll(".alert-airline-pill").forEach((pill) => {
    const key = pill.dataset.alertAirline;
    pill.classList.toggle("active", key === ALL_FILTER ? allActive : !allActive && selected.includes(key));
  });
  queryAll(".rule-alert-airline-check").forEach((checkbox) => {
    checkbox.checked = selected.includes(checkbox.dataset.alertAirline);
  });
  setText("alertAirlineFilterStatus", filterStatusText(selected, allActive));
  renderAlertAirlineCounts(allAlerts);
}

function filterStatusText(selected, allActive) {
  if (allActive) return "Todas ativas";
  if (selected.length === 1) {
    const meta = AIRLINE_FILTER_META[selected[0]];
    return `Apenas ${meta ? meta.pillLabel : selected[0]}`;
  }
  return `${selected.length} de ${ALL_AIRLINE_CATEGORIES.length} ativas`;
}

/** Pílulas com a contagem de alertas por companhia: "GOL (2)". */
export function renderAlertAirlineCounts(allAlerts) {
  const counts = countByAirlineCategory(allAlerts);
  queryAll(".alert-airline-pill").forEach((pill) => {
    const key = pill.dataset.alertAirline;
    const count = counts[key] || 0;
    const label = key === ALL_FILTER ? "Todas" : AIRLINE_FILTER_META[key]?.pillLabel;
    if (label) pill.textContent = count > 0 ? `${label} (${count})` : label;
  });
}

// ---------------------------------------------------------------------------
// Banner crítico
// ---------------------------------------------------------------------------
export function showCriticalBanner(alert) {
  setText("criticalBannerTitle", `${ALERT_META[alert.type].label} • ${alert.callsign}`);
  setText("criticalBannerDetail", alert.summary);
  setHidden("criticalBanner", false);
}

export function hideCriticalBanner() {
  setHidden("criticalBanner", true);
}
