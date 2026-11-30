'use strict';
// Optimizer von evcc (detail.optimizer, src/optimizer.js): Zeitachse ab jetzt, Summen mit ungleichen Schrittlängen, Einheiten
// der Preise, Akku, Autos, Ereignisse, kein Plan, absurde Werte und Längen. Alle Pläne erdacht.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const optimizer = require('../src/optimizer.js');

const { H, JETZT, plan, abend } = require('./hilfen_optimizer.js');

test('Summen mit ungleichen Schrittlängen: Leistung × Schrittlänge (× Preis), angebrochener Schritt anteilig', () => {
  const o = optimizer.baue(plan(abend()), JETZT, ['Model 3']);
  assert.equal(o.gueltig, true);
  assert.equal(o.grund, null);
  const k = o.kennzahlen;
  // PV: 500 + 1500 + 4000 + 4000 Wh = 10 kWh
  assert.equal(k.pv_kwh, 10);
  // Verbrauch: 8 × 800 + 24 × 0,25 × 600 + 700 × 4 = 6400 + 3600 + 2800 Wh = 12,8 kWh
  assert.equal(k.verbrauch_kwh, 12.8);
  // Bezug: 800 + 800 + 11800 + 3800 + 24 × 150 + 200 = 21000 Wh
  assert.equal(k.bezug_kwh, 21);
  // Kosten: 800 × 0,00025 + 800 × 0,00022 + 11800 × 0,0002 + 3800 × 0,00018 + 3600 × 0,0002 + 200 × 0,00025
  assert.equal(k.kosten_eur, Math.round((0.2 + 0.176 + 2.36 + 0.684 + 0.72 + 0.05) * 100) / 100);
  assert.equal(k.einspeisung_kwh, 4);
  assert.equal(k.erloes_eur, Math.round(4000 * 0.00008 * 100) / 100);
  // Ladeenergie der Autos über dieselbe Zeitspanne (im Netzbezug enthalten, im Verbrauch gt nicht): 11000 W × 1 h
  assert.equal(k.autos_laden_kwh, 11);
  assert.equal(optimizer.baue(plan(abend(), { ohneAuto: true }), JETZT, []).kennzahlen.autos_laden_kwh, null, 'ohne Auto im Plan: null');
  // eine halbe Stunde später: der erste Schritt zählt nur noch zur Hälfte
  const p = optimizer.baue(plan(abend()), JETZT + H / 2, ['Model 3']);
  assert.equal(p.kennzahlen.verbrauch_kwh, 12.4);
  assert.equal(p.reihen.h[0], 0);
  assert.equal(p.reihen.d[0], 0.5);
  assert.equal(p.reihen.h[1], 0.5);
});

test('Zeitachse ab jetzt: vergangene Schritte weg, Stunden ab jetzt, Preis in ct/kWh, Akku und Auto in Prozent', () => {
  const p = plan(abend().slice(8)); // beginnt mit 15-Minuten-Schritten
  const o = optimizer.baue(p, JETZT + 31 * 60000, ['Model 3']);
  const r = o.reihen;
  assert.equal(r.h.length, abend().length - 8 - 2, 'zwei Schritte vorbei');
  assert.equal(r.h[0], 0);
  assert.equal(r.d[0], Math.round(14 / 60 * 1000) / 1000);
  assert.equal(r.h[1], Math.round(14 / 60 * 1000) / 1000);
  assert.equal(r.preis_ct[0], 20);
  assert.equal(r.akku_pct[0], 50);
  assert.equal(o.autos[0].soc_pct[0], 68.3);
  assert.equal(o.autos[0].name, 'Model 3');
  assert.equal(o.ende_h, Math.round((6 + 4 - 31 / 60) * 1000) / 1000);
  assert.deepEqual(Object.keys(r).sort(), ['akku_pct', 'bezug', 'd', 'einspeisung', 'h', 'preis_ct', 'pv', 'verbrauch']);
  for (const k of Object.keys(r)) assert.equal(r[k].length, r.h.length, k);
});

test('Einheiten der Preise: p_N in €/Wh (wie bei evcc gemessen) und, falls einmal in €/kWh geliefert, ebenso richtig', () => {
  const wh = optimizer.baue(plan(abend()), JETZT, []);
  const kwhPlan = plan(abend());
  const ts = kwhPlan.evopt.req.time_series;
  ts.p_N = ts.p_N.map((x) => x * 1000); ts.p_E = ts.p_E.map((x) => x * 1000);
  const kwh = optimizer.baue(kwhPlan, JETZT, []);
  assert.deepEqual(kwh.reihen.preis_ct, wh.reihen.preis_ct);
  assert.equal(kwh.kennzahlen.kosten_eur, wh.kennzahlen.kosten_eur);
  assert.equal(kwh.kennzahlen.erloes_eur, wh.kennzahlen.erloes_eur);
  assert.equal(wh.reihen.preis_ct[0], 30, '0,0003 €/Wh = 30 ct/kWh');
});

test('Hausakku: tiefster und höchster Stand mit Zeit; Laden aus dem Netz; Auto: Ladefenster und Ziel', () => {
  const o = optimizer.baue(plan(abend()), JETZT, ['Model 3']);
  assert.deepEqual(o.akku.tief, { h: 3, pct: 20 });
  assert.deepEqual(o.akku.hoch, { h: 0, pct: 80 });
  assert.deepEqual(o.akku.netzladung, [[7, 8]]);
  assert.deepEqual(o.autos[0].ladefenster, [[6, 7]]);
  assert.deepEqual(o.autos[0].ziele, [{ t: JETZT + 10 * H, soc: 80 }]);
  // Laden aus PV-Überschuss ist kein Laden aus dem Netz
  assert.ok(o.akku.netzladung.every(([v]) => v < 9));
});

test('Ereignisse: höchstens fünf, zeitlich geordnet, kurze Sätze', () => {
  const o = optimizer.baue(plan(abend()), JETZT, ['Model 3']);
  assert.deepEqual(o.ereignisse.map((e) => [e.zeit, e.satz]), [
    ['22:00', 'Akku bei 20 %'],
    ['Mo 01:00', 'Model 3 lädt bis 02:00'],
    ['Mo 02:00', 'Akku lädt aus dem Netz'],
    ['Mo 10:00', 'Sonne deckt den Verbrauch'],
    ['Mo 11:00', 'Einspeisung beginnt'],
  ]);
  for (let i = 1; i < o.ereignisse.length; i++) assert.ok(o.ereignisse[i].t >= o.ereignisse[i - 1].t);
  // ohne Auto und ohne Netzladung: nur, was wirklich passiert
  const s = abend().map((x) => { const y = [...x]; y[8] = Math.min(y[8], Math.max(0, y[1] - y[2])); return y; });
  const ohne = optimizer.baue(plan(s, { ohneAuto: true }), JETZT, []);
  assert.deepEqual(ohne.ereignisse.map((e) => e.satz), ['Akku bei 20 %', 'Sonne deckt den Verbrauch', 'Einspeisung beginnt']);
  // Akku sinkt kaum (unter 5 Punkte): kein Ereignis „Akku bei …“
  const flach = abend().map((x) => { const y = [...x]; y[7] = 5000; return y; });
  assert.ok(!optimizer.baue(plan(flach), JETZT, []).ereignisse.some((e) => /^Akku bei/.test(e.satz)));
  // Sonne deckt schon jetzt: kein Ereignis dafür; Einspeisung läuft schon: auch nicht
  const mittag = abend().slice(-2);
  const m = optimizer.baue(plan(mittag, { ohneAuto: true }), JETZT, []);
  assert.deepEqual(m.ereignisse, []);
  // mehr als fünf mögliche Ereignisse: die fünf frühesten
  const viel = [...abend(), ...abend()];
  assert.equal(optimizer.baue(plan(viel), JETZT, ['Model 3']).ereignisse.length, 5);
});

test('Strategie in Worten, Zeit der Berechnung', () => {
  const o = optimizer.baue(plan(abend(), { updated: JETZT - 120000 }), JETZT, []);
  assert.deepEqual(o.strategie, { laden: 'erst laden, dann einspeisen', entladen: 'erst entladen, dann beziehen' });
  assert.equal(o.berechnet, JETZT - 120000);
  const p = plan(abend());
  p.evopt.req.strategy = { charging_strategy: 'neu_und_unbekannt', discharging_strategy: '<b>x</b>' };
  assert.deepEqual(optimizer.baue(p, JETZT, []).strategie, { laden: 'neu_und_unbekannt', entladen: '<b>x</b>' });
  delete p.evopt.req.strategy;
  assert.equal(optimizer.baue(p, JETZT, []).strategie, null);
});

test('Strategie: Text aus evcc nur über eigene Schlüssel der Tabelle, „constructor“ und „__proto__“ bleiben Text; auf 40 Zeichen gekürzt', () => {
  const p = plan(abend());
  p.evopt.req.strategy = { charging_strategy: 'constructor', discharging_strategy: '__proto__' };
  assert.deepEqual(optimizer.baue(p, JETZT, []).strategie, { laden: 'constructor', entladen: '__proto__' });
  p.evopt.req.strategy = { charging_strategy: 'toString', discharging_strategy: 'x'.repeat(60) };
  assert.deepEqual(optimizer.baue(p, JETZT, []).strategie, { laden: 'toString', entladen: 'x'.repeat(40) });
});

test('Kein Plan: Status, Alter über 60 min, Ende vor jetzt, fehlende Daten – mit Grund in einem Satz', () => {
  const kein = (x, jetzt = JETZT) => { const o = optimizer.baue(x, jetzt, []); return [o.gueltig, o.grund, o.reihen, o.kennzahlen]; };
  assert.deepEqual(kein(plan(abend(), { status: 'Infeasible' })), [false, 'evcc meldet kein Ergebnis', null, null]);
  assert.deepEqual(kein(plan(abend()), JETZT + 61 * 60000).slice(0, 2), [false, 'Berechnung älter als eine Stunde']);
  assert.deepEqual(kein(plan(abend(), { start: JETZT - 3 * 86400000 })).slice(0, 2), [false, 'Berechnung älter als eine Stunde']);
  for (const x of [null, {}, { evopt: null }, { evopt: { details: { timestamp: [] } } }, 'x', { result: { evopt: { details: { timestamp: ['kaputt'] } } } }]) {
    assert.deepEqual(kein(x).slice(0, 2), [false, 'evcc meldet kein Ergebnis'], JSON.stringify(x));
  }
  // Zeiten nicht aufsteigend: kein Plan
  const p = plan(abend());
  p.evopt.details.timestamp[3] = p.evopt.details.timestamp[1];
  assert.equal(optimizer.baue(p, JETZT, []).gueltig, false);
  // result-Hülle wie bei /api/state
  assert.equal(optimizer.baue({ result: plan(abend()) }, JETZT, []).gueltig, true);
});

test('Absurde Werte und Längen: verwerfen, nie werfen; höchstens 400 Schritte; lange Listen ohne Math.max(...)', () => {
  const s = abend();
  s[0][1] = -5; s[1][2] = 1e9; s[2][5] = 99; s[3][7] = 1e9; s[4][3] = 'viel';
  const o = optimizer.baue(plan(s), JETZT, []);
  assert.equal(o.gueltig, true);
  assert.equal(o.reihen.pv[0], null);
  assert.equal(o.reihen.verbrauch[1], null);
  assert.equal(o.reihen.preis_ct[2], null);
  assert.equal(o.reihen.akku_pct[3], null);
  assert.equal(o.reihen.bezug[4], null);
  // ungleich lange Listen: fehlende Werte null
  const k = plan(abend());
  k.evopt.req.time_series.ft = [1, 2];
  k.evopt.res.grid_import = 'x';
  const ok = optimizer.baue(k, JETZT, []);
  assert.equal(ok.reihen.pv[5], null);
  assert.ok(ok.reihen.bezug.every((x) => x === null));
  // sehr lang: 300 000 Schritte zu 60 s → höchstens 400
  const lang = [];
  for (let i = 0; i < 300000; i++) lang.push([60, i % 2000, 500, 0, 0, 0.0003, 0.00008, 5000, 0, 1000, 0]);
  const l = optimizer.baue(plan(lang), JETZT, []);
  assert.equal(l.reihen.h.length, 400);
  // kaputte Schrittlänge: aus dem Abstand der Zeiten
  const d = plan(abend());
  d.evopt.req.time_series.dt[0] = -5;
  assert.equal(optimizer.baue(d, JETZT, []).reihen.d[0], 1);
  // Preise fehlen: Kosten und Erlös null (nicht die Energie); PV fehlt: kein Laden aus dem Netz erkannt
  const ohnePreis = plan(abend());
  delete ohnePreis.evopt.req.time_series.p_N; delete ohnePreis.evopt.req.time_series.p_E; delete ohnePreis.evopt.req.time_series.ft;
  const op = optimizer.baue(ohnePreis, JETZT, []);
  assert.deepEqual([op.kennzahlen.kosten_eur, op.kennzahlen.erloes_eur, op.kennzahlen.bezug_kwh], [null, null, 21]);
  assert.deepEqual(op.akku.netzladung, []);
  // Kapazität fehlt: Akku in Prozent nicht berechenbar
  const kp = plan(abend(), { kap: 0 });
  assert.ok(optimizer.baue(kp, JETZT, []).reihen.akku_pct.every((x) => x === null));
  // Fahrgestellnummer im Titel erscheint nie
  const v = plan(abend());
  v.evopt.details.batteryDetails[0].title = 'XXX3TESTVIN123456';
  assert.ok(!JSON.stringify(optimizer.baue(v, JETZT, [])).includes('TESTVIN'));
});
