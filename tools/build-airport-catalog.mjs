#!/usr/bin/env node
/**
 * Gera o catálogo de aeroportos brasileiros usado pelo app (Web App, servidor e Android).
 *
 * Fonte: OurAirports (https://ourairports.com/data/, domínio público).
 *
 * Uso:
 *   npm run catalog -- <pasta com airports.csv, runways.csv e stationinfo.json>
 *
 * `stationinfo.json` é a lista de estações da aviationweather.gov:
 *   https://aviationweather.gov/api/data/stationinfo?bbox=-34,-74,6,-34&format=json
 * Dela sai a faixa "METAR AO VIVO": as principais bases do Brasil (aeroportos de
 * grande porte + todas as capitais) que publicam METAR.
 *
 * Entram os aeroportos do Brasil com voos regulares (scheduled_service = yes).
 * Para cada pista:
 *   - com as duas cabeceiras medidas, o rumo verdadeiro vem das coordenadas e a
 *     pista é desenhada no mapa;
 *   - sem coordenadas, o rumo vem de le_heading_degT; sem ele, do número da pista
 *     (rumo magnético) corrigido pela declinação magnética estimada a partir dos
 *     aeroportos vizinhos que têm os dois dados.
 *
 * Arquivos gerados (não editar à mão):
 *   public/js/config/airport-catalog.js
 *   android/.../config/AirportCatalog.kt
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const JS_OUT = join(ROOT, "public/js/config/airport-catalog.js");
const KT_OUT = join(ROOT, "android/app/src/main/java/br/com/bsbalternados/radar/config/AirportCatalog.kt");

const AIRPORT_TYPES = { large_airport: "large", medium_airport: "medium", small_airport: "small" };
const SIZE_ORDER = { large: 0, medium: 1, small: 2 };
const MIN_RUNWAY_FT = 2000;
const DECLINATION_NEIGHBORS = 6;
/** Aeroporto principal de cada capital: com os de grande porte, formam a faixa METAR. */
const CAPITAL_AIRPORTS = {
  AC: "SBRB", AL: "SBMO", AM: "SBEG", AP: "SBMQ", BA: "SBSV", CE: "SBFZ", DF: "SBBR",
  ES: "SBVT", GO: "SBGO", MA: "SBSL", MG: "SBCF", MS: "SBCG", MT: "SBCY", PA: "SBBE",
  PB: "SBJP", PE: "SBRF", PI: "SBTE", PR: "SBCT", RJ: "SBGL", RN: "SBSG", RO: "SBPV",
  RR: "SBBV", RS: "SBPA", SC: "SBFL", SE: "SBAR", SP: "SBGR", TO: "SBPJ"
};
const HEADER = "Gerado por tools/build-airport-catalog.mjs a partir do OurAirports (domínio público). Não editar à mão.";

// --- CSV (RFC 4180: campos entre aspas podem ter vírgulas e aspas dobradas) --
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
}

// --- Geometria -----------------------------------------------------------------
const num = (value) => (value === "" || value == null || Number.isNaN(Number(value)) ? null : Number(value));
const rad = (deg) => (deg * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const mod = (a, n) => ((a % n) + n) % n;
const round = (value, digits) => Number(value.toFixed(digits));

/** Rumo magnético aproximado pelo número da pista ("11L" -> 110). */
function identHeading(ident) {
  const digits = String(ident || "").replace(/\D/g, "");
  return digits ? Number(digits) * 10 : null;
}

function bearing(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dl = rad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return mod(deg(Math.atan2(y, x)) + 360, 360);
}

function distanceNm(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 3440.065 * 2 * Math.asin(Math.sqrt(a));
}

const signedDiff = (a, b) => mod(a - b + 540, 360) - 180;

// --- Leitura -------------------------------------------------------------------
function load(folder) {
  const airports = parseCsv(readFileSync(join(folder, "airports.csv"), "utf8"));
  const runways = new Map();
  for (const row of parseCsv(readFileSync(join(folder, "runways.csv"), "utf8"))) {
    if (row.closed !== "1" && (num(row.length_ft) || 0) >= MIN_RUNWAY_FT) {
      if (!runways.has(row.airport_ident)) runways.set(row.airport_ident, []);
      runways.get(row.airport_ident).push(row);
    }
  }
  const selected = airports.filter(
    (a) =>
      a.iso_country === "BR" && a.scheduled_service === "yes" && a.type in AIRPORT_TYPES &&
      /^[A-Za-z]{4}$/.test(a.ident) && runways.get(a.ident)?.length
  );
  return { airports: selected, runways };
}

function trueHeadingFromData(row) {
  const coords = ["le_latitude_deg", "le_longitude_deg", "he_latitude_deg", "he_longitude_deg"].map((k) => num(row[k]));
  if (coords.every((v) => v !== null)) return { hdg: bearing(...coords), coords };
  const hdg = num(row.le_heading_degT);
  return { hdg: hdg !== null ? mod(hdg, 360) : null, coords: null };
}

function declinationSamples(airports, runways) {
  const samples = [];
  for (const a of airports) {
    for (const row of runways.get(a.ident)) {
      const magnetic = identHeading(row.le_ident);
      const { hdg } = trueHeadingFromData(row);
      if (magnetic !== null && hdg !== null) {
        const decl = signedDiff(hdg, magnetic);
        if (Math.abs(decl) < 35) samples.push([num(a.latitude_deg), num(a.longitude_deg), decl]);
      }
    }
  }
  return samples;
}

function estimateDeclination(lat, lon, samples) {
  const nearest = [...samples]
    .sort((s1, s2) => distanceNm(lat, lon, s1[0], s1[1]) - distanceNm(lat, lon, s2[0], s2[1]))
    .slice(0, DECLINATION_NEIGHBORS);
  const weights = nearest.map((s) => 1 / Math.max(distanceNm(lat, lon, s[0], s[1]), 1));
  return nearest.reduce((sum, s, i) => sum + weights[i] * s[2], 0) / weights.reduce((a, b) => a + b, 0);
}

function build(folder) {
  const { airports, runways } = load(folder);
  const samples = declinationSamples(airports, runways);
  const catalog = [];
  for (const a of airports) {
    const lat = num(a.latitude_deg);
    const lon = num(a.longitude_deg);
    const entries = [];
    for (const row of runways.get(a.ident)) {
      let { hdg, coords } = trueHeadingFromData(row);
      let src = coords ? "coords" : "true";
      if (hdg === null) {
        const magnetic = identHeading(row.le_ident);
        if (magnetic === null) continue;
        hdg = mod(magnetic + estimateDeclination(lat, lon, samples), 360);
        src = "estimated";
      }
      const entry = { ends: [row.le_ident || "?", row.he_ident || "?"], hdg: float(round(hdg, 1)), src };
      if (coords) {
        const [lat1, lon1, lat2, lon2] = coords.map((v) => float(round(v, 5)));
        Object.assign(entry, { lat1, lon1, lat2, lon2 });
      }
      entries.push(entry);
    }
    if (!entries.length) continue;
    catalog.push({
      icao: a.ident,
      iata: a.iata_code || "",
      name: a.name,
      city: a.municipality || a.name,
      uf: (a.iso_region || "BR-").split("-").pop(),
      size: AIRPORT_TYPES[a.type],
      lat: float(round(lat, 5)),
      lon: float(round(lon, 5)),
      elevFt: Math.trunc(num(a.elevation_ft) || 0),
      runways: entries
    });
  }
  catalog.sort((x, y) => SIZE_ORDER[x.size] - SIZE_ORDER[y.size] || (x.city < y.city ? -1 : x.city > y.city ? 1 : 0));
  return catalog;
}

function loadMetarStations(folder, catalog) {
  const stations = JSON.parse(readFileSync(join(folder, "stationinfo.json"), "utf8"));
  const reporting = new Set(
    stations.filter((st) => st.country === "BR" && (st.siteType || []).includes("METAR") && st.icaoId).map((st) => st.icaoId)
  );
  const main = new Set([...catalog.filter((apt) => apt.size === "large").map((apt) => apt.icao), ...Object.values(CAPITAL_AIRPORTS)]);
  return [...main].filter((code) => reporting.has(code)).sort();
}

// --- Saída ---------------------------------------------------------------------
/** Número decimal: sempre escrito com casa decimal (139.0), como no catálogo original. */
class Float {
  constructor(value) { this.value = value; }
  toString() { return Number.isInteger(this.value) ? `${this.value}.0` : String(this.value); }
}
const float = (value) => new Float(value);

/** JSON numa linha, com ", " e ": " entre os itens (formato estável para diffs). */
function dumpJson(value) {
  if (value instanceof Float) return value.toString();
  if (Array.isArray(value)) return `[${value.map(dumpJson).join(", ")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}: ${dumpJson(v)}`).join(", ")}}`;
  return JSON.stringify(value);
}

function writeJs(catalog, metarStations) {
  const lines = [`/** ${HEADER} */`, "", "export const AIRPORT_CATALOG = Object.freeze(["];
  lines.push(...catalog.map((apt, i) => `  ${dumpJson(apt)}${i < catalog.length - 1 ? "," : ""}`));
  lines.push("]);", "");
  lines.push("/** Principais bases do Brasil (grande porte + capitais) que publicam METAR. */");
  lines.push(`export const MAIN_METAR_STATIONS = Object.freeze(${dumpJson(metarStations)});`, "");
  writeFileSync(JS_OUT, lines.join("\n"), "utf8");
}

function writeKt(catalog, metarStations) {
  const rows = catalog.map((a) => `        CatalogAirport("${a.icao}", "${a.iata}", ${a.lat}, ${a.lon})`).join(",\n");
  writeFileSync(
    KT_OUT,
    "package br.com.bsbalternados.radar.config\n\n" +
      `// ${HEADER}\n\n` +
      "data class CatalogAirport(val icao: String, val iata: String, val lat: Double, val lon: Double)\n\n" +
      "object AirportCatalog {\n" +
      `    val ALL: List<CatalogAirport> = listOf(\n${rows}\n    )\n\n` +
      "    private val BY_ICAO: Map<String, CatalogAirport> = ALL.associateBy { it.icao }\n\n" +
      "    fun find(icao: String?): CatalogAirport? = BY_ICAO[icao?.trim()?.uppercase()]\n\n" +
      "    /** Principais bases do Brasil (grande porte + capitais) que publicam METAR. */\n" +
      `    val MAIN_METAR_STATIONS: List<String> = listOf(${metarStations.map((c) => `"${c}"`).join(", ")})\n` +
      "}\n",
    "utf8"
  );
}

function main([folder]) {
  if (!folder) {
    console.error("Uso: npm run catalog -- <pasta com airports.csv, runways.csv e stationinfo.json>");
    process.exit(1);
  }
  const catalog = build(folder);
  const metarStations = loadMetarStations(folder, catalog);
  writeJs(catalog, metarStations);
  writeKt(catalog, metarStations);
  const bySrc = {};
  for (const apt of catalog) for (const rwy of apt.runways) bySrc[rwy.src] = (bySrc[rwy.src] || 0) + 1;
  console.log(`${catalog.length} aeroportos; pistas por origem do rumo: ${JSON.stringify(bySrc)}; ${metarStations.length} estações METAR`);
}

main(process.argv.slice(2));
