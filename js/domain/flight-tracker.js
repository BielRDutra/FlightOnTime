/**
 * Motor heurístico: acompanha o histórico de cada aeronave e detecta
 * arremetidas (go-around), órbitas de espera (holding) e alternados
 * (mudança de rota confirmada em relação ao plano de voo) no aeroporto base.
 */

import { getAirlineCategory, getAirlineName } from "../config/airlines.js";
import { aboveBase, BASE, HOLDING_NEIGHBORS } from "../config/base-airport.js";
import { AlertType, getAlertMeta, isAlertStatus } from "../config/alerts.js";
import { GROUND, UNKNOWN } from "../utils/format.js";
import { DivertDirection, detectDivert, updateFlightPlan } from "./divert-detector.js";
import { isAlignedWithBaseRunways, isOnBaseRunwayAxis } from "./runway-geometry.js";
import { haversineNM, signedAngleDiff } from "../utils/geo.js";

const HISTORY_LIMIT = 35;
const MAX_ACTIVE_ALERTS = 60;
/** Limites de memória para sessões longas (o app pode ficar aberto o dia todo). */
const ROUTES_CACHE_LIMIT = 600;
const PRUNE_INTERVAL_MS = 60 * 1000;
const STALE_TRACK_MS = 15 * 60 * 1000;

/** Parâmetros da regra de arremetida (altitudes calibradas em Brasília: ver ``aboveBase``). */
const GO_AROUND = Object.freeze({
  maxCurrentDistNM: 8,
  maxLowPointDistNM: 6.5,
  runwayStartDistNM: 2.5,
  runwayStartMaxAltFt: aboveBase(4300),
  takeoffDistTolNM: 0.15,
  minHistory: 3,
  descentRateFpm: -300,
  altDropFt: 30,
  minAlignedDescents: 2,
  outsideDistNM: 2.5,
  approachMarginNM: 0.2,
  minApproachGs: 95,
  maxApproachGs: 185,
  minClimbFt: 350,
  minClimbRateFpm: 700,
  minAccelKt: 6,
  slowApproachGs: 145,
  fastClimbGs: 150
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
  /** @param {() => object} getSettings configurações atuais (regras e limiares) */
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.tracks = new Map();       // hex -> estado e histórico de telemetria
    this.routesCache = new Map();  // callsign -> { origin, destination }
    this.activeAlerts = [];        // mais recente primeiro
    this.emittedKeys = new Set();  // evita repetir o mesmo alerta
    this.lastPruneTs = 0;
  }

  reset() {
    this.tracks.clear();
    this.clearAlerts();
    this.lastPruneTs = 0;
  }

  clearAlerts() {
    this.activeAlerts = [];
    this.emittedKeys.clear();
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
    const now = Date.now();
    const flights = [];
    this._pruneStaleTracks(now);

    for (const ac of rawAircraftList) {
      if (ac.lat == null || ac.lon == null) continue;
      const sample = toSample(ac, now);
      const route = this._resolveRoute(sample.callsign, ac);
      const state = this._recordSample(sample);
      updateFlightPlan(state, route);

      if (!sample.isGround) {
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

    const goAround = settings.enableGoAround ? detectGoAround(state, sample, ctx, settings) : null;
    if (goAround) {
      type = AlertType.GO_AROUND;
      reason = `Arremetida detectada a ${sample.distBase.toFixed(1)} NM de ${BASE.icao} (alt mín ${Math.round(goAround.minAlt)} ft -> subindo a +${Math.round(sample.vrate)} fpm e ${Math.round(sample.gs)} kt alinhado à pista).`;
    }

    // A órbita, quando presente, tem prioridade sobre a arremetida na mesma leitura.
    const holding = settings.enableHolding ? detectHolding(state, sample, ctx, settings) : null;
    if (holding) {
      type = AlertType.HOLDING;
      reason = `Órbita fechada entre ${HOLDING.minBandNM} e ${HOLDING.maxBandNM} NM de ${BASE.city} (${Math.round(Math.abs(holding.netTurnDeg))}° no mesmo sentido, desloc. ${holding.displacementNM.toFixed(1)}/${holding.pathNM.toFixed(1)} NM a ${sample.distBase.toFixed(1)} NM de ${BASE.icao}).`;
    }

    // Alternado confirmado tem prioridade e permanece enquanto o voo estiver no radar.
    const divert = settings.enableDivert ? detectDivert(state, sample) : null;
    if (divert) {
      type = divert.direction === DivertDirection.FROM_BASE ? AlertType.DIVERT_FROM : AlertType.DIVERT_TO;
      reason = divert.reason;
    }

    state.statusType = type;
    state.reason = reason;
  }

  _emitAlertIfNew(state, sample, route, ac, onNewAlert) {
    if (!isAlertStatus(state.statusType)) return;
    const key = `${state.hex}:${state.statusType}`;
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
    plan: null,          // plano de voo travado no primeiro destino conhecido
    baseApproach: null,  // ponto mais próximo da base na aproximação
    divertConfirm: 0,    // leituras seguidas com indício de alternado
    divert: null         // alternado confirmado
  };
}

function routeContext(route) {
  return {
    originIsBase: Boolean(route && route.origin === BASE.icao),
    origin: route?.origin || null,
    destination: route?.destination || null
  };
}

// ---------------------------------------------------------------------------
// REGRA 1: Arremetida (go-around) alinhada às pistas 11/29, excluindo decolagens
// ---------------------------------------------------------------------------
function detectGoAround(state, sample, ctx, settings) {
  const hist = state.history;
  if (ctx.originIsBase || hist.some((p) => p.isGround) || startedOnRunway(hist)) return null;
  if (sample.distBase > GO_AROUND.maxCurrentDistNM) return null;
  if (!isAlignedWithBaseRunways(sample.track)) return null;
  if (!isOnBaseRunwayAxis(sample.lat, sample.lon, sample.distBase)) return null;
  if (hist.length < GO_AROUND.minHistory) return null;

  const lowIdx = findLowestPointOnAxis(hist);
  if (lowIdx < 1 || lowIdx >= hist.length - 1) return null;

  const lowPoint = hist[lowIdx];
  const approach = hist.slice(0, lowIdx + 1);
  const matched =
    countAlignedDescents(approach) >= GO_AROUND.minAlignedDescents &&
    approachedFromOutside(approach, lowPoint) &&
    isLowAndSlowApproach(lowPoint, settings) &&
    climbedAndAccelerated(sample, lowPoint);

  return matched ? { minAlt: lowPoint.alt } : null;
}

/** Decolagem: começou sobre a pista, baixo, e só se afastou da base. */
function startedOnRunway(hist) {
  const first = hist[0];
  return first.distBase <= GO_AROUND.runwayStartDistNM &&
    first.alt <= GO_AROUND.runwayStartMaxAltFt &&
    hist.every((p, idx) => idx === 0 || p.distBase >= hist[idx - 1].distBase - GO_AROUND.takeoffDistTolNM);
}

function findLowestPointOnAxis(hist) {
  let lowIdx = -1;
  for (let i = 0; i < hist.length; i++) {
    const p = hist[i];
    const candidate = !p.isGround &&
      p.distBase <= GO_AROUND.maxLowPointDistNM &&
      isOnBaseRunwayAxis(p.lat, p.lon, p.distBase);
    if (candidate && (lowIdx < 0 || p.alt < hist[lowIdx].alt)) lowIdx = i;
  }
  return lowIdx;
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

function isLowAndSlowApproach(lowPoint, settings) {
  return lowPoint.alt <= aboveBase(settings.goAroundAlt) &&
    lowPoint.gs >= GO_AROUND.minApproachGs &&
    lowPoint.gs <= GO_AROUND.maxApproachGs;
}

function climbedAndAccelerated(sample, lowPoint) {
  const accelerated = sample.gs >= lowPoint.gs + GO_AROUND.minAccelKt ||
    (lowPoint.gs <= GO_AROUND.slowApproachGs && sample.gs >= GO_AROUND.fastClimbGs);
  return sample.alt >= lowPoint.alt + GO_AROUND.minClimbFt &&
    sample.vrate >= GO_AROUND.minClimbRateFpm &&
    accelerated;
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
  const origin = state.plan?.origin || (route?.origin && route.origin !== UNKNOWN ? route.origin : UNKNOWN);
  const originalDest = state.plan?.destination || (route?.destination && route.destination !== UNKNOWN ? route.destination : BASE.icao);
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
    originalDest,
    distBase: sample.distBase,
    alt: sample.alt,
    gs: sample.gs,
    track: sample.track,
    vrate: sample.vrate,
    reason: state.reason,
    alternateDest: state.divert?.target || null,
    summary,
    speechText
  };
}

function describeAlert(state, sample) {
  if (state.statusType === AlertType.DIVERT_FROM) {
    const { target, targetCity, plannedDest } = state.divert;
    return {
      summary: `${state.callsign} (plano ${plannedDest}) alternou de ${BASE.city} para ${target} (${targetCity})`,
      speechText: `Alerta de alternado: ${state.callsign} desistiu de ${BASE.city} e segue para ${targetCity}`
    };
  }
  if (state.statusType === AlertType.DIVERT_TO) {
    const { plannedDest } = state.divert;
    return {
      summary: `${state.callsign} (plano ${plannedDest}) alternou para ${BASE.city} (${BASE.icao})`,
      speechText: `Alerta de alternado: ${state.callsign}, que ia para ${plannedDest}, está pousando em ${BASE.city}`
    };
  }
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
