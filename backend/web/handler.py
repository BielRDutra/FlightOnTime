"""Handler HTTP: arquivos estáticos do PWA (lista restrita) e rotas ``/api/*``."""

from __future__ import annotations

import gzip
import ipaddress
import json
import urllib.parse
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler
from typing import Any, Mapping, Optional

from backend.config import (
    BASE_DIR,
    HSTS_HEADER_VALUE,
    MAX_POST_BYTES,
    REQUEST_TIMEOUT_S,
    SECURITY_HEADERS,
    SERVER_BANNER,
    STATIC_ALLOWLIST,
    STATIC_INDEX,
    STATIC_LONG_CACHE,
    Settings,
)
from backend.infra.limits import RateLimiter
from backend.infra.log import log_info
from backend.infra.static_files import StaticFileCache, etag_matches
from backend.web.controllers import InvalidRequestError
from backend.web.router import Router, is_api_path

JSON_CONTENT_TYPE = "application/json"
# Respostas JSON menores que isso não compensam a compressão
JSON_GZIP_MIN_BYTES = 512
JSON_GZIP_LEVEL = 5
LONG_CACHE_CONTROL = "public, max-age=86400"


class RadarRequestHandler(SimpleHTTPRequestHandler):
    """Uma instância por requisição. Dependências são injetadas por ``create_handler_class``."""

    server_version = SERVER_BANNER
    sys_version = ""
    timeout = REQUEST_TIMEOUT_S

    # Preenchidos por create_handler_class
    settings: Settings
    router: Router
    rate_limiter: RateLimiter
    static_files: StaticFileCache

    def __init__(self, *args, **kwargs):
        self._cache_control_sent = False
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    # ---------- métodos HTTP ----------
    def do_GET(self):
        self._dispatch("GET")

    def do_HEAD(self):
        self._dispatch("HEAD")

    def do_POST(self):
        self._dispatch("POST")

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "GET, HEAD, POST")
        self.end_headers()

    def _dispatch(self, method: str) -> None:
        path = self._path_only()
        route = self.router.resolve(method, path)
        if route is not None:
            if route.rate_limited and not self._check_rate_limit():
                return
            route.action(self)
            return

        if self._is_static_request(method, path):
            self._serve_static(path)
            return

        # Rotas de API desconhecidas (ou método não suportado) nunca caem nos arquivos estáticos.
        if method == "GET" and not self._check_rate_limit():
            return
        self.send_error_json(HTTPStatus.NOT_FOUND, "Not found")

    def _is_static_request(self, method: str, path: str) -> bool:
        if method not in ("GET", "HEAD") or is_api_path(path):
            return False
        return not any(self.router.resolve(m, path) for m in ("GET", "POST"))

    # ---------- leitura da requisição ----------
    def _path_only(self) -> str:
        return urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)

    def query_param(self, name: str, default: str) -> str:
        values = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get(name)
        return values[0] if values else default

    def client_ip(self) -> str:
        # Atrás do proxy do Render, o IP real vem no X-Forwarded-For (proxy confiável).
        if self.settings.is_render:
            forwarded = (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
            if forwarded:
                return forwarded
        return self.client_address[0]

    def is_loopback(self) -> bool:
        if self.settings.is_render:
            return False
        try:
            return ipaddress.ip_address(self.client_address[0]).is_loopback
        except ValueError:
            return False

    def read_json_body(self) -> Any:
        """Lê e decodifica o corpo JSON, validando tipo e tamanho."""
        content_type = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if content_type != JSON_CONTENT_TYPE:
            raise InvalidRequestError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Content-Type deve ser application/json")

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_POST_BYTES:
            raise InvalidRequestError(
                HTTPStatus.REQUEST_ENTITY_TOO_LARGE, "Corpo da requisição inválido ou grande demais"
            )

        try:
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            return json.loads(raw)
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise InvalidRequestError(HTTPStatus.BAD_REQUEST, "JSON inválido") from None

    # ---------- escrita da resposta ----------
    def end_headers(self):
        for name, value in SECURITY_HEADERS.items():
            self.send_header(name, value)
        if self.settings.is_render:
            self.send_header("Strict-Transport-Security", HSTS_HEADER_VALUE)
        if not self._cache_control_sent:
            self.send_header("Cache-Control", "no-cache")
        self._cache_control_sent = False  # reinicia para a próxima requisição keep-alive
        super().end_headers()

    def accepts_gzip(self) -> bool:
        return "gzip" in (self.headers.get("Accept-Encoding") or "").lower()

    def send_json(self, payload: Mapping[str, Any], status: int = HTTPStatus.OK) -> None:
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        use_gzip = len(raw) >= JSON_GZIP_MIN_BYTES and self.accepts_gzip()
        body = gzip.compress(raw, compresslevel=JSON_GZIP_LEVEL) if use_gzip else raw
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self._send_cache_control("no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_error_json(self, status: int, message: str) -> None:
        self.send_json({"ok": False, "error": message}, status=status)

    def start_binary_response(
        self,
        content_type: str,
        extra_headers: Optional[Mapping[str, str]] = None,
        cache_control: Optional[str] = "no-store",
    ) -> None:
        """Envia status 200 e cabeçalhos; o corpo é escrito depois em ``self.wfile``."""
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        for name, value in (extra_headers or {}).items():
            self.send_header(name, value)
        if cache_control:
            self._send_cache_control(cache_control)
        self.end_headers()

    def _send_cache_control(self, value: str) -> None:
        self.send_header("Cache-Control", value)
        self._cache_control_sent = True

    def _check_rate_limit(self) -> bool:
        if self.rate_limiter.is_limited(self.client_ip()):
            self.send_error_json(HTTPStatus.TOO_MANY_REQUESTS, "Muitas requisições. Aguarde um instante.")
            return False
        return True

    def _serve_static(self, path: str) -> None:
        if path == "/":
            path = STATIC_INDEX
        entry = self.static_files.get(path) if path in STATIC_ALLOWLIST else None
        if entry is None:
            self.send_error_json(HTTPStatus.NOT_FOUND, "Not found")
            return

        cache_control = LONG_CACHE_CONTROL if path in STATIC_LONG_CACHE else "no-cache"
        compressible = entry.gzipped is not None

        if etag_matches(self.headers.get("If-None-Match", ""), entry.etag):
            self.send_response(HTTPStatus.NOT_MODIFIED)
            self.send_header("ETag", entry.etag)
            if compressible:
                self.send_header("Vary", "Accept-Encoding")
            self._send_cache_control(cache_control)
            self.end_headers()
            return

        use_gzip = compressible and self.accepts_gzip()
        body = entry.gzipped if use_gzip else entry.raw
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", entry.content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", entry.etag)
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
        if compressible:
            self.send_header("Vary", "Accept-Encoding")
        self._send_cache_control(cache_control)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def log_message(self, format, *args):  # noqa: A002 (assinatura herdada)
        log_info(f"{self.client_ip()} - {format % args}")


def create_handler_class(
    settings: Settings,
    router: Router,
    rate_limiter: RateLimiter,
    static_files: StaticFileCache,
):
    """Cria uma subclasse do handler com as dependências da aplicação."""
    return type(
        "ConfiguredRadarRequestHandler",
        (RadarRequestHandler,),
        {"settings": settings, "router": router, "rate_limiter": rate_limiter, "static_files": static_files},
    )
