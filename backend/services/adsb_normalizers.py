"""Conversores de cada fonte ADS-B para um formato único de aeronave.

Todos os conversores devolvem uma lista de dicionários com as mesmas chaves
(veja ``_aircraft``), que é o formato consumido pelo frontend.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from backend.domain.airports import to_icao

Aircraft = Dict[str, Any]

FEET_PER_METER = 3.28084
KNOTS_PER_MS = 1.94384
FPM_PER_MS = 196.8504
GROUND = "ground"


def _aircraft(source: str, **fields: Any) -> Aircraft:
    """Monta uma aeronave no formato unificado, preenchendo campos ausentes."""
    record: Aircraft = {
        "hex": "",
        "flight": "",
        "lat": None,
        "lon": None,
        "alt_baro": None,
        "alt_geom": None,
        "gs": None,
        "track": None,
        "baro_rate": None,
        "squawk": None,
        "r": None,
        "t": None,
        "origin": None,
        "destination": None,
        "source": source,
        "seen": 0,
    }
    record.update(fields)
    return record


def _text(value: Any) -> str:
    return str(value or "").strip()


def _upper_or_none(value: Any) -> Optional[str]:
    return _text(value).upper() or None


def _round_or_none(value: Optional[float], ndigits: Optional[int] = None, factor: float = 1.0):
    if value is None:
        return None
    return round(float(value) * factor, ndigits)


# --- Flightradar24 -----------------------------------------------------------
# Cada aeronave é uma lista posicional:
# [0]hex [1]lat [2]lon [3]track [4]alt [5]gs [6]squawk [8]type [9]reg
# [11]origin(IATA) [12]destination(IATA) [13]flight [14]on_ground [15]vrate [16]callsign
_FR24_MIN_FIELDS = 17


def normalize_fr24(payload: dict) -> List[Aircraft]:
    aircraft = []
    for row in payload.values():
        if not isinstance(row, list) or len(row) < _FR24_MIN_FIELDS:
            continue
        lat, lon = row[1], row[2]
        if lat is None or lon is None:
            continue

        hex_code = _text(row[0]).lower()
        registration = _upper_or_none(row[9])
        on_ground = bool(row[14])
        aircraft.append(
            _aircraft(
                "FR24",
                hex=hex_code,
                flight=str(row[16] or row[13] or registration or hex_code).strip().upper(),
                lat=lat,
                lon=lon,
                alt_baro=GROUND if on_ground else _round_or_none(row[4]),
                gs=_round_or_none(row[5], 1),
                track=_round_or_none(row[3], 1),
                baro_rate=_round_or_none(row[15]),
                squawk=_text(row[6]) or None,
                r=registration,
                t=_upper_or_none(row[8]),
                origin=to_icao(row[11]),
                destination=to_icao(row[12]),
            )
        )
    return aircraft


# --- ADS-B Exchange v2 (ADSB.fi, ADSB.lol) -----------------------------------
def normalize_adsb_v2(payload: dict, source: str) -> List[Aircraft]:
    items = payload.get("ac")
    if items is None:
        items = payload.get("aircraft") or []

    aircraft = []
    for item in items:
        if item.get("lat") is None or item.get("lon") is None:
            continue
        aircraft.append(
            _aircraft(
                source,
                hex=_text(item.get("hex")).lower(),
                flight=str(item.get("flight") or item.get("r") or "").strip().upper(),
                lat=item.get("lat"),
                lon=item.get("lon"),
                alt_baro=item.get("alt_baro"),
                alt_geom=item.get("alt_geom"),
                gs=item.get("gs"),
                track=item.get("track"),
                baro_rate=item.get("baro_rate"),
                squawk=item.get("squawk"),
                r=_upper_or_none(item.get("r")),
                t=_upper_or_none(item.get("t")),
                seen=item.get("seen", 0),
            )
        )
    return aircraft


# --- OpenSky -----------------------------------------------------------------
# [0]icao24 [1]callsign [5]lon [6]lat [7]baro_altitude(m) [8]on_ground
# [9]velocity(m/s) [10]true_track [11]vertical_rate(m/s) [13]geo_altitude(m) [14]squawk
_OPENSKY_MIN_FIELDS = 12
_OPENSKY_GEO_ALT = 13
_OPENSKY_SQUAWK = 14


def normalize_opensky(payload: dict) -> List[Aircraft]:
    aircraft = []
    for state in payload.get("states") or []:
        if len(state) < _OPENSKY_MIN_FIELDS:
            continue
        lon, lat = state[5], state[6]
        if lat is None or lon is None:
            continue

        geo_alt_m = state[_OPENSKY_GEO_ALT] if len(state) > _OPENSKY_GEO_ALT else None
        aircraft.append(
            _aircraft(
                "OpenSky",
                hex=_text(state[0]).lower(),
                flight=_text(state[1]).upper(),
                lat=lat,
                lon=lon,
                alt_baro=GROUND if state[8] else _round_or_none(state[7], factor=FEET_PER_METER),
                alt_geom=_round_or_none(geo_alt_m, factor=FEET_PER_METER),
                gs=_round_or_none(state[9], 1, factor=KNOTS_PER_MS),
                track=_round_or_none(state[10], 1),
                baro_rate=_round_or_none(state[11], factor=FPM_PER_MS),
                squawk=state[_OPENSKY_SQUAWK] if len(state) > _OPENSKY_SQUAWK else None,
            )
        )
    return aircraft
