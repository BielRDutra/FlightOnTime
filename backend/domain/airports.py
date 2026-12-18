"""Aeroportos de referência: área monitorada por base, estações METAR e IATA -> ICAO."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Mapping, Optional, Tuple

from backend.domain.airport_catalog import AIRPORT_CATALOG, MAIN_METAR_STATIONS

DEFAULT_BASE = "SBBR"
MONITOR_RADIUS_NM = 250
_NM_PER_DEGREE = 60.0


@dataclass(frozen=True)
class MonitorArea:
    """Área monitorada ao redor de uma base: centro, raio e retângulo equivalente."""

    icao: str
    lat: float
    lon: float
    radius_nm: int
    # (lat_min, lat_max, lon_min, lon_max)
    bounds: Tuple[float, float, float, float]


def _area_around(icao: str, lat: float, lon: float) -> MonitorArea:
    lat_span = MONITOR_RADIUS_NM / _NM_PER_DEGREE
    lon_span = lat_span / math.cos(math.radians(lat))
    bounds = (round(lat - lat_span, 2), round(lat + lat_span, 2), round(lon - lon_span, 2), round(lon + lon_span, 2))
    return MonitorArea(icao, lat, lon, MONITOR_RADIUS_NM, bounds)


# Brasília mantém o centro e o retângulo usados desde a primeira versão.
_BRASILIA = MonitorArea(DEFAULT_BASE, -15.8711, -47.9186, MONITOR_RADIUS_NM, (-21.5, -9.5, -54.5, -42.0))


def monitor_area(icao: object) -> MonitorArea:
    """Área da base pedida; código desconhecido ou vazio volta para Brasília."""
    code = str(icao or "").strip().upper()
    entry = AIRPORT_CATALOG.get(code)
    if code == DEFAULT_BASE or not entry:
        return _BRASILIA
    lat, lon, _iata = entry
    return _area_around(code, lat, lon)


# SBBR e seus alternados principais (Goiânia, Confins, Uberlândia, Palmas)
METAR_AIRPORTS: Tuple[str, ...] = ("SBBR", "SBGO", "SBCF", "SBUL", "SBPJ")
MAX_METAR_STATIONS = 8
_ICAO_RE = re.compile(r"^[A-Z]{4}$")


METAR_SCOPE_BRAZIL = "br"


def parse_metar_stations(raw: object, scope: object = "") -> Tuple[str, ...]:
    """Estações pedidas em ``ids=SBGR,SBSP`` e, com ``scope=br``, as principais bases do Brasil.

    Em ``ids`` entram só códigos ICAO, sem repetir, no máximo 8 (base e vizinhos).
    Sem nenhuma estação válida, volta para as de Brasília.
    """
    requested = _parse_ids(raw)
    if str(scope or "").strip().lower() == METAR_SCOPE_BRAZIL:
        return requested + tuple(code for code in MAIN_METAR_STATIONS if code not in requested)
    return requested or METAR_AIRPORTS


def _parse_ids(raw: object) -> Tuple[str, ...]:
    codes = []
    for part in str(raw or "").upper().split(","):
        code = part.strip()
        if _ICAO_RE.match(code) and code not in codes:
            codes.append(code)
    return tuple(codes[:MAX_METAR_STATIONS])

# Mapeamento IATA -> ICAO para aeroportos que operam na região de Brasília
IATA_TO_ICAO: Mapping[str, str] = {
    "BSB": "SBBR", "GYN": "SBGO", "CNF": "SBCF", "PLU": "SBBH", "UDI": "SBUL",
    "PMW": "SBPJ", "GRU": "SBGR", "CGH": "SBSP", "VCP": "SBKP", "SDU": "SBRJ",
    "GIG": "SBGL", "SSA": "SBSV", "REC": "SBRF", "FOR": "SBFZ", "BEL": "SBBE",
    "MAO": "SBEG", "BVB": "SBBV", "CWB": "SBCT", "POA": "SBPA", "FLN": "SBFL",
    "CGB": "SBCY", "CGR": "SBCG", "RAO": "SBRP", "SJP": "SBSR", "BPS": "SBPS",
    "IOS": "SBIL", "VDC": "SBVC", "MCZ": "SBMO", "AJU": "SBAR", "NAT": "SBSG",
    "JPA": "SBJP", "THE": "SBTE", "SLZ": "SBSL", "IMP": "SBIZ", "MAB": "SBMA",
    "STM": "SBSN", "PVH": "SBPV", "RBR": "SBRB", "MCP": "SBMQ", "JDO": "SBJU",
    "PNZ": "SBPL", "BRA": "SNBR", "AUX": "SWGN", "ROO": "SWRD", "OPS": "SWSI",
    "ATM": "SBHT", "CKS": "SBCJ", "JTC": "SBAE", "MGF": "SBMG", "LDB": "SBLO",
    "IGU": "SBFI", "NVT": "SBNF", "JOI": "SBJV", "XAP": "SBCH", "VIX": "SBVT",
    "CAC": "SBCA", "PPB": "SBDN", "ARU": "SBAU", "RIA": "SBSM", "CLV": "SBCN",
    "RVD": "SWLC", "BYO": "SBDB",
    "MIA": "KMIA", "MCO": "KMCO", "ATL": "KATL", "IAH": "KIAH", "DFW": "KDFW",
    "JFK": "KJFK", "BOG": "SKBO", "PTY": "MPTO", "LIM": "SPJC", "SCL": "SCEL",
    "EZE": "SAEZ", "AEP": "SABE", "MVD": "SUMU", "ASU": "SGAS", "VVI": "SLVR",
    "LIS": "LPPT", "MAD": "LEMD", "CDG": "LFPG", "FRA": "EDDF", "LHR": "EGLL",
    "DOH": "OTHH", "DXB": "OMDB", "CUN": "MMUN", "PUJ": "MDPC",
}

_IATA_CODE_LENGTH = 3


def to_icao(code: object) -> Optional[str]:
    """Converte um código IATA para ICAO; outros códigos voltam normalizados.

    Devolve ``None`` quando o código está vazio.
    """
    clean = str(code or "").strip().upper()
    if not clean:
        return None
    if len(clean) == _IATA_CODE_LENGTH:
        return IATA_TO_ICAO.get(clean, clean)
    return clean
