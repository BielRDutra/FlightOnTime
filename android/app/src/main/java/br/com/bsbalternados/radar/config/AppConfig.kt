package br.com.bsbalternados.radar.config

/** Endereço interno da WebView e aparência do app. */
object AppConfig {
    /** Host virtual servido pelo WebViewAssetLoader (arquivos do Web App + API local). */
    const val APP_HOST = "appassets.androidplatform.net"
    const val APP_ORIGIN = "https://$APP_HOST"
    const val START_URL = "$APP_ORIGIN/index.html"

    const val API_PATH_PREFIX = "/api/"
    const val BACKGROUND_COLOR_HEX = "#070b14"
    const val USER_AGENT_SUFFIX = "BSBAlternadosAndroid/1.0"
}
