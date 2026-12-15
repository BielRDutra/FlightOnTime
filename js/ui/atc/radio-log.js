/**
 * Log de eventos da escuta VHF (conexões, transmissões captadas, scanner...).
 */

import { formatTime } from "../../utils/format.js";

const MAX_ENTRIES = 35;
const EMPTY_MESSAGE = "Clique em Ligar Escuta VHF Real para ouvir as comunicações ao vivo em Brasília. Nota: em rádio real, há silêncio nos intervalos entre chamadas.";

export class RadioLog {
  constructor(containerId) {
    this.containerId = containerId;
    this.entries = [];
  }

  add(tag, text) {
    this.entries.unshift({ ts: Date.now(), tag, text });
    if (this.entries.length > MAX_ENTRIES) this.entries.pop();
    this.render();
  }

  clear() {
    this.entries = [];
    this.render();
  }

  render() {
    const box = document.getElementById(this.containerId);
    if (!box) return;
    if (!this.entries.length) {
      box.innerHTML = `<div class="atc-log-empty">${EMPTY_MESSAGE}</div>`;
      return;
    }
    // textContent: o texto pode conter URLs coladas pelo usuário
    box.replaceChildren(...this.entries.map(renderEntry));
  }
}

function renderEntry(entry) {
  const item = document.createElement("div");
  item.className = "atc-log-item";
  const time = document.createElement("time");
  time.textContent = `[${formatTime(entry.ts)}] ${entry.tag}`;
  const text = document.createElement("span");
  text.textContent = entry.text;
  item.append(time, text);
  return item;
}
