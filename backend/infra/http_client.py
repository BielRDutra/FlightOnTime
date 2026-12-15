"""Cliente HTTP para APIs externas (JSON e streams de áudio)."""

from __future__ import annotations

import json
import ssl
import urllib.request
from typing import Any, Optional

from backend.config import MAX_UPSTREAM_BYTES

_BROWSER_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36"
_STREAM_HEADERS = {"User-Agent": "Mozilla/5.0", "Icy-MetaData": "0"}
_SSL_CONTEXT = ssl.create_default_context()


class UpstreamTooLargeError(ValueError):
    """A resposta da API externa excede ``MAX_UPSTREAM_BYTES``."""


def fetch_json(url: str, method: str = "GET", body: Optional[dict] = None, timeout: float = 5.5) -> Any:
    """Faz uma requisição HTTP(S) e devolve o JSON decodificado."""
    headers = {"User-Agent": _BROWSER_USER_AGENT, "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"

    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request, timeout=timeout, context=_SSL_CONTEXT) as response:
        raw = response.read(MAX_UPSTREAM_BYTES + 1)
    if len(raw) > MAX_UPSTREAM_BYTES:
        raise UpstreamTooLargeError("Resposta externa excede o limite permitido")
    return json.loads(raw.decode("utf-8"))


def open_stream(url: str, timeout: float):
    """Abre um stream de áudio (Icecast/MP3). Use como gerenciador de contexto."""
    request = urllib.request.Request(url, headers=_STREAM_HEADERS)
    return urllib.request.urlopen(request, timeout=timeout, context=_SSL_CONTEXT)
