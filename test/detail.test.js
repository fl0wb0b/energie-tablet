'use strict';
// Detailansichten im Stand (src/detail.js über stand.baue): je Ansicht die Werte; was es nicht gibt, ist null.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stand = require('../src/stand.js');
const tageszaehler = require('../src/tageszaehler.js');
const detail = require('../src/detail.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const JETZT = vorlage('zeit.json').evcc_abend_ms;
const wpapp = vorlage('wpapp.json');
const kopie = (o) => JSON.parse(JSON.stringify(o));
const lp = (a, titel) => a.loadpoints.find((l) => l.title === titel);
const S = (ms) => Math.floor(ms / 1000); // Unix-Sekunden wie über MQTT

// evcc zur Mittagszeit, um erdachte Werte für die Detailansichten ergänzt
function evcc() {
  const a = vorlage('evcc_mittag.json');
  Object.assign(lp(a, 'EV Charger'), {
    sessionEnergy: 6400, sessionPrice: 0.58, sessionSolarPercentage: 86, vehicleOdometer: 48213.4, mode: 'pv', todayEnergy: 9100,
    planProjectedStart: S(JETZT + 3 * 3600e3), planProjectedEnd: S(JETZT + 4 * 3600e3),
  });
  Object.assign(lp(a, 'Garage'), { mode: 'off', sessionEnergy: 0, todayEnergy: 0 });
  Object.assign(lp(a, 'BWWP'), { chargePower: 300 });
  a.homePower = 600; // + Warmwasser 300 = Haus 900 wie im Ring
  a.vehicles = { 'db:1': { title: 'Model 3', limitSoc: 80 }, 'db:2': { title: 'Model Y', limitSoc: 90 } };
  a.grid.currents = [4.12, 3.2, -0.86];
  a.greenShareHome = 0.734;
  a.forecast.solar.today = { energy: 18400 };
  a.forecast.solar.tomorrow = { energy: 9200 };
  return a;
}
const WP = { Main_Outlet_Temp: 34.5, Main_Inlet_Temp: 29.5, Outside_Temp: 0.5, Compressor_Freq: 38, DHW_Temp: 47.5, Defrosting_State: 0,
  ThreeWay_Valve_State: 0, Heatpump_State: 1, Operating_Mode_State: 0, cop: 3.8 };
const tb = () => {
  const a = vorlage('teslable_status.json');
  a.response.response.vehicles[0].charge_state.updated_at = new Date(JETZT - 60000).toISOString();
  return a;
};
const eingabe = (ueber = {}) => ({
  roh: { evcc: evcc(), wpapp, teslable: tb(), wp: { ...WP } },
  zeiten: { evcc: JETZT, wpapp: JETZT, teslable: JETZT, wp: JETZT - 5000 },
  jetzt: JETZT,
  E,
  ...ueber,
});

test('Stand hat detail mit allen sieben Ansichten; keine Kennungen, keine Adressen', () => {
  const s = stand.baue(eingabe());
  assert.deepEqual(Object.keys(s).sort(), ['autos', 'bewegung', 'detail', 'meldungen', 'plan', 'preis_ct', 'ringe', 't', 'temperaturen', 'wetter']);
  assert.deepEqual(Object.keys(s.detail), ['autos', 'speicher', 'wp', 'pv', 'netz', 'wallbox', 'haus']);
  assert.deepEqual(Object.keys(s.detail.autos), ['Model 3', 'Model Y']);
  const t = JSON.stringify(s.detail);
  assert.ok(!/TESTVIN|XXX|vin|db:\d|192\.0\.2|http|limitSoc|mode"/i.test(t), t);
});

test('Auto angesteckt: Zustand lädt, Leistung, Ziel, Plan, diese Ladung, Kilometerstand, Zeit des Standes', () => {
  const a = stand.baue(eingabe()).detail.autos['Model 3'];
  assert.equal(a.zustand, 'lädt');
  assert.equal(a.angesteckt, true);
  assert.equal(a.soc, 34); // frischer Stand von TeslaBtle (Rang 1)
  assert.equal(a.laedt, true);
  assert.equal(a.alt, false);
  assert.equal(a.stand_t, JETZT - 60000);
  assert.equal(a.leistung_w, 2300);
  assert.equal(a.ziel, 80);
  assert.equal(a.plan_start, S(JETZT + 3 * 3600e3) * 1000);
  assert.equal(a.plan_ende, S(JETZT + 4 * 3600e3) * 1000);
  assert.deepEqual(a.ladung, { wh: 6400, eur: 0.58, sonne: 86 });
  assert.equal(a.km_stand, 48213);
});

test('Auto: Ladeplan aus effectivePlanTime, wenn kein projizierter Plan; Zeiten als Text; Nullzeit gilt nicht', () => {
  const e = eingabe();
  const l = lp(e.roh.evcc, 'EV Charger');
  delete l.planProjectedStart; delete l.planProjectedEnd;
  let a = stand.baue(e).detail.autos['Model 3'];
  assert.equal(a.plan_start, null);
  assert.equal(a.plan_ende, Date.parse('2026-11-30T05:00:00+01:00'));
  l.planProjectedStart = '2026-11-30T04:15:00+01:00'; l.planProjectedEnd = '2026-11-30T04:30:00+01:00';
  a = stand.baue(e).detail.autos['Model 3'];
  assert.equal(a.plan_start, Date.parse('2026-11-30T04:15:00+01:00'));
  l.planProjectedStart = '0001-01-01T00:00:00Z'; l.planProjectedEnd = null; l.effectivePlanTime = '0001-01-01T00:00:00Z';
  a = stand.baue(e).detail.autos['Model 3'];
  assert.equal(a.plan_start, null); assert.equal(a.plan_ende, null);
});

test('Auto nicht angesteckt: Ziel aus vehicles, keine Ladung, Zustand schläft/wach aus TeslaBtle', () => {
  const s = stand.baue(eingabe());
  const y = s.detail.autos['Model Y'];
  assert.equal(y.angesteckt, false);
  assert.equal(y.zustand, 'schläft');
  assert.equal(y.ziel, 90);
  assert.equal(y.ladung, null);
  assert.equal(y.leistung_w, null);
  assert.equal(y.plan_start, null); assert.equal(y.plan_ende, null);
  assert.equal(y.km_stand, null);
  assert.equal(y.alt, true);
  assert.equal(y.stand_t, Date.parse('2026-11-26T22:24:01.285+01:00'));
  const e = eingabe();
  e.roh.teslable.response.response.vehicles[1].sleep_status = 'awake';
  assert.equal(stand.baue(e).detail.autos['Model Y'].zustand, 'wach');
  e.zeiten.teslable = null; // TeslaBtle weg: Zustand unbekannt
  assert.equal(stand.baue(e).detail.autos['Model Y'].zustand, null);
  // angesteckt, lädt aber nicht
  const f = eingabe();
  Object.assign(lp(f.roh.evcc, 'EV Charger'), { chargePower: 0, charging: false });
  assert.equal(stand.baue(f).detail.autos['Model 3'].zustand, 'angesteckt');
  assert.equal(stand.baue(f).detail.autos['Model 3'].leistung_w, 0);
});

test('Auto: Rang 2 (evcc) hat die Zeit von evcc als Stand', () => {
  const e = eingabe();
  e.zeiten.teslable = null;
  e.zeiten.evcc = JETZT - 4000;
  const a = stand.baue(e).detail.autos['Model 3'];
  assert.equal(a.soc, 52);
  assert.equal(a.stand_t, JETZT - 4000);
});

test('Speicher: Inhalt aus Kapazität, Verlauf, höchster und tiefster Stand aus dem Plan, Tageszähler', () => {
  const s = stand.baue(eingabe());
  const sp = s.detail.speicher;
  assert.equal(sp.soc, 68); assert.equal(sp.w, -1900); assert.equal(sp.kap_kwh, 45);
  assert.equal(sp.inhalt_kwh, 30.6);
  assert.deepEqual(sp.verlauf, s.plan.soc);
  const werte = s.plan.soc.map((p) => p[1]);
  assert.equal(sp.hoch.soc, Math.max(...werte));
  assert.equal(sp.tief.soc, Math.min(...werte));
  assert.equal(s.plan.soc.find((p) => p[1] === sp.tief.soc)[0], sp.tief.h);
  assert.equal(sp.heute_geladen_wh, null, 'ohne Zähler null');
  // ohne Plan: kein Verlauf, kein höchster/tiefster
  const e = eingabe(); delete e.roh.evcc.evopt;
  const o = stand.baue(e).detail.speicher;
  assert.equal(o.verlauf, null); assert.equal(o.hoch, null); assert.equal(o.tief, null);
  assert.equal(o.soc, 68);
});

test('Tageszähler über stand.baue: jeder Lauf zählt, Werte landen in Speicher, PV, Netz, Haus', () => {
  const z = tageszaehler.erstelle({ ordner: null, jetzt: JETZT });
  stand.baue({ ...eingabe(), zaehler: z, jetzt: JETZT });
  const s = stand.baue({ ...eingabe(), zaehler: z, jetzt: JETZT + 36000, zeiten: { evcc: JETZT + 36000, wpapp: JETZT, teslable: JETZT, wp: JETZT } });
  assert.equal(s.detail.speicher.heute_geladen_wh, 19); // 1900 W × 36 s
  assert.equal(s.detail.speicher.heute_entladen_wh, 0);
  assert.equal(s.detail.pv.heute_wh, 62);
  assert.equal(s.detail.haus.heute_wh, 43, 'Haus 900 + Wärmepumpe 1100 + Wallbox 2300 W × 36 s');
  assert.equal(s.detail.netz.heute_bezug_wh, 0);
  assert.equal(s.detail.speicher.seit, JETZT);
  // evcc veraltet: nichts gezählt
  const alt = stand.baue({ ...eingabe(), zaehler: z, jetzt: JETZT + 50000, zeiten: { evcc: JETZT, wpapp: JETZT, teslable: JETZT, wp: JETZT } });
  assert.equal(alt.detail.pv.heute_wh, 62);
});

test('Wärmepumpe: Werte, Wärme = Strom × Arbeitszahl nur mit laufendem Verdichter, Betriebsart', () => {
  const w = stand.baue(eingabe()).detail.wp;
  assert.deepEqual(w, { w: 1100, waerme_w: 4180, cop: 3.8, vorlauf: 34.5, ruecklauf: 29.5, aussen: 0.5, verdichter_hz: 38, warmwasser: 47.5,
    abtauen: false, betriebsart: 'Heizen', alt: false });
  const art = (x) => { const e = eingabe(); Object.assign(e.roh.wp, x); return stand.baue(e).detail.wp; };
  assert.equal(art({ Heatpump_State: 0, Defrosting_State: 1 }).betriebsart, 'Aus');
  assert.equal(art({ Defrosting_State: 1, ThreeWay_Valve_State: 1 }).betriebsart, 'Abtauen');
  assert.equal(art({ Defrosting_State: 1 }).abtauen, true);
  assert.equal(art({ ThreeWay_Valve_State: 1 }).betriebsart, 'Warmwasser');
  assert.equal(art({ Operating_Mode_State: 1 }).betriebsart, 'Kühlen');
  const bereit = art({ Compressor_Freq: 0 });
  assert.equal(bereit.betriebsart, 'Bereit');
  assert.equal(bereit.waerme_w, null, 'Verdichter steht: keine Wärme');
  assert.equal(art({ cop: null }).waerme_w, null);
});

test('Wärmepumpe: 660 s ohne Nachricht → alt; ohne mqtt alles null', () => {
  const e = eingabe(); e.zeiten.wp = JETZT - 660000;
  assert.equal(stand.baue(e).detail.wp.alt, false, 'genau 660 s gilt noch');
  e.zeiten.wp = JETZT - 660001;
  const w = stand.baue(e).detail.wp;
  assert.equal(w.alt, true); assert.equal(w.vorlauf, 34.5);
  assert.equal(w.waerme_w, null, 'alte Werte: keine Wärmeleistung');
  const ohne = eingabe(); ohne.roh.wp = null; ohne.zeiten.wp = null;
  const o = stand.baue(ohne).detail.wp;
  for (const k of ['cop', 'vorlauf', 'ruecklauf', 'aussen', 'verdichter_hz', 'warmwasser', 'abtauen', 'betriebsart', 'waerme_w']) assert.equal(o[k], null, k);
  assert.equal(o.w, 1100, 'elektrische Leistung wie der Ring');
  assert.equal(o.alt, false);
});

test('PV: Leistung, erwartet heute und morgen, Verlauf der nächsten 30 Stunden', () => {
  const p = stand.baue(eingabe()).detail.pv;
  assert.equal(p.w, 6200);
  assert.equal(p.erwartet_heute_wh, 18400);
  assert.equal(p.erwartet_morgen_wh, 9200);
  assert.ok(Array.isArray(p.verlauf) && p.verlauf.length > 10);
  assert.ok(p.verlauf.every(([h, w]) => h >= 0 && h <= 30 && typeof w === 'number'));
  assert.equal(p.heute_wh, null);
  const e = eingabe(); delete e.roh.evcc.forecast;
  const o = stand.baue(e).detail.pv;
  assert.equal(o.verlauf, null); assert.equal(o.erwartet_heute_wh, null);
});

test('Netz: Preis jetzt, Preise der nächsten 24 Stunden mit günstigster und teuerster Zeit, Ströme', () => {
  const n = stand.baue(eingabe()).detail.netz;
  assert.equal(n.w, 0);
  assert.equal(n.preis_ct, 31.8);
  assert.ok(n.preise.length > 0);
  assert.ok(n.preise.every(([v, b]) => v >= 0 && b <= 24 && b > v));
  const preise = n.preise.map((p) => p[2]);
  assert.equal(n.guenstig.ct, Math.min(...preise));
  assert.equal(n.teuer.ct, Math.max(...preise));
  assert.equal(n.preise.find((p) => p[2] === n.guenstig.ct)[0], n.guenstig.h);
  assert.deepEqual(n.stroeme, [4.1, 3.2, -0.9]);
  const e = eingabe(); delete e.roh.evcc.grid.currents; delete e.roh.evcc.forecast.grid;
  const o = stand.baue(e).detail.netz;
  assert.equal(o.stroeme, null); assert.equal(o.preise, null); assert.equal(o.guenstig, null); assert.equal(o.teuer, null);
});

test('Wallbox: je Ladepunkt aus der Konfiguration Name, Zustand, Auto, Leistung, Modus, Ladung, heute', () => {
  const w = stand.baue(eingabe()).detail.wallbox;
  assert.deepEqual(w, [
    { name: 'EV Charger', zustand: 'lädt', auto: 'Model 3', w: 2300, modus: 'Sonne', ladung_wh: 6400, heute_wh: 9100 },
    { name: 'Garage', zustand: 'frei', auto: null, w: 0, modus: 'aus', ladung_wh: 0, heute_wh: 0 },
  ]);
  const modus = (m) => { const e = eingabe(); lp(e.roh.evcc, 'Garage').mode = m; return stand.baue(e).detail.wallbox[1].modus; };
  assert.equal(modus('minpv'), 'Min + Sonne'); assert.equal(modus('now'), 'schnell'); assert.equal(modus('smart'), 'smart'); assert.equal(modus(undefined), null);
  const e = eingabe(); Object.assign(lp(e.roh.evcc, 'Garage'), { connected: true, vehicleTitle: 'Model Y' });
  assert.equal(stand.baue(e).detail.wallbox[1].zustand, 'angesteckt');
  assert.equal(stand.baue(e).detail.wallbox[1].auto, 'Model Y');
  const f = eingabe(); f.roh.evcc.loadpoints = f.roh.evcc.loadpoints.filter((l) => l.title !== 'Garage');
  assert.deepEqual(stand.baue(f).detail.wallbox[1], { name: 'Garage', zustand: null, auto: null, w: null, modus: null, ladung_wh: null, heute_wh: null });
});

test('Haus: Verbrauch wie der Ring, Aufteilung mit Warmwasser, Sonnenanteil', () => {
  const h = stand.baue(eingabe()).detail.haus;
  assert.deepEqual(h, { w: 900, wp_w: 1100, warmwasser_w: 300, wallbox_w: 2300, uebrig_w: 600, sonne_anteil: 0.73, heute_wh: null, seit: null });
  const ohneWw = stand.baue(eingabe({ E: { ...E, ladepunkte: { wp: E.ladepunkte.wp, wallbox: E.ladepunkte.wallbox } } })).detail.haus;
  assert.equal(ohneWw.warmwasser_w, null);
  assert.equal(ohneWw.uebrig_w, 900);
});

test('evcc veraltet: alle Werte aus evcc null, Aufbau bleibt', () => {
  const s = stand.baue(eingabe({ zeiten: { evcc: JETZT - 31000, wpapp: JETZT, teslable: JETZT, wp: JETZT } }));
  const d = s.detail;
  assert.equal(d.speicher.soc, null); assert.equal(d.speicher.verlauf, null);
  assert.equal(d.pv.w, null); assert.equal(d.pv.verlauf, null);
  assert.equal(d.netz.preis_ct, null); assert.equal(d.netz.stroeme, null);
  assert.equal(d.haus.w, null); assert.equal(d.haus.sonne_anteil, null);
  assert.equal(d.wallbox.length, 2); assert.equal(d.wallbox[0].w, null); assert.equal(d.wallbox[0].name, 'EV Charger');
  assert.equal(d.autos['Model 3'].angesteckt, null, 'ohne evcc unbekannt');
  assert.equal(d.autos['Model 3'].ziel, null);
  assert.equal(d.wp.vorlauf, 34.5, 'Wärmepumpe kommt nicht von evcc');
  assert.equal(d.wp.waerme_w, null, 'ohne elektrische Leistung keine Wärme');
});

test('Wirft detail.baue, antwortet stand.baue trotzdem: Block detail gleicher Form mit lauter null', () => {
  const normal = stand.baue(eingabe()).detail;
  const orig = detail.baue;
  detail.baue = () => { throw new Error('Probe'); };
  let d;
  try { d = stand.baue(eingabe()); } finally { detail.baue = orig; }
  assert.deepEqual(Object.keys(d.detail), Object.keys(normal));
  assert.deepEqual(Object.keys(d.detail.autos), Object.keys(normal.autos));
  assert.deepEqual(Object.keys(d.detail.autos['Model 3']), Object.keys(normal.autos['Model 3']));
  for (const k of ['speicher', 'wp', 'pv', 'netz', 'haus']) {
    assert.deepEqual(Object.keys(d.detail[k]), Object.keys(normal[k]), k);
    assert.ok(Object.values(d.detail[k]).every((x) => x === null), `${k} lauter null`);
  }
  assert.ok(Object.values(d.detail.autos['Model 3']).every((x) => x === null));
  assert.deepEqual(d.detail.wallbox.map((x) => x.name), normal.wallbox.map((x) => x.name));
  assert.ok(d.detail.wallbox.every((x) => Object.entries(x).every(([k, v]) => k === 'name' || v === null)));
  assert.equal(d.ringe.pv.w, 6200, 'der übrige Stand bleibt');
});
