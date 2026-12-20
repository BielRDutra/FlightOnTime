/**
 * Flight on time — painel de administração (Worker separado do site público).
 *
 * Fica em outro endereço, protegido pelo Cloudflare Access, e é o único lugar
 * que pode alterar o banco. O site público só lê. Toda requisição (inclusive
 * os arquivos da página do painel) passa pelo login antes de ser atendida.
 *
 * API:
 *   GET    /api/admin/session
 *   GET    /api/admin/stations         POST /api/admin/stations
 *   PUT    /api/admin/stations/:id     DELETE /api/admin/stations/:id
 *   GET    /api/admin/notices          POST /api/admin/notices
 *   PUT    /api/admin/notices/:id      DELETE /api/admin/notices/:id
 *   GET    /api/admin/audit?limit=100
 */

import { AdminRepository } from "./data/admin-repository.js";
import { ValidationError, isValidStationId, validateNotice, validateStation } from "./domain/admin-records.js";
import { AccessKeyStore, assertSameOrigin, authenticateAdmin } from "./infra/access-auth.js";
import { HttpError, json, jsonError, logError, readJsonBody } from "./infra/http.js";
import { RateLimiter } from "./infra/limits.js";

const MAX_ADMIN_BODY_BYTES = 8 * 1024;
const WRITES_PER_MIN = 60;
const READS_PER_MIN = 300;

const defaultKeyStore = new AccessKeyStore();
const writeLimiter = new RateLimiter(WRITES_PER_MIN, 60_000, 200);
const readLimiter = new RateLimiter(READS_PER_MIN, 60_000, 200);

/** Cabeçalhos da página do painel: nada de fora, nada embutido, sem cache. */
const ADMIN_PAGE_HEADERS = Object.freeze({
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
    "font-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Robots-Tag": "noindex, nofollow"
});

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

function parseNoticeId(text) {
  const id = Number(text);
  if (!Number.isInteger(id) || id < 1 || id > 2 ** 31) throw new HttpError(404, "Aviso não encontrado.");
  return id;
}

function parseStationId(text) {
  const id = decodeURIComponent(text);
  if (!isValidStationId(id)) throw new HttpError(404, "Estação não encontrada.");
  return id;
}

/** ``updated_at`` que o painel leu, para recusar edições por cima de outra mais nova. */
function expectedVersion(body) {
  return typeof body.updated_at === "string" ? body.updated_at : undefined;
}

/** Rotas com parâmetro: [método, expressão, ação(req, ctx, match)]. */
const ROUTES = [
  ["GET", /^\/api\/admin\/session$/, (_req, ctx) => json({ ok: true, email: ctx.admin.email, via: ctx.admin.via }, 200, NO_STORE)],

  ["GET", /^\/api\/admin\/stations$/, async (_req, ctx) => json({ ok: true, stations: await ctx.repo.listStations() }, 200, NO_STORE)],
  [
    "POST",
    /^\/api\/admin\/stations$/,
    async (req, ctx) => {
      const station = validateStation(await readJsonBody(req, MAX_ADMIN_BODY_BYTES));
      return json({ ok: true, station: await ctx.repo.createStation(station, ctx.admin.email) }, 201, NO_STORE);
    }
  ],
  [
    "PUT",
    /^\/api\/admin\/stations\/([^/]+)$/,
    async (req, ctx, match) => {
      const body = await readJsonBody(req, MAX_ADMIN_BODY_BYTES);
      const patch = validateStation(body, { partial: true });
      const station = await ctx.repo.updateStation(parseStationId(match[1]), patch, ctx.admin.email, expectedVersion(body));
      return json({ ok: true, station }, 200, NO_STORE);
    }
  ],
  [
    "DELETE",
    /^\/api\/admin\/stations\/([^/]+)$/,
    async (_req, ctx, match) => {
      await ctx.repo.deleteStation(parseStationId(match[1]), ctx.admin.email);
      return json({ ok: true }, 200, NO_STORE);
    }
  ],

  ["GET", /^\/api\/admin\/notices$/, async (_req, ctx) => json({ ok: true, notices: await ctx.repo.listNotices() }, 200, NO_STORE)],
  [
    "POST",
    /^\/api\/admin\/notices$/,
    async (req, ctx) => {
      const notice = validateNotice(await readJsonBody(req, MAX_ADMIN_BODY_BYTES));
      return json({ ok: true, notice: await ctx.repo.createNotice(notice, ctx.admin.email) }, 201, NO_STORE);
    }
  ],
  [
    "PUT",
    /^\/api\/admin\/notices\/(\d+)$/,
    async (req, ctx, match) => {
      const body = await readJsonBody(req, MAX_ADMIN_BODY_BYTES);
      const patch = validateNotice(body, { partial: true });
      // Confere o período final (data nova + data que já estava salva)
      const merge = (before, p) => {
        validateNotice({ title: before.title, message: before.message, level: before.level, starts_at: before.starts_at, ends_at: before.ends_at, ...p });
        return p;
      };
      const notice = await ctx.repo.updateNotice(parseNoticeId(match[1]), patch, ctx.admin.email, expectedVersion(body), merge);
      return json({ ok: true, notice }, 200, NO_STORE);
    }
  ],
  [
    "DELETE",
    /^\/api\/admin\/notices\/(\d+)$/,
    async (_req, ctx, match) => {
      await ctx.repo.deleteNotice(parseNoticeId(match[1]), ctx.admin.email);
      return json({ ok: true }, 200, NO_STORE);
    }
  ],

  [
    "GET",
    /^\/api\/admin\/audit$/,
    async (_req, ctx, _match, url) => {
      const limit = Math.min(500, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "100", 10) || 100));
      return json({ ok: true, entries: await ctx.repo.listAudit(limit) }, 200, NO_STORE);
    }
  ]
];

function findRoute(method, pathname) {
  let pathMatched = false;
  for (const [routeMethod, pattern, action] of ROUTES) {
    const match = pattern.exec(pathname);
    if (!match) continue;
    pathMatched = true;
    if (routeMethod === method) return { action, match };
  }
  return pathMatched ? { methodNotAllowed: true } : null;
}

/** Arquivo estático do painel, com os cabeçalhos de segurança do painel. */
async function serveAsset(request, env) {
  if (!["GET", "HEAD"].includes(request.method)) return jsonError(405, "Método não permitido");
  const response = await env.ASSETS.fetch(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(ADMIN_PAGE_HEADERS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

export async function handleAdminRequest(request, env = {}, { now = Date.now, keyStore = defaultKeyStore } = {}) {
  const url = new URL(request.url);
  try {
    // 1) Login antes de qualquer coisa, inclusive da página
    const admin = await authenticateAdmin(request, env, { keyStore, now });

    if (!url.pathname.startsWith("/api/")) return env.ASSETS ? serveAsset(request, env) : jsonError(404, "Not found");

    const route = findRoute(request.method, url.pathname);
    if (!route) return jsonError(404, "Not found");
    if (route.methodNotAllowed) return jsonError(405, "Método não permitido");

    // 2) Alterações: mesma origem (anti-CSRF) e limite por pessoa
    const isWrite = request.method !== "GET";
    if (isWrite) assertSameOrigin(request);
    if ((isWrite ? writeLimiter : readLimiter).isLimited(admin.email)) throw new HttpError(429, "Muitas requisições. Aguarde um minuto.");

    if (!env.DB) throw new HttpError(503, "Banco de dados não configurado.");
    const ctx = { admin, repo: new AdminRepository(env.DB, { now }) };
    return await route.action(request, ctx, route.match, url);
  } catch (error) {
    if (error instanceof ValidationError) return json({ ok: false, error: error.message, fields: error.fields }, 400, NO_STORE);
    if (error instanceof HttpError) return jsonError(error.status, error.message);
    if (/UNIQUE constraint/i.test(String(error?.message))) return jsonError(409, "Registro duplicado.");
    if (/CHECK constraint/i.test(String(error?.message))) return jsonError(400, "Dados fora dos limites permitidos.");
    logError(`admin ${request.method} ${url.pathname}`, error);
    return jsonError(500, "Erro interno");
  }
}

export default {
  fetch: (request, env) => handleAdminRequest(request, env)
};
