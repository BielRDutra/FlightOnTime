package br.com.bsbalternados.radar.data.http

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** A API respondeu com status fora de 2xx. */
class HttpStatusException(val status: Int) : IllegalStateException("HTTP $status")

/** Resposta de streaming aberta; quem recebe deve fechar [body]. */
data class StreamResponse(val contentType: String?, val body: InputStream)

/** Cliente HTTP mínimo sobre HttpURLConnection (sem dependências extras). */
object HttpClient {
    const val DEFAULT_TIMEOUT_MS = 5500

    private const val MAX_RESPONSE_BYTES = 20 * 1024 * 1024
    private const val BUFFER_SIZE = 16 * 1024
    /** Identifica o app de forma honesta junto às APIs abertas. */
    private const val APP_USER_AGENT = "FlightOnTime-Android/1.0 (+https://github.com/BielRDutra/FlightOnTime)"

    /** GET que devolve o corpo como texto; lança exceção em status fora de 2xx. */
    fun getString(url: String, timeoutMs: Int = DEFAULT_TIMEOUT_MS): String {
        val conn = connect(
            url,
            connectTimeoutMs = timeoutMs,
            readTimeoutMs = timeoutMs,
            headers = mapOf("User-Agent" to APP_USER_AGENT, "Accept" to "application/json")
        )
        try {
            if (!conn.isSuccessful()) throw HttpStatusException(conn.responseCode)
            return conn.inputStream.use(::readBounded)
        } finally {
            conn.disconnect()
        }
    }

    /** GET para conteúdo contínuo (áudio); devolve null em status fora de 2xx. */
    fun openStream(
        url: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
        headers: Map<String, String>
    ): StreamResponse? {
        val conn = connect(url, connectTimeoutMs, readTimeoutMs, headers)
        if (!conn.isSuccessful()) {
            conn.disconnect()
            return null
        }
        return StreamResponse(conn.contentType, conn.inputStream)
    }

    private fun connect(
        url: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
        headers: Map<String, String>
    ): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            headers.forEach { (name, value) -> setRequestProperty(name, value) }
        }

    private fun HttpURLConnection.isSuccessful(): Boolean = responseCode in 200..299

    /** Lê no máximo [MAX_RESPONSE_BYTES] para evitar estouro de memória (compatível com minSdk 26). */
    private fun readBounded(stream: InputStream): String {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(BUFFER_SIZE)
        while (true) {
            val read = stream.read(buffer)
            if (read < 0) break
            out.write(buffer, 0, read)
            if (out.size() > MAX_RESPONSE_BYTES) throw IllegalStateException("Resposta grande demais")
        }
        return out.toString(Charsets.UTF_8.name())
    }
}
