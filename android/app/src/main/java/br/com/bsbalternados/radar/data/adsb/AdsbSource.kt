package br.com.bsbalternados.radar.data.adsb

import br.com.bsbalternados.radar.config.MonitorArea
import org.json.JSONObject

/**
 * Fontes ADS-B consultadas em paralelo.
 *
 * A ordem de declaração é a ordem de mesclagem: fontes posteriores sobrescrevem
 * posição e telemetria das anteriores (ADS-B.fi por último = dado mais confiável).
 */
enum class AdsbSource(
    val label: String,
    private val urlBuilder: (MonitorArea) -> String,
    val timeoutMs: Int,
    private val normalizer: (String) -> List<JSONObject>
) {
    OPENSKY(
        "OpenSky",
        { a -> "https://opensky-network.org/api/states/all?lamin=${a.south}&lomin=${a.west}&lamax=${a.north}&lomax=${a.east}" },
        6000,
        AdsbNormalizers::openSky
    ),
    FR24(
        "FR24",
        { a ->
            "https://data-cloud.flightradar24.com/zones/fcgi/feed.js" +
                "?bounds=${a.north},${a.south},${a.west},${a.east}&faa=1&satellite=1&mlat=1&flarm=1" +
                "&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=14400&gliders=0&stats=1"
        },
        5500,
        AdsbNormalizers::fr24
    ),
    ADSB_LOL(
        "ADSB.lol",
        { a -> "https://api.adsb.lol/v2/point/${a.lat}/${a.lon}/${a.radiusNm}" },
        5500,
        { raw -> AdsbNormalizers.adsbV2(raw, "ADSB.lol") }
    ),
    ADSB_FI(
        "ADSB.fi",
        { a -> "https://opendata.adsb.fi/api/v2/lat/${a.lat}/lon/${a.lon}/dist/${a.radiusNm}" },
        5500,
        { raw -> AdsbNormalizers.adsbV2(raw, "ADSB.fi") }
    );

    fun urlFor(area: MonitorArea): String = urlBuilder(area)

    fun normalize(raw: String): List<JSONObject> = normalizer(raw)

    companion object {
        /** Ordem em que as fontes aparecem no rótulo exibido ao usuário. */
        val DISPLAY_ORDER = listOf(FR24, ADSB_FI, ADSB_LOL, OPENSKY)
    }
}
