package br.com.bsbalternados.radar.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import br.com.bsbalternados.radar.MainActivity
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Peças comuns aos widgets. */
internal object WidgetSupport {
    private val APP_LOCALE = Locale("pt", "BR")
    private const val DAY_MS = 24 * 60 * 60 * 1000L

    /** Toque no widget: volta para a tela já aberta (sem criar outra). */
    fun openAppIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun idsOf(context: Context, provider: Class<out AppWidgetProvider>): IntArray =
        AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, provider))

    /** Altura mínima do widget (dp) na posição atual da tela inicial. */
    fun heightDp(manager: AppWidgetManager, widgetId: Int): Int =
        manager.getAppWidgetOptions(widgetId).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)

    /** "14:32" ou, se faz mais de um dia, "22/12 14:32". */
    fun timeText(ts: Long, now: Long = System.currentTimeMillis()): String {
        val pattern = if (now - ts < DAY_MS) "HH:mm" else "dd/MM HH:mm"
        return SimpleDateFormat(pattern, APP_LOCALE).format(Date(ts))
    }
}
