package br.com.bsbalternados.radar

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.util.concurrent.atomic.AtomicInteger

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var wakeLock: PowerManager.WakeLock? = null
    private val notifCounter = AtomicInteger(100)

    companion object {
        private const val CHANNEL_ID = "bsb_alternados_alerts"
        private const val REQ_POST_NOTIFICATIONS = 1001
        private const val APP_ORIGIN = "https://appassets.androidplatform.net"
    }

    @SuppressLint("SetJavaScriptEnabled", "WakelockTimeout")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        createNotificationChannel()
        requestNotificationPermissionIfNeeded()
        acquireBackgroundWakeLock()

        webView = WebView(this)
        webView.setBackgroundColor(android.graphics.Color.parseColor("#070b14"))
        setContentView(webView)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            // Segurança: bloqueia conteúdo HTTP misto e acesso a arquivos locais
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            safeBrowsingEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            userAgentString = "$userAgentString BSBAlternadosAndroid/1.0"
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val uri = request.url
                if (uri.host == "appassets.androidplatform.net") {
                    val path = uri.path ?: "/"
                    if (path.startsWith("/api/")) {
                        return handleNativeApi(uri)
                    }
                    return assetLoader.shouldInterceptRequest(uri)
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url.toString()
                if (url.startsWith(APP_ORIGIN)) {
                    return false
                }
                // Abre links externos (LiveATC, Aeroescuta, YouTube) no navegador quando clicados.
                // Somente http(s) — bloqueia intent://, file:// e outros esquemas.
                if (request.isForMainFrame) {
                    val scheme = request.url.scheme?.lowercase()
                    if (scheme != "https" && scheme != "http") return true
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    } catch (_: Exception) {
                    }
                    return true
                }
                return false
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (::webView.isInitialized && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    // Move para segundo plano em vez de encerrar o rádio/monitoramento
                    moveTaskToBack(true)
                }
            }
        })

        webView.loadUrl("$APP_ORIGIN/index.html")
    }

    private fun handleNativeApi(uri: Uri): WebResourceResponse {
        val corsHeaders = mapOf(
            "Cache-Control" to "no-store, no-cache",
            "X-Content-Type-Options" to "nosniff"
        )
        return when (uri.path) {
            "/api/health" -> jsonResponse(
                """{"ok":true,"service":"bsb-alternados-android","airport":"SBBR"}""",
                corsHeaders
            )
            "/api/adsb" -> jsonResponse(RadarNativeApi.fetchMergedAdsbJson(), corsHeaders)
            "/api/metar" -> jsonResponse(RadarNativeApi.fetchMetarJson(), corsHeaders)
            "/api/routes" -> jsonResponse(
                """{"ok":false,"fallback_client":true,"routes":[]}""",
                corsHeaders
            )
            "/api/atc-stream" -> {
                val station = uri.getQueryParameter("station") ?: "BSB_1285"
                val handle = try {
                    RadarNativeApi.openAtcStream(station)
                } catch (_: Exception) {
                    null
                }
                if (handle != null) {
                    WebResourceResponse(handle.contentType, null, 200, "OK", corsHeaders, handle.stream)
                } else {
                    jsonResponse("""{"ok":false,"error":"Stream unavailable"}""", corsHeaders, 502)
                }
            }
            else -> jsonResponse("""{"ok":false,"error":"Not found"}""", corsHeaders, 404)
        }
    }

    private fun jsonResponse(
        body: String,
        headers: Map<String, String>,
        status: Int = 200
    ): WebResourceResponse {
        val bytes = body.toByteArray(Charsets.UTF_8)
        return WebResourceResponse(
            "application/json",
            "utf-8",
            status,
            if (status == 200) "OK" else "Error",
            headers,
            ByteArrayInputStream(bytes)
        )
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Alertas SBBR (Alternados e Arremetidas)",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Alertas em tempo real de voos alternando ou arremetendo em Brasília (SBBR)"
                enableVibration(true)
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQ_POST_NOTIFICATIONS
                )
            }
        }
    }

    @SuppressLint("WakelockTimeout")
    private fun acquireBackgroundWakeLock() {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BSBRadar::BackgroundMonitoring")
            wakeLock?.acquire()
        } catch (_: Exception) {
        }
    }

    override fun onDestroy() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        }
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun showNotification(rawTitle: String, rawBody: String) {
            val title = rawTitle.take(80)
            val body = rawBody.take(500)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val granted = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
                if (!granted) return
            }

            val tapIntent = Intent(this@MainActivity, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pendingIntent = PendingIntent.getActivity(this@MainActivity, 0, tapIntent, pendingFlags)

            val builder = NotificationCompat.Builder(this@MainActivity, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_radar)
                .setContentTitle(title.ifBlank { "Flight on time" })
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setAutoCancel(true)
                .setContentIntent(pendingIntent)

            NotificationManagerCompat.from(this@MainActivity)
                .notify(notifCounter.incrementAndGet(), builder.build())
        }

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            runOnUiThread {
                if (enabled) {
                    window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
                if (::webView.isInitialized) {
                    webView.keepScreenOn = enabled
                }
            }
        }
    }
}
