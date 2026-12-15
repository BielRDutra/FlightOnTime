"""Consulta de origem/destino de voos via routeset do adsb.lol."""

from __future__ import annotations

import re
from typing import Any, List

from backend.config import MAX_ROUTE_PLANES
from backend.infra.http_client import fetch_json
from backend.infra.log import log_error

ROUTESET_URL = "https://api.adsb.lol/api/0/routeset"
ROUTESET_TIMEOUT_S = 6.0

_CALLSIGN_RE = re.compile(r"^[A-Z0-9]{2,10}$")


def _is_coordinate(value: Any, limit: float) -> bool:
    # bool é subclasse de int em Python: precisa ser descartado explicitamente.
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    return -limit <= value <= limit


def sanitize_planes(raw_planes: Any) -> List[dict]:
    """Valida o payload recebido antes de repassá-lo ao adsb.lol."""
    if not isinstance(raw_planes, list):
        return []
    clean = []
    for item in raw_planes[:MAX_ROUTE_PLANES]:
        if not isinstance(item, dict):
            continue
        callsign = str(item.get("callsign") or "").strip().upper()
        lat, lng = item.get("lat"), item.get("lng")
        if not _CALLSIGN_RE.match(callsign):
            continue
        if not (_is_coordinate(lat, 90.0) and _is_coordinate(lng, 180.0)):
            continue
        clean.append({"callsign": callsign, "lat": float(lat), "lng": float(lng)})
    return clean


class RouteService:
    """Recurso ``/api/routes``: consulta (leitura) de rotas para uma lista de voos."""

    def find_routes(self, request_body: Any) -> dict:
        raw_planes = request_body.get("planes") if isinstance(request_body, dict) else None
        planes = sanitize_planes(raw_planes)
        if not planes:
            return {"ok": True, "routes": []}
        try:
            data = fetch_json(ROUTESET_URL, method="POST", body={"planes": planes}, timeout=ROUTESET_TIMEOUT_S)
            return {"ok": True, "routes": data if isinstance(data, list) else []}
        except Exception as exc:
            log_error("routeset", exc)
            return {"ok": False, "fallback_client": True, "error": "Rotas indisponíveis", "routes": []}
