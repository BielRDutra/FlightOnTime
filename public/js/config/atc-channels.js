/**
 * Receptores VHF reais. ``proxyUrl`` passa pelo servidor (com DSP);
 * ``directUrl`` é a contingência quando o proxy falha.
 */

export const DEFAULT_CHANNEL = "BSB_1285";
export const CUSTOM_STREAM_CHANNEL = "CUSTOM_STREAM";
export const STREAM_FREQ_LABEL = "STREAM";
/** Canais varridos pelo scanner no modo "Dual-Watch Brasília". */
export const BSB_SCAN_CHANNELS = Object.freeze(["BSB_1285", "BSB_1340"]);

function channel(id, freq, name, directUrl) {
  return {
    freq,
    label: `${name} (${freq} MHz) • Receptor VHF Real`,
    directUrl,
    proxyUrl: `/api/atc-stream?station=${id}`
  };
}

export const ATC_CHANNELS = Object.freeze({
  BSB_1285: channel("BSB_1285", "128.500", "Centro Brasília", "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB"),
  BSB_1340: channel("BSB_1340", "134.000", "Brasília Setor", "https://ssl1.transmissaodigital.com:20107/134.0RCB"),
  SP_1349: channel("SP_1349", "134.900", "Aproximação SP Setor 1", "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB"),
  SP_12905: channel("SP_12905", "129.050", "Controle SP", "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB"),
  SP_12045: channel("SP_12045", "120.450", "Controle SP", "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB"),
  SP_13385: channel("SP_13385", "133.850", "Aproximação SP Setor 2", "https://ssl1.transmissaodigital.com:20106/APP133.85RCB"),
  CWB_1351: channel("CWB_1351", "135.100", "Centro Curitiba", "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta"),
  VCP_13625: channel("VCP_13625", "136.250", "Campinas Viracopos Pátio", "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB")
});

export const ALL_CHANNEL_IDS = Object.freeze(Object.keys(ATC_CHANNELS));
