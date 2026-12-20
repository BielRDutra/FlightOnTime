/**
 * Escuta VHF real em segundo plano: proxy com DSP, contingência por stream direto,
 * YouTube/streams externos, squelch, scanner, replay de 15s e reconexão automática.
 */

import {
  ALL_CHANNEL_IDS,
  ATC_CHANNELS,
  BSB_SCAN_CHANNELS,
  CUSTOM_STREAM_CHANNEL,
  STREAM_FREQ_LABEL,
  fallbackChannelId
} from "../../config/atc-channels.js";
import { fetchAtcStationsStatus } from "../../data/server-status-repository.js";
import { byId, isHttpOrigin, on, onClick, queryAll, setActiveByData, setText } from "../../utils/dom.js";
import { clamp, sanitizeStreamUrl } from "../../utils/format.js";
import { RadioLog } from "./radio-log.js";
import { renderStationLists } from "./station-list-view.js";
import { renderTelemetryHud, SpectrumView } from "./spectrum-view.js";
import { VhfAudioGraph } from "./vhf-audio-graph.js";
import { downloadBlob, encodeWavMono16 } from "./wav-export.js";

const REPLAY_SECONDS = 15;
const MIN_REPLAY_SECONDS = 0.5;
const DEFAULT_DUCK_MS = 4800;
const DUCK_FACTOR = 0.18;
const MIN_REPLAY_VOLUME = 0.25;
const MIN_REPLAY_GAIN = 0.2;

const VAD_INTERVAL_MS = 120;
const WATCHDOG_INTERVAL_MS = 2000;
/** Intervalo mínimo entre quadros do espectro (~20 fps). */
const SPECTRUM_FRAME_MS = 50;
const STALL_TIMEOUT_MS = 15000;
const SCANNER_INTERVAL_MS = 1000;
const SCANNER_MIN_DWELL_MS = 7000;
const SCANNER_VOICE_HOLD_MS = 8000;

/** Squelch 0% = áudio contínuo; acima disso, atenua o chiado entre transmissões. */
const OPEN_SQUELCH_VOICE_THRESHOLD = 6;
const SIGNAL_HANG_MS = 1500;
const MIN_LOGGED_TX_S = 1.3;
const SQUELCH_CLOSED_GAIN = 0.20;

const HUD_REFRESH_MS = 140;
const HUD_REFRESH_NO_ANALYSER_MS = 300;
const HUD_FALLBACK_LEVEL = 12;

const STOPPED_STATUS = "Áudio real VHF em segundo plano desligado";
const CUSTOM_LABEL = "Stream ao Vivo Externo";
const YOUTUBE_ID_RE = /(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/;

export class AtcRadioController {
  /** @param {{onRequestTab?: (tab: string) => void}} [hooks] */
  constructor(hooks = {}) {
    this.onRequestTab = hooks.onRequestTab || (() => {});

    // Canal e reprodução
    this.channel = fallbackChannelId();
    this.freqDisplay = ATC_CHANNELS[this.channel].freq;
    this.stationLabel = ATC_CHANNELS[this.channel].label;
    this.customUrl = "";
    this.isPlaying = false;
    this.isReplaying = false;
    this.usingDirectFallback = false;
    this.streamStateText = STOPPED_STATUS;

    // Volume
    this.volume = 70;
    this.isDucked = false;
    this.duckTimer = null;

    // Opções do usuário
    this.dspFilterEnabled = true;
    this.agcEnabled = true;
    this.autoReconnect = true;
    this.squelchLevel = 0; // 0..45 (%)
    this.scanScope = "bsb";
    this.scannerActive = false;

    // Detecção de voz e progresso do stream
    this.isModulating = false;
    this.lastTxTimestamp = null;
    this.txStartTs = null;
    this.lastSignalTs = 0;
    this.lastVoiceLevel = 0;
    this.waitingSinceTs = null;
    this.lastAudioTime = 0;
    this.lastProgressTs = 0;
    this.scanLastSwitchTs = 0;
    this.lastHudSyncTs = 0;
    this.stationHealth = {};

    // Áudio
    this.graph = null;
    this.replay = null;
    this.audioEl = byId("atcStreamAudio");
    this.directAudioEl = typeof Audio !== "undefined" ? new Audio() : null;
    this.ytContainer = byId("atcYtContainer");
    this.ytIframe = null;
    this.spectrum = new SpectrumView(byId("atcSpectrumCanvas"));
    this.log = new RadioLog("atcRadioLog");

    // Laços
    this.rafId = null;
    this.vadTimer = null;
    this.watchdogTimer = null;
    this.scannerTimer = null;

    renderStationLists(this.channel);
    this._bindControls();
    this._attachElementHandlers(this.audioEl, false);
    this._attachElementHandlers(this.directAudioEl, true);
    this._syncUI();
    this.spectrum.drawIdle(this.squelchLevel);
    this.checkStationsHealth(false);
  }

  // ---------------------------------------------------------------------------
  // Controles da interface
  // ---------------------------------------------------------------------------
  _bindControls() {
    onClick("btnAtcBgToggle", () => this.toggle());
    onClick("btnAtcMainToggle", () => this.toggle());
    on("atcBgVolume", "input", (e) => this.setVolume(Number(e.target.value)));
    onClick("btnAtcReplay15", () => this.playInstantReplay(REPLAY_SECONDS));
    onClick("btnAtcSaveWav", () => this.exportLastClipWav(REPLAY_SECONDS));
    onClick("btnAtcScanner", () => this.toggleScanner());
    onClick("btnCheckAtcHealth", () => this.checkStationsHealth(true));
    onClick("btnClearAtcLog", () => this.log.clear());

    const btnDsp = onClick("btnAtcDspFilter", () => {
      this.dspFilterEnabled = !this.dspFilterEnabled;
      btnDsp.classList.toggle("active", this.dspFilterEnabled);
      this._applyProcessing();
      this.log.add("DSP", `Filtro de clareza vocal (220–4.2 kHz) ${this.dspFilterEnabled ? "ativado" : "desativado"}.`);
    });
    const btnAgc = onClick("btnAtcAgc", () => {
      this.agcEnabled = !this.agcEnabled;
      btnAgc.classList.toggle("active", this.agcEnabled);
      this._applyProcessing();
      this.log.add("AGC", `Ganho automático (AGC) ${this.agcEnabled ? "ativado" : "desativado"}.`);
    });
    const btnReconnect = onClick("btnAtcAutoReconnect", () => {
      this.autoReconnect = !this.autoReconnect;
      btnReconnect.classList.toggle("active", this.autoReconnect);
    });

    on("atcSquelchSlider", "input", (e) => this.setSquelch(Number(e.target.value) || 0));
    on("atcScanScopeSelect", "change", (e) => {
      this.scanScope = e.target.value || "bsb";
      this._syncUI();
    });

    on("atcBgChannelSelect", "change", (e) => this._onChannelSelectChange(e.target.value));
    onClick("btnAtcBgNext", () => this._tuneNextChannel());

    // Delegação: as listas são redesenhadas quando chega o catálogo do servidor
    on("atcChannelGrid", "click", (e) => {
      const btn = e.target.closest(".atc-channel-btn");
      if (!btn) return;
      const channel = btn.dataset.channel;
      const preset = ATC_CHANNELS[channel];
      if (!preset && channel !== CUSTOM_STREAM_CHANNEL) return;
      this._tuneManually(channel, preset ? preset.freq : STREAM_FREQ_LABEL,
        preset ? preset.label : "Stream Externo", channel !== CUSTOM_STREAM_CHANNEL);
    });

    on("atcFreqRows", "click", (e) => {
      const preset = ATC_CHANNELS[e.target.closest(".freq-row")?.dataset.channel];
      if (preset) this._tuneManually(preset.id, preset.freq, preset.label, true);
    });

    onClick("btnAtcPlayUrl", () => {
      const rawUrl = this._customUrlInputValue();
      if (!rawUrl) return;
      this._stopScanner();
      this.playCustomStream(rawUrl);
    });
  }

  _customUrlInputValue() {
    const input = byId("atcCustomUrl");
    return input ? input.value.trim() : "";
  }

  /** Escolha manual de canal: interrompe o scanner e (opcionalmente) liga a escuta. */
  _tuneManually(channel, freq, label, autoStart) {
    this._stopScanner();
    this.selectChannel(channel, freq, label);
    if (autoStart && !this.isPlaying) this.start();
  }

  _onChannelSelectChange(channel) {
    if (!channel) return;
    if (channel === CUSTOM_STREAM_CHANNEL && !this.customUrl && !this._customUrlInputValue()) {
      // Sem link ainda: leva o usuário ao campo de URL
      this._stopScanner();
      this.selectChannel(CUSTOM_STREAM_CHANNEL, STREAM_FREQ_LABEL, "Stream Externo");
      this.onRequestTab("atc");
      const input = byId("atcCustomUrl");
      if (input) setTimeout(() => input.focus(), 80);
      return;
    }
    const preset = ATC_CHANNELS[channel];
    this._tuneManually(channel, preset ? preset.freq : STREAM_FREQ_LABEL, preset ? preset.label : CUSTOM_LABEL, true);
  }

  _tuneNextChannel() {
    const pool = this._onlineChannels(1);
    const next = pool[(pool.indexOf(this.channel) + 1) % pool.length];
    const preset = ATC_CHANNELS[next];
    if (!preset) return;
    this._tuneManually(next, preset.freq, preset.label, true);
  }

  /** Canais online, ou todos se houver menos de ``minOnline`` online. */
  _onlineChannels(minOnline) {
    const online = ALL_CHANNEL_IDS.filter((id) => this.stationHealth[id] && this.stationHealth[id].online);
    return online.length >= minOnline ? online : [...ALL_CHANNEL_IDS];
  }

  // ---------------------------------------------------------------------------
  // Eventos dos elementos <audio>
  // ---------------------------------------------------------------------------
  _attachElementHandlers(el, isDirect) {
    if (!el || typeof el.addEventListener !== "function") return;
    // Ignora eventos do elemento que não está em uso no momento
    const isActive = () => this.isPlaying && isDirect === this.usingDirectFallback;

    el.addEventListener("playing", () => {
      if (!isActive()) return;
      this._markProgress(el);
      this.streamStateText = `Ouvindo voz real VHF (${this.freqDisplay} MHz)`;
      this.log.add(`${this.freqDisplay} MHz`, `Áudio VHF ao vivo conectado (${isDirect ? "stream direto" : "proxy DSP ativo"}).`);
      this._syncUI();
    });

    el.addEventListener("waiting", () => {
      if (!isActive()) return;
      if (!this.waitingSinceTs) this.waitingSinceTs = Date.now();
      this.streamStateText = `Conectando ao receptor ${this.freqDisplay} MHz...`;
      this._syncUI();
    });

    el.addEventListener("stalled", () => {
      if (isActive() && el.paused && !this.waitingSinceTs) this.waitingSinceTs = Date.now();
    });

    el.addEventListener("timeupdate", () => {
      if (isActive()) this._markProgress(el);
    });

    el.addEventListener("ended", () => {
      if (!isActive() || this.isReplaying || !this.autoReconnect) return;
      this._reconnect(`Stream ${this.freqDisplay} MHz encerrou; reconectando...`);
    });

    el.addEventListener("error", () => {
      if (!isActive()) return;
      const preset = ATC_CHANNELS[this.channel];
      if (preset && !isDirect && this.directAudioEl) {
        this.waitingSinceTs = Date.now();
        this.log.add(`${this.freqDisplay} MHz`, "Alternando conexão para stream direto de contingência...");
        this._playDirect(preset.directUrl);
        return;
      }
      this.waitingSinceTs = this.waitingSinceTs || Date.now();
      this.streamStateText = "Falha ao conectar no receptor VHF selecionado";
      this.log.add("ERRO", "Stream indisponível no momento. Tentando ou escolha outro canal.");
      this._syncUI();
    });
  }

  _markProgress(el) {
    this.waitingSinceTs = null;
    this.lastAudioTime = Number(el.currentTime) || 0;
    this.lastProgressTs = Date.now();
  }

  _reconnect(message) {
    this.lastAudioTime = 0;
    this.lastProgressTs = Date.now();
    this.waitingSinceTs = null;
    this.log.add("RECONECT", message);
    this._startTransmitters();
  }

  _activeAudioElement() {
    return this.usingDirectFallback && this.directAudioEl ? this.directAudioEl : this.audioEl;
  }

  // ---------------------------------------------------------------------------
  // Grafo de áudio (DSP)
  // ---------------------------------------------------------------------------
  _ensureAudioGraph() {
    if (this.graph) {
      this.graph.resume();
      return true;
    }
    this.graph = VhfAudioGraph.create(
      this.audioEl,
      () => this.isPlaying && !this.isReplaying && !this.usingDirectFallback,
      this._effectiveVolume()
    );
    if (!this.graph) return false;
    this._applyProcessing();
    return true;
  }

  _applyProcessing() {
    this.graph?.applyProcessing({ dspFilter: this.dspFilterEnabled, agc: this.agcEnabled });
  }

  setSquelch(level) {
    this.squelchLevel = level;
    const label = byId("atcSquelchValueLabel");
    if (label) label.textContent = level === 0 ? "0% (Aberto)" : `${level}%`;
    if (level === 0) this.graph?.setSquelchGain(1.0);
  }

  // ---------------------------------------------------------------------------
  // Replay de 15s e exportação WAV
  // ---------------------------------------------------------------------------
  playInstantReplay(seconds = REPLAY_SECONDS) {
    if (this.isReplaying) {
      this._stopReplay();
      this.log.add("REPLAY", "Replay encerrado; retornando ao áudio ao vivo.");
      return;
    }
    if (!this._ensureAudioGraph()) {
      this.log.add("REPLAY", "Ligue a escuta VHF primeiro para carregar o buffer de 15s.");
      return;
    }

    const samples = this.graph.ringBuffer.latest(seconds);
    const sampleRate = this.graph.ringBuffer.sampleRate;
    if (samples.length < sampleRate * MIN_REPLAY_SECONDS) {
      this.log.add("REPLAY", "Buffer ainda vazio — deixe a escuta ligada alguns segundos para gravar.");
      return;
    }

    this.graph.resume();
    this.isReplaying = true;
    const replay = this.graph.playSamples(samples, Math.max(MIN_REPLAY_VOLUME, this._effectiveVolume()), () => {
      if (this.replay === replay) this._stopReplay();
    });
    this.replay = replay;
    this._applyEffectiveVolume();

    this.log.add("REPLAY", `Reproduzindo os últimos ${(samples.length / sampleRate).toFixed(1)}s de fonia captados...`);
    this._startMeterLoop();
    this._syncUI();
  }

  _stopReplay() {
    if (this.replay) {
      const { source, gain } = this.replay;
      source.onended = null;
      ignoreErrors(() => source.stop()); // pode já ter terminado
      ignoreErrors(() => source.disconnect());
      ignoreErrors(() => gain.disconnect());
      this.replay = null;
    }
    this.isReplaying = false;
    this._applyEffectiveVolume();
    this._syncUI();
  }

  exportLastClipWav(seconds = REPLAY_SECONDS) {
    const buffer = this.graph?.ringBuffer;
    const samples = buffer ? buffer.latest(seconds) : new Float32Array(0);
    if (!samples.length) {
      this.log.add("WAV", "Nenhum áudio gravado no buffer ainda para exportar.");
      return;
    }
    downloadBlob(encodeWavMono16(samples, buffer.sampleRate), `fonia-${this.channel}-${Date.now()}.wav`);
    this.log.add("WAV", `Trecho de ${(samples.length / buffer.sampleRate).toFixed(1)}s salvo em .wav.`);
  }

  // ---------------------------------------------------------------------------
  // Scanner
  // ---------------------------------------------------------------------------
  toggleScanner() {
    this.scannerActive = !this.scannerActive;
    if (this.scannerActive) {
      if (!this.isPlaying) this.start();
      this.scanLastSwitchTs = Date.now();
      this._startScannerTimer();
      this.log.add("SCANNER", `Scanner VHF ativado (${this.scanScope === "bsb" ? "Dual-Watch Brasília" : "Varredura Completa"}).`);
    } else {
      this._stopScannerTimer();
      this.log.add("SCANNER", "Scanner automático desativado.");
    }
    this._syncUI();
  }

  _stopScanner() {
    if (!this.scannerActive) return;
    this.scannerActive = false;
    this._stopScannerTimer();
  }

  _startScannerTimer() {
    this._stopScannerTimer();
    this.scannerTimer = setInterval(() => this._scannerTick(), SCANNER_INTERVAL_MS);
  }

  _stopScannerTimer() {
    clearInterval(this.scannerTimer);
    this.scannerTimer = null;
  }

  /** Troca de canal quando não há voz há algum tempo. */
  _scannerTick() {
    if (!this.scannerActive || !this.isPlaying || this.isReplaying || this.isModulating) return;
    const now = Date.now();
    const sinceLastVoice = this.lastTxTimestamp ? now - this.lastTxTimestamp : Infinity;
    if (now - this.scanLastSwitchTs < SCANNER_MIN_DWELL_MS || sinceLastVoice < SCANNER_VOICE_HOLD_MS) return;

    const bsb = BSB_SCAN_CHANNELS.filter((id) => ATC_CHANNELS[id]);
    const candidates = this.scanScope === "all" || bsb.length < 2 ? this._onlineChannels(2) : bsb;
    const next = candidates[(candidates.indexOf(this.channel) + 1) % candidates.length];
    if (!next || next === this.channel) return;

    const preset = ATC_CHANNELS[next];
    if (!preset) return;
    this.scanLastSwitchTs = now;
    this.log.add("SCANNER", `Alternando escuta para ${preset.freq} MHz...`);
    this.selectChannel(next, preset.freq, preset.label);
  }

  // ---------------------------------------------------------------------------
  // Saúde dos receptores
  // ---------------------------------------------------------------------------
  /**
   * Redesenha as listas depois que o catálogo de estações mudou. Se o canal
   * atual sumiu (excluído no painel), passa para o canal padrão.
   */
  refreshStations() {
    if (this.channel !== CUSTOM_STREAM_CHANNEL && !ATC_CHANNELS[this.channel]) this.selectChannel(fallbackChannelId());
    renderStationLists(this.channel);
    setActiveByData(".atc-channel-btn", "channel", this.channel);
    this._syncUI();
    this.checkStationsHealth();
  }

  async checkStationsHealth(force = false) {
    if (!isHttpOrigin()) return;
    const pills = queryAll("[data-health-station]");
    pills.forEach((pill) => setHealthPill(pill, "checking", "Testando..."));
    const btn = byId("btnCheckAtcHealth");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ Testando...";
    }

    try {
      const data = await fetchAtcStationsStatus(force);
      const stations = data.stations || {};
      this.stationHealth = stations;

      pills.forEach((pill) => {
        const info = stations[pill.getAttribute("data-health-station")];
        if (!info) setHealthPill(pill, "", "—");
        else if (info.online) setHealthPill(pill, "online", `ONLINE • ${info.latency_ms}ms`);
        else setHealthPill(pill, "offline", "OFFLINE");
      });
      markChannelOptionsHealth(stations);

      if (force) {
        const ids = Object.keys(stations);
        const onlineCount = ids.filter((id) => stations[id] && stations[id].online).length;
        this.log.add("RECEPTORES", `${onlineCount}/${ids.length} receptores VHF online no momento.`);
      }
    } catch (_err) {
      pills.forEach((pill) => setHealthPill(pill, "offline", "SEM REDE"));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "📡 Testar Receptores";
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Detecção de voz (VAD) e squelch
  // ---------------------------------------------------------------------------
  _startVadTimer() {
    this._stopVadTimer();
    this.vadTimer = setInterval(() => this._updateVad(), VAD_INTERVAL_MS);
  }

  _stopVadTimer() {
    clearInterval(this.vadTimer);
    this.vadTimer = null;
  }

  _updateVad() {
    if (!this.isPlaying || this.isReplaying || this.usingDirectFallback || !this.graph) return;
    const voiceLevel = this.graph.measureVoiceLevel();
    this.lastVoiceLevel = voiceLevel;
    const now = Date.now();
    const squelchOpen = this.squelchLevel === 0;

    if (squelchOpen) this.graph.setSquelchGain(1.0);

    const threshold = squelchOpen ? OPEN_SQUELCH_VOICE_THRESHOLD : this.squelchLevel;
    if (voiceLevel > threshold) {
      this._onVoiceDetected(now);
      if (!squelchOpen) this.graph.setSquelchGain(1.0, 0.025);
    } else if (now - this.lastSignalTs > SIGNAL_HANG_MS) {
      this._onVoiceEnded(now);
      if (!squelchOpen) this.graph.setSquelchGain(SQUELCH_CLOSED_GAIN, 0.12);
    }
  }

  _onVoiceDetected(now) {
    this.lastSignalTs = now;
    this.lastTxTimestamp = now;
    if (!this.isModulating) {
      this.isModulating = true;
      this.txStartTs = now;
    }
  }

  _onVoiceEnded(now) {
    if (this.isModulating && this.txStartTs) {
      const seconds = (now - this.txStartTs) / 1000;
      if (seconds >= MIN_LOGGED_TX_S) {
        this.log.add(`${this.freqDisplay} MHz`, `Transmissão VHF captada (${seconds.toFixed(1)}s).`);
      }
    }
    this.isModulating = false;
    this.txStartTs = null;
  }

  // ---------------------------------------------------------------------------
  // Espectro (requestAnimationFrame)
  // ---------------------------------------------------------------------------
  _startMeterLoop() {
    if (this.rafId) return;
    let lastDrawTs = 0;
    const tick = (ts) => {
      if (!this.isPlaying && !this.isReplaying) {
        this.rafId = null;
        this.spectrum.drawIdle(this.squelchLevel);
        return;
      }
      // Desenha no máximo a ~20 fps e só com a aba Torre visível (poupa bateria no celular)
      if (!document.hidden && ts - lastDrawTs >= SPECTRUM_FRAME_MS && byId("tab-atc")?.classList.contains("active")) {
        lastDrawTs = ts;
        this._renderSpectrumFrame();
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _stopMeterLoop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.spectrum.drawIdle(this.squelchLevel);
  }

  _renderSpectrumFrame() {
    const hasAnalyser = Boolean(this.graph) && !this.usingDirectFallback;
    const mode = this.isReplaying ? "replay" : this.isModulating ? "voice" : "idle";
    this.spectrum.drawFrame(hasAnalyser ? this.graph.readFrequencyBins() : null, mode, this.squelchLevel);

    const now = Date.now();
    const refreshMs = hasAnalyser ? HUD_REFRESH_MS : HUD_REFRESH_NO_ANALYSER_MS;
    if (now - this.lastHudSyncTs > refreshMs) {
      this.lastHudSyncTs = now;
      let level = HUD_FALLBACK_LEVEL;
      if (hasAnalyser) level = this.isReplaying ? this.graph.measureVoiceLevel() : this.lastVoiceLevel;
      this._renderHud(level);
    }
  }

  _renderHud(voiceLevel = 0) {
    renderTelemetryHud({
      isPlaying: this.isPlaying,
      isReplaying: this.isReplaying,
      isDirectStream: this.usingDirectFallback || this.channel === CUSTOM_STREAM_CHANNEL,
      isModulating: this.isModulating,
      scannerActive: this.scannerActive,
      squelchLevel: this.squelchLevel,
      lastTxTimestamp: this.lastTxTimestamp
    }, voiceLevel);
  }

  // ---------------------------------------------------------------------------
  // Watchdog: reconecta quando o stream para de avançar
  // ---------------------------------------------------------------------------
  _startWatchdog() {
    this._stopWatchdog();
    this.watchdogTimer = setInterval(() => this._watchdogTick(), WATCHDOG_INTERVAL_MS);
  }

  _stopWatchdog() {
    clearInterval(this.watchdogTimer);
    this.watchdogTimer = null;
  }

  _watchdogTick() {
    if (!this.isPlaying || this.isReplaying || !this.autoReconnect || this.ytIframe) return;
    const el = this._activeAudioElement();
    const now = Date.now();
    if (el && !el.paused) {
      const currentTime = Number(el.currentTime) || 0;
      if (currentTime > this.lastAudioTime + 0.05) {
        this._markProgress(el);
        return;
      }
    }
    const stalledSince = this.lastProgressTs || this.waitingSinceTs;
    if (stalledSince && now - stalledSince > STALL_TIMEOUT_MS) {
      this._reconnect(`Stream ${this.freqDisplay} MHz sem avanço há 15s; reconectando...`);
    }
  }

  // ---------------------------------------------------------------------------
  // Canal, liga/desliga e volume
  // ---------------------------------------------------------------------------
  selectChannel(channel, freq = null, label = null) {
    const wasPlaying = this.isPlaying;
    if (wasPlaying) this._stopTransmitters();

    const preset = ATC_CHANNELS[channel];
    this.channel = channel;
    this.freqDisplay = freq || (preset ? preset.freq : STREAM_FREQ_LABEL);
    this.stationLabel = label || (preset ? preset.label : "Stream Externo");
    this.usingDirectFallback = !isHttpOrigin();
    this.isModulating = false;
    this.txStartTs = null;
    setActiveByData(".atc-channel-btn", "channel", channel);

    if (wasPlaying) {
      if (channel === CUSTOM_STREAM_CHANNEL && !this.customUrl && this._customUrlInputValue()) {
        this.customUrl = sanitizeStreamUrl(this._customUrlInputValue());
      }
      this._startTransmitters();
    }
    this._syncUI();
  }

  playCustomStream(url) {
    this.customUrl = sanitizeStreamUrl(url);
    this.selectChannel(CUSTOM_STREAM_CHANNEL, STREAM_FREQ_LABEL, CUSTOM_LABEL);
    this.start();
  }

  toggle() {
    if (this.isPlaying) this.stop();
    else this.start();
  }

  start() {
    if (this.channel === CUSTOM_STREAM_CHANNEL && !this.customUrl) {
      const typed = this._customUrlInputValue();
      if (typed) {
        this.customUrl = sanitizeStreamUrl(typed);
      } else {
        this.log.add("STREAM", "Cole um link de stream MP3/YouTube no campo acima ou escolha uma frequência real de Brasília.");
        this.selectChannel(fallbackChannelId());
      }
    }

    this._stopReplay();
    this.isPlaying = true;
    this.usingDirectFallback = !isHttpOrigin();
    this.waitingSinceTs = Date.now();
    this.lastAudioTime = 0;
    this.lastProgressTs = Date.now();
    this.isModulating = false;
    this.txStartTs = null;
    this.streamStateText = `Conectando ao receptor ${this.freqDisplay} MHz...`;

    if (!this.usingDirectFallback && this.channel !== CUSTOM_STREAM_CHANNEL) this._ensureAudioGraph();

    this._startTransmitters();
    this._registerMediaSession();
    this._startMeterLoop();
    this._startVadTimer();
    this._startWatchdog();
    if (this.scannerActive) this._startScannerTimer();
    this._syncUI();
  }

  stop() {
    this.isPlaying = false;
    this.scannerActive = false;
    this.isModulating = false;
    this.waitingSinceTs = null;
    this.lastAudioTime = 0;
    this.lastProgressTs = 0;
    this.txStartTs = null;
    this.streamStateText = STOPPED_STATUS;
    this._stopReplay();
    this._stopVadTimer();
    this._stopScannerTimer();
    this._stopWatchdog();
    this._stopTransmitters();
    this._stopMeterLoop();
    this._syncUI();
  }

  setVolume(value) {
    this.volume = clamp(Number(value) || 0, 0, 100);
    this._applyEffectiveVolume();
  }

  /** Abaixa o rádio temporariamente para o alerta ser ouvido (auto-ducking). */
  duck(durationMs = DEFAULT_DUCK_MS) {
    if (!this.isPlaying && !this.isReplaying) return;
    this.isDucked = true;
    this._applyEffectiveVolume();
    clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => {
      this.isDucked = false;
      this._applyEffectiveVolume();
    }, durationMs);
  }

  _effectiveVolume() {
    const base = this.volume / 100;
    return this.isDucked ? base * DUCK_FACTOR : base;
  }

  _applyEffectiveVolume() {
    const volume = this._effectiveVolume();
    const elementVolume = this.isReplaying ? 0 : volume;

    if (this.graph) this.graph.setOutput({ volume, liveMuted: this.isReplaying });
    else if (this.audioEl) this.audioEl.volume = elementVolume;

    if (this.replay && this.isReplaying && this.graph) {
      this.replay.gain.gain.setTargetAtTime(Math.max(MIN_REPLAY_GAIN, volume), this.graph.now, 0.03);
    }
    if (this.directAudioEl) this.directAudioEl.volume = elementVolume;
    this._setYoutubeVolume(volume);
  }

  _setYoutubeVolume(volume) {
    if (!this.ytIframe || !this.ytIframe.contentWindow) return;
    try {
      this.ytIframe.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "setVolume", args: [Math.round(volume * 100)] }),
        "*"
      );
    } catch (_err) {
      // O sandbox do iframe pode bloquear postMessage
    }
  }

  // ---------------------------------------------------------------------------
  // Transmissores: proxy, stream direto, YouTube e streams externos
  // ---------------------------------------------------------------------------
  _startTransmitters() {
    this._stopTransmitters();
    this.lastAudioTime = 0;
    this.lastProgressTs = Date.now();

    if (this.channel === CUSTOM_STREAM_CHANNEL && this.customUrl && this._startCustomStream()) return;

    const preset = ATC_CHANNELS[this.channel] || ATC_CHANNELS[fallbackChannelId()];
    this.log.add(`${preset.freq} MHz`, `Conectando ao receptor VHF real: ${preset.label}...`);

    if (!this.usingDirectFallback && this.audioEl && isHttpOrigin()) {
      this._playViaProxy(preset);
    } else {
      this._playDirect(preset.directUrl);
    }
  }

  /** @returns {boolean} se conseguiu iniciar o stream externo */
  _startCustomStream() {
    const ytId = (this.customUrl.match(YOUTUBE_ID_RE) || [])[1];
    if (ytId && this.ytContainer) {
      this._startYoutube(ytId);
      return true;
    }
    const player = this.directAudioEl || this.audioEl;
    if (!player) return false;

    this.usingDirectFallback = Boolean(this.directAudioEl);
    player.src = this.customUrl;
    player.volume = this._effectiveVolume();
    player.play()
      .then(() => {
        this.streamStateText = "Reproduzindo stream externo em 2º plano";
        this.log.add("STREAM", `Conectado ao stream externo: ${this.customUrl}`);
        this._syncUI();
      })
      .catch(() => {
        this.log.add("STREAM", "Não foi possível reproduzir o stream diretamente. Tente outro link MP3 ou YouTube Live.");
      });
    return true;
  }

  _startYoutube(videoId) {
    const iframe = document.createElement("iframe");
    iframe.width = "200";
    iframe.height = "120";
    iframe.allow = "autoplay; encrypted-media";
    iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1`;
    this.ytContainer.replaceChildren(iframe);
    this.ytIframe = iframe;
    this.streamStateText = `YouTube Live (${videoId}) em 2º plano`;
    this.log.add("YOUTUBE", `Sintonizado em live do YouTube (${videoId}) em segundo plano.`);
  }

  _playViaProxy(preset) {
    this._ensureAudioGraph();
    this.audioEl.src = `${preset.proxyUrl}&_t=${Date.now()}`;
    this._applyEffectiveVolume();
    const playPromise = this.audioEl.play();
    if (!playPromise || typeof playPromise.catch !== "function") return;
    playPromise.catch((err) => {
      if (err && err.name === "AbortError") return;
      if (!this.usingDirectFallback && this.isPlaying && this.directAudioEl) this._playDirect(preset.directUrl);
    });
  }

  _playDirect(url) {
    const el = this.directAudioEl || this.audioEl;
    if (!el) return;
    this.usingDirectFallback = Boolean(this.directAudioEl);
    el.src = url;
    el.volume = this._effectiveVolume();
    el.play().catch(() => {});
  }

  _stopTransmitters() {
    [this.audioEl, this.directAudioEl].forEach((el) => {
      if (!el) return;
      try {
        el.pause();
        el.removeAttribute("src");
        if (typeof el.load === "function") el.load();
      } catch (_err) {
        // Ambiente sem mídia (headless)
      }
    });
    if (this.ytContainer) this.ytContainer.innerHTML = "";
    this.ytIframe = null;
  }

  _registerMediaSession() {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${this.freqDisplay} MHz • ${this.stationLabel}`,
        artist: "Flight on time (VHF Pro DSP)",
        album: "Escuta Aérea Brasil"
      });
      navigator.mediaSession.setActionHandler("play", () => this.start());
      navigator.mediaSession.setActionHandler("pause", () => this.stop());
    } catch (_err) {
      // Media Session indisponível
    }
  }

  // ---------------------------------------------------------------------------
  // Interface
  // ---------------------------------------------------------------------------
  _syncUI() {
    const live = this.isPlaying || this.isReplaying;
    setText("vhfFreqDisplay", this.freqDisplay);
    setText("vhfStationDesc", this.stationLabel);

    const squelchBadge = byId("atcSquelchBadge");
    if (squelchBadge) {
      squelchBadge.textContent = this.isReplaying ? "REPLAY" : this.isPlaying ? "ON AIR" : "STANDBY";
      squelchBadge.classList.toggle("onair", live);
    }

    setText("atcBgStation", this.freqDisplay === STREAM_FREQ_LABEL
      ? "Stream ao Vivo • 2º Plano"
      : `${this.channel.split("_")[0]} • ${this.freqDisplay} MHz`);

    const select = byId("atcBgChannelSelect");
    if (select && select.value !== this.channel) select.value = this.channel;

    setText("atcBgStatus", this.isReplaying ? "Reproduzindo replay dos últimos 15s..." : this.streamStateText);
    byId("atcOnAirDot")?.classList.toggle("live", this.isPlaying);
    this._syncTabBadge();
    this._syncButtons();
    this._renderHud(0);
  }

  _syncTabBadge() {
    const badge = byId("atcBadge");
    if (!badge) return;
    badge.textContent = this.scannerActive ? "SCAN" : this.isPlaying ? "ON" : "OFF";
    badge.className = this.isPlaying ? "tab-badge" : "tab-badge neutral";
    badge.style.background = this.isPlaying ? "rgba(34, 197, 94, 0.22)" : "";
    badge.style.color = this.isPlaying ? "#4ade80" : "";
  }

  _syncButtons() {
    const btnBg = byId("btnAtcBgToggle");
    if (btnBg) {
      btnBg.textContent = this.isPlaying ? "⏸ Pausar" : "▶ Ouvir";
      btnBg.classList.toggle("active", this.isPlaying);
    }
    const btnMain = byId("btnAtcMainToggle");
    if (btnMain) {
      btnMain.textContent = this.isPlaying ? "⏹ Parar Escuta VHF Real" : "▶ Ligar Escuta VHF Real";
      btnMain.classList.toggle("sim-active", this.isPlaying);
    }
    const btnReplay = byId("btnAtcReplay15");
    if (btnReplay) {
      btnReplay.textContent = this.isReplaying ? "⏹ Parar Replay" : "⏪ Replay 15s";
      btnReplay.classList.toggle("replaying", this.isReplaying);
    }
    const btnScanner = byId("btnAtcScanner");
    if (btnScanner) {
      const mode = this.scanScope === "bsb" ? "Scanner BSB" : "Scanner Tudo";
      btnScanner.textContent = this.scannerActive ? `⏸ Parar ${mode}` : `🔄 ${mode}`;
      btnScanner.classList.toggle("scanning", this.scannerActive);
    }
  }
}

function ignoreErrors(fn) {
  try {
    fn();
  } catch (_err) {
    // Nó de áudio já encerrado/desconectado
  }
}

function setHealthPill(pill, state, text) {
  pill.className = `atc-health-pill${state ? ` ${state}` : ""}`;
  pill.textContent = text;
}

/** Prefixa as opções do seletor com 🟢 (online) ou ⚪ (offline). */
function markChannelOptionsHealth(stations) {
  const select = byId("atcBgChannelSelect");
  if (!select) return;
  Array.from(select.options).forEach((option) => {
    const info = stations[option.value];
    if (!info) return;
    const cleanText = option.textContent.replace(/^(🟢|⚪)\s+/, "");
    option.textContent = `${info.online ? "🟢" : "⚪"} ${cleanText}`;
  });
}
