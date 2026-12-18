package br.com.bsbalternados.radar.notifications

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import br.com.bsbalternados.radar.R
import java.util.concurrent.atomic.AtomicInteger

/**
 * Notificações de alerta (alternados, arremetidas e órbitas no aeroporto base).
 *
 * @param launchActivity tela aberta ao tocar na notificação.
 */
class AlertNotifier(
    private val context: Context,
    private val launchActivity: Class<out Activity>
) {
    private val nextNotificationId = AtomicInteger(FIRST_NOTIFICATION_ID)

    fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Alertas de Alternados e Arremetidas",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Alertas em tempo real de voos alternando ou arremetendo no aeroporto acompanhado"
            enableVibration(true)
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(channel)
    }

    /** No Android 13+ pede a permissão de notificações, se ainda não concedida. */
    fun requestPermissionIfNeeded(activity: Activity) {
        if (needsRuntimePermission() && !hasPermission()) {
            ActivityCompat.requestPermissions(
                activity,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                REQUEST_POST_NOTIFICATIONS
            )
        }
    }

    @SuppressLint("MissingPermission") // verificada na primeira linha
    fun show(title: String, body: String) {
        if (needsRuntimePermission() && !hasPermission()) return

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_radar)
            .setContentTitle(title.ifBlank { DEFAULT_TITLE })
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(openAppIntent())
            .build()

        NotificationManagerCompat.from(context).notify(nextNotificationId.incrementAndGet(), notification)
    }

    /** Toque na notificação volta para a tela já aberta (sem criar outra). */
    private fun openAppIntent(): PendingIntent {
        val intent = Intent(context, launchActivity).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun needsRuntimePermission(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    private fun hasPermission(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED

    private companion object {
        const val CHANNEL_ID = "bsb_alternados_alerts"
        const val REQUEST_POST_NOTIFICATIONS = 1001
        const val FIRST_NOTIFICATION_ID = 100
        const val DEFAULT_TITLE = "Flight on time"
    }
}
