/**
 * Simulador de cenário real: tempestade CB na base com arremetidas, órbitas de
 * espera e alternados — e um voo para um aeroporto vizinho seguindo o plano, que NÃO deve alertar.
 *
 * O cenário foi desenhado em Brasília (pistas 11/29, alternado Goiânia). Em
 * outra base ele é girado para o eixo da pista principal, levado para perto da
 * base e as altitudes mantêm a mesma altura sobre a pista.
 */

import { aboveBase, BASE, REGIONAL_AIRPORTS, SIMULATION_ALTERNATE } from "../config/base-airport.js";
import { bearingDeg, haversineNM, projectPoint, signedAngleDiff } from "../utils/geo.js";
import { primaryRunwayAxis } from "./weather.js";

/** Onde o cenário foi desenhado: Brasília e o rumo da cabeceira 11. */
const SCENARIO_ORIGIN = Object.freeze({ icao: "SBBR", lat: -15.8711, lon: -47.9186, runwayHdg: 88 });
const ALTERNATE = SIMULATION_ALTERNATE;
const ROTATION_DEG = signedAngleDiff(SCENARIO_ORIGIN.runwayHdg, primaryRunwayAxis(BASE).preferred.heading);
const IS_SCENARIO_ORIGIN = BASE.icao === SCENARIO_ORIGIN.icao && ROTATION_DEG === 0;

/** Proa do cenário girada para o eixo da base. */
const rotate = (trackDeg) => (IS_SCENARIO_ORIGIN ? trackDeg : (trackDeg + ROTATION_DEG + 360) % 360);

/** Posição do cenário (desenhada perto de Brasília) levada para perto da base. */
function relocate(lat, lon) {
  if (IS_SCENARIO_ORIGIN) return [lat, lon];
  const radial = bearingDeg(SCENARIO_ORIGIN.lat, SCENARIO_ORIGIN.lon, lat, lon);
  const distNM = haversineNM(SCENARIO_ORIGIN.lat, SCENARIO_ORIGIN.lon, lat, lon);
  return projectPoint(BASE.lat, BASE.lon, rotate(radial), distNM);
}

/** Códigos do cenário trocados pelos da base ("SBBR" = base, "SBGO" = alternado). */
function relocateCode(code) {
  if (code === SCENARIO_ORIGIN.icao) return BASE.icao;
  if (code === "SBGO") return ALTERNATE.icao;
  return code === BASE.icao ? SCENARIO_ORIGIN.icao : code;
}

/** Posição a ``distNM`` de Brasília na radial ``radialDeg`` (coordenadas do cenário). */
const fromBase = (radialDeg, distNM) => projectPoint(SCENARIO_ORIGIN.lat, SCENARIO_ORIGIN.lon, radialDeg, distNM);
const [DIVERT_FROM_LAT, DIVERT_FROM_LON] = fromBase(245, 14);
const [DIVERT_TO_LAT, DIVERT_TO_LON] = fromBase(200, 22);
const [GYN_PLAN_LAT, GYN_PLAN_LON] = fromBase(40, 24);

const PREWARM_FRAMES = 7;
/** Horas simuladas por passo (~28s de deslocamento por tick). */
const FIRST_STEP_HOURS = 0.004;
const STEP_HOURS = 0.008;

/** Frota do cenário, em Brasília; ``role`` define o comportamento de cada aeronave. */
const SCENARIO_FLEET = Object.freeze([
  // Arremetida na pista 11L
  { hex: "e48b10", flight: "TAM3510", r: "PR-MYT", t: "A320", origin: "SBGR", destination: "SBBR", lat: -15.864, lon: -47.995, alt: 5100, gs: 145, track: 88, baro_rate: -750, role: "GO_AROUND", squawk: "4121" },
  // Arremetida na pista 11R
  { hex: "e48419", flight: "AZU4192", r: "PR-YRC", t: "A20N", origin: "SBKP", destination: "SBBR", lat: -15.880, lon: -48.015, alt: 5300, gs: 148, track: 88, baro_rate: -700, role: "GO_AROUND_2", squawk: "4312" },
  // Órbita de espera ao norte da TMA (~40 NM)
  { hex: "e48380", flight: "TAM3804", r: "PR-TYF", t: "A321", origin: "SBSV", destination: "SBBR", lat: -15.20, lon: -47.82, alt: 12000, gs: 225, track: 90, baro_rate: 0, role: "HOLDING_N", squawk: "4155" },
  // Órbita de espera ao sul da TMA (~43 NM)
  { hex: "e49191", flight: "GLO1910", r: "PR-VBF", t: "B38M", origin: "SBSP", destination: "SBBR", lat: -16.58, lon: -48.05, alt: 14000, gs: 230, track: 270, baro_rate: 0, role: "HOLDING_S", squawk: "4188" },
  // Alternado DE SBBR: plano SBGR→SBBR, desiste na aproximação e segue para Goiânia
  { hex: "e48c21", flight: "GLO1423", r: "PR-GXA", t: "B38M", origin: "SBGR", destination: "SBBR", lat: DIVERT_FROM_LAT, lon: DIVERT_FROM_LON, alt: 7000, gs: 320, track: 240, baro_rate: 1500, role: "DIVERT_FROM", squawk: "4201" },
  // Alternado PARA SBBR: plano SBPA→SBBE (Belém), desce para pousar em Brasília
  { hex: "e48d77", flight: "AZU4570", r: "PR-AXH", t: "E295", origin: "SBPA", destination: "SBBE", lat: DIVERT_TO_LAT, lon: DIVERT_TO_LON, alt: 9500, gs: 240, track: 20, baro_rate: -1200, role: "DIVERT_TO", squawk: "4377" },
  // Controle: SBSV→SBGO passando por Brasília e descendo para Goiânia (segue o plano: sem alerta)
  { hex: "e48e05", flight: "GLO1622", r: "PR-GUM", t: "B738", origin: "SBSV", destination: "SBGO", lat: GYN_PLAN_LAT, lon: GYN_PLAN_LON, alt: 16000, gs: 300, track: 235, baro_rate: -1500, role: "PLANNED_NEIGHBOR", squawk: "4410" },
  // Voo normal cruzando a região
  { hex: "e40080", flight: "FAB2580", r: "FAB2580", t: "E135", origin: "SBRF", destination: "SBBR", lat: -14.85, lon: -46.85, alt: 28000, gs: 430, track: 228, baro_rate: -1100, role: "NORMAL", squawk: "2051" }
]);

/** Frota inicial já levada para a base. */
const INITIAL_FLEET = Object.freeze(SCENARIO_FLEET.map((plane) => {
  const [lat, lon] = relocate(plane.lat, plane.lon);
  return Object.freeze({
    ...plane,
    lat,
    lon,
    track: rotate(plane.track),
    alt: aboveBase(plane.alt),
    origin: relocateCode(plane.origin),
    destination: relocateCode(plane.destination)
  });
}));

/**
 * Perfil de arremetida: desce alinhado até ``descentTicks`` e depois sobe acelerando.
 */
function goAroundProfile({ descentTicks, startGs, minGs, minAlt, descentRate, descentStep, maxGs, accel, climbRate, climbStep }) {
  return (plane, tick) => {
    plane.track = rotate(88);
    if (tick <= descentTicks) {
      plane.gs = Math.max(minGs, startGs - (tick - 1) * 5);
      plane.baro_rate = descentRate;
      plane.alt = Math.max(aboveBase(minAlt), plane.alt - descentStep);
    } else {
      plane.gs = Math.min(maxGs, plane.gs + accel);
      plane.baro_rate = climbRate;
      plane.alt += climbStep;
    }
  };
}

/** Órbita: gira a proa ``turnDeg`` graus por amostra. */
function holdingProfile(turnDeg) {
  return (plane) => {
    plane.track = (plane.track + turnDeg) % 360;
  };
}

const BEHAVIORS = Object.freeze({
  GO_AROUND: goAroundProfile({
    descentTicks: 3, startGs: 145, minGs: 135, minAlt: 4300, descentRate: -750, descentStep: 320,
    maxGs: 175, accel: 15, climbRate: 1950, climbStep: 650
  }),
  GO_AROUND_2: goAroundProfile({
    descentTicks: 4, startGs: 148, minGs: 128, minAlt: 4060, descentRate: -700, descentStep: 310,
    maxGs: 180, accel: 14, climbRate: 1850, climbStep: 620
  }),
  HOLDING_N: holdingProfile(58),
  HOLDING_S: holdingProfile(54),
  // Sai da aproximação rumo ao alternado (Goiânia, em Brasília), subindo
  DIVERT_FROM: (plane) => {
    plane.track = Math.round(bearingDeg(plane.lat, plane.lon, ALTERNATE.lat, ALTERNATE.lon));
    plane.baro_rate = plane.alt < aboveBase(15000) ? 1500 : 0;
    plane.alt = Math.min(aboveBase(15000), plane.alt + 400);
  },
  // Desce em direção à base até o circuito de pouso
  DIVERT_TO: (plane) => {
    plane.track = Math.round(bearingDeg(plane.lat, plane.lon, BASE.lat, BASE.lon));
    plane.baro_rate = plane.alt > aboveBase(5000) ? -1200 : 0;
    plane.alt = Math.max(aboveBase(5000), plane.alt - 350);
    plane.gs = Math.max(160, plane.gs - 8);
  },
  // Chegada normal no aeroporto vizinho: proa para ele, descendo
  PLANNED_NEIGHBOR: (plane) => {
    plane.track = Math.round(bearingDeg(plane.lat, plane.lon, ALTERNATE.lat, ALTERNATE.lon));
    plane.baro_rate = plane.alt > aboveBase(6000) ? -1500 : 0;
    plane.alt = Math.max(aboveBase(6000), plane.alt - 500);
  },
  NORMAL: () => {}
});

/** Voo normal: desce depois de se mover, até o FL120. */
function afterMove(plane) {
  if (plane.role === "NORMAL") plane.alt = Math.max(aboveBase(12000), plane.alt - 250);
}

/** Tempestade na base e tempo bom nos vizinhos. */
const STORM_METAR = { body: "170050Z 11018G31KT 1800 +TSRA BKN012 FEW025CB 20/19 Q1014 RETS WS ALL RWY", wdir: 110, wspd: 18, wgst: 31, visib: 1.1, wxString: "+TSRA CB" };
const FAIR_METARS = Object.freeze([
  { body: "170050Z 09008KT 9999 SCT035 24/17 Q1015", wdir: 90, wspd: 8, visib: 10, wxString: "" },
  { body: "170050Z 12007KT 9999 FEW040 22/15 Q1017", wdir: 120, wspd: 7, visib: 10, wxString: "" },
  { body: "170050Z 10010KT 9999 SCT045 23/16 Q1016", wdir: 100, wspd: 10, visib: 10, wxString: "" },
  { body: "170050Z 07006KT CAVOK 27/19 Q1013", wdir: 70, wspd: 6, visib: 10, wxString: "" }
]);

const toMetar = (icaoId, { body, ...fields }) => ({ icaoId, rawOb: `${icaoId} ${body}`, ...fields });

const SIMULATED_METARS = Object.freeze([
  toMetar(BASE.icao, STORM_METAR),
  ...REGIONAL_AIRPORTS.map((apt, idx) => toMetar(apt.icao, FAIR_METARS[idx % FAIR_METARS.length]))
]);

export class SimulationEngine {
  constructor() {
    this.active = false;
    this.tickCount = 0;
    this.fleet = [];
  }

  start() {
    this.active = true;
    this.tickCount = 0;
    this.fleet = INITIAL_FLEET.map((plane) => ({ ...plane }));
  }

  stop() {
    this.active = false;
    this.fleet = [];
    this.tickCount = 0;
  }

  /** Passos iniciais para o motor de detecção já ter histórico. */
  generateInitialFrames() {
    const frames = [];
    for (let i = 0; i < PREWARM_FRAMES; i++) {
      frames.push(this.step(i === 0));
    }
    return frames;
  }

  step(isFirst = false) {
    this.tickCount += 1;
    const hours = isFirst ? FIRST_STEP_HOURS : STEP_HOURS;

    for (const plane of this.fleet) {
      BEHAVIORS[plane.role](plane, this.tickCount);
      [plane.lat, plane.lon] = projectPoint(plane.lat, plane.lon, plane.track, plane.gs * hours);
      afterMove(plane);
    }
    return this.fleet.map((plane) => ({ ...plane, alt_baro: plane.alt }));
  }

  getSimulatedMetars() {
    return SIMULATED_METARS.map((metar) => ({ ...metar }));
  }
}
