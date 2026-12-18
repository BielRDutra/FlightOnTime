package br.com.bsbalternados.radar.config

import kotlin.math.cos
import kotlin.math.roundToLong

/**
 * Área monitorada ao redor da base: centro e raio (fontes que aceitam ponto +
 * distância) e o retângulo equivalente (fontes que aceitam coordenadas).
 */
data class MonitorArea(
    val icao: String,
    val lat: Double,
    val lon: Double,
    val radiusNm: Int,
    val north: Double,
    val south: Double,
    val west: Double,
    val east: Double
) {
    companion object {
        const val DEFAULT_BASE = "SBBR"
        const val RADIUS_NM = 250
        private const val NM_PER_DEGREE = 60.0

        /** Brasília mantém o centro e o retângulo usados desde a primeira versão. */
        private val BRASILIA = MonitorArea(DEFAULT_BASE, -15.8711, -47.9186, RADIUS_NM, -9.5, -21.5, -54.5, -42.0)

        /** Área da base pedida; código desconhecido ou vazio volta para Brasília. */
        fun forBase(icao: String?): MonitorArea {
            val code = icao?.trim()?.uppercase().orEmpty()
            val airport = AirportCatalog.find(code)
            if (code == DEFAULT_BASE || airport == null) return BRASILIA
            val latSpan = RADIUS_NM / NM_PER_DEGREE
            val lonSpan = latSpan / cos(Math.toRadians(airport.lat))
            return MonitorArea(
                code, airport.lat, airport.lon, RADIUS_NM,
                north = round2(airport.lat + latSpan),
                south = round2(airport.lat - latSpan),
                west = round2(airport.lon - lonSpan),
                east = round2(airport.lon + lonSpan)
            )
        }

        private fun round2(value: Double): Double = (value * 100).roundToLong() / 100.0
    }
}

object Airports {
    /** METAR de Brasília e alternados, usados quando o app não pede estações. */
    val METAR_STATIONS = listOf("SBBR", "SBGO", "SBCF", "SBUL", "SBPJ")
    private const val MAX_METAR_STATIONS = 8
    private val ICAO_RE = Regex("^[A-Z]{4}$")

    private const val SCOPE_BRAZIL = "br"

    /**
     * Estações pedidas em `ids=SBGR,SBSP` (só códigos ICAO, sem repetir, no máximo 8)
     * e, com `scope=br`, as principais bases do Brasil.
     */
    fun parseMetarStations(raw: String?, scope: String? = null): List<String> {
        val requested = raw.orEmpty().uppercase().split(",").map { it.trim() }
            .filter { ICAO_RE.matches(it) }.distinct().take(MAX_METAR_STATIONS)
        if (scope?.trim()?.lowercase() == SCOPE_BRAZIL) {
            return (requested + AirportCatalog.MAIN_METAR_STATIONS).distinct()
        }
        return requested.ifEmpty { METAR_STATIONS }
    }

    private val IATA_TO_ICAO: Map<String, String> = mapOf(
        "BSB" to "SBBR", "GYN" to "SBGO", "CNF" to "SBCF", "PLU" to "SBBH", "UDI" to "SBUL",
        "PMW" to "SBPJ", "GRU" to "SBGR", "CGH" to "SBSP", "VCP" to "SBKP", "SDU" to "SBRJ",
        "GIG" to "SBGL", "SSA" to "SBSV", "REC" to "SBRF", "FOR" to "SBFZ", "BEL" to "SBBE",
        "MAO" to "SBEG", "BVB" to "SBBV", "CWB" to "SBCT", "POA" to "SBPA", "FLN" to "SBFL",
        "CGB" to "SBCY", "CGR" to "SBCG", "RAO" to "SBRP", "SJP" to "SBSR", "BPS" to "SBPS",
        "IOS" to "SBIL", "VDC" to "SBVC", "MCZ" to "SBMO", "AJU" to "SBAR", "NAT" to "SBSG",
        "JPA" to "SBJP", "THE" to "SBTE", "SLZ" to "SBSL", "IMP" to "SBIZ", "MAB" to "SBMA",
        "STM" to "SBSN", "PVH" to "SBPV", "RBR" to "SBRB", "MCP" to "SBMQ", "JDO" to "SBJU",
        "PNZ" to "SBPL", "BRA" to "SNBR", "AUX" to "SWGN", "ROO" to "SWRD", "OPS" to "SWSI",
        "ATM" to "SBHT", "CKS" to "SBCJ", "JTC" to "SBAE", "MGF" to "SBMG", "LDB" to "SBLO",
        "IGU" to "SBFI", "NVT" to "SBNF", "JOI" to "SBJV", "XAP" to "SBCH", "VIX" to "SBVT",
        "CAC" to "SBCA", "PPB" to "SBDN", "ARU" to "SBAU", "RIA" to "SBSM", "CLV" to "SBCN",
        "RVD" to "SWLC", "BYO" to "SBDB",
        "MIA" to "KMIA", "MCO" to "KMCO", "ATL" to "KATL", "IAH" to "KIAH", "DFW" to "KDFW",
        "JFK" to "KJFK", "BOG" to "SKBO", "PTY" to "MPTO", "LIM" to "SPJC", "SCL" to "SCEL",
        "EZE" to "SAEZ", "AEP" to "SABE", "MVD" to "SUMU", "ASU" to "SGAS", "VVI" to "SLVR",
        "LIS" to "LPPT", "MAD" to "LEMD", "CDG" to "LFPG", "FRA" to "EDDF", "LHR" to "EGLL",
        "DOH" to "OTHH", "DXB" to "OMDB", "CUN" to "MMUN", "PUJ" to "MDPC"
    )

    /** Converte um código IATA (3 letras) em ICAO; outros códigos voltam normalizados. */
    fun toIcao(code: String?): String {
        val clean = code?.trim()?.uppercase().orEmpty()
        if (clean.length != 3) return clean
        return IATA_TO_ICAO[clean] ?: clean
    }
}
