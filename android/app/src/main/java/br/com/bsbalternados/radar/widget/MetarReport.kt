package br.com.bsbalternados.radar.widget

/** Risco meteorológico na base; mesmos critérios de `assessMeteoRisk` em `js/domain/weather.js`. */
enum class MeteoRisk(val label: String) {
    HIGH("RISCO ALTO"),
    MEDIUM("RISCO MODERADO"),
    LOW("RISCO BAIXO")
}

/**
 * Boletim METAR pronto para o widget. Sem dependência do Android (testável na JVM).
 *
 * @param visibility visibilidade em milhas informada pela fonte (null se ausente ou "6+").
 * @param gustKt rajada em nós (null se não houver).
 * @param observedAtMs hora da observação (0 se desconhecida).
 */
data class MetarReport(
    val icao: String,
    val raw: String,
    val visibility: Double?,
    val gustKt: Double?,
    val observedAtMs: Long
) {
    val risk: MeteoRisk
        get() {
            if (STORM.containsMatchIn(weatherSection(raw))) return MeteoRisk.HIGH
            val lowVisibility = visibility != null && visibility < LOW_VISIBILITY
            val strongGust = (gustKt ?: 0.0) >= STRONG_GUST_KT
            return if (lowVisibility || strongGust) MeteoRisk.MEDIUM else MeteoRisk.LOW
        }

    /** Ex.: "Vento 110° 18 kt raj. 31". */
    val windText: String
        get() {
            val (dir, speed, gust) = WIND.find(raw)?.destructured ?: return "Vento --"
            val knots = speed.toInt()
            if (knots == 0) return "Vento calmo"
            val from = if (dir == "VRB") "variável" else "$dir°"
            return "Vento $from $knots kt" + if (gust.isEmpty()) "" else " raj. ${gust.toInt()}"
        }

    /** Vento resumido para o formato 4x1. Ex.: "110° 18G31 kt". */
    val shortWindText: String
        get() {
            val (dir, speed, gust) = WIND.find(raw)?.destructured ?: return "--"
            if (speed.toInt() == 0) return "Calmo"
            val from = if (dir == "VRB") dir else "$dir°"
            return "$from ${speed.toInt()}" + (if (gust.isEmpty()) "" else "G${gust.toInt()}") + " kt"
        }

    /** Ex.: "Vis. 10+ km", "Vis. 1.800 m" ou "CAVOK". */
    val visibilityText: String
        get() {
            val value = VISIBILITY.find(raw)?.groupValues?.get(1) ?: return "Vis. --"
            if (value == "CAVOK") return value
            val meters = value.toInt()
            return when {
                meters >= 9999 -> "Vis. 10+ km"
                meters >= 1000 && meters % 1000 == 0 -> "Vis. ${meters / 1000} km"
                meters >= 1000 -> "Vis. ${meters / 1000}.${(meters % 1000).toString().padStart(3, '0')} m"
                else -> "Vis. $meters m"
            }
        }

    /** Ex.: "21 °C" ("--" se ausente). */
    val temperatureText: String
        get() {
            val value = TEMPERATURE.find(raw)?.groupValues?.get(1) ?: return "--"
            return "${if (value.startsWith("M")) "-" else ""}${value.removePrefix("M").toInt()} °C"
        }

    /** Ex.: "QNH 1018". */
    val pressureText: String
        get() = PRESSURE.find(raw)?.let { "QNH ${it.groupValues[1].toInt()}" } ?: "QNH --"

    companion object {
        private const val LOW_VISIBILITY = 5.0
        private const val STRONG_GUST_KT = 22.0

        private val STORM = Regex("TS|CB|SQ|\\+RA", RegexOption.IGNORE_CASE)
        private val WIND = Regex("\\b(VRB|\\d{3})(\\d{2,3})(?:G(\\d{2,3}))?KT\\b")
        private val VISIBILITY = Regex("KT\\s+(?:\\d{3}V\\d{3}\\s+)?(CAVOK|\\d{4})\\b")
        private val TEMPERATURE = Regex("\\s(M?\\d{2})/(?:M?\\d{2})?(?=\\s|$)")
        private val PRESSURE = Regex("\\bQ(\\d{4})\\b")

        private val HEADER = Regex("^\\s*(METAR|SPECI)\\s+(COR\\s+)?", RegexOption.IGNORE_CASE)
        private val STATION = Regex("^\\s*[A-Z]{4}\\s+", RegexOption.IGNORE_CASE)
        private val REMARKS = Regex("\\sRMK\\s.*$", RegexOption.IGNORE_CASE)

        /** Só o tempo: sem cabeçalho, estação e observações. */
        private fun weatherSection(raw: String): String =
            raw.replaceFirst(HEADER, "").replaceFirst(STATION, "").replaceFirst(REMARKS, "")
    }
}
