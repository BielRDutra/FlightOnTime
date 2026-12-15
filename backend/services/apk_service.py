"""Disponibilidade e download do APK Android (local ou do ``origin/main``)."""

from __future__ import annotations

import subprocess
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Iterator

from backend.config import (
    APK_FILENAME,
    APK_PATH,
    GITHUB_ACTIONS_URL,
    GITHUB_RAW_APK_URL,
    GITHUB_RELEASES_URL,
    Settings,
)
from backend.infra.git_repo import GitRepo
from backend.infra.log import log_error
from backend.infra.network import get_lan_ip

SOURCE_LOCAL = "local"
SOURCE_ORIGIN = "origin/main"
SOURCE_NONE = "none"

SYNC_COOLDOWN_S = 15.0
FORCED_SYNC_COOLDOWN_S = 2.0
BYTES_PER_MB = 1024 * 1024


class SyncNote:
    """Mensagens exibidas ao usuário sobre o estado do APK."""

    READY = "APK pronto para download direto."
    LOCAL_READY = "APK local pronto para download."
    NOT_ON_SERVER = "APK ainda não disponível neste servidor."
    NOT_ON_DEPLOY = "APK ainda não publicado neste deploy."
    BUILDING = "GitHub Actions ainda compilando o APK (~2 min após o push)."
    FETCH_FAILED = "Falha temporária ao consultar o GitHub; tente novamente em instantes."
    TIMEOUT = "Tempo limite ao consultar o GitHub; tente clicar em Atualizar."
    ERROR = "Erro ao verificar APK; tente novamente."


@dataclass(frozen=True)
class ApkInfo:
    ready: bool
    size_bytes: int
    source_kind: str

    @property
    def size_mb(self) -> float:
        return round(self.size_bytes / BYTES_PER_MB, 2) if self.size_bytes > 0 else 0.0


class ApkService:
    """Recurso ``/api/apk-status`` (leitura) e download do arquivo ``.apk``."""

    def __init__(self, settings: Settings, repo: GitRepo, apk_path: Path = APK_PATH):
        self._settings = settings
        self._repo = repo
        self._apk_path = apk_path
        self._sync_lock = threading.Lock()
        self._last_sync_at = 0.0
        self._last_sync_note = ""

    # ---------- leitura ----------
    def get_info(self) -> ApkInfo:
        if self._apk_path.is_file():
            return ApkInfo(True, self._apk_path.stat().st_size, SOURCE_LOCAL)
        remote_size = self._repo.blob_size(APK_FILENAME)
        if remote_size is not None:
            return ApkInfo(True, remote_size, SOURCE_ORIGIN)
        return ApkInfo(False, 0, SOURCE_NONE)

    def get_status(self, force_sync: bool, allow_sync: bool) -> dict:
        info = self.get_info()
        if self._settings.is_hosted:
            note = SyncNote.READY if info.ready else SyncNote.NOT_ON_DEPLOY
        elif not allow_sync:
            note = SyncNote.LOCAL_READY if info.ready else SyncNote.NOT_ON_SERVER
        elif force_sync or not info.ready:
            note = self.sync_from_origin(force=force_sync)
            info = self.get_info()
        else:
            note = SyncNote.LOCAL_READY

        base_url = self._public_base_url()
        return {
            "ok": True,
            "ready": info.ready,
            "filename": APK_FILENAME,
            "size_bytes": info.size_bytes,
            "size_mb": info.size_mb,
            "source_kind": info.source_kind,
            "download_url": f"/{APK_FILENAME}",
            "lan_url": f"{base_url}/{APK_FILENAME}",
            "lan_app_url": f"{base_url}/",
            "github_raw_url": GITHUB_RAW_APK_URL,
            "github_releases_url": GITHUB_RELEASES_URL,
            "github_actions_url": GITHUB_ACTIONS_URL,
            "sync_note": note,
        }

    # ---------- download ----------
    def ensure_available(self, allow_sync: bool) -> ApkInfo:
        info = self.get_info()
        if not info.ready and allow_sync:
            self.sync_from_origin(force=True)
            info = self.get_info()
        return info

    @contextmanager
    def open_reader(self, info: ApkInfo) -> Iterator[IO[bytes]]:
        if info.source_kind == SOURCE_LOCAL:
            with open(self._apk_path, "rb") as handle:
                yield handle
        else:
            with self._repo.open_blob(APK_FILENAME) as stream:
                yield stream

    # ---------- sincronização ----------
    def sync_from_origin(self, force: bool = False) -> str:
        """Busca o APK compilado no ``origin/main`` (com intervalo mínimo entre buscas)."""
        with self._sync_lock:
            now = time.time()
            cooldown = FORCED_SYNC_COOLDOWN_S if force else SYNC_COOLDOWN_S
            if self._last_sync_note and (now - self._last_sync_at) < cooldown:
                return self._last_sync_note
            self._last_sync_at = now
            self._last_sync_note = self._run_sync()
            return self._last_sync_note

    def _run_sync(self) -> str:
        try:
            if not self._repo.fetch_main():
                return SyncNote.FETCH_FAILED
            if not self._repo.blob_exists(APK_FILENAME):
                return SyncNote.BUILDING
            if self._repo.is_clean():
                self._repo.fast_forward_main()
            return SyncNote.READY
        except subprocess.TimeoutExpired:
            return SyncNote.TIMEOUT
        except Exception as exc:
            log_error("sincronização do APK", exc)
            return SyncNote.ERROR

    def _public_base_url(self) -> str:
        if self._settings.render_external_url:
            return self._settings.render_external_url
        return f"http://{get_lan_ip()}:{self._settings.port}"
