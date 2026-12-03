'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lese } = require('../src/quellen/wpapp.js');
const T = (...a) => { const r = lese(...a); return r && r.temperaturen; }; // nur die Temperaturliste

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const wp = vorlage('wpapp.json');
const JETZT = vorlage('zeit.json').evcc_abend_ms;

test('lese: nur die Räume in Reihenfolge von E.raeume, keine Außentemperatur in der Liste', () => {
  const t = T(wp, E, JETZT);
  assert.ok(!t.some((x) => x.name === 'Außen'));
  assert.deepEqual(t.map((x) => x.name), ['Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.deepEqual(t.map((x) => x.c), [24.0, 20.5, 23.4, 21.0]);
  assert.equal(lese(wp, E, JETZT).wetter.temp, wp.wetter.temp.wert); // die Außentemperatur bleibt im Wetter
  assert.equal(t.find((x) => x.name === 'Kind oben').alt, true);
  assert.equal(t.find((x) => x.name === 'Wohnen').alt, false);
});

test('lese: Antwort unter daten, Unsinn ergibt null', () => {
  assert.equal(T({ daten: wp }, E, JETZT)[0].c, 24.0);
  for (const x of ['x', null, undefined, 5, [], {}, { daten: 'x' }, { foo: 1 }]) assert.equal(lese(x, E, JETZT), null);
});

test('lese: Raum fehlt in der Antwort oder ema keine Zahl', () => {
  const o = { ...wp, raeume: wp.raeume.filter((r) => r.id !== 'schlaf') };
  const s = T(o, E, JETZT).find((x) => x.name === 'Schlafen');
  assert.deepEqual(s, { name: 'Schlafen', c: null, alt: true, eis: false });
  const o2 = { ...wp, raeume: wp.raeume.map((r) => (r.id === 'wohn' ? { ...r, ema: '24' } : r)) };
  assert.deepEqual(T(o2, E, JETZT).find((x) => x.name === 'Wohnen'), { name: 'Wohnen', c: null, alt: true, eis: false });
});

test('lese: Außentemperatur fehlt oder ist keine Zahl (nur im Wetter, die Raumliste bleibt)', () => {
  assert.equal(lese({ raeume: wp.raeume }, E, JETZT).wetter, null);
  assert.equal(lese({ ...wp, wetter: { temp: { wert: 'kalt' } } }, E, JETZT).wetter, null);
  assert.equal(lese({ ...wp, wetter: {} }, E, JETZT).wetter, null);
  assert.equal(T({ ...wp, wetter: {} }, E, JETZT).length, 4);
});

test('lese: nur wetter oder nur raeume genügt; unbekannte Räume fehlen', () => {
  assert.equal(T({ wetter: wp.wetter }, E, JETZT).length, 4);
  assert.equal(T({ raeume: [{ id: 'keller', name: 'Keller', ema: 15, frisch: true }] }, { raeume: { wohn: 'Wohnen' } }, JETZT).length, 1);
  const t = T(wp, { raeume: { wohn: 'Wohnen' } }, JETZT);
  assert.deepEqual(t.map((x) => x.name), ['Wohnen']);
});

test('W3: Außentemperatur hat ein Alter: frisch false, über 60 min und ohne t true', () => {
  const W = (...a) => lese(...a).wetter;
  const mitT = (t) => ({ ...wp, wetter: { temp: { wert: 0.65, ...(t === undefined ? {} : { t }) } } });
  assert.equal(W(wp, E, JETZT).alt, false); // Vorlage: 9 min alt
  assert.equal(W(mitT(JETZT - 3600000), E, JETZT).alt, false); // genau 60 min
  assert.equal(W(mitT(JETZT - 3600001), E, JETZT).alt, true);
  assert.equal(W(mitT(JETZT - 61 * 60000), E, JETZT).alt, true);
  assert.equal(W(mitT(undefined), E, JETZT).alt, true);
  assert.equal(W(mitT('heute'), E, JETZT).alt, true);
  assert.equal(W(mitT(null), E, JETZT).alt, true);
  assert.equal(W(wp, E).alt, true); // ohne jetzt kein Alter bekannt
  assert.equal(W(mitT(JETZT - 61 * 60000), E, JETZT).temp, 0.65); // Wert bleibt, nur alt
});

test('lese: Ergebnis hat temperaturen, wetter und jetzt', () => {
  assert.deepEqual(Object.keys(lese(wp, E, JETZT)).sort(), ['jetzt', 'temperaturen', 'wetter']);
});

test('Jetzt (Wetter-Ansicht): Temperatur, Bewölkung, Luftfeuchte, Wind, Taupunkt; alt, sobald ein vorhandener Wert alt ist', () => {
  const t = JETZT - 60000;
  const mit = (wetter) => lese({ ...wp, wetter }, E, JETZT).jetzt;
  assert.deepEqual(mit({ temp: { wert: -3.2, t }, wolken: { wert: 12, t }, rh: { wert: 81, t }, wind: { wert: 3.4, t }, taupunkt: { wert: -5.9, t } }),
    { temp: -3.2, wolken: 12, rh: 81, wind: 3.4, taupunkt: -5.9, alt: false });
  assert.deepEqual(lese(wp, E, JETZT).jetzt, { temp: 0.65, wolken: 55, rh: null, wind: null, taupunkt: null, alt: false }, 'Vorlage ohne die neuen Felder');
  assert.equal(mit({ temp: { wert: 1, t }, rh: { wert: 80, t: JETZT - 3600001 } }).alt, true, 'Luftfeuchte alt');
  assert.equal(mit({ temp: { wert: 1, t }, wind: { wert: 2 } }).alt, true, 'Wind ohne Zeit');
  assert.equal(mit({ temp: { wert: 1, t }, taupunkt: { wert: 'x', t: 0 } }).alt, false, 'kein Wert zählt nicht');
  assert.deepEqual(mit({ wind: { wert: 0, t } }), { temp: null, wolken: null, rh: null, wind: 0, taupunkt: null, alt: false });
  assert.equal(mit({}), null);
  assert.equal(mit({ prognose: { f1: 2 } }), null, 'sonst nichts aus der WP-App');
  assert.equal(lese({ raeume: wp.raeume }, E, JETZT).jetzt, null);
});

test('Wetter: Temperatur und Bewölkung mit Alter wie die Außentemperatur', () => {
  assert.deepEqual(lese(wp, E, JETZT).wetter, { temp: 0.65, wolken: 55, alt: false });
  const mit = (wetter) => lese({ ...wp, wetter }, E, JETZT).wetter;
  const t = JETZT - 60000;
  assert.deepEqual(mit({ temp: { wert: -3.2, t }, wolken: { wert: 12, t }, wind: { wert: 3 }, rh: { wert: 80 }, prognose: { f1: -3 } }), { temp: -3.2, wolken: 12, alt: false });
  assert.deepEqual(mit({ temp: { wert: 1, t: JETZT - 3600000 }, wolken: { wert: 1, t: JETZT - 3600000 } }).alt, false, 'genau 60 min');
  assert.equal(mit({ temp: { wert: 1, t: JETZT - 3600001 }, wolken: { wert: 1, t } }).alt, true, 'Temperatur alt');
  assert.equal(mit({ temp: { wert: 1, t }, wolken: { wert: 1, t: JETZT - 3600001 } }).alt, true, 'Bewölkung alt');
  assert.equal(mit({ temp: { wert: 1, t }, wolken: { wert: 1 } }).alt, true, 'ohne Zeit alt');
  assert.deepEqual(mit({ temp: { wert: 1, t } }), { temp: 1, wolken: null, alt: false }, 'ohne Bewölkung');
  assert.deepEqual(mit({ wolken: { wert: 90, t } }), { temp: null, wolken: 90, alt: false }, 'ohne Temperatur');
  assert.equal(mit({ temp: { wert: 'kalt', t }, wolken: { wert: '9' } }), null, 'ohne Werte: null');
  assert.equal(mit({}), null);
  assert.equal(lese({ raeume: wp.raeume }, E, JETZT).wetter, null);
});

test('lese: gemessener Wert (ist.wert) vor ema, ohne Messung ema (03.12.2026: Zeile lag bis 0,7 K neben der Raumtemperatur)', () => {
  const T = (raeume) => lese({ raeume }, { raeume: { wohn: 'Wohnen' } }, JETZT).temperaturen[0].c;
  assert.equal(T([{ id: 'wohn', ist: { wert: 22.88, t: JETZT }, ema: 22.2266, frisch: true }]), 22.9);
  assert.equal(T([{ id: 'wohn', ist: { wert: null, t: null }, ema: 22.2266, frisch: true }]), 22.2);
  assert.equal(T([{ id: 'wohn', ema: 21.04, frisch: true }]), 21);
  assert.equal(T([{ id: 'wohn', ist: { wert: 'warm' }, ema: 20.5, frisch: true }]), 20.5);
  assert.equal(T([{ id: 'wohn', ist: { wert: 23.1 }, frisch: true }]), 23.1);
});
