package br.com.bsbalternados.radar.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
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

    /** Altura até a qual o widget usa o layout de uma linha (4x1). */
    private const val COMPACT_MAX_HEIGHT_DP = 136
    /** Abaixo desta largura a logo da Sylva sai para sobrar espaço para os dados. */
    private const val SYLVA_MIN_WIDTH_DP = 270
    /** Alguns launchers só informam o tamanho depois: até lá, vale o padrão 4x2. */
    private const val DEFAULT_HEIGHT_DP = 150
    private const val DEFAULT_WIDTH_DP = 320

    /** Tamanho atual do widget na tela inicial. */
    class Size(val widthDp: Int, val heightDp: Int, private val fontScale: Float) {
        /** Quem usa letra grande no celular precisa de mais altura para o layout completo. */
        val isCompact get() = heightDp < COMPACT_MAX_HEIGHT_DP * maxOf(1f, fontScale)
        val showSylva get() = widthDp >= SYLVA_MIN_WIDTH_DP
    }

    /** O Android informa largura mínima + altura máxima em retrato e o inverso em paisagem. */
    fun sizeOf(context: Context, manager: AppWidgetManager, widgetId: Int): Size {
        val options = manager.getAppWidgetOptions(widgetId)
        val portrait = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
        val width = options.getInt(
            if (portrait) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH
        )
        val height = options.getInt(
            if (portrait) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT
        )
        return Size(
            widthDp = if (width > 0) width else DEFAULT_WIDTH_DP,
            heightDp = if (height > 0) height else DEFAULT_HEIGHT_DP,
            fontScale = context.resources.configuration.fontScale
        )
    }

    /** "14:32" ou, se faz mais de um dia, "22/12 14:32". */
    fun timeText(ts: Long, now: Long = System.currentTimeMillis()): String {
        val pattern = if (now - ts < DAY_MS) "HH:mm" else "dd/MM HH:mm"
        return SimpleDateFormat(pattern, APP_LOCALE).format(Date(ts))
    }
}
