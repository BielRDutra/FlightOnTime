/**
 * Motor heurístico: acompanha o histórico de cada aeronave e detecta
 * arremetidas (go-around) e órbitas de espera (holding) no aeroporto base.
 */

import { getAirlineCategory, getAirlineName } from "../config/airlines.js";
import { aboveBase, BASE, HOLDING_NEIGHBORS } from "../config/base-airport.js";
import { AlertType, getAlertMeta, isAlertStatus } from "../config/alerts.js";
import { GROUND, UNKNOWN } from "../utils/format.js";
import { isAlignedWithBaseRunways, isOnBaseRunwayAxis } from "./runway-geometry.js";
import { haversineNM, signedAngleDiff } from "../utils/geo.js";

const HISTORY_LIMIT = 35;
const MAX_ACTIVE_ALERTS = 60;
/** Limites de memória para sessões longas (o app pode ficar aberto o dia todo). */
const ROUTES_CACHE_LIMIT = 600;
const PRUNE_INTERVAL_MS = 60 * 1000;
const STALE_TRACK_MS = 15 * 60 * 1000;

/** Estado salvo mais velho que isto não serve para continuar o acompanhamento. */
const SAVED_STATE_MAX_AGE_MS = 6 * 60 * 1000;
/** Só o tráfego perto da base é salvo: é onde uma arremetida pode estar em curso. */
const SAVED_STATE_RADIUS_NM = 40;

/** Parâmetros da regra de arremetida (altitudes calibradas em Brasília: ver ``aboveBase``). */
const GO_AROUND = Object.freeze({
  // Aproximação: ponto mais baixo no eixo da pista, vindo de fora e descendo
  maxLowPointDistNM: 6.5,
  minLowPointAltFt: aboveBase(3100), // altitude 0 de avião já no solo não conta
  descentRateFpm: -300,
  altDropFt: 30,
  minAlignedDescents: 2,
  outsideDistNM: 2.5,
  approachMarginNM: 0.2,
  minApproachGs: 95,
  maxApproachGs: 185,
  // Subida rápida: basta uma leitura, ainda perto da pista
  maxClimbDistNM: 8,
  minClimbFt: 350,
  minClimbRateFpm: 700,
  minAccelKt: 6,
  slowApproachGs: 145,
  fastClimbGs: 150,
  // Subida sustentada: leituras seguidas bem acima do ponto mais baixo, em qualquer proa
  sustainedClimbFt: 500,
  sustainedSamples: 2,
  minAirborneGs: 110,
  maxSustainedDistNM: 30,
  maxSinceLowPointMs: 6 * 60 * 1000,
  /** Tempo máximo marcado como arremetida depois do alerta (some antes se pousar). */
  statusHoldMs: 15 * 60 * 1000
});

/** Parâmetros da regra de órbita de espera. */
const HOLDING = Object.freeze({
  windowSize: 14,
  minWindow: 6,
  minTurnDeg: 300,
  minBandNM: 30,
  maxBandNM: 87,
  minAltFt: aboveBase(6500),
  maxAltFt: aboveBase(21000),
  minPathNM: 5.5,
  maxClosedLoopRatio: 0.52,
  minPathForRatioNM: 0.1,
  // Tráfego normal de aeroportos vizinhos (ex.: Goiânia para Brasília)
  neighborExclusionNM: 20,
  neighborDepartureNM: 25,
  neighborDepartureClimbFpm: 600,
  neighborArrivalNM: 28
});

const NORMAL_REASON = "Operação regular na área de cobertura.";
const INITIAL_REASON = "Tráfego monitorado dentro dos parâmetros normais.";

export class FlightTrackerEngine {
  /**
   * @param {() => object} getSettings configurações atuais (regras e limiares)
   * @param {{now?: () => number}} [options] relógio (trocado nos testes)
   */
  constructor(getSettings, { now = Date.now } = {}) {
    this.getSettings = getSettings;
    this.now = now;
    this.tracks = new Map();       // hex -> estado e histórico de telemetria
    this.routesCache = new Map();  // callsign -> { origin, destination }
    this.activeAlerts = [];        // mais recente primeiro
    this.emittedKeys = new Set();  // evita repetir o mesmo alerta
    this.lastPruneTs = 0;
  }

  reset() {
    this.tracks.clear();
    this.clearAlerts();
    this.emittedKeys.clear();
    this.lastPruneTs = 0;
  }

  /** Limpa a lista. Arremetidas já avisadas não voltam a alertar enquanto o voo segue marcado. */
  clearAlerts() {
    this.activeAlerts = [];
    this.emittedKeys = new Set([...this.emittedKeys].filter((key) => key.includes(`:${AlertType.GO_AROUND}:`)));
  }

  /** Cópia serializável do acompanhamento, para continuar depois de recarregar a página. */
  exportState() {
    const tracks = [...this.tracks.values()].filter((state) => state.history.at(-1)?.distBase <= SAVED_STATE_RADIUS_NM);
    return { savedAt: this.now(), base: BASE.icao, tracks, alerts: this.activeAlerts, emittedKeys: [...this.emittedKeys] };
  }

  /** Retoma um estado de ``exportState``; ignora o que for antigo, de outra base ou inválido. */
  importState(saved) {
    const ageMs = this.now() - saved?.savedAt;
    if (!(ageMs >= 0 && ageMs <= SAVED_STATE_MAX_AGE_MS) || saved.base !== BASE.icao) return;
    const list = (value) => (Array.isArray(value) ? value : []);
    for (const state of list(saved.tracks)) {
      if (state?.hex && Array.isArray(state.history)) this.tracks.set(state.hex, state);
    }
    this.activeAlerts = list(saved.alerts).filter((alert) => alert?.id && isAlertStatus(alert.type));
    this.emittedKeys = new Set(list(saved.emittedKeys));
  }

  /**
   * @param {{stops?: string[], source?: "feed"|"routes"}} [details] escalas e de onde veio a rota
   *   ("feed": origem/destino do próprio radar; "routes": base de rotas por número de voo)
   */
  setRoute(callsign, origin, destination, { stops = [], source = "routes" } = {}) {
    if (!callsign) return;
    const key = callsign.trim().toUpperCase();
    // Cheio: descarta a rota mais antiga (o Map guarda a ordem de inserção)
    if (!this.routesCache.has(key) && this.routesCache.size >= ROUTES_CACHE_LIMIT) {
      this.routesCache.delete(this.routesCache.keys().next().value);
    }
    this.routesCache.set(key, { origin, destination, stops, source });
  }

  getRoute(callsign) {
    if (!callsign) return null;
    return this.routesCache.get(callsign.trim().toUpperCase()) || null;
  }

  hasRoute(callsign) {
    return Boolean(this.getRoute(callsign));
  }

  /**
   * Processa uma leitura do radar e devolve os voos ordenados por criticidade e distância.
   * @param {object[]} rawAircraftList aeronaves no formato ADS-B unificado
   * @param {(alert: object) => void} [onNewAlert] chamado para cada alerta novo
   */
  processSnapshot(rawAircraftList, onNewAlert) {
    const settings = this.getSettings();
    const now = this.now();
    const flights = [];
    this._pruneStaleTracks(now);

    for (const ac of rawAircraftList) {
      if (ac.lat == null || ac.lon == null) continue;
      const sample = toSample(ac, now);
      const route = this._resolveRoute(sample.callsign, ac);
      const state = this._recordSample(sample);

      if (sample.isGround) {
        resetToNormal(state);
      } else {
        this._classify(state, sample, route, settings);
        this._emitAlertIfNew(state, sample, route, ac, onNewAlert);
      }
      flights.push(buildFlight(ac, state, route, sample));
    }

    return flights.sort(byPriorityThenDistance);
  }

  _resolveRoute(callsign, ac) {
    let route = this.getRoute(callsign);
    if (ac.origin || ac.destination) {
      const origin = ac.origin || route?.origin || UNKNOWN;
      const destination = ac.destination || route?.destination || UNKNOWN;
      if (!route || route.origin !== origin || route.destination !== destination || route.source !== "feed") {
        const stops = route?.destination === destination ? route.stops || [] : [];
        this.setRoute(callsign, origin, destination, { stops, source: "feed" });
        route = this.getRoute(callsign);
      }
    }
    return route;
  }

  /** Esquece aeronaves que não aparecem há mais de 15 min (checado no máximo uma vez por minuto). */
  _pruneStaleTracks(now) {
    if (now - this.lastPruneTs < PRUNE_INTERVAL_MS) return;
    this.lastPruneTs = now;
    const cutoff = now - STALE_TRACK_MS;
    for (const [hex, state] of this.tracks) {
      if ((state.lastSeenTs || 0) < cutoff) this.tracks.delete(hex);
    }
  }

  _recordSample(sample) {
    let state = this.tracks.get(sample.hex);
    if (!state) {
      state = createTrackState(sample.hex, sample.callsign);
      this.tracks.set(sample.hex, state);
    }
    state.lastSeenTs = sample.ts;
    state.callsign = sample.callsign;
    state.history.push(toHistoryPoint(sample));
    if (state.history.length > HISTORY_LIMIT) state.history.shift();
    return state;
  }

  _classify(state, sample, route, settings) {
    const ctx = routeContext(route);

    let type = AlertType.NORMAL;
    let reason = NORMAL_REASON;

    if (settings.enableGoAround) {
      const lowPoint = detectGoAround(state, sample, settings);
      if (lowPoint) {
        state.goAround = {
          ts: sample.ts,
          reason: `Arremetida em ${BASE.icao}: desceu até ${Math.round(lowPoint.alt)} ft a ${lowPoint.distBase.toFixed(1)} NM na final e voltou a subir (${Math.round(sample.alt)} ft e ${Math.round(sample.gs)} kt a ${sample.distBase.toFixed(1)} NM).`
        };
      }
      if (state.goAround && sample.ts - state.goAround.ts <= GO_AROUND.statusHoldMs) {
        type = AlertType.GO_AROUND;
        reason = state.goAround.reason;
      }
    }

    // A órbita, quando presente, tem prioridade sobre a arremetida na mesma leitura.
    const holding = settings.enableHolding ? detectHolding(state, sample, ctx, settings) : null;
    if (holding) {
      type = AlertType.HOLDING;
      reason = `Órbita fechada entre ${HOLDING.minBandNM} e ${HOLDING.maxBandNM} NM de ${BASE.city} (${Math.round(Math.abs(holding.netTurnDeg))}° no mesmo sentido, desloc. ${holding.displacementNM.toFixed(1)}/${holding.pathNM.toFixed(1)} NM a ${sample.distBase.toFixed(1)} NM de ${BASE.icao}).`;
    }

    state.statusType = type;
    state.reason = reason;
  }

  _emitAlertIfNew(state, sample, route, ac, onNewAlert) {
    if (!isAlertStatus(state.statusType)) return;
    // Cada arremetida do mesmo avião é um evento novo
    const episode = state.statusType === AlertType.GO_AROUND ? `:${state.goAround.ts}` : "";
    const key = `${state.hex}:${state.statusType}${episode}`;
    if (this.emittedKeys.has(key)) return;

    this.emittedKeys.add(key);
    const alert = buildAlert(ac, state, route, sample);
    this.activeAlerts.unshift(alert);
    if (this.activeAlerts.length > MAX_ACTIVE_ALERTS) this.activeAlerts.pop();
    if (onNewAlert) onNewAlert(alert);
  }
}

// ---------------------------------------------------------------------------
// Leitura e estado
// ---------------------------------------------------------------------------
function toSample(ac, ts) {
  const hex = String(ac.hex || ac.icao24 || ac.flight || Math.random()).toLowerCase();
  const isGround = ac.alt_baro === GROUND;
  return {
    hex,
    callsign: String(ac.flight || ac.r || hex).trim().toUpperCase(),
    ts,
    lat: ac.lat,
    lon: ac.lon,
    alt: isGround ? BASE.elevFt : Number(ac.alt_baro ?? ac.alt_geom ?? ac.alt ?? 0),
    isGround,
    gs: Number(ac.gs ?? 0),
    track: ac.track != null ? Number(ac.track) : null,
    vrate: Number(ac.baro_rate ?? 0),
    distBase: haversineNM(ac.lat, ac.lon, BASE.lat, BASE.lon)
  };
}

/** Ponto do histórico (o que a trilha no mapa e as regras usam). */
function toHistoryPoint({ ts, lat, lon, alt, isGround, gs, track, vrate, distBase }) {
  return { ts, lat, lon, alt, isGround, gs, track, vrate, distBase };
}

function createTrackState(hex, callsign) {
  return {
    hex,
    callsign,
    history: [],
    statusType: AlertType.NORMAL,
    reason: INITIAL_REASON,
    goAround: null       // última arremetida confirmada: { ts, reason }
  };
}

/** No solo: encerra a arremetida e a próxima aproximação começa do zero. */
function resetToNormal(state) {
  state.statusType = AlertType.NORMAL;
  state.reason = NORMAL_REASON;
  state.goAround = null;
}

function routeContext(route) {
  return {
    originIsBase: Boolean(route && route.origin === BASE.icao),
    origin: route?.origin || null,
    destination: route?.destination || null
  };
}

// ---------------------------------------------------------------------------
// REGRA 1: Arremetida (go-around): desceu na final da pista e voltou a subir sem pousar.
// Não depende da rota informada (a fonte erra) e sim do que o avião fez.
// ---------------------------------------------------------------------------
/** Devolve o ponto mais baixo da aproximação abandonada, ou null. */
function detectGoAround(state, sample, settings) {
  const hist = currentAirbornePoints(state);
  const lowIdx = findLowestApproachPoint(hist, settings);
  if (lowIdx < 1 || lowIdx >= hist.length - 1) return null;

  const lowPoint = hist[lowIdx];
  const approach = hist.slice(0, lowIdx + 1);
  const matched =
    countAlignedDescents(approach) >= GO_AROUND.minAlignedDescents &&
    approachedFromOutside(approach, lowPoint) &&
    (climbedFastNearRunway(sample, lowPoint) || climbedAndStayedUp(hist, lowPoint));

  return matched ? lowPoint : null;
}

/** Histórico depois do último toque no solo e da última arremetida já confirmada. */
function currentAirbornePoints({ history, goAround }) {
  let start = 0;
  history.forEach((p, idx) => {
    if (p.isGround || (goAround && p.ts <= goAround.ts)) start = idx + 1;
  });
  return history.slice(start);
}

function findLowestApproachPoint(hist, settings) {
  let lowIdx = -1;
  hist.forEach((p, idx) => {
    if (isOnFinal(p, settings) && (lowIdx < 0 || p.alt < hist[lowIdx].alt)) lowIdx = idx;
  });
  return lowIdx;
}

/** Baixo, em velocidade de aproximação e no eixo da pista. */
function isOnFinal(p, settings) {
  return p.distBase <= GO_AROUND.maxLowPointDistNM &&
    p.alt >= GO_AROUND.minLowPointAltFt &&
    p.alt <= aboveBase(settings.goAroundAlt) &&
    p.gs >= GO_AROUND.minApproachGs &&
    p.gs <= GO_AROUND.maxApproachGs &&
    isAlignedWithBaseRunways(p.track) &&
    isOnBaseRunwayAxis(p.lat, p.lon, p.distBase);
}

function countAlignedDescents(approach) {
  let count = 0;
  for (let i = 0; i < approach.length; i++) {
    const p = approach[i];
    const altDropping = i > 0 && p.alt < approach[i - 1].alt - GO_AROUND.altDropFt;
    if (isAlignedWithBaseRunways(p.track) && (p.vrate <= GO_AROUND.descentRateFpm || altDropping)) count += 1;
  }
  return count;
}

function approachedFromOutside(approach, lowPoint) {
  return approach.some((p) => !p.isGround && p.distBase >= GO_AROUND.outsideDistNM) &&
    approach[0].distBase >= lowPoint.distBase + GO_AROUND.approachMarginNM;
}

/** Alerta rápido: uma leitura já mostra subida forte e aceleração, alinhado à pista. */
function climbedFastNearRunway(sample, lowPoint) {
  const accelerated = sample.gs >= lowPoint.gs + GO_AROUND.minAccelKt ||
    (lowPoint.gs <= GO_AROUND.slowApproachGs && sample.gs >= GO_AROUND.fastClimbGs);
  return sample.distBase <= GO_AROUND.maxClimbDistNM &&
    isAlignedWithBaseRunways(sample.track) &&
    sample.alt >= lowPoint.alt + GO_AROUND.minClimbFt &&
    sample.vrate >= GO_AROUND.minClimbRateFpm &&
    accelerated;
}

/**
 * Subida que se manteve: cobre curva cedo, leituras espaçadas (app em segundo
 * plano) e fontes sem razão de subida. Exige leituras seguidas porque uma só
 * pode ser erro de altitude.
 */
function climbedAndStayedUp(hist, lowPoint) {
  const recent = hist.slice(-GO_AROUND.sustainedSamples);
  return recent.length === GO_AROUND.sustainedSamples && recent.every((p) =>
    p.ts > lowPoint.ts &&
    p.ts - lowPoint.ts <= GO_AROUND.maxSinceLowPointMs &&
    p.alt >= lowPoint.alt + GO_AROUND.sustainedClimbFt &&
    p.gs >= GO_AROUND.minAirborneGs &&
    p.distBase <= GO_AROUND.maxSustainedDistNM);
}

// ---------------------------------------------------------------------------
// REGRA 2: Órbita de espera em circuito fechado na TMA da base.
// Soma de curvas com sinal (curvas em S se cancelam) + razão deslocamento/caminho
// evitam confundir curvas de STAR com espera.
// ---------------------------------------------------------------------------
function detectHolding(state, sample, ctx, settings) {
  const window = state.history.slice(-HOLDING.windowSize);
  const { netTurnDeg, pathNM } = measureTurnAndPath(window);
  const displacementNM = window.length >= 2 ? haversineNM(window[0].lat, window[0].lon, sample.lat, sample.lon) : 0;
  const closedLoopRatio = pathNM > HOLDING.minPathForRatioNM ? displacementNM / pathNM : 1;
  const requiredTurnDeg = Math.max(settings.holdingAngle, HOLDING.minTurnDeg);

  const matched =
    !ctx.originIsBase &&
    !isNeighborTraffic(sample, ctx) &&
    window.length >= HOLDING.minWindow &&
    sample.distBase >= HOLDING.minBandNM && sample.distBase <= HOLDING.maxBandNM &&
    sample.alt >= HOLDING.minAltFt && sample.alt <= HOLDING.maxAltFt &&
    Math.abs(netTurnDeg) >= requiredTurnDeg &&
    pathNM >= HOLDING.minPathNM &&
    closedLoopRatio <= HOLDING.maxClosedLoopRatio;

  return matched ? { netTurnDeg, pathNM, displacementNM } : null;
}

function measureTurnAndPath(points) {
  let netTurnDeg = 0;
  let pathNM = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.track != null && prev.track != null) netTurnDeg += signedAngleDiff(prev.track, curr.track);
    pathNM += haversineNM(prev.lat, prev.lon, curr.lat, curr.lon);
  }
  return { netTurnDeg, pathNM };
}

/** Tráfego de chegada/saída de aeroportos vizinhos (ex.: Goiânia) faz curvas parecidas com espera. */
function isNeighborTraffic(sample, ctx) {
  return HOLDING_NEIGHBORS.some((apt) => {
    const distNM = haversineNM(sample.lat, sample.lon, apt.lat, apt.lon);
    return distNM <= HOLDING.neighborExclusionNM ||
      (ctx.origin === apt.icao && (distNM <= HOLDING.neighborDepartureNM || sample.vrate >= HOLDING.neighborDepartureClimbFpm)) ||
      (ctx.destination === apt.icao && distNM <= HOLDING.neighborArrivalNM);
  });
}

// ---------------------------------------------------------------------------
// Objetos de saída
// ---------------------------------------------------------------------------
function byPriorityThenDistance(a, b) {
  const pa = getAlertMeta(a.statusType).priority || 0;
  const pb = getAlertMeta(b.statusType).priority || 0;
  if (pb !== pa) return pb - pa;
  return a.distBase - b.distBase;
}

function aircraftIdentity(ac, state) {
  return {
    hex: state.hex,
    callsign: state.callsign,
    airline: getAirlineName(state.callsign),
    airlineCategory: getAirlineCategory(state.callsign),
    registration: ac.r || UNKNOWN,
    aircraftType: ac.t || UNKNOWN
  };
}

function buildAlert(ac, state, route, sample) {
  const origin = route?.origin && route.origin !== UNKNOWN ? route.origin : UNKNOWN;
  const destination = route?.destination && route.destination !== UNKNOWN ? route.destination : BASE.icao;
  const { summary, speechText } = describeAlert(state, sample);
  const { hex, callsign, airline, airlineCategory, registration, aircraftType } = aircraftIdentity(ac, state);

  return {
    id: `${state.hex}-${state.statusType}-${sample.ts}`,
    ts: sample.ts,
    hex,
    callsign,
    airline,
    airlineCategory,
    registration,
    aircraftType,
    type: state.statusType,
    origin,
    destination,
    distBase: sample.distBase,
    alt: sample.alt,
    gs: sample.gs,
    track: sample.track,
    vrate: sample.vrate,
    reason: state.reason,
    summary,
    speechText
  };
}

function describeAlert(state, sample) {
  if (state.statusType === AlertType.GO_AROUND) {
    return {
      summary: `${state.callsign} arremeteu na aproximação de ${BASE.icao} (+${Math.round(sample.vrate)} fpm)`,
      speechText: `Alerta de arremetida em ${BASE.city}: ${state.callsign}`
    };
  }
  if (state.statusType === AlertType.HOLDING) {
    return {
      summary: `${state.callsign} em órbita de espera na TMA ${BASE.city} (${sample.distBase.toFixed(0)} NM)`,
      speechText: `Atenção: ${state.callsign} entrou em órbita de espera em ${BASE.city}`
    };
  }
  return { summary: state.reason, speechText: "" };
}

function buildFlight(ac, state, route, sample) {
  return {
    ...aircraftIdentity(ac, state),
    lat: ac.lat,
    lon: ac.lon,
    alt: sample.alt,
    isGround: sample.isGround,
    gs: sample.gs,
    track: sample.track,
    vrate: sample.vrate,
    squawk: ac.squawk || UNKNOWN,
    distBase: sample.distBase,
    origin: route?.origin || UNKNOWN,
    destination: route?.destination || UNKNOWN,
    statusType: state.statusType,
    reason: state.reason,
    history: state.history
  };
}
