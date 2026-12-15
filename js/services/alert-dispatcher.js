/**
 * Emite alertas: tom sonoro (Web Audio), voz (TTS) e notificação (navegador ou Android).
 */

import { ALERT_META, AlertType } from "../config/alerts.js";
import { clamp } from "../utils/format.js";
import { callBridge, isAndroidApp } from "../utils/native-bridge.js";

const TTS_COOLDOWN_MS = 2500;
const TONE_GAIN = 0.28;
const NOTIFICATION_ICON = "/icon.svg";

/** Sequências de bipes: [frequência Hz, início s, duração s, forma de onda]. */
const TONES = Object.freeze({
  // Duplo tom aeronáutico de urgência
  urgent: [[880, 0.0, 0.14, "sawtooth"], [1174.66, 0.17, 0.22, "sawtooth"]],
  // Holding / teste
  attention: [[659.25, 0.0, 0.16, "sine"], [880, 0.2, 0.2, "sine"]],
  // Voo monitorado apareceu no radar (tom ascendente, menos urgente)
  watched: [[523.25, 0.0, 0.12, "triangle"], [659.25, 0.14, 0.12, "triangle"], [783.99, 0.28, 0.18, "triangle"]]
});

function hasNotificationApi() {
  return typeof Notification !== "undefined";
}

export class AlertDispatcher {
  /** @param {() => {soundEnabled: boolean, ttsEnabled: boolean, volume: number}} getSettings */
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.audioCtx = null;
    this.pushGranted = isAndroidApp() || (hasNotificationApi() && Notification.permission === "granted");
    this.lastSpokenAt = 0;
  }

  /** Cria/retoma o AudioContext (navegadores exigem um gesto do usuário). */
  unlockAudio() {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return false;
    if (!this.audioCtx) this.audioCtx = new AudioContextCtor();
    if (this.audioCtx.state === "suspended") this.audioCtx.resume().catch(() => {});
    return true;
  }

  playTone(alertType) {
    this._playSequence(alertType === AlertType.GO_AROUND ? TONES.urgent : TONES.attention);
  }

  _playSequence(sequence) {
    const settings = this.getSettings();
    if (!settings.soundEnabled || !this.unlockAudio()) return;

    const peak = clamp(settings.volume / 100, 0.02, 1) * TONE_GAIN;
    sequence.forEach(([freq, offset, duration, wave]) => this._scheduleBeep(freq, offset, duration, wave, peak));
  }

  _scheduleBeep(freq, offset, duration, wave, peak) {
    const start = this.audioCtx.currentTime + offset;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  speak(text) {
    const settings = this.getSettings();
    if (!settings.ttsEnabled || !("speechSynthesis" in window)) return;
    const now = Date.now();
    if (now - this.lastSpokenAt < TTS_COOLDOWN_MS) return;
    this.lastSpokenAt = now;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "pt-BR";
      utterance.rate = 1.05;
      utterance.volume = clamp(settings.volume / 100, 0.1, 1);
      window.speechSynthesis.speak(utterance);
    } catch (_err) {
      // O navegador pode bloquear TTS antes de uma interação
    }
  }

  /** @returns {Promise<"granted" | "denied" | "default" | "unsupported">} */
  async requestPushPermission() {
    if (isAndroidApp() || (hasNotificationApi() && Notification.permission === "granted")) {
      this.pushGranted = true;
      return "granted";
    }
    if (!hasNotificationApi()) return "unsupported";
    const result = await Notification.requestPermission();
    this.pushGranted = result === "granted";
    return result;
  }

  sendNotification(title, body, tag) {
    if (callBridge("showNotification", String(title || ""), String(body || ""))) return;
    if (!this.pushGranted || !hasNotificationApi()) return;

    const showFallback = () => new Notification(title, { body, tag, icon: NOTIFICATION_ICON });
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready
          .then((reg) => {
            if (reg && reg.showNotification) {
              reg.showNotification(title, { body, tag, icon: NOTIFICATION_ICON, badge: NOTIFICATION_ICON, renotify: true });
            }
          })
          .catch(showFallback);
      } else {
        showFallback();
      }
    } catch (_err) {
      // Notificações bloqueadas pelo navegador
    }
  }

  dispatch(alert) {
    const meta = ALERT_META[alert.type];
    this.playTone(alert.type);
    this.speak(alert.speechText || `${meta.ttsPrefix}: ${alert.callsign}. ${alert.summary}`);
    this.sendNotification(`${meta.label} • ${alert.callsign}`, alert.summary, `${alert.hex}-${alert.type}`);
  }

  /** Aviso de que um voo da aba "Meus Voos" apareceu no radar. */
  announceWatchedFlight(flight, entry) {
    const note = entry.note ? ` (${entry.note})` : "";
    const distNM = Math.round(flight.distSBBR);
    this._playSequence(TONES.watched);
    this.speak(`Voo monitorado ${flight.callsign}${note} apareceu no radar, a ${distNM} milhas de Brasília.`);
    this.sendNotification(
      `Voo monitorado • ${flight.callsign}`,
      `${entry.value}${note} apareceu no radar a ${distNM} NM de SBBR.`,
      `watch-${flight.hex}`
    );
  }

  testAlert() {
    this.unlockAudio();
    this.playTone(AlertType.GO_AROUND);
    this.speak("Teste de alerta sonoro ativado. Radar Brasília monitorando órbitas, arremetidas e alternados.");
    this.sendNotification(
      "Flight on time — Teste OK",
      "Alertas sonoros e notificações operacionais em Brasília (SBBR).",
      "bsb-test"
    );
  }
}
