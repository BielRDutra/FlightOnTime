package br.com.bsbalternados.radar

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader
import br.com.bsbalternados.radar.config.AppConfig
import br.com.bsbalternados.radar.notifications.AlertNotifier
import br.com.bsbalternados.radar.power.BackgroundWakeLock
import br.com.bsbalternados.radar.web.AndroidBridge
import br.com.bsbalternados.radar.web.LocalApiRouter
import br.com.bsbalternados.radar.web.RadarWebViewClient
import br.com.bsbalternados.radar.web.applyRadarSettings
import br.com.bsbalternados.radar.widget.AlertsWidgetProvider
import br.com.bsbalternados.radar.widget.MetarWidgetProvider
import br.com.bsbalternados.radar.widget.WidgetStore

/** Tela única: abre o Web App do radar numa WebView com API local e alertas nativos. */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var notifier: AlertNotifier
    private lateinit var backgroundWakeLock: BackgroundWakeLock

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        notifier = AlertNotifier(this, MainActivity::class.java).apply {
            createChannel()
            requestPermissionIfNeeded(this@MainActivity)
        }
        backgroundWakeLock = BackgroundWakeLock(this).apply { acquire() }

        webView = createWebView()
        setContentView(webView)
        registerBackHandler()

        webView.loadUrl(AppConfig.START_URL)
    }

    override fun onDestroy() {
        if (::backgroundWakeLock.isInitialized) backgroundWakeLock.release()
        if (::webView.isInitialized) webView.destroy()
        super.onDestroy()
    }

    private fun createWebView(): WebView {
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        return WebView(this).apply {
            setBackgroundColor(Color.parseColor(AppConfig.BACKGROUND_COLOR_HEX))
            applyRadarSettings()
            addJavascriptInterface(AndroidBridge(notifier, this@MainActivity::applyKeepScreenOn, this@MainActivity::updateWidgets), BRIDGE_NAME)
            webViewClient = RadarWebViewClient(assetLoader, LocalApiRouter(), this@MainActivity::openInBrowser)
        }
    }

    /** "Voltar" navega no histórico; sem histórico, manda o app para segundo plano sem parar rádio e monitoramento. */
    private fun registerBackHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
            }
        })
    }

    private fun openInBrowser(uri: Uri) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
    }

    /** Chamado pelo JavaScript (fora da thread principal). */
    private fun applyKeepScreenOn(enabled: Boolean) {
        runOnUiThread {
            if (enabled) {
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            if (::webView.isInitialized) webView.keepScreenOn = enabled
        }
    }

    /** Chamado pelo JavaScript (fora da thread principal) a cada mudança e pelo menos uma vez por minuto. */
    private fun updateWidgets(stateJson: String) {
        if (!WidgetStore(this).saveFromApp(stateJson)) return
        MetarWidgetProvider.render(this)
        AlertsWidgetProvider.render(this)
    }

    private companion object {
        const val BRIDGE_NAME = "AndroidBridge"
    }
}
