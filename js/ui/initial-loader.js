/**
 * Tela de carregamento inicial (mapa → ADS-B → METAR).
 */

import { byId, setText } from "../utils/dom.js";

const STEP_BADGES = Object.freeze({ done: "CONCLUÍDO", active: "ATIVO", pending: "AGUARDANDO" });
const READY_MESSAGE = "Radar SBBR operacional!";
const MIN_VISIBLE_MS = 1200;
const SAFETY_TIMEOUT_MS = 3800;
const HIDE_ANIMATION_MS = 460;

export class InitialLoader {
  /** @param {() => void} onHidden chamado quando a tela some (para redimensionar o mapa) */
  constructor(onHidden) {
    this.onHidden = onHidden;
    this.startedAt = Date.now();
    this.progress = 0;
    this.dismissed = false;
    this.adsbDone = false;
    this.metarDone = false;

    this.update(35, "Sintonizando tráfego ADS-B na TMA Brasília...", { map: "done", adsb: "active", metar: "pending" });
    // Garante que o app abre mesmo se as fontes demorarem
    this.safetyTimer = setTimeout(() => {
      this.update(100, READY_MESSAGE, { map: "done", adsb: "done", metar: "done" });
      this.dismiss();
    }, SAFETY_TIMEOUT_MS);
  }

  /** Registra a conclusão da primeira leitura ADS-B. */
  markAdsbDone() {
    this.adsbDone = true;
    if (this.dismissed) return;
    this.update(
      this.metarDone ? 100 : 75,
      this.metarDone ? READY_MESSAGE : "Carregando boletins METAR da região de Brasília...",
      { map: "done", adsb: "done", metar: this.metarDone ? "done" : "active" }
    );
  }

  /** Registra a conclusão da primeira leitura METAR. */
  markMetarDone() {
    this.metarDone = true;
    if (this.dismissed) return;
    this.update(
      this.adsbDone ? 100 : 65,
      this.adsbDone ? READY_MESSAGE : "Finalizando telemetria ADS-B na TMA Brasília...",
      { map: "done", adsb: this.adsbDone ? "done" : "active", metar: "done" }
    );
  }

  /** Conclui e some depois do tempo mínimo de exibição. */
  finish() {
    if (this.dismissed) return;
    this.update(100, READY_MESSAGE, { map: "done", adsb: "done", metar: "done" });
    const remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - this.startedAt));
    setTimeout(() => this.dismiss(), remaining);
  }

  /** @param {{map?: string, adsb?: string, metar?: string}} steps */
  update(percent, statusText, steps) {
    // A barra nunca volta para trás
    this.progress = Math.max(this.progress, Math.min(100, Math.round(percent)));
    const fill = byId("loaderProgressFill");
    if (fill) fill.style.width = `${this.progress}%`;
    setText("loaderPercent", `${this.progress}%`);
    if (statusText) setText("loaderStatusText", statusText);
    Object.entries(steps || {}).forEach(([step, state]) => renderStep(`step-${step}`, state));
  }

  dismiss() {
    if (this.dismissed) return;
    this.dismissed = true;
    clearTimeout(this.safetyTimer);

    const loader = byId("initialLoader");
    if (!loader) return;
    this.onHidden();
    loader.classList.add("is-hiding");
    setTimeout(() => {
      loader.classList.add("hidden");
      this.onHidden();
    }, HIDE_ANIMATION_MS);
  }
}

function renderStep(stepId, state) {
  const stepEl = byId(stepId);
  if (!stepEl) return;
  stepEl.classList.remove("pending", "active", "done");
  stepEl.classList.add(state);
  const badge = stepEl.querySelector(".step-badge");
  if (badge && STEP_BADGES[state]) badge.textContent = STEP_BADGES[state];
}
