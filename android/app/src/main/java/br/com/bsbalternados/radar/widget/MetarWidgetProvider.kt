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
        private const val RAW_TEXT_MIN_HEIGHT_DP = 190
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
                val size = WidgetSupport.sizeOf(context, manager, id)
                val views = if (size.isCompact) compactViews(context, base, metar) else fullViews(context, base, metar, size)
                views.setViewVisibility(R.id.metarSylva, if (size.showSylva) View.VISIBLE else View.GONE)
                views.setOnClickPendingIntent(R.id.metarRoot, WidgetSupport.openAppIntent(context))
                views.setOnClickPendingIntent(R.id.metarRefresh, refreshIntent(context))
                manager.updateAppWidget(id, views)
            }
        }

        /** Formato 4x1: temperatura, vento e risco numa linha só. */
        private fun compactViews(context: Context, base: WidgetBase, metar: MetarReport?) =
            RemoteViews(context.packageName, R.layout.widget_metar_compact).apply {
                if (metar == null) {
                    setTextViewText(R.id.metarTemp, "--")
                    setTextViewText(R.id.metarWind, "${base.icao} • ${base.city}")
                    setTextViewText(R.id.metarRisk, context.getString(R.string.widget_metar_empty))
                    setTextColor(R.id.metarRisk, context.getColor(R.color.widget_text_muted))
                    return@apply
                }
                val stale = isStale(metar)
                val status = if (stale) "Desatualizado" else metar.risk.label
                setTextViewText(R.id.metarTemp, metar.temperatureText)
                setTextViewText(R.id.metarWind, "${base.icao} • ${metar.shortWindText}")
                setTextViewText(R.id.metarRisk, "$status • ${observedTime(metar)}")
                setTextColor(R.id.metarRisk, context.getColor(if (stale) R.color.widget_text_muted else riskColor(metar.risk)))
            }

        private fun fullViews(context: Context, base: WidgetBase, metar: MetarReport?, size: WidgetSupport.Size) =
            RemoteViews(context.packageName, R.layout.widget_metar).apply {
                val showRaw = metar != null && size.heightDp >= RAW_TEXT_MIN_HEIGHT_DP
                setTextViewText(R.id.metarTitle, "${base.icao} • ${base.city}")
                setViewVisibility(R.id.metarRisk, if (metar == null) View.INVISIBLE else View.VISIBLE)
                setViewVisibility(R.id.metarRaw, if (showRaw) View.VISIBLE else View.GONE)
                if (metar == null) {
                    setTextViewText(R.id.metarTemp, "--")
                    setTextViewText(R.id.metarWind, context.getString(R.string.widget_metar_empty))
                    setTextViewText(R.id.metarDetails, "")
                    setTextViewText(R.id.metarTime, "")
                    return@apply
                }
                setTextViewText(R.id.metarRisk, metar.risk.label)
                setTextColor(R.id.metarRisk, context.getColor(riskColor(metar.risk)))
                setInt(R.id.metarRisk, "setBackgroundResource", riskPill(metar.risk))
                setTextViewText(R.id.metarTemp, metar.temperatureText)
                setTextViewText(R.id.metarWind, metar.windText)
                setTextViewText(R.id.metarDetails, "${metar.visibilityText} • ${metar.pressureText}")
                setTextViewText(R.id.metarTime, (if (isStale(metar)) "Desatualizado " else "Obs. ") + observedTime(metar))
                setTextViewText(R.id.metarRaw, metar.raw)
            }

        private fun isStale(metar: MetarReport): Boolean =
            metar.observedAtMs > 0 && System.currentTimeMillis() - metar.observedAtMs > STALE_AFTER_MS

        private fun observedTime(metar: MetarReport): String =
            if (metar.observedAtMs > 0) WidgetSupport.timeText(metar.observedAtMs) else "--"

        private fun riskColor(risk: MeteoRisk): Int = when (risk) {
            MeteoRisk.HIGH -> R.color.widget_red
            MeteoRisk.MEDIUM -> R.color.radar_gold
            MeteoRisk.LOW -> R.color.widget_green
        }

        private fun riskPill(risk: MeteoRisk): Int = when (risk) {
            MeteoRisk.HIGH -> R.drawable.widget_pill_high
            MeteoRisk.MEDIUM -> R.drawable.widget_pill_medium
            MeteoRisk.LOW -> R.drawable.widget_pill_low
        }

        private fun refreshIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
            context,
            0,
            Intent(context, MetarWidgetProvider::class.java).setAction(ACTION_REFRESH),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
