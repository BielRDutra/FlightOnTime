/**
 * Codificação WAV (PCM 16 bits, mono) e download pelo navegador.
 */

const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const DOWNLOAD_URL_TTL_MS = 4000;

export function encodeWavMono16(samples, sampleRate) {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const view = new DataView(new ArrayBuffer(WAV_HEADER_BYTES + dataBytes));
  const writeAscii = (offset, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);                          // tamanho do bloco fmt
  view.setUint16(20, 1, true);                           // PCM
  view.setUint16(22, 1, true);                           // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * BYTES_PER_SAMPLE, true); // bytes por segundo
  view.setUint16(32, BYTES_PER_SAMPLE, true);            // alinhamento
  view.setUint16(34, 16, true);                          // bits por amostra
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = WAV_HEADER_BYTES;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += BYTES_PER_SAMPLE;
  }
  return new Blob([view], { type: "audio/wav" });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_TTL_MS);
}
