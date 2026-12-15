"""Aeroportos de referência e conversão de códigos IATA -> ICAO."""

from __future__ import annotations

from typing import Mapping, Optional, Tuple

# Brasília (SBBR): centro da área monitorada
SBBR_LAT = -15.8711
SBBR_LON = -47.9186
MONITOR_RADIUS_NM = 250

# Bounding box aproximado (~250+ NM ao redor de SBBR): (lat_min, lat_max, lon_min, lon_max)
MONITOR_BOUNDS: Tuple[float, float, float, float] = (-21.5, -9.5, -54.5, -42.0)

# SBBR e seus alternados principais (Goiânia, Confins, Uberlândia, Palmas)
METAR_AIRPORTS: Tuple[str, ...] = ("SBBR", "SBGO", "SBCF", "SBUL", "SBPJ")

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
