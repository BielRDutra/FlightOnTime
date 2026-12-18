package br.com.bsbalternados.radar.data.adsb

import br.com.bsbalternados.radar.config.Airports
import org.json.JSONArray
import org.json.JSONObject

/**
 * Converte a resposta de cada fonte ADS-B para o formato único usado pelo Web App
 * (mesmo formato do servidor no Cloudflare): hex, flight, lat, lon, alt_baro, ...
 */
object AdsbNormalizers {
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

    /** Formato "v2" compartilhado por ADSB.lol e ADSB.fi. */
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
                    // adsb.fi manda só geom_rate em parte das aeronaves
                    baroRate = if (item.isMissing("baro_rate")) item.optOrJsonNull("geom_rate") else item.opt("baro_rate"),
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

    private fun JSONArray.cleanUpper(index: Int): String = optString(index, "").trim().uppercase()

    private fun String.orJsonNull(): Any = ifEmpty { JSONObject.NULL }

    private fun JSONObject.isMissing(key: String): Boolean = !has(key) || isNull(key)

    private fun JSONObject.optOrJsonNull(key: String): Any = opt(key) ?: JSONObject.NULL
}
