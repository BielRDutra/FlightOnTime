import assert from "node:assert/strict";
import test from "node:test";

import { FlightTrackerEngine } from "../../public/js/domain/flight-tracker.js";
import { BASE } from "../../public/js/config/base-airport.js";
import { projectPoint } from "../../public/js/utils/geo.js";

const SETTINGS = { enableGoAround: true, enableHolding: true, goAroundAlt: 5800, holdingAngle: 300 };
const FINAL_HDG = 88;
const T0 = 1_800_000_000_000;

/**
 * Voa um perfil segundo a segundo a partir de 12 NM na final da pista 11.
 * Cada trecho: duração, razão (fpm), velocidade final e curva (graus/s).
 */
function fly(legs, { distNM = 12, alt = 7300, gs = 170, track = FINAL_HDG } = {}) {
  let [lat, lon] = projectPoint(BASE.lat, BASE.lon, FINAL_HDG + 180, distNM);
  const points = [];
  for (const { sec, vrate = 0, toGs = gs, turn = 0, ground = false } of legs) {
    const step = (toGs - gs) / sec;
    for (let s = 0; s < sec; s++) {
      points.push({ lat, lon, alt_baro: ground ? "ground" : Math.round(alt), gs, track, baro_rate: vrate });
      gs += step;
      alt += vrate / 60;
      track = (track + turn + 360) % 360;
      [lat, lon] = projectPoint(lat, lon, track, gs / 3600);
    }
  }
  return points;
}

/** Amostra o perfil no intervalo do radar e devolve os alertas emitidos. */
function run(points, { everySec = 8, from = 0, engine, ac = {} } = {}) {
  let now = T0;
  const tracker = engine || new FlightTrackerEngine(() => SETTINGS, { now: () => now });
  const alerts = [];
  let last = null;
  for (let t = from; t < points.length; t += everySec) {
    now = T0 + t * 1000;
    const plane = { hex: "e491af", flight: "TAM3123", origin: "SBRF", destination: "SBBR", ...points[t], ...ac };
    [last] = tracker.processSnapshot([plane], (alert) => alerts.push(alert));
  }
  return { alerts: alerts.map((a) => a.type), last, tracker };
}

const FINAL = { sec: 200, vrate: -900, toGs: 140 };                    // até ~800 ft sobre a pista
const CLIMB = { sec: 50, vrate: 2000, toGs: 190 };
const RIGHT_TO_DOWNWIND = { sec: 60, vrate: 0, toGs: 230, turn: 3 };   // proa 268
const DOWNWIND = { sec: 200, toGs: 230 };
const GO_AROUND = [FINAL, CLIMB, RIGHT_TO_DOWNWIND, DOWNWIND];

test("arremetida reta alerta uma única vez", () => {
  assert.deepEqual(run(fly(GO_AROUND)).alerts, ["GO_AROUND"]);
});

test("arremetida com curva logo no início da subida", () => {
  const legs = [FINAL, { sec: 40, vrate: 1500, toGs: 180, turn: 3 }, DOWNWIND];
  assert.deepEqual(run(fly(legs)).alerts, ["GO_AROUND"]);
});

test("arremetida com o app em segundo plano (uma leitura por minuto)", () => {
  for (let from = 0; from < 60; from += 5) {
    assert.deepEqual(run(fly(GO_AROUND), { everySec: 60, from }).alerts, ["GO_AROUND"], `início ${from}`);
  }
});

test("arremetida quando a fonte não informa razão de subida", () => {
  assert.deepEqual(run(fly(GO_AROUND), { ac: { baro_rate: 0 } }).alerts, ["GO_AROUND"]);
});

test("rota errada (origem = base) não esconde uma arremetida observada", () => {
  assert.deepEqual(run(fly(GO_AROUND), { ac: { origin: "SBBR", destination: "SBRF" } }).alerts, ["GO_AROUND"]);
});

test("o voo continua marcado como arremetida no circuito e volta ao normal ao pousar", () => {
  assert.equal(run(fly(GO_AROUND)).last.statusType, "GO_AROUND");
  assert.equal(run(fly([...GO_AROUND, { sec: 40, ground: true }])).last.statusType, "NORMAL");
});

test("segunda arremetida do mesmo avião também alerta", () => {
  const { tracker } = run(fly(GO_AROUND));
  let now = T0 + 900_000;
  tracker.now = () => now;
  const again = [];
  const points = fly(GO_AROUND);
  for (let t = 0; t < points.length; t += 8) {
    now = T0 + 900_000 + t * 1000;
    tracker.processSnapshot([{ hex: "e491af", flight: "TAM3123", ...points[t] }], (a) => again.push(a.type));
  }
  assert.deepEqual(again, ["GO_AROUND"]);
});

test("recarregar o app entre a aproximação e a subida não perde a arremetida", () => {
  const points = fly(GO_AROUND);
  const { tracker } = run(points.slice(0, 200));
  const saved = JSON.parse(JSON.stringify(tracker.exportState()));
  let now = T0 + 230_000;
  const reopened = new FlightTrackerEngine(() => SETTINGS, { now: () => now });
  reopened.importState(saved);
  const alerts = [];
  for (let t = 230; t < points.length; t += 8) {
    now = T0 + t * 1000;
    reopened.processSnapshot([{ hex: "e491af", flight: "TAM3123", ...points[t] }], (a) => alerts.push(a.type));
  }
  assert.deepEqual(alerts, ["GO_AROUND"]);
  // Recarregar depois do alerta não alerta de novo, e a lista de alertas continua
  const later = new FlightTrackerEngine(() => SETTINGS, { now: () => now });
  later.importState(JSON.parse(JSON.stringify(reopened.exportState())));
  assert.equal(later.activeAlerts.length, 1);
  later.processSnapshot([{ hex: "e491af", flight: "TAM3123", ...points.at(-1) }], () => assert.fail("alerta repetido"));
});

test("estado salvo antigo ou inválido é ignorado", () => {
  const { tracker } = run(fly(GO_AROUND));
  const saved = tracker.exportState();
  const fresh = new FlightTrackerEngine(() => SETTINGS, { now: () => saved.savedAt + 3_600_000 });
  fresh.importState(saved);
  assert.equal(fresh.tracks.size, 0);
  for (const bad of [null, 5, {}, { savedAt: saved.savedAt, tracks: "x" }, { savedAt: saved.savedAt, tracks: [null, {}] }]) {
    tracker.reset();
    tracker.now = () => saved.savedAt;
    tracker.importState(bad);
    assert.equal(tracker.tracks.size, 0);
  }
});

test("pouso normal não alerta", () => {
  const legs = [{ sec: 250, vrate: -900, toGs: 140 }, { sec: 60, ground: true, toGs: 20 }];
  for (const everySec of [8, 30, 60]) assert.deepEqual(run(fly(legs), { everySec }).alerts, []);
});

test("pouso em que a fonte não marca 'no solo' não alerta", () => {
  const landing = fly([{ sec: 250, vrate: -900, toGs: 140 }]);
  const end = landing.at(-1);
  const roll = Array.from({ length: 120 }, (_, i) => ({ ...end, alt_baro: i < 30 ? 0 : 4300, gs: Math.max(10, 130 - i * 3), baro_rate: 0 }));
  assert.deepEqual(run([...landing, ...roll]).alerts, []);
});

test("decolagem não alerta", () => {
  const legs = [{ sec: 30, ground: true, toGs: 150 }, { sec: 200, vrate: 2200, toGs: 250 }];
  for (const ground of [true, false]) {
    const points = fly(legs, { distNM: 1, alt: 3500, gs: 5 }).slice(ground ? 0 : 30);
    assert.deepEqual(run(points, { ac: { origin: null, destination: null } }).alerts, []);
  }
});

test("perna do vento em altitude constante não alerta", () => {
  const legs = [{ sec: 120, vrate: -900, toGs: 220 }, { sec: 200, toGs: 220 }];
  assert.deepEqual(run(fly(legs, { distNM: 18, alt: 7600, gs: 230, track: 299 })).alerts, []);
});

test("limpar o histórico não faz a mesma arremetida alertar de novo", () => {
  const points = fly(GO_AROUND);
  const { tracker } = run(points);
  tracker.clearAlerts();
  const { alerts } = run(points.slice(-8), { engine: tracker });
  assert.deepEqual(alerts, []);
});
