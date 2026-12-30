package br.com.bsbalternados.radar.widget

import org.junit.Assert.assertEquals
import org.junit.Test

class MetarReportTest {
    private fun report(raw: String, visibility: Double? = null, gustKt: Double? = null) =
        MetarReport("SBBR", raw, visibility, gustKt, 0L)

    @Test
    fun `tempo bom`() {
        val r = report("METAR SBBR 230800Z VRB01KT CAVOK 21/17 Q1018")
        assertEquals(MeteoRisk.LOW, r.risk)
        assertEquals("Vento variável 1 kt", r.windText)
        assertEquals("VRB 1 kt", r.shortWindText)
        assertEquals("CAVOK", r.visibilityText)
        assertEquals("21 °C", r.temperatureText)
        assertEquals("QNH 1018", r.pressureText)
    }

    @Test
    fun `tempestade com rajada`() {
        val r = report("SBBR 170050Z 11018G31KT 1800 +TSRA BKN012 FEW025CB 20/19 Q1014", 1.1, 31.0)
        assertEquals(MeteoRisk.HIGH, r.risk)
        assertEquals("Vento 110° 18 kt raj. 31", r.windText)
        assertEquals("110° 18G31 kt", r.shortWindText)
        assertEquals("Vis. 1.800 m", r.visibilityText)
    }

    @Test
    fun `risco moderado por visibilidade ou rajada`() {
        assertEquals(MeteoRisk.MEDIUM, report("SBBR 170050Z 09008KT 3000 BR 20/19 Q1014", 1.9).risk)
        assertEquals(MeteoRisk.MEDIUM, report("SBBR 170050Z 09012G25KT 9999 20/10 Q1014", null, 25.0).risk)
    }

    @Test
    fun `variacao de vento, frio e calmaria`() {
        val r = report("METAR SBCT 170050Z 00000KT 060V120 5000 M02/M05 Q0998")
        assertEquals("Vento calmo", r.windText)
        assertEquals("Calmo", r.shortWindText)
        assertEquals("Vis. 5 km", r.visibilityText)
        assertEquals("-2 °C", r.temperatureText)
        assertEquals("QNH 998", r.pressureText)
    }

    @Test
    fun `observacoes e boletim incompleto nao quebram`() {
        assertEquals(MeteoRisk.LOW, report("METAR SBBR 170050Z 09008KT 9999 20/10 Q1014 RMK CB DIST").risk)
        val empty = report("")
        assertEquals("Vento --", empty.windText)
        assertEquals("--", empty.shortWindText)
        assertEquals("Vis. --", empty.visibilityText)
        assertEquals("--", empty.temperatureText)
        assertEquals("QNH --", empty.pressureText)
    }
}
