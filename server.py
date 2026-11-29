#!/usr/bin/env python3
"""
BSB Alternados Radar - Servidor Web e Proxy ADS-B/METAR.
Serve o PWA estático e atua como proxy opcional para APIs públicas de ADS-B e METAR.
"""

import json
import mimetypes
import os
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_PORT = int(os.environ.get("PORT", "8080"))

mimetypes.add_type("application/vnd.android.package-archive", ".apk")

APK_FILENAME = "Flight-on-time.apk"
APK_PATH = BASE_DIR / APK_FILENAME
GITHUB_REPO_WEB = "https://github.com/BielRDutra/FlightOnTime"
GITHUB_RAW_APK_URL = "https://github.com/BielRDutra/FlightOnTime/raw/main/Flight-on-time.apk"
GITHUB_RELEASES_URL = "https://github.com/BielRDutra/FlightOnTime/releases/latest"

APK_SYNC_LOCK = threading.Lock()
_LAST_APK_SYNC_TS = 0.0
_LAST_APK_SYNC_NOTE = ""

_ATC_STATUS_LOCK = threading.Lock()
_ATC_STATUS_CACHE = {"ts": 0.0, "data": None}

# Coordenadas de referência de Brasília (SBBR)
SBBR_LAT = -15.8711
SBBR_LON = -47.9186
RADIUS_NM = 250

# Bounding box aproximado (~250+ NM ao redor de SBBR)
FR24_URL = (
    "https://data-cloud.flightradar24.com/zones/fcgi/feed.js"
    "?bounds=-9.5,-21.5,-54.5,-42.0&faa=1&satellite=1&mlat=1&flarm=1"
    "&adsb=1&gnd=1&air=1&vehicles=0&estimated=1&maxage=14400&gliders=0&stats=1"
)
ADSB_FI_URL = f"https://opendata.adsb.fi/api/v2/lat/{SBBR_LAT}/lon/{SBBR_LON}/dist/{RADIUS_NM}"
ADSB_LOL_URL = f"https://api.adsb.lol/v2/point/{SBBR_LAT}/{SBBR_LON}/{RADIUS_NM}"
OPENSKY_URL = (
    "https://opensky-network.org/api/states/all"
    "?lamin=-21.5&lomin=-54.5&lamax=-9.5&lomax=-42.0"
)
ADSB_LOL_ROUTESET_URL = "https://api.adsb.lol/api/0/routeset"
METAR_URL = (
    "https://aviationweather.gov/api/data/metar"
    "?ids=SBBR,SBGO,SBCF,SBUL,SBPJ&format=json"
)

# Streams reais de fonia VHF (Icecast / MP3) em operação no Brasil
ATC_STREAMS = {
    "BSB_1285": "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB",
    "BSB_1340": "https://ssl1.transmissaodigital.com:20107/134.0RCB",
    "SP_12905": "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB",
    "SP_12045": "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB",
    "SP_1349": "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB",
    "SP_13385": "https://ssl1.transmissaodigital.com:20106/APP133.85RCB",
    "CWB_1351": "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta",
    "VCP_13625": "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB",
}

# Mapeamento IATA -> ICAO para aeroportos que operam na região de Brasília
IATA_TO_ICAO = {
    "BSB": "SBBR", "GYN": "SBGO", "CNF": "SBCF", "PLU": "SBBH", "UDI": "SBUL",
    "PMW": "SBPJ", "GRU": "SBGR", "CGH": "SBSP", "VCP": "SBKP", "SDU": "SBRJ",
    "GIG": "SBGL", "SSA": "SBSV", "REC": "SBRF", "FOR": "SBFZ", "BEL": "SBBE",
    "MAO": "SBEG", "BVB": "SBBV", "CWB": "SBCT", "POA": "SBPA", "FLN": "SBFL",
    "CGB": "SBCY", "CGR": "SBCG", "RAO": "SBRP", "SJP": "SBSR", "BPS": "SBPS",
    "IOS": "SBIL", "VDC": "SBVC", "MCZ": "SBMO", "AJU": "SBAR", "NAT": "SBSG",
    "JPA": "SBJP", "THE": "SBTE", "SLZ": "SBSL", "IMP": "SBIZ", "MAB": "SBMA",
    "STM": "SBSN", "PVH": "SBPV", "RBR": "SBRB", "MCP": "SBMQ", "JDO": "SBJU",
    "PNZ": "SBPL", "BRA": "SNBR", "AUX": "SWGN", "ROO": "SWRD", "OPS": "SWSI",
    "ATM": "SBHT", "CKS": "SBCJ", "JTC": "SBAE", "MGF": "SBMG", "LDB": "SBLO",
    "IGU": "SBFI", "NVT": "SBNF", "JOI": "SBJV", "XAP": "SBCH", "VIX": "SBVT",
    "CAC": "SBCA", "PPB": "SBDN", "ARU": "SBAU", "RIA": "SBSM", "CLV": "SBCN",
    "RVD": "SWLC", "BYO": "SBDB",
    "MIA": "KMIA", "MCO": "KMCO", "ATL": "KATL", "IAH": "KIAH", "DFW": "KDFW",
    "JFK": "KJFK", "BOG": "SKBO", "PTY": "MPTO", "LIM": "SPJC", "SCL": "SCEL",
    "EZE": "SAEZ", "AEP": "SABE", "MVD": "SUMU", "ASU": "SGAS", "VVI": "SLVR",
    "LIS": "LPPT", "MAD": "LEMD", "CDG": "LFPG", "FRA": "EDDF", "LHR": "EGLL",
    "DOH": "OTHH", "DXB": "OMDB", "CUN": "MMUN", "PUJ": "MDPC",
}

# Garante MIME types corretos para PWA
mimetypes.add_type("application/manifest+json", ".json")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")


def _ssl_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    return ctx


def fetch_json(url: str, method: str = "GET", body: dict = None, timeout: float = 5.5):
    """Faz requisição HTTP/HTTPS retornando JSON decodificado."""
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        "Accept": "application/json",
    }
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout, context=_ssl_context()) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw)


def _iata_to_icao(code: str) -> str:
    clean = str(code or "").strip().upper()
    if not clean:
        return ""
    if len(clean) == 3:
        return IATA_TO_ICAO.get(clean, clean)
    return clean


def normalize_fr24(payload: dict) -> list:
    """Converte o feed do Flightradar24 para o formato unificado ADS-B."""
    aircraft = []
    for _key, val in payload.items():
        if not isinstance(val, list) or len(val) < 17:
            continue
        lat = val[1]
        lon = val[2]
        if lat is None or lon is None:
            continue

        hex_code = str(val[0] or "").strip().lower()
        reg = str(val[9] or "").strip().upper() or None
        callsign = str(val[16] or val[13] or reg or hex_code).strip().upper()
        on_ground = bool(val[14])
        alt_val = val[4]
        alt_baro = "ground" if on_ground else (round(alt_val) if alt_val is not None else None)
        squawk = str(val[6] or "").strip() or None
        ac_type = str(val[8] or "").strip().upper() or None
        origin = _iata_to_icao(val[11]) or None
        destination = _iata_to_icao(val[12]) or None

        aircraft.append(
            {
                "hex": hex_code,
                "flight": callsign,
                "lat": lat,
                "lon": lon,
                "alt_baro": alt_baro,
                "alt_geom": None,
                "gs": round(float(val[5]), 1) if val[5] is not None else None,
                "track": round(float(val[3]), 1) if val[3] is not None else None,
                "baro_rate": round(float(val[15])) if val[15] is not None else None,
                "squawk": squawk,
                "r": reg,
                "t": ac_type,
                "origin": origin,
                "destination": destination,
                "source": "FR24",
                "seen": 0,
            }
        )
    return aircraft


def normalize_adsb_v2(payload: dict, source_name: str) -> list:
    """Normaliza respostas no padrão ADS-B Exchange v2 (ac ou aircraft)."""
    items = payload.get("ac")
    if items is None:
        items = payload.get("aircraft") or []
    aircraft = []
    for item in items:
        if item.get("lat") is None or item.get("lon") is None:
            continue
        aircraft.append(
            {
                "hex": str(item.get("hex") or "").strip().lower(),
                "flight": str(item.get("flight") or item.get("r") or "").strip().upper(),
                "lat": item.get("lat"),
                "lon": item.get("lon"),
                "alt_baro": item.get("alt_baro"),
                "alt_geom": item.get("alt_geom"),
                "gs": item.get("gs"),
                "track": item.get("track"),
                "baro_rate": item.get("baro_rate"),
                "squawk": item.get("squawk"),
                "r": str(item.get("r") or "").strip().upper() or None,
                "t": str(item.get("t") or "").strip().upper() or None,
                "origin": None,
                "destination": None,
                "source": source_name,
                "seen": item.get("seen", 0),
            }
        )
    return aircraft


def normalize_opensky(payload: dict) -> list:
    """Converte o formato de states do OpenSky para o formato padronizado ADS-B v2."""
    states = payload.get("states") or []
    aircraft = []
    for st in states:
        # [0]icao24, [1]callsign, [2]origin_country, [3]time_position, [4]last_contact,
        # [5]lon, [6]lat, [7]baro_altitude(m), [8]on_ground, [9]velocity(m/s),
        # [10]true_track, [11]vertical_rate(m/s), [12]sensors, [13]geo_altitude(m),
        # [14]squawk, [15]spi, [16]position_source
        if len(st) < 12:
            continue
        lon = st[5]
        lat = st[6]
        if lat is None or lon is None:
            continue
        baro_m = st[7]
        vel_ms = st[9]
        vrate_ms = st[11]
        aircraft.append(
            {
                "hex": str(st[0] or "").strip().lower(),
                "flight": str(st[1] or "").strip().upper(),
                "lat": lat,
                "lon": lon,
                "alt_baro": "ground" if st[8] else (round(baro_m * 3.28084) if baro_m is not None else None),
                "alt_geom": round(st[13] * 3.28084) if len(st) > 13 and st[13] is not None else None,
                "gs": round(vel_ms * 1.94384, 1) if vel_ms is not None else None,
                "track": round(st[10], 1) if st[10] is not None else None,
                "baro_rate": round(vrate_ms * 196.8504) if vrate_ms is not None else None,
                "squawk": st[14] if len(st) > 14 else None,
                "r": None,
                "t": None,
                "origin": None,
                "destination": None,
                "source": "OpenSky",
                "seen": 0,
            }
        )
    return aircraft


def _fetch_single_source(name: str):
    """Busca e normaliza uma única fonte ADS-B."""
    if name == "FR24":
        return name, normalize_fr24(fetch_json(FR24_URL, timeout=5.5))
    if name == "ADSB.fi":
        return name, normalize_adsb_v2(fetch_json(ADSB_FI_URL, timeout=5.5), "ADSB.fi")
    if name == "ADSB.lol":
        return name, normalize_adsb_v2(fetch_json(ADSB_LOL_URL, timeout=5.5), "ADSB.lol")
    if name == "OpenSky":
        return name, normalize_opensky(fetch_json(OPENSKY_URL, timeout=6.0))
    return name, []


def fetch_adsb_merged() -> dict:
    """Consulta todas as fontes ADS-B em paralelo e faz merge/deduplicação."""
    source_order = ["OpenSky", "FR24", "ADSB.lol", "ADSB.fi"]
    results_by_source = {}
    errors = []

    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = {executor.submit(_fetch_single_source, name): name for name in source_order}
        for fut in as_completed(futures):
            name = futures[fut]
            try:
                src_name, ac_list = fut.result()
                results_by_source[src_name] = ac_list
            except Exception as exc:
                errors.append(f"{name}: {exc}")

    if not results_by_source:
        return {
            "ok": False,
            "fallback_client": True,
            "errors": errors,
            "ac": [],
        }

    merged = {}
    active_sources = []
    # Ordem de prioridade de telemetria: OpenSky -> FR24 -> ADSB.lol -> ADSB.fi
    for src_name in source_order:
        ac_list = results_by_source.get(src_name)
        if not ac_list:
            continue
        active_sources.append(src_name)
        for item in ac_list:
            dedup_key = item.get("hex") or item.get("flight") or item.get("r")
            if not dedup_key:
                continue
            existing = merged.get(dedup_key)
            if not existing:
                merged[dedup_key] = dict(item)
                continue

            # Atualiza posição e telemetria com a fonte de maior prioridade sem perder metadados
            for pos_field in ("lat", "lon", "alt_baro", "gs", "track", "baro_rate", "source"):
                if item.get(pos_field) is not None:
                    existing[pos_field] = item[pos_field]
            for meta_field in ("flight", "alt_geom", "squawk", "r", "t", "origin", "destination"):
                if item.get(meta_field):
                    existing[meta_field] = item[meta_field]

    # Ordena fontes ativas deixando FR24 em primeiro na exibição
    display_order = [s for s in ["FR24", "ADSB.fi", "ADSB.lol", "OpenSky"] if s in active_sources]
    sources_label = " + ".join(display_order) if display_order else "Sem fontes"

    return {
        "ok": True,
        "source": sources_label,
        "sources_active": display_order,
        "now": time.time(),
        "ac": list(merged.values()),
        "errors": errors,
    }


def _get_lan_ip() -> str:
    """Detecta o IP local da rede Wi-Fi/LAN para download direto no celular."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except Exception:
        pass
    return "127.0.0.1"


def _git_env() -> dict:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env.setdefault("GIT_SSH_COMMAND", "ssh -o BatchMode=yes -o ConnectTimeout=8")
    return env


def _get_apk_info():
    """Retorna (ready, size_bytes, source_kind) do APK local ou em origin/main."""
    if APK_PATH.is_file():
        return True, APK_PATH.stat().st_size, "local"
    try:
        res = subprocess.run(
            ["git", "cat-file", "-s", f"origin/main:{APK_FILENAME}"],
            cwd=str(BASE_DIR),
            capture_output=True,
            text=True,
            timeout=5,
        )
        if res.returncode == 0 and res.stdout.strip().isdigit():
            return True, int(res.stdout.strip()), "origin/main"
    except Exception:
        pass
    return False, 0, "none"


def _sync_apk_from_origin(force: bool = False) -> str:
    """Busca o APK compilado no origin/main sem travar chamadas concorrentes."""
    global _LAST_APK_SYNC_TS, _LAST_APK_SYNC_NOTE
    with APK_SYNC_LOCK:
        now = time.time()
        cooldown = 2.0 if force else 15.0
        if (now - _LAST_APK_SYNC_TS) < cooldown and _LAST_APK_SYNC_NOTE:
            return _LAST_APK_SYNC_NOTE

        _LAST_APK_SYNC_TS = now
        try:
            fetch_res = subprocess.run(
                ["git", "fetch", "origin", "main", "--quiet"],
                cwd=str(BASE_DIR),
                env=_git_env(),
                capture_output=True,
                text=True,
                timeout=12,
            )
            if fetch_res.returncode != 0:
                _LAST_APK_SYNC_NOTE = "Falha temporária ao consultar o GitHub; tente novamente em instantes."
                return _LAST_APK_SYNC_NOTE

            has_blob = subprocess.run(
                ["git", "cat-file", "-e", f"origin/main:{APK_FILENAME}"],
                cwd=str(BASE_DIR),
                capture_output=True,
                text=True,
                timeout=5,
            )
            if has_blob.returncode == 0:
                status_res = subprocess.run(
                    ["git", "status", "--porcelain"],
                    cwd=str(BASE_DIR),
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if status_res.returncode == 0 and not status_res.stdout.strip():
                    subprocess.run(
                        ["git", "merge", "--ff-only", "origin/main", "--quiet"],
                        cwd=str(BASE_DIR),
                        capture_output=True,
                        text=True,
                        timeout=8,
                    )
                _LAST_APK_SYNC_NOTE = "APK pronto para download direto."
            else:
                _LAST_APK_SYNC_NOTE = "GitHub Actions ainda compilando o APK (~2 min após o push)."
        except subprocess.TimeoutExpired:
            _LAST_APK_SYNC_NOTE = "Tempo limite ao consultar o GitHub; tente clicar em Atualizar."
        except Exception as exc:
            _LAST_APK_SYNC_NOTE = f"Erro ao verificar APK: {exc}"
        return _LAST_APK_SYNC_NOTE


def get_apk_status_payload(port: int, sync: bool = False) -> dict:
    """Retorna metadados de disponibilidade e links diretos do APK Android."""
    render_url = (os.environ.get("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")
    is_render = bool(os.environ.get("RENDER") or render_url)

    ready, size_bytes, source_kind = _get_apk_info()
    sync_note = ""
    if is_render:
        sync_note = (
            "APK pronto para download direto."
            if ready
            else "APK ainda não publicado neste deploy."
        )
    elif sync or not ready:
        sync_note = _sync_apk_from_origin(force=sync)
        ready, size_bytes, source_kind = _get_apk_info()
    else:
        sync_note = "APK local pronto para download."

    if render_url:
        lan_base = render_url
    else:
        lan_ip = _get_lan_ip()
        lan_base = f"http://{lan_ip}:{port}"
    size_mb = round(size_bytes / (1024 * 1024), 2) if size_bytes > 0 else 0.0

    return {
        "ok": True,
        "ready": ready,
        "filename": APK_FILENAME,
        "size_bytes": size_bytes,
        "size_mb": size_mb,
        "source_kind": source_kind,
        "download_url": f"/{APK_FILENAME}",
        "lan_url": f"{lan_base}/{APK_FILENAME}",
        "lan_app_url": f"{lan_base}/",
        "github_raw_url": GITHUB_RAW_APK_URL,
        "github_releases_url": GITHUB_RELEASES_URL,
        "github_actions_url": f"{GITHUB_REPO_WEB}/actions",
        "sync_note": sync_note,
    }


def _probe_single_atc_stream(station_id: str, url: str) -> dict:
    """Testa conectividade e latência de um receptor VHF em paralelo."""
    t0 = time.time()
    try:
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "Mozilla/5.0", "Icy-MetaData": "0"},
        )
        with urllib.request.urlopen(req, timeout=3.5, context=_ssl_context()) as upstream:
            status = getattr(upstream, "status", 200)
            chunk = upstream.read(256)
            latency_ms = max(1, int((time.time() - t0) * 1000))
            online = (status == 200 and len(chunk) > 0)
            return {
                "station": station_id,
                "online": online,
                "latency_ms": latency_ms,
                "status": status,
            }
    except Exception as exc:
        latency_ms = max(1, int((time.time() - t0) * 1000))
        return {
            "station": station_id,
            "online": False,
            "latency_ms": latency_ms,
            "error": str(exc),
        }


def check_atc_streams_status(force: bool = False) -> dict:
    """Retorna disponibilidade e latência dos receptores VHF com cache de 30s."""
    with _ATC_STATUS_LOCK:
        now = time.time()
        if not force and _ATC_STATUS_CACHE["data"] is not None and (now - _ATC_STATUS_CACHE["ts"]) < 30.0:
            return _ATC_STATUS_CACHE["data"]

    results = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {
            pool.submit(_probe_single_atc_stream, station_id, url): station_id
            for station_id, url in ATC_STREAMS.items()
        }
        for fut in as_completed(futures):
            res = fut.result()
            results[res["station"]] = res

    payload = {
        "ok": True,
        "checked_at": time.time(),
        "stations": results,
    }
    with _ATC_STATUS_LOCK:
        _ATC_STATUS_CACHE["ts"] = time.time()
        _ATC_STATUS_CACHE["data"] = payload
    return payload


class RadarRequestHandler(SimpleHTTPRequestHandler):
    """Handler HTTP para arquivos estáticos PWA e rotas /api/*."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def _send_json(self, payload: dict, status: int = HTTPStatus.OK):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def do_HEAD(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            return
        if path == "/":
            self.path = "/index.html"
        super().do_HEAD()

    def do_GET(self):
        path = self.path.split("?", 1)[0]

        if path == "/api/health":
            self._send_json(
                {
                    "ok": True,
                    "service": "bsb-alternados-radar",
                    "port": self.server.server_port,
                    "airport": "SBBR",
                }
            )
            return

        if path == "/api/apk-status":
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            force_sync = (qs.get("sync") or ["0"])[0] in ("1", "true", "yes")
            self._send_json(get_apk_status_payload(self.server.server_port, sync=force_sync))
            return

        if path == f"/{APK_FILENAME}":
            ready, size_bytes, source_kind = _get_apk_info()
            if not ready:
                _sync_apk_from_origin(force=True)
                ready, size_bytes, source_kind = _get_apk_info()
            if not ready:
                self._send_json(
                    {
                        "ok": False,
                        "error": "APK ainda não disponível. Aguarde o GitHub Actions terminar (~2 min) e tente atualizar.",
                    },
                    status=HTTPStatus.NOT_FOUND,
                )
                return

            if source_kind == "local":
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/vnd.android.package-archive")
                self.send_header("Content-Length", str(size_bytes))
                self.send_header("Content-Disposition", f'attachment; filename="{APK_FILENAME}"')
                self.end_headers()
                try:
                    with open(APK_PATH, "rb") as fh:
                        while True:
                            chunk = fh.read(65536)
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    pass
                return

            try:
                proc = subprocess.Popen(
                    ["git", "cat-file", "blob", f"origin/main:{APK_FILENAME}"],
                    cwd=str(BASE_DIR),
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                )
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "application/vnd.android.package-archive")
                self.send_header("Content-Length", str(size_bytes))
                self.send_header("Content-Disposition", f'attachment; filename="{APK_FILENAME}"')
                self.end_headers()
                if proc.stdout is not None:
                    while True:
                        chunk = proc.stdout.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                proc.wait(timeout=10)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as exc:
                try:
                    self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.INTERNAL_SERVER_ERROR)
                except Exception:
                    pass
            return

        if path == "/api/adsb":
            result = fetch_adsb_merged()
            self._send_json(result)
            return

        if path == "/api/metar":
            try:
                data = fetch_json(METAR_URL, timeout=6.0)
                self._send_json({"ok": True, "source": "aviationweather.gov", "metars": data})
            except Exception as exc:
                self._send_json(
                    {
                        "ok": False,
                        "fallback_client": True,
                        "error": str(exc),
                        "metars": [],
                    }
                )
            return

        if path == "/api/atc-status":
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            force = (qs.get("force") or ["0"])[0] in ("1", "true", "yes")
            self._send_json(check_atc_streams_status(force=force))
            return

        if path == "/api/atc-stream":
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            station = (qs.get("station") or ["BSB_1285"])[0]
            stream_url = ATC_STREAMS.get(station)
            if not stream_url:
                self._send_json({"ok": False, "error": "Unknown ATC station"}, status=HTTPStatus.NOT_FOUND)
                return

            try:
                req = urllib.request.Request(
                    stream_url,
                    headers={"User-Agent": "Mozilla/5.0", "Icy-MetaData": "0"},
                )
                with urllib.request.urlopen(req, timeout=45.0, context=_ssl_context()) as upstream:
                    self.send_response(HTTPStatus.OK)
                    self.send_header("Content-Type", upstream.headers.get("Content-Type", "audio/mpeg"))
                    self.send_header("X-Accel-Buffering", "no")
                    self.send_header("Connection", "keep-alive")
                    self.end_headers()
                    while True:
                        chunk = upstream.read(4096)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as exc:
                try:
                    self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_GATEWAY)
                except Exception:
                    pass
            return

        if path == "/":
            self.path = "/index.html"

        super().do_GET()

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/routes":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw_body = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
                req_json = json.loads(raw_body)
                planes = req_json.get("planes") or []
                if not planes:
                    self._send_json({"ok": True, "routes": []})
                    return

                data = fetch_json(
                    ADSB_LOL_ROUTESET_URL,
                    method="POST",
                    body={"planes": planes[:40]},
                    timeout=6.0,
                )
                self._send_json({"ok": True, "routes": data})
            except Exception as exc:
                self._send_json(
                    {
                        "ok": False,
                        "fallback_client": True,
                        "error": str(exc),
                        "routes": [],
                    }
                )
            return

        self._send_json({"ok": False, "error": "Not found"}, status=HTTPStatus.NOT_FOUND)

    def log_message(self, format, *args):
        # Mantém logs concisos no terminal
        sys.stderr.write(f"[BSB-Radar] {self.address_string()} - {format % args}\n")


def main():
    port = DEFAULT_PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass

    ThreadingHTTPServer.allow_reuse_address = True
    server = ThreadingHTTPServer(("0.0.0.0", port), RadarRequestHandler)
    print(f"Flight on time rodando em http://0.0.0.0:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.", flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
