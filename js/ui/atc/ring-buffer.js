/**
 * Buffer circular de amostras PCM (mono) para replay e exportação dos últimos segundos.
 */

export class AudioRingBuffer {
  constructor(sampleRate, seconds) {
    this.sampleRate = sampleRate;
    this.capacity = Math.floor(sampleRate * seconds);
    this.samples = new Float32Array(this.capacity);
    this.writePos = 0;
    this.filled = 0;
  }

  push(chunk) {
    if (!chunk || !chunk.length) return;
    let pos = this.writePos;
    for (let i = 0; i < chunk.length; i++) {
      this.samples[pos] = chunk[i];
      pos = (pos + 1) % this.capacity;
    }
    this.writePos = pos;
    this.filled = Math.min(this.capacity, this.filled + chunk.length);
  }

  /** Cópia das últimas ``seconds`` segundos gravadas (pode ser menor se ainda não encheu). */
  latest(seconds) {
    const count = Math.min(this.filled, Math.floor(seconds * this.sampleRate));
    const out = new Float32Array(count);
    let readPos = (this.writePos - count + this.capacity) % this.capacity;
    for (let i = 0; i < count; i++) {
      out[i] = this.samples[readPos];
      readPos = (readPos + 1) % this.capacity;
    }
    return out;
  }
}
