package br.com.bsbalternados.radar.data.adsb

import br.com.bsbalternados.radar.config.MonitorArea
import br.com.bsbalternados.radar.data.http.HttpClient
import br.com.bsbalternados.radar.data.http.HttpStatusException
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Consulta todas as fontes ADS-B em paralelo, ao redor da base pedida, e devolve
 * o JSON de `/api/adsb` (mesmo formato do servidor no Cloudflare).
 *
 * @param httpGet função que baixa uma URL com timeout (injetável para testes).
 */
class AdsbRepository(
    private val httpGet: (url: String, timeoutMs: Int) -> String = HttpClient::getString
) {
    private class FetchOutcome(val results: Map<AdsbSource, List<JSONObject>>, val errors: List<String>)

    /** Fonte -> instante (ms) até quando não deve ser consultada, por ter respondido 429. */
    private val cooldownUntil = ConcurrentHashMap<AdsbSource, Long>()

    fun fetchMergedJson(area: MonitorArea = MonitorArea.forBase(null)): String {
        val outcome = fetchAllSources(area)
        if (outcome.results.isEmpty()) return unavailableJson(outcome.errors)
        return mergedJson(AdsbMerger.merge(outcome.results), outcome.errors, area)
    }

    private fun fetchAllSources(area: MonitorArea): FetchOutcome {
        val results = mutableMapOf<AdsbSource, List<JSONObject>>()
        val errors = mutableListOf<String>()
        val now = System.currentTimeMillis()
        val (available, resting) = AdsbSource.entries.partition { (cooldownUntil[it] ?: 0L) <= now }
        resting.forEach { errors.add("${it.label}: limite diário atingido") }
        if (available.isEmpty()) return FetchOutcome(results, errors)

        val executor = Executors.newFixedThreadPool(available.size)
        try {
            val futures = available.associateWith { source ->
                executor.submit(Callable { source.normalize(httpGet(source.urlFor(area), source.timeoutMs)) })
            }
            for ((source, future) in futures) {
                try {
                    results[source] = future.get(SOURCE_WAIT_SECONDS, TimeUnit.SECONDS)
                } catch (e: ExecutionException) {
                    if ((e.cause as? HttpStatusException)?.status == HTTP_TOO_MANY_REQUESTS) {
                        // Respeita o limite da fonte em vez de insistir
                        cooldownUntil[source] = System.currentTimeMillis() + RATE_LIMIT_COOLDOWN_MS
                        errors.add("${source.label}: limite diário atingido")
                    } else {
                        errors.add("${source.label}: indisponível")
                    }
                } catch (_: Exception) {
                    errors.add("${source.label}: indisponível")
                }
            }
        } finally {
            executor.shutdownNow()
        }
        return FetchOutcome(results, errors)
    }

    private fun mergedJson(merged: MergedAircraft, errors: List<String>, area: MonitorArea): String {
        val labels = merged.displaySources.map { it.label }
        return JSONObject().apply {
            put("ok", true)
            put("source", if (labels.isNotEmpty()) labels.joinToString(" + ") else "Sem fontes")
            put("sources_active", JSONArray(labels))
            put("base", area.icao)
            put("now", System.currentTimeMillis() / 1000.0)
            put("ac", JSONArray(merged.aircraft))
            put("errors", JSONArray(errors))
        }.toString()
    }

    /** Nenhuma fonte respondeu: o Web App tenta as APIs públicas direto do aparelho. */
    private fun unavailableJson(errors: List<String>): String =
        JSONObject().apply {
            put("ok", false)
            put("fallback_client", true)
            put("errors", JSONArray(errors))
            put("ac", JSONArray())
        }.toString()

    private companion object {
        const val SOURCE_WAIT_SECONDS = 7L
        const val HTTP_TOO_MANY_REQUESTS = 429
        const val RATE_LIMIT_COOLDOWN_MS = 10 * 60 * 1000L
    }
}
