package br.com.bsbalternados.radar.data.adsb

import org.json.JSONObject

/** Aeronaves combinadas e as fontes que contribuíram com algum dado. */
data class MergedAircraft(val aircraft: List<JSONObject>, val activeSources: List<AdsbSource>) {
    /** Fontes ativas na ordem de exibição (ex.: "FR24 + ADSB.fi"). */
    val displaySources: List<AdsbSource>
        get() = AdsbSource.DISPLAY_ORDER.filter { it in activeSources }
}

/** Junta as aeronaves de várias fontes em uma lista sem duplicatas. */
object AdsbMerger {
    /** Telemetria: a fonte mais recente na ordem de mesclagem sempre vence. */
    private val POSITION_FIELDS = listOf("lat", "lon", "alt_baro", "gs", "track", "baro_rate", "source")

    /** Metadados: só sobrescrevem quando a nova fonte traz um valor não vazio. */
    private val META_FIELDS = listOf("flight", "alt_geom", "squawk", "r", "t", "origin", "destination")

    fun merge(results: Map<AdsbSource, List<JSONObject>>): MergedAircraft {
        val merged = LinkedHashMap<String, JSONObject>()
        val activeSources = mutableListOf<AdsbSource>()

        for (source in AdsbSource.entries) {
            val aircraft = results[source]
            if (aircraft.isNullOrEmpty()) continue
            activeSources.add(source)

            for (item in aircraft) {
                val key = identityKey(item)
                if (key.isEmpty()) continue
                val existing = merged[key]
                if (existing == null) {
                    merged[key] = JSONObject(item.toString()) // cópia independente
                } else {
                    copyFields(item, existing, POSITION_FIELDS) { true }
                    copyFields(item, existing, META_FIELDS) { it.toString().isNotEmpty() }
                }
            }
        }
        return MergedAircraft(merged.values.toList(), activeSources)
    }

    /** Identifica a aeronave pelo hex ICAO; sem ele, pelo indicativo ou matrícula. */
    private fun identityKey(item: JSONObject): String =
        item.optString("hex").ifEmpty { item.optString("flight").ifEmpty { item.optString("r") } }

    private inline fun copyFields(
        from: JSONObject,
        to: JSONObject,
        fields: List<String>,
        accept: (Any) -> Boolean
    ) {
        for (field in fields) {
            val value = from.opt(field)
            if (value != null && value != JSONObject.NULL && accept(value)) {
                to.put(field, value)
            }
        }
    }
}
