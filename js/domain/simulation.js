/**
 * Simulador de cenário real: tempestade CB em SBBR com arremetidas e órbitas de espera.
 */

import { projectPoint } from "../utils/geo.js";

const PREWARM_FRAMES = 7;
/** Horas simuladas por passo (~28s de deslocamento por tick). */
const FIRST_STEP_HOURS = 0.004;
const STEP_HOURS = 0.008;

/** Frota inicial; ``role`` define o comportamento de cada aeronave. */
const INITIAL_FLEET = Object.freeze([
  // Arremetida na pista 11L
  { hex: "e48b10", flight: "TAM3510", r: "PR-MYT", t: "A320", origin: "SBGR", destination: "SBBR", lat: -15.864, lon: -47.995, alt: 5100, gs: 145, track: 88, baro_rate: -750, role: "GO_AROUND", squawk: "4121" },
  // Arremetida na pista 11R
  { hex: "e48419", flight: "AZU4192", r: "PR-YRC", t: "A20N", origin: "SBKP", destination: "SBBR", lat: -15.880, lon: -48.015, alt: 5300, gs: 148, track: 88, baro_rate: -700, role: "GO_AROUND_2", squawk: "4312" },
  // Órbita de espera ao norte da TMA (~40 NM)
  { hex: "e48380", flight: "TAM3804", r: "PR-TYF", t: "A321", origin: "SBSV", destination: "SBBR", lat: -15.20, lon: -47.82, alt: 12000, gs: 225, track: 90, baro_rate: 0, role: "HOLDING_N", squawk: "4155" },
  // Órbita de espera ao sul da TMA (~43 NM)
  { hex: "e49191", flight: "GLO1910", r: "PR-VBF", t: "B38M", origin: "SBSP", destination: "SBBR", lat: -16.58, lon: -48.05, alt: 14000, gs: 230, track: 270, baro_rate: 0, role: "HOLDING_S", squawk: "4188" },
  // Voo normal cruzando a região
  { hex: "e40080", flight: "FAB2580", r: "FAB2580", t: "E135", origin: "SBRF", destination: "SBBR", lat: -14.85, lon: -46.85, alt: 28000, gs: 430, track: 228, baro_rate: -1100, role: "NORMAL", squawk: "2051" }
]);

/**
 * Perfil de arremetida: desce alinhado até ``descentTicks`` e depois sobe acelerando.
 */
function goAroundProfile({ descentTicks, startGs, minGs, minAlt, descentRate, descentStep, maxGs, accel, climbRate, climbStep }) {
  return (plane, tick) => {
    plane.track = 88;
    if (tick <= descentTicks) {
      plane.gs = Math.max(minGs, startGs - (tick - 1) * 5);
      plane.baro_rate = descentRate;
      plane.alt = Math.max(minAlt, plane.alt - descentStep);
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
  NORMAL: () => {}
});

/** Voo normal: desce depois de se mover, até o FL120. */
function afterMove(plane) {
  if (plane.role === "NORMAL") plane.alt = Math.max(12000, plane.alt - 250);
}

const SIMULATED_METARS = Object.freeze([
  { icaoId: "SBBR", rawOb: "SBBR 170050Z 11018G31KT 1800 +TSRA BKN012 FEW025CB 20/19 Q1014 RETS WS ALL RWY", wdir: 110, wspd: 18, wgst: 31, visib: 1.1, wxString: "+TSRA CB" },
  { icaoId: "SBGO", rawOb: "SBGO 170050Z 09008KT 9999 SCT035 24/17 Q1015", wdir: 90, wspd: 8, visib: 10, wxString: "" },
  { icaoId: "SBCF", rawOb: "SBCF 170050Z 12007KT 9999 FEW040 22/15 Q1017", wdir: 120, wspd: 7, visib: 10, wxString: "" },
  { icaoId: "SBUL", rawOb: "SBUL 170050Z 10010KT 9999 SCT045 23/16 Q1016", wdir: 100, wspd: 10, visib: 10, wxString: "" },
  { icaoId: "SBPJ", rawOb: "SBPJ 170050Z 07006KT CAVOK 27/19 Q1013", wdir: 70, wspd: 6, visib: 10, wxString: "" }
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
