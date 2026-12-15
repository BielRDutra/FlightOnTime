package br.com.bsbalternados.radar.web

import android.annotation.SuppressLint
import android.webkit.WebSettings
import android.webkit.WebView
import br.com.bsbalternados.radar.config.AppConfig

/** Configuração da WebView: JavaScript e áudio liberados, acesso a arquivos e conteúdo misto bloqueados. */
@SuppressLint("SetJavaScriptEnabled")
fun WebView.applyRadarSettings() {
    settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        // O rádio VHF e os alertas sonoros tocam sem exigir toque na tela
        mediaPlaybackRequiresUserGesture = false

        // Segurança
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        allowFileAccess = false
        allowContentAccess = false
        javaScriptCanOpenWindowsAutomatically = false
        setSupportMultipleWindows(false)
        safeBrowsingEnabled = true

        useWideViewPort = true
        loadWithOverviewMode = true
        userAgentString = "$userAgentString ${AppConfig.USER_AGENT_SUFFIX}"
    }
}
