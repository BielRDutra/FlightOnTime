package br.com.bsbalternados.radar.data.atc

import br.com.bsbalternados.radar.data.http.HttpClient
import br.com.bsbalternados.radar.data.http.StreamResponse
import java.io.InputStream

/** Receptores VHF disponíveis (mesma lista do servidor, worker/src/services/atc-service.js). */
object AtcStations {
    const val DEFAULT_STATION_ID = "BSB_1285"

    val STREAM_URLS: Map<String, String> = mapOf(
        "BSB_1285" to "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB",
        "BSB_1340" to "https://ssl1.transmissaodigital.com:20107/134.0RCB",
        "SP_12905" to "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB",
        "SP_12045" to "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB",
        "SP_1349" to "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB",
        "SP_13385" to "https://ssl1.transmissaodigital.com:20106/APP133.85RCB",
        "CWB_1351" to "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta",
        "VCP_13625" to "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB"
    )
}

/** Áudio aberto de um receptor VHF. */
data class AtcAudioStream(val contentType: String, val stream: InputStream)

/** Abre o áudio ao vivo de uma estação VHF conhecida. */
class AtcStreamRepository(
    private val openStream: (url: String) -> StreamResponse? = { url ->
        HttpClient.openStream(url, CONNECT_TIMEOUT_MS, READ_TIMEOUT_MS, STREAM_HEADERS)
    }
) {
    /** Devolve null para estação desconhecida, erro HTTP ou falha de rede. */
    fun open(stationId: String): AtcAudioStream? {
        val url = AtcStations.STREAM_URLS[stationId] ?: return null
        val response = try {
            openStream(url)
        } catch (_: Exception) {
            null
        } ?: return null
        return AtcAudioStream(response.contentType ?: DEFAULT_CONTENT_TYPE, response.body)
    }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 9000
        const val READ_TIMEOUT_MS = 15000
        const val DEFAULT_CONTENT_TYPE = "audio/mpeg"
        val STREAM_HEADERS = mapOf("User-Agent" to "Mozilla/5.0", "Icy-MetaData" to "0")
    }
}
