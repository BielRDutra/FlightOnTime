import assert from "node:assert/strict";
import test from "node:test";

import { WidgetPublisher } from "../../public/js/services/widget-publisher.js";

const alert = (n) => ({ id: n, hex: "x", type: "GO_AROUND", callsign: `TAM${n}`, summary: "arremeteu", ts: n });
const METAR = { icaoId: "SBBR", rawOb: "METAR SBBR 230800Z VRB01KT CAVOK 21/17 Q1018", visib: "6+", obsTime: 5 };

test("no navegador não faz nada", () => {
  new WidgetPublisher().publish([alert(1)], METAR);
});

test("envia aos widgets só o necessário e sem repetir à toa", (t) => {
  const sent = [];
  globalThis.window = { AndroidBridge: { updateWidgets: (json) => sent.push(JSON.parse(json)) } };
  t.after(() => { delete globalThis.window; });
  let now = 1_000_000;
  const publisher = new WidgetPublisher({ now: () => now });

  publisher.publish([1, 2, 3, 4, 5, 6, 7].map(alert), METAR);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].icao, "SBBR");
  assert.equal(sent[0].alerts.length, 5);
  assert.deepEqual(sent[0].alerts[0], { type: "GO_AROUND", callsign: "TAM1", summary: "arremeteu", ts: 1 });
  assert.deepEqual(sent[0].metar, { icaoId: "SBBR", rawOb: METAR.rawOb, visib: "6+", wgst: "", obsTime: 5 });

  now += 8_000;
  publisher.publish([1, 2, 3, 4, 5, 6, 7].map(alert), METAR);
  assert.equal(sent.length, 1, "leitura igual não reenvia");
  publisher.publish([], null);
  assert.equal(sent.length, 2, "mudança envia na hora");
  assert.equal(sent[1].metar, null);
  now += 60_000;
  publisher.publish([], null);
  assert.equal(sent.length, 3, "sem mudança, renova a hora a cada minuto");
});
