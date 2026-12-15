"""Log simples em stderr com prefixo do serviço."""

from __future__ import annotations

import sys

from backend.config import LOG_PREFIX


def log_info(message: str) -> None:
    sys.stderr.write(f"{LOG_PREFIX} {message}\n")


def log_error(context: str, exc: BaseException) -> None:
    sys.stderr.write(f"{LOG_PREFIX} ERRO {context}: {type(exc).__name__}: {exc}\n")
