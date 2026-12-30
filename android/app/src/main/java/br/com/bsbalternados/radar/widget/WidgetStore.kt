package br.com.bsbalternados.radar.widget

import android.content.Context
import br.com.bsbalternados.radar.config.AirportCatalog
import br.com.bsbalternados.radar.config.MonitorArea
import org.json.JSONArray
import org.json.JSONObject

data class WidgetBase(val icao: String, val city: String)

data class WidgetAlert(val isGoAround: Boolean, val callsign: String, val summary: String, val ts: Long)

/** @param readAtMs última leitura do radar feita pelo app (0 se o app nunca leu). */
data class AlertsSnapshot(val alerts: List<WidgetAlert>, val readAtMs: Long)

/**
 * Dados mostrados nos widgets, guardados no aparelho para continuarem visíveis
 * com o app fechado. Tudo que vem da página é validado e limitado aqui.
 */
class WidgetStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    val base: WidgetBase
        get() = WidgetBase(
            prefs.getString(KEY_ICAO, null) ?: MonitorArea.DEFAULT_BASE,
            prefs.getString(KEY_CITY, null) ?: DEFAULT_CITY
        )

    /** Alertas publicados pelo app; conteúdo gravado inválido vira lista vazia. */
    val alerts: AlertsSnapshot
        get() = AlertsSnapshot(
            runCatching { parseAlerts(JSONArray(prefs.getString(KEY_ALERTS, null) ?: "[]")) }.getOrDefault(emptyList()),
            prefs.getLong(KEY_READ_AT, 0L)
        )

    /** Último METAR da base atual (o de outra base não serve). */
    val metar: MetarReport?
        get() = runCatching { parseMetar(JSONObject(prefs.getString(KEY_METAR, null) ?: "{}")) }.getOrNull()
            ?.takeIf { it.icao == base.icao }

    /** Grava o estado enviado pelo Web App. Devolve false se a mensagem não for válida. */
    fun saveFromApp(json: String): Boolean = runCatching {
        val state = JSONObject(json)
        val icao = state.getString("icao")
        if (icao != MonitorArea.DEFAULT_BASE && AirportCatalog.find(icao) == null) return false
        prefs.edit()
            .putString(KEY_ICAO, icao)
            .putString(KEY_CITY, state.optString("city", icao).take(MAX_CITY_LENGTH))
            .putString(KEY_ALERTS, (state.optJSONArray("alerts") ?: JSONArray()).toString())
            .putLong(KEY_READ_AT, System.currentTimeMillis())
            .apply()
        state.optJSONObject("metar")?.let(::saveMetar)
        true
    }.getOrDefault(false)

    fun saveMetar(metar: JSONObject) {
        if (parseMetar(metar) != null) prefs.edit().putString(KEY_METAR, metar.toString()).apply()
    }

    private fun parseAlerts(list: JSONArray): List<WidgetAlert> =
        (0 until minOf(list.length(), MAX_ALERTS)).mapNotNull(list::optJSONObject).map {
            WidgetAlert(
                isGoAround = it.optString("type") == TYPE_GO_AROUND,
                callsign = it.optString("callsign").take(MAX_CALLSIGN_LENGTH),
                summary = it.optString("summary").take(MAX_SUMMARY_LENGTH),
                ts = it.optLong("ts")
            )
        }

    /** Campos da aviationweather.gov: icaoId, rawOb, visib (número ou "6+"), wgst e obsTime (s). */
    private fun parseMetar(json: JSONObject): MetarReport? {
        val icao = json.optString("icaoId")
        val raw = json.optString("rawOb").take(MAX_METAR_LENGTH)
        if (icao.isEmpty() || raw.isEmpty()) return null
        return MetarReport(
            icao = icao,
            raw = raw,
            visibility = json.optString("visib").toDoubleOrNull(),
            gustKt = json.optString("wgst").toDoubleOrNull(),
            observedAtMs = json.optLong("obsTime") * 1000
        )
    }

    companion object {
        const val MAX_ALERTS = 5

        private const val FILE = "widgets"
        private const val KEY_ICAO = "icao"
        private const val KEY_CITY = "city"
        private const val KEY_ALERTS = "alerts"
        private const val KEY_READ_AT = "read_at"
        private const val KEY_METAR = "metar"
        private const val DEFAULT_CITY = "Brasília"
        private const val TYPE_GO_AROUND = "GO_AROUND"
        private const val MAX_CITY_LENGTH = 40
        private const val MAX_CALLSIGN_LENGTH = 12
        private const val MAX_SUMMARY_LENGTH = 120
        private const val MAX_METAR_LENGTH = 400
    }
}
