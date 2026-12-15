#!/usr/bin/env python3
"""Flight on time - ponto de entrada do servidor web e proxy ADS-B/METAR.

Uso: ``python3 server.py [porta]`` (padrão: variável PORT ou 8080).
A implementação fica no pacote ``backend/``.
"""

from __future__ import annotations

import sys
from typing import List, Optional

from backend.app import run
from backend.config import Settings


def _parse_port(argv: List[str]) -> Optional[int]:
    if len(argv) > 1:
        try:
            return int(argv[1])
        except ValueError:
            pass
    return None


def main() -> None:
    run(Settings.from_env(port_override=_parse_port(sys.argv)))


if __name__ == "__main__":
    main()
