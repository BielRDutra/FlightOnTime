"""Leitura dos boletins METAR de SBBR e alternados (aviationweather.gov)."""

from __future__ import annotations

from backend.config import METAR_CACHE_TTL_S
from backend.domain.airports import METAR_AIRPORTS
from backend.infra.cache import TTLCache, is_ok_payload
from backend.infra.http_client import fetch_json
from backend.infra.log import log_error

METAR_SOURCE = "aviationweather.gov"
METAR_URL = f"https://aviationweather.gov/api/data/metar?ids={','.join(METAR_AIRPORTS)}&format=json"
METAR_TIMEOUT_S = 6.0


class MetarService:
    """Recurso ``/api/metar``: somente leitura, com cache compartilhado."""

    def __init__(self, cache_ttl_s: float = METAR_CACHE_TTL_S):
        self._cache: TTLCache[dict] = TTLCache(cache_ttl_s, should_store=is_ok_payload)

    def list_metars(self) -> dict:
        return self._cache.get_or_compute(self._fetch)

    @staticmethod
    def _fetch() -> dict:
        try:
            data = fetch_json(METAR_URL, timeout=METAR_TIMEOUT_S)
            if not isinstance(data, list):
                raise ValueError("Formato METAR inesperado")
            return {"ok": True, "source": METAR_SOURCE, "metars": data}
        except Exception as exc:
            log_error("METAR", exc)
            return {"ok": False, "fallback_client": True, "error": "METAR indisponível", "metars": []}
