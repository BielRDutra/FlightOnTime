"""Leitura agregada de aeronaves a partir de quatro fontes ADS-B em paralelo."""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from typing import Callable, Dict, Iterable, List, Sequence

from backend.config import ADSB_CACHE_TTL_S
from backend.domain.airports import MONITOR_BOUNDS, MONITOR_RADIUS_NM, SBBR_LAT, SBBR_LON
from backend.infra.cache import TTLCache, is_ok_payload
from backend.infra.http_client import fetch_json
from backend.infra.log import log_error
from backend.services.adsb_normalizers import (
    Aircraft,
    normalize_adsb_v2,
    normalize_fr24,
    normalize_opensky,
)

_LAT_MIN, _LAT_MAX, _LON_MIN, _LON_MAX = MONITOR_BOUNDS


@dataclass(frozen=True)
class AdsbSource:
    """Uma fonte ADS-B: onde buscar e como converter a resposta."""

    name: str
    url: str
    timeout_s: float
    normalize: Callable[[dict], List[Aircraft]]

    def fetch(self) -> List[Aircraft]:
        return self.normalize(fetch_json(self.url, timeout=self.timeout_s))


FR24 = AdsbSource(
    name="FR24",
    url=(
        "https://data-cloud.flightradar24.com/zones/fcgi/feed.js"
        f"?bounds={_LAT_MAX},{_LAT_MIN},{_LON_MIN},{_LON_MAX}&faa=1&satellite=1&mlat=1&flarm=1"
        "&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=14400&gliders=0&stats=1"
    ),
    timeout_s=5.5,
    normalize=normalize_fr24,
)
ADSB_FI = AdsbSource(
    name="ADSB.fi",
    url=f"https://opendata.adsb.fi/api/v2/lat/{SBBR_LAT}/lon/{SBBR_LON}/dist/{MONITOR_RADIUS_NM}",
    timeout_s=5.5,
    normalize=lambda payload: normalize_adsb_v2(payload, "ADSB.fi"),
)
ADSB_LOL = AdsbSource(
    name="ADSB.lol",
    url=f"https://api.adsb.lol/v2/point/{SBBR_LAT}/{SBBR_LON}/{MONITOR_RADIUS_NM}",
    timeout_s=5.5,
    normalize=lambda payload: normalize_adsb_v2(payload, "ADSB.lol"),
)
OPENSKY = AdsbSource(
    name="OpenSky",
    url=(
        "https://opensky-network.org/api/states/all"
        f"?lamin={_LAT_MIN}&lomin={_LON_MIN}&lamax={_LAT_MAX}&lomax={_LON_MAX}"
    ),
    timeout_s=6.0,
    normalize=normalize_opensky,
)

# Ordem de mesclagem: cada fonte seguinte sobrescreve a telemetria das anteriores.
MERGE_ORDER: Sequence[AdsbSource] = (OPENSKY, FR24, ADSB_LOL, ADSB_FI)
# Ordem em que as fontes ativas são exibidas ao usuário.
DISPLAY_ORDER: Sequence[str] = ("FR24", "ADSB.fi", "ADSB.lol", "OpenSky")

# Campos de posição/telemetria: atualizados sempre que a fonte traz um valor.
_TELEMETRY_FIELDS = ("lat", "lon", "alt_baro", "gs", "track", "baro_rate", "source")
# Metadados: só atualizados quando a fonte traz um valor não vazio.
_METADATA_FIELDS = ("flight", "alt_geom", "squawk", "r", "t", "origin", "destination")


class AdsbService:
    """Recurso ``/api/adsb``: somente leitura, com cache compartilhado."""

    def __init__(self, sources: Sequence[AdsbSource] = MERGE_ORDER, cache_ttl_s: float = ADSB_CACHE_TTL_S):
        self._sources = sources
        self._cache: TTLCache[dict] = TTLCache(cache_ttl_s, should_store=is_ok_payload)

    def list_aircraft(self) -> dict:
        return self._cache.get_or_compute(self._fetch_all)

    def _fetch_all(self) -> dict:
        results, errors = self._fetch_sources_in_parallel()
        if not results:
            return {"ok": False, "fallback_client": True, "errors": errors, "ac": []}

        active = [source.name for source in self._sources if results.get(source.name)]
        merged = merge_aircraft(results[name] for name in active)
        display = [name for name in DISPLAY_ORDER if name in active]
        return {
            "ok": True,
            "source": " + ".join(display) if display else "Sem fontes",
            "sources_active": display,
            "now": time.time(),
            "ac": merged,
            "errors": errors,
        }

    def _fetch_sources_in_parallel(self):
        results: Dict[str, List[Aircraft]] = {}
        errors: List[str] = []
        with ThreadPoolExecutor(max_workers=len(self._sources)) as executor:
            futures = {executor.submit(source.fetch): source.name for source in self._sources}
            for future in as_completed(futures):
                name = futures[future]
                try:
                    results[name] = future.result()
                except Exception as exc:  # fonte externa fora do ar não derruba as demais
                    log_error(f"fonte {name}", exc)
                    errors.append(f"{name}: indisponível")
        return results, errors


def merge_aircraft(lists_in_priority_order: Iterable[List[Aircraft]]) -> List[Aircraft]:
    """Deduplica aeronaves por hex/callsign/matrícula, combinando os dados das fontes."""
    merged: Dict[str, Aircraft] = {}
    for aircraft_list in lists_in_priority_order:
        for item in aircraft_list:
            key = item.get("hex") or item.get("flight") or item.get("r")
            if not key:
                continue
            existing = merged.get(key)
            if existing is None:
                merged[key] = dict(item)
                continue
            for name in _TELEMETRY_FIELDS:
                if item.get(name) is not None:
                    existing[name] = item[name]
            for name in _METADATA_FIELDS:
                if item.get(name):
                    existing[name] = item[name]
    return list(merged.values())
