"""Cache em memória com tempo de expiração, seguro para várias threads."""

from __future__ import annotations

import threading
import time
from collections import OrderedDict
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


class KeyedTTLCache(Generic[T]):
    """Um ``TTLCache`` por chave (ex.: por aeroporto), com limite de chaves guardadas."""

    def __init__(self, ttl_s: float, should_store: Callable[[T], bool] = lambda _value: True, max_keys: int = 32):
        self._ttl_s = ttl_s
        self._should_store = should_store
        self._max_keys = max_keys
        self._lock = threading.Lock()
        self._caches: "OrderedDict[str, TTLCache[T]]" = OrderedDict()

    def get_or_compute(self, key: str, producer: Callable[[], T]) -> T:
        return self._cache_for(key).get_or_compute(producer)

    def _cache_for(self, key: str) -> "TTLCache[T]":
        with self._lock:
            cache = self._caches.pop(key, None) or TTLCache(self._ttl_s, self._should_store)
            self._caches[key] = cache  # mais recente no fim
            while len(self._caches) > self._max_keys:
                self._caches.popitem(last=False)
            return cache


def is_ok_payload(payload: dict) -> bool:
    """Critério padrão: só guarda payloads com ``"ok": True``."""
    return bool(payload.get("ok"))
