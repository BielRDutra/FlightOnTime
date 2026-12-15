"""Arquivos estáticos em memória: conteúdo, ETag e versão gzip pré-calculados.

Cada arquivo é relido só quando muda (data de modificação ou tamanho), então
as requisições seguintes saem da memória, já comprimidas.
"""

from __future__ import annotations

import gzip
import hashlib
import mimetypes
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, FrozenSet, Optional, Tuple

GZIP_LEVEL = 6

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
}

# Imagens já comprimidas (PNG, APK) não ganham nada com gzip
GZIPPABLE_SUFFIXES: FrozenSet[str] = frozenset({".html", ".css", ".js", ".json", ".svg"})


@dataclass(frozen=True)
class StaticEntry:
    signature: Tuple[int, int]
    raw: bytes
    gzipped: Optional[bytes]
    etag: str
    content_type: str


class StaticFileCache:
    def __init__(self, base_dir: Path):
        self._base_dir = base_dir
        self._entries: Dict[str, StaticEntry] = {}
        self._lock = threading.Lock()

    def get(self, path: str) -> Optional[StaticEntry]:
        """Entrada do arquivo em ``path`` (ex.: ``/index.html``) ou ``None`` se não existir."""
        file_path = self._base_dir / path.lstrip("/")
        try:
            stat = file_path.stat()
        except OSError:
            return None

        signature = (stat.st_mtime_ns, stat.st_size)
        with self._lock:
            cached = self._entries.get(path)
        if cached and cached.signature == signature:
            return cached

        try:
            raw = file_path.read_bytes()
        except OSError:
            return None
        entry = _build_entry(file_path, signature, raw)
        with self._lock:
            self._entries[path] = entry
        return entry


def _build_entry(file_path: Path, signature: Tuple[int, int], raw: bytes) -> StaticEntry:
    suffix = file_path.suffix.lower()
    content_type = (
        CONTENT_TYPES.get(suffix)
        or mimetypes.guess_type(str(file_path))[0]
        or "application/octet-stream"
    )
    return StaticEntry(
        signature=signature,
        raw=raw,
        gzipped=gzip.compress(raw, compresslevel=GZIP_LEVEL) if suffix in GZIPPABLE_SUFFIXES else None,
        etag=f'"{hashlib.sha256(raw).hexdigest()[:16]}"',
        content_type=content_type,
    )


def etag_matches(if_none_match: str, etag: str) -> bool:
    """``True`` se o cabeçalho If-None-Match do navegador cobre ``etag``."""
    header = (if_none_match or "").strip()
    if not header:
        return False
    if header == "*":
        return True
    for raw_tag in header.split(","):
        tag = raw_tag.strip()
        if tag.startswith("W/"):
            tag = tag[2:].strip()
        if tag == etag:
            return True
    return False
