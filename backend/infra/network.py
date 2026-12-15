"""Utilitários de rede local."""

from __future__ import annotations

import socket

LOOPBACK_FALLBACK = "127.0.0.1"
_PROBE_ADDRESS = ("8.8.8.8", 80)  # nenhum pacote é enviado: só escolhe a interface de saída


def get_lan_ip() -> str:
    """Detecta o IP da rede Wi-Fi/LAN (para abrir o app pelo celular)."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(_PROBE_ADDRESS)
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return LOOPBACK_FALLBACK
