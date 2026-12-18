package br.com.bsbalternados.radar.data.metar

import br.com.bsbalternados.radar.config.Airports
import br.com.bsbalternados.radar.data.http.HttpClient
import org.json.JSONArray
import org.json.JSONObject

/** Boletins METAR das estações pedidas pelo app (JSON de `/api/metar`). */
class MetarRepository(
    private val httpGet: (url: String, timeoutMs: Int) -> String = HttpClient::getString
) {
    fun fetchJson(stations: List<String> = Airports.METAR_STATIONS): String =
        try {
            val metars = JSONArray(httpGet(metarUrl(stations), TIMEOUT_MS))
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

        fun metarUrl(stations: List<String>): String =
            "https://aviationweather.gov/api/data/metar?ids=${stations.joinToString(",")}&format=json"
    }
}
