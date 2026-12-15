package br.com.bsbalternados.radar.data.adsb

import br.com.bsbalternados.radar.config.Airports
import org.json.JSONArray
import org.json.JSONObject

/**
 * Converte a resposta de cada fonte ADS-B para o formato único usado pelo Web App
 * (mesmo formato do backend Python): hex, flight, lat, lon, alt_baro, ...
 */
object AdsbNormalizers {
    private const val FEET_PER_METER = 3.28084

    /** m/s → nós, multiplicado por 10 (arredondado e dividido por 10 = 1 casa decimal). */
    private const val KNOTS_X10_PER_MS = 19.4384
    private const val FEET_PER_MINUTE_PER_MS = 196.8504

    // Posições no array de cada voo do feed FR24
    private object Fr24 {
        const val HEX = 0
        const val LAT = 1
        const val LON = 2
        const val TRACK = 3
        const val ALTITUDE = 4
        const val SPEED = 5
        const val SQUAWK = 6
        const val TYPE = 8
        const val REGISTRATION = 9
        const val ORIGIN = 11
        const val DESTINATION = 12
        const val FLIGHT_NUMBER = 13
        const val ON_GROUND = 14
        const val VERTICAL_RATE = 15
        const val CALLSIGN = 16
        const val MIN_FIELDS = 17
    }

    // Posições no vetor de estado da OpenSky
    private object OpenSky {
        const val HEX = 0
        const val CALLSIGN = 1
        const val LON = 5
        const val LAT = 6
        const val BARO_ALTITUDE_M = 7
        const val ON_GROUND = 8
        const val VELOCITY_MS = 9
        const val TRACK = 10
        const val VERTICAL_RATE_MS = 11
        const val SQUAWK = 14
        const val MIN_FIELDS = 12
    }

    fun fr24(raw: String): List<JSONObject> {
        val feed = JSONObject(raw)
        val out = mutableListOf<JSONObject>()
        for (key in feed.keys()) {
            val row = feed.optJSONArray(key) ?: continue
            if (row.length() < Fr24.MIN_FIELDS) continue
            val lat = row.optDouble(Fr24.LAT, Double.NaN)
            val lon = row.optDouble(Fr24.LON, Double.NaN)
            if (lat.isNaN() || lon.isNaN()) continue

            val hex = row.optString(Fr24.HEX, "").trim().lowercase()
            val registration = row.cleanUpper(Fr24.REGISTRATION)
            val callsign = listOf(row.cleanUpper(Fr24.CALLSIGN), row.cleanUpper(Fr24.FLIGHT_NUMBER), registration)
                .firstOrNull { it.isNotEmpty() } ?: hex
            val onGround = row.optInt(Fr24.ON_GROUND, 0) == 1

            out.add(
                aircraftJson(
                    hex = hex,
                    flight = callsign,
                    lat = lat,
                    lon = lon,
                    altBaro = if (onGround) "ground" else row.optInt(Fr24.ALTITUDE, 0),
                    altGeom = JSONObject.NULL,
                    gs = roundTo1Decimal(row.optDouble(Fr24.SPEED, 0.0)),
                    track = roundTo1Decimal(row.optDouble(Fr24.TRACK, 0.0)),
                    baroRate = row.optInt(Fr24.VERTICAL_RATE, 0),
                    squawk = row.optString(Fr24.SQUAWK, "").orJsonNull(),
                    registration = registration.orJsonNull(),
                    type = row.cleanUpper(Fr24.TYPE).orJsonNull(),
                    origin = Airports.toIcao(row.optString(Fr24.ORIGIN, "")).orJsonNull(),
                    destination = Airports.toIcao(row.optString(Fr24.DESTINATION, "")).orJsonNull(),
                    source = AdsbSource.FR24.label
                )
            )
        }
        return out
    }

    /** Formato "v2" compartilhado por ADSB.lol, ADSB.fi e airplanes.live. */
    fun adsbV2(raw: String, sourceName: String): List<JSONObject> {
        val body = JSONObject(raw)
        val list = body.optJSONArray("ac") ?: body.optJSONArray("aircraft") ?: JSONArray()
        val out = mutableListOf<JSONObject>()
        for (i in 0 until list.length()) {
            val item = list.optJSONObject(i) ?: continue
            if (item.isMissing("lat") || item.isMissing("lon")) continue

            val registration = item.optString("r", "").trim().uppercase()
            out.add(
                aircraftJson(
                    hex = item.optString("hex", "").trim().lowercase(),
                    flight = item.optString("flight", "").trim().uppercase().ifEmpty { registration },
                    lat = item.optDouble("lat"),
                    lon = item.optDouble("lon"),
                    altBaro = item.optOrJsonNull("alt_baro"),
                    altGeom = item.optOrJsonNull("alt_geom"),
                    gs = item.optOrJsonNull("gs"),
                    track = item.optOrJsonNull("track"),
                    baroRate = item.optOrJsonNull("baro_rate"),
                    squawk = item.optOrJsonNull("squawk"),
                    registration = registration.orJsonNull(),
                    type = item.optString("t", "").trim().uppercase().orJsonNull(),
                    origin = JSONObject.NULL,
                    destination = JSONObject.NULL,
                    source = sourceName
                )
            )
        }
        return out
    }

    fun openSky(raw: String): List<JSONObject> {
        val states = JSONObject(raw).optJSONArray("states") ?: JSONArray()
        val out = mutableListOf<JSONObject>()
        for (i in 0 until states.length()) {
            val state = states.optJSONArray(i) ?: continue
            if (state.length() < OpenSky.MIN_FIELDS || state.isNull(OpenSky.LON) || state.isNull(OpenSky.LAT)) continue

            val baroMeters = state.optDoubleOrNull(OpenSky.BARO_ALTITUDE_M)
            val velocityMs = state.optDoubleOrNull(OpenSky.VELOCITY_MS)
            val trackDeg = state.optDoubleOrNull(OpenSky.TRACK)
            val verticalRateMs = state.optDoubleOrNull(OpenSky.VERTICAL_RATE_MS)
            val altBaro: Any = when {
                state.optBoolean(OpenSky.ON_GROUND, false) -> "ground"
                baroMeters != null -> Math.round(baroMeters * FEET_PER_METER)
                else -> JSONObject.NULL
            }
            val hasSquawk = state.length() > OpenSky.SQUAWK && !state.isNull(OpenSky.SQUAWK)

            out.add(
                aircraftJson(
                    hex = state.optString(OpenSky.HEX, "").trim().lowercase(),
                    flight = state.optString(OpenSky.CALLSIGN, "").trim().uppercase(),
                    lat = state.optDouble(OpenSky.LAT),
                    lon = state.optDouble(OpenSky.LON),
                    altBaro = altBaro,
                    altGeom = JSONObject.NULL,
                    gs = velocityMs?.let { Math.round(it * KNOTS_X10_PER_MS) / 10.0 } ?: JSONObject.NULL,
                    track = trackDeg?.let { roundTo1Decimal(it) } ?: JSONObject.NULL,
                    baroRate = verticalRateMs?.let { Math.round(it * FEET_PER_MINUTE_PER_MS) } ?: JSONObject.NULL,
                    squawk = if (hasSquawk) state.optString(OpenSky.SQUAWK) else JSONObject.NULL,
                    registration = JSONObject.NULL,
                    type = JSONObject.NULL,
                    origin = JSONObject.NULL,
                    destination = JSONObject.NULL,
                    source = AdsbSource.OPENSKY.label
                )
            )
        }
        return out
    }

    /** Monta uma aeronave sempre com os mesmos campos, na mesma ordem. */
    private fun aircraftJson(
        hex: String,
        flight: String,
        lat: Double,
        lon: Double,
        altBaro: Any,
        altGeom: Any,
        gs: Any,
        track: Any,
        baroRate: Any,
        squawk: Any,
        registration: Any,
        type: Any,
        origin: Any,
        destination: Any,
        source: String
    ): JSONObject = JSONObject().apply {
        put("hex", hex)
        put("flight", flight)
        put("lat", lat)
        put("lon", lon)
        put("alt_baro", altBaro)
        put("alt_geom", altGeom)
        put("gs", gs)
        put("track", track)
        put("baro_rate", baroRate)
        put("squawk", squawk)
        put("r", registration)
        put("t", type)
        put("origin", origin)
        put("destination", destination)
        put("source", source)
    }

    private fun roundTo1Decimal(value: Double): Double = Math.round(value * 10.0) / 10.0

    private fun String.orJsonNull(): Any = ifEmpty { JSONObject.NULL }

    private fun JSONArray.cleanUpper(index: Int): String = optString(index, "").trim().uppercase()

    private fun JSONArray.optDoubleOrNull(index: Int): Double? = if (isNull(index)) null else optDouble(index)

    private fun JSONObject.isMissing(key: String): Boolean = !has(key) || isNull(key)

    private fun JSONObject.optOrJsonNull(key: String): Any = opt(key) ?: JSONObject.NULL
}
