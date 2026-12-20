/**
 * Testes do painel de administração: validação, login (Cloudflare Access),
 * proteção contra CSRF, CRUD com auditoria e leitura pública.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { handleAdminRequest } from "../src/admin.js";
import { AdminRepository } from "../src/data/admin-repository.js";
import { ValidationError, safeStreamUrl, validateNotice, validateStation } from "../src/domain/admin-records.js";
import { AccessKeyStore, parseAdminEmails } from "../src/infra/access-auth.js";
import { handleRequest } from "../src/index.js";
import { DEFAULT_STATIONS, StationCatalog } from "../src/services/station-catalog.js";
import { FakeD1 } from "./fake-d1.js";

const ADMIN = "https://admin.example.workers.dev";
const TEAM = "minhaequipe.cloudflareaccess.com";
const AUD = "aud-123";
const NOW = Date.parse("2026-12-18T12:00:00Z");
const now = () => NOW;

const STATION = {
  id: "REC_1191",
  region: "REC",
  name: "Centro Recife",
  description: "ACC Recife",
  freq: "119.100",
  stream_url: "https://audio.exemplo.com.br:8443/recife"
};

// --- Tokens do Access assinados com uma chave de teste -----------------------

const b64url = (bytes) => Buffer.from(bytes).toString("base64url");
const b64json = (obj) => b64url(Buffer.from(JSON.stringify(obj)));

const keyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const otherKeyPair = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
  true,
  ["sign", "verify"]
);
const publicJwk = { ...(await crypto.subtle.exportKey("jwk", keyPair.publicKey)), kid: "k1" };

function testKeyStore() {
  return new AccessKeyStore({
    now,
    fetcher: async (url) => {
      assert.equal(url, `https://${TEAM}/cdn-cgi/access/certs`);
      return new Response(JSON.stringify({ keys: [publicJwk] }));
    }
  });
}

async function signToken(claims, { header = { alg: "RS256", kid: "k1" }, key = keyPair.privateKey } = {}) {
  const body = `${b64json(header)}.${b64json(claims)}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(body));
  return `${body}.${b64url(new Uint8Array(signature))}`;
}

const goodClaims = (extra = {}) => ({
  iss: `https://${TEAM}`,
  aud: [AUD],
  email: "Admin@Exemplo.com",
  exp: NOW / 1000 + 600,
  nbf: NOW / 1000 - 10,
  ...extra
});

const accessEnv = (db) => ({ DB: db, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_EMAILS: "admin@exemplo.com, outra@exemplo.com" });

async function adminCall(method, path, { token, body, origin = ADMIN, env, headers = {}, keyStore = testKeyStore() } = {}) {
  const init = { method, headers: { ...headers } };
  if (token) init.headers["Cf-Access-Jwt-Assertion"] = token;
  if (origin) init.headers.Origin = origin;
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  const response = await handleAdminRequest(new Request(`${ADMIN}${path}`, init), env, { now, keyStore });
  return { status: response.status, body: await response.json().catch(() => null), headers: response.headers };
}

// --- Validação ----------------------------------------------------------------

test("estação: aceita dados bons e ignora campos desconhecidos", () => {
  const clean = validateStation({ ...STATION, region: "rec", created_at: "x", updated_at: "y", enabled: true });
  assert.equal(clean.region, "REC");
  assert.equal(clean.sort_order, 100);
  assert.ok(!("created_at" in clean) && !("updated_at" in clean));
});

test("estação: recusa IDs reservados, frequência fora da faixa e texto vazio", () => {
  const bad = [
    { ...STATION, id: "CUSTOM_STREAM" },
    { ...STATION, id: "x'; DROP TABLE atc_stations;--" },
    { ...STATION, freq: "108.000" },
    { ...STATION, freq: "137.000" },
    { ...STATION, freq: "128.5" },
    { ...STATION, name: " " },
    { ...STATION, sort_order: 5000 },
    { ...STATION, enabled: "sim" }
  ];
  for (const input of bad) assert.throws(() => validateStation(input), ValidationError, JSON.stringify(input));
  assert.throws(() => validateStation({ name: "x" }), (e) => e.fields.id === "obrigatório");
});

test("estação: remove caracteres de controle e de inversão de texto", () => {
  const clean = validateStation({ ...STATION, name: "Centro\u0000 ‮Recife\u0007" });
  assert.equal(clean.name, "Centro Recife");
});

test("link do stream: só https em domínio público (anti-SSRF)", () => {
  assert.equal(safeStreamUrl("https://ssl1.transmissaodigital.com:20111/CENTRO"), "https://ssl1.transmissaodigital.com:20111/CENTRO");
  const blocked = [
    "http://exemplo.com/a",
    "javascript:alert(1)",
    "data:audio/mp3;base64,AAAA",
    "ftp://exemplo.com/a",
    "https://localhost/a",
    "https://api.localhost/a",
    "https://127.0.0.1/a",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/a",
    "https://2130706433/a",
    "https://0x7f000001/a",
    "https://[::1]/a",
    "https://intranet/a",
    "https://servidor.internal/a",
    "https://casa.local/a",
    "https://user:senha@exemplo.com/a",
    `https://exemplo.com/${"a".repeat(400)}`
  ];
  for (const url of blocked) assert.equal(safeStreamUrl(url), undefined, url);
});

test("aviso: nível, tamanho e período conferidos", () => {
  const ok = validateNotice({ title: "Manutenção", message: "Linha 1\r\nLinha 2", level: "warning" });
  assert.equal(ok.message, "Linha 1\nLinha 2");
  assert.equal(ok.active, true);
  assert.throws(() => validateNotice({ title: "Oi", message: "abc", level: "info" }), ValidationError);
  assert.throws(() => validateNotice({ title: "Título", message: "abc", level: "urgente" }), ValidationError);
  assert.throws(() => validateNotice({ title: "Título", message: "x".repeat(501), level: "info" }), ValidationError);
  assert.throws(
    () => validateNotice({ title: "Título", message: "abc", level: "info", starts_at: "2026-12-20T00:00:00Z", ends_at: "2026-12-19T00:00:00Z" }),
    (e) => Boolean(e.fields.ends_at)
  );
});

test("lista de e-mails de admin ignora entradas inválidas", () => {
  assert.deepEqual([...parseAdminEmails(" A@b.com ; c@d.com.br, lixo, @x.com ")], ["a@b.com", "c@d.com.br"]);
});

// --- Login --------------------------------------------------------------------

test("painel fecha (503) sem configuração do Access, inclusive a página", async () => {
  const db = FakeD1.withMigrations();
  for (const env of [{ DB: db }, { DB: db, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD }, { DB: db, ACCESS_TEAM_DOMAIN: "evil.com", ACCESS_AUD: AUD, ADMIN_EMAILS: "a@b.com" }]) {
    assert.equal((await adminCall("GET", "/api/admin/stations", { env })).status, 503);
  }
  const page = await handleAdminRequest(new Request(`${ADMIN}/`), { ASSETS: { fetch: () => new Response("<html>") } }, { now, keyStore: testKeyStore() });
  assert.equal(page.status, 503);
});

test("modo local só vale em localhost", async () => {
  const env = { DB: FakeD1.withMigrations(), ADMIN_DEV_MODE: "1", ADMIN_DEV_EMAIL: "dev@exemplo.com" };
  const local = await handleAdminRequest(new Request("http://127.0.0.1:8788/api/admin/session"), env, { now });
  assert.equal(local.status, 200);
  assert.equal((await local.json()).via, "dev");
  const remote = await handleAdminRequest(new Request(`${ADMIN}/api/admin/session`), env, { now });
  assert.equal(remote.status, 503);
});

test("token do Access: aceita o válido e recusa todo o resto", async () => {
  const env = accessEnv(FakeD1.withMigrations());
  const ok = await adminCall("GET", "/api/admin/session", { env, token: await signToken(goodClaims()) });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.email, "admin@exemplo.com");

  const [header, payload] = (await signToken(goodClaims())).split(".");
  const forgedPayload = b64json(goodClaims({ email: "outra@exemplo.com", exp: NOW / 1000 + 99999 }));
  const cases = {
    "sem token": undefined,
    "lixo": "abc.def",
    "expirado": await signToken(goodClaims({ exp: NOW / 1000 - 3600 })),
    "ainda não vale": await signToken(goodClaims({ nbf: NOW / 1000 + 3600 })),
    "outro público": await signToken(goodClaims({ aud: ["outro"] })),
    "outro emissor": await signToken(goodClaims({ iss: "https://evil.cloudflareaccess.com" })),
    "sem e-mail": await signToken(goodClaims({ email: undefined })),
    "assinado por outra chave": await signToken(goodClaims(), { key: otherKeyPair.privateKey }),
    "chave desconhecida": await signToken(goodClaims(), { header: { alg: "RS256", kid: "k9" } }),
    "alg none": `${b64json({ alg: "none", kid: "k1" })}.${payload}.`,
    "alg HS256": await signToken(goodClaims(), { header: { alg: "HS256", kid: "k1" } }),
    "payload trocado": `${header}.${forgedPayload}.${(await signToken(goodClaims())).split(".")[2]}`
  };
  for (const [name, token] of Object.entries(cases)) {
    const result = await adminCall("GET", "/api/admin/session", { env, token });
    assert.equal(result.status, 401, name);
  }

  const stranger = await adminCall("GET", "/api/admin/session", { env, token: await signToken(goodClaims({ email: "intruso@exemplo.com" })) });
  assert.equal(stranger.status, 403);
});

test("alterações exigem mesma origem (CSRF) e JSON", async () => {
  const env = accessEnv(FakeD1.withMigrations());
  const token = await signToken(goodClaims());
  assert.equal((await adminCall("POST", "/api/admin/stations", { env, token, body: STATION, origin: null })).status, 403);
  assert.equal((await adminCall("POST", "/api/admin/stations", { env, token, body: STATION, origin: "https://evil.com" })).status, 403);
  assert.equal(
    (await adminCall("POST", "/api/admin/stations", { env, token, body: STATION, headers: { "Sec-Fetch-Site": "cross-site" } })).status,
    403
  );
  const form = await handleAdminRequest(
    new Request(`${ADMIN}/api/admin/stations`, {
      method: "POST",
      headers: { "Cf-Access-Jwt-Assertion": token, Origin: ADMIN, "Content-Type": "application/x-www-form-urlencoded" },
      body: "id=X"
    }),
    env,
    { now, keyStore: testKeyStore() }
  );
  assert.equal(form.status, 415);
  assert.equal((await adminCall("POST", "/api/admin/stations", { env, token, body: "{" })).status, 400);
  assert.equal((await adminCall("POST", "/api/admin/stations", { env, token, body: JSON.stringify({ ...STATION, name: "x".repeat(9000) }) })).status, 413);
  assert.equal((await adminCall("PATCH", "/api/admin/stations/REC_1191", { env, token, body: {} })).status, 405);
  assert.equal((await adminCall("GET", "/api/admin/nada", { env, token })).status, 404);
});

// --- CRUD -----------------------------------------------------------------------

test("CRUD de estações com auditoria e proteção contra edição simultânea", async () => {
  const db = FakeD1.withMigrations();
  const env = accessEnv(db);
  const token = await signToken(goodClaims());

  const list = await adminCall("GET", "/api/admin/stations", { env, token });
  assert.equal(list.body.stations.length, 8); // semente

  const created = await adminCall("POST", "/api/admin/stations", { env, token, body: STATION });
  assert.equal(created.status, 201);
  assert.equal(created.body.station.enabled, true);
  assert.equal((await adminCall("POST", "/api/admin/stations", { env, token, body: STATION })).status, 409);

  const unsafe = await adminCall("POST", "/api/admin/stations", { env, token, body: { ...STATION, id: "BAD_1", stream_url: "https://169.254.169.254/" } });
  assert.equal(unsafe.status, 400);
  assert.equal(unsafe.body.fields.stream_url, "inválido");

  const stale = await adminCall("PUT", "/api/admin/stations/REC_1191", { env, token, body: { name: "Novo", updated_at: "2020-01-01T00:00:00.000Z" } });
  assert.equal(stale.status, 409);

  const updated = await adminCall("PUT", "/api/admin/stations/REC_1191", {
    env,
    token,
    body: { name: "Recife Centro", enabled: false, id: "OUTRO_ID", updated_at: created.body.station.updated_at }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.station.id, "REC_1191"); // o ID não muda
  assert.equal(updated.body.station.enabled, false);

  assert.equal((await adminCall("PUT", "/api/admin/stations/NAO_EXISTE", { env, token, body: { name: "Abc" } })).status, 404);
  assert.equal((await adminCall("DELETE", "/api/admin/stations/REC_1191", { env, token })).status, 200);
  assert.equal((await adminCall("DELETE", "/api/admin/stations/REC_1191", { env, token })).status, 404);

  const audit = await adminCall("GET", "/api/admin/audit", { env, token });
  assert.deepEqual(audit.body.entries.map((e) => e.action), ["delete", "update", "create"]);
  assert.equal(audit.body.entries[1].actor, "admin@exemplo.com");
  assert.deepEqual(audit.body.entries[1].details.name, { de: "Centro Recife", para: "Recife Centro" });
});

test("CRUD de avisos guarda o texto literalmente (sem injeção de SQL)", async () => {
  const db = FakeD1.withMigrations();
  const env = accessEnv(db);
  const token = await signToken(goodClaims());
  const evil = "'); DROP TABLE notices; --";

  const created = await adminCall("POST", "/api/admin/notices", { env, token, body: { title: evil, message: "<img src=x onerror=alert(1)>", level: "critical" } });
  assert.equal(created.status, 201);
  assert.equal(created.body.notice.title, evil);

  const list = await adminCall("GET", "/api/admin/notices", { env, token });
  assert.equal(list.body.notices.length, 1);
  assert.equal(list.body.notices[0].message, "<img src=x onerror=alert(1)>");

  // Período inválido considerando o que já está salvo
  const id = created.body.notice.id;
  await adminCall("PUT", `/api/admin/notices/${id}`, { env, token, body: { ends_at: "2026-12-25T00:00:00Z" } });
  const badRange = await adminCall("PUT", `/api/admin/notices/${id}`, { env, token, body: { starts_at: "2026-12-30T00:00:00Z" } });
  assert.equal(badRange.status, 400);

  assert.equal((await adminCall("PUT", "/api/admin/notices/abc", { env, token, body: { title: "Abc" } })).status, 404);
  assert.equal((await adminCall("DELETE", `/api/admin/notices/${id}`, { env, token })).status, 200);
  const audit = await adminCall("GET", "/api/admin/audit?limit=99999", { env, token });
  assert.deepEqual(audit.body.entries.map((e) => [e.action, e.entity_id]), [["delete", String(id)], ["update", String(id)], ["create", String(id)]]);
});

test("avisos públicos respeitam ativo e período", async () => {
  const db = FakeD1.withMigrations();
  const repo = new AdminRepository(db, { now });
  await repo.createNotice(validateNotice({ title: "Agora", message: "visível", level: "info" }), "a@b.com");
  await repo.createNotice(validateNotice({ title: "Desligado", message: "oculto", level: "info", active: false }), "a@b.com");
  await repo.createNotice(validateNotice({ title: "Futuro", message: "oculto", level: "info", starts_at: "2027-01-01T00:00:00Z" }), "a@b.com");
  await repo.createNotice(validateNotice({ title: "Passado", message: "oculto", level: "info", ends_at: "2026-12-01T00:00:00Z" }), "a@b.com");
  await repo.createNotice(validateNotice({ title: "Crítico", message: "primeiro", level: "critical" }), "a@b.com");
  const live = await new StationCatalog({ now }).listNotices({ DB: db });
  assert.deepEqual(live.map((n) => n.title), ["Crítico", "Agora"]);
  assert.ok(!("active" in live[0]) && !("created_at" in live[0]));
});

test("página do painel sai com CSP rígida e sem cache, só depois do login", async () => {
  const env = { ...accessEnv(FakeD1.withMigrations()), ASSETS: { fetch: () => new Response("<html>", { headers: { "Content-Type": "text/html" } }) } };
  const response = await handleAdminRequest(
    new Request(`${ADMIN}/`, { headers: { "Cf-Access-Jwt-Assertion": await signToken(goodClaims()) } }),
    env,
    { now, keyStore: testKeyStore() }
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Security-Policy"), /default-src 'none'; script-src 'self'/);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.equal((await handleAdminRequest(new Request(`${ADMIN}/`), env, { now, keyStore: testKeyStore() })).status, 401);
});

// --- Site público -----------------------------------------------------------------

test("site público: estações ativas do banco, com lista embutida de reserva", async () => {
  const db = FakeD1.withMigrations();
  const repo = new AdminRepository(db, { now });
  await repo.updateStation("SP_12045", { enabled: false }, "a@b.com");
  // Linha gravada por fora com link inseguro: o servidor não usa
  db.db.prepare("INSERT INTO atc_stations VALUES ('BAD_1','XX','Ruim','','120.000','https://127.0.0.1/x',1,1,'t','t')").run();

  const stations = await new StationCatalog({ now }).listStations({ DB: db });
  assert.equal(stations.length, 7);
  assert.ok(!stations.some((s) => s.id === "SP_12045" || s.id === "BAD_1"));
  assert.deepEqual(Object.keys(stations[0]).sort(), ["description", "freq", "id", "name", "region", "stream_url"]);

  assert.equal(await new StationCatalog().listStations({}), DEFAULT_STATIONS);
  const empty = new FakeD1(); // banco sem tabelas: erro vira lista embutida
  assert.equal(await new StationCatalog().listStations({ DB: empty }), DEFAULT_STATIONS);
  assert.deepEqual(await new StationCatalog().listNotices({ DB: empty }), []);
});

test("site público não tem rotas de escrita do painel", async () => {
  for (const method of ["POST", "PUT", "DELETE"]) {
    const response = await handleRequest(new Request(`https://x/api/admin/stations`, { method }), {});
    assert.equal(response.status, 404);
  }
  const notices = await handleRequest(new Request("https://x/api/notices"), {});
  assert.deepEqual(await notices.json(), { ok: true, notices: [] });
  const stations = await handleRequest(new Request("https://x/api/atc-stations"), {});
  assert.equal((await stations.json()).stations.length, DEFAULT_STATIONS.length);
});
