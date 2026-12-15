"""Status e proxy dos receptores VHF (fonia ATC)."""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Mapping

from backend.config import ATC_STATUS_CACHE_TTL_S
from backend.domain.atc_stations import ATC_STREAMS
from backend.infra.cache import TTLCache
from backend.infra.http_client import open_stream

PROBE_TIMEOUT_S = 3.5
PROBE_READ_BYTES = 256
STREAM_TIMEOUT_S = 20.0
DEFAULT_AUDIO_TYPE = "audio/mpeg"
_ALLOWED_AUDIO_PREFIXES = ("audio/", "application/ogg", "application/octet-stream")


def _elapsed_ms(started_at: float) -> int:
    return max(1, int((time.time() - started_at) * 1000))


def probe_station(station_id: str, url: str) -> dict:
    """Testa conectividade e latência de um receptor VHF."""
    started_at = time.time()
    try:
        with open_stream(url, timeout=PROBE_TIMEOUT_S) as upstream:
            status = getattr(upstream, "status", 200)
            chunk = upstream.read(PROBE_READ_BYTES)
            return {
                "station": station_id,
                "online": status == 200 and len(chunk) > 0,
                "latency_ms": _elapsed_ms(started_at),
                "status": status,
            }
    except Exception as exc:
        return {
            "station": station_id,
            "online": False,
            "latency_ms": _elapsed_ms(started_at),
            "error": type(exc).__name__,
        }


def safe_audio_content_type(upstream_type: str) -> str:
    """Só repassa Content-Type de áudio; qualquer outro vira ``audio/mpeg``."""
    if upstream_type.lower().startswith(_ALLOWED_AUDIO_PREFIXES):
        return upstream_type
    return DEFAULT_AUDIO_TYPE


class AtcService:
    """Recurso ``/api/atc-status`` (leitura com cache) e abertura de streams."""

    def __init__(self, stations: Mapping[str, str] = ATC_STREAMS, cache_ttl_s: float = ATC_STATUS_CACHE_TTL_S):
        self._stations = stations
        self._cache: TTLCache[dict] = TTLCache(cache_ttl_s)

    def get_status(self, force: bool = False) -> dict:
        return self._cache.get_or_compute(self._probe_all, force=force)

    def find_stream_url(self, station_id: str):
        return self._stations.get(station_id)

    @staticmethod
    def open_station(url: str):
        return open_stream(url, timeout=STREAM_TIMEOUT_S)

    def _probe_all(self) -> dict:
        results = {}
        with ThreadPoolExecutor(max_workers=len(self._stations)) as pool:
            futures = [pool.submit(probe_station, sid, url) for sid, url in self._stations.items()]
            for future in as_completed(futures):
                result = future.result()
                results[result["station"]] = result
        return {"ok": True, "checked_at": time.time(), "stations": results}
