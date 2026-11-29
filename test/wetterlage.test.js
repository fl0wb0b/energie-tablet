'use strict';
// Wetterdienst im Stand: Rangfolge WP-App / Wetterdienst / evcc, Alter 3 h (grau) und 24 h (nicht mehr verwendet),
// Kopf (Symbol und Wort nach WMO-Code), detail.wetter mit Niederschlag je Stunde und Werten je Tag.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stand = require('../src/stand.js');
const wd = require('../src/quellen/wetterdienst.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const JETZT = vorlage('zeit.json').evcc_abend_ms;
const wpapp = vorlage('wpapp.json');
const DIENST = { t: JETZT - 600000, daten: wd.lese(vorlage('openmeteo.json'), JETZT) };
const H = 3600000;
const mitternacht = (ms, plus = 0) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + plus); return d.getTime(); };

// evcc mit Temperaturvorhersage ([beginn, ende, wert] in Unix-Sekunden, 15 Minuten, erdacht)
function evccMitTemp() {
  const a = vorlage('evcc_mittag.json');
  const s0 = Math.floor(JETZT / 900000) * 900 - 3600;
  a.forecast.temperature = Array.from({ length: 200 }, (_, i) => [s0 + i * 900, s0 + (i + 1) * 900, Math.round(20 * Math.sin(i / 20)) / 10]);
  return a;
}
const eingabe = ({ dienst = DIENST, wp = true, evcc = true } = {}) => ({
  roh: { evcc: evccMitTemp(), wpapp: wp ? wpapp : null, teslable: null, wetterdienst: dienst },
  zeiten: { evcc: evcc ? JETZT : JETZT - 60000, wpapp: wp ? JETZT : null, teslable: null },
  jetzt: JETZT,
  E,
});

test('Auswahl: bis 3 h frisch, bis 24 h grau (alt), danach nicht mehr verwendet', () => {
  assert.equal(wd.auswahl(null, JETZT), null);
  assert.equal(wd.auswahl({ t: 'x', daten: DIENST.daten }, JETZT), null);
  assert.equal(wd.auswahl({ t: JETZT - 3 * H, daten: DIENST.daten }, JETZT).alt, false);
  assert.equal(wd.auswahl({ t: JETZT - 3 * H - 1, daten: DIENST.daten }, JETZT).alt, true);
  assert.equal(wd.auswahl({ t: JETZT - 24 * H, daten: DIENST.daten }, JETZT).alt, true);
  assert.equal(wd.auswahl({ t: JETZT - 24 * H - 1, daten: DIENST.daten }, JETZT), null);
});

test('Kopf: Symbol und Wort nach WMO-Code, Tag/Nacht nach is_day; Temperatur von der WP-App, solange sie frisch ist', () => {
  const s = stand.baue(eingabe());
  assert.equal(s.wetter.code, 61, 'Regen am Abend');
  assert.equal(s.wetter.tag, false, 'is_day 0');
  assert.equal(s.wetter.temp, Math.round(wpapp.wetter.temp.wert * 10) / 10, 'am Haus gemessen');
  assert.equal(s.wetter.alt, false);
  // WP-App fehlt: Temperatur vom Wetterdienst
  const o = stand.baue(eingabe({ wp: false }));
  assert.equal(o.wetter.temp, DIENST.daten.jetzt.temp);
  assert.equal(o.wetter.wolken, 90);
  assert.equal(o.wetter.code, 61);
  // Wetterdienst alt (über 3 h): grau
  const alt = stand.baue(eingabe({ wp: false, dienst: { ...DIENST, t: JETZT - 4 * H } }));
  assert.equal(alt.wetter.alt, true);
  // über 24 h: wie ohne Wetterdienst (ohne WP-App kein Wetter im Kopf)
  assert.equal(stand.baue(eingabe({ wp: false, dienst: { ...DIENST, t: JETZT - 25 * H } })).wetter, null);
  // ohne Wetterdienst wie bisher: Code null, Tag aus der Prognose von evcc
  const ohne = stand.baue(eingabe({ dienst: null }));
  assert.equal(ohne.wetter.code, null);
  assert.deepEqual(Object.keys(ohne.wetter).sort(), ['alt', 'code', 'tag', 'temp', 'wolken']);
});

test('detail.wetter mit Wetterdienst: Verlauf ab jetzt aus den Stunden, Niederschlag je Stunde, Tage mit Code und Summe', () => {
  const w = stand.baue(eingabe()).detail.wetter;
  assert.equal(w.quelle, 'wetterdienst');
  assert.equal(w.vorhersage_alt, false);
  assert.equal(w.verlauf[0][0], 0);
  assert.ok(w.verlauf.length > 140 && w.verlauf.length <= 170, String(w.verlauf.length));
  for (let i = 1; i < w.verlauf.length; i++) assert.ok(w.verlauf[i][0] > w.verlauf[i - 1][0]);
  // Niederschlag: [von h, bis h, mm, %, Schnee], ab der laufenden Stunde
  assert.ok(Array.isArray(w.regen) && w.regen.length > 140);
  assert.deepEqual(w.regen[0].slice(0, 1), [0]);
  assert.equal(w.regen[0][2], 0.6);
  assert.equal(w.regen[0][3], 70);
  assert.equal(w.regen[0][4], false);
  assert.equal(w.regen[1][0], w.regen[0][1]);
  // Tage: sieben, heute zuerst
  assert.equal(w.tage.length, 7);
  assert.equal(w.tage[0].beginn, mitternacht(JETZT));
  assert.deepEqual(Object.keys(w.tage[0]).sort(), ['auf', 'beginn', 'code', 'max_c', 'min_c', 'mm', 'p', 'schnee_cm', 'sonne_wh', 'unter']);
  assert.deepEqual([w.tage[0].code, w.tage[0].mm, w.tage[0].p, w.tage[2].mm], [61, 4.2, 70, 7.8]);
  assert.deepEqual(w.tage.map((t) => t.sonne_wh).slice(3), [null, null, null, null], 'Sonnenertrag nur, wo evcc ihn liefert');
  assert.deepEqual(w.regen_heute, { mm: 4.2, p: 70 });
  // jetzt bleibt von der WP-App
  assert.equal(w.temp, Math.round(wpapp.wetter.temp.wert * 10) / 10);
  assert.equal(w.code, 61);
  const text = JSON.stringify(stand.baue(eingabe()));
  for (const x of ['open-meteo', 'latitude', 'longitude', 'elevation']) assert.ok(!text.includes(x), x);
});

test('detail.wetter: ohne WP-App jetzt vom Wetterdienst (Taupunkt berechnet); alt über 3 h; ohne Dienst wie bisher (evcc)', () => {
  const w = stand.baue(eingabe({ wp: false })).detail.wetter;
  assert.deepEqual([w.temp, w.rh, w.wind, w.wolken], [DIENST.daten.jetzt.temp, 91, 3.4, 90]);
  assert.ok(typeof w.taupunkt === 'number' && w.taupunkt < w.temp && w.taupunkt > w.temp - 3, String(w.taupunkt));
  const alt = stand.baue(eingabe({ wp: false, dienst: { ...DIENST, t: JETZT - 5 * H } })).detail.wetter;
  assert.equal(alt.vorhersage_alt, true);
  assert.equal(alt.alt, true);
  const ohne = stand.baue(eingabe({ dienst: null })).detail.wetter;
  assert.equal(ohne.quelle, 'evcc');
  assert.equal(ohne.regen, null);
  assert.equal(ohne.regen_heute, null);
  assert.ok(ohne.tage.length >= 3 && ohne.tage.every((t) => t.code === null && t.mm === null));
  // ohne evcc und ohne Dienst: gar keine Vorhersage
  const nichts = stand.baue(eingabe({ dienst: null, evcc: false })).detail.wetter;
  assert.deepEqual([nichts.quelle, nichts.verlauf, nichts.regen], [null, null, null]);
  // ohne evcc mit Dienst: Vorhersage vom Dienst, Sonnenertrag fehlt
  const nurDienst = stand.baue(eingabe({ evcc: false })).detail.wetter;
  assert.equal(nurDienst.quelle, 'wetterdienst');
  assert.ok(nurDienst.tage.every((t) => t.sonne_wh === null));
});

test('Schnee: Stunden mit Schnee sind als Schnee markiert (Wasser aus Schnee mindestens die Hälfte)', () => {
  assert.equal(wd.istSchnee(1.4, 1), true);
  assert.equal(wd.istSchnee(3, 0.5), false);
  assert.equal(wd.istSchnee(0, 0), false);
  assert.equal(wd.istSchnee(null, 2), true);
  assert.equal(wd.istSchnee(1, null), false);
  const om = vorlage('openmeteo.json');
  om.hourly.snowfall = om.hourly.snowfall.map((_, i) => (om.hourly.precipitation[i] > 0 ? om.hourly.precipitation[i] : 0));
  const w = stand.baue({ ...eingabe(), roh: { ...eingabe().roh, wetterdienst: { t: JETZT, daten: wd.lese(om, JETZT) } } }).detail.wetter;
  assert.equal(w.regen[0][4], true);
});
