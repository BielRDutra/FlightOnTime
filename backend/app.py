"""Composição da aplicação: cria serviços, registra rotas e sobe o servidor."""

from __future__ import annotations

import mimetypes
from http.server import ThreadingHTTPServer

from backend.config import (
    BASE_DIR,
    EXTRA_MIME_TYPES,
    MAX_STREAMS_PER_IP,
    RATE_LIMIT_MAX_TRACKED_IPS,
    RATE_LIMIT_WINDOW_S,
    Settings,
)
from backend.infra.git_repo import GitRepo
from backend.infra.limits import RateLimiter, StreamSlots
from backend.infra.static_files import StaticFileCache
from backend.services.adsb_service import AdsbService
from backend.services.apk_service import ApkService
from backend.services.atc_service import AtcService
from backend.services.metar_service import MetarService
from backend.services.route_service import RouteService
from backend.web.controllers import ApiController
from backend.web.handler import create_handler_class
from backend.web.router import Router


def _register_mime_types() -> None:
    for extension, mime_type in EXTRA_MIME_TYPES.items():
        mimetypes.add_type(mime_type, extension)


def build_router(settings: Settings) -> Router:
    controller = ApiController(
        settings=settings,
        adsb=AdsbService(),
        metar=MetarService(),
        routes=RouteService(),
        atc=AtcService(),
        apk=ApkService(settings, GitRepo(BASE_DIR)),
        stream_slots=StreamSlots(MAX_STREAMS_PER_IP, settings.max_streams_total),
    )
    router = Router()
    controller.register(router)
    return router


def create_server(settings: Settings) -> ThreadingHTTPServer:
    _register_mime_types()
    rate_limiter = RateLimiter(settings.rate_limit_per_min, RATE_LIMIT_WINDOW_S, RATE_LIMIT_MAX_TRACKED_IPS)
    handler_class = create_handler_class(settings, build_router(settings), rate_limiter, StaticFileCache(BASE_DIR))

    ThreadingHTTPServer.allow_reuse_address = True
    ThreadingHTTPServer.daemon_threads = True
    return ThreadingHTTPServer((settings.host, settings.port), handler_class)


def run(settings: Settings) -> None:
    server = create_server(settings)
    print(f"Flight on time rodando em http://{settings.host}:{settings.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.", flush=True)
        server.server_close()
