package br.com.bsbalternados.radar.config

/** Aeroporto de referência do radar: Brasília (SBBR). */
object Sbbr {
    const val LAT = -15.8711
    const val LON = -47.9186

    /** Raio de busca das fontes ADS-B que aceitam ponto + distância. */
    const val RADIUS_NM = 250
}

/** Área monitorada (usada pelas fontes que aceitam retângulo de coordenadas). */
object MonitorBounds {
    const val NORTH = -9.5
    const val SOUTH = -21.5
    const val WEST = -54.5
    const val EAST = -42.0
}

object Airports {
    /** Aeroportos com METAR exibido no app. */
    val METAR_STATIONS = listOf("SBBR", "SBGO", "SBCF", "SBUL", "SBPJ")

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
