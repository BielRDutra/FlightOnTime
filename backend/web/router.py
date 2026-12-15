"""Tabela de rotas: associa (método HTTP, caminho) a uma ação."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Dict, Optional, Tuple

API_PREFIX = "/api/"

Action = Callable[..., None]


@dataclass(frozen=True)
class Route:
    method: str
    path: str
    action: Action
    rate_limited: bool = True


class Router:
    def __init__(self) -> None:
        self._routes: Dict[Tuple[str, str], Route] = {}

    def add(self, method: str, path: str, action: Action, rate_limited: bool = True) -> None:
        key = (method.upper(), path)
        if key in self._routes:
            raise ValueError(f"Rota duplicada: {method} {path}")
        self._routes[key] = Route(method.upper(), path, action, rate_limited)

    def get(self, path: str, action: Action, rate_limited: bool = True) -> None:
        self.add("GET", path, action, rate_limited)

    def head(self, path: str, action: Action, rate_limited: bool = True) -> None:
        self.add("HEAD", path, action, rate_limited)

    def post(self, path: str, action: Action, rate_limited: bool = True) -> None:
        self.add("POST", path, action, rate_limited)

    def resolve(self, method: str, path: str) -> Optional[Route]:
        return self._routes.get((method.upper(), path))


def is_api_path(path: str) -> bool:
    return path.startswith(API_PREFIX)
