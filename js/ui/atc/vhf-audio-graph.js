/**
 * Cadeia Web Audio da escuta VHF:
 *
 *   <audio> → passa-alta → presença → passa-baixa → AGC → analisador → squelch → ao vivo → volume → saída
 *                                                    └→ captura (buffer de replay)
 *
 * O analisador fica antes do squelch e do volume para medir o sinal real, sem realimentação.
 */

import { AudioRingBuffer } from "./ring-buffer.js";

const RAMP_S = 0.03;
const REPLAY_BUFFER_SECONDS = 15;
const CAPTURE_BLOCK = 4096;

/** Faixas de energia de voz no analisador (bins ~340 Hz a ~4,1 kHz). */
const VOICE_BIN_FIRST = 2;
const VOICE_BIN_LAST = 24;

const DSP = Object.freeze({
  on: { highpassHz: 220, presenceGainDb: 2.5, lowpassHz: 4200 },
  off: { highpassHz: 20, presenceGainDb: 0, lowpassHz: 18000 },
  presenceHz: 1750,
  presenceQ: 0.85
});

const AGC = Object.freeze({
  on: { thresholdDb: -26, ratio: 4 },
  off: { thresholdDb: 0, ratio: 1 },
  kneeDb: 18,
  attackS: 0.015,
  releaseS: 0.35
});

export class VhfAudioGraph {
  /**
   * @param {HTMLAudioElement} audioEl elemento de onde o áudio é capturado
   * @param {() => boolean} shouldCapture decide se grava o bloco atual
   * @param {number} initialVolume volume inicial (0..1)
   */
  static create(audioEl, shouldCapture, initialVolume) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!audioEl || !AudioCtx) return null;
    try {
      return new VhfAudioGraph(new AudioCtx(), audioEl, shouldCapture, initialVolume);
    } catch (_err) {
      return null;
    }
  }

  constructor(ctx, audioEl, shouldCapture, initialVolume) {
    this.ctx = ctx;
    this.resume();

    const source = ctx.createMediaElementSource(audioEl);
    this.highpass = ctx.createBiquadFilter();
    this.highpass.type = "highpass";

    this.presence = ctx.createBiquadFilter();
    this.presence.type = "peaking";
    this.presence.frequency.value = DSP.presenceHz;
    this.presence.Q.value = DSP.presenceQ;

    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = "lowpass";

    this.agc = ctx.createDynamicsCompressor();
    this.agc.knee.value = AGC.kneeDb;
    this.agc.attack.value = AGC.attackS;
    this.agc.release.value = AGC.releaseS;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.72;
    this.freqBins = new Uint8Array(this.analyser.frequencyBinCount);

    this.squelchGain = ctx.createGain();
    this.liveGain = ctx.createGain();
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = initialVolume;

    this.ringBuffer = new AudioRingBuffer(ctx.sampleRate || 44100, REPLAY_BUFFER_SECONDS);

    connectChain(source, this.highpass, this.presence, this.lowpass, this.agc, this.analyser,
      this.squelchGain, this.liveGain, this.masterGain, ctx.destination);
    this._attachCapture(shouldCapture);

    // Com o ganho controlado pelo Web Audio, o elemento fica em volume máximo
    audioEl.volume = 1.0;
  }

  /** ScriptProcessor ligado a um ganho zero: grava sem duplicar o som. */
  _attachCapture(shouldCapture) {
    if (typeof this.ctx.createScriptProcessor !== "function") return;
    const capture = this.ctx.createScriptProcessor(CAPTURE_BLOCK, 1, 1);
    const silentSink = this.ctx.createGain();
    silentSink.gain.value = 0;
    capture.onaudioprocess = (ev) => {
      if (shouldCapture()) this.ringBuffer.push(ev.inputBuffer.getChannelData(0));
    };
    connectChain(this.agc, capture, silentSink, this.ctx.destination);
  }

  get now() {
    return this.ctx.currentTime;
  }

  resume() {
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  }

  applyProcessing({ dspFilter, agc }) {
    const t = this.now;
    const dsp = dspFilter ? DSP.on : DSP.off;
    this.highpass.frequency.setTargetAtTime(dsp.highpassHz, t, RAMP_S);
    this.presence.frequency.setTargetAtTime(DSP.presenceHz, t, RAMP_S);
    this.presence.Q.setTargetAtTime(DSP.presenceQ, t, RAMP_S);
    this.presence.gain.setTargetAtTime(dsp.presenceGainDb, t, RAMP_S);
    this.lowpass.frequency.setTargetAtTime(dsp.lowpassHz, t, RAMP_S);

    const comp = agc ? AGC.on : AGC.off;
    this.agc.threshold.setTargetAtTime(comp.thresholdDb, t, RAMP_S);
    this.agc.knee.setTargetAtTime(AGC.kneeDb, t, RAMP_S);
    this.agc.ratio.setTargetAtTime(comp.ratio, t, RAMP_S);
    this.agc.attack.setTargetAtTime(AGC.attackS, t, RAMP_S);
    this.agc.release.setTargetAtTime(AGC.releaseS, t, RAMP_S);
  }

  setSquelchGain(value, timeConstant = RAMP_S) {
    this.squelchGain.gain.setTargetAtTime(value, this.now, timeConstant);
  }

  /** Volume geral e silenciamento do áudio ao vivo durante o replay. */
  setOutput({ volume, liveMuted }) {
    this.liveGain.gain.setTargetAtTime(liveMuted ? 0 : 1.0, this.now, RAMP_S);
    this.masterGain.gain.setTargetAtTime(volume, this.now, RAMP_S);
  }

  readFrequencyBins() {
    this.analyser.getByteFrequencyData(this.freqBins);
    return this.freqBins;
  }

  /** Nível de voz (0..100) a partir da energia nas faixas de fala. */
  measureVoiceLevel() {
    const bins = this.readFrequencyBins();
    let sum = 0;
    let count = 0;
    for (let i = VOICE_BIN_FIRST; i <= VOICE_BIN_LAST && i < bins.length; i++) {
      sum += bins[i];
      count += 1;
    }
    return count > 0 ? (sum / (count * 255)) * 100 : 0;
  }

  /**
   * Toca amostras gravadas (passando pelo analisador para o espectro).
   * @returns {{source: AudioBufferSourceNode, gain: GainNode}}
   */
  playSamples(samples, volume, onEnded) {
    const buffer = this.ctx.createBuffer(1, samples.length, this.ringBuffer.sampleRate);
    buffer.copyToChannel(samples, 0);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    source.connect(gain);
    gain.connect(this.ctx.destination);
    gain.connect(this.analyser);
    source.onended = onEnded;
    source.start();
    return { source, gain };
  }
}

function connectChain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
}
