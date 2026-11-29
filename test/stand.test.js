'use strict';
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stand = require('../src/stand.js');
const proxy = require('../src/quellen/proxy.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'einstellungen.beispiel.json'), 'utf8'));
const abend = vorlage('evcc_abend.json');
const mittag = vorlage('evcc_mittag.json');
const wpapp = vorlage('wpapp.json');
const JETZT = vorlage('zeit.json').evcc_abend_ms;
const lp = (antwort, titel) => antwort.loadpoints.find((l) => l.title === titel);
const abendAussen = wpapp.wetter.temp.wert;
const baue = stand.baue;

const frisch = (vorlageEvcc, EUeberschreibung = {}) => ({
  roh: {
    evcc: vorlageEvcc,
    wpapp,
    proxyAutos: {
      'Model 3': proxy.auto('Model 3', { status: 200, json: vorlage('proxy_fahrzeug_a.json') }),
      'Model Y': proxy.auto('Model Y', { status: 200, json: vorlage('proxy_fahrzeug_b.json') }),
    },
  },
  zeiten: { evcc: JETZT, wpapp: JETZT, proxy: JETZT },
  jetzt: JETZT,
  E: { ...E, ...EUeberschreibung },
});

const beideLaden = (m) => {
  const k = JSON.parse(JSON.stringify(m));
  Object.assign(lp(k, 'Garage'), { chargePower: 2000, charging: true, connected: true, vehicleTitle: 'Model Y' });
  return k;
};
const hhmm = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', hour12: false });

test('Mittag: alle frisch, Form und Werte, keine Kennungen', () => {
  const s = baue(frisch(mittag));
  assert.equal(s.ringe.wall.w, 2300); assert.equal(s.autos[0].laedt, true); assert.deepEqual(s.meldungen, []);
  assert.deepEqual(Object.keys(s).sort(), ['autos', 'bewegung', 'meldungen', 'plan', 'preis_ct', 'ringe', 't', 'temperaturen']);
  assert.equal(s.t, JETZT); assert.equal(s.bewegung, 'voll');
  assert.equal(s.ringe.pv.w, 6200); assert.equal(s.ringe.akku.w, -1900); assert.equal(s.ringe.akku.soc, 68);
  assert.equal(s.ringe.wp.w, 1100); assert.equal(s.ringe.haus.w, 900);
  assert.deepEqual(s.autos.map((a) => a.name), ['Model 3', 'Model Y']);
  assert.deepEqual(s.autos.map((a) => a.bild), ['model3', 'modely-2025-base']);
  assert.ok(s.plan && typeof s.plan.satz === 'string');
  assert.deepEqual(s.temperaturen.map((t) => t.name), ['Außen', 'Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  const txt = JSON.stringify(s);
  assert.ok(!/TESTVIN|http|192\.0\.2|vin/i.test(txt));
});

test('evcc veraltet: Werte null, Plan null, Meldung mit Uhrzeit', () => {
  const alt = baue({ ...frisch(abend), zeiten: { evcc: JETZT - 31000, wpapp: JETZT, proxy: JETZT } });
  assert.equal(alt.ringe.pv.w, null); assert.equal(alt.plan, null); assert.match(alt.meldungen.join(), /^evcc antwortet nicht seit \d\d:\d\d/);
  assert.equal(alt.meldungen[0], `evcc antwortet nicht seit ${hhmm(JETZT - 31000)}`);
  assert.equal(alt.ringe.akku.soc, null); assert.equal(alt.preis_ct, null);
  assert.ok(Object.values(alt.ringe).every((r) => r.w === null));
});

test('Grenze genau 30 000 ms gilt noch', () => {
  const s = baue({ ...frisch(abend), zeiten: { evcc: JETZT - 30000, wpapp: JETZT, proxy: JETZT } });
  assert.notEqual(s.ringe.pv.w, null); assert.deepEqual(s.meldungen, []);
  const p = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 120000, proxy: JETZT - 900000 } });
  assert.deepEqual(p.meldungen, []);
  const q = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 120001, proxy: JETZT - 900001 } });
  assert.deepEqual(q.meldungen.filter((m) => /antwortet nicht/.test(m)).map((m) => m.split(" antwortet")[0]), ["WP-App", "EV-Proxy"]);
});

test('WP-App 119 s: noch gültig; veraltet: volle Liste mit null/alt und Meldung', () => {
  assert.equal(baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 119000, proxy: JETZT } }).temperaturen[0].c, abendAussen);
  const s = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 121000, proxy: JETZT } });
  assert.equal(s.temperaturen.length, 5);
  assert.ok(s.temperaturen.every((t) => t.c === null && t.alt === true));
  assert.deepEqual(s.temperaturen.map((t) => t.name), ['Außen', 'Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.deepEqual(s.meldungen, [`WP-App antwortet nicht seit ${hhmm(JETZT - 121000)}`]);
});

test('Quelle ohne je gute Antwort: Meldung ohne Uhrzeit, Reihenfolge evcc, WP-App, EV-Proxy', () => {
  const s = baue({ roh: { evcc: null, wpapp: null, proxyAutos: {} }, zeiten: { evcc: null, wpapp: null, proxy: null }, jetzt: JETZT, E });
  assert.equal(s.ringe.haus.w, null);
  assert.deepEqual(s.meldungen.slice(0, 3), ['evcc antwortet nicht', 'WP-App antwortet nicht', 'EV-Proxy antwortet nicht']);
  assert.deepEqual(s.meldungen.slice(3), ['Model 3: keine Werte', 'Model Y: keine Werte']);
  assert.equal(s.plan, null); assert.equal(s.temperaturen.length, 5);
  assert.ok(s.autos.every((a) => a.soc === null && a.km === null && a.laedt === false));
});

test('Meldungsreihenfolge: Quellen, dann evcc-Meldungen, dann Autos', () => {
  const ohne = { ...mittag, loadpoints: mittag.loadpoints.filter((l) => l.title !== 'Garage') };
  const eingabe = frisch(ohne);
  eingabe.zeiten.wpapp = JETZT - 200000; eingabe.zeiten.proxy = null;
  eingabe.roh.proxyAutos = {};
  const m = baue(eingabe).meldungen;
  assert.equal(m.length, 4);
  assert.match(m[0], /^WP-App antwortet nicht seit/);
  assert.equal(m[1], 'EV-Proxy antwortet nicht');
  assert.match(m[2], /Ladepunkt .Garage. nicht gefunden/);
  assert.equal(m[3], 'Model Y: keine Werte');
});

test('EV-Proxy fehlt: Ersatz von evcc nur bei angestecktem Auto', () => {
  const ohneProxy = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT, proxy: null } });
  assert.equal(ohneProxy.autos.find((a) => a.name === 'Model 3').soc, Math.round(lp(abend, 'EV Charger').vehicleSoc));
  assert.equal(ohneProxy.autos.find((a) => a.name === 'Model Y').soc, null);
  assert.equal(ohneProxy.autos.find((a) => a.name === 'Model Y').km, null);
  assert.match(ohneProxy.meldungen.join(), /EV-Proxy antwortet nicht/);
  assert.match(ohneProxy.meldungen.join(), /Model Y: keine Werte/);
});

test('Proxy frisch, aber Eintrag mit soc null: Ersatz von evcc', () => {
  const e = frisch(abend);
  e.roh.proxyAutos['Model 3'] = { name: 'Model 3', soc: null, km: null, laedt: null };
  const a = baue(e).autos.find((x) => x.name === 'Model 3');
  assert.equal(a.soc, Math.round(lp(abend, 'EV Charger').vehicleSoc));
  assert.equal(a.km, Math.round(lp(abend, 'EV Charger').vehicleRange));
});

test('Proxy hat Vorrang vor evcc, gerundet', () => {
  const e = frisch(mittag);
  e.roh.proxyAutos['Model 3'] = { name: 'Model 3', soc: 70.6, km: 301.4, laedt: false };
  const a = baue(e).autos[0];
  assert.equal(a.soc, 71); assert.equal(a.km, 301);
  assert.equal(a.laedt, true);   // laedt kommt aus dem Ladepunkt
});

test('Namensvergleich klein geschrieben und ohne Leerzeichen am Rand', () => {
  const e = frisch(mittag, { autos: [{ name: ' model 3 ', bild: 'model3' }] });
  e.roh.proxyAutos = {};
  const a = baue(e).autos[0];
  assert.equal(a.soc, 52); assert.equal(a.km, 210); assert.equal(a.laedt, true);
});

test('Unbekanntes Auto: keine Werte', () => {
  const falsch = baue(frisch(abend, { autos: [{ name: 'Modell Drei', bild: 'model3' }] }));
  assert.equal(falsch.autos[0].soc, null); assert.match(falsch.meldungen.join(), /Modell Drei: keine Werte/);
});

test('Zwei Autos laden: Summe der Wallboxen', () => {
  const zwei = baue(frisch(beideLaden(mittag)));
  assert.equal(zwei.ringe.wall.w, 4300); assert.ok(zwei.autos.every((a) => a.laedt));
});

test('evcc frisch, aber unlesbar ({}): Werte null, Meldung an der Stelle von „antwortet nicht“', () => {
  const e = frisch({});
  e.zeiten.wpapp = null;
  const s = baue(e);
  assert.ok(Object.values(s.ringe).every((r) => r.w === null));
  assert.equal(s.ringe.akku.soc, null); assert.equal(s.plan, null); assert.equal(s.preis_ct, null);
  assert.deepEqual(s.meldungen.slice(0, 2), ['evcc liefert keine lesbaren Werte', 'WP-App antwortet nicht']);
});

test('WP-App frisch, aber unlesbar ({}): volle Liste mit null/alt und Meldung', () => {
  const e = frisch(abend);
  e.roh.wpapp = {};
  const s = baue(e);
  assert.equal(s.temperaturen.length, 5);
  assert.ok(s.temperaturen.every((t) => t.c === null && t.alt === true));
  assert.deepEqual(s.meldungen, ['WP-App liefert keine lesbaren Werte']);
});

test('W3: veraltete Außentemperatur der WP-App ist alt, frische nicht', () => {
  assert.equal(baue(frisch(abend)).temperaturen[0].alt, false);
  const e = frisch(abend);
  e.roh.wpapp = { ...wpapp, wetter: { temp: { wert: 0.65, t: JETZT - 61 * 60000 } } };
  const s = baue(e);
  assert.equal(s.temperaturen[0].alt, true); assert.equal(s.temperaturen[0].c, 0.65);
});

test('K6: „antwortet nicht seit“ mit Wochentag, wenn nicht am Tag von jetzt', () => {
  const gestern = JETZT - 24 * 3600000; // Sa 28.11.
  const s = baue({ ...frisch(abend), zeiten: { evcc: gestern, wpapp: JETZT, proxy: JETZT } });
  assert.equal(s.meldungen[0], `evcc antwortet nicht seit Sa ${hhmm(gestern)}`);
  const heute = baue({ ...frisch(abend), zeiten: { evcc: JETZT - 31000, wpapp: JETZT, proxy: JETZT } });
  assert.equal(heute.meldungen[0], `evcc antwortet nicht seit ${hhmm(JETZT - 31000)}`);
  const woche = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 3 * 86400000, proxy: JETZT } });
  assert.equal(woche.meldungen[0], `WP-App antwortet nicht seit Do ${hhmm(JETZT - 3 * 86400000)}`);
});

test('K9: Ersatz von evcc nicht bei soc 0 und km 0 zugleich', () => {
  const mit = (soc, km) => {
    const k = JSON.parse(JSON.stringify(mittag));
    Object.assign(lp(k, 'EV Charger'), { vehicleSoc: soc, vehicleRange: km });
    return { ...frisch(k), zeiten: { evcc: JETZT, wpapp: JETZT, proxy: null } };
  };
  const leer = baue(mit(0, 0));
  assert.equal(leer.autos[0].soc, null); assert.equal(leer.autos[0].km, null);
  assert.ok(leer.meldungen.includes('Model 3: keine Werte'));
  const nurSoc = baue(mit(0, 25)); // soc 0 allein ist ein Wert (leerer Akku)
  assert.equal(nurSoc.autos[0].soc, 0); assert.equal(nurSoc.autos[0].km, 25);
  const nurKm = baue(mit(10, 0));
  assert.equal(nurKm.autos[0].soc, 10);
  assert.ok(!nurKm.meldungen.includes('Model 3: keine Werte'));
});
