#!/usr/bin/env python3
"""Gera o catálogo de aeroportos brasileiros usado pelo app (web, servidor e Android).

Fonte: OurAirports (https://ourairports.com/data/, domínio público).

Uso:
    python3 tools/build_airport_catalog.py <pasta com airports.csv, runways.csv e stationinfo.json>

``stationinfo.json`` é a lista de estações da aviationweather.gov:
    https://aviationweather.gov/api/data/stationinfo?bbox=-34,-74,6,-34&format=json
Dela sai a faixa "METAR AO VIVO": as principais bases do Brasil (aeroportos de
grande porte + todas as capitais) que publicam METAR.

Entram os aeroportos do Brasil com voos regulares (``scheduled_service = yes``).
Para cada pista:
  - com as duas cabeceiras medidas, o rumo verdadeiro vem das coordenadas e a
    pista é desenhada no mapa;
  - sem coordenadas, o rumo vem de ``le_heading_degT``; sem ele, do número da
    pista (rumo magnético) corrigido pela declinação magnética estimada a partir
    dos aeroportos vizinhos que têm os dois dados.

Arquivos gerados (não editar à mão):
  js/config/airport-catalog.js
  backend/domain/airport_catalog.py
  android/.../config/AirportCatalog.kt
"""

from __future__ import annotations

import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JS_OUT = ROOT / "js/config/airport-catalog.js"
PY_OUT = ROOT / "backend/domain/airport_catalog.py"
KT_OUT = ROOT / "android/app/src/main/java/br/com/bsbalternados/radar/config/AirportCatalog.kt"

AIRPORT_TYPES = {"large_airport": "large", "medium_airport": "medium", "small_airport": "small"}
MIN_RUNWAY_FT = 2000
DECLINATION_NEIGHBORS = 6
# Aeroporto principal de cada capital: com os de grande porte, formam a faixa METAR
CAPITAL_AIRPORTS = {
    "AC": "SBRB", "AL": "SBMO", "AM": "SBEG", "AP": "SBMQ", "BA": "SBSV", "CE": "SBFZ", "DF": "SBBR",
    "ES": "SBVT", "GO": "SBGO", "MA": "SBSL", "MG": "SBCF", "MS": "SBCG", "MT": "SBCY", "PA": "SBBE",
    "PB": "SBJP", "PE": "SBRF", "PI": "SBTE", "PR": "SBCT", "RJ": "SBGL", "RN": "SBSG", "RO": "SBPV",
    "RR": "SBBV", "RS": "SBPA", "SC": "SBFL", "SE": "SBAR", "SP": "SBGR", "TO": "SBPJ",
}
HEADER = "Gerado por tools/build_airport_catalog.py a partir do OurAirports (domínio público). Não editar à mão."


def num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def ident_heading(ident):
    """Rumo magnético aproximado pelo número da pista ("11L" -> 110)."""
    digits = "".join(ch for ch in (ident or "") if ch.isdigit())
    return int(digits) * 10 if digits else None


def bearing(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


def distance_nm(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 3440.065 * 2 * math.asin(math.sqrt(a))


def signed_diff(a, b):
    return ((a - b + 540) % 360) - 180


def load(folder: Path):
    airports = list(csv.DictReader(open(folder / "airports.csv", encoding="utf-8")))
    runways = defaultdict(list)
    for row in csv.DictReader(open(folder / "runways.csv", encoding="utf-8")):
        if row["closed"] != "1" and (num(row["length_ft"]) or 0) >= MIN_RUNWAY_FT:
            runways[row["airport_ident"]].append(row)
    selected = [
        a for a in airports
        if a["iso_country"] == "BR" and a["scheduled_service"] == "yes"
        and a["type"] in AIRPORT_TYPES and len(a["ident"]) == 4 and a["ident"].isalpha()
        and runways[a["ident"]]
    ]
    return selected, runways


def true_heading_from_data(row):
    lat1, lon1, lat2, lon2 = (num(row[k]) for k in ("le_latitude_deg", "le_longitude_deg", "he_latitude_deg", "he_longitude_deg"))
    if None not in (lat1, lon1, lat2, lon2):
        return bearing(lat1, lon1, lat2, lon2), (lat1, lon1, lat2, lon2)
    hdg = num(row["le_heading_degT"])
    return (hdg % 360 if hdg is not None else None), None


def declination_samples(airports, runways):
    samples = []
    for a in airports:
        for row in runways[a["ident"]]:
            magnetic = ident_heading(row["le_ident"])
            true, _ = true_heading_from_data(row)
            if magnetic is not None and true is not None:
                decl = signed_diff(true, magnetic)
                if abs(decl) < 35:
                    samples.append((num(a["latitude_deg"]), num(a["longitude_deg"]), decl))
    return samples


def estimate_declination(lat, lon, samples):
    nearest = sorted(samples, key=lambda s: distance_nm(lat, lon, s[0], s[1]))[:DECLINATION_NEIGHBORS]
    weights = [1 / max(distance_nm(lat, lon, s[0], s[1]), 1.0) for s in nearest]
    return sum(w * s[2] for w, s in zip(weights, nearest)) / sum(weights)


def build(folder: Path):
    airports, runways = load(folder)
    samples = declination_samples(airports, runways)
    catalog = []
    for a in airports:
        lat, lon = num(a["latitude_deg"]), num(a["longitude_deg"])
        entries = []
        for row in runways[a["ident"]]:
            true, coords = true_heading_from_data(row)
            source = "coords" if coords else "true"
            if true is None:
                magnetic = ident_heading(row["le_ident"])
                if magnetic is None:
                    continue
                true = (magnetic + estimate_declination(lat, lon, samples)) % 360
                source = "estimated"
            entry = {"ends": [row["le_ident"] or "?", row["he_ident"] or "?"], "hdg": round(true, 1), "src": source}
            if coords:
                entry.update({"lat1": round(coords[0], 5), "lon1": round(coords[1], 5), "lat2": round(coords[2], 5), "lon2": round(coords[3], 5)})
            entries.append(entry)
        if not entries:
            continue
        catalog.append({
            "icao": a["ident"],
            "iata": a["iata_code"] or "",
            "name": a["name"],
            "city": a["municipality"] or a["name"],
            "uf": (a["iso_region"] or "BR-").split("-")[-1],
            "size": AIRPORT_TYPES[a["type"]],
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "elevFt": int(num(a["elevation_ft"]) or 0),
            "runways": entries,
        })
    order = {"large": 0, "medium": 1, "small": 2}
    catalog.sort(key=lambda x: (order[x["size"]], x["city"]))
    return catalog


def load_metar_stations(folder: Path, catalog):
    """Principais bases (grande porte + capitais) que publicam METAR, em ordem alfabética."""
    stations = json.load(open(folder / "stationinfo.json", encoding="utf-8"))
    reporting = {
        st["icaoId"] for st in stations
        if st.get("country") == "BR" and "METAR" in (st.get("siteType") or []) and st.get("icaoId")
    }
    main = {apt["icao"] for apt in catalog if apt["size"] == "large"} | set(CAPITAL_AIRPORTS.values())
    return sorted(main & reporting)


def write_js(catalog, metar_stations):
    lines = [f"/** {HEADER} */", "", "export const AIRPORT_CATALOG = Object.freeze(["]
    for apt in catalog:
        lines.append(f"  {json.dumps(apt, ensure_ascii=False)},")
    lines[-1] = lines[-1].rstrip(",")
    lines += ["]);", ""]
    lines += ["/** Principais bases do Brasil (grande porte + capitais) que publicam METAR. */",
              f"export const MAIN_METAR_STATIONS = Object.freeze({json.dumps(metar_stations)});", ""]
    JS_OUT.write_text("\n".join(lines), encoding="utf-8")


def write_py(catalog, metar_stations):
    rows = "\n".join(f'    "{a["icao"]}": ({a["lat"]}, {a["lon"]}, "{a["iata"]}"),' for a in catalog)
    PY_OUT.write_text(
        f'"""{HEADER}"""\n\n'
        "from typing import Mapping, Tuple\n\n"
        "# ICAO -> (latitude, longitude, IATA)\n"
        f"AIRPORT_CATALOG: Mapping[str, Tuple[float, float, str]] = {{\n{rows}\n}}\n\n"
        "# Principais bases do Brasil (grande porte + capitais) que publicam METAR\n"
        f"MAIN_METAR_STATIONS: Tuple[str, ...] = {tuple(metar_stations)!r}\n",
        encoding="utf-8",
    )


def write_kt(catalog, metar_stations):
    kt_stations = ", ".join(f'"{code}"' for code in metar_stations)
    rows = ",\n".join(f'        CatalogAirport("{a["icao"]}", "{a["iata"]}", {a["lat"]}, {a["lon"]})' for a in catalog)
    KT_OUT.write_text(
        "package br.com.bsbalternados.radar.config\n\n"
        f"// {HEADER}\n\n"
        "data class CatalogAirport(val icao: String, val iata: String, val lat: Double, val lon: Double)\n\n"
        "object AirportCatalog {\n"
        f"    val ALL: List<CatalogAirport> = listOf(\n{rows}\n    )\n\n"
        "    private val BY_ICAO: Map<String, CatalogAirport> = ALL.associateBy { it.icao }\n\n"
        "    fun find(icao: String?): CatalogAirport? = BY_ICAO[icao?.trim()?.uppercase()]\n\n"
        "    /** Principais bases do Brasil (grande porte + capitais) que publicam METAR. */\n"
        f"    val MAIN_METAR_STATIONS: List<String> = listOf({kt_stations})\n"
        "}\n",
        encoding="utf-8",
    )


def main(argv):
    if len(argv) != 2:
        sys.exit(__doc__)
    folder = Path(argv[1])
    catalog = build(folder)
    metar_stations = load_metar_stations(folder, catalog)
    write_js(catalog, metar_stations)
    write_py(catalog, metar_stations)
    write_kt(catalog, metar_stations)
    by_src = defaultdict(int)
    for apt in catalog:
        for rwy in apt["runways"]:
            by_src[rwy["src"]] += 1
    print(f"{len(catalog)} aeroportos; pistas por origem do rumo: {dict(by_src)}; {len(metar_stations)} estações METAR")


if __name__ == "__main__":
    main(sys.argv)
