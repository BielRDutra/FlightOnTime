package br.com.bsbalternados.radar.web

import android.net.Uri
import android.webkit.WebResourceResponse
import br.com.bsbalternados.radar.config.Airports
import br.com.bsbalternados.radar.config.MonitorArea
import br.com.bsbalternados.radar.data.adsb.AdsbRepository
import br.com.bsbalternados.radar.data.atc.AtcStations
import br.com.bsbalternados.radar.data.atc.AtcStreamRepository
import br.com.bsbalternados.radar.data.metar.MetarRepository
import java.io.ByteArrayInputStream

/**
 * API local do app (`/api/...` dentro da WebView), no lugar do servidor no Cloudflare.
 *
 * Roda na thread de rede da WebView (shouldInterceptRequest), nunca na thread principal.
 */
class LocalApiRouter(
    private val adsb: AdsbRepository = AdsbRepository(),
    private val metar: MetarRepository = MetarRepository(),
    private val atc: AtcStreamRepository = AtcStreamRepository()
) {
    fun handle(uri: Uri): WebResourceResponse =
        when (uri.path) {
            "/api/health" -> json(HEALTH_JSON)
            "/api/adsb" -> json(adsb.fetchMergedJson(MonitorArea.forBase(uri.getQueryParameter("base"))))
            "/api/metar" -> json(metar.fetchJson(Airports.parseMetarStations(uri.getQueryParameter("ids"), uri.getQueryParameter("scope"))))
            // Sem banco de rotas no aparelho: o Web App consulta as rotas por conta própria
            "/api/routes" -> json(ROUTES_FALLBACK_JSON)
            "/api/atc-stream" -> atcStream(uri.getQueryParameter("station") ?: AtcStations.DEFAULT_STATION_ID)
            else -> json(NOT_FOUND_JSON, status = 404)
        }

    private fun atcStream(stationId: String): WebResourceResponse {
        val audio = atc.open(stationId) ?: return json(STREAM_UNAVAILABLE_JSON, status = 502)
        return WebResourceResponse(audio.contentType, null, 200, "OK", API_HEADERS, audio.stream)
    }

    private fun json(body: String, status: Int = 200): WebResourceResponse =
        WebResourceResponse(
            "application/json",
            "utf-8",
            status,
            if (status == 200) "OK" else "Error",
            API_HEADERS,
            ByteArrayInputStream(body.toByteArray(Charsets.UTF_8))
        )

    private companion object {
        val API_HEADERS = mapOf(
            "Cache-Control" to "no-store, no-cache",
            "X-Content-Type-Options" to "nosniff"
        )
        const val HEALTH_JSON = """{"ok":true,"service":"bsb-alternados-android","airport":"SBBR"}"""
        const val ROUTES_FALLBACK_JSON = """{"ok":false,"fallback_client":true,"routes":[]}"""
        const val STREAM_UNAVAILABLE_JSON = """{"ok":false,"error":"Stream unavailable"}"""
        const val NOT_FOUND_JSON = """{"ok":false,"error":"Not found"}"""
    }
}
