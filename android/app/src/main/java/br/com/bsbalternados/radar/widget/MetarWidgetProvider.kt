package br.com.bsbalternados.radar.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import br.com.bsbalternados.radar.R
import br.com.bsbalternados.radar.data.metar.MetarRepository
import org.json.JSONObject
import kotlin.concurrent.thread

/**
 * Widget "METAR da base": risco, vento, visibilidade, temperatura e QNH.
 *
 * Funciona com o app fechado: o Android pede a atualização a cada 30 min
 * (`metar_widget_info.xml`) e o botão de atualizar busca na hora.
 */
class MetarWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        render(context)
        refreshFromNetwork(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) refreshFromNetwork(context) else super.onReceive(context, intent)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        render(context)
    }

    /** Busca o METAR fora da thread principal; sem rede, mantém o último boletim com a hora dele. */
    private fun refreshFromNetwork(context: Context) {
        val pending = goAsync()
        val appContext = context.applicationContext
        thread(name = "metar-widget") {
            try {
                val store = WidgetStore(appContext)
                val response = JSONObject(MetarRepository().fetchJson(listOf(store.base.icao)))
                response.optJSONArray("metars")?.optJSONObject(0)?.let(store::saveMetar)
                render(appContext)
            } catch (_: Exception) {
                // O widget continua com o último boletim
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        private const val ACTION_REFRESH = "br.com.bsbalternados.radar.widget.REFRESH_METAR"
        private const val RAW_TEXT_MIN_HEIGHT_DP = 130
        /** METAR sai de hora em hora: acima disso o boletim está atrasado. */
        private const val STALE_AFTER_MS = 2 * 60 * 60 * 1000L

        /** Redesenha todos os widgets de METAR com o que está gravado. */
        fun render(context: Context) {
            val ids = WidgetSupport.idsOf(context, MetarWidgetProvider::class.java)
            if (ids.isEmpty()) return
            val manager = AppWidgetManager.getInstance(context)
            val store = WidgetStore(context)
            val base = store.base
            val metar = store.metar
            ids.forEach { id ->
                val showRaw = WidgetSupport.heightDp(manager, id) >= RAW_TEXT_MIN_HEIGHT_DP
                manager.updateAppWidget(id, buildViews(context, base, metar, showRaw))
            }
        }

        private fun buildViews(context: Context, base: WidgetBase, metar: MetarReport?, showRaw: Boolean) =
            RemoteViews(context.packageName, R.layout.widget_metar).apply {
                setTextViewText(R.id.metarTitle, "${base.icao} • ${base.city}")
                setOnClickPendingIntent(R.id.metarRoot, WidgetSupport.openAppIntent(context))
                setOnClickPendingIntent(R.id.metarRefresh, refreshIntent(context))
                setViewVisibility(R.id.metarRisk, if (metar == null) View.GONE else View.VISIBLE)
                setViewVisibility(R.id.metarRaw, if (metar != null && showRaw) View.VISIBLE else View.GONE)
                if (metar == null) {
                    setTextViewText(R.id.metarTemp, "--")
                    setTextViewText(R.id.metarWind, context.getString(R.string.widget_metar_empty))
                    setTextViewText(R.id.metarDetails, "")
                    setTextViewText(R.id.metarTime, "")
                    return@apply
                }
                setTextViewText(R.id.metarRisk, metar.risk.label)
                setTextColor(R.id.metarRisk, context.getColor(riskColor(metar.risk)))
                setTextViewText(R.id.metarTemp, metar.temperatureText)
                setTextViewText(R.id.metarWind, metar.windText)
                setTextViewText(R.id.metarDetails, "${metar.visibilityText} • ${metar.pressureText}")
                setTextViewText(R.id.metarTime, observedText(metar.observedAtMs))
                setTextViewText(R.id.metarRaw, metar.raw)
            }

        private fun observedText(observedAtMs: Long): String {
            if (observedAtMs <= 0) return ""
            val stale = System.currentTimeMillis() - observedAtMs > STALE_AFTER_MS
            return (if (stale) "Desatualizado • " else "Obs. ") + WidgetSupport.timeText(observedAtMs)
        }

        private fun riskColor(risk: MeteoRisk): Int = when (risk) {
            MeteoRisk.HIGH -> R.color.widget_red
            MeteoRisk.MEDIUM -> R.color.radar_gold
            MeteoRisk.LOW -> R.color.widget_green
        }

        private fun refreshIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, MetarWidgetProvider::class.java).setAction(ACTION_REFRESH),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
