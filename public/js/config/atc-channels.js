/**
 * Receptores VHF reais. ``proxyUrl`` passa pelo servidor (com DSP);
 * ``directUrl`` é a contingência quando o proxy falha.
 *
 * A lista começa com as estações embutidas e é trocada pela do servidor
 * (editada no painel de administração) quando ``applyStationCatalog`` recebe
 * uma lista válida. ``ATC_CHANNELS`` e ``ALL_CHANNEL_IDS`` são atualizados no
 * lugar, então quem já importou continua vendo a lista atual.
 */

export const DEFAULT_CHANNEL = "BSB_1285";
export const CUSTOM_STREAM_CHANNEL = "CUSTOM_STREAM";
export const STREAM_FREQ_LABEL = "STREAM";
/** Canais varridos pelo scanner no modo "Dual-Watch Brasília". */
export const BSB_SCAN_CHANNELS = Object.freeze(["BSB_1285", "BSB_1340"]);

const STATION_ID_RE = /^[A-Z0-9_]{3,24}$/;
const REGION_RE = /^[A-Z]{2,4}$/;
const FREQ_RE = /^\d{3}\.\d{3}$/;
const MAX_STATIONS = 50;

const BUILT_IN_STATIONS = [
  { id: "BSB_1285", region: "BSB", name: "Centro Brasília", description: "Área Brasília (ACC-BS)", freq: "128.500", stream_url: "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB" },
  { id: "BSB_1340", region: "BSB", name: "Brasília Setor", description: "Setor Brasília", freq: "134.000", stream_url: "https://ssl1.transmissaodigital.com:20107/134.0RCB" },
  { id: "SP_1349", region: "SP", name: "Aproximação SP Setor 1", description: "APP São Paulo", freq: "134.900", stream_url: "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB" },
  { id: "SP_13385", region: "SP", name: "Aproximação SP Setor 2", description: "APP São Paulo", freq: "133.850", stream_url: "https://ssl1.transmissaodigital.com:20106/APP133.85RCB" },
  { id: "SP_12905", region: "SP", name: "Controle SP", description: "Controle São Paulo", freq: "129.050", stream_url: "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB" },
  { id: "SP_12045", region: "SP", name: "Controle SP 2", description: "Controle São Paulo", freq: "120.450", stream_url: "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB" },
  { id: "CWB_1351", region: "CWB", name: "Centro Curitiba", description: "ACC Curitiba", freq: "135.100", stream_url: "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta" },
  { id: "VCP_13625", region: "VCP", name: "Campinas Viracopos", description: "Pátio Azul / SBKP", freq: "136.250", stream_url: "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB" }
];

function httpsUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch (_err) {
    return null;
  }
}

const shortText = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** Estação no formato do rádio, ou null se o dado vier estranho. */
function toChannel(station) {
  if (!station || typeof station !== "object") return null;
  const { id, region, freq } = station;
  const directUrl = httpsUrl(station.stream_url);
  const name = shortText(station.name, 60);
  if (!STATION_ID_RE.test(id) || id === CUSTOM_STREAM_CHANNEL || !REGION_RE.test(region) || !FREQ_RE.test(freq) || !directUrl || !name) {
    return null;
  }
  return Object.freeze({
    id,
    region,
    name,
    description: shortText(station.description, 80),
    freq,
    label: `${name} (${freq} MHz) • Receptor VHF Real`,
    directUrl,
    proxyUrl: `/api/atc-stream?station=${encodeURIComponent(id)}`
  });
}

/** Canais por ID, na ordem de exibição. */
export const ATC_CHANNELS = {};
export const ALL_CHANNEL_IDS = [];

function replaceChannels(channels) {
  for (const id of Object.keys(ATC_CHANNELS)) delete ATC_CHANNELS[id];
  ALL_CHANNEL_IDS.length = 0;
  for (const channel of channels) {
    if (ATC_CHANNELS[channel.id]) continue; // ID repetido: fica o primeiro
    ATC_CHANNELS[channel.id] = channel;
    ALL_CHANNEL_IDS.push(channel.id);
  }
}

replaceChannels(BUILT_IN_STATIONS.map(toChannel));

/**
 * Troca a lista pela do servidor. Ignora estações inválidas; se nada sobrar,
 * mantém a lista atual.
 * @returns {boolean} se a lista mudou
 */
export function applyStationCatalog(stations) {
  if (!Array.isArray(stations)) return false;
  const channels = stations.slice(0, MAX_STATIONS).map(toChannel).filter(Boolean);
  if (!channels.length) return false;
  replaceChannels(channels);
  return true;
}

/** Canal padrão disponível (Centro Brasília, ou o primeiro da lista). */
export function fallbackChannelId() {
  return ATC_CHANNELS[DEFAULT_CHANNEL] ? DEFAULT_CHANNEL : ALL_CHANNEL_IDS[0];
}
