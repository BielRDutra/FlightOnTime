"""Receptores reais de fonia VHF (Icecast / MP3) em operação no Brasil."""

from __future__ import annotations

from typing import Mapping

DEFAULT_STATION_ID = "BSB_1285"

ATC_STREAMS: Mapping[str, str] = {
    "BSB_1285": "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB",
    "BSB_1340": "https://ssl1.transmissaodigital.com:20107/134.0RCB",
    "SP_12905": "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB",
    "SP_12045": "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB",
    "SP_1349": "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB",
    "SP_13385": "https://ssl1.transmissaodigital.com:20106/APP133.85RCB",
    "CWB_1351": "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta",
    "VCP_13625": "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB",
}

