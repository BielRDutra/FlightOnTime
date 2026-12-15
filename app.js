/* ============================================================================
 * Flight on time Radar — Monitoramento ADS-B & METAR de Órbitas e Arremetidas (SBBR)
 * ============================================================================ */

(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. Referências Geográficas & Aeronáuticas
  // ---------------------------------------------------------------------------
  const SBBR = {
    icao: "SBBR",
    name: "Brasília (Pres. Juscelino Kubitschek)",
    city: "Brasília",
    lat: -15.8711,
    lon: -47.9186,
    elevFt: 3497,
    // Pistas reais aproximadas 11L/29R (Norte) e 11R/29L (Sul) - rumo verdadeiro ~088° / 268°
    runways: [
      {
        name1: "11L",
        name2: "29R",
        lat1: -15.8628,
        lon1: -47.9348,
        lat2: -15.8616,
        lon2: -47.9049,
        trueHdg1: 88,
        trueHdg2: 268
      },
      {
        name1: "11R",
        name2: "29L",
        lat1: -15.8794,
        lon1: -47.9372,
        lat2: -15.8781,
        lon2: -47.9064,
        trueHdg1: 88,
        trueHdg2: 268
      }
    ]
  };

  const REGIONAL_AIRPORTS = {
    SBGO: { icao: "SBGO", name: "Goiânia (Santa Genoveva)", city: "Goiânia", lat: -16.6320, lon: -49.2207, elevFt: 2450 },
    SBCF: { icao: "SBCF", name: "Confins (BH International)", city: "Confins/BH", lat: -19.6244, lon: -43.9719, elevFt: 2715 },
    SBUL: { icao: "SBUL", name: "Uberlândia (Ten. Cel. Av. César Bombonato)", city: "Uberlândia", lat: -18.8836, lon: -48.2253, elevFt: 3094 },
    SBPJ: { icao: "SBPJ", name: "Palmas (Brig. Lysias Rodrigues)", city: "Palmas", lat: -10.2915, lon: -48.3570, elevFt: 774 }
  };

  const AIRPORTS_LOOKUP = Object.assign({ SBBR }, REGIONAL_AIRPORTS, {
    SBGR: { icao: "SBGR", city: "Guarulhos", lat: -23.4356, lon: -46.4731 },
    SBSP: { icao: "SBSP", city: "Congonhas", lat: -23.6261, lon: -46.6564 },
    SBGL: { icao: "SBGL", city: "Galeão/Rio", lat: -22.8099, lon: -43.2505 },
    SBRJ: { icao: "SBRJ", city: "Santos Dumont", lat: -22.9105, lon: -43.1631 },
    SBKP: { icao: "SBKP", city: "Viracopos", lat: -23.0074, lon: -47.1345 },
    SBSV: { icao: "SBSV", city: "Salvador", lat: -12.9086, lon: -38.3225 },
    SBRF: { icao: "SBRF", city: "Recife", lat: -8.1265, lon: -34.9236 },
    SBFZ: { icao: "SBFZ", city: "Fortaleza", lat: -3.7763, lon: -38.5326 },
    SBBE: { icao: "SBBE", city: "Belém", lat: -1.3792, lon: -48.4763 },
    SBEG: { icao: "SBEG", city: "Manaus", lat: -3.0386, lon: -60.0497 },
    SBBV: { icao: "SBBV", city: "Boa Vista", lat: 2.8463, lon: -60.6901 },
    SBCT: { icao: "SBCT", city: "Curitiba", lat: -25.5285, lon: -49.1758 },
    SBPA: { icao: "SBPA", city: "Porto Alegre", lat: -29.9944, lon: -51.1714 },
    SBFL: { icao: "SBFL", city: "Florianópolis", lat: -27.6703, lon: -48.5525 },
    SBCY: { icao: "SBCY", city: "Cuiabá", lat: -15.6529, lon: -56.1167 },
    SBCG: { icao: "SBCG", city: "Campo Grande", lat: -20.4687, lon: -54.6725 },
    SBRP: { icao: "SBRP", city: "Ribeirão Preto", lat: -21.1364, lon: -47.7767 },
    SBSR: { icao: "SBSR", city: "São José do Rio Preto", lat: -20.8166, lon: -49.4065 },
    SBMO: { icao: "SBMO", city: "Maceió", lat: -9.5108, lon: -35.7917 },
    SBSG: { icao: "SBSG", city: "Natal", lat: -5.7681, lon: -35.3761 },
    SBTE: { icao: "SBTE", city: "Teresina", lat: -5.0599, lon: -42.8235 },
    SBSL: { icao: "SBSL", city: "São Luís", lat: -2.5854, lon: -44.2341 },
    SBLO: { icao: "SBLO", city: "Londrina", lat: -23.3336, lon: -51.1301 },
    SBMG: { icao: "SBMG", city: "Maringá", lat: -23.4794, lon: -52.0122 },
    SBFI: { icao: "SBFI", city: "Foz do Iguaçu", lat: -25.5962, lon: -54.4872 },
    SBVT: { icao: "SBVT", city: "Vitória", lat: -20.2581, lon: -40.2864 },
    SAEZ: { icao: "SAEZ", city: "Ezeiza/Buenos Aires", lat: -34.8222, lon: -58.5358 },
    SABE: { icao: "SABE", city: "Aeroparque/Buenos Aires", lat: -34.5592, lon: -58.4156 },
    SCEL: { icao: "SCEL", city: "Santiago", lat: -33.3930, lon: -70.7858 },
    SUMU: { icao: "SUMU", city: "Montevidéu", lat: -34.8384, lon: -56.0308 },
    SGAS: { icao: "SGAS", city: "Assunção", lat: -25.2399, lon: -57.5191 },
    SKBO: { icao: "SKBO", city: "Bogotá", lat: 4.7016, lon: -74.1469 },
    MPTO: { icao: "MPTO", city: "Panamá", lat: 9.0714, lon: -79.3835 },
    SPJC: { icao: "SPJC", city: "Lima", lat: -12.0219, lon: -77.1143 },
    KMIA: { icao: "KMIA", city: "Miami", lat: 25.7959, lon: -80.2870 },
    KMCO: { icao: "KMCO", city: "Orlando", lat: 28.4312, lon: -81.3081 },
    KATL: { icao: "KATL", city: "Atlanta", lat: 33.6407, lon: -84.4277 },
    KJFK: { icao: "KJFK", city: "Nova York", lat: 40.6413, lon: -73.7781 },
    LPPT: { icao: "LPPT", city: "Lisboa", lat: 38.7742, lon: -9.1342 },
    LEMD: { icao: "LEMD", city: "Madri", lat: 40.4983, lon: -3.5676 }
  });

  const AIRLINE_MAP = {
    TAM: "LATAM Brasil",
    LAN: "LATAM Airlines",
    GLO: "GOL Linhas Aéreas",
    AZU: "Azul Linhas Aéreas",
    ACN: "Azul Conecta",
    PTB: "Voepass",
    FAB: "Força Aérea Brasileira",
    BRS: "Força Aérea Brasileira",
    TTL: "Total Linhas Aéreas",
    SID: "Sideral Air Cargo",
    DAE: "DHL Aero Expreso",
    DHK: "DHL Air",
    MGL: "Modern Logistics",
    GTI: "Atlas Air",
    FDX: "FedEx Express",
    UPS: "UPS Airlines",
    ONE: "Avianca",
    AVA: "Avianca",
    TAP: "TAP Air Portugal",
    CMP: "Copa Airlines",
    AAL: "American Airlines",
    IBE: "Iberia",
    AEA: "Air Europa",
    QTR: "Qatar Airways",
    ARG: "Aerolíneas Argentinas",
    AFR: "Air France",
    KLM: "KLM",
    DLH: "Lufthansa",
    UAL: "United Airlines",
    DAL: "Delta Air Lines",
    BOV: "Boliviana de Aviación"
  };

  const AIRLINE_FILTER_META = {
    all: { selectLabel: "Cias: Todas", pillLabel: "Todas" },
    LATAM: { selectLabel: "LATAM", pillLabel: "LATAM" },
    GOL: { selectLabel: "GOL", pillLabel: "GOL" },
    AZUL: { selectLabel: "Azul", pillLabel: "Azul" },
    VOEPASS: { selectLabel: "Voepass", pillLabel: "Voepass" },
    INTL: { selectLabel: "Internacionais", pillLabel: "Internac." },
    CARGO: { selectLabel: "Cargueiros", pillLabel: "Cargo" },
    MIL: { selectLabel: "Militar / FAB", pillLabel: "FAB" },
    GA: { selectLabel: "Executiva / Geral", pillLabel: "Executiva" }
  };

  const ALL_ALERT_AIRLINES = ["LATAM", "GOL", "AZUL", "VOEPASS", "INTL", "CARGO", "MIL", "GA"];
  const COMMERCIAL_ALERT_AIRLINES = ["LATAM", "GOL", "AZUL", "VOEPASS", "INTL"];

  function getAirlineCategory(callsign) {
    const cs = String(callsign || "").trim().toUpperCase();
    const prefix = cs.slice(0, 3);
    if (prefix === "TAM" || prefix === "LAN" || prefix === "LPE") return "LATAM";
    if (prefix === "GLO") return "GOL";
    if (prefix === "AZU" || prefix === "ACN") return "AZUL";
    if (prefix === "PTB") return "VOEPASS";
    if (/^(SID|TTL|DAE|DHK|MGL|GTI|FDX|UPS|ABJ)$/.test(prefix)) return "CARGO";
    if (prefix === "FAB" || prefix === "BRS") return "MIL";
    if (/^(AAL|TAP|CMP|IBE|AEA|QTR|ARG|AVA|ONE|AFR|KLM|DLH|UAL|DAL|BOV|SKU|TPA|BAW|AZA|SWR|UAE)$/.test(prefix)) return "INTL";
    return "GA";
  }

  const ALERT_META = {
    GO_AROUND_SBBR: {
      label: "ARREMETIDA EM SBBR",
      color: "#fb7185",
      ttsPrefix: "Alerta de arremetida em Brasília",
      priority: 2
    },
    HOLDING_SBBR: {
      label: "EM ÓRBITA / ESPERA",
      color: "#f59e0b",
      ttsPrefix: "Atenção, aeronave em órbita de espera em Brasília",
      priority: 1
    },
    NORMAL: {
      label: "NORMAL",
      color: "#fbbf24",
      priority: 0
    }
  };

  // ---------------------------------------------------------------------------
  // 2. Funções Geodésicas & Aeronáuticas
  // ---------------------------------------------------------------------------
  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const EARTH_RADIUS_NM = 3440.065;

  function haversineNM(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * DEG2RAD;
    const dLon = (lon2 - lon1) * DEG2RAD;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_RADIUS_NM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    const phi1 = lat1 * DEG2RAD;
    const phi2 = lat2 * DEG2RAD;
    const dLam = (lon2 - lon1) * DEG2RAD;
    const y = Math.sin(dLam) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
    return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
  }

  function angleDiff(a, b) {
    if (a == null || b == null) return 180;
    const d = Math.abs((a - b + 540) % 360 - 180);
    return d;
  }

  function signedAngleDiff(fromDeg, toDeg) {
    return ((toDeg - fromDeg + 540) % 360) - 180;
  }

  function projectPoint(lat, lon, brgDeg, distNM) {
    const angDist = distNM / EARTH_RADIUS_NM;
    const brg = brgDeg * DEG2RAD;
    const lat1 = lat * DEG2RAD;
    const lon1 = lon * DEG2RAD;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angDist) +
      Math.cos(lat1) * Math.sin(angDist) * Math.cos(brg)
    );
    const lon2 = lon1 + Math.atan2(
      Math.sin(brg) * Math.sin(angDist) * Math.cos(lat1),
      Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2)
    );
    return [lat2 * RAD2DEG, lon2 * RAD2DEG];
  }

  function isAlignedWithSBBRRunways(track) {
    if (track == null) return false;
    return angleDiff(track, 88) <= 32 || angleDiff(track, 268) <= 32;
  }

  function isOnSBBRRunwayAxis(lat, lon, distNM) {
    if (distNM <= 2.5) return true;
    const brgTo = bearingDeg(lat, lon, SBBR.lat, SBBR.lon);
    const brgFrom = bearingDeg(SBBR.lat, SBBR.lon, lat, lon);
    return (
      angleDiff(brgTo, 88) <= 25 ||
      angleDiff(brgTo, 268) <= 25 ||
      angleDiff(brgFrom, 88) <= 25 ||
      angleDiff(brgFrom, 268) <= 25
    );
  }

  function getAirlineName(callsign) {
    if (!callsign || callsign.length < 3) return "Aviação Geral / Privado";
    const prefix = callsign.slice(0, 3).toUpperCase();
    return AIRLINE_MAP[prefix] || "Operador Comercial / Executivo";
  }

  function formatAlt(alt) {
    if (alt === "ground") return "SOLO";
    if (alt == null || Number.isNaN(alt)) return "---";
    return `${Math.round(alt).toLocaleString("pt-BR")} ft`;
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString("pt-BR", { hour12: false });
  }

  // Segurança: escapa dados vindos de APIs externas antes de inseri-los em HTML (anti-XSS)
  const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
  }

  // Aceita somente URLs http(s) para streams externos colados pelo usuário
  function sanitizeStreamUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    try {
      const u = new URL(raw);
      return u.protocol === "https:" || u.protocol === "http:" ? u.href : "";
    } catch (_e) {
      return "";
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Módulo de Alerta Sonoro, Voz (TTS) & Notificações
  // ---------------------------------------------------------------------------
  class AlertDispatcher {
    constructor(getSettings) {
      this.getSettings = getSettings;
      this.audioCtx = null;
      this.audioUnlocked = false;
      this.pushGranted =
        Boolean(typeof window !== "undefined" && window.AndroidBridge) ||
        (typeof Notification !== "undefined" && Notification.permission === "granted");
      this.lastSpokenAt = 0;
    }

    unlockAudio() {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return false;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextCtor();
      }
      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }
      this.audioUnlocked = true;
      return true;
    }

    playTone(alertType) {
      const settings = this.getSettings();
      if (!settings.soundEnabled) return;
      if (!this.unlockAudio()) return;

      const vol = Math.max(0.02, Math.min(1, settings.volume / 100)) * 0.28;
      const now = this.audioCtx.currentTime;

      const scheduleBeep = (freq, startOffset, duration, wave = "sine") => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      if (alertType === "GO_AROUND_SBBR") {
        // Duplo tom aeronáutico de urgência para arremetida
        scheduleBeep(880, 0.0, 0.14, "sawtooth");
        scheduleBeep(1174.66, 0.17, 0.22, "sawtooth");
      } else {
        // Holding / Teste
        scheduleBeep(659.25, 0.0, 0.16, "sine");
        scheduleBeep(880, 0.2, 0.2, "sine");
      }
    }

    speak(text) {
      const settings = this.getSettings();
      if (!settings.ttsEnabled || !("speechSynthesis" in window)) return;
      const now = Date.now();
      if (now - this.lastSpokenAt < 2500) return;
      this.lastSpokenAt = now;

      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "pt-BR";
        utter.rate = 1.05;
        utter.volume = Math.max(0.1, Math.min(1, settings.volume / 100));
        window.speechSynthesis.speak(utter);
      } catch (_err) {
        // Ignora erro caso navegador bloqueie TTS antes de interação
      }
    }

    async requestPushPermission() {
      if (typeof window !== "undefined" && window.AndroidBridge) {
        this.pushGranted = true;
        return "granted";
      }
      if (typeof Notification === "undefined") {
        return "unsupported";
      }
      if (Notification.permission === "granted") {
        this.pushGranted = true;
        return "granted";
      }
      const res = await Notification.requestPermission();
      this.pushGranted = res === "granted";
      return res;
    }

    sendBrowserNotification(title, body, tag) {
      if (
        typeof window !== "undefined" &&
        window.AndroidBridge &&
        typeof window.AndroidBridge.showNotification === "function"
      ) {
        try {
          window.AndroidBridge.showNotification(String(title || ""), String(body || ""));
        } catch (_err) {
          // Ignora falha na ponte nativa Android
        }
        return;
      }
      if (!this.pushGranted || typeof Notification === "undefined") return;
      try {
        if (navigator.serviceWorker && navigator.serviceWorker.ready) {
          navigator.serviceWorker.ready.then((reg) => {
            if (reg && reg.showNotification) {
              reg.showNotification(title, {
                body,
                tag,
                icon: "/icon.svg",
                badge: "/icon.svg",
                renotify: true
              });
            }
          }).catch(() => {
            new Notification(title, { body, tag, icon: "/icon.svg" });
          });
        } else {
          new Notification(title, { body, tag, icon: "/icon.svg" });
        }
      } catch (_err) {
        // Fallback silencioso
      }
    }

    dispatch(alertObj) {
      this.playTone(alertObj.type);
      const speechText = alertObj.speechText || `${ALERT_META[alertObj.type].ttsPrefix}: ${alertObj.callsign}. ${alertObj.summary}`;
      this.speak(speechText);
      this.sendBrowserNotification(
        `${ALERT_META[alertObj.type].label} • ${alertObj.callsign}`,
        alertObj.summary,
        `${alertObj.hex}-${alertObj.type}`
      );
    }

    testAlert() {
      this.unlockAudio();
      this.playTone("GO_AROUND_SBBR");
      this.speak("Teste de alerta sonoro ativado. Radar Brasília monitorando órbitas e arremetidas.");
      this.sendBrowserNotification(
        "Flight on time — Teste OK",
        "Alertas sonoros e notificações operacionais em Brasília (SBBR).",
        "bsb-test"
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Motor Heurístico de Detecção de Órbitas e Arremetidas (FlightTrackerEngine)
  // ---------------------------------------------------------------------------
  class FlightTrackerEngine {
    constructor(getSettings) {
      this.getSettings = getSettings;
      this.tracks = new Map();       // hex -> histórico de telemetria
      this.routesCache = new Map();  // callsign -> { origin, destination }
      this.activeAlerts = [];        // lista ordenada por horário desc
      this.emittedKeys = new Set();  // evita alertas duplicados contínuos
      this._lastPruneTs = 0;
    }

    reset() {
      this.tracks.clear();
      this.activeAlerts = [];
      this.emittedKeys.clear();
      this._lastPruneTs = 0;
    }

    setRoute(callsign, origin, destination) {
      if (!callsign) return;
      const key = callsign.trim().toUpperCase();
      if (!this.routesCache.has(key) && this.routesCache.size >= 600) {
        const oldestKey = this.routesCache.keys().next().value;
        if (oldestKey !== undefined) {
          this.routesCache.delete(oldestKey);
        }
      }
      this.routesCache.set(key, { origin, destination });
    }

    getRoute(callsign) {
      if (!callsign) return null;
      return this.routesCache.get(callsign.trim().toUpperCase()) || null;
    }

    processSnapshot(rawAircraftList, onNewAlert) {
      const settings = this.getSettings();
      const now = Date.now();
      const processedFlights = [];

      if (now - this._lastPruneTs >= 60000) {
        this._lastPruneTs = now;
        const staleCutoff = now - 15 * 60 * 1000;
        for (const [hexKey, trState] of this.tracks.entries()) {
          if ((trState.lastSeenTs || 0) < staleCutoff) {
            this.tracks.delete(hexKey);
          }
        }
      }

      for (const ac of rawAircraftList) {
        if (ac.lat == null || ac.lon == null) continue;
        const hex = String(ac.hex || ac.icao24 || ac.flight || Math.random()).toLowerCase();
        const callsign = String(ac.flight || ac.r || hex).trim().toUpperCase();
        const alt = ac.alt_baro === "ground" ? 3497 : Number(ac.alt_baro ?? ac.alt_geom ?? ac.alt ?? 0);
        const isGround = ac.alt_baro === "ground";
        const gs = Number(ac.gs ?? 0);
        const track = ac.track != null ? Number(ac.track) : null;
        const vrate = Number(ac.baro_rate ?? 0);

        const distSBBR = haversineNM(ac.lat, ac.lon, SBBR.lat, SBBR.lon);
        const distSBGO = haversineNM(ac.lat, ac.lon, REGIONAL_AIRPORTS.SBGO.lat, REGIONAL_AIRPORTS.SBGO.lon);

        // Rota conhecida (vinda de FR24, routeset, cache ou simulação)
        let route = this.getRoute(callsign);
        if (ac.origin || ac.destination) {
          const nextOrigin = ac.origin || route?.origin || "---";
          const nextDest = ac.destination || route?.destination || "---";
          if (!route || route.origin !== nextOrigin || route.destination !== nextDest) {
            route = { origin: nextOrigin, destination: nextDest };
            this.setRoute(callsign, route.origin, route.destination);
          }
        }

        let state = this.tracks.get(hex);
        if (!state) {
          state = {
            hex,
            callsign,
            history: [],
            minAltNearSBBR: Infinity,
            wasApproachingSBBR: false,
            wasGoAroundSBBR: false,
            wasHoldingSBBR: false,
            statusType: "NORMAL",
            reason: "Tráfego monitorado dentro dos parâmetros normais.",
            lastAlertType: null
          };
          this.tracks.set(hex, state);
        }

        state.lastSeenTs = now;
        state.callsign = callsign;
        state.history.push({
          ts: now,
          lat: ac.lat,
          lon: ac.lon,
          alt,
          isGround,
          gs,
          track,
          vrate,
          distSBBR,
          distSBGO
        });
        if (state.history.length > 35) {
          state.history.shift();
        }

        if (isGround) {
          processedFlights.push(this._buildFlightDTO(ac, state, route, distSBBR, alt, gs, track, vrate));
          continue;
        }

        // Atualiza memória de comportamento prévio
        const originIsSBBR = route && route.origin === "SBBR";
        const originIsSBGO = Boolean(route && route.origin === "SBGO");
        const destIsSBGO = Boolean(route && route.destination === "SBGO");
        const destKnownNotSBBR = route && route.destination && route.destination !== "---" && route.destination !== "SBBR";
        const hist = state.history;
        const first = hist[0];

        if (!originIsSBBR && !destKnownNotSBBR && distSBBR <= 35 && alt <= 13000) {
          state.wasApproachingSBBR = true;
          if (alt < state.minAltNearSBBR) {
            state.minAltNearSBBR = alt;
          }
        }

        let detectedType = "NORMAL";
        let reason = "Operação regular na área de cobertura.";

        // ---------------------------------------------------------------------
        // REGRA 1: Arremetida (Go-Around) em SBBR
        // ---------------------------------------------------------------------
        const hadGround = hist.some((p) => p.isGround);
        const startedOnRunway =
          first.distSBBR <= 2.5 &&
          first.alt <= 4300 &&
          hist.every((p, idx) => idx === 0 || p.distSBBR >= hist[idx - 1].distSBBR - 0.15);

        let goAroundMatch = false;
        let goAroundMinAlt = state.minAltNearSBBR;

        if (
          settings.enableGoAround &&
          !originIsSBBR &&
          !hadGround &&
          !startedOnRunway &&
          distSBBR <= 8 &&
          isAlignedWithSBBRRunways(track) &&
          isOnSBBRRunwayAxis(ac.lat, ac.lon, distSBBR) &&
          hist.length >= 3
        ) {
          let minIdx = -1;
          let minPoint = null;
          for (let i = 0; i < hist.length; i++) {
            const p = hist[i];
            if (
              !p.isGround &&
              p.distSBBR <= 6.5 &&
              isOnSBBRRunwayAxis(p.lat, p.lon, p.distSBBR) &&
              (!minPoint || p.alt < minPoint.alt)
            ) {
              minPoint = p;
              minIdx = i;
            }
          }

          if (minPoint && minIdx >= 1 && minIdx < hist.length - 1) {
            const approachSlice = hist.slice(0, minIdx + 1);
            let alignedDescendingCount = 0;
            for (let i = 0; i < approachSlice.length; i++) {
              const p = approachSlice[i];
              const altDropping = i > 0 && p.alt < approachSlice[i - 1].alt - 30;
              if (isAlignedWithSBBRRunways(p.track) && (p.vrate <= -300 || altDropping)) {
                alignedDescendingCount += 1;
              }
            }

            const approachedFromOutside =
              approachSlice.some((p) => !p.isGround && p.distSBBR >= 2.5) &&
              approachSlice[0].distSBBR >= minPoint.distSBBR + 0.2;
            const lowAltAndSpeed =
              minPoint.alt <= settings.goAroundAlt &&
              minPoint.gs >= 95 &&
              minPoint.gs <= 185;
            const climbedAndAccelerated =
              alt >= minPoint.alt + 350 &&
              vrate >= 700 &&
              (gs >= minPoint.gs + 6 || (minPoint.gs <= 145 && gs >= 150));

            if (alignedDescendingCount >= 2 && approachedFromOutside && lowAltAndSpeed && climbedAndAccelerated) {
              goAroundMatch = true;
              goAroundMinAlt = minPoint.alt;
            }
          }
        }

        if (goAroundMatch) {
          detectedType = "GO_AROUND_SBBR";
          state.wasGoAroundSBBR = true;
          reason = `Arremetida detectada a ${distSBBR.toFixed(1)} NM de SBBR (alt mín ${Math.round(goAroundMinAlt)} ft -> subindo a +${Math.round(vrate)} fpm e ${Math.round(gs)} kt alinhado à pista).`;
        }

        // ---------------------------------------------------------------------
        // REGRA 2: Órbita de Espera Real (Holding em circuito fechado na TMA SBBR)
        // Usa soma com sinal (curvas em S se cancelam) + deslocamento líquido / caminho
        // para não confundir curvas acentuadas de STAR/plano de voo com espera.
        // ---------------------------------------------------------------------
        const windowHist = hist.slice(-14);
        let netSignedTurnDeg = 0;
        let pathLengthNM = 0;
        for (let i = 1; i < windowHist.length; i++) {
          if (windowHist[i].track != null && windowHist[i - 1].track != null) {
            netSignedTurnDeg += signedAngleDiff(windowHist[i - 1].track, windowHist[i].track);
          }
          pathLengthNM += haversineNM(
            windowHist[i - 1].lat,
            windowHist[i - 1].lon,
            windowHist[i].lat,
            windowHist[i].lon
          );
        }
        const netDisplacementNM = windowHist.length >= 2
          ? haversineNM(windowHist[0].lat, windowHist[0].lon, ac.lat, ac.lon)
          : 0;
        const closedLoopRatio = pathLengthNM > 0.1 ? netDisplacementNM / pathLengthNM : 1;
        const requiredHoldDeg = Math.max(settings.holdingAngle, 300);
        const inHoldingBandSBBR = distSBBR >= 30 && distSBBR <= 87;
        const excludedSBGOOps =
          distSBGO <= 20 ||
          (originIsSBGO && (distSBGO <= 25 || vrate >= 600)) ||
          (destIsSBGO && distSBGO <= 28);

        if (
          settings.enableHolding &&
          !originIsSBBR &&
          !excludedSBGOOps &&
          windowHist.length >= 6 &&
          inHoldingBandSBBR &&
          alt >= 6500 &&
          alt <= 21000 &&
          Math.abs(netSignedTurnDeg) >= requiredHoldDeg &&
          pathLengthNM >= 5.5 &&
          closedLoopRatio <= 0.52
        ) {
          detectedType = "HOLDING_SBBR";
          state.wasHoldingSBBR = true;
          reason = `Órbita fechada entre 30 e 87 NM de Brasília (${Math.round(Math.abs(netSignedTurnDeg))}° no mesmo sentido, desloc. ${netDisplacementNM.toFixed(1)}/${pathLengthNM.toFixed(1)} NM a ${distSBBR.toFixed(1)} NM de SBBR).`;
        }

        state.statusType = detectedType;
        state.reason = reason;

        // Dispara novo alerta se mudou para estado crítico ainda não emitido
        if (detectedType !== "NORMAL") {
          const emitKey = `${hex}:${detectedType}`;
          if (!this.emittedKeys.has(emitKey)) {
            this.emittedKeys.add(emitKey);
            const alertObj = this._createAlertObj(ac, state, route, distSBBR, alt, gs, track, vrate, now);
            this.activeAlerts.unshift(alertObj);
            if (this.activeAlerts.length > 60) this.activeAlerts.pop();
            if (onNewAlert) onNewAlert(alertObj);
          }
        }

        processedFlights.push(this._buildFlightDTO(ac, state, route, distSBBR, alt, gs, track, vrate));
      }

      // Ordena voos: alertas mais críticos no topo, depois mais próximos de SBBR
      processedFlights.sort((a, b) => {
        const pa = ALERT_META[a.statusType]?.priority || 0;
        const pb = ALERT_META[b.statusType]?.priority || 0;
        if (pb !== pa) return pb - pa;
        return a.distSBBR - b.distSBBR;
      });

      return processedFlights;
    }

    _createAlertObj(ac, state, route, distSBBR, alt, gs, track, vrate, ts) {
      const origin = route?.origin && route.origin !== "---" ? route.origin : "---";
      const origDest = route?.destination && route.destination !== "---" ? route.destination : "SBBR";

      let summary = state.reason;
      let speechText = "";
      if (state.statusType === "GO_AROUND_SBBR") {
        summary = `${state.callsign} arremeteu na aproximação de SBBR (+${Math.round(vrate)} fpm)`;
        speechText = `Alerta de arremetida em Brasília: ${state.callsign}`;
      } else if (state.statusType === "HOLDING_SBBR") {
        summary = `${state.callsign} em órbita de espera na TMA Brasília (${distSBBR.toFixed(0)} NM)`;
        speechText = `Atenção: ${state.callsign} entrou em órbita de espera em Brasília`;
      }

      return {
        id: `${state.hex}-${state.statusType}-${ts}`,
        ts,
        hex: state.hex,
        callsign: state.callsign,
        airline: getAirlineName(state.callsign),
        airlineCategory: getAirlineCategory(state.callsign),
        registration: ac.r || "---",
        aircraftType: ac.t || "---",
        type: state.statusType,
        origin,
        originalDest: origDest,
        distSBBR,
        alt,
        gs,
        track,
        vrate,
        reason: state.reason,
        summary,
        speechText
      };
    }

    _buildFlightDTO(ac, state, route, distSBBR, alt, gs, track, vrate) {
      return {
        hex: state.hex,
        callsign: state.callsign,
        airline: getAirlineName(state.callsign),
        airlineCategory: getAirlineCategory(state.callsign),
        registration: ac.r || "---",
        aircraftType: ac.t || "---",
        lat: ac.lat,
        lon: ac.lon,
        alt,
        isGround: ac.alt_baro === "ground",
        gs,
        track,
        vrate,
        squawk: ac.squawk || "---",
        distSBBR,
        origin: route?.origin || "---",
        destination: route?.destination || "---",
        statusType: state.statusType,
        reason: state.reason,
        history: state.history
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Simulador Integrado de Cenários Reais (Tempestade CB em SBBR)
  // ---------------------------------------------------------------------------
  class SimulationEngine {
    constructor() {
      this.active = false;
      this.tickCount = 0;
      this.fleet = [];
    }

    start() {
      this.active = true;
      this.tickCount = 0;

      // 5 aeronaves com trajetórias e históricos realistas de órbita e arremetida em SBBR
      this.fleet = [
        {
          // 1. TAM3510: Arremetida na pista 11L de SBBR
          hex: "e48b10",
          flight: "TAM3510",
          r: "PR-MYT",
          t: "A320",
          origin: "SBGR",
          destination: "SBBR",
          lat: -15.864,
          lon: -47.995,
          alt: 5100,
          gs: 145,
          track: 88,
          baro_rate: -750,
          role: "GO_AROUND",
          squawk: "4121"
        },
        {
          // 2. AZU4192: Arremetida na pista 11R de SBBR
          hex: "e48419",
          flight: "AZU4192",
          r: "PR-YRC",
          t: "A20N",
          origin: "SBKP",
          destination: "SBBR",
          lat: -15.880,
          lon: -48.015,
          alt: 5300,
          gs: 148,
          track: 88,
          baro_rate: -700,
          role: "GO_AROUND_2",
          squawk: "4312"
        },
        {
          // 3. TAM3804: Em Órbita de Espera (Holding) norte TMA SBBR (~40 NM)
          hex: "e48380",
          flight: "TAM3804",
          r: "PR-TYF",
          t: "A321",
          origin: "SBSV",
          destination: "SBBR",
          lat: -15.20,
          lon: -47.82,
          alt: 12000,
          gs: 225,
          track: 90,
          baro_rate: 0,
          role: "HOLDING_N",
          squawk: "4155"
        },
        {
          // 4. GLO1910: Em Órbita de Espera (Holding) sul TMA SBBR (~43 NM)
          hex: "e49191",
          flight: "GLO1910",
          r: "PR-VBF",
          t: "B38M",
          origin: "SBSP",
          destination: "SBBR",
          lat: -16.58,
          lon: -48.05,
          alt: 14000,
          gs: 230,
          track: 270,
          baro_rate: 0,
          role: "HOLDING_S",
          squawk: "4188"
        },
        {
          // 5. FAB2580: Voo normal cruzando a região
          hex: "e40080",
          flight: "FAB2580",
          r: "FAB2580",
          t: "E135",
          origin: "SBRF",
          destination: "SBBR",
          lat: -14.85,
          lon: -46.85,
          alt: 28000,
          gs: 430,
          track: 228,
          baro_rate: -1100,
          role: "NORMAL",
          squawk: "2051"
        }
      ];
    }

    stop() {
      this.active = false;
      this.fleet = [];
      this.tickCount = 0;
    }

    // Gera frames pré-aquecidos + evolução ao vivo a cada tick
    generateInitialFrames() {
      // Pré-popula 7 passos históricos para que o motor heurístico já tenha contexto inicial realista
      const preFrames = [];
      for (let step = 0; step < 7; step++) {
        preFrames.push(this.step(step === 0));
      }
      return preFrames;
    }

    step(isFirst = false) {
      this.tickCount += 1;
      const t = this.tickCount;
      const dtHours = isFirst ? 0.004 : 0.008; // ~28s de deslocamento simulado por tick visual fluido

      for (const p of this.fleet) {
        if (p.role === "GO_AROUND") {
          if (t <= 3) {
            p.track = 88;
            p.gs = Math.max(135, 145 - (t - 1) * 5);
            p.baro_rate = -750;
            p.alt = Math.max(4300, p.alt - 320);
          } else {
            p.track = 88;
            p.gs = Math.min(175, p.gs + 15);
            p.baro_rate = 1950;
            p.alt += 650;
          }
          const [nLat, nLon] = projectPoint(p.lat, p.lon, p.track, p.gs * dtHours);
          p.lat = nLat;
          p.lon = nLon;
        } else if (p.role === "GO_AROUND_2") {
          if (t <= 4) {
            p.track = 88;
            p.gs = Math.max(128, 148 - (t - 1) * 5);
            p.baro_rate = -700;
            p.alt = Math.max(4060, p.alt - 310);
          } else {
            p.track = 88;
            p.gs = Math.min(180, p.gs + 14);
            p.baro_rate = 1850;
            p.alt += 620;
          }
          const [nLat, nLon] = projectPoint(p.lat, p.lon, p.track, p.gs * dtHours);
          p.lat = nLat;
          p.lon = nLon;
        } else if (p.role === "HOLDING_N") {
          // Racetrack / órbita de espera girando 55° por amostra
          p.track = (p.track + 58) % 360;
          const [nLat, nLon] = projectPoint(p.lat, p.lon, p.track, p.gs * dtHours);
          p.lat = nLat;
          p.lon = nLon;
        } else if (p.role === "HOLDING_S") {
          p.track = (p.track + 54) % 360;
          const [nLat, nLon] = projectPoint(p.lat, p.lon, p.track, p.gs * dtHours);
          p.lat = nLat;
          p.lon = nLon;
        } else {
          const [nLat, nLon] = projectPoint(p.lat, p.lon, p.track, p.gs * dtHours);
          p.lat = nLat;
          p.lon = nLon;
          p.alt = Math.max(12000, p.alt - 250);
        }
      }

      return this.fleet.map((p) => ({ ...p, alt_baro: p.alt }));
    }

    getSimulatedMetars() {
      return [
        {
          icaoId: "SBBR",
          rawOb: "SBBR 170050Z 11018G31KT 1800 +TSRA BKN012 FEW025CB 20/19 Q1014 RETS WS ALL RWY",
          wdir: 110,
          wspd: 18,
          wgst: 31,
          visib: 1.1,
          wxString: "+TSRA CB"
        },
        {
          icaoId: "SBGO",
          rawOb: "SBGO 170050Z 09008KT 9999 SCT035 24/17 Q1015",
          wdir: 90,
          wspd: 8,
          visib: 10,
          wxString: ""
        },
        {
          icaoId: "SBCF",
          rawOb: "SBCF 170050Z 12007KT 9999 FEW040 22/15 Q1017",
          wdir: 120,
          wspd: 7,
          visib: 10,
          wxString: ""
        },
        {
          icaoId: "SBUL",
          rawOb: "SBUL 170050Z 10010KT 9999 SCT045 23/16 Q1016",
          wdir: 100,
          wspd: 10,
          visib: 10,
          wxString: ""
        },
        {
          icaoId: "SBPJ",
          rawOb: "SBPJ 170050Z 07006KT CAVOK 27/19 Q1013",
          wdir: 70,
          wspd: 6,
          visib: 10,
          wxString: ""
        }
      ];
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Camada de Mapa Radar (Leaflet + Fallback Canvas HTML5 Autônomo)
  // ---------------------------------------------------------------------------
  const MAP_LAYERS = {
    satellite: {
      label: "Mapa: Satélite Aviônico",
      shortName: "Satélite Aviônico",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      overlayUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      overlayOptions: { maxNativeZoom: 16, maxZoom: 19, opacity: 0.85 },
      options: { maxNativeZoom: 18, maxZoom: 19 },
      themeClass: "map-theme-satellite"
    },
    relief: {
      label: "Mapa: Relevo 3D",
      shortName: "Relevo 3D",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}",
      overlayUrl: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
      overlayOptions: { maxNativeZoom: 16, maxZoom: 19, opacity: 0.92 },
      options: { maxNativeZoom: 13, maxZoom: 19 }
    },
    topo: {
      label: "Mapa: Relevo Curvas",
      shortName: "Relevo Curvas",
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      options: { maxNativeZoom: 17, maxZoom: 19, subdomains: "abc" }
    },
    esriTopo: {
      label: "Mapa: Topográfico",
      shortName: "Topográfico",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      options: { maxNativeZoom: 18, maxZoom: 19 }
    },
    dark: {
      label: "Mapa: ATC Escuro",
      shortName: "ATC Escuro",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      options: { maxNativeZoom: 18, maxZoom: 19 },
      themeClass: "map-theme-dark"
    },
    voyager: {
      label: "Mapa: Ruas Claro",
      shortName: "Ruas Claro",
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      options: { maxNativeZoom: 18, maxZoom: 19 }
    }
  };

  const IATA_BY_ICAO = {
    SBBR: "BSB",
    SBGO: "GYN",
    SBCF: "CNF",
    SBUL: "UDI",
    SBPJ: "PMW"
  };

  function getAltitudeColor(altFt) {
    if (altFt == null || altFt <= 5500) return "#eab308";
    if (altFt <= 14000) return "#22c55e";
    if (altFt <= 26000) return "#06b6d4";
    return "#a855f7";
  }

  function getAircraftCategory(acType) {
    const t = String(acType || "").toUpperCase();
    if (/^(B77|B78|B74|B76|A33|A35|A38|MD11)/.test(t)) return "widebody";
    if (/^(AT4|AT7|ATR|C208|C172|C182|PA|BE|PC12|AT6|E110|SF34|DH8|Q400|C402|SR22)/.test(t)) return "prop";
    return "jet";
  }

  function getAircraftSvgByType(acType, fillColor, rot, isSelected, isAlert) {
    const cat = getAircraftCategory(acType);
    const size = isSelected ? 28 : isAlert ? 25 : 21;
    const stroke = isSelected ? "#ffffff" : "#070b14";
    const strokeW = isSelected ? "1.35" : "1.05";
    const dropShadow = (isSelected || isAlert) ? "filter:drop-shadow(0 2px 4px rgba(0,0,0,0.9));" : "";

    let pathD = "M12 1.8c-.9 0-1.5 1-1.5 2.4v4.1L2.6 12.8c-.3.2-.3.7 0 .9l.7.4 7.2-2v4.6l-2.6 1.8v1.4L12 18.8l4.1 1.1v-1.4l-2.6-1.8v-4.6l7.2 2 .7-.4c.3-.2.3-.7 0-.9L13.5 8.3V4.2c0-1.4-.6-2.4-1.5-2.4z";
    if (cat === "widebody") {
      pathD = "M12 1.4c-1.05 0-1.7 1.15-1.7 2.6v4L1.8 13c-.3.2-.3.8 0 1l.8.4 7.7-1.9v5l-3 1.9v1.5L12 19.6l4.7 1.3v-1.5l-3-1.9v-5l7.7 1.9.8-.4c.3-.2.3-.8 0-1L13.7 8V4c0-1.45-.65-2.6-1.7-2.6z";
    } else if (cat === "prop") {
      pathD = "M12 2.2c-.65 0-1.05.75-1.05 1.8v4.6L3 10.9v1.5l7.95-.6v5.4l-2.3 1.4v1.2L12 19l3.35.8v-1.2l-2.3-1.4v-5.4l7.95.6v-1.5L13.05 8.6V4c0-1.05-.4-1.8-1.05-1.8z";
    }

    return `
      <svg viewBox="0 0 24 24" width="${size}" height="${size}" style="transform:rotate(${Math.round(rot)}deg);color:${fillColor};${dropShadow}">
        <path fill="currentColor" stroke="${stroke}" stroke-width="${strokeW}" stroke-linejoin="round" d="${pathD}"/>
      </svg>
    `;
  }

  class RadarMapController {
    constructor(onSelectFlight) {
      this.onSelectFlight = onSelectFlight;
      this.useCanvas = false;
      this.map = null;
      this.baseLayer = null;
      this.overlayLayer = null;
      this.layerOrder = ["satellite", "relief", "topo", "esriTopo", "dark", "voyager"];
      this.currentLayerIdx = 0;
      this.onLayerChange = null;
      try {
        const savedLayer = localStorage.getItem("bsb_map_layer_v2");
        const savedIdx = this.layerOrder.indexOf(savedLayer);
        if (savedIdx >= 0) this.currentLayerIdx = savedIdx;
      } catch (_err) {
        // Ignora erro de localStorage
      }
      this._tileFallbackCount = 0;
      this.ringsVisible = true;
      this.labelsVisible = true;
      this.ringsLayer = null;
      this.aircraftLayer = null;
      this.trailsLayer = null;
      this.markersByHex = new Map();
      this.flightByHex = new Map();
      this.latestFlights = [];
      this.selectedHex = null;
      this.canvas = document.getElementById("fallbackRadarCanvas");
      this.mapEl = document.getElementById("map");
      this.canvasZoomNM = 115;

      this.init();
    }

    getCurrentLayerKey() {
      return this.layerOrder[this.currentLayerIdx] || "satellite";
    }

    getCurrentLayerLabel() {
      const key = this.getCurrentLayerKey();
      return (MAP_LAYERS[key] || MAP_LAYERS.satellite).label;
    }

    getCurrentLayerShortName() {
      const key = this.getCurrentLayerKey();
      return (MAP_LAYERS[key] || MAP_LAYERS.satellite).shortName || "Satélite Aviônico";
    }

    selectBaseLayer(key) {
      const idx = this.layerOrder.indexOf(key);
      const safeIdx = idx >= 0 ? idx : 0;
      this.currentLayerIdx = safeIdx;
      return this.setBaseLayer(this.layerOrder[safeIdx]);
    }

    init() {
      if (typeof L !== "undefined" && this.mapEl) {
        try {
          this.map = L.map("map", {
            center: [SBBR.lat, SBBR.lon],
            zoom: 8,
            zoomControl: true,
            attributionControl: false,
            preferCanvas: true
          });

          this.setBaseLayer(this.layerOrder[this.currentLayerIdx]);

          this.ringsLayer = L.layerGroup().addTo(this.map);
          this.trailsLayer = L.layerGroup().addTo(this.map);
          this.aircraftLayer = L.layerGroup().addTo(this.map);

          this._drawStaticLeafletOverlays();

          setTimeout(() => {
            if (this.map) this.map.invalidateSize();
          }, 150);
          setTimeout(() => {
            if (this.map) this.map.invalidateSize();
          }, 600);

          this.map.on("zoomend", () => {
            if (this.latestFlights.length) {
              this.updateFlights(this.latestFlights);
            }
          });

          const cursorHud = document.getElementById("mapCursorHud");
          if (cursorHud) {
            this.map.on("mousemove", (ev) => {
              if (!ev || !ev.latlng) return;
              const dist = haversineNM(SBBR.lat, SBBR.lon, ev.latlng.lat, ev.latlng.lng);
              const brg = bearingDeg(SBBR.lat, SBBR.lon, ev.latlng.lat, ev.latlng.lng);
              cursorHud.textContent = `RDL ${String(Math.round(brg) % 360).padStart(3, "0")}° • ${dist.toFixed(1)} NM SBBR`;
              cursorHud.classList.remove("hidden");
            });
            this.map.on("mouseout", () => {
              cursorHud.classList.add("hidden");
            });
          }
          return;
        } catch (_err) {
          // Segue para fallback Canvas
        }
      }

      // Fallback automático para Canvas HTML5
      this.useCanvas = true;
      if (this.mapEl) this.mapEl.classList.add("hidden");
      if (this.canvas) {
        this.canvas.classList.remove("hidden");
        this._setupCanvasInteraction();
        this.renderCanvas();
      }
    }

    setBaseLayer(key) {
      const safeKey = MAP_LAYERS[key] ? key : "satellite";
      const cfg = MAP_LAYERS[safeKey];
      if (this.mapEl) {
        this.mapEl.classList.toggle("map-theme-dark", cfg.themeClass === "map-theme-dark");
        this.mapEl.classList.toggle("map-theme-satellite", cfg.themeClass === "map-theme-satellite");
      }
      try {
        localStorage.setItem("bsb_map_layer_v2", safeKey);
      } catch (_err) {
        // Ignora erro de localStorage
      }
      if (!this.map || this.useCanvas) {
        if (typeof this.onLayerChange === "function") {
          this.onLayerChange(safeKey, cfg.label);
        }
        return cfg.label;
      }
      if (this.overlayLayer) {
        this.map.removeLayer(this.overlayLayer);
        this.overlayLayer = null;
      }
      if (this.baseLayer) {
        this.map.removeLayer(this.baseLayer);
      }

      const layer = L.tileLayer(cfg.url, cfg.options);
      let loadedCount = 0;
      let errorCount = 0;
      layer.on("tileload", () => {
        loadedCount += 1;
        this._tileFallbackCount = 0;
      });
      layer.on("tileerror", () => {
        errorCount += 1;
        if (
          this.baseLayer === layer &&
          loadedCount === 0 &&
          errorCount >= 6 &&
          this._tileFallbackCount < this.layerOrder.length - 1
        ) {
          this._tileFallbackCount += 1;
          this.cycleBaseLayer();
        }
      });

      this.baseLayer = layer;
      this.baseLayer.addTo(this.map);

      if (cfg.overlayUrl) {
        this.overlayLayer = L.tileLayer(cfg.overlayUrl, cfg.overlayOptions || { maxNativeZoom: 16, maxZoom: 19, opacity: 0.85 });
        this.overlayLayer.addTo(this.map);
        if (this.overlayLayer.bringToBack) this.overlayLayer.bringToBack();
      }
      if (this.baseLayer.bringToBack) {
        this.baseLayer.bringToBack();
      }
      if (typeof this.onLayerChange === "function") {
        this.onLayerChange(safeKey, cfg.label);
      }
      return cfg.label;
    }

    cycleBaseLayer() {
      this.currentLayerIdx = (this.currentLayerIdx + 1) % this.layerOrder.length;
      const key = this.layerOrder[this.currentLayerIdx];
      return this.setBaseLayer(key);
    }

    _drawStaticLeafletOverlays() {
      if (!this.map || !this.ringsLayer) return;
      this.ringsLayer.clearLayers();

      // Anéis de 30 NM (TMA), 87 NM (Faixa de Órbita) e 180 NM
      const NM_TO_METERS = 1852;
      if (this.ringsVisible) {
        [
          { nm: 30, label: "30 NM • TMA", color: "#38bdf8", weight: 1.5, dash: "5 5", op: 0.72, cls: "" },
          { nm: 87, label: "87 NM • ÓRBITA", color: "#f59e0b", weight: 1.4, dash: "8 6", op: 0.55, cls: "amber" },
          { nm: 180, label: "180 NM", color: "#94a3b8", weight: 1.0, dash: "4 10", op: 0.28, cls: "" }
        ].forEach((r) => {
          L.circle([SBBR.lat, SBBR.lon], {
            radius: r.nm * NM_TO_METERS,
            color: r.color,
            weight: r.weight,
            opacity: r.op,
            dashArray: r.dash,
            fill: false,
            interactive: false
          }).addTo(this.ringsLayer);

          const [tLat, tLon] = projectPoint(SBBR.lat, SBBR.lon, 45, r.nm);
          L.marker([tLat, tLon], {
            interactive: false,
            icon: L.divIcon({
              className: "ring-label-icon",
              html: `<div class="ring-label-pill ${r.cls}">${r.label}</div>`
            })
          }).addTo(this.ringsLayer);
        });

        // Radiais cardeais sutis entre 30 NM e 87 NM
        [
          { deg: 0, text: "360°" },
          { deg: 90, text: "090°" },
          { deg: 180, text: "180°" },
          { deg: 270, text: "270°" }
        ].forEach((rad) => {
          const pInner = projectPoint(SBBR.lat, SBBR.lon, rad.deg, 30);
          const pOuter = projectPoint(SBBR.lat, SBBR.lon, rad.deg, 87);
          L.polyline([pInner, pOuter], {
            color: "#38bdf8",
            weight: 0.9,
            opacity: 0.22,
            dashArray: "3 7",
            interactive: false
          }).addTo(this.ringsLayer);

          const pTag = projectPoint(SBBR.lat, SBBR.lon, rad.deg, 58);
          L.marker(pTag, {
            interactive: false,
            icon: L.divIcon({
              className: "ring-label-icon",
              html: `<div class="radial-deg-tag">${rad.text}</div>`
            })
          }).addTo(this.ringsLayer);
        });
      }

      // Pistas 11L/29R e 11R/29L de SBBR, eixos estendidos (12 NM) e cones de aproximação
      SBBR.runways.forEach((rwy) => {
        L.polyline([[rwy.lat1, rwy.lon1], [rwy.lat2, rwy.lon2]], {
          color: "#fbbf24",
          weight: 3.5,
          opacity: 0.95
        }).addTo(this.ringsLayer);

        const ext11 = projectPoint(rwy.lat1, rwy.lon1, 268, 12);
        const ext29 = projectPoint(rwy.lat2, rwy.lon2, 88, 12);
        L.polyline([[rwy.lat1, rwy.lon1], ext11], {
          color: "#38bdf8",
          weight: 1.1,
          opacity: 0.55,
          dashArray: "4 6",
          interactive: false
        }).addTo(this.ringsLayer);
        L.polyline([[rwy.lat2, rwy.lon2], ext29], {
          color: "#38bdf8",
          weight: 1.1,
          opacity: 0.55,
          dashArray: "4 6",
          interactive: false
        }).addTo(this.ringsLayer);

        const c11Left = projectPoint(rwy.lat1, rwy.lon1, 268 - 7, 10);
        const c11Right = projectPoint(rwy.lat1, rwy.lon1, 268 + 7, 10);
        L.polygon([[rwy.lat1, rwy.lon1], c11Left, c11Right], {
          color: "#38bdf8",
          weight: 0.9,
          opacity: 0.35,
          fillColor: "#38bdf8",
          fillOpacity: 0.07,
          interactive: false
        }).addTo(this.ringsLayer);

        const c29Left = projectPoint(rwy.lat2, rwy.lon2, 88 - 7, 10);
        const c29Right = projectPoint(rwy.lat2, rwy.lon2, 88 + 7, 10);
        L.polygon([[rwy.lat2, rwy.lon2], c29Left, c29Right], {
          color: "#38bdf8",
          weight: 0.9,
          opacity: 0.35,
          fillColor: "#38bdf8",
          fillOpacity: 0.07,
          interactive: false
        }).addTo(this.ringsLayer);
      });

      // Pins compactos de cockpit escuro para SBBR e aeroportos regionais
      const allApts = [SBBR, ...Object.values(REGIONAL_AIRPORTS)];
      allApts.forEach((apt) => {
        const isMain = apt.icao === "SBBR";
        const iata = IATA_BY_ICAO[apt.icao] || apt.icao;
        const label = isMain ? `${iata} • ${apt.icao}` : iata;
        L.marker([apt.lat, apt.lon], {
          icon: L.divIcon({
            className: "airport-marker-wrap",
            html: `<div class="fr24-airport-pin ${isMain ? "main" : ""}">${label}</div>`,
            iconAnchor: [24, 9]
          })
        })
          .bindTooltip(`${apt.icao} — ${apt.name}`)
          .addTo(this.ringsLayer);
      });
    }

    toggleRings() {
      this.ringsVisible = !this.ringsVisible;
      if (!this.useCanvas) {
        this._drawStaticLeafletOverlays();
      } else {
        this.renderCanvas();
      }
      return this.ringsVisible;
    }

    toggleLabels() {
      this.labelsVisible = !this.labelsVisible;
      if (!this.useCanvas && this.latestFlights.length) {
        this.updateFlights(this.latestFlights);
      } else if (this.useCanvas) {
        this.renderCanvas();
      }
      return this.labelsVisible;
    }

    centerOn(lat = SBBR.lat, lon = SBBR.lon, zoom = 8) {
      if (!this.useCanvas && this.map) {
        this.map.setView([lat, lon], zoom, { animate: true });
      } else {
        this.renderCanvas();
      }
    }

    focusFlight(flight) {
      if (!flight) return;
      this.selectedHex = flight.hex;
      if (!this.useCanvas && this.map) {
        this.map.setView([flight.lat, flight.lon], Math.max(this.map.getZoom(), 9), { animate: true });
        this.updateFlights(this.latestFlights);
      } else {
        this.renderCanvas();
      }
    }

    updateFlights(flights) {
      this.latestFlights = flights;
      this.flightByHex.clear();
      for (const fl of flights) {
        this.flightByHex.set(fl.hex, fl);
      }
      if (this.useCanvas) {
        this.renderCanvas();
        return;
      }
      if (!this.map || !this.aircraftLayer || !this.trailsLayer) return;

      this.trailsLayer.clearLayers();
      const seenHexes = new Set();
      const zoom = this.map ? this.map.getZoom() : 8;

      for (const fl of flights) {
        seenHexes.add(fl.hex);
        const meta = ALERT_META[fl.statusType] || ALERT_META.NORMAL;
        const isAlert = fl.statusType !== "NORMAL";
        const isSelected = fl.hex === this.selectedHex;
        const color = isAlert ? meta.color : (isSelected ? "#ff7a00" : meta.color);
        const rot = fl.track != null ? fl.track : 0;
        const rotInt = Math.round(rot);
        const showLabel = this.labelsVisible && (isSelected || isAlert || fl.distSBBR <= 45 || zoom >= 8);

        // Trilha histórica colorida por altitude (selecionado/alerta) ou compacta (últimos 10 pts)
        if (fl.history && fl.history.length >= 2) {
          if (isSelected || isAlert) {
            for (let i = 1; i < fl.history.length; i++) {
              const pPrev = fl.history[i - 1];
              const pCurr = fl.history[i];
              L.polyline([[pPrev.lat, pPrev.lon], [pCurr.lat, pCurr.lon]], {
                color: getAltitudeColor(pCurr.alt),
                weight: isSelected ? 3.2 : 2.6,
                opacity: 0.92,
                interactive: false
              }).addTo(this.trailsLayer);
            }
          } else {
            const tail = fl.history.length > 10 ? fl.history.slice(-10) : fl.history;
            const pts = tail.map((h) => [h.lat, h.lon]);
            L.polyline(pts, {
              color: "#fbbf24",
              weight: 1.2,
              opacity: 0.4,
              interactive: false
            }).addTo(this.trailsLayer);
          }
        }

        // Vetor de proa projetada (~2 min à frente) para voos selecionados ou em alerta
        if ((isSelected || isAlert) && fl.track != null && fl.gs > 20) {
          const projNM = Math.max(1.5, Math.min(18, (fl.gs / 60) * 2.0));
          const [pLat, pLon] = projectPoint(fl.lat, fl.lon, fl.track, projNM);
          L.polyline([[fl.lat, fl.lon], [pLat, pLon]], {
            color,
            weight: 1.8,
            opacity: 0.85,
            dashArray: "4 4",
            interactive: false
          }).addTo(this.trailsLayer);
        }

        // Vetor tracejado até o aeroporto de destino selecionado
        const destCode = isSelected ? fl.destination : null;
        if (destCode && AIRPORTS_LOOKUP[destCode]) {
          const targetApt = AIRPORTS_LOOKUP[destCode];
          L.polyline([[fl.lat, fl.lon], [targetApt.lat, targetApt.lon]], {
            color: "#fbbf24",
            weight: 1.6,
            opacity: 0.85,
            dashArray: "6 8",
            interactive: false
          }).addTo(this.trailsLayer);
        }

        const cat = getAircraftCategory(fl.aircraftType);
        const flText = fl.isGround ? "GND" : `FL${String(Math.round(fl.alt / 100)).padStart(3, "0")}`;
        const rawLabelText = isSelected
          ? `${fl.callsign} • ${flText} • ${Math.round(fl.gs)}kt`
          : fl.callsign;
        const renderKey = `${cat}|${color}|${isAlert ? 1 : 0}|${isSelected ? 1 : 0}`;
        const zOff = isSelected ? 800 : isAlert ? 500 : 0;

        const buildIcon = () => {
          const svgPlane = getAircraftSvgByType(fl.aircraftType, color, rotInt, isSelected, isAlert);
          const lblCls = `aircraft-label ${isSelected ? "selected" : ""} ${showLabel ? "" : "hidden-label"}`.trim();
          const html = `
            <div class="fr24-plane-marker" style="color:${color}">
              ${isAlert ? '<span class="aircraft-pulse-ring"></span>' : ""}
              ${svgPlane}
              <span class="${lblCls}" style="${isAlert && !isSelected ? `border-color:${color}` : ""}">${escapeHtml(rawLabelText)}</span>
            </div>
          `;
          return L.divIcon({
            className: "aircraft-marker-wrap",
            html,
            iconSize: [0, 0]
          });
        };

        let marker = this.markersByHex.get(fl.hex);
        if (!marker) {
          marker = L.marker([fl.lat, fl.lon], { icon: buildIcon(), zIndexOffset: zOff });
          marker._renderKey = renderKey;
          marker._rot = rotInt;
          marker._labelText = rawLabelText;
          marker._showLabel = showLabel;
          marker._zOff = zOff;
          marker.on("click", () => {
            const latest = this.flightByHex.get(fl.hex) || fl;
            this.selectedHex = fl.hex;
            this.onSelectFlight(latest);
            this.updateFlights(this.latestFlights);
          });
          marker.addTo(this.aircraftLayer);
          this.markersByHex.set(fl.hex, marker);
        } else {
          marker.setLatLng([fl.lat, fl.lon]);
          if (marker._zOff !== zOff) {
            marker.setZIndexOffset(zOff);
            marker._zOff = zOff;
          }
          const el = marker.getElement();
          if (el && marker._renderKey === renderKey) {
            if (marker._rot !== rotInt) {
              const svgEl = el.querySelector("svg");
              if (svgEl) svgEl.style.transform = `rotate(${rotInt}deg)`;
              marker._rot = rotInt;
            }
            if (marker._labelText !== rawLabelText || marker._showLabel !== showLabel) {
              const lblEl = el.querySelector(".aircraft-label");
              if (lblEl) {
                if (marker._labelText !== rawLabelText) lblEl.textContent = rawLabelText;
                if (marker._showLabel !== showLabel) lblEl.classList.toggle("hidden-label", !showLabel);
              }
              marker._labelText = rawLabelText;
              marker._showLabel = showLabel;
            }
          } else {
            marker.setIcon(buildIcon());
            marker._renderKey = renderKey;
            marker._rot = rotInt;
            marker._labelText = rawLabelText;
            marker._showLabel = showLabel;
          }
        }
      }

      // Remove aeronaves que saíram do raio
      for (const [hex, marker] of this.markersByHex.entries()) {
        if (!seenHexes.has(hex)) {
          this.aircraftLayer.removeLayer(marker);
          this.markersByHex.delete(hex);
        }
      }
    }

    // --- Fallback Canvas Radar Renderer ---
    _setupCanvasInteraction() {
      window.addEventListener("resize", () => this.renderCanvas());
      this.canvas.addEventListener("click", (ev) => {
        const rect = this.canvas.getBoundingClientRect();
        const x = ev.clientX - rect.left;
        const y = ev.clientY - rect.top;
        let closest = null;
        let minD = 22;
        for (const fl of this.latestFlights) {
          const pt = this._latLonToCanvas(fl.lat, fl.lon, rect.width, rect.height);
          const d = Math.hypot(pt.x - x, pt.y - y);
          if (d < minD) {
            minD = d;
            closest = fl;
          }
        }
        if (closest) {
          this.selectedHex = closest.hex;
          this.onSelectFlight(closest);
          this.renderCanvas();
        }
      });
    }

    _latLonToCanvas(lat, lon, w, h) {
      const scalePxPerNM = Math.min(w, h) / (this.canvasZoomNM * 2.15);
      const dLatNM = (lat - SBBR.lat) * 60;
      const dLonNM = (lon - SBBR.lon) * 60 * Math.cos(SBBR.lat * DEG2RAD);
      return {
        x: w / 2 + dLonNM * scalePxPerNM,
        y: h / 2 - dLatNM * scalePxPerNM,
        scale: scalePxPerNM
      };
    }

    renderCanvas() {
      if (!this.canvas || !this.useCanvas) return;
      const parent = this.canvas.parentElement;
      const w = parent ? parent.clientWidth : 800;
      const h = parent ? parent.clientHeight : 540;
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;

      const ctx = this.canvas.getContext("2d");
      ctx.scale(dpr, dpr);

      // Fundo radar escuro
      const grad = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.7);
      grad.addColorStop(0, "#0b192c");
      grad.addColorStop(1, "#060a12");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const center = this._latLonToCanvas(SBBR.lat, SBBR.lon, w, h);
      const pxPerNM = center.scale;

      // Anéis de alcance
      if (this.ringsVisible) {
        [
          { nm: 30, label: "30 NM TMA", color: "rgba(6, 182, 212, 0.45)" },
          { nm: 87, label: "87 NM SBGO", color: "rgba(56, 189, 248, 0.28)" },
          { nm: 180, label: "180 NM SBUL", color: "rgba(148, 163, 184, 0.2)" }
        ].forEach((r) => {
          ctx.save();
          ctx.beginPath();
          ctx.setLineDash([5, 6]);
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 1.2;
          ctx.arc(center.x, center.y, r.nm * pxPerNM, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#94a3b8";
          ctx.font = "10px monospace";
          ctx.fillText(r.label, center.x + 6, center.y - r.nm * pxPerNM + 12);
          ctx.restore();
        });
      }

      // Pistas e cones de aproximação de SBBR
      SBBR.runways.forEach((rwy) => {
        const p1 = this._latLonToCanvas(rwy.lat1, rwy.lon1, w, h);
        const p2 = this._latLonToCanvas(rwy.lat2, rwy.lon2, w, h);
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Cones 10 NM
        const c11L = this._latLonToCanvas(...projectPoint(rwy.lat1, rwy.lon1, 261, 10), w, h);
        const c11R = this._latLonToCanvas(...projectPoint(rwy.lat1, rwy.lon1, 275, 10), w, h);
        ctx.fillStyle = "rgba(6, 182, 212, 0.12)";
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(c11L.x, c11L.y);
        ctx.lineTo(c11R.x, c11R.y);
        ctx.closePath();
        ctx.fill();
      });

      // Aeroportos
      [SBBR, ...Object.values(REGIONAL_AIRPORTS)].forEach((apt) => {
        const pt = this._latLonToCanvas(apt.lat, apt.lon, w, h);
        ctx.fillStyle = apt.icao === "SBBR" ? "#06b6d4" : "#94a3b8";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "bold 11px monospace";
        ctx.fillText(apt.icao, pt.x + 7, pt.y + 4);
      });

      // Aeronaves e trilhas
      for (const fl of this.latestFlights) {
        const meta = ALERT_META[fl.statusType] || ALERT_META.NORMAL;
        const color = meta.color;
        const pt = this._latLonToCanvas(fl.lat, fl.lon, w, h);

        if (fl.history && fl.history.length >= 2) {
          ctx.strokeStyle = color;
          ctx.lineWidth = fl.statusType !== "NORMAL" ? 2 : 1;
          ctx.beginPath();
          fl.history.forEach((hPt, idx) => {
            const cPt = this._latLonToCanvas(hPt.lat, hPt.lon, w, h);
            if (idx === 0) ctx.moveTo(cPt.x, cPt.y);
            else ctx.lineTo(cPt.x, cPt.y);
          });
          ctx.stroke();
        }

        // Ícone da aeronave
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(((fl.track || 0) * Math.PI) / 180);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(5, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-5, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        if (fl.statusType !== "NORMAL") {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 13, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 10px monospace";
        ctx.fillText(fl.callsign, pt.x + 10, pt.y + 3);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. Controlador de Rádio VHF Real (Voz Humana Piloto/Controlador) em 2º Plano
  // ---------------------------------------------------------------------------
  const REAL_ATC_CHANNELS = {
    BSB_1285: {
      freq: "128.500",
      label: "Centro Brasília (128.500 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20111/CENTROBRASILIA128.5RCB",
      proxyUrl: "/api/atc-stream?station=BSB_1285"
    },
    BSB_1340: {
      freq: "134.000",
      label: "Brasília Setor (134.000 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20107/134.0RCB",
      proxyUrl: "/api/atc-stream?station=BSB_1340"
    },
    SP_1349: {
      freq: "134.900",
      label: "Aproximação SP Setor 1 (134.900 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20106/APPSETOR1134.9RCB",
      proxyUrl: "/api/atc-stream?station=SP_1349"
    },
    SP_12905: {
      freq: "129.050",
      label: "Controle SP (129.050 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20111/CONTROLESP129.05RCB",
      proxyUrl: "/api/atc-stream?station=SP_12905"
    },
    SP_12045: {
      freq: "120.450",
      label: "Controle SP (120.450 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20103/CONTROLESP120.45RCB",
      proxyUrl: "/api/atc-stream?station=SP_12045"
    },
    SP_13385: {
      freq: "133.850",
      label: "Aproximação SP Setor 2 (133.850 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20106/APP133.85RCB",
      proxyUrl: "/api/atc-stream?station=SP_13385"
    },
    CWB_1351: {
      freq: "135.100",
      label: "Centro Curitiba (135.100 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20016/rv135.1aeroescuta",
      proxyUrl: "/api/atc-stream?station=CWB_1351"
    },
    VCP_13625: {
      freq: "136.250",
      label: "Campinas Viracopos Pátio (136.250 MHz) • Receptor VHF Real",
      directUrl: "https://ssl1.transmissaodigital.com:20108/PATIOAZULCAMPINAS136.25RCB",
      proxyUrl: "/api/atc-stream?station=VCP_13625"
    }
  };

  class AtcRadioController {
    constructor(getDispatcher) {
      this.getDispatcher = getDispatcher;
      this.isPlaying = false;
      this.channel = "BSB_1285";
      this.freqDisplay = REAL_ATC_CHANNELS.BSB_1285.freq;
      this.stationLabel = REAL_ATC_CHANNELS.BSB_1285.label;
      this.volume = 70;
      this.isDucked = false;
      this.duckTimer = null;
      this.customUrl = "";
      this.usingDirectFallback = false;
      this.streamStateText = "Áudio real VHF em segundo plano desligado";
      this.latestMetar = null;
      this.latestFlights = [];
      this.latestAlerts = [];
      this.logs = [];

      // Estado VHF Pro: DSP, Squelch, Analisador, Buffer 15s, Scanner & Saúde
      this.dspFilterEnabled = true;
      this.agcEnabled = true;
      this.autoReconnect = true;
      this.squelchLevel = 0; // 0..45 (%) — 0 = aberto contínuo (sem cortes)
      this.scanScope = "bsb";
      this.scannerActive = false;
      this.isModulating = false;
      this.isReplaying = false;
      this.lastTxTimestamp = null;
      this.txStartTs = null;
      this.lastSignalTs = 0;
      this.waitingSinceTs = null;
      this._lastAudioTime = 0;
      this._lastProgressTs = 0;
      this._lastVoiceLevel = 0;
      this.scanLastSwitchTs = 0;
      this.stationHealth = {};
      this._lastHudSyncTs = 0;
      this._lastSpectrumBars = new Array(28).fill(0);
      this._freqBins = null;

      // Web Audio DSP Nodes (inicializados sob demanda em start())
      this.audioCtx = null;
      this.graphInitialized = false;
      this.mediaSource = null;
      this.hpFilter = null;
      this.presenceFilter = null;
      this.lpFilter = null;
      this.agcNode = null;
      this.squelchGainNode = null;
      this.liveGainNode = null;
      this.masterGainNode = null;
      this.analyserNode = null;
      this.captureNode = null;
      this.silentSinkGain = null;
      this.replaySource = null;
      this.replayGainNode = null;

      // Buffer circular PCM (15s)
      this.ringSampleRate = 44100;
      this.ringMaxSamples = this.ringSampleRate * 15;
      this.ringBuffer = null;
      this.ringWritePos = 0;
      this.ringFilled = 0;

      // Loops
      this.rafId = null;
      this.vadTimer = null;
      this.watchdogTimer = null;
      this.scannerTimer = null;

      this.audioEl = document.getElementById("atcStreamAudio");
      this.directAudioEl = typeof Audio !== "undefined" ? new Audio() : null;
      this.ytContainer = document.getElementById("atcYtContainer");
      this.ytIframe = null;
      this.canvasEl = document.getElementById("atcSpectrumCanvas");

      this._bindControls();
      this._bindAudioEvents();
      this._syncUI();
      this._drawIdleSpectrum();
      this.checkStationsHealth(false);
    }

    _isHttpOrigin() {
      return (
        typeof window !== "undefined" &&
        window.location &&
        (window.location.protocol === "http:" || window.location.protocol === "https:")
      );
    }

    _activeAudioElement() {
      return this.usingDirectFallback && this.directAudioEl ? this.directAudioEl : this.audioEl;
    }

    _bindControls() {
      const btnBg = document.getElementById("btnAtcBgToggle");
      const btnBgNext = document.getElementById("btnAtcBgNext");
      const bgChannelSelect = document.getElementById("atcBgChannelSelect");
      const btnMain = document.getElementById("btnAtcMainToggle");
      const volSlider = document.getElementById("atcBgVolume");
      const btnPlayUrl = document.getElementById("btnAtcPlayUrl");
      const urlInput = document.getElementById("atcCustomUrl");
      const btnClearLog = document.getElementById("btnClearAtcLog");

      const btnReplay = document.getElementById("btnAtcReplay15");
      const btnSaveWav = document.getElementById("btnAtcSaveWav");
      const btnScanner = document.getElementById("btnAtcScanner");
      const btnDspFilter = document.getElementById("btnAtcDspFilter");
      const btnAgc = document.getElementById("btnAtcAgc");
      const btnAutoReconnect = document.getElementById("btnAtcAutoReconnect");
      const squelchSlider = document.getElementById("atcSquelchSlider");
      const squelchLabel = document.getElementById("atcSquelchValueLabel");
      const scanScopeSelect = document.getElementById("atcScanScopeSelect");
      const btnCheckHealth = document.getElementById("btnCheckAtcHealth");

      if (btnBg) btnBg.addEventListener("click", () => this.toggle());
      if (btnMain) btnMain.addEventListener("click", () => this.toggle());

      if (volSlider) {
        volSlider.addEventListener("input", (e) => {
          this.setVolume(Number(e.target.value));
        });
      }

      if (btnReplay) {
        btnReplay.addEventListener("click", () => this.playInstantReplay(15));
      }
      if (btnSaveWav) {
        btnSaveWav.addEventListener("click", () => this.exportLastClipWav(15));
      }
      if (btnScanner) {
        btnScanner.addEventListener("click", () => this.toggleScanner());
      }
      if (btnDspFilter) {
        btnDspFilter.addEventListener("click", () => {
          this.dspFilterEnabled = !this.dspFilterEnabled;
          btnDspFilter.classList.toggle("active", this.dspFilterEnabled);
          this._applyDspParams();
          this._appendLog("DSP", `Filtro de clareza vocal (220–4.2 kHz) ${this.dspFilterEnabled ? "ativado" : "desativado"}.`);
        });
      }
      if (btnAgc) {
        btnAgc.addEventListener("click", () => {
          this.agcEnabled = !this.agcEnabled;
          btnAgc.classList.toggle("active", this.agcEnabled);
          this._applyDspParams();
          this._appendLog("AGC", `Ganho automático (AGC) ${this.agcEnabled ? "ativado" : "desativado"}.`);
        });
      }
      if (btnAutoReconnect) {
        btnAutoReconnect.addEventListener("click", () => {
          this.autoReconnect = !this.autoReconnect;
          btnAutoReconnect.classList.toggle("active", this.autoReconnect);
        });
      }
      if (squelchSlider) {
        squelchSlider.addEventListener("input", (e) => {
          this.squelchLevel = Number(e.target.value) || 0;
          if (squelchLabel) {
            squelchLabel.textContent = this.squelchLevel === 0 ? "0% (Aberto)" : `${this.squelchLevel}%`;
          }
          if (this.squelchLevel === 0 && this.squelchGainNode && this.audioCtx) {
            this.squelchGainNode.gain.setTargetAtTime(1.0, this.audioCtx.currentTime, 0.03);
          }
        });
      }
      if (scanScopeSelect) {
        scanScopeSelect.addEventListener("change", (e) => {
          this.scanScope = e.target.value || "bsb";
          this._syncUI();
        });
      }
      if (btnCheckHealth) {
        btnCheckHealth.addEventListener("click", () => this.checkStationsHealth(true));
      }

      if (bgChannelSelect) {
        bgChannelSelect.addEventListener("change", (e) => {
          const ch = e.target.value;
          if (!ch) return;
          if (this.scannerActive) {
            this.scannerActive = false;
            this._stopScannerTimer();
          }
          if (ch === "CUSTOM_STREAM" && !this.customUrl && !(urlInput && urlInput.value.trim())) {
            this.selectChannel("CUSTOM_STREAM", "STREAM", "Stream Externo");
            if (window.bsbApp && typeof window.bsbApp.switchTab === "function") {
              window.bsbApp.switchTab("atc");
            }
            if (urlInput) {
              setTimeout(() => urlInput.focus(), 80);
            }
            return;
          }
          const preset = REAL_ATC_CHANNELS[ch];
          const freq = preset ? preset.freq : "STREAM";
          const label = preset ? preset.label : "Stream ao Vivo Externo";
          this.selectChannel(ch, freq, label);
          if (!this.isPlaying) {
            this.start();
          }
        });
      }

      if (btnBgNext) {
        btnBgNext.addEventListener("click", () => {
          if (this.scannerActive) {
            this.scannerActive = false;
            this._stopScannerTimer();
          }
          const allKeys = Object.keys(REAL_ATC_CHANNELS);
          const onlineKeys = allKeys.filter((k) => this.stationHealth[k] && this.stationHealth[k].online);
          const pool = onlineKeys.length >= 1 ? onlineKeys : allKeys;
          const idx = pool.indexOf(this.channel);
          const nextCh = pool[(idx + 1) % pool.length];
          const preset = REAL_ATC_CHANNELS[nextCh];
          if (!preset) return;
          this.selectChannel(nextCh, preset.freq, preset.label);
          if (!this.isPlaying) {
            this.start();
          }
        });
      }

      document.querySelectorAll(".atc-channel-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const ch = btn.dataset.channel;
          const preset = REAL_ATC_CHANNELS[ch];
          const freq = preset ? preset.freq : (btn.dataset.freq || "STREAM");
          const label = preset ? preset.label : "Stream Externo";
          if (this.scannerActive) {
            this.scannerActive = false;
            this._stopScannerTimer();
          }
          this.selectChannel(ch, freq, label);
          if (ch !== "CUSTOM_STREAM" && !this.isPlaying) {
            this.start();
          }
        });
      });

      if (btnPlayUrl && urlInput) {
        btnPlayUrl.addEventListener("click", () => {
          const rawUrl = urlInput.value.trim();
          if (!rawUrl) return;
          if (this.scannerActive) {
            this.scannerActive = false;
            this._stopScannerTimer();
          }
          this.playCustomStream(rawUrl);
        });
      }

      document.querySelectorAll(".freq-row").forEach((row) => {
        row.addEventListener("click", () => {
          const ch = row.dataset.channel || "BSB_1285";
          const preset = REAL_ATC_CHANNELS[ch];
          const freq = preset ? preset.freq : (row.dataset.freq || "128.500");
          const label = preset ? preset.label : (row.dataset.label || "Frequência VHF");
          if (this.scannerActive) {
            this.scannerActive = false;
            this._stopScannerTimer();
          }
          this.selectChannel(ch, freq, label);
          if (!this.isPlaying) {
            this.start();
          }
        });
      });

      if (btnClearLog) {
        btnClearLog.addEventListener("click", () => this.clearLogs());
      }
    }

    _attachElementHandlers(el, isDirectFallback) {
      if (!el || typeof el.addEventListener !== "function") return;

      el.addEventListener("playing", () => {
        if (!this.isPlaying) return;
        if (isDirectFallback !== this.usingDirectFallback) return;
        this.waitingSinceTs = null;
        this._lastAudioTime = Number(el.currentTime) || 0;
        this._lastProgressTs = Date.now();
        this.streamStateText = `Ouvindo voz real VHF (${this.freqDisplay} MHz)`;
        this._appendLog(
          `${this.freqDisplay} MHz`,
          `Áudio VHF ao vivo conectado (${isDirectFallback ? "stream direto" : "proxy DSP ativo"}).`
        );
        this._syncUI();
      });

      el.addEventListener("waiting", () => {
        if (!this.isPlaying) return;
        if (isDirectFallback !== this.usingDirectFallback) return;
        if (!this.waitingSinceTs) this.waitingSinceTs = Date.now();
        this.streamStateText = `Conectando ao receptor ${this.freqDisplay} MHz...`;
        this._syncUI();
      });

      el.addEventListener("stalled", () => {
        if (!this.isPlaying) return;
        if (isDirectFallback !== this.usingDirectFallback) return;
        if (el.paused && !this.waitingSinceTs) {
          this.waitingSinceTs = Date.now();
        }
      });

      el.addEventListener("timeupdate", () => {
        if (this.isPlaying && isDirectFallback === this.usingDirectFallback) {
          this.waitingSinceTs = null;
          this._lastAudioTime = Number(el.currentTime) || 0;
          this._lastProgressTs = Date.now();
        }
      });

      el.addEventListener("ended", () => {
        if (!this.isPlaying || this.isReplaying) return;
        if (isDirectFallback !== this.usingDirectFallback) return;
        if (this.autoReconnect) {
          this._lastAudioTime = 0;
          this._lastProgressTs = Date.now();
          this.waitingSinceTs = null;
          this._appendLog("RECONECT", `Stream ${this.freqDisplay} MHz encerrou; reconectando...`);
          this._startTransmitters();
        }
      });

      el.addEventListener("error", () => {
        if (!this.isPlaying) return;
        if (isDirectFallback !== this.usingDirectFallback) return;
        const preset = REAL_ATC_CHANNELS[this.channel];
        if (preset && !isDirectFallback && this.directAudioEl) {
          this.usingDirectFallback = true;
          this.waitingSinceTs = Date.now();
          this._appendLog(`${this.freqDisplay} MHz`, "Alternando conexão para stream direto de contingência...");
          this.directAudioEl.src = preset.directUrl;
          this.directAudioEl.volume = this._effectiveFraction();
          this.directAudioEl.play().catch(() => {});
          return;
        }
        this.waitingSinceTs = this.waitingSinceTs || Date.now();
        this.streamStateText = "Falha ao conectar no receptor VHF selecionado";
        this._appendLog("ERRO", "Stream indisponível no momento. Tentando ou escolha outro canal.");
        this._syncUI();
      });
    }

    _bindAudioEvents() {
      this._attachElementHandlers(this.audioEl, false);
      this._attachElementHandlers(this.directAudioEl, true);
    }

    _initAudioGraph() {
      if (this.graphInitialized) {
        if (this.audioCtx && this.audioCtx.state === "suspended") {
          this.audioCtx.resume().catch(() => {});
        }
        return true;
      }
      if (!this.audioEl || typeof window === "undefined") return false;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      try {
        this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === "suspended") {
          this.audioCtx.resume().catch(() => {});
        }

        this.mediaSource = this.audioCtx.createMediaElementSource(this.audioEl);
        this.hpFilter = this.audioCtx.createBiquadFilter();
        this.hpFilter.type = "highpass";

        this.presenceFilter = this.audioCtx.createBiquadFilter();
        this.presenceFilter.type = "peaking";
        this.presenceFilter.frequency.value = 1750;
        this.presenceFilter.Q.value = 0.85;

        this.lpFilter = this.audioCtx.createBiquadFilter();
        this.lpFilter.type = "lowpass";

        this.agcNode = this.audioCtx.createDynamicsCompressor();
        this.agcNode.knee.value = 18;
        this.agcNode.attack.value = 0.015;
        this.agcNode.release.value = 0.35;

        this.analyserNode = this.audioCtx.createAnalyser();
        this.analyserNode.fftSize = 256;
        this.analyserNode.smoothingTimeConstant = 0.72;
        this._freqBins = new Uint8Array(this.analyserNode.frequencyBinCount);

        this.squelchGainNode = this.audioCtx.createGain();
        this.squelchGainNode.gain.value = 1.0;

        this.liveGainNode = this.audioCtx.createGain();
        this.liveGainNode.gain.value = 1.0;

        this.masterGainNode = this.audioCtx.createGain();
        this.masterGainNode.gain.value = this._effectiveFraction();

        // Buffer circular de 15 segundos conectado após o DSP/AGC (sem duplicar som)
        this.ringSampleRate = this.audioCtx.sampleRate || 44100;
        this.ringMaxSamples = this.ringSampleRate * 15;
        this.ringBuffer = new Float32Array(this.ringMaxSamples);
        this.ringWritePos = 0;
        this.ringFilled = 0;

        // Analyser medido ANTES do squelchGainNode e masterGainNode (elimina loop de feedback)
        this.mediaSource.connect(this.hpFilter);
        this.hpFilter.connect(this.presenceFilter);
        this.presenceFilter.connect(this.lpFilter);
        this.lpFilter.connect(this.agcNode);
        this.agcNode.connect(this.analyserNode);
        this.analyserNode.connect(this.squelchGainNode);
        this.squelchGainNode.connect(this.liveGainNode);
        this.liveGainNode.connect(this.masterGainNode);
        this.masterGainNode.connect(this.audioCtx.destination);

        if (typeof this.audioCtx.createScriptProcessor === "function") {
          this.captureNode = this.audioCtx.createScriptProcessor(4096, 1, 1);
          this.silentSinkGain = this.audioCtx.createGain();
          this.silentSinkGain.gain.value = 0;
          this.captureNode.onaudioprocess = (ev) => {
            if (!this.isPlaying || this.isReplaying || this.usingDirectFallback) return;
            const input = ev.inputBuffer.getChannelData(0);
            this._pushRingSamples(input);
          };
          this.agcNode.connect(this.captureNode);
          this.captureNode.connect(this.silentSinkGain);
          this.silentSinkGain.connect(this.audioCtx.destination);
        }

        // Quando Web Audio controla o ganho no masterGainNode, mantém o element em 1.0
        this.audioEl.volume = 1.0;
        this.graphInitialized = true;
        this._applyDspParams();
        return true;
      } catch (_err) {
        this.graphInitialized = false;
        return false;
      }
    }

    _applyDspParams() {
      if (!this.graphInitialized || !this.audioCtx) return;
      const t = this.audioCtx.currentTime;
      if (this.hpFilter) {
        this.hpFilter.frequency.setTargetAtTime(this.dspFilterEnabled ? 220 : 20, t, 0.03);
      }
      if (this.presenceFilter) {
        this.presenceFilter.frequency.setTargetAtTime(1750, t, 0.03);
        this.presenceFilter.Q.setTargetAtTime(0.85, t, 0.03);
        this.presenceFilter.gain.setTargetAtTime(this.dspFilterEnabled ? 2.5 : 0, t, 0.03);
      }
      if (this.lpFilter) {
        this.lpFilter.frequency.setTargetAtTime(this.dspFilterEnabled ? 4200 : 18000, t, 0.03);
      }
      if (this.agcNode) {
        this.agcNode.threshold.setTargetAtTime(this.agcEnabled ? -26 : 0, t, 0.03);
        this.agcNode.knee.setTargetAtTime(18, t, 0.03);
        this.agcNode.ratio.setTargetAtTime(this.agcEnabled ? 4 : 1, t, 0.03);
        this.agcNode.attack.setTargetAtTime(0.015, t, 0.03);
        this.agcNode.release.setTargetAtTime(0.35, t, 0.03);
      }
    }

    _pushRingSamples(chunk) {
      if (!this.ringBuffer || !chunk || !chunk.length) return;
      const len = this.ringMaxSamples;
      let pos = this.ringWritePos;
      for (let i = 0; i < chunk.length; i++) {
        this.ringBuffer[pos] = chunk[i];
        pos += 1;
        if (pos >= len) pos = 0;
      }
      this.ringWritePos = pos;
      this.ringFilled = Math.min(len, this.ringFilled + chunk.length);
    }

    _extractRecentSamples(seconds = 15) {
      if (!this.ringBuffer || this.ringFilled === 0) return new Float32Array(0);
      const count = Math.min(this.ringFilled, Math.floor(seconds * this.ringSampleRate));
      const out = new Float32Array(count);
      const len = this.ringMaxSamples;
      let readPos = (this.ringWritePos - count + len) % len;
      for (let i = 0; i < count; i++) {
        out[i] = this.ringBuffer[readPos];
        readPos += 1;
        if (readPos >= len) readPos = 0;
      }
      return out;
    }

    _stopReplay() {
      if (this.replaySource) {
        try {
          this.replaySource.onended = null;
          this.replaySource.stop();
          this.replaySource.disconnect();
        } catch (_e) {
          // Ignora caso já encerrado
        }
        this.replaySource = null;
      }
      if (this.replayGainNode) {
        try {
          this.replayGainNode.disconnect();
        } catch (_e) {
          // Ignora
        }
        this.replayGainNode = null;
      }
      this.isReplaying = false;
      this._applyEffectiveVolume();
      this._syncUI();
    }

    playInstantReplay(seconds = 15) {
      if (this.isReplaying) {
        this._stopReplay();
        this._appendLog("REPLAY", "Replay encerrado; retornando ao áudio ao vivo.");
        return;
      }

      if (!this.graphInitialized && !this._initAudioGraph()) {
        this._appendLog("REPLAY", "Ligue a escuta VHF primeiro para carregar o buffer de 15s.");
        return;
      }

      const samples = this._extractRecentSamples(seconds);
      if (samples.length < this.ringSampleRate * 0.5) {
        this._appendLog("REPLAY", "Buffer ainda vazio — deixe a escuta ligada alguns segundos para gravar.");
        return;
      }

      if (this.audioCtx.state === "suspended") {
        this.audioCtx.resume().catch(() => {});
      }

      const buffer = this.audioCtx.createBuffer(1, samples.length, this.ringSampleRate);
      buffer.copyToChannel(samples, 0);

      const src = this.audioCtx.createBufferSource();
      src.buffer = buffer;

      const rGain = this.audioCtx.createGain();
      rGain.gain.value = Math.max(0.25, this._effectiveFraction());

      this.isReplaying = true;
      this.replaySource = src;
      this.replayGainNode = rGain;
      this._applyEffectiveVolume();

      src.connect(rGain);
      rGain.connect(this.audioCtx.destination);
      if (this.analyserNode) {
        rGain.connect(this.analyserNode);
      }

      const durSec = (samples.length / this.ringSampleRate).toFixed(1);
      this._appendLog("REPLAY", `Reproduzindo os últimos ${durSec}s de fonia captados...`);
      this._startMeterLoop();
      this._syncUI();

      src.onended = () => {
        if (this.replaySource === src) {
          this._stopReplay();
        }
      };
      src.start();
    }

    exportLastClipWav(seconds = 15) {
      const samples = this._extractRecentSamples(seconds);
      if (!samples.length) {
        this._appendLog("WAV", "Nenhum áudio gravado no buffer ainda para exportar.");
        return;
      }

      const numSamples = samples.length;
      const buffer = new ArrayBuffer(44 + numSamples * 2);
      const view = new DataView(buffer);
      const writeStr = (offset, str) => {
        for (let i = 0; i < str.length; i++) {
          view.setUint8(offset + i, str.charCodeAt(i));
        }
      };

      writeStr(0, "RIFF");
      view.setUint32(4, 36 + numSamples * 2, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      view.setUint32(16, 16, true); // PCM
      view.setUint16(20, 1, true); // Mono
      view.setUint16(22, 1, true);
      view.setUint32(24, this.ringSampleRate, true);
      view.setUint32(28, this.ringSampleRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, "data");
      view.setUint32(40, numSamples * 2, true);

      let offset = 44;
      for (let i = 0; i < numSamples; i++) {
        const s = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }

      const blob = new Blob([view], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fonia-${this.channel}-${Date.now()}.wav`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      this._appendLog("WAV", `Trecho de ${(numSamples / this.ringSampleRate).toFixed(1)}s salvo em .wav.`);
    }

    toggleScanner() {
      this.scannerActive = !this.scannerActive;
      if (this.scannerActive) {
        if (!this.isPlaying) {
          this.start();
        }
        this.scanLastSwitchTs = Date.now();
        this._startScannerTimer();
        this._appendLog(
          "SCANNER",
          `Scanner VHF ativado (${this.scanScope === "bsb" ? "Dual-Watch Brasília" : "Varredura Completa"}).`
        );
      } else {
        this._stopScannerTimer();
        this._appendLog("SCANNER", "Scanner automático desativado.");
      }
      this._syncUI();
    }

    _startScannerTimer() {
      this._stopScannerTimer();
      this.scannerTimer = setInterval(() => this._scannerTick(), 1000);
    }

    _stopScannerTimer() {
      if (this.scannerTimer) {
        clearInterval(this.scannerTimer);
        this.scannerTimer = null;
      }
    }

    _scannerTick() {
      if (!this.scannerActive || !this.isPlaying || this.isReplaying) return;
      if (this.isModulating) return;

      const now = Date.now();
      const sinceLastVoice = this.lastTxTimestamp ? (now - this.lastTxTimestamp) : 999999;
      if ((now - this.scanLastSwitchTs) < 7000 || sinceLastVoice < 8000) return;

      let candidates = ["BSB_1285", "BSB_1340"];
      if (this.scanScope === "all") {
        const allKeys = Object.keys(REAL_ATC_CHANNELS);
        const onlineKeys = allKeys.filter((k) => this.stationHealth[k] && this.stationHealth[k].online);
        candidates = onlineKeys.length >= 2 ? onlineKeys : allKeys;
      }

      const idx = candidates.indexOf(this.channel);
      const nextCh = candidates[(idx + 1) % candidates.length];
      if (!nextCh || nextCh === this.channel) return;

      const preset = REAL_ATC_CHANNELS[nextCh];
      this.scanLastSwitchTs = now;
      this._appendLog("SCANNER", `Alternando escuta para ${preset.freq} MHz...`);
      this.selectChannel(nextCh, preset.freq, preset.label);
    }

    _startWatchdog() {
      this._stopWatchdog();
      this.watchdogTimer = setInterval(() => {
        if (!this.isPlaying || this.isReplaying || !this.autoReconnect || this.ytIframe) return;
        const activeEl = this._activeAudioElement();
        const now = Date.now();
        if (activeEl && !activeEl.paused) {
          const ct = Number(activeEl.currentTime) || 0;
          if (ct > this._lastAudioTime + 0.05) {
            this._lastAudioTime = ct;
            this._lastProgressTs = now;
            this.waitingSinceTs = null;
            return;
          }
        }
        const stalledSince = this._lastProgressTs || this.waitingSinceTs;
        if (stalledSince && (now - stalledSince) > 15000) {
          this._lastAudioTime = 0;
          this._lastProgressTs = now;
          this.waitingSinceTs = null;
          this._appendLog("RECONECT", `Stream ${this.freqDisplay} MHz sem avanço há 15s; reconectando...`);
          this._startTransmitters();
        }
      }, 2000);
    }

    _stopWatchdog() {
      if (this.watchdogTimer) {
        clearInterval(this.watchdogTimer);
        this.watchdogTimer = null;
      }
    }

    async checkStationsHealth(force = false) {
      if (!this._isHttpOrigin()) return;
      const pills = document.querySelectorAll("[data-health-station]");
      pills.forEach((p) => {
        p.className = "atc-health-pill checking";
        p.textContent = "Testando...";
      });

      const btnCheck = document.getElementById("btnCheckAtcHealth");
      if (btnCheck) {
        btnCheck.disabled = true;
        btnCheck.textContent = "⏳ Testando...";
      }

      try {
        const resp = await fetch(`/api/atc-status${force ? "?force=1" : ""}`, { cache: "no-store" });
        const data = await resp.json();
        const stations = data.stations || {};
        this.stationHealth = stations;

        let onlineCount = 0;
        const keys = Object.keys(stations);
        keys.forEach((k) => {
          if (stations[k] && stations[k].online) onlineCount += 1;
        });

        pills.forEach((p) => {
          const stId = p.getAttribute("data-health-station");
          const info = stations[stId];
          if (!info) {
            p.className = "atc-health-pill";
            p.textContent = "—";
          } else if (info.online) {
            p.className = "atc-health-pill online";
            p.textContent = `ONLINE • ${info.latency_ms}ms`;
          } else {
            p.className = "atc-health-pill offline";
            p.textContent = "OFFLINE";
          }
        });

        const bgSelect = document.getElementById("atcBgChannelSelect");
        if (bgSelect) {
          Array.from(bgSelect.options).forEach((opt) => {
            const info = stations[opt.value];
            if (!info) return;
            const cleanText = opt.textContent.replace(/^(🟢|⚪)\s+/, "");
            opt.textContent = `${info.online ? "🟢" : "⚪"} ${cleanText}`;
          });
        }

        if (force) {
          this._appendLog("RECEPTORES", `${onlineCount}/${keys.length} receptores VHF online no momento.`);
        }
      } catch (_err) {
        pills.forEach((p) => {
          p.className = "atc-health-pill offline";
          p.textContent = "SEM REDE";
        });
      } finally {
        if (btnCheck) {
          btnCheck.disabled = false;
          btnCheck.textContent = "📡 Testar Receptores";
        }
      }
    }

    _startVadTimer() {
      this._stopVadTimer();
      this.vadTimer = setInterval(() => this._updateVad(), 120);
    }

    _stopVadTimer() {
      if (this.vadTimer) {
        clearInterval(this.vadTimer);
        this.vadTimer = null;
      }
    }

    _measureVoiceLevel() {
      if (!this.analyserNode || !this.graphInitialized || !this._freqBins) return 0;
      this.analyserNode.getByteFrequencyData(this._freqBins);
      let voiceSum = 0;
      let count = 0;
      // Bins 2..24 (~340 Hz a ~4100 Hz) representam energia principal da voz
      for (let i = 2; i <= 24 && i < this._freqBins.length; i++) {
        voiceSum += this._freqBins[i];
        count += 1;
      }
      return count > 0 ? (voiceSum / (count * 255)) * 100 : 0;
    }

    _updateVad() {
      if (!this.isPlaying || this.isReplaying || this.usingDirectFallback || !this.graphInitialized) {
        return;
      }
      const voiceLevel = this._measureVoiceLevel();
      this._lastVoiceLevel = voiceLevel;
      const now = Date.now();

      // Se squelch == 0%, mantém áudio 100% contínuo (sem atenuar/cortar)
      if (this.squelchLevel === 0) {
        if (this.squelchGainNode && this.audioCtx) {
          this.squelchGainNode.gain.setTargetAtTime(1.0, this.audioCtx.currentTime, 0.03);
        }
        if (voiceLevel > 6) {
          this.lastSignalTs = now;
          this.lastTxTimestamp = now;
          if (!this.isModulating) {
            this.isModulating = true;
            this.txStartTs = now;
          }
        } else if ((now - this.lastSignalTs) > 1500) {
          if (this.isModulating && this.txStartTs) {
            const dur = (now - this.txStartTs) / 1000;
            if (dur >= 1.3) {
              this._appendLog(`${this.freqDisplay} MHz`, `Transmissão VHF captada (${dur.toFixed(1)}s).`);
            }
          }
          this.isModulating = false;
          this.txStartTs = null;
        }
        return;
      }

      if (voiceLevel > this.squelchLevel) {
        this.lastSignalTs = now;
        this.lastTxTimestamp = now;
        if (!this.isModulating) {
          this.isModulating = true;
          this.txStartTs = now;
        }
        if (this.squelchGainNode && this.audioCtx) {
          this.squelchGainNode.gain.setTargetAtTime(1.0, this.audioCtx.currentTime, 0.025);
        }
      } else if ((now - this.lastSignalTs) > 1500) {
        if (this.isModulating && this.txStartTs) {
          const dur = (now - this.txStartTs) / 1000;
          if (dur >= 1.3) {
            this._appendLog(`${this.freqDisplay} MHz`, `Transmissão VHF captada (${dur.toFixed(1)}s).`);
          }
        }
        this.isModulating = false;
        this.txStartTs = null;
        if (this.squelchGainNode && this.audioCtx) {
          this.squelchGainNode.gain.setTargetAtTime(0.20, this.audioCtx.currentTime, 0.12);
        }
      }
    }

    _startMeterLoop() {
      if (this.rafId) return;
      let lastDrawTs = 0;
      const tick = (ts) => {
        if (!this.isPlaying && !this.isReplaying) {
          this.rafId = null;
          this._drawIdleSpectrum();
          return;
        }
        if (!document.hidden && ts - lastDrawTs >= 50) {
          const atcTab = document.getElementById("tab-atc");
          if (atcTab && atcTab.classList.contains("active")) {
            lastDrawTs = ts;
            this._renderSpectrumFrame();
          }
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _stopMeterLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this._drawIdleSpectrum();
    }

    _drawIdleSpectrum() {
      const canvas = this.canvasEl;
      if (!canvas || typeof canvas.getContext !== "function") return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Linha de limiar de Squelch
      const sqY = h - Math.max(2, (this.squelchLevel / 100) * (h - 6)) - 2;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
      ctx.beginPath();
      ctx.moveTo(0, sqY);
      ctx.lineTo(w, sqY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    _renderSpectrumFrame() {
      const canvas = this.canvasEl;
      if (!canvas || typeof canvas.getContext !== "function") return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const barCount = 28;
      const now = Date.now();

      if (this.analyserNode && this.graphInitialized && !this.usingDirectFallback && this._freqBins) {
        this.analyserNode.getByteFrequencyData(this._freqBins);

        const gap = 3;
        const barW = (w - gap * (barCount - 1)) / barCount;
        for (let b = 0; b < barCount; b++) {
          const binIdx = 1 + Math.floor((b / barCount) * 32);
          const rawNorm = (this._freqBins[binIdx] || 0) / 255;
          this._lastSpectrumBars[b] = this._lastSpectrumBars[b] * 0.45 + rawNorm * 0.55;
          const barH = Math.max(2, this._lastSpectrumBars[b] * (h - 6));
          const x = b * (barW + gap);
          const y = h - barH;

          ctx.fillStyle = this.isReplaying
            ? "#38bdf8"
            : this.isModulating
              ? "#4ade80"
              : "#334155";
          ctx.fillRect(x, y, barW, barH);
        }

        if ((now - this._lastHudSyncTs) > 140) {
          this._lastHudSyncTs = now;
          const lvl = this.isReplaying ? this._measureVoiceLevel() : this._lastVoiceLevel;
          this._updateTelemetryHud(lvl);
        }
      } else {
        // Fallback visual quando rodando sem Web Audio analyser (ex: stream direto/YouTube)
        if ((now - this._lastHudSyncTs) > 300) {
          this._lastHudSyncTs = now;
          this._updateTelemetryHud(12);
        }
      }

      // Linha visual do Squelch
      const sqY = h - Math.max(2, (this.squelchLevel / 100) * (h - 6)) - 2;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, sqY);
      ctx.lineTo(w, sqY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    _updateTelemetryHud(voiceLevel = 0) {
      const modBadge = document.getElementById("atcModulationBadge");
      const dbLabel = document.getElementById("atcSignalDbLabel");
      const lastTxEl = document.getElementById("atcLastTxLabel");

      if (modBadge) {
        if (this.isReplaying) {
          modBadge.textContent = "⏪ REPLAY 15s";
          modBadge.className = "vhf-mod-badge replaying";
        } else if (!this.isPlaying) {
          modBadge.textContent = "STANDBY";
          modBadge.className = "vhf-mod-badge";
        } else if (this.usingDirectFallback || this.channel === "CUSTOM_STREAM") {
          modBadge.textContent = "🟢 STREAM DIRETO";
          modBadge.className = "vhf-mod-badge modulating";
        } else if (this.isModulating) {
          modBadge.textContent = "🟢 RX MODULANDO (VOZ)";
          modBadge.className = "vhf-mod-badge modulating";
        } else if (this.scannerActive) {
          modBadge.textContent = "🔄 VARRENDO FREQ...";
          modBadge.className = "vhf-mod-badge scanning";
        } else {
          modBadge.textContent = this.squelchLevel > 0 ? "SILÊNCIO (SQUELCH)" : "CHIADO ABERTO";
          modBadge.className = "vhf-mod-badge squelched";
        }
      }

      if (dbLabel) {
        if (!this.isPlaying && !this.isReplaying) {
          dbLabel.textContent = "S0 • -60 dB";
        } else {
          const clamped = Math.max(0, Math.min(100, voiceLevel));
          const db = Math.max(-60, Math.min(0, Math.round(-60 + (clamped / 100) * 60)));
          const sUnit = Math.min(9, Math.max(1, Math.round((clamped / 100) * 9)));
          dbLabel.textContent = `S${sUnit} • ${db} dB`;
        }
      }

      if (lastTxEl) {
        lastTxEl.textContent = this.lastTxTimestamp
          ? `Última fonia: ${formatTime(this.lastTxTimestamp)}`
          : "Última fonia: —";
      }
    }

    selectChannel(channel, freq = null, label = null) {
      const wasPlaying = this.isPlaying;
      if (wasPlaying) {
        this._stopTransmitters();
      }

      const preset = REAL_ATC_CHANNELS[channel];
      this.channel = channel;
      this.freqDisplay = freq || (preset ? preset.freq : "STREAM");
      this.stationLabel = label || (preset ? preset.label : "Stream Externo");
      this.usingDirectFallback = !this._isHttpOrigin();
      this.isModulating = false;
      this.txStartTs = null;

      document.querySelectorAll(".atc-channel-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.channel === channel);
      });

      if (wasPlaying) {
        if (channel === "CUSTOM_STREAM" && !this.customUrl) {
          const urlInput = document.getElementById("atcCustomUrl");
          if (urlInput && urlInput.value.trim()) {
            this.customUrl = sanitizeStreamUrl(urlInput.value);
          }
        }
        this._startTransmitters();
      }
      this._syncUI();
    }

    playCustomStream(url) {
      this.customUrl = sanitizeStreamUrl(url);
      this.selectChannel("CUSTOM_STREAM", "STREAM", "Stream ao Vivo Externo");
      this.start();
    }

    toggle() {
      if (this.isPlaying) {
        this.stop();
      } else {
        this.start();
      }
    }

    start() {
      if (this.channel === "CUSTOM_STREAM" && !this.customUrl) {
        const urlInput = document.getElementById("atcCustomUrl");
        if (urlInput && urlInput.value.trim()) {
          this.customUrl = sanitizeStreamUrl(urlInput.value);
        } else {
          this._appendLog("STREAM", "Cole um link de stream MP3/YouTube no campo acima ou escolha uma frequência real de Brasília.");
          this.selectChannel("BSB_1285");
        }
      }

      this._stopReplay();
      this.isPlaying = true;
      this.usingDirectFallback = !this._isHttpOrigin();
      this.waitingSinceTs = Date.now();
      this._lastAudioTime = 0;
      this._lastProgressTs = Date.now();
      this.isModulating = false;
      this.txStartTs = null;
      this.streamStateText = `Conectando ao receptor ${this.freqDisplay} MHz...`;

      if (!this.usingDirectFallback && this.channel !== "CUSTOM_STREAM") {
        this._initAudioGraph();
      }

      this._startTransmitters();
      this._registerMediaSession();
      this._startMeterLoop();
      this._startVadTimer();
      this._startWatchdog();
      if (this.scannerActive) {
        this._startScannerTimer();
      }
      this._syncUI();
    }

    stop() {
      this.isPlaying = false;
      this.scannerActive = false;
      this.isModulating = false;
      this.waitingSinceTs = null;
      this._lastAudioTime = 0;
      this._lastProgressTs = 0;
      this.txStartTs = null;
      this.streamStateText = "Áudio real VHF em segundo plano desligado";
      this._stopReplay();
      this._stopVadTimer();
      this._stopScannerTimer();
      this._stopWatchdog();
      this._stopTransmitters();
      this._stopMeterLoop();
      this._syncUI();
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(100, Number(val) || 0));
      this._applyEffectiveVolume();
    }

    duck(durationMs = 4800) {
      if (!this.isPlaying && !this.isReplaying) return;
      this.isDucked = true;
      this._applyEffectiveVolume();
      if (this.duckTimer) clearTimeout(this.duckTimer);
      this.duckTimer = setTimeout(() => {
        this.isDucked = false;
        this._applyEffectiveVolume();
      }, durationMs);
    }

    _effectiveFraction() {
      const base = this.volume / 100;
      return this.isDucked ? base * 0.18 : base;
    }

    _applyEffectiveVolume() {
      const eff = this._effectiveFraction();
      if (this.graphInitialized && this.masterGainNode && this.audioCtx) {
        if (this.liveGainNode) {
          this.liveGainNode.gain.setTargetAtTime(this.isReplaying ? 0 : 1.0, this.audioCtx.currentTime, 0.03);
        }
        this.masterGainNode.gain.setTargetAtTime(eff, this.audioCtx.currentTime, 0.03);
      } else if (this.audioEl) {
        this.audioEl.volume = this.isReplaying ? 0 : eff;
      }

      if (this.replayGainNode && this.audioCtx && this.isReplaying) {
        this.replayGainNode.gain.setTargetAtTime(Math.max(0.2, eff), this.audioCtx.currentTime, 0.03);
      }

      if (this.directAudioEl) {
        this.directAudioEl.volume = this.isReplaying ? 0 : eff;
      }

      if (this.ytIframe && this.ytIframe.contentWindow) {
        try {
          this.ytIframe.contentWindow.postMessage(
            JSON.stringify({ event: "command", func: "setVolume", args: [Math.round(eff * 100)] }),
            "*"
          );
        } catch (_e) {
          // Ignora caso sandbox restrinja postMessage
        }
      }
    }

    _extractYoutubeId(url) {
      const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
      return m ? m[1] : null;
    }

    _startTransmitters() {
      this._stopTransmitters();
      this._lastAudioTime = 0;
      this._lastProgressTs = Date.now();

      if (this.channel === "CUSTOM_STREAM" && this.customUrl) {
        const ytId = this._extractYoutubeId(this.customUrl);
        if (ytId && this.ytContainer) {
          const iframe = document.createElement("iframe");
          iframe.width = "200";
          iframe.height = "120";
          iframe.allow = "autoplay; encrypted-media";
          iframe.src = `https://www.youtube.com/embed/${ytId}?autoplay=1&enablejsapi=1`;
          this.ytContainer.innerHTML = "";
          this.ytContainer.appendChild(iframe);
          this.ytIframe = iframe;
          this.streamStateText = `YouTube Live (${ytId}) em 2º plano`;
          this._appendLog("YOUTUBE", `Sintonizado em live do YouTube (${ytId}) em segundo plano.`);
          return;
        }

        const customPlayer = this.directAudioEl || this.audioEl;
        if (customPlayer) {
          this.usingDirectFallback = Boolean(this.directAudioEl);
          customPlayer.src = this.customUrl;
          customPlayer.volume = this._effectiveFraction();
          customPlayer.play().then(() => {
            this.streamStateText = "Reproduzindo stream externo em 2º plano";
            this._appendLog("STREAM", `Conectado ao stream externo: ${this.customUrl}`);
            this._syncUI();
          }).catch(() => {
            this._appendLog("STREAM", "Não foi possível reproduzir o stream diretamente. Tente outro link MP3 ou YouTube Live.");
          });
          return;
        }
      }

      const preset = REAL_ATC_CHANNELS[this.channel] || REAL_ATC_CHANNELS.BSB_1285;
      this._appendLog(`${preset.freq} MHz`, `Conectando ao receptor VHF real: ${preset.label}...`);

      if (!this.usingDirectFallback && this.audioEl && this._isHttpOrigin()) {
        if (!this.graphInitialized) {
          this._initAudioGraph();
        }
        this.audioEl.src = `${preset.proxyUrl}&_t=${Date.now()}`;
        this._applyEffectiveVolume();
        const playPromise = this.audioEl.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch((err) => {
            if (err && err.name === "AbortError") return;
            if (!this.usingDirectFallback && this.isPlaying && this.directAudioEl) {
              this.usingDirectFallback = true;
              this.directAudioEl.src = preset.directUrl;
              this.directAudioEl.volume = this._effectiveFraction();
              this.directAudioEl.play().catch(() => {});
            }
          });
        }
      } else {
        const directEl = this.directAudioEl || this.audioEl;
        if (directEl) {
          this.usingDirectFallback = Boolean(this.directAudioEl);
          directEl.src = preset.directUrl;
          directEl.volume = this._effectiveFraction();
          directEl.play().catch(() => {});
        }
      }
    }

    _stopTransmitters() {
      [this.audioEl, this.directAudioEl].forEach((el) => {
        if (!el) return;
        try {
          el.pause();
          el.removeAttribute("src");
          if (typeof el.load === "function") {
            el.load();
          }
        } catch (_e) {
          // Ignora em ambiente headless
        }
      });
      if (this.ytContainer) {
        this.ytContainer.innerHTML = "";
      }
      this.ytIframe = null;
    }

    updateMetar(sbbrData) {
      this.latestMetar = sbbrData || null;
    }

    updateContext(flights, alerts) {
      this.latestFlights = flights || [];
      this.latestAlerts = alerts || [];
    }

    _appendLog(tag, text) {
      this.logs.unshift({ ts: Date.now(), tag, text });
      if (this.logs.length > 35) this.logs.pop();
      this._renderLogs();
    }

    clearLogs() {
      this.logs = [];
      this._renderLogs();
    }

    _renderLogs() {
      const box = document.getElementById("atcRadioLog");
      if (!box) return;
      if (!this.logs.length) {
        box.innerHTML = `<div class="atc-log-empty">Clique em Ligar Escuta VHF Real para ouvir as comunicações ao vivo em Brasília. Nota: em rádio real, há silêncio nos intervalos entre chamadas.</div>`;
        return;
      }
      box.innerHTML = "";
      this.logs.forEach((item) => {
        const div = document.createElement("div");
        div.className = "atc-log-item";
        const timeEl = document.createElement("time");
        timeEl.textContent = `[${formatTime(item.ts)}] ${item.tag}`;
        const spanEl = document.createElement("span");
        spanEl.textContent = item.text;
        div.appendChild(timeEl);
        div.appendChild(spanEl);
        box.appendChild(div);
      });
    }

    _registerMediaSession() {
      if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: `${this.freqDisplay} MHz • ${this.stationLabel}`,
          artist: "Flight on time (VHF Pro DSP)",
          album: "Escuta Aérea Brasil"
        });
        navigator.mediaSession.setActionHandler("play", () => this.start());
        navigator.mediaSession.setActionHandler("pause", () => this.stop());
      } catch (_e) {
        // Ignora
      }
    }

    _syncUI() {
      const freqEl = document.getElementById("vhfFreqDisplay");
      const descEl = document.getElementById("vhfStationDesc");
      const squelchEl = document.getElementById("atcSquelchBadge");
      const bgStation = document.getElementById("atcBgStation");
      const bgStatus = document.getElementById("atcBgStatus");
      const dot = document.getElementById("atcOnAirDot");
      const badge = document.getElementById("atcBadge");
      const btnBg = document.getElementById("btnAtcBgToggle");
      const bgChannelSelect = document.getElementById("atcBgChannelSelect");
      const btnMain = document.getElementById("btnAtcMainToggle");
      const btnReplay = document.getElementById("btnAtcReplay15");
      const btnScanner = document.getElementById("btnAtcScanner");

      if (freqEl) freqEl.textContent = this.freqDisplay;
      if (descEl) descEl.textContent = this.stationLabel;
      if (squelchEl) {
        squelchEl.textContent = this.isReplaying ? "REPLAY" : this.isPlaying ? "ON AIR" : "STANDBY";
        squelchEl.classList.toggle("onair", this.isPlaying || this.isReplaying);
      }
      if (bgStation) {
        bgStation.textContent =
          this.freqDisplay === "STREAM"
            ? "Stream ao Vivo • 2º Plano"
            : `${this.channel.split("_")[0]} • ${this.freqDisplay} MHz`;
      }
      if (bgChannelSelect && bgChannelSelect.value !== this.channel) {
        bgChannelSelect.value = this.channel;
      }
      if (bgStatus) {
        bgStatus.textContent = this.isReplaying
          ? "Reproduzindo replay dos últimos 15s..."
          : this.streamStateText;
      }
      if (dot) dot.classList.toggle("live", this.isPlaying);
      if (badge) {
        badge.textContent = this.scannerActive ? "SCAN" : this.isPlaying ? "ON" : "OFF";
        badge.className = this.isPlaying ? "tab-badge" : "tab-badge neutral";
        if (this.isPlaying) {
          badge.style.background = "rgba(34, 197, 94, 0.22)";
          badge.style.color = "#4ade80";
        } else {
          badge.style.background = "";
          badge.style.color = "";
        }
      }
      if (btnBg) {
        btnBg.textContent = this.isPlaying ? "⏸ Pausar" : "▶ Ouvir";
        btnBg.classList.toggle("active", this.isPlaying);
      }
      if (btnMain) {
        btnMain.textContent = this.isPlaying ? "⏹ Parar Escuta VHF Real" : "▶ Ligar Escuta VHF Real";
        btnMain.classList.toggle("sim-active", this.isPlaying);
      }
      if (btnReplay) {
        btnReplay.textContent = this.isReplaying ? "⏹ Parar Replay" : "⏪ Replay 15s";
        btnReplay.classList.toggle("replaying", this.isReplaying);
      }
      if (btnScanner) {
        const modeLabel = this.scanScope === "bsb" ? "Scanner BSB" : "Scanner Tudo";
        btnScanner.textContent = this.scannerActive ? `⏸ Parar ${modeLabel}` : `🔄 ${modeLabel}`;
        btnScanner.classList.toggle("scanning", this.scannerActive);
      }

      this._updateTelemetryHud(0);
    }
  }

  // ---------------------------------------------------------------------------
  // 8. Controlador Principal da Aplicação
  // ---------------------------------------------------------------------------
  class BSBAlternadosApp {
    constructor() {
      this.settings = {
        enableGoAround: true,
        enableHolding: true,
        alertAirlines: this._loadAlertAirlinesPref(),
        soundEnabled: true,
        ttsEnabled: true,
        keepScreenOn: this._loadKeepScreenOnPref(),
        volume: 80,
        goAroundAlt: 5800,
        holdingAngle: 300,
        pollIntervalSec: 8
      };

      this.flights = [];
      this.flightFilter = "all";
      this.airlineFilter = "all";
      this.searchTerm = "";
      this.selectedHex = null;
      this._bannerAlertCallsign = null;
      this.activeTab = "alerts";
      this._flightsTableDirty = false;
      this._alertsRenderSig = "";
      this._pendingVisualRefresh = false;
      this._flightSearchTimer = null;
      this.pollTimer = null;
      this.simTimer = null;
      this.apkPollTimer = null;
      this.lastMetarFetch = 0;
      this.latestSbbrMetar = null;
      this._screenWakeLock = null;

      this._bootStartedAt = Date.now();
      this._initialBootDone = false;
      this._loaderDismissed = false;
      this._bootSafetyTimer = null;
      this._bootProgress = 0;

      this.dispatcher = new AlertDispatcher(() => this.settings);
      this.tracker = new FlightTrackerEngine(() => this.settings);
      this.sim = new SimulationEngine();
      this.radar = new RadarMapController((fl) => this.selectFlight(fl));
      this.atcRadio = new AtcRadioController(() => this.dispatcher);

      this._updateInitialLoader(35, "Sintonizando tráfego ADS-B na TMA Brasília...", {
        "step-map": "done",
        "step-adsb": "active",
        "step-metar": "pending"
      });
      this._bootSafetyTimer = setTimeout(() => {
        if (!this._loaderDismissed) {
          this._updateInitialLoader(100, "Radar SBBR operacional!", {
            "step-map": "done",
            "step-adsb": "done",
            "step-metar": "done"
          });
          this._dismissInitialLoader();
        }
      }, 3800);

      this._bindUI();
      this._registerSW();
      this.startLiveMode();
    }

    _updateInitialLoader(percent, statusText, stepStates) {
      const nextPct = Math.max(this._bootProgress || 0, Math.min(100, Math.round(percent)));
      this._bootProgress = nextPct;

      const fillEl = document.getElementById("loaderProgressFill");
      const pctEl = document.getElementById("loaderPercent");
      const statusEl = document.getElementById("loaderStatusText");

      if (fillEl) fillEl.style.width = `${nextPct}%`;
      if (pctEl) pctEl.textContent = `${nextPct}%`;
      if (statusEl && statusText) statusEl.textContent = statusText;

      if (stepStates) {
        const badgeLabels = {
          done: "CONCLUÍDO",
          active: "ATIVO",
          pending: "AGUARDANDO"
        };
        Object.entries(stepStates).forEach(([stepId, state]) => {
          const stepEl = document.getElementById(stepId);
          if (!stepEl) return;
          stepEl.classList.remove("pending", "active", "done");
          stepEl.classList.add(state);
          const badgeEl = stepEl.querySelector(".step-badge");
          if (badgeEl && badgeLabels[state]) {
            badgeEl.textContent = badgeLabels[state];
          }
        });
      }
    }

    _finishInitialBoot() {
      if (this._loaderDismissed) return;
      this._updateInitialLoader(100, "Radar SBBR operacional!", {
        "step-map": "done",
        "step-adsb": "done",
        "step-metar": "done"
      });
      const elapsed = Date.now() - this._bootStartedAt;
      const remaining = Math.max(0, 1200 - elapsed);
      setTimeout(() => {
        this._dismissInitialLoader();
      }, remaining);
    }

    _dismissInitialLoader() {
      if (this._loaderDismissed) return;
      this._loaderDismissed = true;
      if (this._bootSafetyTimer) {
        clearTimeout(this._bootSafetyTimer);
        this._bootSafetyTimer = null;
      }

      const loader = document.getElementById("initialLoader");
      if (!loader) return;

      if (this.radar && this.radar.map && typeof this.radar.map.invalidateSize === "function") {
        this.radar.map.invalidateSize();
      } else if (this.radar && this.radar.useCanvas) {
        this.radar.renderCanvas();
      }

      loader.classList.add("is-hiding");
      setTimeout(() => {
        loader.classList.add("hidden");
        if (this.radar && this.radar.map && typeof this.radar.map.invalidateSize === "function") {
          this.radar.map.invalidateSize();
        }
      }, 460);
    }

    _scheduleMapResize() {
      if (this._mapResizeTimer) {
        clearTimeout(this._mapResizeTimer);
      }
      this._mapResizeTimer = setTimeout(() => {
        this._mapResizeTimer = null;
        if (this.radar && this.radar.map && typeof this.radar.map.invalidateSize === "function") {
          this.radar.map.invalidateSize();
        } else if (this.radar && this.radar.useCanvas) {
          this.radar.renderCanvas();
        }
      }, 120);
    }

    _loadKeepScreenOnPref() {
      try {
        return localStorage.getItem("bsb_keep_screen_on") === "1";
      } catch (_err) {
        return false;
      }
    }

    _saveKeepScreenOnPref(enabled) {
      try {
        localStorage.setItem("bsb_keep_screen_on", enabled ? "1" : "0");
      } catch (_err) {
        // Ignora erro caso armazenamento local esteja indisponível
      }
    }

    _loadAlertAirlinesPref() {
      try {
        const raw = localStorage.getItem("bsb_alert_airlines");
        if (!raw) return [...ALL_ALERT_AIRLINES];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [...ALL_ALERT_AIRLINES];
        const valid = [...new Set(parsed.filter((k) => ALL_ALERT_AIRLINES.includes(k)))];
        return valid.length > 0 ? valid : [...ALL_ALERT_AIRLINES];
      } catch (_err) {
        return [...ALL_ALERT_AIRLINES];
      }
    }

    _saveAlertAirlinesPref(list) {
      try {
        localStorage.setItem("bsb_alert_airlines", JSON.stringify(list));
      } catch (_err) {
        // Ignora erro caso armazenamento local esteja indisponível
      }
    }

    isAirlineAllowedForAlert(callsign) {
      const selected = this.settings?.alertAirlines;
      if (!Array.isArray(selected) || selected.length === 0) return true;
      return selected.includes(getAirlineCategory(callsign));
    }

    getFilteredAlerts() {
      return this.tracker.activeAlerts.filter((al) => this.isAirlineAllowedForAlert(al.callsign));
    }

    _syncAlertAirlineUI() {
      const selected = Array.isArray(this.settings.alertAirlines) && this.settings.alertAirlines.length > 0
        ? this.settings.alertAirlines
        : ALL_ALERT_AIRLINES;
      const allActive = selected.length === ALL_ALERT_AIRLINES.length;

      document.querySelectorAll(".alert-airline-pill").forEach((pill) => {
        const key = pill.dataset.alertAirline;
        if (key === "all") {
          pill.classList.toggle("active", allActive);
        } else {
          pill.classList.toggle("active", !allActive && selected.includes(key));
        }
      });

      document.querySelectorAll(".rule-alert-airline-check").forEach((chk) => {
        chk.checked = selected.includes(chk.dataset.alertAirline);
      });

      const statusEl = document.getElementById("alertAirlineFilterStatus");
      if (statusEl) {
        if (allActive) {
          statusEl.textContent = "Todas ativas";
        } else if (selected.length === 1) {
          const meta = AIRLINE_FILTER_META[selected[0]];
          statusEl.textContent = `Apenas ${meta ? meta.pillLabel : selected[0]}`;
        } else {
          statusEl.textContent = `${selected.length} de ${ALL_ALERT_AIRLINES.length} ativas`;
        }
      }

      this._updateAlertAirlinePillCounts();
    }

    _updateAlertAirlinePillCounts() {
      const counts = { all: this.tracker.activeAlerts.length };
      for (const key of ALL_ALERT_AIRLINES) counts[key] = 0;
      for (const al of this.tracker.activeAlerts) {
        const cat = al.airlineCategory || getAirlineCategory(al.callsign);
        if (counts[cat] != null) counts[cat] += 1;
      }

      document.querySelectorAll(".alert-airline-pill").forEach((pill) => {
        const key = pill.dataset.alertAirline;
        const cnt = counts[key] || 0;
        if (key === "all") {
          pill.textContent = cnt > 0 ? `Todas (${cnt})` : "Todas";
        } else {
          const meta = AIRLINE_FILTER_META[key];
          if (meta) {
            pill.textContent = cnt > 0 ? `${meta.pillLabel} (${cnt})` : meta.pillLabel;
          }
        }
      });
    }

    setAlertAirlines(airlinesList) {
      const normalized = Array.isArray(airlinesList)
        ? [...new Set(airlinesList.filter((k) => ALL_ALERT_AIRLINES.includes(k)))]
        : [];
      const next = normalized.length > 0 ? normalized : [...ALL_ALERT_AIRLINES];

      this.settings.alertAirlines = next;
      this._saveAlertAirlinesPref(next);
      this._syncAlertAirlineUI();

      if (this._bannerAlertCallsign && !this.isAirlineAllowedForAlert(this._bannerAlertCallsign)) {
        const banner = document.getElementById("criticalBanner");
        if (banner) {
          banner.classList.add("hidden");
          this._scheduleMapResize();
        }
      }

      const visibleAlerts = this.getFilteredAlerts();
      document.getElementById("alertsBadge").textContent = String(visibleAlerts.length);
      if (this.atcRadio) {
        this.atcRadio.updateContext(this.flights, visibleAlerts);
      }
      this.renderAlerts();
    }

    toggleAlertAirlinePill(key) {
      if (key === "all") {
        this.setAlertAirlines(ALL_ALERT_AIRLINES);
        return;
      }
      if (!ALL_ALERT_AIRLINES.includes(key)) return;

      const current = Array.isArray(this.settings.alertAirlines)
        ? this.settings.alertAirlines
        : ALL_ALERT_AIRLINES;

      if (current.length === ALL_ALERT_AIRLINES.length) {
        this.setAlertAirlines([key]);
        return;
      }

      const exists = current.includes(key);
      const next = exists
        ? current.filter((item) => item !== key)
        : [...current, key];

      this.setAlertAirlines(next.length > 0 ? next : ALL_ALERT_AIRLINES);
    }

    async setKeepScreenOn(enabled) {
      const active = Boolean(enabled);
      this.settings.keepScreenOn = active;
      this._saveKeepScreenOnPref(active);

      const keepScreenEl = document.getElementById("ruleKeepScreenOn");
      if (keepScreenEl) {
        keepScreenEl.checked = active;
      }

      const hintEl = document.getElementById("keepScreenOnHint");
      const defaultHint = "Evita que a tela do celular apague ou bloqueie durante o monitoramento do radar.";
      const activeHint = "Ativo: a tela do dispositivo permanecerá acesa durante o monitoramento.";
      const unsupportedHint = "Navegador sem suporte a Wake Lock (use Chrome/Edge ou o App Android).";

      if (window.AndroidBridge && typeof window.AndroidBridge.setKeepScreenOn === "function") {
        try {
          window.AndroidBridge.setKeepScreenOn(active);
        } catch (_err) {
          // Ignora falha na ponte nativa Android
        }
        if (hintEl) hintEl.textContent = active ? activeHint : defaultHint;
        return;
      }

      if (active) {
        if (!("wakeLock" in navigator) || !navigator.wakeLock || typeof navigator.wakeLock.request !== "function") {
          if (hintEl) hintEl.textContent = unsupportedHint;
          return;
        }
        if (!this._screenWakeLock) {
          try {
            const lock = await navigator.wakeLock.request("screen");
            if (!this.settings.keepScreenOn) {
              try { await lock.release(); } catch (_e) {}
              return;
            }
            this._screenWakeLock = lock;
            lock.addEventListener("release", () => {
              if (this._screenWakeLock === lock) {
                this._screenWakeLock = null;
              }
            });
            if (hintEl) hintEl.textContent = activeHint;
          } catch (_err) {
            this._screenWakeLock = null;
            if (hintEl) hintEl.textContent = "Toque na tela para manter ativa ou verifique a economia de bateria.";
          }
        } else if (hintEl) {
          hintEl.textContent = activeHint;
        }
      } else {
        if (this._screenWakeLock) {
          try {
            await this._screenWakeLock.release();
          } catch (_err) {
            // Ignora erro caso o Wake Lock já tenha sido liberado pelo navegador
          }
          this._screenWakeLock = null;
        }
        if (hintEl) hintEl.textContent = defaultHint;
      }
    }

    _registerSW() {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    }

    _bindUI() {
      // Botão Som & Voz
      const btnAudio = document.getElementById("btnAudio");
      btnAudio.addEventListener("click", () => {
        this.dispatcher.testAlert();
        btnAudio.classList.add("active");
        document.getElementById("btnAudioLabel").textContent = "Som & Voz Ativos";
      });

      // Botão Notificações Push
      const btnPush = document.getElementById("btnPush");
      if (this.dispatcher.pushGranted) {
        btnPush.classList.add("active");
        document.getElementById("btnPushLabel").textContent = "Push Ativo";
      }
      btnPush.addEventListener("click", async () => {
        const res = await this.dispatcher.requestPushPermission();
        if (res === "granted") {
          btnPush.classList.add("active");
          document.getElementById("btnPushLabel").textContent = "Push Ativo";
          this.dispatcher.sendBrowserNotification(
            "Notificações Ativadas",
            "Você será avisado imediatamente quando aviões alternarem em SBBR.",
            "bsb-push-ok"
          );
        } else if (res === "unsupported") {
          document.getElementById("btnPushLabel").textContent = "Push Indisponível";
        } else {
          document.getElementById("btnPushLabel").textContent = "Push Bloqueado";
        }
      });

      // Botão Simulação
      document.getElementById("btnSim").addEventListener("click", () => {
        if (this.sim.active) {
          this.stopSimulation();
        } else {
          this.startSimulation();
        }
      });

      // Botão Filtros (abre aba Regras)
      document.getElementById("btnSettings").addEventListener("click", () => {
        this.switchTab("rules");
      });

      // Botão e Modal de Download Direto do APK
      const btnDownloadApk = document.getElementById("btnDownloadApk");
      const apkModal = document.getElementById("apkModal");
      if (btnDownloadApk) {
        if (window.AndroidBridge) {
          btnDownloadApk.classList.add("hidden");
        } else {
          btnDownloadApk.addEventListener("click", () => this.openApkModal());
        }
      }
      const btnCloseApkModal = document.getElementById("btnCloseApkModal");
      if (btnCloseApkModal) {
        btnCloseApkModal.addEventListener("click", () => this.closeApkModal());
      }
      if (apkModal) {
        apkModal.addEventListener("click", (ev) => {
          if (ev.target === apkModal) this.closeApkModal();
        });
      }
      window.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && apkModal && !apkModal.classList.contains("hidden")) {
          this.closeApkModal();
        }
      });
      const btnSyncApkNow = document.getElementById("btnSyncApkNow");
      if (btnSyncApkNow) {
        btnSyncApkNow.addEventListener("click", () => this.checkApkStatus(true));
      }
      const btnApkDownloadDirect = document.getElementById("btnApkDownloadDirect");
      if (btnApkDownloadDirect) {
        btnApkDownloadDirect.addEventListener("click", (ev) => {
          if (btnApkDownloadDirect.classList.contains("is-disabled")) {
            ev.preventDefault();
            this.checkApkStatus(true);
          }
        });
      }
      const btnCopyApkLan = document.getElementById("btnCopyApkLan");
      if (btnCopyApkLan) {
        btnCopyApkLan.addEventListener("click", async () => {
          const input = document.getElementById("apkLanUrl");
          if (!input) return;
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(input.value);
            } else {
              input.select();
              document.execCommand("copy");
            }
            const prev = btnCopyApkLan.textContent;
            btnCopyApkLan.textContent = "Copiado!";
            setTimeout(() => {
              btnCopyApkLan.textContent = prev || "Copiar Link";
            }, 1800);
          } catch (_) {
            input.select();
          }
        });
      }

      // Controles do mapa (barra sobre o mapa + aba Mapa)
      this.radar.onLayerChange = () => this._syncMapControlsUI();

      const btnMapLayer = document.getElementById("btnMapLayer");
      if (btnMapLayer) {
        btnMapLayer.addEventListener("click", () => {
          this.radar.cycleBaseLayer();
          this._syncMapControlsUI();
        });
      }
      document.getElementById("btnCenterSBBR").addEventListener("click", () => {
        this.radar.centerOn(SBBR.lat, SBBR.lon, 8);
      });
      const btnRings = document.getElementById("btnToggleRings");
      btnRings.addEventListener("click", () => {
        this.radar.toggleRings();
        this._syncMapControlsUI();
      });
      const btnLabels = document.getElementById("btnToggleLabels");
      if (btnLabels) {
        btnLabels.addEventListener("click", () => {
          this.radar.toggleLabels();
          this._syncMapControlsUI();
        });
      }

      document.querySelectorAll(".map-style-card[data-map-layer]").forEach((card) => {
        card.addEventListener("click", () => {
          this.radar.selectBaseLayer(card.dataset.mapLayer);
          this._syncMapControlsUI();
        });
      });

      const mapTabRings = document.getElementById("mapTabToggleRings");
      if (mapTabRings) {
        mapTabRings.addEventListener("change", () => {
          if (mapTabRings.checked !== this.radar.ringsVisible) {
            this.radar.toggleRings();
          }
          this._syncMapControlsUI();
        });
      }
      const mapTabLabels = document.getElementById("mapTabToggleLabels");
      if (mapTabLabels) {
        mapTabLabels.addEventListener("change", () => {
          if (mapTabLabels.checked !== this.radar.labelsVisible) {
            this.radar.toggleLabels();
          }
          this._syncMapControlsUI();
        });
      }
      const btnMapTabCenterSBBR = document.getElementById("btnMapTabCenterSBBR");
      if (btnMapTabCenterSBBR) {
        btnMapTabCenterSBBR.addEventListener("click", () => {
          this.radar.centerOn(SBBR.lat, SBBR.lon, 8);
        });
      }
      this._syncMapControlsUI();
      document.getElementById("btnToggleMode").addEventListener("click", () => {
        if (this.sim.active) {
          this._runSimTick();
        } else {
          this.pollLiveOnce();
        }
      });

      // Fechar banner e cartão selecionado
      document.getElementById("btnBannerClose").addEventListener("click", () => {
        document.getElementById("criticalBanner").classList.add("hidden");
        this._scheduleMapResize();
      });
      document.getElementById("btnBannerFocus").addEventListener("click", () => {
        const latestAlert = this.tracker.activeAlerts[0];
        if (latestAlert) {
          const fl = this.flights.find((f) => f.hex === latestAlert.hex);
          if (fl) this.selectFlight(fl, true);
        }
      });
      document.getElementById("btnCloseSelected").addEventListener("click", () => {
        this.selectedHex = null;
        this.radar.selectedHex = null;
        this.radar.updateFlights(this.getFilteredByAirline(this.flights));
        document.getElementById("selectedFlightCard").classList.add("hidden");
      });

      // Abas
      document.querySelectorAll(".tab-btn").forEach((btn) => {
        btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
      });

      // Limpar histórico
      document.getElementById("btnClearAlerts").addEventListener("click", () => {
        this.tracker.activeAlerts = [];
        this.tracker.emittedKeys.clear();
        this.renderAlerts();
        document.getElementById("criticalBanner").classList.add("hidden");
        this._scheduleMapResize();
      });

      // Redimensionamento responsivo (mobile 9:16 / orientação)
      window.addEventListener("resize", () => this._scheduleMapResize());
      window.addEventListener("orientationchange", () => this._scheduleMapResize());

      // Busca e filtros de voos / companhia aérea (debounce 120 ms + clique delegado na tabela)
      document.getElementById("flightSearchInput").addEventListener("input", (e) => {
        this.searchTerm = e.target.value.trim().toUpperCase();
        if (this._flightSearchTimer) {
          clearTimeout(this._flightSearchTimer);
        }
        this._flightSearchTimer = setTimeout(() => {
          this._flightSearchTimer = null;
          this.renderFlightsTable();
        }, 120);
      });
      const flightsTbody = document.getElementById("flightsTableBody");
      if (flightsTbody) {
        flightsTbody.addEventListener("click", (e) => {
          const btn = e.target.closest("button[data-hex]");
          if (!btn) return;
          const hex = btn.dataset.hex;
          const fl = this.flights.find((f) => f.hex === hex);
          if (fl) this.selectFlight(fl, true);
        });
      }
      document.querySelectorAll(".pill-filter").forEach((pill) => {
        pill.addEventListener("click", () => {
          document.querySelectorAll(".pill-filter").forEach((p) => p.classList.remove("active"));
          pill.classList.add("active");
          this.flightFilter = pill.dataset.filter;
          this.renderFlightsTable();
        });
      });

      const mapAirlineSelect = document.getElementById("mapAirlineSelect");
      if (mapAirlineSelect) {
        mapAirlineSelect.addEventListener("change", (e) => {
          this.setAirlineFilter(e.target.value);
        });
      }
      document.querySelectorAll(".airline-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          this.setAirlineFilter(pill.dataset.airline);
        });
      });

      // Filtro de Alertas por Companhia Aérea (pills na aba Alertas + checkboxes na aba Regras)
      document.querySelectorAll(".alert-airline-pill").forEach((pill) => {
        pill.addEventListener("click", () => {
          this.toggleAlertAirlinePill(pill.dataset.alertAirline);
        });
      });

      document.querySelectorAll(".rule-alert-airline-check").forEach((chk) => {
        chk.addEventListener("change", () => {
          const checkedKeys = [];
          document.querySelectorAll(".rule-alert-airline-check").forEach((el) => {
            if (el.checked && el.dataset.alertAirline) {
              checkedKeys.push(el.dataset.alertAirline);
            }
          });
          if (checkedKeys.length === 0) {
            chk.checked = true;
            return;
          }
          this.setAlertAirlines(checkedKeys);
        });
      });

      const btnAlertAll = document.getElementById("btnAlertAirlinesAll");
      if (btnAlertAll) {
        btnAlertAll.addEventListener("click", () => this.setAlertAirlines(ALL_ALERT_AIRLINES));
      }
      const btnAlertComm = document.getElementById("btnAlertAirlinesCommercial");
      if (btnAlertComm) {
        btnAlertComm.addEventListener("click", () => this.setAlertAirlines(COMMERCIAL_ALERT_AIRLINES));
      }
      this._syncAlertAirlineUI();

      // Regras & Limiares
      const bindCheck = (id, key) => {
        const el = document.getElementById(id);
        el.checked = this.settings[key];
        el.addEventListener("change", () => {
          this.settings[key] = el.checked;
        });
      };
      bindCheck("ruleGoAround", "enableGoAround");
      bindCheck("ruleHolding", "enableHolding");
      bindCheck("ruleSoundEnabled", "soundEnabled");
      bindCheck("ruleTtsEnabled", "ttsEnabled");

      const keepScreenEl = document.getElementById("ruleKeepScreenOn");
      if (keepScreenEl) {
        keepScreenEl.checked = Boolean(this.settings.keepScreenOn);
        keepScreenEl.addEventListener("change", () => {
          this.setKeepScreenOn(keepScreenEl.checked);
        });
      }

      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          if (this.settings.keepScreenOn) {
            this.setKeepScreenOn(true);
          }
          if (this._pendingVisualRefresh) {
            this._pendingVisualRefresh = false;
            this._refreshViews();
          }
        }
      });

      const reacquireOnGesture = () => {
        if (
          this.settings.keepScreenOn &&
          !(window.AndroidBridge && typeof window.AndroidBridge.setKeepScreenOn === "function") &&
          !this._screenWakeLock
        ) {
          this.setKeepScreenOn(true);
        }
      };
      document.addEventListener("click", reacquireOnGesture, { passive: true });
      document.addEventListener("touchstart", reacquireOnGesture, { passive: true });

      if (this.settings.keepScreenOn) {
        this.setKeepScreenOn(true);
      }

      document.getElementById("ruleVolume").addEventListener("input", (e) => {
        this.settings.volume = Number(e.target.value);
        document.getElementById("volumeValueLabel").textContent = `${this.settings.volume}%`;
      });
      document.getElementById("ruleGoAroundAlt").addEventListener("input", (e) => {
        this.settings.goAroundAlt = Number(e.target.value);
        document.getElementById("goAroundAltLabel").textContent = `${this.settings.goAroundAlt.toLocaleString("pt-BR")} ft`;
      });
      document.getElementById("ruleHoldingAngle").addEventListener("input", (e) => {
        this.settings.holdingAngle = Number(e.target.value);
        document.getElementById("holdingAngleLabel").textContent = `${this.settings.holdingAngle}°`;
      });
      document.getElementById("rulePollInterval").addEventListener("input", (e) => {
        this.settings.pollIntervalSec = Number(e.target.value);
        document.getElementById("pollIntervalLabel").textContent = `${this.settings.pollIntervalSec} s`;
        if (!this.sim.active) {
          this._scheduleLivePolling();
        }
      });
    }

    _syncMapControlsUI() {
      const activeKey = this.radar.getCurrentLayerKey();
      const btnMapLayer = document.getElementById("btnMapLayer");
      if (btnMapLayer) {
        btnMapLayer.textContent = this.radar.getCurrentLayerLabel();
      }
      const styleNameEl = document.getElementById("mapCurrentStyleName");
      if (styleNameEl) {
        styleNameEl.textContent = this.radar.getCurrentLayerShortName();
      }
      document.querySelectorAll(".map-style-card[data-map-layer]").forEach((card) => {
        const isActive = card.dataset.mapLayer === activeKey;
        card.classList.toggle("active", isActive);
        card.setAttribute("aria-pressed", isActive ? "true" : "false");
      });
      const btnRings = document.getElementById("btnToggleRings");
      if (btnRings) {
        btnRings.classList.toggle("active", this.radar.ringsVisible);
      }
      const mapTabRings = document.getElementById("mapTabToggleRings");
      if (mapTabRings) {
        mapTabRings.checked = this.radar.ringsVisible;
      }
      const btnLabels = document.getElementById("btnToggleLabels");
      if (btnLabels) {
        btnLabels.classList.toggle("active", this.radar.labelsVisible);
      }
      const mapTabLabels = document.getElementById("mapTabToggleLabels");
      if (mapTabLabels) {
        mapTabLabels.checked = this.radar.labelsVisible;
      }
    }

    switchTab(tabName) {
      this.activeTab = tabName;
      document.querySelectorAll(".tab-btn").forEach((b) => {
        const active = b.dataset.tab === tabName;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      document.querySelectorAll(".tab-content").forEach((c) => {
        c.classList.toggle("active", c.id === `tab-${tabName}`);
      });
      if (tabName === "flights" && this._flightsTableDirty) {
        this.renderFlightsTable();
      } else if (tabName === "alerts") {
        this.renderAlerts();
      } else if (tabName === "map") {
        this._syncMapControlsUI();
      }
    }

    // --- Controle de Modo Ao Vivo vs Simulação ---
    startLiveMode() {
      this.sim.stop();
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }

      const btnSim = document.getElementById("btnSim");
      btnSim.classList.remove("sim-active");
      document.getElementById("btnSimLabel").textContent = "Simular Órbitas e Arremetidas";

      this.setSourceIndicator("Conectando ADS-B...", "live");
      if (!this._initialBootDone) {
        this._initialBootDone = true;
        let adsbFinished = false;
        let metarFinished = false;

        const adsbPromise = this.pollLiveOnce().finally(() => {
          adsbFinished = true;
          if (!this._loaderDismissed) {
            const pct = metarFinished ? 100 : 75;
            const msg = metarFinished
              ? "Radar SBBR operacional!"
              : "Carregando boletins METAR da região de Brasília...";
            this._updateInitialLoader(pct, msg, {
              "step-map": "done",
              "step-adsb": "done",
              "step-metar": metarFinished ? "done" : "active"
            });
          }
        });

        const metarPromise = this.fetchMetarLive().finally(() => {
          metarFinished = true;
          if (!this._loaderDismissed) {
            const pct = adsbFinished ? 100 : 65;
            const msg = adsbFinished
              ? "Radar SBBR operacional!"
              : "Finalizando telemetria ADS-B na TMA Brasília...";
            this._updateInitialLoader(pct, msg, {
              "step-map": "done",
              "step-adsb": adsbFinished ? "done" : "active",
              "step-metar": "done"
            });
          }
        });

        Promise.allSettled([adsbPromise, metarPromise]).then(() => {
          this._finishInitialBoot();
        });
      } else {
        this.pollLiveOnce();
        this.fetchMetarLive();
      }
      this._scheduleLivePolling();
    }

    _scheduleLivePolling() {
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollTimer = setInterval(() => {
        if (!this.sim.active) {
          this.pollLiveOnce();
          if (Date.now() - this.lastMetarFetch > 120000) {
            this.fetchMetarLive();
          }
        }
      }, this.settings.pollIntervalSec * 1000);
    }

    startSimulation() {
      // Desbloqueia áudio na interação do clique
      this.dispatcher.unlockAudio();

      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }

      this.tracker.reset();
      this.sim.start();

      const btnSim = document.getElementById("btnSim");
      btnSim.classList.add("sim-active");
      document.getElementById("btnSimLabel").textContent = "Parar Simulação (Voltar ao Vivo)";
      this.setSourceIndicator("Simulação Ativa (CB SBBR)", "sim");

      // Atualiza METAR simulado de tempestade em Brasília
      this.renderMetars(this.sim.getSimulatedMetars());

      // Executa sequência inicial para popular trilhas e disparar detecções
      const frames = this.sim.generateInitialFrames();
      frames.forEach((frame) => {
        this.flights = this.tracker.processSnapshot(frame, (alertObj) => this._handleNewAlert(alertObj));
      });

      this._refreshViews();
      this.switchTab("alerts");

      this.simTimer = setInterval(() => this._runSimTick(), 1500);
    }

    stopSimulation() {
      this.sim.stop();
      if (this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
      this.tracker.reset();
      document.getElementById("criticalBanner").classList.add("hidden");
      this._scheduleMapResize();
      this.startLiveMode();
    }

    _runSimTick() {
      const frame = this.sim.step(false);
      this.flights = this.tracker.processSnapshot(frame, (alertObj) => this._handleNewAlert(alertObj));
      this._refreshViews();
    }

    // --- Busca ADS-B e METAR Reais com Fallback Browser ---
    async pollLiveOnce() {
      try {
        let data = null;
        let sourceName = "Proxy Local";

        const proxyRes = await fetch("/api/adsb", { cache: "no-store" });
        const proxyJson = await proxyRes.json();

        if (proxyJson.ok && Array.isArray(proxyJson.ac)) {
          data = proxyJson.ac;
          sourceName = `ADS-B Ao Vivo (${proxyJson.source})`;
        } else {
          // Fallback direto pelo navegador (CORS habilitado em adsb.lol / airplanes.live / opensky)
          const direct = await this._fetchAdsbDirectBrowser();
          data = direct.ac;
          sourceName = `ADS-B Direto (${direct.source})`;
        }

        this.setSourceIndicator(sourceName, "live");
        await this._resolveUnknownRoutes(data);

        this.flights = this.tracker.processSnapshot(data, (alertObj) => this._handleNewAlert(alertObj));
        this._refreshViews();
      } catch (_err) {
        this.setSourceIndicator("Sem sinal ADS-B (use Simular)", "err");
        document.getElementById("lastUpdateLabel").textContent = `Falha às ${formatTime(Date.now())}`;
      }
    }

    async _fetchAdsbDirectBrowser() {
      const endpoints = [
        { name: "adsb.lol", url: `https://api.adsb.lol/v2/point/${SBBR.lat}/${SBBR.lon}/250` },
        { name: "airplanes.live", url: `https://api.airplanes.live/v2/point/${SBBR.lat}/${SBBR.lon}/250` }
      ];
      for (const ep of endpoints) {
        try {
          const r = await fetch(ep.url, { mode: "cors" });
          if (r.ok) {
            const j = await r.json();
            if (Array.isArray(j.ac)) return { source: ep.name, ac: j.ac };
          }
        } catch (_e) {
          // Tenta próximo
        }
      }
      // Fallback OpenSky
      const osky = await fetch("https://opensky-network.org/api/states/all?lamin=-20.5&lomin=-53.0&lamax=-11.2&lomax=-42.8");
      if (!osky.ok) throw new Error("Todas as fontes ADS-B falharam");
      const oJson = await osky.json();
      const ac = (oJson.states || [])
        .filter((s) => s[5] != null && s[6] != null)
        .map((s) => ({
          hex: String(s[0] || "").trim().toLowerCase(),
          flight: String(s[1] || "").trim(),
          lon: s[5],
          lat: s[6],
          alt_baro: s[8] ? "ground" : (s[7] != null ? Math.round(s[7] * 3.28084) : null),
          gs: s[9] != null ? Math.round(s[9] * 1.94384) : null,
          track: s[10],
          baro_rate: s[11] != null ? Math.round(s[11] * 196.8504) : null,
          squawk: s[14]
        }));
      return { source: "opensky", ac };
    }

    async _resolveUnknownRoutes(acList) {
      const toQuery = [];
      for (const ac of acList) {
        const cs = String(ac.flight || "").trim().toUpperCase();
        if (cs.length >= 4 && !this.tracker.getRoute(cs) && ac.lat != null && ac.lon != null) {
          toQuery.push({ callsign: cs, lat: ac.lat, lng: ac.lon });
        }
        if (toQuery.length >= 30) break;
      }
      if (!toQuery.length) return;

      try {
        let routes = null;
        const r = await fetch("/api/routes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planes: toQuery })
        });
        const j = await r.json();
        if (j.ok && Array.isArray(j.routes)) {
          routes = j.routes;
        }

        if (Array.isArray(routes)) {
          for (const item of routes) {
            const cs = item.callsign || item._airports?.[0]?.callsign;
            const airports = item._airports || item.airport_codes || [];
            if (item.callsign && Array.isArray(item.airport_codes) && item.airport_codes.length >= 2) {
              this.tracker.setRoute(item.callsign, item.airport_codes[0], item.airport_codes[item.airport_codes.length - 1]);
            } else if (cs && airports.length >= 2 && airports[0].icao) {
              this.tracker.setRoute(cs, airports[0].icao, airports[airports.length - 1].icao);
            }
          }
        }
      } catch (_err) {
        // Heurística de trajetória continua funcionando mesmo sem routeset
      }
    }

    async fetchMetarLive() {
      this.lastMetarFetch = Date.now();
      try {
        const r = await fetch("/api/metar", { cache: "no-store" });
        const j = await r.json();
        if (j.ok && Array.isArray(j.metars) && j.metars.length) {
          this.renderMetars(j.metars);
          return;
        }
        const direct = await fetch("https://aviationweather.gov/api/data/metar?ids=SBBR,SBGO,SBCF,SBUL,SBPJ&format=json");
        if (direct.ok) {
          const list = await direct.json();
          if (Array.isArray(list) && list.length) {
            this.renderMetars(list);
            return;
          }
        }
      } catch (_err) {
        // Exibe aviso discreto caso offline
      }
      document.getElementById("metarStrip").innerHTML =
        `<div class="metar-pill">METAR ao vivo indisponível offline — ative Simulação para testar condições CB/TS em SBBR.</div>`;
    }

    renderMetars(metars) {
      const strip = document.getElementById("metarStrip");
      strip.innerHTML = "";

      let sbbrData = null;
      metars.forEach((m) => {
        const icao = m.icaoId || m.station_id || "---";
        const raw = m.rawOb || m.raw_text || "";
        if (icao === "SBBR") sbbrData = m;

        const hasStorm = /TS|CB|SQ|\+RA|FC|GR/i.test(raw);
        const lowVis = (m.visib != null && Number(m.visib) < 3) || /BKN00|OVC00|OVC01/i.test(raw);
        const cls = hasStorm ? "wx-storm" : lowVis ? "wx-ifr" : "wx-vfr";

        const pill = document.createElement("div");
        pill.className = `metar-pill ${cls}`;
        pill.title = raw;
        pill.textContent = raw || `${icao}: Sem dados`;
        strip.appendChild(pill);
      });

      // Atualiza pista ativa estimada e nível de risco meteorológico de SBBR
      if (sbbrData) {
        this.latestSbbrMetar = sbbrData;
        if (this.atcRadio) {
          this.atcRadio.updateMetar(sbbrData);
        }
        this._updateActiveRunway(sbbrData);

        const raw = sbbrData.rawOb || "";
        const riskEl = document.getElementById("meteoRisk");
        riskEl.className = "stat-value";
        if (/TS|CB|SQ|\+RA/i.test(raw)) {
          riskEl.textContent = "ALTO - CB/TS";
          riskEl.classList.add("badge-risk-high");
        } else if ((sbbrData.visib != null && Number(sbbrData.visib) < 5) || Number(sbbrData.wgst || 0) >= 22) {
          riskEl.textContent = "MODERADO";
          riskEl.classList.add("badge-risk-med");
        } else {
          riskEl.textContent = "BAIXO";
          riskEl.classList.add("badge-risk-low");
        }
      }
    }

    _updateActiveRunway(sbbrData = this.latestSbbrMetar) {
      const runwayEl = document.getElementById("activeRunway");
      if (!runwayEl) return;

      // 1) Verifica fluxo real ADS-B alinhado às cabeceiras de SBBR (088° / 268° até 16 NM)
      let score11 = 0;
      let score29 = 0;
      if (Array.isArray(this.flights)) {
        for (const fl of this.flights) {
          if (fl.distSBBR == null || fl.distSBBR > 16) continue;
          if (fl.alt == null || fl.alt < 3400 || fl.alt > 7200) continue;
          if (fl.gs == null || fl.gs < 95 || fl.track == null) continue;

          const brgFromSbbr = bearingDeg(SBBR.lat, SBBR.lon, fl.lat, fl.lon);
          const nearWestCorridor = angleDiff(brgFromSbbr, 268) <= 28;
          const nearEastCorridor = angleDiff(brgFromSbbr, 88) <= 28;
          if (!nearWestCorridor && !nearEastCorridor) continue;

          if (angleDiff(fl.track, 88) <= 25) {
            score11 += 1;
          } else if (angleDiff(fl.track, 268) <= 25) {
            score29 += 1;
          }
        }
      }

      // 2) Extrai vento do METAR (tratando "VRB" sem NaN e respeitando preferencial 11L/11R)
      const raw = sbbrData ? (sbbrData.rawOb || sbbrData.raw_text || "") : "";
      const windMatch = raw.match(/\b(VRB|\d{3})(\d{2,3})(?:G\d{2,3})?KT\b/i);
      const rawDirToken = windMatch ? windMatch[1].toUpperCase() : null;
      const isVrb = Boolean(
        (sbbrData && String(sbbrData.wdir).toUpperCase() === "VRB") ||
        rawDirToken === "VRB"
      );

      let wdirNum = NaN;
      if (!isVrb && sbbrData && sbbrData.wdir != null && sbbrData.wdir !== "") {
        wdirNum = Number(sbbrData.wdir);
      } else if (!isVrb && rawDirToken) {
        wdirNum = Number(rawDirToken);
      }

      let wspd = 0;
      if (sbbrData && sbbrData.wspd != null && Number.isFinite(Number(sbbrData.wspd))) {
        wspd = Math.round(Number(sbbrData.wspd));
      } else if (windMatch) {
        wspd = Math.round(Number(windMatch[2]));
      }

      let rwyText = "11L / 11R";
      if (score11 !== score29) {
        rwyText = score11 > score29 ? "11L / 11R" : "29L / 29R";
      } else if (!isVrb && Number.isFinite(wdirNum) && wspd > 6) {
        const tailwind11Kt = wspd * Math.cos(((wdirNum - 268) * Math.PI) / 180);
        rwyText = tailwind11Kt > 6 ? "29L / 29R" : "11L / 11R";
      }

      let suffix = "";
      if (sbbrData) {
        if (isVrb) {
          suffix = ` (VRB ${wspd}kt)`;
        } else if (wspd === 0) {
          suffix = " (CALMO)";
        } else if (Number.isFinite(wdirNum)) {
          suffix = ` (${String(Math.round(wdirNum)).padStart(3, "0")}°/${wspd}kt)`;
        }
      }

      runwayEl.textContent = `${rwyText}${suffix}`;
    }

    setSourceIndicator(text, mode) {
      document.getElementById("sourceStatus").textContent = text;
      const dot = document.getElementById("sourceDot");
      dot.className = "dot " + (mode === "sim" ? "dot-sim" : mode === "err" ? "dot-err" : "dot-live");
    }

    _handleNewAlert(alertObj) {
      if (!this.isAirlineAllowedForAlert(alertObj.callsign)) {
        return;
      }
      if (this.atcRadio) {
        this.atcRadio.duck(5000);
      }
      this.dispatcher.dispatch(alertObj);

      this._bannerAlertCallsign = alertObj.callsign;
      // Mostra banner crítico para arremetidas e órbitas de espera em SBBR
      const banner = document.getElementById("criticalBanner");
      document.getElementById("criticalBannerTitle").textContent =
        `${ALERT_META[alertObj.type].label} • ${alertObj.callsign}`;
      document.getElementById("criticalBannerDetail").textContent = alertObj.summary;
      banner.classList.remove("hidden");
      this._scheduleMapResize();
    }

    getFilteredByAirline(flights) {
      if (!this.airlineFilter || this.airlineFilter === "all") {
        return flights;
      }
      return flights.filter((fl) => getAirlineCategory(fl.callsign) === this.airlineFilter);
    }

    setAirlineFilter(airlineKey) {
      this.airlineFilter = airlineKey || "all";

      const mapSelect = document.getElementById("mapAirlineSelect");
      if (mapSelect) {
        mapSelect.value = this.airlineFilter;
        mapSelect.classList.toggle("active", this.airlineFilter !== "all");
      }

      document.querySelectorAll(".airline-pill").forEach((pill) => {
        pill.classList.toggle("active", pill.dataset.airline === this.airlineFilter);
      });

      const airlineFlights = this.getFilteredByAirline(this.flights);
      this._updateAirlineCounters(airlineFlights.length);
      this.radar.updateFlights(airlineFlights);
      this.renderFlightsTable();
    }

    _updateAirlineCounters(filteredCount = null) {
      const counts = {
        all: this.flights.length,
        LATAM: 0,
        GOL: 0,
        AZUL: 0,
        VOEPASS: 0,
        INTL: 0,
        CARGO: 0,
        MIL: 0,
        GA: 0
      };
      for (const fl of this.flights) {
        const cat = getAirlineCategory(fl.callsign);
        if (counts[cat] != null) counts[cat] += 1;
      }

      const mapSelect = document.getElementById("mapAirlineSelect");
      if (mapSelect && mapSelect.options) {
        for (let i = 0; i < mapSelect.options.length; i++) {
          const opt = mapSelect.options[i];
          const meta = AIRLINE_FILTER_META[opt.value];
          if (meta) {
            opt.textContent = `${meta.selectLabel} (${counts[opt.value] || 0})`;
          }
        }
      }

      document.querySelectorAll(".airline-pill").forEach((pill) => {
        const key = pill.dataset.airline;
        const meta = AIRLINE_FILTER_META[key];
        if (meta) {
          pill.textContent = `${meta.pillLabel} (${counts[key] || 0})`;
        }
      });

      const activeCount = filteredCount != null ? filteredCount : this.getFilteredByAirline(this.flights).length;
      document.getElementById("trafficCount").textContent =
        this.airlineFilter === "all"
          ? `${this.flights.length} voos`
          : `${activeCount} / ${this.flights.length} voos`;
      document.getElementById("flightsBadge").textContent = String(activeCount);
    }

    _refreshViews() {
      const airlineFlights = this.getFilteredByAirline(this.flights);
      const visibleAlerts = this.getFilteredAlerts();
      this._updateAirlineCounters(airlineFlights.length);
      this._updateAlertAirlinePillCounts();
      this._updateActiveRunway();
      document.getElementById("alertsBadge").textContent = String(visibleAlerts.length);
      document.getElementById("lastUpdateLabel").textContent = `Atualizado ${formatTime(Date.now())}`;

      if (this.atcRadio) {
        this.atcRadio.updateContext(this.flights, visibleAlerts);
      }

      if (document.hidden) {
        this._pendingVisualRefresh = true;
        return;
      }
      this._pendingVisualRefresh = false;

      this.radar.updateFlights(airlineFlights);
      this.renderAlerts();
      if (this.activeTab === "flights") {
        this.renderFlightsTable();
      } else {
        this._flightsTableDirty = true;
      }

      if (this.selectedHex) {
        const fl = this.flights.find((f) => f.hex === this.selectedHex);
        if (fl) this._populateSelectedCard(fl);
      }
    }

    renderAlerts() {
      const list = document.getElementById("alertsList");
      const allAlerts = this.tracker.activeAlerts;
      const alerts = this.getFilteredAlerts();
      this._updateAlertAirlinePillCounts();
      document.getElementById("alertsBadge").textContent = String(alerts.length);

      const summaryEl = document.getElementById("alertSummaryText");
      if (alerts.length > 0) {
        summaryEl.textContent = allAlerts.length === alerts.length
          ? `${alerts.length} evento(s) detectado(s) na TMA Brasília`
          : `${alerts.length} de ${allAlerts.length} evento(s) (filtrado por Cia)`;
      } else if (allAlerts.length > 0) {
        summaryEl.textContent = `0 exibido(s) (${allAlerts.length} oculto(s) pelo filtro)`;
      } else {
        summaryEl.textContent = "Monitorando órbitas e arremetidas em SBBR...";
      }

      const renderSig = `${allAlerts.length}|${alerts.map((a) => a.id).join(",")}`;
      if (renderSig === this._alertsRenderSig && list.childElementCount > 0) {
        return;
      }
      this._alertsRenderSig = renderSig;

      if (!alerts.length) {
        if (allAlerts.length > 0) {
          list.innerHTML = `
            <div class="empty-state">
              <div class="empty-icon">✈️</div>
              <h4>Nenhum alerta para as companhias selecionadas</h4>
              <p>Há <strong>${allAlerts.length}</strong> alerta(s) ativo(s) de outras companhias ocultos pelo filtro atual.</p>
              <button id="btnResetAlertAirlineFilter" class="btn btn-sm btn-outline" type="button" style="margin-top:8px">Mostrar Todas as Companhias</button>
            </div>
          `;
          const resetBtn = document.getElementById("btnResetAlertAirlineFilter");
          if (resetBtn) {
            resetBtn.addEventListener("click", () => this.setAlertAirlines(ALL_ALERT_AIRLINES));
          }
        } else {
          list.innerHTML = `
            <div class="empty-state">
              <div class="empty-icon">📡</div>
              <h4>Nenhuma órbita ou arremetida detectada no momento</h4>
              <p>O radar está analisando trajetórias e cabeceiras na TMA Brasília. Você também pode clicar em <strong>Simular Órbitas e Arremetidas</strong> para testar os alertas agora.</p>
            </div>
          `;
        }
        return;
      }

      list.innerHTML = "";
      const frag = document.createDocumentFragment();
      alerts.forEach((al) => {
        const card = document.createElement("article");
        card.className = `alert-card type-${al.type}`;

        const routeArrow = `${escapeHtml(al.origin)} → <strong>${escapeHtml(al.originalDest)}</strong>`;

        card.innerHTML = `
          <div class="alert-card-top">
            <span class="alert-type-pill pill-${al.type}">${ALERT_META[al.type].label}</span>
            <span class="alert-time">${formatTime(al.ts)}</span>
          </div>
          <div class="alert-flight-row">
            <span class="alert-callsign">${escapeHtml(al.callsign)}</span>
            <span class="alert-airline">${escapeHtml(al.airline)} • ${escapeHtml(al.aircraftType)} (${escapeHtml(al.registration)})</span>
          </div>
          <div class="alert-route-box">${routeArrow}</div>
          <div class="alert-metrics">
            <span>Dist BSB: ${al.distSBBR.toFixed(1)} NM</span>
            <span>Alt: ${formatAlt(al.alt)}</span>
            <span>V/S: ${al.vrate >= 0 ? "+" : ""}${Math.round(al.vrate)} fpm</span>
          </div>
          <p class="alert-desc">${escapeHtml(al.reason)}</p>
        `;

        card.addEventListener("click", () => {
          const fl = this.flights.find((f) => f.hex === al.hex);
          if (fl) this.selectFlight(fl, true);
        });
        frag.appendChild(card);
      });
      list.appendChild(frag);
    }

    renderFlightsTable() {
      this._flightsTableDirty = false;
      const tbody = document.getElementById("flightsTableBody");
      const baseList = this.getFilteredByAirline(this.flights);
      const filtered = baseList.filter((fl) => {
        if (this.flightFilter === "alert" && fl.statusType === "NORMAL") return false;
        if (this.flightFilter === "sbbr" && fl.destination !== "SBBR" && fl.distSBBR > 55) return false;
        if (
          this.flightFilter === "commercial" &&
          fl.origin === "---" &&
          fl.destination === "---" &&
          !/^(TAM|GLO|AZU|PTB|TAP|CMP|AAL|SID|TTL|QTR|DAE|LAN|ABJ|AVA|AFR|IBE|KLM|DLH|UAL|DAL)/.test(fl.callsign)
        ) return false;

        if (this.searchTerm) {
          const hay = `${fl.callsign} ${fl.registration} ${fl.airline} ${fl.origin} ${fl.destination} ${fl.statusType}`.toUpperCase();
          if (!hay.includes(this.searchTerm)) return false;
        }
        return true;
      });

      tbody.innerHTML = "";
      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-dim);padding:24px">Nenhum voo correspondente ao filtro.</td></tr>`;
        return;
      }

      const frag = document.createDocumentFragment();
      filtered.forEach((fl) => {
        const meta = ALERT_META[fl.statusType] || ALERT_META.NORMAL;
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>
            <strong style="font-family:var(--font-mono)">${escapeHtml(fl.callsign)}</strong><br/>
            <span style="color:var(--text-dim);font-size:0.68rem">${escapeHtml(fl.aircraftType)} • ${escapeHtml(fl.registration)}</span>
          </td>
          <td>
            <span class="status-mini pill-${fl.statusType}" style="color:${meta.color};background:rgba(255,255,255,0.06)">${meta.label}</span><br/>
            <span style="font-family:var(--font-mono);font-size:0.7rem;color:var(--text-muted)">${escapeHtml(fl.origin)} → ${escapeHtml(fl.destination)}</span>
          </td>
          <td style="font-family:var(--font-mono)">
            ${formatAlt(fl.alt)}<br/>
            <span style="color:var(--text-dim);font-size:0.68rem">${Math.round(fl.gs)} kt</span>
          </td>
          <td style="font-family:var(--font-mono)">${fl.distSBBR.toFixed(0)} NM</td>
          <td><button class="btn btn-xs btn-ghost" type="button" data-hex="${escapeHtml(fl.hex)}">Ver</button></td>
        `;
        frag.appendChild(tr);
      });
      tbody.appendChild(frag);
    }

    selectFlight(fl, center = false) {
      this.selectedHex = fl.hex;
      this._populateSelectedCard(fl);
      if (center) {
        this.radar.focusFlight(fl);
      }
    }

    _populateSelectedCard(fl) {
      const card = document.getElementById("selectedFlightCard");
      const header = document.getElementById("selHeader");
      const meta = ALERT_META[fl.statusType] || ALERT_META.NORMAL;
      const isAlert = fl.statusType !== "NORMAL";

      if (header) {
        header.classList.toggle("alert-header", isAlert);
      }

      const badge = document.getElementById("selBadge");
      badge.textContent = meta.label;
      badge.style.color = isAlert ? "#ffffff" : "#fbbf24";
      badge.style.background = isAlert ? "rgba(0,0,0,0.35)" : "rgba(15,23,42,0.9)";

      document.getElementById("selCallsign").textContent = fl.callsign;
      document.getElementById("selMeta").textContent = `${fl.airline} • ${fl.aircraftType} • ${fl.registration}`;

      const originCode = fl.origin && fl.origin !== "---" ? fl.origin : "---";
      const targetDest = fl.destination && fl.destination !== "---" ? fl.destination : "---";
      const originEl = document.getElementById("selRouteOrigin");
      const destEl = document.getElementById("selRouteDest");
      const progEl = document.getElementById("selProgressFill");
      const routeSubEl = document.getElementById("selRouteSub");

      if (originEl) originEl.textContent = originCode;
      if (destEl) destEl.textContent = targetDest;

      let pct = 50;
      const oApt = AIRPORTS_LOOKUP[originCode];
      const dApt = AIRPORTS_LOOKUP[targetDest];
      if (oApt && dApt) {
        const totalDist = haversineNM(oApt.lat, oApt.lon, dApt.lat, dApt.lon);
        const remDist = haversineNM(fl.lat, fl.lon, dApt.lat, dApt.lon);
        if (totalDist > 1) {
          pct = Math.max(5, Math.min(98, Math.round((1 - remDist / totalDist) * 100)));
        }
        if (routeSubEl) {
          routeSubEl.textContent = `${pct}% da rota • ${remDist.toFixed(0)} NM para ${targetDest}`;
        }
      } else if (routeSubEl) {
        routeSubEl.textContent = `Distância de Brasília: ${fl.distSBBR.toFixed(1)} NM`;
      }
      if (progEl) progEl.style.width = `${pct}%`;

      const routeText = `${escapeHtml(fl.origin)} → ${escapeHtml(fl.destination)}`;

      document.getElementById("selGrid").innerHTML = `
        <div class="sel-cell"><span>Rota</span><strong>${routeText}</strong></div>
        <div class="sel-cell"><span>Dist. SBBR</span><strong>${fl.distSBBR.toFixed(1)} NM</strong></div>
        <div class="sel-cell"><span>Altitude</span><strong>${formatAlt(fl.alt)}</strong></div>
        <div class="sel-cell"><span>Veloc. / Proa</span><strong>${Math.round(fl.gs)} kt / ${fl.track != null ? Math.round(fl.track) + "°" : "---"}</strong></div>
        <div class="sel-cell"><span>Razão Vert.</span><strong>${fl.vrate >= 0 ? "+" : ""}${Math.round(fl.vrate)} fpm</strong></div>
        <div class="sel-cell"><span>Squawk</span><strong>${escapeHtml(fl.squawk)}</strong></div>
      `;
      document.getElementById("selReason").textContent = fl.reason;
      card.classList.remove("hidden");
    }

    openApkModal() {
      const modal = document.getElementById("apkModal");
      if (!modal) return;
      modal.classList.remove("hidden");
      this.checkApkStatus(false);
    }

    closeApkModal() {
      const modal = document.getElementById("apkModal");
      if (modal) modal.classList.add("hidden");
      if (this.apkPollTimer) {
        clearTimeout(this.apkPollTimer);
        this.apkPollTimer = null;
      }
    }

    async checkApkStatus(forceSync = false) {
      const badge = document.getElementById("apkStatusBadge");
      const text = document.getElementById("apkStatusText");
      const btnDirect = document.getElementById("btnApkDownloadDirect");
      const sizeBadge = document.getElementById("apkSizeBadge");
      const lanInput = document.getElementById("apkLanUrl");
      const btnSync = document.getElementById("btnSyncApkNow");
      const relLink = document.getElementById("apkGithubReleasesLink");
      const rawLink = document.getElementById("apkGithubRawLink");
      const actLink = document.getElementById("apkGithubActionsLink");

      if (this.apkPollTimer) {
        clearTimeout(this.apkPollTimer);
        this.apkPollTimer = null;
      }

      if (btnSync) {
        btnSync.disabled = true;
        btnSync.textContent = "⏳ Verificando...";
      }

      try {
        const resp = await fetch(`/api/apk-status${forceSync ? "?sync=1" : ""}`, { cache: "no-store" });
        const data = await resp.json();

        if (lanInput && data.lan_url) {
          lanInput.value = data.lan_url;
        }
        if (relLink && data.github_releases_url) relLink.href = data.github_releases_url;
        if (rawLink && data.github_raw_url) rawLink.href = data.github_raw_url;
        if (actLink && data.github_actions_url) actLink.href = data.github_actions_url;

        if (data.ready) {
          if (badge) {
            badge.textContent = "PRONTO";
            badge.className = "apk-status-pill ready";
          }
          if (text) {
            text.textContent = data.sync_note || "APK compilado e disponível para instalação imediata.";
          }
          if (btnDirect) {
            btnDirect.href = data.download_url || "/Flight-on-time.apk";
            btnDirect.classList.remove("is-disabled");
            btnDirect.setAttribute("aria-disabled", "false");
          }
          if (sizeBadge) {
            sizeBadge.textContent = data.size_mb ? `${data.size_mb} MB` : "APK";
          }
        } else {
          if (badge) {
            badge.textContent = "COMPILANDO";
            badge.className = "apk-status-pill pending";
          }
          if (text) {
            text.textContent =
              data.sync_note || "GitHub Actions ainda compilando o APK (~2 min após o push). Aguarde...";
          }
          if (btnDirect) {
            btnDirect.classList.add("is-disabled");
            btnDirect.setAttribute("aria-disabled", "true");
          }
          if (sizeBadge) {
            sizeBadge.textContent = "aguardando";
          }

          const modal = document.getElementById("apkModal");
          if (modal && !modal.classList.contains("hidden")) {
            this.apkPollTimer = setTimeout(() => this.checkApkStatus(true), 12000);
          }
        }
      } catch (err) {
        if (badge) {
          badge.textContent = "OFFLINE";
          badge.className = "apk-status-pill pending";
        }
        if (text) {
          text.textContent = "Não foi possível consultar o servidor local (/api/apk-status).";
        }
      } finally {
        if (btnSync) {
          btnSync.disabled = false;
          btnSync.textContent = "🔄 Atualizar Status";
        }
      }
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    window.bsbApp = new BSBAlternadosApp();
  });
})();
