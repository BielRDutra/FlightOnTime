package br.com.bsbalternados.radar.data.adsb

import br.com.bsbalternados.radar.config.MonitorBounds as Box
import br.com.bsbalternados.radar.config.Sbbr
import org.json.JSONObject

/**
 * Fontes ADS-B consultadas em paralelo.
 *
 * A ordem de declaração é a ordem de mesclagem: fontes posteriores sobrescrevem
 * posição e telemetria das anteriores (ADS-B.fi por último = dado mais confiável).
 */
enum class AdsbSource(
    val label: String,
    val url: String,
    val timeoutMs: Int,
    private val normalizer: (String) -> List<JSONObject>
) {
    OPENSKY(
        "OpenSky",
        "https://opensky-network.org/api/states/all" +
            "?lamin=${Box.SOUTH}&lomin=${Box.WEST}&lamax=${Box.NORTH}&lomax=${Box.EAST}",
        6000,
        AdsbNormalizers::openSky
    ),
    FR24(
        "FR24",
        "https://data-cloud.flightradar24.com/zones/fcgi/feed.js" +
            "?bounds=${Box.NORTH},${Box.SOUTH},${Box.WEST},${Box.EAST}&faa=1&satellite=1&mlat=1&flarm=1" +
            "&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=14400&gliders=0&stats=1",
        5500,
        AdsbNormalizers::fr24
    ),
    ADSB_LOL(
        "ADSB.lol",
        "https://api.adsb.lol/v2/point/${Sbbr.LAT}/${Sbbr.LON}/${Sbbr.RADIUS_NM}",
        5500,
        { raw -> AdsbNormalizers.adsbV2(raw, "ADSB.lol") }
    ),
    ADSB_FI(
        "ADSB.fi",
        "https://opendata.adsb.fi/api/v2/lat/${Sbbr.LAT}/lon/${Sbbr.LON}/dist/${Sbbr.RADIUS_NM}",
        5500,
        { raw -> AdsbNormalizers.adsbV2(raw, "ADSB.fi") }
    );

    fun normalize(raw: String): List<JSONObject> = normalizer(raw)

    companion object {
        /** Ordem em que as fontes aparecem no rótulo exibido ao usuário. */
        val DISPLAY_ORDER = listOf(FR24, ADSB_FI, ADSB_LOL, OPENSKY)
    }
}
