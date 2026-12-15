package br.com.bsbalternados.radar.data.metar

import br.com.bsbalternados.radar.config.Airports
import br.com.bsbalternados.radar.data.http.HttpClient
import org.json.JSONArray
import org.json.JSONObject

/** Boletins METAR dos aeroportos monitorados (JSON de `/api/metar`). */
class MetarRepository(
    private val httpGet: (url: String, timeoutMs: Int) -> String = HttpClient::getString
) {
    fun fetchJson(): String =
        try {
            val metars = JSONArray(httpGet(METAR_URL, TIMEOUT_MS))
            JSONObject().apply {
                put("ok", true)
                put("source", "aviationweather.gov")
                put("metars", metars)
            }.toString()
        } catch (_: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("fallback_client", true)
                put("error", "METAR indisponível")
                put("metars", JSONArray())
            }.toString()
        }

    private companion object {
        const val TIMEOUT_MS = 6000
        val METAR_URL =
            "https://aviationweather.gov/api/data/metar?ids=${Airports.METAR_STATIONS.joinToString(",")}&format=json"
    }
}
