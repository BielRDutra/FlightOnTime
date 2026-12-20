/**
 * Desenha as listas de estações VHF da aba Torre e da barra do rádio a partir
 * de ``ATC_CHANNELS`` (lista embutida ou a do painel de administração).
 * Todo texto entra como textContent: nada vindo do servidor vira HTML.
 */

import { ALL_CHANNEL_IDS, ATC_CHANNELS, CUSTOM_STREAM_CHANNEL } from "../../config/atc-channels.js";
import { byId } from "../../utils/dom.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function healthPill(stationId) {
  const pill = el("span", "atc-health-pill checking", "Testando...");
  pill.setAttribute("data-health-station", stationId);
  return pill;
}

/** Opções do seletor da barra do rádio (a opção de stream externo fica no fim). */
function renderSelect(activeChannel) {
  const select = byId("atcBgChannelSelect");
  if (!select) return;
  const custom = select.querySelector(`option[value="${CUSTOM_STREAM_CHANNEL}"]`);
  const options = ALL_CHANNEL_IDS.map((id) => {
    const c = ATC_CHANNELS[id];
    const option = el("option", "", `${c.region} • ${c.freq} MHz — ${c.name}`);
    option.value = id;
    return option;
  });
  select.replaceChildren(...options, ...(custom ? [custom] : []));
  select.value = activeChannel;
}

/** Botões da aba Torre (o botão de URL externa fica no fim). */
function renderButtons(activeChannel) {
  const grid = byId("atcChannelGrid");
  if (!grid) return;
  const custom = grid.querySelector(`[data-channel="${CUSTOM_STREAM_CHANNEL}"]`);
  const buttons = ALL_CHANNEL_IDS.map((id) => {
    const c = ATC_CHANNELS[id];
    const button = el("button", `atc-channel-btn${id === activeChannel ? " active" : ""}`);
    button.type = "button";
    button.dataset.channel = id;
    button.dataset.freq = c.freq;
    const top = el("div", "atc-channel-top");
    top.append(el("strong", "", `${c.name} — ${c.freq} MHz`), healthPill(id));
    button.append(top, el("small", "", c.description ? `Áudio VHF real • ${c.description}` : "Áudio VHF real"));
    return button;
  });
  grid.replaceChildren(...buttons, ...(custom ? [custom] : []));
}

/** Tabela "Frequências Sintonizáveis". */
function renderTable() {
  const body = byId("atcFreqRows");
  if (!body) return;
  body.replaceChildren(
    ...ALL_CHANNEL_IDS.map((id) => {
      const c = ATC_CHANNELS[id];
      const row = el("tr", "freq-row");
      row.dataset.channel = id;
      row.dataset.freq = c.freq;
      row.dataset.label = `${c.name} (${c.freq} MHz)`;
      const status = el("td");
      status.append(healthPill(id));
      row.append(el("td", "", c.name), el("td", "", `${c.freq} MHz`), status);
      return row;
    })
  );
}

export function renderStationLists(activeChannel) {
  renderSelect(activeChannel);
  renderButtons(activeChannel);
  renderTable();
}
