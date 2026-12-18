/**
 * Flight on time — servidor no Cloudflare Workers.
 *
 * O Web App (pasta public/) é servido como asset estático pelo próprio Cloudflare;
 * este Worker só atende a API (/api/*) e o link do APK. Todos os recursos são de
 * leitura: o servidor é um proxy de dados externos (ADS-B, METAR, rotas e áudio VHF).
 */

import { APK_FILENAME, MAX_POST_BYTES, MAX_STREAMS_PER_IP, MAX_TRACKED_IPS, RATE_LIMIT_PER_MIN, RATE_LIMIT_WINDOW_MS, SERVICE_NAME } from "./config.js";
import { DEFAULT_BASE, parseMetarStations } from "./domain/airports.js";
import { clientIp, json, jsonError, logError } from "./infra/http.js";
import { RateLimiter, StreamSlots } from "./infra/limits.js";
import { AdsbService } from "./services/adsb-service.js";
import { ApkService } from "./services/apk-service.js";
import { AtcService, DEFAULT_STATION_ID, safeAudioContentType } from "./services/atc-service.js";
import { MetarService } from "./services/metar-service.js";
import { RouteService } from "./services/route-service.js";

// Serviços vivem enquanto a instância do Worker estiver ativa (cache em memória).
const services = {
  adsb: new AdsbService(),
  metar: new MetarService(),
  routes: new RouteService(),
  atc: new AtcService(),
  apk: new ApkService()
};
const rateLimiter = new RateLimiter(RATE_LIMIT_PER_MIN, RATE_LIMIT_WINDOW_MS, MAX_TRACKED_IPS);
const streamSlots = new StreamSlots(MAX_STREAMS_PER_IP);

class BadRequest extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Corpo JSON de um POST, com tipo e tamanho conferidos. */
async function readJsonBody(request) {
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") throw new BadRequest(415, "Content-Type deve ser application/json");
  if (Number(request.headers.get("Content-Length") || 0) > MAX_POST_BYTES) throw new BadRequest(413, "Corpo grande demais");
  const text = await request.text();
  if (text.length > MAX_POST_BYTES) throw new BadRequest(413, "Corpo grande demais");
  try {
    return JSON.parse(text || "{}");
  } catch {
    throw new BadRequest(400, "JSON inválido");
  }
}

async function streamAtc(request, url) {
  const station = url.searchParams.get("station") || DEFAULT_STATION_ID;
  const streamUrl = services.atc.findStreamUrl(station);
  if (!streamUrl) return jsonError(404, "Unknown ATC station");

  const ip = clientIp(request);
  if (!streamSlots.acquire(ip)) return jsonError(429, "Limite de streams simultâneos atingido.");
  try {
    const upstream = await services.atc.openStation(streamUrl);
    // Libera a vaga quando o áudio terminar ou o ouvinte desconectar
    const { readable, writable } = new TransformStream();
    upstream.body.pipeTo(writable).catch(() => {}).finally(() => streamSlots.release(ip));
    return new Response(readable, {
      headers: {
        "Content-Type": safeAudioContentType(upstream.headers.get("Content-Type")),
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    streamSlots.release(ip);
    logError(`stream ATC ${station}`, error);
    return jsonError(502, "Stream indisponível");
  }
}

/** Rotas da API: "MÉTODO caminho" -> ação. */
const ROUTES = {
  "GET /api/health": () => json({ ok: true, service: SERVICE_NAME, airport: DEFAULT_BASE }),
  "HEAD /api/health": () => json({ ok: true }),
  "GET /api/adsb": async (_req, url, env) => json(await services.adsb.listAircraft(url.searchParams.get("base") || DEFAULT_BASE, env)),
  "GET /api/metar": async (_req, url) =>
    json(await services.metar.listMetars(parseMetarStations(url.searchParams.get("ids"), url.searchParams.get("scope")))),
  "POST /api/routes": async (req) => json(await services.routes.findRoutes(await readJsonBody(req))),
  "GET /api/atc-status": async () => json(await services.atc.getStatus()),
  "GET /api/atc-stream": (req, url) => streamAtc(req, url),
  "GET /api/apk-status": async (_req, url) =>
    json(await services.apk.getStatus(url.origin, ["1", "true", "yes"].includes(url.searchParams.get("sync") || ""))),
  [`GET /${APK_FILENAME}`]: () => services.apk.downloadResponse(),
  [`HEAD /${APK_FILENAME}`]: () => services.apk.downloadResponse()
};
const UNLIMITED = new Set(["GET /api/health", "HEAD /api/health"]);

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  const key = `${request.method} ${url.pathname}`;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { Allow: "GET, HEAD, POST" } });
  }
  const action = ROUTES[key];
  if (!action) {
    if (url.pathname.startsWith("/api/")) return jsonError(404, "Not found");
    return env.ASSETS ? env.ASSETS.fetch(request) : jsonError(404, "Not found");
  }
  if (!UNLIMITED.has(key) && rateLimiter.isLimited(clientIp(request))) {
    return jsonError(429, "Muitas requisições. Tente novamente em instantes.");
  }
  try {
    return await action(request, url, env);
  } catch (error) {
    if (error instanceof BadRequest) return jsonError(error.status, error.message);
    logError(key, error);
    return jsonError(500, "Erro interno");
  }
}

export default {
  fetch: (request, env) => handleRequest(request, env)
};
