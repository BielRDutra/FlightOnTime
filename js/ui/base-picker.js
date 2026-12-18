/**
 * Caixa de escolha da base: favoritos no topo (Brasília sempre primeiro) e
 * busca por cidade, ICAO ou IATA em todos os aeroportos do catálogo.
 *
 * Não guarda estado próprio: recebe a base atual e os favoritos em ``open`` e
 * avisa a escolha por ``onChoose`` e as estrelas por ``onToggleFavorite``.
 */

import { BRAZIL_AIRPORTS, DEFAULT_BASE_ICAO, findBrazilAirport } from "../config/airports.js";
import { byId, setHidden } from "../utils/dom.js";
import { escapeHtml } from "../utils/format.js";

const SIZE_LABEL = Object.freeze({ large: "Grande porte", medium: "Médio porte", small: "Regional" });
/** Sem busca, a lista "Todos" mostra só os maiores (a busca encontra os demais). */
const DEFAULT_LIST_SIZES = Object.freeze(["large", "medium"]);

const normalize = (text) =>
  String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

function matches(apt, term) {
  if (!term) return true;
  return normalize(`${apt.icao} ${apt.iata} ${apt.city} ${apt.uf} ${apt.name}`).includes(term);
}

export class BasePicker {
  /**
   * @param {{onChoose: (icao: string) => void, onToggleFavorite: (icao: string) => void}} handlers
   */
  constructor({ onChoose, onToggleFavorite }) {
    this.onChoose = onChoose;
    this.onToggleFavorite = onToggleFavorite;
    this.currentIcao = DEFAULT_BASE_ICAO;
    this.favorites = [DEFAULT_BASE_ICAO];
    this.closable = false;
    this.onClose = null;
    this._bind();
  }

  _bind() {
    byId("basePickerSearch").addEventListener("input", () => this._renderList());
    byId("basePickerContinue").addEventListener("click", () => this.onChoose(this.currentIcao));
    byId("basePickerClose").addEventListener("click", () => this.close());
    byId("basePicker").addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.closable) this.close();
    });
    // Um ouvinte para todas as linhas (a lista é redesenhada a cada busca)
    byId("basePickerList").addEventListener("click", (ev) => {
      const star = ev.target.closest("[data-favorite]");
      if (star) {
        this.onToggleFavorite(star.dataset.favorite);
        return;
      }
      const row = ev.target.closest("[data-icao]");
      if (row) this.onChoose(row.dataset.icao);
    });
  }

  /**
   * @param {{currentIcao: string, favorites: string[], closable?: boolean, onClose?: () => void}} state
   *   ``closable``: pode fechar sem escolher (aberta pelo cabeçalho)
   */
  open({ currentIcao, favorites, closable = false, onClose = null }) {
    this.currentIcao = currentIcao;
    this.favorites = favorites;
    this.closable = closable;
    this.onClose = onClose;
    byId("basePickerSearch").value = "";
    setHidden("basePickerClose", !closable);
    this._renderList();
    setHidden("basePicker", false);
    byId("basePickerContinue").focus({ preventScroll: true });
  }

  /** Atualiza as estrelas sem perder a busca digitada. */
  setFavorites(favorites) {
    this.favorites = favorites;
    this._renderList();
  }

  close() {
    setHidden("basePicker", true);
    const onClose = this.onClose;
    this.onClose = null;
    if (onClose) onClose();
  }

  get isOpen() {
    return !byId("basePicker").classList.contains("hidden");
  }

  _renderList() {
    const term = normalize(byId("basePickerSearch").value.trim());
    const current = findBrazilAirport(this.currentIcao);
    const showCurrent = current && !this.favorites.includes(current.icao) && matches(current, term);
    const favorites = this.favorites.map(findBrazilAirport).filter((apt) => apt && matches(apt, term));
    const others = BRAZIL_AIRPORTS.filter((apt) =>
      !this.favorites.includes(apt.icao) && apt.icao !== this.currentIcao &&
      (term ? matches(apt, term) : DEFAULT_LIST_SIZES.includes(apt.size))
    );

    const sections = [];
    if (showCurrent) sections.push(this._sectionHtml("Acompanhando agora", [current]));
    if (favorites.length) sections.push(this._sectionHtml("★ Favoritos", favorites));
    if (others.length) sections.push(this._sectionHtml(term ? "Resultados" : "Principais aeroportos", others));
    byId("basePickerList").innerHTML = sections.join("") ||
      `<div class="base-picker-empty">Nenhum aeroporto encontrado para "${escapeHtml(byId("basePickerSearch").value)}".</div>`;
  }

  _sectionHtml(title, airports) {
    return `<div class="base-picker-section">${escapeHtml(title)}</div>${airports.map((apt) => this._rowHtml(apt)).join("")}`;
  }

  _rowHtml(apt) {
    const isCurrent = apt.icao === this.currentIcao;
    const isFavorite = this.favorites.includes(apt.icao);
    const isPinned = apt.icao === DEFAULT_BASE_ICAO;
    const code = apt.iata || apt.icao;
    const star = isPinned
      ? `<span class="base-star pinned" title="Favorito fixo">★</span>`
      : `<button class="base-star ${isFavorite ? "on" : ""}" type="button" data-favorite="${apt.icao}"
           aria-pressed="${isFavorite}" aria-label="${isFavorite ? "Remover dos" : "Adicionar aos"} favoritos: ${escapeHtml(apt.city)}">${isFavorite ? "★" : "☆"}</button>`;
    return `
      <div class="base-row ${isCurrent ? "current" : ""}" role="option" aria-selected="${isCurrent}">
        <button class="base-row-main" type="button" data-icao="${apt.icao}">
          <span class="base-row-code">${escapeHtml(code)}</span>
          <span class="base-row-text">
            <strong>${escapeHtml(apt.city)}${apt.uf ? ` / ${escapeHtml(apt.uf)}` : ""}</strong>
            <small>${apt.icao} • ${escapeHtml(SIZE_LABEL[apt.size] || "")}${isCurrent ? " • acompanhando agora" : ""}</small>
          </span>
        </button>
        ${star}
      </div>`;
  }
}
