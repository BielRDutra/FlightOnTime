package br.com.bsbalternados.radar.web

import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import br.com.bsbalternados.radar.config.AppConfig

/**
 * Decide de onde vem cada requisição da WebView:
 * - arquivos do Web App → assets do APK;
 * - `/api/...` → [LocalApiRouter];
 * - links externos clicados → navegador do sistema ([openExternal]).
 */
class RadarWebViewClient(
    private val assetLoader: WebViewAssetLoader,
    private val apiRouter: LocalApiRouter,
    private val openExternal: (Uri) -> Unit
) : WebViewClient() {

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        val uri = request.url
        if (uri.host != AppConfig.APP_HOST) return super.shouldInterceptRequest(view, request)

        val path = uri.path ?: "/"
        return if (path.startsWith(AppConfig.API_PATH_PREFIX)) apiRouter.handle(uri) else assetLoader.shouldInterceptRequest(uri)
    }

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val uri = request.url
        if (isAppUrl(uri)) return false
        // Subquadros (iframes) seguem o comportamento padrão da WebView
        if (!request.isForMainFrame) return false

        // Links externos (LiveATC, Aeroescuta, YouTube) abrem no navegador.
        // Somente http(s): intent://, file:// e outros esquemas são bloqueados.
        if (uri.isWebLink()) openExternal(uri)
        return true
    }

    /** Compara esquema e host exatos (um prefixo de texto aceitaria "appassets.androidplatform.net.outro.com"). */
    private fun isAppUrl(uri: Uri): Boolean =
        uri.scheme.equals("https", ignoreCase = true) && uri.host == AppConfig.APP_HOST

    private fun Uri.isWebLink(): Boolean = scheme?.lowercase().let { it == "https" || it == "http" }
}
