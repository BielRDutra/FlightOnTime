/**
 * Aba Voos (tabela com busca e filtros) e contadores por companhia aérea.
 */

import {
  AIRLINE_FILTER_META,
  ALL_FILTER,
  COMMERCIAL_CALLSIGN_RE,
  countByAirlineCategory,
  getAirlineCategory
} from "../config/airlines.js";
import { getAlertMeta, isAlertStatus } from "../config/alerts.js";
import { byId, queryAll, setText } from "../utils/dom.js";
import { escapeHtml, formatAlt, UNKNOWN } from "../utils/format.js";

/** Até esta distância (NM) um voo sem destino SBBR ainda aparece no filtro "SBBR". */
const SBBR_FILTER_RADIUS_NM = 55;

export function filterByAirline(flights, airlineFilter) {
  if (!airlineFilter || airlineFilter === ALL_FILTER) return flights;
  return flights.filter((fl) => getAirlineCategory(fl.callsign) === airlineFilter);
}

const STATUS_FILTERS = Object.freeze({
  alert: (fl) => isAlertStatus(fl.statusType),
  sbbr: (fl) => fl.destination === "SBBR" || fl.distSBBR <= SBBR_FILTER_RADIUS_NM,
  // Sem rota conhecida, só passa se o prefixo for de companhia comercial
  commercial: (fl) => fl.origin !== UNKNOWN || fl.destination !== UNKNOWN || COMMERCIAL_CALLSIGN_RE.test(fl.callsign)
});

function matchesSearch(fl, term) {
  if (!term) return true;
  return `${fl.callsign} ${fl.registration} ${fl.airline} ${fl.origin} ${fl.destination} ${fl.statusType}`
    .toUpperCase()
    .includes(term);
}

/**
 * Um único ouvinte para os botões "Ver" de todas as linhas (as linhas são recriadas a cada leitura).
 * @param {(hex: string) => void} onSelectHex
 */
export function bindFlightsTable(onSelectHex) {
  byId("flightsTableBody")?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-hex]");
    if (button) onSelectHex(button.dataset.hex);
  });
}

/**
 * @param {{flights: object[], statusFilter: string, searchTerm: string}} params
 */
export function renderFlightsTable({ flights, statusFilter, searchTerm }) {
  const statusMatches = STATUS_FILTERS[statusFilter] || (() => true);
  const rows = flights.filter((fl) => statusMatches(fl) && matchesSearch(fl, searchTerm));
  const tbody = byId("flightsTableBody");

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-dim);padding:24px">Nenhum voo correspondente ao filtro.</td></tr>`;
    return;
  }
  tbody.replaceChildren(...rows.map(flightRow));
}

function flightRow(fl) {
  const meta = getAlertMeta(fl.statusType);
  const tr = document.createElement("tr");
  tr.innerHTML = `
          <td>
            <strong style="font-family:var(--font-mono)">${fl.watched ? '<span style="color:var(--watch-color)" title="Voo monitorado">★</span> ' : ""}${escapeHtml(fl.callsign)}</strong><br/>
            <span style="color:var(--text-dim);font-size:0.68rem">${escapeHtml(fl.aircraftType)} • ${escapeHtml(fl.registration)}</span>
          </td>
          <td>
            <span class="status-mini pill-${fl.statusType}" style="color:${meta.color};background:rgba(255,255,255,0.06)">${meta.label}</span><br/>
            <span style="font-family:var(--font-mono);font-size:0.7rem;color:var(--text-muted)">${escapeHtml(fl.origin)} → ${escapeHtml(fl.destination)}</span>
          </td>
          <td style="font-family:var(--font-mono)">
            ${formatAlt(fl.alt)}<br/>
            <span style="color:var(--text-dim);font-size:0.68rem">${Math.round(fl.gs)} kt</span>
          </td>
          <td style="font-family:var(--font-mono)">${fl.distSBBR.toFixed(0)} NM</td>
          <td><button class="btn btn-xs btn-ghost" type="button" data-hex="${escapeHtml(fl.hex)}">Ver</button></td>
        `;
  return tr;
}

/** Seletor do mapa, pílulas de companhia, contagem de tráfego e badge da aba. */
export function renderAirlineCounters(allFlights, visibleCount, airlineFilter) {
  const counts = countByAirlineCategory(allFlights);
  const select = byId("mapAirlineSelect");
  if (select && select.options) {
    Array.from(select.options).forEach((option) => {
      const meta = AIRLINE_FILTER_META[option.value];
      if (meta) option.textContent = `${meta.selectLabel} (${counts[option.value] || 0})`;
    });
  }
  queryAll(".airline-pill").forEach((pill) => {
    const meta = AIRLINE_FILTER_META[pill.dataset.airline];
    if (meta) pill.textContent = `${meta.pillLabel} (${counts[pill.dataset.airline] || 0})`;
  });

  setText("trafficCount", airlineFilter === ALL_FILTER
    ? `${allFlights.length} voos`
    : `${visibleCount} / ${allFlights.length} voos`);
  setText("flightsBadge", String(visibleCount));
}

export function renderAirlineFilterSelection(airlineFilter) {
  const select = byId("mapAirlineSelect");
  if (select) {
    select.value = airlineFilter;
    select.classList.toggle("active", airlineFilter !== ALL_FILTER);
  }
  queryAll(".airline-pill").forEach((pill) => pill.classList.toggle("active", pill.dataset.airline === airlineFilter));
}
