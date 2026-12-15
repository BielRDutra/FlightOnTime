"""Limitadores contra abuso: taxa de requisições e streams simultâneos por IP."""

from __future__ import annotations

import threading
import time
from typing import Dict, List


class RateLimiter:
    """Janela deslizante simples por IP."""

    def __init__(self, max_requests: int, window_s: float, max_tracked_ips: int):
        self._max_requests = max_requests
        self._window_s = window_s
        self._max_tracked_ips = max_tracked_ips
        self._lock = threading.Lock()
        self._buckets: Dict[str, List[float]] = {}

    def is_limited(self, ip: str) -> bool:
        """Registra a requisição e informa se o IP ultrapassou o limite."""
        now = time.time()
        with self._lock:
            bucket = [t for t in self._buckets.get(ip, []) if now - t < self._window_s]
            limited = len(bucket) >= self._max_requests
            if not limited:
                bucket.append(now)
            self._buckets[ip] = bucket
            if len(self._buckets) > self._max_tracked_ips:
                self._evict_idle(now)
            return limited

    def _evict_idle(self, now: float) -> None:
        idle = [ip for ip, hits in self._buckets.items() if not hits or now - hits[-1] > self._window_s]
        for ip in idle:
            self._buckets.pop(ip, None)


class StreamSlots:
    """Controla quantos streams de áudio cada IP (e o servidor) mantém abertos."""

    def __init__(self, max_per_ip: int, max_total: int):
        self._max_per_ip = max_per_ip
        self._max_total = max_total
        self._lock = threading.Lock()
        self._by_ip: Dict[str, int] = {}
        self._total = 0

    def acquire(self, ip: str) -> bool:
        with self._lock:
            if self._total >= self._max_total or self._by_ip.get(ip, 0) >= self._max_per_ip:
                return False
            self._by_ip[ip] = self._by_ip.get(ip, 0) + 1
            self._total += 1
            return True

    def release(self, ip: str) -> None:
        with self._lock:
            remaining = self._by_ip.get(ip, 0) - 1
            if remaining <= 0:
                self._by_ip.pop(ip, None)
            else:
                self._by_ip[ip] = remaining
            self._total = max(0, self._total - 1)
