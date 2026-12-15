package br.com.bsbalternados.radar.web

import android.webkit.JavascriptInterface
import br.com.bsbalternados.radar.notifications.AlertNotifier

/**
 * Objeto exposto ao JavaScript como `window.AndroidBridge`
 * (usado por `js/utils/native-bridge.js`).
 *
 * Os métodos são chamados numa thread da WebView, não na thread principal.
 */
class AndroidBridge(
    private val notifier: AlertNotifier,
    private val onKeepScreenOnChanged: (Boolean) -> Unit
) {
    @JavascriptInterface
    fun showNotification(title: String, body: String) {
        // Limita o tamanho: o texto vem da página
        notifier.show(title.take(MAX_TITLE_LENGTH), body.take(MAX_BODY_LENGTH))
    }

    @JavascriptInterface
    fun setKeepScreenOn(enabled: Boolean) {
        onKeepScreenOnChanged(enabled)
    }

    private companion object {
        const val MAX_TITLE_LENGTH = 80
        const val MAX_BODY_LENGTH = 500
    }
}
