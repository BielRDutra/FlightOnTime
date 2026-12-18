/**
 * Respostas HTTP e chamadas às APIs externas.
 */

import { MAX_UPSTREAM_BYTES, SECURITY_HEADERS, USER_AGENT } from "../config.js";

/** Erro de status HTTP de uma API externa (guarda o status e o Retry-After). */
export class UpstreamError extends Error {
  constructor(status, retryAfterS = null) {
    super(`HTTP ${status}`);
    this.status = status;
    this.retryAfterS = retryAfterS;
  }
}

/** Resposta JSON da API (nunca guardada em cache pelo navegador). */
export function json(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...SECURITY_HEADERS,
      ...extraHeaders
    }
  });
}

export function jsonError(status, message) {
  return json({ ok: false, error: message }, status);
}

/**
 * Busca JSON numa API externa, com tempo limite e teto de tamanho.
 * @param {string} url
 * @param {{method?: string, body?: object, timeoutMs?: number, headers?: Record<string,string>}} [options]
 */
export async function fetchJson(url, { method = "GET", body, timeoutMs = 5500, headers = {} } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("Retry-After"));
    throw new UpstreamError(response.status, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null);
  }
  const declared = Number(response.headers.get("Content-Length") || 0);
  if (declared > MAX_UPSTREAM_BYTES) throw new Error("Resposta externa excede o limite permitido");
  const text = await response.text();
  if (text.length > MAX_UPSTREAM_BYTES) throw new Error("Resposta externa excede o limite permitido");
  return JSON.parse(text);
}

/** IP do cliente (o Cloudflare informa em CF-Connecting-IP). */
export function clientIp(request) {
  return request.headers.get("CF-Connecting-IP") || "local";
}

export function logError(context, error) {
  console.error(`[FlightOnTime] ERRO ${context}: ${error?.name || "Erro"}: ${error?.message || error}`);
}
