import assert from "node:assert/strict";
import { test } from "node:test";

import { monitorArea, parseMetarStations, toIcao } from "../src/domain/airports.js";
import { KeyedTtlCache } from "../src/infra/cache.js";
import { UpstreamError } from "../src/infra/http.js";
import { RateLimiter, StreamSlots } from "../src/infra/limits.js";
import { normalizeAdsbV2, normalizeFr24 } from "../src/services/adsb-normalizers.js";
import { AdsbService, mergeAircraft } from "../src/services/adsb-service.js";
import { safeAudioContentType } from "../src/services/atc-service.js";
import { sanitizePlanes } from "../src/services/route-service.js";
import { handleRequest } from "../src/index.js";

test("área monitorada: Brasília mantém o retângulo original; base desconhecida volta para SBBR", () => {
  assert.deepEqual(monitorArea("sbbr").bounds, { latMin: -21.5, latMax: -9.5, lonMin: -54.5, lonMax: -42 });
  assert.equal(monitorArea("XXXX").icao, "SBBR");
  assert.equal(monitorArea("").icao, "SBBR");
  const gru = monitorArea("SBGR");
  assert.equal(gru.icao, "SBGR");
  assert.equal(gru.radiusNm, 250);
  assert.ok(gru.bounds.latMin < gru.lat && gru.lat < gru.bounds.latMax);
});

test("estações METAR: ids validados, no máximo 8, e scope=br acrescenta as principais", () => {
  assert.deepEqual(parseMetarStations("sbgr, SBSP,sbgr,xx,SB1R"), ["SBGR", "SBSP"]);
  assert.deepEqual(parseMetarStations(""), ["SBBR", "SBGO", "SBCF", "SBUL", "SBPJ"]);
  assert.equal(parseMetarStations("A1,B2,SBAA,SBAB,SBAC,SBAD,SBAE,SBAF,SBAG,SBAH,SBAI").length, 8);
  const br = parseMetarStations("SBKG", "br");
  assert.equal(br[0], "SBKG");
  assert.ok(br.includes("SBBR") && br.includes("SBGR"));
  assert.equal(new Set(br).size, br.length);
});

test("IATA -> ICAO", () => {
  assert.equal(toIcao("bsb"), "SBBR");
  assert.equal(toIcao("PLU"), "SBBH");
  assert.equal(toIcao("MIA"), "KMIA");
  assert.equal(toIcao("ZZZ"), "ZZZ");
  assert.equal(toIcao("SBGR"), "SBGR");
  assert.equal(toIcao(""), null);
});

test("FR24: lista posicional vira aeronave com rota em ICAO", () => {
  const row = ["e49406", -15.9, -47.8, 271, 4500, 160, "2214", "F-SBBR1", "A320", "PR-MYX", 0, "GIG", "BSB", "LA3534", 0, -768, "TAM3534", "", "LAN"];
  const [ac] = normalizeFr24({ full_count: 1, version: 4, abc123: row });
  assert.equal(ac.flight, "TAM3534");
  assert.equal(ac.origin, "SBGL");
  assert.equal(ac.destination, "SBBR");
  assert.equal(ac.alt_baro, 4500);
  assert.equal(ac.baro_rate, -768);
  assert.equal(ac.r, "PR-MYX");
  const ground = normalizeFr24({ x: [...row.slice(0, 14), 1, ...row.slice(15)] })[0];
  assert.equal(ground.alt_baro, "ground");
});

test("v2: usa geom_rate quando falta baro_rate e ignora quem não tem posição", () => {
  const out = normalizeAdsbV2({ aircraft: [{ hex: "ABC", flight: " gol1 ", lat: 1, lon: 2, geom_rate: 512 }, { hex: "x" }] }, "ADSB.fi");
  assert.equal(out.length, 1);
  assert.equal(out[0].hex, "abc");
  assert.equal(out[0].flight, "GOL1");
  assert.equal(out[0].baro_rate, 512);
});

test("mesclagem: telemetria da fonte seguinte vence; metadados vazios não apagam", () => {
  const fr24 = [{ hex: "a1", flight: "TAM1", lat: 1, lon: 1, origin: "SBGL", destination: "SBBR", source: "FR24", t: "A320" }];
  const fi = [{ hex: "a1", flight: "", lat: 2, lon: 2, origin: null, destination: null, source: "ADSB.fi", t: null }];
  const [m] = mergeAircraft([fr24, fi]);
  assert.equal(m.lat, 2);
  assert.equal(m.source, "ADSB.fi");
  assert.equal(m.flight, "TAM1");
  assert.equal(m.destination, "SBBR");
});

test("fonte que responde 429 entra em pausa e as outras seguem", async () => {
  let lolCalls = 0;
  const sources = [
    { name: "FR24", url: () => "fr24", normalize: () => [{ hex: "a", flight: "X", lat: 1, lon: 1, source: "FR24" }] },
    { name: "ADSB.lol", url: () => "lol", normalize: (p) => p }
  ];
  const fetcher = async (url) => {
    if (url === "lol") {
      lolCalls += 1;
      throw new UpstreamError(429, 120);
    }
    return {};
  };
  const svc = new AdsbService({ sources, fetcher, cacheTtlMs: 0 });
  const first = await svc.listAircraft("SBBR");
  const second = await svc.listAircraft("SBBR");
  assert.equal(first.source, "FR24");
  assert.deepEqual(second.errors, ["ADSB.lol: limite diário atingido"]);
  assert.equal(lolCalls, 1);
});

test("sem nenhuma fonte, devolve fallback para o cliente", async () => {
  const sources = [{ name: "FR24", url: () => "u", normalize: (p) => p }];
  const svc = new AdsbService({ sources, fetcher: async () => { throw new Error("rede"); }, cacheTtlMs: 0 });
  const out = await svc.listAircraft("SBBR");
  assert.equal(out.ok, false);
  assert.equal(out.fallback_client, true);
});

test("cache: pedidos simultâneos compartilham a mesma busca e só guarda payload ok", async () => {
  let calls = 0;
  const cache = new KeyedTtlCache(1000, { shouldStore: (v) => v.ok });
  const producer = async () => { calls += 1; return { ok: true }; };
  await Promise.all([cache.getOrCompute("k", producer), cache.getOrCompute("k", producer)]);
  await cache.getOrCompute("k", producer);
  assert.equal(calls, 1);
  await cache.getOrCompute("bad", async () => { calls += 1; return { ok: false }; });
  await cache.getOrCompute("bad", async () => { calls += 1; return { ok: false }; });
  assert.equal(calls, 3);
});

test("limites: taxa por IP e streams por IP", () => {
  let t = 0;
  const rl = new RateLimiter(2, 1000, 10, () => t);
  assert.equal(rl.isLimited("ip"), false);
  assert.equal(rl.isLimited("ip"), false);
  assert.equal(rl.isLimited("ip"), true);
  t = 1500;
  assert.equal(rl.isLimited("ip"), false);
  const slots = new StreamSlots(1);
  assert.equal(slots.acquire("a"), true);
  assert.equal(slots.acquire("a"), false);
  slots.release("a");
  assert.equal(slots.acquire("a"), true);
});

test("rotas: valida callsign e coordenadas", () => {
  const planes = sanitizePlanes([
    { callsign: "tam3534", lat: -15, lng: -47 },
    { callsign: "bad callsign", lat: 0, lng: 0 },
    { callsign: "GOL1", lat: 91, lng: 0 },
    { callsign: "AZU1", lat: true, lng: 0 },
    null
  ]);
  assert.deepEqual(planes, [{ callsign: "TAM3534", lat: -15, lng: -47 }]);
});

test("áudio: só repassa Content-Type de áudio", () => {
  assert.equal(safeAudioContentType("audio/aacp"), "audio/aacp");
  assert.equal(safeAudioContentType("text/html"), "audio/mpeg");
  assert.equal(safeAudioContentType(null), "audio/mpeg");
});

test("roteador: health, 404 da API, POST sem JSON e OPTIONS", async () => {
  const health = await handleRequest(new Request("https://x/api/health"));
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true);
  assert.equal(health.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal((await handleRequest(new Request("https://x/api/nada"))).status, 404);
  const post = await handleRequest(new Request("https://x/api/routes", { method: "POST", body: "x" }));
  assert.equal(post.status, 415);
  const big = await handleRequest(new Request("https://x/api/routes", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "x".repeat(40000)
  }));
  assert.equal(big.status, 413);
  assert.equal((await handleRequest(new Request("https://x/api/routes", { method: "OPTIONS" }))).status, 204);
  const empty = await handleRequest(new Request("https://x/api/routes", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planes: [] })
  }));
  assert.deepEqual(await empty.json(), { ok: true, routes: [] });
  const apk = await handleRequest(new Request("https://x/Flight-on-time.apk"));
  assert.equal(apk.status, 302);
});
