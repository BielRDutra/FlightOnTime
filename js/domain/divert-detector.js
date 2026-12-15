/**
 * Detecção de alternados com mudança de rota confirmada.
 *
 * Só há alternado quando o voo faz algo que CONTRADIZ o plano de voo conhecido:
 *  - DE SBBR: o plano era pousar em Brasília, o avião chegou à aproximação e
 *    depois se afastou de forma sustentada rumo a outro aeroporto;
 *  - PARA SBBR: o plano era outro destino, e o avião está descendo para pousar
 *    em Brasília, afastando-se do destino planejado.
 *
 * Sem plano de voo conhecido nunca há alerta: um voo para Goiânia que passa
 * perto de Brasília está apenas seguindo o plano. Escalas da rota contam como
 * plano (um voo SBGR→SBBR→SBGO que pousa em Brasília não alternou), e cada
 * condição precisa se repetir em leituras seguidas antes do alerta.
 */

import { AIRPORTS_LOOKUP, SBBR } from "../config/airports.js";
import { UNKNOWN } from "../utils/format.js";
import { angleDiff, bearingDeg, haversineNM, isAlignedWithSBBRRunways, isOnSBBRRunwayAxis } from "../utils/geo.js";

export const DivertDirection = Object.freeze({ FROM_SBBR: "FROM_SBBR", TO_SBBR: "TO_SBBR" });

export const DIVERT = Object.freeze({
  /** Leituras seguidas com a condição verdadeira antes de alertar. */
  confirmSamples: 3,
  // --- DE SBBR ---
  approachMaxDistNM: 25,        // chegou mesmo à aproximação de Brasília...
  approachMaxAltFt: 10000,      // ...e baixo (≈ 6.500 ft acima do aeródromo)
  departMinExtraNM: 20,         // afastou-se 20 NM além do ponto mais próximo
  minOutboundSteps: 4,          // distância a SBBR crescendo em 4 leituras seguidas
  awayFromSBBRMinDeg: 110,      // proa apontando para longe de Brasília
  alternateMaxBearingDiff: 15,  // proa apontando para o aeroporto alternado
  alternateMaxDistNM: 450,      // aeroportos considerados como alternado
  // --- PARA SBBR ---
  terminalMaxDistNM: 20,
  terminalMaxAltFt: 9000,
  descentFpm: -300,
  approachLevelAltFt: 7000,     // nivelado baixo (≈ 3.500 ft acima de SBBR) conta como aproximação
  headingToSBBRMaxDeg: 25,
  planMinDistFromSBBRNM: 40,    // destino planejado longe de Brasília
  divergeMinNM: 5,              // afastou-se do destino planejado
  divergeMinDeg: 60,            // ou a proa diverge do destino planejado
  // Destino distante (≥ 150 NM): quem ia para lá estaria em cruzeiro sobre
  // Brasília, então descer para pousar aqui já contraria o plano.
  farPlanNM: 150,
  farTerminalMaxDistNM: 15,
  farTerminalMaxAltFt: 8000,
  finalMaxDistNM: 12,           // destino sem coordenadas: só na final da pista
  finalMaxAltFt: 7500
});

/** Aeroportos próximos o bastante para servir de alternado a SBBR. */
const ALTERNATE_CANDIDATES = Object.freeze(
  Object.values(AIRPORTS_LOOKUP).filter(
    (apt) => apt.icao !== SBBR.icao && haversineNM(SBBR.lat, SBBR.lon, apt.lat, apt.lon) <= DIVERT.alternateMaxDistNM
  )
);

const isKnownCode = (code) => typeof code === "string" && /^[A-Z]{4}$/.test(code) && code !== UNKNOWN;

/**
 * Plano de voo usado pela regra, travado no primeiro destino conhecido da aeronave.
 * Uma rota vinda do próprio feed do radar (FR24) substitui a da base de rotas,
 * mas nunca o contrário: se o feed mudar o destino no meio do voo, o plano
 * original é mantido (a mudança é justamente o indício de alternado).
 * @param {object} state estado da aeronave (recebe ``plan``)
 * @param {{origin?: string, destination?: string, stops?: string[], source?: string}|null} route
 */
export function updateFlightPlan(state, route) {
  if (!route || !isKnownCode(route.destination)) return state.plan || null;
  const incoming = {
    origin: isKnownCode(route.origin) ? route.origin : null,
    destination: route.destination,
    stops: (route.stops || []).filter(isKnownCode),
    source: route.source || "routes"
  };
  const current = state.plan;
  if (!current || (current.source !== "feed" && incoming.source === "feed")) {
    state.plan = incoming;
  } else if (current.destination !== incoming.destination && incoming.source === "feed") {
    state.planChangedTo = incoming.destination;
  }
  return state.plan;
}

/** O plano passa por Brasília (destino final ou escala)? */
function planIncludesSBBR(plan) {
  return plan.destination === SBBR.icao || plan.stops.includes(SBBR.icao);
}

/**
 * Avalia a leitura atual e devolve o alternado confirmado (ou null).
 * O resultado fica gravado em ``state.divert`` e permanece até a aeronave sumir.
 * @returns {{direction: string, target: string, plannedDest: string, reason: string}|null}
 */
export function detectDivert(state, sample) {
  if (state.divert) return state.divert;
  const plan = state.plan;
  if (!plan) return resetConfirm(state);

  rememberSBBRApproach(state, sample);

  const candidate = plan.destination === SBBR.icao && plan.origin !== SBBR.icao
    ? divertFromSBBR(state, sample, plan)
    : divertToSBBR(state, sample, plan);

  if (!candidate) return resetConfirm(state);
  state.divertConfirm = (state.divertConfirm || 0) + 1;
  if (state.divertConfirm < DIVERT.confirmSamples) return null;

  state.divert = candidate;
  return candidate;
}

function resetConfirm(state) {
  state.divertConfirm = 0;
  return null;
}

/** Guarda o ponto mais próximo de SBBR enquanto o avião estava baixo na aproximação. */
function rememberSBBRApproach(state, sample) {
  const inApproach = sample.distSBBR <= DIVERT.approachMaxDistNM && sample.alt <= DIVERT.approachMaxAltFt;
  if (!inApproach) return;
  if (!state.sbbrApproach || sample.distSBBR < state.sbbrApproach.minDistNM) {
    state.sbbrApproach = { minDistNM: sample.distSBBR, alt: sample.alt };
  }
}

// ---------------------------------------------------------------------------
// DE SBBR: plano era Brasília, chegou à aproximação e foi embora
// ---------------------------------------------------------------------------
function divertFromSBBR(state, sample, plan) {
  const approach = state.sbbrApproach;
  if (!approach || sample.track == null) return null;
  if (state.history.some((p) => p.isGround)) return null; // pousou

  const extraNM = sample.distSBBR - approach.minDistNM;
  if (extraNM < DIVERT.departMinExtraNM) return null;
  if (countOutboundSteps(state.history) < DIVERT.minOutboundSteps) return null;

  const brgToSBBR = bearingDeg(sample.lat, sample.lon, SBBR.lat, SBBR.lon);
  if (angleDiff(sample.track, brgToSBBR) < DIVERT.awayFromSBBRMinDeg) return null;

  const target = nearestAlternateAhead(sample, plan);
  if (!target) return null;

  return {
    direction: DivertDirection.FROM_SBBR,
    target: target.airport.icao,
    targetCity: target.airport.city || target.airport.icao,
    plannedDest: plan.destination,
    reason:
      `Plano de voo para SBBR: chegou a ${approach.minDistNM.toFixed(0)} NM de Brasília a ${Math.round(approach.alt)} ft ` +
      `e se afastou ${extraNM.toFixed(0)} NM, proa ${Math.round(sample.track)}° direto para ` +
      `${target.airport.icao} (${target.airport.city || ""}, ${target.distNM.toFixed(0)} NM).`
  };
}

function countOutboundSteps(hist) {
  let steps = 0;
  for (let i = hist.length - 1; i >= 1; i--) {
    if (hist[i].distSBBR > hist[i - 1].distSBBR + 0.1) steps += 1;
    else break;
  }
  return steps;
}

/** Aeroporto para onde a proa aponta (inclui voltar à origem do plano). */
function nearestAlternateAhead(sample, plan) {
  const candidates = [...ALTERNATE_CANDIDATES];
  const origin = plan.origin && AIRPORTS_LOOKUP[plan.origin];
  if (origin && !candidates.includes(origin)) candidates.push(origin);

  let best = null;
  for (const airport of candidates) {
    const brg = bearingDeg(sample.lat, sample.lon, airport.lat, airport.lon);
    const diff = angleDiff(sample.track, brg);
    if (diff > DIVERT.alternateMaxBearingDiff) continue;
    const distNM = haversineNM(sample.lat, sample.lon, airport.lat, airport.lon);
    const score = diff + distNM * 0.05;
    if (!best || score < best.score) best = { airport, distNM, score };
  }
  return best;
}

// ---------------------------------------------------------------------------
// PARA SBBR: plano era outro destino e está descendo para pousar em Brasília
// ---------------------------------------------------------------------------
function divertToSBBR(state, sample, plan) {
  if (plan.origin === SBBR.icao || planIncludesSBBR(plan)) return null;
  if (sample.track == null) return null;

  const planned = AIRPORTS_LOOKUP[plan.destination];
  let evidence;
  if (planned) {
    const planDistNM = haversineNM(SBBR.lat, SBBR.lon, planned.lat, planned.lon);
    if (planDistNM < DIVERT.planMinDistFromSBBRNM) return null;
    if (!inSBBRTerminalDescent(sample)) return null;
    // Destino perto (ex.: Goiânia): a chegada passa pela região de Brasília,
    // então só conta se o avião abandonou claramente a rota planejada.
    evidence = divergenceFromPlan(state.history, sample, planned);
    if (!evidence && planDistNM >= DIVERT.farPlanNM && inFarPlanDescent(sample)) {
      evidence = `destino planejado a ${planDistNM.toFixed(0)} NM daqui`;
    }
    if (!evidence) return null;
  } else {
    // Sem coordenadas do destino: só aceita se já estiver na final de uma pista de SBBR
    if (!onSBBRFinal(sample)) return null;
    evidence = "já na final de uma pista de Brasília";
  }

  return {
    direction: DivertDirection.TO_SBBR,
    target: SBBR.icao,
    targetCity: SBBR.city,
    plannedDest: plan.destination,
    reason:
      `Plano de voo para ${plan.destination}${planned?.city ? ` (${planned.city})` : ""}, mas está descendo para pousar ` +
      `em Brasília: ${sample.distSBBR.toFixed(1)} NM de SBBR a ${Math.round(sample.alt)} ft, ${evidence}.`
  };
}

function inSBBRTerminalDescent(sample) {
  const brgToSBBR = bearingDeg(sample.lat, sample.lon, SBBR.lat, SBBR.lon);
  const descending = sample.vrate <= DIVERT.descentFpm || sample.alt <= DIVERT.approachLevelAltFt;
  const headingIn = angleDiff(sample.track, brgToSBBR) <= DIVERT.headingToSBBRMaxDeg || onSBBRFinal(sample);
  return sample.distSBBR <= DIVERT.terminalMaxDistNM &&
    sample.alt <= DIVERT.terminalMaxAltFt &&
    (descending || onSBBRFinal(sample)) &&
    headingIn;
}

function inFarPlanDescent(sample) {
  return sample.distSBBR <= DIVERT.farTerminalMaxDistNM && sample.alt <= DIVERT.farTerminalMaxAltFt;
}

function onSBBRFinal(sample) {
  return sample.distSBBR <= DIVERT.finalMaxDistNM &&
    sample.alt <= DIVERT.finalMaxAltFt &&
    isAlignedWithSBBRRunways(sample.track) &&
    isOnSBBRRunwayAxis(sample.lat, sample.lon, sample.distSBBR);
}

/** Texto da evidência de que abandonou o destino planejado, ou null. */
function divergenceFromPlan(hist, sample, planned) {
  const first = hist[0];
  const distNow = haversineNM(sample.lat, sample.lon, planned.lat, planned.lon);
  const distFirst = haversineNM(first.lat, first.lon, planned.lat, planned.lon);
  const brgToPlanned = bearingDeg(sample.lat, sample.lon, planned.lat, planned.lon);
  const offCourse = angleDiff(sample.track, brgToPlanned);

  if (distNow >= distFirst + DIVERT.divergeMinNM) {
    return `afastando-se de ${planned.icao} (+${(distNow - distFirst).toFixed(0)} NM)`;
  }
  if (offCourse >= DIVERT.divergeMinDeg) {
    return `proa ${Math.round(offCourse)}° fora da rota para ${planned.icao}`;
  }
  return null;
}
