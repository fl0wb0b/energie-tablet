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

test('Stand hat detail mit allen neun Ansichten; keine Kennungen, keine Adressen', () => {
  const s = stand.baue(eingabe());
  assert.deepEqual(Object.keys(s).sort(), ['abfall', 'autarkie_heute', 'autos', 'bewegung', 'detail', 'geraete', 'meldungen', 'plan', 'preis_ct', 'ringe', 'schalter', 't', 'temperaturen', 'warnungen', 'wetter']);
  assert.deepEqual(Object.keys(s.detail), ['autos', 'speicher', 'wp', 'pv', 'netz', 'wallbox', 'haus', 'wetter', 'optimizer', 'raeume']);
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
    abtauen: false, betriebsart: 'Heizen', alt: false,
    // die Vorlage der WP-App hat keine Anlage: deren Felder sind null
    soll: null, durchfluss: null, leise: null, heizstab: null, stoerung: null, lauf_min: null, starts_heute: null, arbeitszahl_heute: null });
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

// ---------- Ansicht „Wärmepumpe“: Werte der WP-App (Zustand und Tageswerte), nur bei frischem Zustand
const tagText = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const v = (wert) => ({ wert, t: JETZT - 20000 });
const ANLAGE = { soll_vorlauf: v(32), durchfluss_l_min: v(15.94), quiet: v(0), heizstab_intern: v(0), fehler: v('No error'), laufzeit_min: v(127),
  starts_heute: v(22), verdichter_hz: v(38), vorlauf: v(34.5) };
const mitApp = (anlage = ANLAGE, maschine = null, ueber = {}) => {
  const e = eingabe();
  e.roh.wpapp = { api: 1, art: 'zustand', t: JETZT, daten: { ...wpapp, anlage, ...(maschine ? { maschine } : {}) } };
  e.roh.wptage = { tag: tagText(JETZT), json: { daten: { tage: [{ tag: tagText(JETZT - 86400000), el_kwh: 9, th_kwh: 30 }, { tag: tagText(JETZT), el_kwh: 4, th_kwh: 11.62 }] } } };
  e.zeiten.wptage = JETZT - 10000;
  return Object.assign(e, ueber);
};
const APP = ['soll', 'durchfluss', 'leise', 'heizstab', 'stoerung', 'lauf_min', 'starts_heute', 'arbeitszahl_heute'];

test('Wärmepumpe: Werte der WP-App (Soll, Durchfluss, Leisebetrieb, Heizstab, Lauf, Starts, Arbeitszahl heute aus den Tageswerten)', () => {
  const w = stand.baue(mitApp()).detail.wp;
  assert.deepEqual(APP.map((k) => w[k]), [32, 15.9, false, false, null, 127, 22, 2.91]);
  const an = stand.baue(mitApp({ ...ANLAGE, quiet: v(2), heizstab_intern: v(1) })).detail.wp;
  assert.equal(an.leise, true); assert.equal(an.heizstab, true);
  // Arbeitszahl heute erst ab 0,05 kWh Strom, nur für heute, nur mit frischer Antwort
  const e = mitApp(); e.roh.wptage.json.daten.tage[1].el_kwh = 0.05;
  assert.equal(stand.baue(e).detail.wp.arbeitszahl_heute, null);
  const g = mitApp(); g.roh.wptage.tag = tagText(JETZT - 86400000);
  assert.equal(stand.baue(g).detail.wp.arbeitszahl_heute, null, 'Antwort von gestern');
  const a = mitApp(); a.zeiten.wptage = JETZT - 120001;
  assert.equal(stand.baue(a).detail.wp.arbeitszahl_heute, null, 'Antwort älter als 120 s');
  const o = mitApp(); o.roh.wptage = null; o.zeiten.wptage = null;
  assert.equal(stand.baue(o).detail.wp.arbeitszahl_heute, null);
  assert.equal(stand.baue(o).detail.wp.soll, 32, 'ohne Tageswerte bleiben die übrigen Werte');
  // Rohdaten der WP-App stehen nicht im Stand, der Stand behält seine fünfzehn Schlüssel
  const s = stand.baue(mitApp());
  assert.equal(Object.keys(s).length, 15);
  const t = JSON.stringify(s.detail.wp);
  assert.ok(!/No error|wert|"t"|192\.0\.2|http/.test(t), t);
});

test('Wärmepumpe: WP-App nicht frisch (über 120 s) oder ohne Antwort: alle Felder der WP-App null; HeishaMon-Werte bleiben', () => {
  for (const z of [JETZT - 120001, null]) {
    const e = mitApp(); e.zeiten.wpapp = z;
    const w = stand.baue(e).detail.wp;
    for (const k of APP) assert.equal(w[k], null, `${k} bei ${z}`);
    assert.equal(w.vorlauf, 34.5);
  }
  const g = mitApp(); g.zeiten.wpapp = JETZT - 120000;
  assert.equal(stand.baue(g).detail.wp.soll, 32, 'genau 120 s gilt noch');
  const ohne = mitApp(); ohne.roh.wpapp = null;
  assert.equal(stand.baue(ohne).detail.wp.durchfluss, null);
  // fehlende oder unbrauchbare Einträge der Anlage: null
  const leer = stand.baue(mitApp({ soll_vorlauf: { wert: 'x', t: 1 }, quiet: null, fehler: v(null) })).detail.wp;
  assert.deepEqual([leer.soll, leer.durchfluss, leer.leise, leer.stoerung], [null, null, null, null]);
});

test('Wärmepumpe: Störung aus dem Fehlercode (ungleich „No error“) vor der Störung der Maschine, gekürzt', () => {
  const st = (fehler, maschine) => stand.baue(mitApp({ ...ANLAGE, fehler: v(fehler) }, maschine)).detail.wp.stoerung;
  assert.equal(st('No error'), null);
  assert.equal(st('no error '), null);
  assert.equal(st('H23'), 'Störung H23');
  assert.equal(st(' H23 ', { stoerung: 'Vorlauffühler fehlt' }), 'Störung H23', 'der Fehlercode geht vor');
  assert.equal(st('No error', { stoerung: 'Vorlauffühler fehlt' }), 'Vorlauffühler fehlt');
  assert.equal(st('No error', { stoerung: { text: 'Notbremse aktiv', seit: 1 } }), 'Notbremse aktiv');
  assert.equal(st('No error', { stoerung: true }), 'Störung');
  assert.equal(st('No error', { stoerung: null }), null);
  assert.equal(st('No error', { stoerung: '  ' }), null);
  const lang = st('No error', { stoerung: 'Die Maschine meldet eine sehr lange Störung mit vielen Worten' });
  assert.ok(lang.length <= 32 && lang.endsWith('…'), lang);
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
    { name: 'EV Charger', zustand: 'lädt', auto: 'Model 3', w: 2300, modus: 'Sonne', ladung_wh: 6400, heute_wh: 9100, modus_roh: 'pv', ziel: 80, steuerung: null },
    { name: 'Garage', zustand: 'frei', auto: null, w: 0, modus: 'aus', ladung_wh: 0, heute_wh: 0, modus_roh: 'off', ziel: null, steuerung: null },
  ]);
  // modus_roh so, wie evcc ihn meldet; ziel nur mit angestecktem Auto, das einen Ladestand meldet (wirksames Ziel, sonst limitSoc)
  const roh = (m) => { const e = eingabe(); lp(e.roh.evcc, 'Garage').mode = m; return stand.baue(e).detail.wallbox[1].modus_roh; };
  assert.equal(roh('smart'), 'smart'); assert.equal(roh('now'), 'now'); assert.equal(roh(''), null); assert.equal(roh(5), null);
  const ziel = (x) => { const e = eingabe(); Object.assign(lp(e.roh.evcc, 'EV Charger'), x); return stand.baue(e).detail.wallbox[0].ziel; };
  assert.equal(ziel({ effectiveLimitSoc: undefined, limitSoc: 90 }), 90);
  assert.equal(ziel({ effectiveLimitSoc: 0, limitSoc: 0 }), null);
  assert.equal(ziel({ connected: false }), null);
  assert.equal(ziel({ vehicleSoc: undefined }), null);
  // mit quellen.evcc: steuerung mit den Modi; gesperrt, wenn der Ladepunkt nicht eindeutig ist
  const mit = eingabe(); mit.E = { ...mit.E, quellen: { ...(mit.E.quellen || {}), evcc: 'http://127.0.0.1:1' } };
  assert.deepEqual(stand.baue(mit).detail.wallbox[1].steuerung, { modi: ['off', 'pv', 'minpv', 'now', 'smart'], gesperrt: false });
  mit.roh.evcc.loadpoints.push({ ...lp(mit.roh.evcc, 'Garage') });
  assert.deepEqual(stand.baue(mit).detail.wallbox[1].steuerung, { modi: ['off', 'pv', 'minpv', 'now', 'smart'], gesperrt: true });
  const modus = (m) => { const e = eingabe(); lp(e.roh.evcc, 'Garage').mode = m; return stand.baue(e).detail.wallbox[1].modus; };
  assert.equal(modus('minpv'), 'Min + Sonne'); assert.equal(modus('now'), 'schnell'); assert.equal(modus('smart'), 'smart'); assert.equal(modus(undefined), null);
  const e = eingabe(); Object.assign(lp(e.roh.evcc, 'Garage'), { connected: true, vehicleTitle: 'Model Y' });
  assert.equal(stand.baue(e).detail.wallbox[1].zustand, 'angesteckt');
  assert.equal(stand.baue(e).detail.wallbox[1].auto, 'Model Y');
  const f = eingabe(); f.roh.evcc.loadpoints = f.roh.evcc.loadpoints.filter((l) => l.title !== 'Garage');
  assert.deepEqual(stand.baue(f).detail.wallbox[1], { name: 'Garage', zustand: null, auto: null, w: null, modus: null, ladung_wh: null, heute_wh: null, modus_roh: null, ziel: null, steuerung: null });
});

test('Haus: Verbrauch wie der Ring, Aufteilung mit Warmwasser, Eigenstrom', () => {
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
  for (const k of ['speicher', 'wp', 'pv', 'netz', 'haus', 'wetter']) {
    assert.deepEqual(Object.keys(d.detail[k]), Object.keys(normal[k]), k);
    assert.ok(Object.values(d.detail[k]).every((x) => x === null), `${k} lauter null`);
  }
  assert.ok(Object.values(d.detail.autos['Model 3']).every((x) => x === null));
  assert.deepEqual(d.detail.wallbox.map((x) => x.name), normal.wallbox.map((x) => x.name));
  assert.ok(d.detail.wallbox.every((x) => Object.entries(x).every(([k, v]) => k === 'name' || v === null)));
  assert.equal(d.ringe.pv.w, 6200, 'der übrige Stand bleibt');
});

// ---------- Zellspannungen (Broker der Victron-Anlage)
const VENUS = { zelle_min_v: 3.312, zelle_max_v: 3.341, spannung_v: 53.14 };
const mitVenus = (ueber = {}) => {
  const e = eingabe();
  e.E = { ...E, venus: { host: '192.0.2.11', port: 1883, akku: 512 } };
  e.roh.venus = { ...VENUS };
  e.zeiten.venus = JETZT - 5000;
  return Object.assign(e, ueber);
};

test('Speicher: Zellspannungen aus dem Broker der Anlage, alt nach 120 s, ohne venus null', () => {
  const sp = stand.baue(mitVenus()).detail.speicher;
  assert.equal(sp.zelle_min_v, 3.312); assert.equal(sp.zelle_max_v, 3.341); assert.equal(sp.spannung_v, 53.14);
  assert.equal(sp.zellen_alt, false);
  const e = mitVenus(); e.zeiten.venus = JETZT - 120001;
  const a = stand.baue(e).detail.speicher;
  assert.equal(a.zellen_alt, true); assert.equal(a.zelle_min_v, 3.312, 'Wert bleibt, nur alt');
  // ohne venus in der Konfiguration: alles null, auch wenn roh etwas hätte
  const o = stand.baue(eingabe()).detail.speicher;
  assert.deepEqual([o.zelle_min_v, o.zelle_max_v, o.spannung_v, o.zellen_alt], [null, null, null, null]);
  // konfiguriert, Verbindung steht nicht (Sammler liefert lauter null): null, nicht alt
  const n = mitVenus(); n.roh.venus = { zelle_min_v: null, zelle_max_v: null, spannung_v: null }; n.zeiten.venus = null;
  const b = stand.baue(n).detail.speicher;
  assert.deepEqual([b.zelle_min_v, b.zelle_max_v, b.spannung_v, b.zellen_alt], [null, null, null, false]);
  // evcc veraltet: die Zellspannungen hängen nicht an evcc
  const ev = mitVenus(); ev.zeiten.evcc = JETZT - 31000;
  const c = stand.baue(ev).detail.speicher;
  assert.equal(c.soc, null); assert.equal(c.zelle_max_v, 3.341);
  // keine Meldung in der Fußzeile, ob mit oder ohne Anlage
  assert.deepEqual(stand.baue(n).meldungen, stand.baue(eingabe()).meldungen);
  assert.ok(!stand.baue(n).meldungen.some((m) => /venus|zell/i.test(m)));
});

// ---------- Wetter
// Temperaturvorhersage wie bei evcc: [beginn, ende, wert] in Unix-Sekunden, 15-Minuten-Schritte, ab 20 h vor jetzt
// bis 100 h danach; Werte erdacht (Tagesgang um eine Grundlinie, die je Tag um 1 K steigt)
const TAG_MS = 86400000;
function temperaturen(vonH = -20, bisH = 100) {
  const a = Math.floor((JETZT + vonH * 3600e3) / 900e3) * 900;
  const aus = [];
  for (let s = a; s < S(JETZT + bisH * 3600e3); s += 900) {
    const d = new Date(s * 1000);
    const h = d.getHours() + d.getMinutes() / 60;
    const tag = Math.floor((s * 1000 - JETZT) / TAG_MS);
    aus.push([s, s + 900, Math.round((tag - 2 + 4 * Math.sin(((h - 9) / 24) * 2 * Math.PI)) * 10) / 10]);
  }
  return aus;
}
const mitWetter = (wetter, vorhersage = temperaturen()) => {
  const e = eingabe();
  e.roh.evcc.forecast.temperature = vorhersage;
  e.roh.evcc.forecast.solar.dayAfterTomorrow = { energy: 4100 };
  if (wetter) e.roh.wpapp = { ...wpapp, wetter };
  return e;
};
const mitternacht = (ms, plus = 0) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + plus); return d.getTime(); };

test('Wetter jetzt: aus der WP-App (Temperatur, Bewölkung, Luftfeuchte, Wind, Taupunkt), Tag/Nacht wie im Kopf', () => {
  const t = JETZT - 60000;
  const s = stand.baue(mitWetter({ temp: { wert: 0.65, t }, wolken: { wert: 55, t }, rh: { wert: 81.4, t }, wind: { wert: 3.44, t }, taupunkt: { wert: -2.26, t } }));
  const w = s.detail.wetter;
  assert.deepEqual([w.temp, w.wolken, w.rh, w.wind, w.taupunkt, w.alt], [0.7, 55, 81, 3.4, -2.3, false]);
  assert.equal(w.tag, s.wetter.tag);
  const alt = stand.baue(mitWetter({ temp: { wert: 0.65, t }, rh: { wert: 80, t: JETZT - 3600001 } })).detail.wetter;
  assert.equal(alt.alt, true);
  assert.equal(alt.wind, null);
  // WP-App veraltet: jetzt ohne Werte
  const e = mitWetter(null); e.zeiten.wpapp = JETZT - 120001;
  const o = stand.baue(e).detail.wetter;
  assert.deepEqual([o.temp, o.wolken, o.rh, o.wind, o.taupunkt], [null, null, null, null, null]);
  assert.ok(o.verlauf, 'der Verlauf kommt von evcc, nicht von der WP-App');
});

test('Wetter Vorhersage: Einträge, die mehr als einen Tag zurückliegen, entfallen vor dem Kürzen auf 2000 Punkte', () => {
  const vorbei = []; // 2500 alte Einträge, alle enden vor mehr als einem Tag
  for (let s = S(JETZT) - 3 * 86400 - 2500 * 900; vorbei.length < 2500; s += 900) vorbei.push([s, s + 900, 3]);
  const jetzige = temperaturen(-1, 30);
  const w = stand.baue(mitWetter(null, [...vorbei, ...jetzige])).detail.wetter;
  assert.ok(w.verlauf && w.verlauf.length > 100, 'die aktuellen Einträge überleben');
  assert.equal(w.verlauf[0][0], 0);
  // ein Eintrag, der vor knapp einem Tag endete, bleibt erlaubt (wird nur nicht angezeigt)
  const w2 = stand.baue(mitWetter(null, [[S(JETZT) - 86400 + 60 - 900, S(JETZT) - 86400 + 60, 5], ...jetzige])).detail.wetter;
  assert.ok(w2.verlauf);
});

test('Wetter Verlauf: von jetzt bis zum Ende der Vorhersage in Stunden, höchster und tiefster Wert mit Zeit', () => {
  const roh = temperaturen();
  const w = stand.baue(mitWetter()).detail.wetter;
  assert.ok(Array.isArray(w.verlauf) && w.verlauf.length > 300);
  assert.equal(w.verlauf[0][0], 0, 'beginnt jetzt');
  const ende = (roh[roh.length - 1][1] * 1000 - JETZT) / 3600e3;
  assert.ok(Math.abs(w.verlauf[w.verlauf.length - 1][0] - ende) < 0.01, 'reicht bis zum Ende der Vorhersage');
  for (let i = 1; i < w.verlauf.length; i++) assert.ok(w.verlauf[i][0] > w.verlauf[i - 1][0], 'Zeit steigt');
  // keine Werte aus der Vergangenheit
  const zukunft = roh.filter((e) => e[1] * 1000 > JETZT).map((e) => e[2]);
  assert.equal(w.hoch.c, Math.max(...zukunft));
  assert.equal(w.tief.c, Math.min(...zukunft));
  assert.equal(w.verlauf.find((p) => p[1] === w.hoch.c)[0], w.hoch.h);
  assert.equal(w.verlauf.find((p) => p[1] === w.tief.c)[0], w.tief.h);
  // unsortiert, mit Unsinn: gleiche Kurve
  const kaputt = [...roh].reverse();
  kaputt.push(['x', 1, 2], [1, 2], null, [S(JETZT), S(JETZT) + 900, 'warm'], [S(JETZT), S(JETZT) - 900, 3]);
  assert.deepEqual(stand.baue(mitWetter(null, kaputt)).detail.wetter.verlauf, w.verlauf);
  // Vorhersage ganz in der Vergangenheit oder leer: kein Verlauf
  for (const v of [temperaturen(-30, -1), [], 'x', null]) {
    const o = stand.baue(mitWetter(null, v)).detail.wetter;
    assert.equal(o.verlauf, null, JSON.stringify(v).slice(0, 30)); assert.equal(o.hoch, null); assert.equal(o.tief, null);
  }
});

test('Wetter je Tag: heute, morgen, übermorgen und weitere ganze Tage; tiefste/höchste aus der Vorhersage, Sonnenertrag', () => {
  const roh = temperaturen();
  const w = stand.baue(mitWetter()).detail.wetter;
  const endeMs = roh[roh.length - 1][1] * 1000;
  // erwartete Tage: die ersten drei immer, danach nur ganz enthaltene
  let n = 3;
  while (n < 4 && mitternacht(JETZT, n + 1) <= endeMs) n++;
  assert.equal(w.tage.length, n);
  w.tage.forEach((t, i) => {
    assert.equal(t.beginn, mitternacht(JETZT, i));
    const werte = roh.filter((e) => e[0] * 1000 >= mitternacht(JETZT, i) && e[0] * 1000 < mitternacht(JETZT, i + 1)).map((e) => e[2]);
    assert.equal(t.min_c, Math.min(...werte), `Tag ${i} tiefste`);
    assert.equal(t.max_c, Math.max(...werte), `Tag ${i} höchste`);
  });
  assert.deepEqual(w.tage.map((t) => t.sonne_wh), [18400, 9200, 4100, ...Array(n - 3).fill(null)]);
  // kurze Vorhersage: drei Tage, ohne Werte, wo nichts ist
  const kurz = stand.baue(mitWetter(null, temperaturen(-1, 20))).detail.wetter;
  assert.equal(kurz.tage.length, 3);
  assert.equal(kurz.tage[2].min_c, null); assert.equal(kurz.tage[2].max_c, null);
  assert.equal(kurz.tage[2].sonne_wh, 4100);
});

// ---------- Nachbesserung aus der Gegenlesung des Zweigs wetter: Obergrenzen der Vorhersage
test('Wetter: Wert außerhalb −60 bis 60 °C wird verworfen, die übrige Kurve bleibt', () => {
  const roh = temperaturen();
  const normal = stand.baue(mitWetter()).detail.wetter;
  const s0 = S(JETZT) + 3600;
  for (const c of [60.1, -60.1, 1e300, -1e9]) {
    const w = stand.baue(mitWetter(null, [...roh, [s0, s0 + 900, c]])).detail.wetter;
    assert.deepEqual(w.verlauf, normal.verlauf, String(c));
    assert.deepEqual([w.hoch, w.tief, w.tage], [normal.hoch, normal.tief, normal.tage], String(c));
  }
  // Grenzwerte selbst gelten
  const g = stand.baue(mitWetter(null, [[S(JETZT), S(JETZT) + 900, 60], [S(JETZT) + 900, S(JETZT) + 1800, -60]])).detail.wetter;
  assert.deepEqual([g.hoch.c, g.tief.c], [60, -60]);
});

test('Wetter: Eintrag mit Ende nach jetzt + 10 Tagen wird verworfen (Achse und Tage bleiben begrenzt)', () => {
  const roh = temperaturen();
  const normal = stand.baue(mitWetter()).detail.wetter;
  const fern = [S(JETZT) + 3600, S(JETZT) + 3600 * 24 * 365 * 1000, 5];
  const w = stand.baue(mitWetter(null, [...roh, fern])).detail.wetter;
  assert.deepEqual(w.verlauf, normal.verlauf);
  assert.deepEqual(w.tage, normal.tage);
  // genau bis jetzt + 10 Tage gilt noch
  const grenze = S(JETZT + 10 * TAG_MS);
  const w2 = stand.baue(mitWetter(null, [[S(JETZT), grenze, 3]])).detail.wetter;
  assert.equal(w2.verlauf[w2.verlauf.length - 1][0], 240);
  assert.ok(w2.tage.length <= 4);
});

test('Wetter: sehr lange Liste (200 000 Einträge) wirft nicht; höchstens 2000 Punkte, alle anderen Detailblöcke bleiben', () => {
  const s0 = S(JETZT) - 60;
  const lang = [];
  for (let i = 0; i < 200000; i++) lang.push([s0 + i, s0 + i + 1, (i % 50) / 10]);
  const s = stand.baue(mitWetter(null, lang));
  const normal = stand.baue(mitWetter());
  assert.deepEqual(Object.keys(s.detail), Object.keys(normal.detail));
  assert.deepEqual(s.detail.speicher, normal.detail.speicher, 'Block speicher unberührt');
  assert.deepEqual(s.detail.netz, normal.detail.netz, 'Block netz unberührt');
  assert.deepEqual(s.detail.haus, normal.detail.haus, 'Block haus unberührt');
  const w = s.detail.wetter;
  assert.ok(Array.isArray(w.verlauf) && w.verlauf.length <= 2001, `${w.verlauf && w.verlauf.length} Punkte`);
  assert.ok(w.tage.length >= 3);
  assert.equal(typeof w.tage[0].max_c, 'number');
});

test('Wetter ohne evcc: kein Verlauf, keine Tage; jetzt bleibt', () => {
  const e = mitWetter(); e.zeiten.evcc = JETZT - 31000;
  const w = stand.baue(e).detail.wetter;
  assert.equal(w.verlauf, null); assert.equal(w.hoch, null); assert.equal(w.tief, null);
  assert.deepEqual(w.tage, []);
  assert.equal(w.temp, 0.7);
});

// ---------- Optimizer im Stand
test('detail.optimizer: mit evcc der Plan (oder kein Plan mit Grund), ohne evcc „evcc meldet kein Ergebnis“; nie Kennungen', () => {
  const s = stand.baue(eingabe());
  const o = s.detail.optimizer;
  assert.equal(typeof o.gueltig, 'boolean');
  if (o.gueltig) assert.ok(o.reihen.h.length > 10);
  else assert.ok(['evcc meldet kein Ergebnis', 'Berechnung älter als eine Stunde'].includes(o.grund));
  const e = eingabe(); e.zeiten.evcc = JETZT - 31000;
  const ohne = stand.baue(e).detail.optimizer;
  assert.deepEqual([ohne.gueltig, ohne.grund, ohne.reihen], [false, 'evcc meldet kein Ergebnis', null]);
  assert.ok(!/TESTVIN|192\.0\.2|db:\d/.test(JSON.stringify(o)));
  assert.equal(detail.leer({}).optimizer, null);
});

// ---------- Netz: Kosten des laufenden Monats (aus dem Verlauf von evcc)
test('Netz: monat mit Kosten, Bezug, Schnitt, Einspeisung und Erlös aus dem Monatsverlauf; ohne Verlauf null', () => {
  const verlauf = require('../src/quellen/evccverlauf.js');
  const fluss = (from, to, energy) => ({ from, to, energy });
  const monat = verlauf.lese({ flows: [fluss('pv', 'home', 100), fluss('grid', 'home', 660.5), fluss('pv', 'grid', 15)], cost: { import: 152.1, export: 1.05, importEnergy: 660.5 } });
  const mit = stand.baue(eingabe({ roh: { evcc: evcc(), wpapp, teslable: tb(), wp: { ...WP }, verlauf: { heute: null, monat, jahr: null } } })).detail.netz;
  assert.deepEqual(mit.monat, { kosten_eur: 152.1, bezug_kwh: 660.5, schnitt_ct: 23, eingespeist_kwh: 15, erloes_eur: 1.05 });
  assert.equal(stand.baue(eingabe()).detail.netz.monat, null, 'ohne Verlauf');
  assert.equal(stand.baue(eingabe({ roh: { evcc: evcc(), wpapp, teslable: tb(), wp: { ...WP }, verlauf: { heute: null, monat: null, jahr: null } } })).detail.netz.monat, null);
  // Schnitt auf eine Nachkommastelle; Bezug 0 oder fehlend: kein Schnitt
  const nullBezug = verlauf.lese({ flows: [fluss('pv', 'home', 10)], cost: { import: 0, importEnergy: 0 } });
  const o = stand.baue(eingabe({ roh: { evcc: evcc(), wpapp, teslable: tb(), wp: { ...WP }, verlauf: { heute: null, monat: nullBezug, jahr: null } } })).detail.netz.monat;
  assert.equal(o.schnitt_ct, null);
  assert.equal(o.kosten_eur, 0);
  const krumm = verlauf.lese({ flows: [fluss('pv', 'home', 100), fluss('grid', 'home', 7)], cost: { import: 2, importEnergy: 7 } });
  const k = stand.baue(eingabe({ roh: { evcc: evcc(), wpapp, teslable: tb(), wp: { ...WP }, verlauf: { heute: null, monat: krumm, jahr: null } } })).detail.netz.monat;
  assert.equal(k.schnitt_ct, 28.6);
  // ohne Kosten (evcc ohne Preise): kein Schnitt
  const ohneKosten = verlauf.lese({ flows: [fluss('pv', 'home', 100), fluss('grid', 'home', 7)], cost: {} });
  assert.equal(stand.baue(eingabe({ roh: { evcc: evcc(), wpapp, teslable: tb(), wp: { ...WP }, verlauf: { heute: null, monat: ohneKosten, jahr: null } } })).detail.netz.monat.schnitt_ct, null);
  // kein neuer Schlüssel auf oberster Ebene
  assert.ok(!('netz_monat' in stand.baue(eingabe())));
});

test('Netz: leer() hat monat als null', () => {
  assert.equal(detail.leer({ autos: [], E }).netz.monat, null);
});

// ---------- Ladeplan am Fahrzeug (evcc: vehicles[<id>].plan und .repeatingPlans), wenn der Ladepunkt keinen laufenden Plan meldet
test('Auto: nächster aktiver Plan des Fahrzeugs, auch wenn es nicht steckt oder das Ziel erreicht ist', () => {
  const e = eingabe();
  const l = lp(e.roh.evcc, 'EV Charger');
  delete l.planProjectedStart; delete l.planProjectedEnd; l.effectivePlanTime = null; l.vehicleName = 'db:1';
  const alle = [1, 2, 3, 4, 5, 6, 0];
  e.roh.evcc.vehicles['db:1'].repeatingPlans = [{ weekdays: alle, time: '05:00', tz: 'Europe/Berlin', soc: 45, active: true }];
  e.roh.evcc.vehicles['db:2'].repeatingPlans = [{ weekdays: alle, time: '07:00', tz: 'Europe/Berlin', soc: 45, active: true }];
  const s = stand.baue(e);
  const a = s.detail.autos['Model 3']; const y = s.detail.autos['Model Y'];
  const tag = (uhrzeit) => { // nächstes Vorkommen der Uhrzeit nach JETZT in Europe/Berlin
    const d = new Date(JETZT); const [h, m] = uhrzeit.split(':').map(Number);
    const z = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
    return z > JETZT ? z : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, m).getTime();
  };
  assert.equal(a.plan_start, null); assert.equal(a.plan_ende, null);
  assert.equal(a.plan_bis, tag('05:00')); assert.equal(a.plan_ziel, 45);
  assert.equal(y.angesteckt, false);
  assert.equal(y.plan_bis, tag('07:00')); assert.equal(y.plan_ziel, 45);
  assert.ok(!/db:\d|repeatingPlans|weekdays|Europe/.test(JSON.stringify(s.detail)), 'keine Kennung und keine Rohdaten im Stand');
});

test('Auto: Plan des Fahrzeugs – inaktiv, falscher Wochentag, einmaliger Plan, kaputte Angaben', () => {
  const baue = (fz) => {
    const e = eingabe(); Object.assign(e.roh.evcc.vehicles['db:2'], fz);
    return stand.baue(e).detail.autos['Model Y'];
  };
  const heute = new Date(JETZT).getDay();
  // inaktiv: kein Plan
  assert.equal(baue({ repeatingPlans: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], time: '07:00', tz: 'Europe/Berlin', soc: 45, active: false }] }).plan_bis, null);
  // nur an einem anderen Wochentag: frühestens morgen, spätestens in sieben Tagen
  const anderer = (heute + 3) % 7;
  const p = baue({ repeatingPlans: [{ weekdays: [anderer], time: '07:00', tz: 'Europe/Berlin', soc: 60, active: true }] });
  assert.equal(new Date(p.plan_bis).getDay(), anderer); assert.equal(new Date(p.plan_bis).getHours(), 7);
  assert.ok(p.plan_bis > JETZT && p.plan_bis - JETZT < 7 * 86400e3); assert.equal(p.plan_ziel, 60);
  // einmaliger Plan vor dem wiederholenden: der frühere gilt; ein vergangener einmaliger zählt nicht
  const bald = new Date(JETZT + 3600e3).toISOString();
  const q = baue({ plan: { soc: 100, time: bald }, repeatingPlans: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], time: '07:00', tz: 'Europe/Berlin', soc: 45, active: true }] });
  assert.equal(q.plan_bis, Date.parse(bald)); assert.equal(q.plan_ziel, 100);
  assert.equal(baue({ plan: { soc: 100, time: new Date(JETZT - 3600e3).toISOString() } }).plan_bis, null);
  // kaputte Angaben: kein Wurf, kein Plan
  for (const kaputt of [{ repeatingPlans: 'x' }, { repeatingPlans: [null, 5, { active: true }] }, { repeatingPlans: [{ weekdays: [9], time: '07:00', soc: 45, active: true }] },
    { repeatingPlans: [{ weekdays: [1], time: '25:00', soc: 45, active: true }] }, { repeatingPlans: [{ weekdays: [1], time: '07:00', soc: 0, active: true }] },
    { repeatingPlans: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], time: '07:00', tz: 'Nirgendwo/Stadt', soc: 45, active: true }] }, { plan: 'x' }, { plan: { soc: 'a', time: 5 } }]) {
    const k = baue(kaputt);
    assert.equal(k.plan_bis, null, JSON.stringify(kaputt)); assert.equal(k.plan_ziel, null);
  }
});
