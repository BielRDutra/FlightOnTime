"""Configuração centralizada: valores lidos do ambiente e constantes da aplicação."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, FrozenSet, Mapping, Optional

BASE_DIR = Path(__file__).resolve().parent.parent

SERVICE_NAME = "bsb-alternados-radar"
SERVER_BANNER = "FlightOnTime"
LOG_PREFIX = "[BSB-Radar]"

# --- APK Android -------------------------------------------------------------
APK_FILENAME = "Flight-on-time.apk"
APK_PATH = BASE_DIR / APK_FILENAME
APK_MIME_TYPE = "application/vnd.android.package-archive"
GITHUB_REPO_WEB = "https://github.com/BielRDutra/FlightOnTime"
GITHUB_RAW_APK_URL = f"{GITHUB_REPO_WEB}/raw/main/{APK_FILENAME}"
GITHUB_RELEASES_URL = f"{GITHUB_REPO_WEB}/releases/latest"
GITHUB_ACTIONS_URL = f"{GITHUB_REPO_WEB}/actions"

# --- Arquivos estáticos ------------------------------------------------------
# Segurança: somente estes arquivos podem ser servidos estaticamente.
# Isso impede o vazamento de server.py, backend/, .git/, .env, android/ etc.
STATIC_FILES = (
    "/index.html",
    "/styles.css",
    "/manifest.json",
    "/sw.js",
    "/icon.svg",
    "/logo-sylva.png",
)
# Módulos JavaScript do frontend: todo arquivo .js dentro de js/ (lido ao iniciar o servidor).
STATIC_MODULES_DIR = BASE_DIR / "js"


def _list_js_modules() -> FrozenSet[str]:
    if not STATIC_MODULES_DIR.is_dir():
        return frozenset()
    return frozenset(
        "/" + path.relative_to(BASE_DIR).as_posix()
        for path in STATIC_MODULES_DIR.rglob("*.js")
        if path.is_file() and not path.is_symlink()
    )


STATIC_ALLOWLIST: FrozenSet[str] = frozenset(STATIC_FILES) | _list_js_modules()
STATIC_INDEX = "/index.html"
# Imagens que mudam raramente: o navegador pode guardar por um dia
STATIC_LONG_CACHE: FrozenSet[str] = frozenset({"/icon.svg", "/logo-sylva.png"})

# --- Limites de proteção contra abuso/DoS ------------------------------------
MAX_POST_BYTES = 32 * 1024
MAX_UPSTREAM_BYTES = 20 * 1024 * 1024
MAX_ROUTE_PLANES = 40
RATE_LIMIT_WINDOW_S = 60.0
RATE_LIMIT_MAX_TRACKED_IPS = 5000
MAX_STREAMS_PER_IP = 2
REQUEST_TIMEOUT_S = 30  # evita conexões ociosas presas (slowloris)

# --- Cache em memória (segundos) ---------------------------------------------
ADSB_CACHE_TTL_S = 4.0
METAR_CACHE_TTL_S = 120.0
ATC_STATUS_CACHE_TTL_S = 30.0

# --- Streaming -------------------------------------------------------------
STREAM_CHUNK_BYTES = 4096
FILE_CHUNK_BYTES = 65536

# --- Cabeçalhos de segurança -------------------------------------------------
SECURITY_HEADERS: Mapping[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Content-Security-Policy": (
        "default-src 'self'; "
        "script-src 'self' https://unpkg.com; "
        "style-src 'self' 'unsafe-inline' https://unpkg.com; "
        "img-src 'self' data: blob: https://*.basemaps.cartocdn.com https://server.arcgisonline.com "
        "https://*.tile.opentopomap.org https://unpkg.com; "
        "connect-src 'self' https://api.adsb.lol https://api.airplanes.live https://opensky-network.org "
        "https://aviationweather.gov https://ssl1.transmissaodigital.com; "
        "media-src 'self' blob: https:; "
        "frame-src https://www.youtube.com https://www.youtube-nocookie.com; "
        "worker-src 'self'; manifest-src 'self'; "
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    ),
}
HSTS_HEADER_VALUE = "max-age=31536000; includeSubDomains"

# --- MIME types do PWA -------------------------------------------------------
EXTRA_MIME_TYPES: Dict[str, str] = {
    ".apk": APK_MIME_TYPE,
    ".json": "application/manifest+json",
    ".js": "application/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
}


def _env_flag(name: str, default: bool) -> bool:
    return os.environ.get(name, "1" if default else "0") == "1"


@dataclass(frozen=True)
class Settings:
    """Parâmetros que variam por ambiente (PC local x Render)."""

    host: str
    port: int
    is_render: bool
    render_external_url: str
    rate_limit_per_min: int
    max_streams_total: int
    allow_apk_git_sync: bool

    @classmethod
    def from_env(cls, port_override: Optional[int] = None) -> "Settings":
        is_render = bool(os.environ.get("RENDER"))
        return cls(
            host=os.environ.get("HOST", "0.0.0.0"),
            port=port_override if port_override is not None else int(os.environ.get("PORT", "8080")),
            is_render=is_render,
            render_external_url=(os.environ.get("RENDER_EXTERNAL_URL") or "").strip().rstrip("/"),
            rate_limit_per_min=int(os.environ.get("RATE_LIMIT_PER_MIN", "120")),
            max_streams_total=int(os.environ.get("MAX_ATC_STREAMS", "20")),
            # A sincronização via git só roda quando habilitada e pedida a partir do próprio PC.
            allow_apk_git_sync=_env_flag("ALLOW_APK_GIT_SYNC", default=not is_render),
        )

    @property
    def is_hosted(self) -> bool:
        """Verdadeiro quando o app roda em hospedagem pública (Render)."""
        return self.is_render or bool(self.render_external_url)
