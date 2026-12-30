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
        private const val ROW_HEIGHT_DP = 42

        /** Redesenha todos os widgets de alertas com o que está gravado. */
        fun render(context: Context) {
            val ids = WidgetSupport.idsOf(context, AlertsWidgetProvider::class.java)
            if (ids.isEmpty()) return
            val manager = AppWidgetManager.getInstance(context)
            val store = WidgetStore(context)
            val base = store.base
            val snapshot = store.alerts
            ids.forEach { id ->
                val size = WidgetSupport.sizeOf(context, manager, id)
                val views = if (size.isCompact) compactViews(context, base, snapshot) else fullViews(context, base, snapshot, size)
                views.setViewVisibility(R.id.alertsSylva, if (size.showSylva) View.VISIBLE else View.GONE)
                views.setOnClickPendingIntent(R.id.alertsRoot, WidgetSupport.openAppIntent(context))
                manager.updateAppWidget(id, views)
            }
        }

        /** Formato 4x1: só o alerta mais recente. */
        private fun compactViews(context: Context, base: WidgetBase, snapshot: AlertsSnapshot) =
            RemoteViews(context.packageName, R.layout.widget_alerts_compact).apply {
                val latest = snapshot.alerts.firstOrNull()
                val readAt = readAtText(context, snapshot.readAtMs)
                if (latest == null) {
                    setTextViewText(R.id.alertsTitle, context.getString(R.string.widget_alerts_title, base.icao))
                    setTextViewText(
                        R.id.alertsReadAt,
                        if (snapshot.readAtMs == 0L) context.getString(R.string.widget_alerts_never)
                        else "${context.getString(R.string.widget_alerts_empty_short)} • $readAt"
                    )
                    return@apply
                }
                setTextViewText(R.id.alertsTitle, titleOf(context, latest))
                setTextColor(R.id.alertsTitle, colorOf(context, latest))
                setTextViewText(R.id.alertsReadAt, "${WidgetSupport.timeText(latest.ts)} • $readAt")
            }

        private fun fullViews(context: Context, base: WidgetBase, snapshot: AlertsSnapshot, size: WidgetSupport.Size) =
            RemoteViews(context.packageName, R.layout.widget_alerts).apply {
                val rows = ((size.heightDp - HEADER_HEIGHT_DP) / ROW_HEIGHT_DP).coerceIn(1, WidgetStore.MAX_ALERTS)
                val neverRead = snapshot.readAtMs == 0L
                setTextViewText(R.id.alertsTitle, context.getString(R.string.widget_alerts_title, base.icao))
                setTextViewText(
                    R.id.alertsReadAt,
                    if (neverRead) context.getString(R.string.widget_alerts_label) else readAtText(context, snapshot.readAtMs)
                )

                removeAllViews(R.id.alertsList)
                snapshot.alerts.take(rows).forEach { addView(R.id.alertsList, buildRow(context, it)) }

                setViewVisibility(R.id.alertsEmpty, if (snapshot.alerts.isEmpty()) View.VISIBLE else View.GONE)
                val emptyText = if (neverRead) R.string.widget_alerts_never else R.string.widget_alerts_empty
                setTextViewText(R.id.alertsEmpty, context.getString(emptyText))
            }

        private fun buildRow(context: Context, alert: WidgetAlert) =
            RemoteViews(context.packageName, R.layout.widget_alert_row).apply {
                val color = colorOf(context, alert)
                setInt(R.id.rowBar, "setBackgroundColor", color)
                setTextViewText(R.id.rowTitle, titleOf(context, alert))
                setTextColor(R.id.rowTitle, color)
                setTextViewText(R.id.rowTime, WidgetSupport.timeText(alert.ts))
                setTextViewText(R.id.rowSummary, alert.summary)
            }

        private fun titleOf(context: Context, alert: WidgetAlert): String {
            val kind = if (alert.isGoAround) R.string.widget_kind_go_around else R.string.widget_kind_holding
            return "${alert.callsign} • ${context.getString(kind)}"
        }

        private fun colorOf(context: Context, alert: WidgetAlert): Int =
            context.getColor(if (alert.isGoAround) R.color.widget_red else R.color.radar_gold)

        private fun readAtText(context: Context, readAtMs: Long): String =
            if (readAtMs == 0L) "" else context.getString(R.string.widget_read_at, WidgetSupport.timeText(readAtMs))
    }
}
