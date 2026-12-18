/**
 * Controles do mapa: botões sobre o mapa e aba Mapa (estilo, anéis, rótulos).
 *
 * Os dois lugares mostram o mesmo estado, desenhado por ``renderMapControls``.
 */

import { byId, onClick, queryAll } from "../utils/dom.js";

const STYLE_CARD_SELECTOR = ".map-style-card[data-map-layer]";

/**
 * @param {{
 *   onCycleLayer: () => void,
 *   onSelectLayer: (key: string) => void,
 *   onToggleRings: () => void,
 *   onToggleLabels: () => void,
 *   onCenter: () => void,
 *   getState: () => {ringsVisible: boolean, labelsVisible: boolean}
 * }} handlers
 */
export function bindMapControls({ onCycleLayer, onSelectLayer, onToggleRings, onToggleLabels, onCenter, getState }) {
  onClick("btnMapLayer", onCycleLayer);
  onClick("btnToggleRings", onToggleRings);
  onClick("btnToggleLabels", onToggleLabels);
  onClick("btnCenterBase", onCenter);
  onClick("btnMapTabCenterBase", onCenter);

  queryAll(STYLE_CARD_SELECTOR).forEach((card) => {
    card.addEventListener("click", () => onSelectLayer(card.dataset.mapLayer));
  });

  // As caixas da aba só alternam quando divergem do estado atual (o botão sobre o mapa pode ter mudado antes)
  byId("mapTabToggleRings")?.addEventListener("change", (e) => {
    if (e.target.checked !== getState().ringsVisible) onToggleRings();
  });
  byId("mapTabToggleLabels")?.addEventListener("change", (e) => {
    if (e.target.checked !== getState().labelsVisible) onToggleLabels();
  });
}

/** @param {{layerKey: string, layerLabel: string, layerShortName: string, ringsVisible: boolean, labelsVisible: boolean}} state */
export function renderMapControls({ layerKey, layerLabel, layerShortName, ringsVisible, labelsVisible }) {
  const btnLayer = byId("btnMapLayer");
  if (btnLayer) btnLayer.textContent = layerLabel;
  const styleName = byId("mapCurrentStyleName");
  if (styleName) styleName.textContent = layerShortName;

  queryAll(STYLE_CARD_SELECTOR).forEach((card) => {
    const active = card.dataset.mapLayer === layerKey;
    card.classList.toggle("active", active);
    card.setAttribute("aria-pressed", active ? "true" : "false");
  });

  byId("btnToggleRings")?.classList.toggle("active", ringsVisible);
  byId("btnToggleLabels")?.classList.toggle("active", labelsVisible);
  const ringsBox = byId("mapTabToggleRings");
  if (ringsBox) ringsBox.checked = ringsVisible;
  const labelsBox = byId("mapTabToggleLabels");
  if (labelsBox) labelsBox.checked = labelsVisible;
}
