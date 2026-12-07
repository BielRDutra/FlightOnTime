package br.com.bsbalternados.radar

import org.json.JSONArray
import org.json.JSONObject
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object RadarNativeApi {
    private const val SBBR_LAT = -15.8711
    private const val SBBR_LON = -47.9186
    private const val RADIUS_NM = 250
    private const val MAX_RESPONSE_BYTES = 20 * 1024 * 1024

    private const val FR24_URL =
        "https://data-cloud.flightradar24.com/zones/fcgi/feed.js" +
            "?bounds=-9.5,-21.5,-54.5,-42.0&faa=1&satellite=1&mlat=1&flarm=1" +
            "&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=14400&gliders=0&stats=1"
    private const val ADSB_FI_URL =
        "https://opendata.adsb.fi/api/v2/lat/$SBBR_LAT/lon/$SBBR_LON/dist/$RADIUS_NM"
    private const val ADSB_LOL_URL =
        "https://api.adsb.lol/v2/point/$SBBR_LAT/$SBBR_LON/$RADIUS_NM"
    private const val OPENSKY_URL =
        "https://opensky-network.org/api/states/all?lamin=-21.5&lomin=-54.5&lamax=-9.5&lomax=-42.0"
    private const val METAR_URL =
        "https://aviationweather.gov/api/data/metar?ids=SBBR,SBGO,SBCF,SBUL,SBPJ&format=json"

    val ATC_STREAMS: Map<String, String> = mapOf(
        "BSB_1285" to "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB",
        "BSB_1340" to "https://ssl1.transmissaodigital.com:20107/134.0RCB",
        "SP_12905" to "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB",
        "SP_12045" to "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB",
        "SP_1349" to "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB",
        "SP_13385" to "https://ssl1.transmissaodigital.com:20106/APP133.85RCB",
        "CWB_1351" to "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta",
        "VCP_13625" to "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB"
    )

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

    private fun httpGetString(urlStr: String, timeoutMs: Int = 5500): String {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            setRequestProperty(
                "User-Agent",
                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36"
            )
            setRequestProperty("Accept", "application/json")
        }
        return conn.useInput { stream ->
            // Leitura limitada (compatível com minSdk 26) para evitar estouro de memória
            val out = java.io.ByteArrayOutputStream()
            val buf = ByteArray(16 * 1024)
            while (true) {
                val n = stream.read(buf)
                if (n < 0) break
                out.write(buf, 0, n)
                if (out.size() > MAX_RESPONSE_BYTES) throw IllegalStateException("Resposta grande demais")
            }
            out.toString(Charsets.UTF_8.name())
        }
    }

    private inline fun <T> HttpURLConnection.useInput(block: (InputStream) -> T): T {
        return try {
            if (responseCode in 200..299) {
                inputStream.use(block)
            } else {
                throw IllegalStateException("HTTP $responseCode")
            }
        } finally {
            disconnect()
        }
    }

    private fun iataToIcao(code: String?): String {
        val clean = code?.trim()?.uppercase().orEmpty()
        if (clean.isEmpty()) return ""
        return if (clean.length == 3) IATA_TO_ICAO[clean] ?: clean else clean
    }

    private fun normalizeFr24(raw: String): List<JSONObject> {
        val obj = JSONObject(raw)
        val out = mutableListOf<JSONObject>()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val arr = obj.optJSONArray(k) ?: continue
            if (arr.length() < 17) continue
            val lat = arr.optDouble(1, Double.NaN)
            val lon = arr.optDouble(2, Double.NaN)
            if (lat.isNaN() || lon.isNaN()) continue

            val hex = arr.optString(0, "").trim().lowercase()
            val reg = arr.optString(9, "").trim().uppercase()
            val flight16 = arr.optString(16, "").trim().uppercase()
            val flight13 = arr.optString(13, "").trim().uppercase()
            val callsign = when {
                flight16.isNotEmpty() -> flight16
                flight13.isNotEmpty() -> flight13
                reg.isNotEmpty() -> reg
                else -> hex
            }
            val onGround = arr.optInt(14, 0) == 1
            val altBaro: Any = if (onGround) "ground" else arr.optInt(4, 0)
            val origin = iataToIcao(arr.optString(11, ""))
            val dest = iataToIcao(arr.optString(12, ""))

            out.add(JSONObject().apply {
                put("hex", hex)
                put("flight", callsign)
                put("lat", lat)
                put("lon", lon)
                put("alt_baro", altBaro)
                put("alt_geom", JSONObject.NULL)
                put("gs", Math.round(arr.optDouble(5, 0.0) * 10.0) / 10.0)
                put("track", Math.round(arr.optDouble(3, 0.0) * 10.0) / 10.0)
                put("baro_rate", arr.optInt(15, 0))
                put("squawk", arr.optString(6, "").ifEmpty { JSONObject.NULL })
                put("r", reg.ifEmpty { JSONObject.NULL })
                put("t", arr.optString(8, "").trim().uppercase().ifEmpty { JSONObject.NULL })
                put("origin", origin.ifEmpty { JSONObject.NULL })
                put("destination", dest.ifEmpty { JSONObject.NULL })
                put("source", "FR24")
            })
        }
        return out
    }

    private fun normalizeAdsbV2(raw: String, sourceName: String): List<JSONObject> {
        val obj = JSONObject(raw)
        val arr = obj.optJSONArray("ac") ?: obj.optJSONArray("aircraft") ?: JSONArray()
        val out = mutableListOf<JSONObject>()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (!item.has("lat") || !item.has("lon") || item.isNull("lat") || item.isNull("lon")) continue
            val hex = item.optString("hex", "").trim().lowercase()
            val reg = item.optString("r", "").trim().uppercase()
            val flight = item.optString("flight", "").trim().uppercase().ifEmpty { reg }
            out.add(JSONObject().apply {
                put("hex", hex)
                put("flight", flight)
                put("lat", item.optDouble("lat"))
                put("lon", item.optDouble("lon"))
                put("alt_baro", item.opt("alt_baro") ?: JSONObject.NULL)
                put("alt_geom", item.opt("alt_geom") ?: JSONObject.NULL)
                put("gs", item.opt("gs") ?: JSONObject.NULL)
                put("track", item.opt("track") ?: JSONObject.NULL)
                put("baro_rate", item.opt("baro_rate") ?: JSONObject.NULL)
                put("squawk", item.opt("squawk") ?: JSONObject.NULL)
                put("r", reg.ifEmpty { JSONObject.NULL })
                put("t", item.optString("t", "").trim().uppercase().ifEmpty { JSONObject.NULL })
                put("origin", JSONObject.NULL)
                put("destination", JSONObject.NULL)
                put("source", sourceName)
            })
        }
        return out
    }

    private fun normalizeOpenSky(raw: String): List<JSONObject> {
        val obj = JSONObject(raw)
        val states = obj.optJSONArray("states") ?: JSONArray()
        val out = mutableListOf<JSONObject>()
        for (i in 0 until states.length()) {
            val st = states.optJSONArray(i) ?: continue
            if (st.length() < 12 || st.isNull(5) || st.isNull(6)) continue
            val lon = st.optDouble(5)
            val lat = st.optDouble(6)
            val onGround = st.optBoolean(8, false)
            val baroM = if (st.isNull(7)) null else st.optDouble(7)
            val velMs = if (st.isNull(9)) null else st.optDouble(9)
            val trackDeg = if (st.isNull(10)) null else st.optDouble(10)
            val vrateMs = if (st.isNull(11)) null else st.optDouble(11)
            val altBaro: Any = when {
                onGround -> "ground"
                baroM != null -> Math.round(baroM * 3.28084)
                else -> JSONObject.NULL
            }
            out.add(JSONObject().apply {
                put("hex", st.optString(0, "").trim().lowercase())
                put("flight", st.optString(1, "").trim().uppercase())
                put("lat", lat)
                put("lon", lon)
                put("alt_baro", altBaro)
                put("alt_geom", JSONObject.NULL)
                put("gs", if (velMs != null) Math.round(velMs * 19.4384) / 10.0 else JSONObject.NULL)
                put("track", if (trackDeg != null) Math.round(trackDeg * 10.0) / 10.0 else JSONObject.NULL)
                put("baro_rate", if (vrateMs != null) Math.round(vrateMs * 196.8504) else JSONObject.NULL)
                put("squawk", if (st.length() > 14 && !st.isNull(14)) st.optString(14) else JSONObject.NULL)
                put("r", JSONObject.NULL)
                put("t", JSONObject.NULL)
                put("origin", JSONObject.NULL)
                put("destination", JSONObject.NULL)
                put("source", "OpenSky")
            })
        }
        return out
    }

    fun fetchMergedAdsbJson(): String {
        val sourceOrder = listOf("OpenSky", "FR24", "ADSB.lol", "ADSB.fi")
        val executor = Executors.newFixedThreadPool(4)
        val results = mutableMapOf<String, List<JSONObject>>()
        val errors = mutableListOf<String>()

        try {
            val tasks = mapOf(
                "OpenSky" to Callable { normalizeOpenSky(httpGetString(OPENSKY_URL, 6000)) },
                "FR24" to Callable { normalizeFr24(httpGetString(FR24_URL, 5500)) },
                "ADSB.lol" to Callable { normalizeAdsbV2(httpGetString(ADSB_LOL_URL, 5500), "ADSB.lol") },
                "ADSB.fi" to Callable { normalizeAdsbV2(httpGetString(ADSB_FI_URL, 5500), "ADSB.fi") }
            )
            val futures = tasks.mapValues { (_, task) -> executor.submit(task) }
            for ((name, future) in futures) {
                try {
                    results[name] = future.get(7, TimeUnit.SECONDS)
                } catch (e: Exception) {
                    errors.add("$name: indisponível")
                }
            }
        } finally {
            executor.shutdownNow()
        }

        if (results.isEmpty()) {
            return JSONObject().apply {
                put("ok", false)
                put("fallback_client", true)
                put("errors", JSONArray(errors))
                put("ac", JSONArray())
            }.toString()
        }

        val merged = LinkedHashMap<String, JSONObject>()
        val activeSources = mutableListOf<String>()

        for (srcName in sourceOrder) {
            val list = results[srcName] ?: continue
            if (list.isEmpty()) continue
            activeSources.add(srcName)
            for (item in list) {
                val key = item.optString("hex").ifEmpty {
                    item.optString("flight").ifEmpty { item.optString("r") }
                }
                if (key.isEmpty()) continue
                val existing = merged[key]
                if (existing == null) {
                    merged[key] = JSONObject(item.toString())
                    continue
                }
                for (posField in listOf("lat", "lon", "alt_baro", "gs", "track", "baro_rate", "source")) {
                    val v = item.opt(posField)
                    if (v != null && v != JSONObject.NULL) {
                        existing.put(posField, v)
                    }
                }
                for (metaField in listOf("flight", "alt_geom", "squawk", "r", "t", "origin", "destination")) {
                    val v = item.opt(metaField)
                    if (v != null && v != JSONObject.NULL && v.toString().isNotEmpty()) {
                        existing.put(metaField, v)
                    }
                }
            }
        }

        val displayOrder = listOf("FR24", "ADSB.fi", "ADSB.lol", "OpenSky").filter { it in activeSources }
        val sourcesLabel = if (displayOrder.isNotEmpty()) displayOrder.joinToString(" + ") else "Sem fontes"

        val acArray = JSONArray()
        for (v in merged.values) acArray.put(v)

        return JSONObject().apply {
            put("ok", true)
            put("source", sourcesLabel)
            put("sources_active", JSONArray(displayOrder))
            put("now", System.currentTimeMillis() / 1000.0)
            put("ac", acArray)
            put("errors", JSONArray(errors))
        }.toString()
    }

    fun fetchMetarJson(): String {
        return try {
            val raw = httpGetString(METAR_URL, 6000)
            val arr = JSONArray(raw)
            JSONObject().apply {
                put("ok", true)
                put("source", "aviationweather.gov")
                put("metars", arr)
            }.toString()
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("fallback_client", true)
                put("error", "METAR indisponível")
                put("metars", JSONArray())
            }.toString()
        }
    }

    data class StreamHandle(val contentType: String, val stream: InputStream)

    fun openAtcStream(station: String): StreamHandle? {
        val targetUrl = ATC_STREAMS[station] ?: return null
        val conn = (URL(targetUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 9000
            readTimeout = 15000
            setRequestProperty("User-Agent", "Mozilla/5.0")
            setRequestProperty("Icy-MetaData", "0")
        }
        val code = conn.responseCode
        if (code !in 200..299) {
            conn.disconnect()
            return null
        }
        val ct = conn.contentType ?: "audio/mpeg"
        return StreamHandle(ct, conn.inputStream)
    }
}
