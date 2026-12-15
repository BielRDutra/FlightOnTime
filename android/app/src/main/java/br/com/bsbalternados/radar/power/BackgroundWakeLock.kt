package br.com.bsbalternados.radar.power

import android.annotation.SuppressLint
import android.content.Context
import android.os.PowerManager

/**
 * Mantém a CPU ativa enquanto o app está aberto, para o radar e o rádio
 * continuarem funcionando com a tela apagada.
 */
class BackgroundWakeLock(context: Context) {
    private val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    private var wakeLock: PowerManager.WakeLock? = null

    /** Sem tempo limite: é liberado em [release], chamado quando a tela é destruída. */
    @SuppressLint("WakelockTimeout")
    fun acquire() {
        runCatching {
            wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, TAG).also { it.acquire() }
        }
    }

    fun release() {
        runCatching {
            wakeLock?.takeIf { it.isHeld }?.release()
        }
    }

    private companion object {
        const val TAG = "BSBRadar::BackgroundMonitoring"
    }
}
