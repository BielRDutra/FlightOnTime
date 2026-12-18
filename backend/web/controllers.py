"""Controladores da API: traduzem requisições HTTP em chamadas aos serviços.

Cada recurso expõe apenas as operações que fazem sentido para ele. Como o
servidor é um proxy de dados externos, todos os recursos são de leitura
(o ``POST /api/routes`` é uma consulta com corpo, não uma criação).
"""

from __future__ import annotations

import shutil
from dataclasses import dataclass
from http import HTTPStatus
from typing import TYPE_CHECKING

from backend.config import APK_FILENAME, APK_MIME_TYPE, FILE_CHUNK_BYTES, SERVICE_NAME, STREAM_CHUNK_BYTES, Settings
from backend.domain.atc_stations import DEFAULT_STATION_ID
from backend.infra.limits import StreamSlots
from backend.infra.log import log_error
from backend.domain.airports import DEFAULT_BASE, parse_metar_stations
from backend.services.adsb_service import AdsbService
from backend.services.apk_service import ApkService
from backend.services.atc_service import AtcService, safe_audio_content_type
from backend.services.metar_service import MetarService
from backend.services.route_service import RouteService
from backend.web.router import Router

if TYPE_CHECKING:
    from backend.web.handler import RadarRequestHandler

_TRUTHY = ("1", "true", "yes")
_CLIENT_DISCONNECTED = (BrokenPipeError, ConnectionResetError)


class InvalidRequestError(Exception):
    """Requisição malformada; carrega o status HTTP e a mensagem de erro."""

    def __init__(self, status: HTTPStatus, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass
class ApiController:
    settings: Settings
    adsb: AdsbService
    metar: MetarService
    routes: RouteService
    atc: AtcService
    apk: ApkService
    stream_slots: StreamSlots

    def register(self, router: Router) -> None:
        router.get("/api/health", self.health, rate_limited=False)
        router.head("/api/health", self.health_head, rate_limited=False)
        router.get("/api/adsb", self.list_aircraft)
        router.get("/api/metar", self.list_metars)
        router.post("/api/routes", self.find_routes)
        router.get("/api/atc-status", self.get_atc_status)
        router.get("/api/atc-stream", self.stream_atc)
        router.get("/api/apk-status", self.get_apk_status)
        router.get(f"/{APK_FILENAME}", self.download_apk)

    # ---------- saúde ----------
    @staticmethod
    def health(req: "RadarRequestHandler") -> None:
        req.send_json({"ok": True, "service": SERVICE_NAME, "airport": DEFAULT_BASE})

    @staticmethod
    def health_head(req: "RadarRequestHandler") -> None:
        req.send_json({"ok": True})

    # ---------- dados de voo ----------
    def list_aircraft(self, req: "RadarRequestHandler") -> None:
        req.send_json(self.adsb.list_aircraft(req.query_param("base", DEFAULT_BASE)))

    def list_metars(self, req: "RadarRequestHandler") -> None:
        stations = parse_metar_stations(req.query_param("ids", ""), req.query_param("scope", ""))
        req.send_json(self.metar.list_metars(stations))

    def find_routes(self, req: "RadarRequestHandler") -> None:
        try:
            body = req.read_json_body()
        except InvalidRequestError as error:
            req.send_error_json(error.status, error.message)
            return
        req.send_json(self.routes.find_routes(body))

    # ---------- fonia VHF ----------
    def get_atc_status(self, req: "RadarRequestHandler") -> None:
        req.send_json(self.atc.get_status())

    def stream_atc(self, req: "RadarRequestHandler") -> None:
        station = req.query_param("station", DEFAULT_STATION_ID)
        stream_url = self.atc.find_stream_url(station)
        if not stream_url:
            req.send_error_json(HTTPStatus.NOT_FOUND, "Unknown ATC station")
            return

        ip = req.client_ip()
        if not self.stream_slots.acquire(ip):
            req.send_error_json(HTTPStatus.TOO_MANY_REQUESTS, "Limite de streams simultâneos atingido.")
            return

        headers_sent = False
        try:
            with self.atc.open_station(stream_url) as upstream:
                content_type = safe_audio_content_type(upstream.headers.get("Content-Type", "audio/mpeg"))
                req.start_binary_response(content_type, extra_headers={"X-Accel-Buffering": "no"})
                headers_sent = True
                _pipe(upstream, req.wfile)
        except _CLIENT_DISCONNECTED:
            pass
        except Exception as exc:
            log_error(f"stream ATC {station}", exc)
            if not headers_sent:
                try:
                    req.send_error_json(HTTPStatus.BAD_GATEWAY, "Stream indisponível")
                except OSError:
                    pass  # o cliente já desconectou
        finally:
            self.stream_slots.release(ip)

    # ---------- APK Android ----------
    def get_apk_status(self, req: "RadarRequestHandler") -> None:
        force_sync = req.query_param("sync", "0") in _TRUTHY
        req.send_json(self.apk.get_status(force_sync=force_sync, allow_sync=self._can_sync_apk(req)))

    def download_apk(self, req: "RadarRequestHandler") -> None:
        info = self.apk.ensure_available(allow_sync=self._can_sync_apk(req))
        if not info.ready:
            req.send_error_json(
                HTTPStatus.NOT_FOUND,
                "APK ainda não disponível. Aguarde o GitHub Actions terminar (~2 min) e tente atualizar.",
            )
            return
        try:
            with self.apk.open_reader(info) as reader:
                req.start_binary_response(
                    APK_MIME_TYPE,
                    extra_headers={
                        "Content-Length": str(info.size_bytes),
                        "Content-Disposition": f'attachment; filename="{APK_FILENAME}"',
                    },
                    cache_control=None,
                )
                shutil.copyfileobj(reader, req.wfile, FILE_CHUNK_BYTES)
        except _CLIENT_DISCONNECTED:
            pass
        except Exception as exc:
            log_error("download do APK", exc)

    def _can_sync_apk(self, req: "RadarRequestHandler") -> bool:
        return self.settings.allow_apk_git_sync and req.is_loopback()


def _pipe(source, target) -> None:
    """Repassa um stream contínuo em blocos, liberando cada bloco imediatamente."""
    while True:
        chunk = source.read(STREAM_CHUNK_BYTES)
        if not chunk:
            break
        target.write(chunk)
        target.flush()
