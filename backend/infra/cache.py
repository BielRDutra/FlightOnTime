"""Cache em memória com tempo de expiração, seguro para várias threads."""

from __future__ import annotations

import threading
import time
from typing import Callable, Generic, Optional, TypeVar

T = TypeVar("T")


class TTLCache(Generic[T]):
    """Guarda um único valor por ``ttl_s`` segundos.

    O valor só é armazenado quando ``should_store`` aprova, o que evita
    guardar respostas de erro das APIs externas.
    """

    def __init__(self, ttl_s: float, should_store: Callable[[T], bool] = lambda _value: True):
        self._ttl_s = ttl_s
        self._should_store = should_store
        self._lock = threading.Lock()
        self._value: Optional[T] = None
        self._stored_at = 0.0

    def get_or_compute(self, producer: Callable[[], T], force: bool = False) -> T:
        if not force:
            cached = self._get_fresh()
            if cached is not None:
                return cached
        value = producer()
        if self._should_store(value):
            with self._lock:
                self._value = value
                self._stored_at = time.time()
        return value

    def _get_fresh(self) -> Optional[T]:
        with self._lock:
            if self._value is not None and (time.time() - self._stored_at) < self._ttl_s:
                return self._value
        return None


def is_ok_payload(payload: dict) -> bool:
    """Critério padrão: só guarda payloads com ``"ok": True``."""
    return bool(payload.get("ok"))
