package br.com.bsbalternados.radar.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import br.com.bsbalternados.radar.R

/**
 * Widget "Últimos alertas": arremetidas e órbitas da aba Alertas.
 *
 * Quem detecta é o app, enquanto está aberto (ou em segundo plano). Com o app
 * fechado não há detecção, por isso o widget sempre mostra a hora da última leitura.
 */
class AlertsWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = render(context)

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        render(context)

    companion object {
        private const val HEADER_HEIGHT_DP = 56
        private const val ROW_HEIGHT_DP = 40

        /** Redesenha todos os widgets de alertas com o que está gravado. */
        fun render(context: Context) {
            val ids = WidgetSupport.idsOf(context, AlertsWidgetProvider::class.java)
            if (ids.isEmpty()) return
            val manager = AppWidgetManager.getInstance(context)
            val store = WidgetStore(context)
            val base = store.base
            val snapshot = store.alerts
            ids.forEach { id ->
                val rows = ((WidgetSupport.heightDp(manager, id) - HEADER_HEIGHT_DP) / ROW_HEIGHT_DP)
                    .coerceIn(1, WidgetStore.MAX_ALERTS)
                manager.updateAppWidget(id, buildViews(context, base, snapshot, rows))
            }
        }

        private fun buildViews(context: Context, base: WidgetBase, snapshot: AlertsSnapshot, rows: Int) =
            RemoteViews(context.packageName, R.layout.widget_alerts).apply {
                setTextViewText(R.id.alertsTitle, context.getString(R.string.widget_alerts_title, base.icao))
                setTextViewText(R.id.alertsReadAt, readAtText(context, snapshot.readAtMs))
                setOnClickPendingIntent(R.id.alertsRoot, WidgetSupport.openAppIntent(context))

                removeAllViews(R.id.alertsList)
                snapshot.alerts.take(rows).forEach { addView(R.id.alertsList, buildRow(context, it)) }

                setViewVisibility(R.id.alertsEmpty, if (snapshot.alerts.isEmpty()) View.VISIBLE else View.GONE)
                val emptyText = if (snapshot.readAtMs == 0L) R.string.widget_alerts_never else R.string.widget_alerts_empty
                setTextViewText(R.id.alertsEmpty, context.getString(emptyText))
            }

        private fun buildRow(context: Context, alert: WidgetAlert) =
            RemoteViews(context.packageName, R.layout.widget_alert_row).apply {
                val kind = if (alert.isGoAround) R.string.widget_kind_go_around else R.string.widget_kind_holding
                val color = if (alert.isGoAround) R.color.widget_red else R.color.radar_gold
                setTextViewText(R.id.rowTitle, "${alert.callsign} • ${context.getString(kind)}")
                setTextColor(R.id.rowTitle, context.getColor(color))
                setTextViewText(R.id.rowTime, WidgetSupport.timeText(alert.ts))
                setTextViewText(R.id.rowSummary, alert.summary)
            }

        private fun readAtText(context: Context, readAtMs: Long): String =
            if (readAtMs == 0L) "" else context.getString(R.string.widget_read_at, WidgetSupport.timeText(readAtMs))
    }
}
