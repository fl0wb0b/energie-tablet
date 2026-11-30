'use strict';
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stand = require('../src/stand.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const abend = vorlage('evcc_abend.json');
const mittag = vorlage('evcc_mittag.json');
const wpapp = vorlage('wpapp.json');
const JETZT = vorlage('zeit.json').evcc_abend_ms;
const lp = (antwort, titel) => antwort.loadpoints.find((l) => l.title === titel);
const abendAussen = Math.round(wpapp.wetter.temp.wert * 10) / 10; // im Wetter auf eine Stelle gerundet
const baue = stand.baue;

// Antwort von TeslaBtle mit frei wählbarem Alter des Stands je Auto (ms vor JETZT)
const fz = (a, i) => a.response.response.vehicles[i];
const tbAntwort = (alter3 = 600000, alterY = 600000) => {
  const a = vorlage('teslable_status.json');
  fz(a, 0).charge_state.updated_at = new Date(JETZT - alter3).toISOString();
  fz(a, 1).charge_state.updated_at = new Date(JETZT - alterY).toISOString();
  return a;
};

const frisch = (vorlageEvcc, EUeberschreibung = {}) => ({
  roh: { evcc: vorlageEvcc, wpapp, teslable: tbAntwort() },
  zeiten: { evcc: JETZT, wpapp: JETZT, teslable: JETZT },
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
  assert.deepEqual(Object.keys(s).sort(), ['abfall', 'autarkie_heute', 'autos', 'bewegung', 'detail', 'geraete', 'meldungen', 'plan', 'preis_ct', 'ringe', 'schalter', 't', 'temperaturen', 'warnungen', 'wetter']);
  assert.equal(s.t, JETZT); assert.equal(s.bewegung, 'voll');
  assert.equal(s.ringe.pv.w, 6200); assert.equal(s.ringe.akku.w, -1900); assert.equal(s.ringe.akku.soc, 68);
  assert.equal(s.ringe.wp.w, 1100); assert.equal(s.ringe.haus.w, 900);
  assert.deepEqual(s.autos.map((a) => a.name), ['Model 3', 'Model Y']);
  assert.deepEqual(s.autos.map((a) => a.bild), ['model3', 'modely']);
  assert.ok(s.plan && typeof s.plan.satz === 'string');
  assert.deepEqual(s.temperaturen.map((t) => t.name), ['Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.equal(s.wetter.temp, abendAussen); // die Außentemperatur steht nur im Wetter
  const txt = JSON.stringify(s);
  assert.ok(!/TESTVIN|http|192\.0\.2|vin\b/i.test(txt));
});

test('evcc veraltet: Werte null, Plan null, Meldung mit Uhrzeit', () => {
  const alt = baue({ ...frisch(abend), zeiten: { evcc: JETZT - 31000, wpapp: JETZT, teslable: JETZT } });
  assert.equal(alt.ringe.pv.w, null); assert.equal(alt.plan, null); assert.match(alt.meldungen.join(), /^evcc antwortet nicht seit \d\d:\d\d/);
  assert.equal(alt.meldungen[0], `evcc antwortet nicht seit ${hhmm(JETZT - 31000)}`);
  assert.equal(alt.ringe.akku.soc, null); assert.equal(alt.preis_ct, null);
  assert.ok(Object.values(alt.ringe).every((r) => r.w === null));
});

test('Grenze genau 30 000 ms gilt noch', () => {
  const s = baue({ ...frisch(abend), zeiten: { evcc: JETZT - 30000, wpapp: JETZT, teslable: JETZT } });
  assert.notEqual(s.ringe.pv.w, null); assert.deepEqual(s.meldungen, []);
  const p = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 120000, teslable: JETZT - 300000 } });
  assert.deepEqual(p.meldungen, []);
  const q = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 120001, teslable: JETZT - 300001 } });
  assert.deepEqual(q.meldungen.filter((m) => /antwortet nicht/.test(m)).map((m) => m.split(" antwortet")[0]), ["WP-App", "TeslaBtle"]);
});

test('WP-App 119 s: noch gültig; veraltet: volle Liste mit null/alt und Meldung', () => {
  assert.equal(baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 119000, teslable: JETZT } }).wetter.temp, abendAussen);
  const s = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 121000, teslable: JETZT } });
  assert.equal(s.temperaturen.length, 4);
  assert.ok(s.temperaturen.every((t) => t.c === null && t.alt === true));
  assert.deepEqual(s.temperaturen.map((t) => t.name), ['Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.deepEqual(s.meldungen, [`WP-App antwortet nicht seit ${hhmm(JETZT - 121000)}`]);
});

test('Quelle ohne je gute Antwort: Meldung ohne Uhrzeit, Reihenfolge evcc, WP-App, TeslaBtle', () => {
  const s = baue({ roh: { evcc: null, wpapp: null, teslable: null }, zeiten: { evcc: null, wpapp: null, teslable: null }, jetzt: JETZT, E });
  assert.equal(s.ringe.haus.w, null);
  assert.deepEqual(s.meldungen.slice(0, 3), ['evcc antwortet nicht', 'WP-App antwortet nicht', 'TeslaBtle antwortet nicht']);
  assert.deepEqual(s.meldungen.slice(3), ['Model 3: keine Werte', 'Model Y: keine Werte']);
  assert.equal(s.plan, null); assert.equal(s.temperaturen.length, 4);
  assert.ok(s.autos.every((a) => a.soc === null && a.km === null && a.laedt === false));
});

test('Meldungsreihenfolge: Quellen, dann evcc-Meldungen, dann Autos', () => {
  const ohne = { ...mittag, loadpoints: mittag.loadpoints.filter((l) => l.title !== 'Garage') };
  const eingabe = frisch(ohne);
  eingabe.zeiten.wpapp = JETZT - 200000; eingabe.zeiten.teslable = null;
  eingabe.roh.teslable = null;
  const m = baue(eingabe).meldungen;
  assert.equal(m.length, 4);
  assert.match(m[0], /^WP-App antwortet nicht seit/);
  assert.equal(m[1], 'TeslaBtle antwortet nicht');
  assert.match(m[2], /Ladepunkt .Garage. nicht gefunden/);
  assert.equal(m[3], 'Model Y: keine Werte');
});

test('TeslaBtle fehlt: Ersatz von evcc nur bei angestecktem Auto', () => {
  const ohneTb = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT, teslable: null } });
  assert.equal(ohneTb.autos.find((a) => a.name === 'Model 3').soc, Math.round(lp(abend, 'EV Charger').vehicleSoc));
  assert.equal(ohneTb.autos.find((a) => a.name === 'Model Y').soc, null);
  assert.equal(ohneTb.autos.find((a) => a.name === 'Model Y').km, null);
  assert.match(ohneTb.meldungen.join(), /TeslaBtle antwortet nicht/);
  assert.match(ohneTb.meldungen.join(), /Model Y: keine Werte/);
});

test('TeslaBtle frisch, aber Auto ohne Ladedaten: Ersatz von evcc', () => {
  const e = frisch(abend);
  delete fz(e.roh.teslable, 0).charge_state;
  const a = baue(e).autos.find((x) => x.name === 'Model 3');
  assert.equal(a.soc, Math.round(lp(abend, 'EV Charger').vehicleSoc));
  assert.equal(a.km, Math.round(lp(abend, 'EV Charger').vehicleRange));
});

test('TeslaBtle (frisch) hat Vorrang vor evcc, gerundet', () => {
  const e = frisch(mittag);
  Object.assign(fz(e.roh.teslable, 0).charge_state.data, { battery_level: 70.6, battery_range: 187.3 });
  const a = baue(e).autos[0];
  assert.equal(a.soc, 71); assert.equal(a.km, 301);
  assert.equal(a.laedt, true);   // laedt kommt aus dem Ladepunkt
});

test('Namensvergleich klein geschrieben und ohne Leerzeichen am Rand', () => {
  const e = frisch(mittag, { autos: [{ name: ' model 3 ', bild: 'model3', modell: '3' }] });
  e.roh.teslable = null;
  const a = baue(e).autos[0];
  assert.equal(a.soc, 52); assert.equal(a.km, 210); assert.equal(a.laedt, true);
});

test('Unbekanntes Auto: keine Werte', () => {
  const falsch = baue(frisch(abend, { autos: [{ name: 'Modell Drei', bild: 'model3', modell: 'S' }] }));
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
  assert.equal(s.temperaturen.length, 4);
  assert.ok(s.temperaturen.every((t) => t.c === null && t.alt === true));
  assert.deepEqual(s.meldungen, ['WP-App liefert keine lesbaren Werte']);
});

test('W3: veraltete Außentemperatur der WP-App ist alt, frische nicht', () => {
  assert.equal(baue(frisch(abend)).wetter.alt, false);
  const e = frisch(abend);
  e.roh.wpapp = { ...wpapp, wetter: { temp: { wert: 0.65, t: JETZT - 61 * 60000 } } };
  const s = baue(e);
  assert.equal(s.wetter.alt, true); assert.equal(s.wetter.temp, 0.7);
  assert.ok(!s.temperaturen.some((t) => t.name === 'Außen'));
});

test('K6: „antwortet nicht seit“ mit Wochentag, wenn nicht am Tag von jetzt', () => {
  const gestern = JETZT - 24 * 3600000; // Sa 28.11.
  const s = baue({ ...frisch(abend), zeiten: { evcc: gestern, wpapp: JETZT, teslable: JETZT } });
  assert.equal(s.meldungen[0], `evcc antwortet nicht seit Sa ${hhmm(gestern)}`);
  const heute = baue({ ...frisch(abend), zeiten: { evcc: JETZT - 31000, wpapp: JETZT, teslable: JETZT } });
  assert.equal(heute.meldungen[0], `evcc antwortet nicht seit ${hhmm(JETZT - 31000)}`);
  const woche = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT - 3 * 86400000, teslable: JETZT } });
  assert.equal(woche.meldungen[0], `WP-App antwortet nicht seit Do ${hhmm(JETZT - 3 * 86400000)}`);
});

test('K9: Ersatz von evcc nicht bei soc 0 und km 0 zugleich', () => {
  const mit = (soc, km) => {
    const k = JSON.parse(JSON.stringify(mittag));
    Object.assign(lp(k, 'EV Charger'), { vehicleSoc: soc, vehicleRange: km });
    return { ...frisch(k), zeiten: { evcc: JETZT, wpapp: JETZT, teslable: null } };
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

const AUTO_FELDER = ['alt', 'bild', 'km', 'laedt', 'name', 'soc', 'stand_t'];
const auto = (s, n) => s.autos.find((a) => a.name === n);
const MIN = 60000;

test('Rang 1: frischer Stand von TeslaBtle, nicht alt, ohne Standzeit', () => {
  const s = baue(frisch(abend));
  assert.deepEqual(auto(s, 'Model 3'), { name: 'Model 3', bild: 'model3', soc: 34, km: 138, laedt: auto(s, 'Model 3').laedt, alt: false, stand_t: null });
  assert.deepEqual([auto(s, 'Model Y').soc, auto(s, 'Model Y').km, auto(s, 'Model Y').alt, auto(s, 'Model Y').stand_t], [64, 283, false, null]);
  assert.deepEqual(s.meldungen, []);
});

test('Rang 1 vor Rang 2: frisch von TeslaBtle schlägt evcc, laedt kommt trotzdem aus evcc', () => {
  const s = baue(frisch(mittag)); // Model 3 steckt und lädt mit 52 % bei evcc
  assert.equal(auto(s, 'Model 3').soc, 34);
  assert.equal(auto(s, 'Model 3').laedt, true);
});

test('Grenze: genau 1 800 000 ms alt gilt noch als frisch, eine Millisekunde mehr nicht', () => {
  const e = frisch(abend); e.roh.teslable = tbAntwort(1800000, 1800001);
  const s = baue(e);
  assert.equal(auto(s, 'Model 3').alt, false);
  assert.equal(auto(s, 'Model 3').stand_t, null);
  // Model Y: nicht mehr frisch, nicht angesteckt → Rang 3
  assert.equal(auto(s, 'Model Y').alt, true);
  assert.equal(auto(s, 'Model Y').stand_t, JETZT - 1800001);
  assert.equal(auto(s, 'Model Y').soc, 64);
});

test('Rang 2: Stand von TeslaBtle alt, Auto aber angesteckt → evcc, nicht alt', () => {
  const e = frisch(abend); e.roh.teslable = tbAntwort(40 * MIN, 40 * MIN);
  const a = auto(baue(e), 'Model 3');
  assert.equal(a.soc, Math.round(lp(abend, 'EV Charger').vehicleSoc));
  assert.equal(a.km, Math.round(lp(abend, 'EV Charger').vehicleRange));
  assert.equal(a.alt, false); assert.equal(a.stand_t, null);
});

test('Rang 3: Stand von TeslaBtle alt und Auto nicht angesteckt → alt mit Standzeit', () => {
  const e = frisch(abend); e.roh.teslable = tbAntwort(40 * MIN, 3 * 86400000);
  const s = baue(e);
  const y = auto(s, 'Model Y');
  assert.deepEqual([y.soc, y.km, y.alt, y.stand_t], [64, 283, true, JETZT - 3 * 86400000]);
  assert.deepEqual(s.meldungen, []);
});

test('Rang 3 ohne lesbare Zeit: alt, stand_t null', () => {
  const e = frisch(abend);
  fz(e.roh.teslable, 1).charge_state.updated_at = 'unlesbar';
  const y = auto(baue(e), 'Model Y');
  assert.deepEqual([y.soc, y.alt, y.stand_t], [64, true, null]);
});

test('Rang 4: weder TeslaBtle noch evcc → keine Werte mit Meldung', () => {
  const e = frisch(abend); delete fz(e.roh.teslable, 1).charge_state;
  const s = baue(e);
  assert.deepEqual(auto(s, 'Model Y'), { name: 'Model Y', bild: 'modely', soc: null, km: null, laedt: false, alt: false, stand_t: null });
  assert.deepEqual(s.meldungen, ['Model Y: keine Werte']);
});

test('TeslaBtle 300 000 ms alt gilt noch; 300 001 ms: veraltet mit Meldung, dann Rang 2 oder 4', () => {
  const ok = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT, teslable: JETZT - 300000 } });
  assert.deepEqual(ok.meldungen, []);
  const alt = baue({ ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT, teslable: JETZT - 300001 } });
  assert.deepEqual(alt.meldungen, [`TeslaBtle antwortet nicht seit ${hhmm(JETZT - 300001)}`, 'Model Y: keine Werte']);
  assert.equal(auto(alt, 'Model 3').soc, Math.round(lp(abend, 'EV Charger').vehicleSoc)); // Rang 2
  assert.equal(auto(alt, 'Model 3').alt, false);
  assert.equal(auto(alt, 'Model Y').soc, null); // Rang 4, auch kein „alt“ aus veralteter Quelle
  assert.equal(auto(alt, 'Model Y').alt, false);
});

test('TeslaBtle frisch, aber Antwort unlesbar: eigene Meldung, Autos wie ohne TeslaBtle', () => {
  const e = frisch(abend); e.roh.teslable = { response: {} };
  const s = baue(e);
  assert.deepEqual(s.meldungen, ['TeslaBtle liefert keine lesbaren Werte', 'Model Y: keine Werte']);
});

test('Jedes Auto hat genau die sieben Felder; keine Fahrgestellnummer, keine Adresse im Stand', () => {
  for (const eingabe of [frisch(abend), frisch(mittag), { ...frisch(abend), zeiten: { evcc: JETZT, wpapp: JETZT, teslable: null } }]) {
    const s = baue(eingabe);
    for (const a of s.autos) assert.deepEqual(Object.keys(a).sort(), AUTO_FELDER);
    assert.ok(!/TESTVIN|XXX|192\.|http/i.test(JSON.stringify(s)));
  }
  const e = frisch(abend); e.E.quellen = { teslable: 'http://192.0.2.99:8080' };
  assert.ok(!JSON.stringify(baue(e)).includes('192.0.2.99'));
});

// ---------- Wetter im Kopf
const mitSonne = (vorlageEvcc, w) => {
  const k = JSON.parse(JSON.stringify(vorlageEvcc));
  // Fenster von 15 min um JETZT mit Leistung w, davor und danach 0
  const t0 = Math.floor(JETZT / 1000) - 300;
  k.forecast.solar.timeseries = [[t0 - 900, 0], [t0, w], [t0 + 900, 0]];
  return k;
};
const uhr = (h, m = 0) => { const d = new Date(JETZT); d.setHours(h, m, 0, 0); return d.getTime(); };

test('Wetter: Temperatur, Bewölkung, alt; Tag aus der Solarprognose von evcc', () => {
  const s = baue(frisch(abend)); // 17:23, Prognose im laufenden Fenster 0 W
  assert.deepEqual(s.wetter, { temp: 0.7, wolken: 55, tag: false, alt: false, code: null });
  assert.equal(baue(frisch(mitSonne(abend, 120))).wetter.tag, true);
  assert.equal(baue(frisch(mitSonne(abend, 0))).wetter.tag, false);
  // Ende der Reihe: das letzte Fenster ist so lang wie das vorletzte
  const k = JSON.parse(JSON.stringify(abend));
  const t0 = Math.floor(JETZT / 1000);
  k.forecast.solar.timeseries = [[t0 - 1800, 0], [t0 - 900, 50]];
  assert.equal(baue(frisch(k)).wetter.tag, true);
  k.forecast.solar.timeseries = [[t0 - 2700, 0], [t0 - 1800, 50]];
  assert.equal(baue(frisch(k)).wetter.tag, true, 'nach dem Ende der Reihe gilt die Uhr (17:23: Tag)');
});

test('Wetter: ohne Prognose gilt 7 bis 18 Uhr als Tag', () => {
  const ohne = JSON.parse(JSON.stringify(abend));
  delete ohne.forecast;
  const bei = (ms, evccRoh = ohne) => baue({ ...frisch(evccRoh), jetzt: ms, zeiten: { evcc: ms, wpapp: ms, teslable: ms } }).wetter.tag;
  assert.equal(bei(uhr(6, 59)), false);
  assert.equal(bei(uhr(7, 0)), true);
  assert.equal(bei(uhr(17, 59)), true);
  assert.equal(bei(uhr(18, 0)), false);
  assert.equal(bei(uhr(23, 0)), false);
  // evcc veraltet: auch dann die Uhr
  const e = frisch(mitSonne(abend, 500));
  e.zeiten.evcc = JETZT - 31000;
  assert.equal(baue(e).wetter.tag, true, 'evcc veraltet: 17:23 gilt als Tag');
});

test('Wetter: alt wie die Außentemperatur, ohne Werte oder WP-App veraltet null, keine Meldung zusätzlich', () => {
  const e = frisch(abend);
  e.roh.wpapp = { ...wpapp, wetter: { temp: { wert: 0.65, t: JETZT - 61 * MIN }, wolken: { wert: 80, t: JETZT } } };
  assert.deepEqual(baue(e).wetter, { temp: 0.7, wolken: 80, tag: false, alt: true, code: null });
  e.roh.wpapp = { raeume: wpapp.raeume };
  assert.equal(baue(e).wetter, null);
  assert.deepEqual(baue(e).meldungen, []);
  const v = frisch(abend);
  v.zeiten.wpapp = JETZT - 120001;
  assert.equal(baue(v).wetter, null);
  assert.equal(baue(v).meldungen.length, 1);
});

test('Zeitstempel von TeslaBtle mehr als 60 s in der Zukunft: alt (Rang 3), bis 60 s frisch', () => {
  const e = frisch(abend); e.roh.teslable = tbAntwort(-60000, -60001);
  const s = baue(e);
  assert.equal(auto(s, 'Model 3').alt, false);
  assert.equal(auto(s, 'Model 3').stand_t, null);
  assert.equal(auto(s, 'Model Y').alt, true);
  assert.equal(auto(s, 'Model Y').stand_t, JETZT + 60001);
  assert.equal(auto(s, 'Model Y').soc, 64);
});

// ---------- Schalter (Zweig schalten)
test('schalter: ohne Konfiguration null; mit: Liste in der Reihenfolge der Konfiguration, ohne Instanz, Kennung, Adresse; alt', () => {
  assert.equal(baue(frisch(mittag)).schalter, null);
  const venus = { host: '192.0.2.11', port: 1883, akku: 512 };
  const schalter = [
    { name: 'Klingel', instanz: 103, art: 'schalter', symbol: 'klingel' },
    { name: 'Kinderzimmer', instanz: 100, art: 'temperatur', min: 20, max: 24, schritt: 0.5, symbol: 'temperatur' },
  ];
  assert.equal(baue(frisch(mittag, { schalter })).schalter, null, 'ohne venus keine Schalter');
  assert.equal(baue(frisch(mittag, { venus, schalter: [] })).schalter, null, 'leer: keine Schalter');
  const e = frisch(mittag, { venus, schalter });
  e.roh.schalter = { werte: { 103: { an: true, wert: null, min: null, max: null }, 100: { an: null, wert: 21.5, min: 18, max: 23 } }, zeit: JETZT - 1000, verbunden: true };
  const s = baue(e);
  assert.deepEqual(s.schalter, [
    { name: 'Klingel', art: 'schalter', symbol: 'klingel', an: true, wert: null, min: null, max: null, schritt: null, alt: false },
    { name: 'Kinderzimmer', art: 'temperatur', symbol: 'temperatur', an: null, wert: 21.5, min: 20, max: 23, schritt: 0.5, alt: false },
  ]);
  const text = JSON.stringify(s);
  assert.ok(!/192\.0\.2\.11|instanz|"103"|c0ffee/.test(text));
  e.roh.schalter.verbunden = false;
  assert.ok(baue(e).schalter.every((x) => x.alt));
  e.roh.schalter.verbunden = true;
  e.roh.schalter.zeit = JETZT - 120001;
  assert.ok(baue(e).schalter.every((x) => x.alt));
  delete e.roh.schalter;
  assert.ok(baue(e).schalter.every((x) => x.alt && x.an === null), 'ohne Rohdaten: alt');
});

test('ohneaussen: ohne Räume in der Einstellung ist die Zeile leer, die Außentemperatur bleibt im Wetter', () => {
  const ohne = { ...E, raeume: {} };
  assert.deepEqual(baue({ ...frisch(abend), E: ohne }).temperaturen, []);
  const s = baue({ roh: { evcc: null, wpapp: null, teslable: null }, zeiten: { evcc: null, wpapp: null, teslable: null }, jetzt: JETZT, E: ohne });
  assert.deepEqual(s.temperaturen, []);
  assert.equal(baue({ ...frisch(abend), E: ohne }).wetter.temp, abendAussen);
});
