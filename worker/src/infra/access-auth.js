/**
 * Login do painel de administração pelo Cloudflare Access.
 *
 * O Cloudflare Access fica na frente do Worker do painel e só deixa passar quem
 * entrou com um e-mail autorizado. Mesmo assim o Worker confere o token
 * (Cf-Access-Jwt-Assertion) por conta própria: assinatura RS256 com as chaves
 * públicas da equipe, emissor, público (AUD), validade e a lista ADMIN_EMAILS.
 * Sem configuração completa, o painel fica fechado (nunca aberto por engano).
 */

import { HttpError } from "./http.js";

const TEAM_DOMAIN_RE = /^[a-z0-9-]{1,63}\.cloudflareaccess\.com$/;
const CERTS_TTL_MS = 60 * 60 * 1000;
const CERTS_MIN_REFRESH_MS = 5 * 60 * 1000;
const CLOCK_SKEW_S = 60;
const MAX_TOKEN_LENGTH = 8192;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function base64UrlToBytes(text) {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJsonPart(part) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
}

/** Lista de e-mails autorizados (minúsculos), vinda da variável ADMIN_EMAILS. */
export function parseAdminEmails(value) {
  return new Set(
    String(value || "")
      .split(/[,;\s]+/)
      .map((email) => email.trim().toLowerCase())
      .filter((email) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
  );
}

/** Chaves públicas da equipe no Access, guardadas por uma hora. */
export class AccessKeyStore {
  constructor({ fetcher = (...args) => fetch(...args), now = Date.now } = {}) {
    this.fetcher = fetcher;
    this.now = now;
    this.cache = new Map(); // teamDomain -> {keys: Map<kid, CryptoKey>, fetchedAt}
  }

  async getKey(teamDomain, kid) {
    let entry = this.cache.get(teamDomain);
    const age = entry ? this.now() - entry.fetchedAt : Infinity;
    // Busca de novo se expirou, ou se a chave é nova (rotação), sem martelar o Access
    if (age > CERTS_TTL_MS || (!entry.keys.has(kid) && age > CERTS_MIN_REFRESH_MS)) {
      entry = await this._fetchKeys(teamDomain);
      this.cache.set(teamDomain, entry);
    }
    return entry.keys.get(kid) || null;
  }

  async _fetchKeys(teamDomain) {
    const response = await this.fetcher(`https://${teamDomain}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`certs HTTP ${response.status}`);
    const { keys = [] } = await response.json();
    const imported = new Map();
    for (const jwk of keys) {
      if (jwk.kty !== "RSA" || !jwk.kid) continue;
      const key = await crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"]
      );
      imported.set(jwk.kid, key);
    }
    return { keys: imported, fetchedAt: this.now() };
  }
}

/**
 * Confere um token do Access e devolve as declarações (claims).
 * @throws {HttpError} 401 se o token for inválido por qualquer motivo.
 */
export async function verifyAccessToken(token, { teamDomain, audience, keyStore, now = Date.now }) {
  const deny = () => new HttpError(401, "Sessão inválida ou expirada. Entre de novo.");
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH) throw deny();
  const parts = token.split(".");
  if (parts.length !== 3) throw deny();

  let header;
  let claims;
  try {
    header = decodeJsonPart(parts[0]);
    claims = decodeJsonPart(parts[1]);
  } catch {
    throw deny();
  }
  // Só RS256: recusa "none", HS256 e qualquer outro algoritmo
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw deny();

  const key = await keyStore.getKey(teamDomain, header.kid);
  if (!key) throw deny();
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64UrlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw deny();

  const nowS = now() / 1000;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== `https://${teamDomain}`) throw deny();
  if (!audiences.includes(audience)) throw deny();
  if (typeof claims.exp !== "number" || claims.exp < nowS - CLOCK_SKEW_S) throw deny();
  if (typeof claims.nbf === "number" && claims.nbf > nowS + CLOCK_SKEW_S) throw deny();
  if (typeof claims.email !== "string") throw deny();
  return claims;
}

/**
 * Quem está usando o painel. Fecha o painel se a configuração estiver
 * incompleta (503) e recusa quem não estiver na lista (403).
 * @returns {Promise<{email: string, via: "access" | "dev"}>}
 */
export async function authenticateAdmin(request, env, { keyStore, now = Date.now } = {}) {
  const url = new URL(request.url);

  // Modo local (npm run dev:admin): só com .dev.vars e só em localhost; nunca existe no deploy
  if (env.ADMIN_DEV_MODE === "1" && LOCAL_HOSTS.has(url.hostname)) {
    const devEmail = [...parseAdminEmails(env.ADMIN_DEV_EMAIL)][0];
    if (devEmail) return { email: devEmail, via: "dev" };
  }

  const teamDomain = String(env.ACCESS_TEAM_DOMAIN || "").trim().toLowerCase();
  const audience = String(env.ACCESS_AUD || "").trim();
  const allowed = parseAdminEmails(env.ADMIN_EMAILS);
  if (!TEAM_DOMAIN_RE.test(teamDomain) || !audience || allowed.size === 0) {
    throw new HttpError(503, "Painel fechado: login do Cloudflare Access não configurado.");
  }

  const claims = await verifyAccessToken(request.headers.get("Cf-Access-Jwt-Assertion"), { teamDomain, audience, keyStore, now });
  const email = claims.email.toLowerCase();
  if (!allowed.has(email)) throw new HttpError(403, "Este e-mail não tem acesso ao painel.");
  return { email, via: "access" };
}

/**
 * Proteção contra CSRF nas alterações: a requisição precisa vir da própria
 * página do painel (mesma origem) e mandar JSON.
 */
export function assertSameOrigin(request) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const fetchSite = request.headers.get("Sec-Fetch-Site");
  if (origin !== url.origin || (fetchSite && fetchSite !== "same-origin")) {
    throw new HttpError(403, "Origem da requisição não permitida.");
  }
}
