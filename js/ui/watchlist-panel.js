/**
 * Aba Meus Voos: formulário de cadastro/edição e lista dos voos monitorados.
 *
 * O painel não grava nada: avisa as ações por callbacks e desenha o que recebe.
 */

import { WatchField, WATCH_FIELD_LABELS } from "../domain/watchlist.js";
import { byId, on, onClick, setHidden, setText } from "../utils/dom.js";
import { escapeHtml, formatAlt } from "../utils/format.js";

const PLACEHOLDERS = Object.freeze({
  [WatchField.CALLSIGN]: "Ex.: GLO1234",
  [WatchField.REGISTRATION]: "Ex.: PR-GXA",
  [WatchField.HEX]: "Ex.: E48C3A"
});

const SHORT_FIELD_LABELS = Object.freeze({
  [WatchField.CALLSIGN]: "Voo",
  [WatchField.REGISTRATION]: "Matrícula",
  [WatchField.HEX]: "Hex"
});

export class WatchlistPanel {
  /**
   * @param {{
   *   onCreate: (input: object) => void,
   *   onUpdate: (id: string, input: object) => void,
   *   onDelete: (id: string) => void,
   *   onClear: () => void,
   *   onLocate: (hex: string) => void
   * }} handlers Cada handler de gravação pode lançar um erro com mensagem para o usuário.
   */
  constructor(handlers) {
    this.handlers = handlers;
    this.editingId = null;
    this.entries = [];
    this._bindForm();
  }

  _bindForm() {
    on("watchlistField", "change", () => this._updatePlaceholder());
    on("watchlistForm", "submit", (event) => {
      event.preventDefault();
      this._submit();
    });
    onClick("watchlistCancel", () => this._exitEditMode());
    onClick("watchlistClear", () => {
      if (window.confirm("Remover todos os voos monitorados?")) this.handlers.onClear();
    });
    this._updatePlaceholder();
  }

  _readForm() {
    return {
      field: byId("watchlistField").value,
      value: byId("watchlistValue").value,
      note: byId("watchlistNote").value,
      notify: byId("watchlistNotify").checked
    };
  }

  _submit() {
    const input = this._readForm();
    try {
      if (this.editingId) this.handlers.onUpdate(this.editingId, input);
      else this.handlers.onCreate(input);
    } catch (err) {
      this._showError(err.message || "Não foi possível salvar.");
      return;
    }
    this._exitEditMode();
  }

  _enterEditMode(entry) {
    this.editingId = entry.id;
    byId("watchlistField").value = entry.field;
    byId("watchlistValue").value = entry.value;
    byId("watchlistNote").value = entry.note;
    byId("watchlistNotify").checked = entry.notify;
    setText("watchlistSubmit", "Salvar");
    setHidden("watchlistCancel", false);
    this._showError("");
    this._updatePlaceholder();
    this._markEditingCard();
    byId("watchlistValue").focus();
  }

  _exitEditMode() {
    this.editingId = null;
    byId("watchlistForm").reset();
    setText("watchlistSubmit", "Adicionar");
    setHidden("watchlistCancel", true);
    this._showError("");
    this._updatePlaceholder();
    this._markEditingCard();
  }

  _showError(message) {
    setText("watchlistError", message);
  }

  _updatePlaceholder() {
    byId("watchlistValue").placeholder = PLACEHOLDERS[byId("watchlistField").value] || "";
  }

  _markEditingCard() {
    document.querySelectorAll(".watch-card").forEach((card) => {
      card.classList.toggle("editing", card.dataset.id === this.editingId);
    });
  }

  /**
   * Desenha a lista.
   * @param {object[]} entries itens cadastrados
   * @param {Map<string, object>} flightsByEntry voo visível no radar para cada id de item
   */
  render(entries, flightsByEntry) {
    this.entries = entries;
    if (this.editingId && !entries.some((entry) => entry.id === this.editingId)) this._exitEditMode();

    const onRadar = entries.filter((entry) => flightsByEntry.has(entry.id)).length;
    setText("watchlistBadge", String(onRadar));
    setText("watchlistSummary", summaryText(entries.length, onRadar));
    setHidden("watchlistClear", entries.length === 0);

    const list = byId("watchlistList");
    if (entries.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⭐</div>
          <h4>Nenhum voo monitorado</h4>
          <p>Cadastre um voo, matrícula ou código hex. Ele ganha destaque no mapa e você é avisado quando aparecer no radar.</p>
        </div>`;
      return;
    }
    list.replaceChildren(...entries.map((entry) => this._card(entry, flightsByEntry.get(entry.id))));
  }

  _card(entry, flight) {
    const card = document.createElement("div");
    card.className = `watch-card${flight ? " on-radar" : ""}${entry.id === this.editingId ? " editing" : ""}`;
    card.dataset.id = entry.id;

    const status = flight
      ? `No radar • ${escapeHtml(flight.callsign)} • ${formatAlt(flight.alt)} • ${flight.distSBBR.toFixed(0)} NM de BSB`
      : "Fora do radar";
    const note = entry.note ? ` • ${escapeHtml(entry.note)}` : "";
    const bell = entry.notify ? "" : ' <span title="Sem aviso">🔕</span>';

    card.innerHTML = `
      <div class="watch-card-body">
        <strong>${escapeHtml(entry.value)}</strong>${bell}
        <small title="${escapeHtml(WATCH_FIELD_LABELS[entry.field])}">${SHORT_FIELD_LABELS[entry.field]}${note}</small>
        <small class="watch-card-status${flight ? " on-radar" : ""}">${status}</small>
      </div>
      <div class="watch-card-actions">
        ${flight ? '<button class="btn btn-xs btn-outline" type="button" data-action="locate">Ver</button>' : ""}
        <button class="btn btn-xs btn-ghost" type="button" data-action="edit" aria-label="Editar ${escapeHtml(entry.value)}">Editar</button>
        <button class="btn btn-xs btn-ghost" type="button" data-action="delete" aria-label="Remover ${escapeHtml(entry.value)}">✕</button>
      </div>`;

    card.querySelector('[data-action="locate"]')?.addEventListener("click", () => this.handlers.onLocate(flight.hex));
    card.querySelector('[data-action="edit"]').addEventListener("click", () => this._enterEditMode(entry));
    card.querySelector('[data-action="delete"]').addEventListener("click", () => {
      if (window.confirm(`Parar de monitorar ${entry.value}?`)) this.handlers.onDelete(entry.id);
    });
    return card;
  }
}

function summaryText(total, onRadar) {
  if (total === 0) return "Nenhum voo monitorado";
  const plural = total === 1 ? "voo monitorado" : "voos monitorados";
  return `${total} ${plural} • ${onRadar} no radar`;
}
