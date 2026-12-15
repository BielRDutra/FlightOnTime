/**
 * Desenho do espectro VHF e do painel de telemetria (modulação, S-meter, última fonia).
 */

import { clamp, formatTime } from "../../utils/format.js";
import { setText } from "../../utils/dom.js";

const BAR_COUNT = 28;
const BAR_GAP = 3;
const BINS_SPAN = 32;
const SMOOTHING = 0.45;
const BAR_COLORS = Object.freeze({ replay: "#38bdf8", voice: "#4ade80", idle: "#334155" });

export class SpectrumView {
  /** @param {HTMLCanvasElement | null} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.bars = new Array(BAR_COUNT).fill(0);
  }

  _context() {
    if (!this.canvas || typeof this.canvas.getContext !== "function") return null;
    return this.canvas.getContext("2d");
  }

  /** Tela parada: linha central e limiar do squelch. */
  drawIdle(squelchLevel) {
    const ctx = this._context();
    if (!ctx) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();

    this._drawSquelchLine(ctx, squelchLevel, "rgba(251, 191, 36, 0.35)");
  }

  /**
   * @param {Uint8Array | null} bins dados do analisador (null quando não há Web Audio)
   * @param {"replay" | "voice" | "idle"} mode cor das barras
   */
  drawFrame(bins, mode, squelchLevel) {
    const ctx = this._context();
    if (!ctx) return;
    const { width, height } = this.canvas;
    ctx.clearRect(0, 0, width, height);

    if (bins) {
      const barWidth = (width - BAR_GAP * (BAR_COUNT - 1)) / BAR_COUNT;
      ctx.fillStyle = BAR_COLORS[mode];
      for (let b = 0; b < BAR_COUNT; b++) {
        const level = (bins[1 + Math.floor((b / BAR_COUNT) * BINS_SPAN)] || 0) / 255;
        this.bars[b] = this.bars[b] * SMOOTHING + level * (1 - SMOOTHING);
        const barHeight = Math.max(2, this.bars[b] * (height - 6));
        ctx.fillRect(b * (barWidth + BAR_GAP), height - barHeight, barWidth, barHeight);
      }
    }

    ctx.lineWidth = 1;
    this._drawSquelchLine(ctx, squelchLevel, "rgba(251, 191, 36, 0.5)");
  }

  _drawSquelchLine(ctx, squelchLevel, color) {
    const { width, height } = this.canvas;
    const y = height - Math.max(2, (squelchLevel / 100) * (height - 6)) - 2;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * Atualiza o painel de telemetria.
 * @param {{isPlaying, isReplaying, isDirectStream, isModulating, scannerActive, squelchLevel, lastTxTimestamp}} state
 */
export function renderTelemetryHud(state, voiceLevel = 0) {
  const badge = document.getElementById("atcModulationBadge");
  if (badge) {
    const { text, cssClass } = modulationBadge(state);
    badge.textContent = text;
    badge.className = `vhf-mod-badge${cssClass ? ` ${cssClass}` : ""}`;
  }

  setText("atcSignalDbLabel", signalLabel(state, voiceLevel));
  setText("atcLastTxLabel", state.lastTxTimestamp ? `Última fonia: ${formatTime(state.lastTxTimestamp)}` : "Última fonia: —");
}

function modulationBadge(state) {
  if (state.isReplaying) return { text: "⏪ REPLAY 15s", cssClass: "replaying" };
  if (!state.isPlaying) return { text: "STANDBY", cssClass: "" };
  if (state.isDirectStream) return { text: "🟢 STREAM DIRETO", cssClass: "modulating" };
  if (state.isModulating) return { text: "🟢 RX MODULANDO (VOZ)", cssClass: "modulating" };
  if (state.scannerActive) return { text: "🔄 VARRENDO FREQ...", cssClass: "scanning" };
  return { text: state.squelchLevel > 0 ? "SILÊNCIO (SQUELCH)" : "CHIADO ABERTO", cssClass: "squelched" };
}

/** S-meter aproximado: S1..S9 e -60..0 dB. */
function signalLabel(state, voiceLevel) {
  if (!state.isPlaying && !state.isReplaying) return "S0 • -60 dB";
  const level = clamp(voiceLevel, 0, 100);
  const db = clamp(Math.round(-60 + (level / 100) * 60), -60, 0);
  const sUnit = clamp(Math.round((level / 100) * 9), 1, 9);
  return `S${sUnit} • ${db} dB`;
}
