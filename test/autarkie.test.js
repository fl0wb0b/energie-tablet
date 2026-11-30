'use strict';
// Autarkie im Stand: autarkie_heute für die Fußzeile, detail.optimizer.autarkie {heute, monat, jahr, plan} und netz_monat;
// die „heute“-Werte der Ansichten aus dem Verlauf von evcc, ohne ihn Rückfall auf den eigenen Tageszähler.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stand = require('../src/stand.js');
const verlauf = require('../src/quellen/evccverlauf.js');
const { JETZT, plan, abend } = require('./hilfen_optimizer.js');

const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const evcc = () => { const a = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'evcc_mittag.json'), 'utf8')); a.evopt = plan(abend()).evopt; return a; };
const fluss = (from, to, energy) => ({ from, to, energy });
const HEUTE = verlauf.lese({ flows: [fluss('pv', 'home', 6), fluss('pv', 'grid', 3), fluss('pv', 'battery', 4), fluss('battery', 'home', 2), fluss('grid', 'home', 2), fluss('grid', 'loadpoint', 1)],
  cost: { import: 0.9, export: 0.24 } });
const MONAT = verlauf.lese({ flows: [fluss('pv', 'home', 100), fluss('grid', 'home', 300), fluss('grid', 'battery', 12)], cost: { import: 98.4, importEnergy: 312 } });
const JAHR = verlauf.lese({ flows: [fluss('pv', 'home', 3000), fluss('grid', 'home', 1000)], cost: {} });
const tag = { pv_wh: 999, verbrauch_wh: 888, akku_geladen_wh: 777, akku_entladen_wh: 666, netz_bezug_wh: 555, netz_eingespeist_wh: 444, seit: JETZT - 3600000 };
const zaehler = { lauf() {}, stand: () => ({ ...tag }) };
const baue = (v, ueber = {}) => stand.baue({ roh: { evcc: evcc(), verlauf: v }, zeiten: { evcc: JETZT }, jetzt: JETZT, E, zaehler, ...ueber });

test('Autarkie heute, Monat, Jahr aus dem Verlauf; erwartet laut Plan aus dem Optimizer; Netz diesen Monat', () => {
  const s = baue({ heute: HEUTE, monat: MONAT, jahr: JAHR });
  assert.equal(s.autarkie_heute, HEUTE.autarkie);
  assert.equal(HEUTE.autarkie, Math.round((1 - 3 / 11) * 10000) / 10000);
  const o = s.detail.optimizer;
  assert.equal(o.autarkie.heute, HEUTE.autarkie);
  // Monat: gesamter Bezug aus cost.importEnergy (312 kWh, darin 12 kWh fürs Laden des Akkus) / 400 kWh Verbrauch
  assert.equal(o.autarkie.monat, 0.22);
  assert.equal(o.autarkie.jahr, 0.75);
  // Plan: 1 − Netzbezug / (Verbrauch + Ladeenergie der Autos) = 1 − 21 / (12,8 + 11)
  assert.equal(o.autarkie.plan, Math.round((1 - 21 / 23.8) * 1000) / 1000);
  assert.deepEqual(o.netz_monat, { bezug_kwh: 312, kosten_eur: 98.4 });
  // anderer Plan: weniger Bezug
  const wenig = abend().map((x) => { const y = [...x]; y[3] = Math.round(y[3] / 10); return y; });
  const s2 = stand.baue({ roh: { evcc: { ...evcc(), evopt: plan(wenig).evopt }, verlauf: { heute: HEUTE, monat: null, jahr: null } }, zeiten: { evcc: JETZT }, jetzt: JETZT, E });
  assert.equal(s2.detail.optimizer.autarkie.plan, Math.round((1 - 2.1 / 23.8) * 1000) / 1000);
  // ohne Auto im Plan: nur der Verbrauch (21 / 12,8 → über 1: auf 0 begrenzt)
  const ohneAuto = stand.baue({ roh: { evcc: { ...evcc(), evopt: plan(abend(), { ohneAuto: true }).evopt } }, zeiten: { evcc: JETZT }, jetzt: JETZT, E });
  assert.equal(ohneAuto.detail.optimizer.autarkie.plan, 0);
  assert.deepEqual(s2.detail.optimizer.netz_monat, { bezug_kwh: null, kosten_eur: null });
});

test('Ohne gültigen Plan bleibt die Autarkie (ruhige Fassung), plan ist null; ohne Verlauf alles null', () => {
  const s = stand.baue({ roh: { evcc: { ...evcc(), evopt: plan(abend(), { status: 'Infeasible' }).evopt }, verlauf: { heute: HEUTE, monat: MONAT, jahr: JAHR } }, zeiten: { evcc: JETZT }, jetzt: JETZT, E });
  assert.equal(s.detail.optimizer.gueltig, false);
  assert.equal(s.detail.optimizer.autarkie.heute, HEUTE.autarkie);
  assert.equal(s.detail.optimizer.autarkie.plan, null);
  // evcc still: Autarkie aus dem Verlauf bleibt trotzdem
  const still = stand.baue({ roh: { evcc: evcc(), verlauf: { heute: HEUTE, monat: null, jahr: null } }, zeiten: { evcc: JETZT - 60000 }, jetzt: JETZT, E });
  assert.equal(still.detail.optimizer.autarkie.heute, HEUTE.autarkie);
  assert.equal(still.autarkie_heute, HEUTE.autarkie);
  const ohne = baue(undefined);
  assert.equal(ohne.autarkie_heute, null);
  assert.deepEqual(ohne.detail.optimizer.autarkie, { heute: null, monat: null, jahr: null, plan: Math.round((1 - 21 / 23.8) * 1000) / 1000 });
});

test('„heute“ der Ansichten aus dem Verlauf (immer „heute“, nie „seit …“); ohne Verlauf der eigene Tageszähler', () => {
  const d = baue({ heute: HEUTE, monat: null, jahr: null }).detail;
  assert.deepEqual([d.pv.heute_wh, d.pv.seit], [13000, null]);
  assert.deepEqual([d.haus.heute_wh, d.haus.seit], [11000, null]);
  assert.deepEqual([d.speicher.heute_geladen_wh, d.speicher.heute_entladen_wh, d.speicher.seit], [4000, 2000, null]);
  assert.deepEqual([d.netz.heute_bezug_wh, d.netz.heute_eingespeist_wh, d.netz.seit], [3000, 3000, null]);
  const r = baue({ heute: null, monat: MONAT, jahr: null }).detail;
  assert.deepEqual([r.pv.heute_wh, r.haus.heute_wh, r.speicher.heute_geladen_wh, r.netz.heute_bezug_wh, r.pv.seit], [999, 888, 777, 555, JETZT - 3600000]);
  // kaputter Verlauf im Rohstand: kein Wurf, Rückfall
  const k = baue({ heute: 'x', monat: 5, jahr: null });
  assert.equal(k.autarkie_heute, null);
  assert.equal(k.detail.pv.heute_wh, 999);
});
