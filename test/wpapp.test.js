'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lese } = require('../src/quellen/wpapp.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'einstellungen.beispiel.json'), 'utf8'));
const wp = vorlage('wpapp.json');
const JETZT = vorlage('zeit.json').evcc_abend_ms;

test('lese: Außen zuerst, dann Räume in Reihenfolge von E.raeume', () => {
  const t = lese(wp, E, JETZT);
  assert.equal(t[0].name, 'Außen');
  assert.equal(t[0].c, wp.wetter.temp.wert);
  assert.equal(t[0].alt, false);
  assert.deepEqual(t.slice(1).map((x) => x.name), ['Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.deepEqual(t.slice(1).map((x) => x.c), [24.0, 20.5, 23.4, 21.0]);
  assert.equal(t.find((x) => x.name === 'Kind oben').alt, true);
  assert.equal(t.find((x) => x.name === 'Wohnen').alt, false);
});

test('lese: Antwort unter daten, Unsinn ergibt null', () => {
  assert.equal(lese({ daten: wp }, E, JETZT)[0].c, wp.wetter.temp.wert);
  for (const x of ['x', null, undefined, 5, [], {}, { daten: 'x' }, { foo: 1 }]) assert.equal(lese(x, E, JETZT), null);
});

test('lese: Raum fehlt in der Antwort oder ema keine Zahl', () => {
  const o = { ...wp, raeume: wp.raeume.filter((r) => r.id !== 'schlaf') };
  const s = lese(o, E, JETZT).find((x) => x.name === 'Schlafen');
  assert.deepEqual(s, { name: 'Schlafen', c: null, alt: true });
  const o2 = { ...wp, raeume: wp.raeume.map((r) => (r.id === 'wohn' ? { ...r, ema: '24' } : r)) };
  assert.deepEqual(lese(o2, E, JETZT).find((x) => x.name === 'Wohnen'), { name: 'Wohnen', c: null, alt: true });
});

test('lese: Außentemperatur fehlt oder ist keine Zahl', () => {
  assert.equal(lese({ raeume: wp.raeume }, E, JETZT)[0].c, null);
  assert.equal(lese({ ...wp, wetter: { temp: { wert: 'kalt' } } }, E, JETZT)[0].c, null);
  assert.equal(lese({ ...wp, wetter: {} }, E, JETZT)[0].c, null);
});

test('lese: nur wetter oder nur raeume genügt; unbekannte Räume fehlen', () => {
  assert.equal(lese({ wetter: wp.wetter }, E, JETZT).length, 5);
  assert.equal(lese({ raeume: [{ id: 'keller', name: 'Keller', ema: 15, frisch: true }] }, { raeume: { wohn: 'Wohnen' } }, JETZT).length, 2);
  const t = lese(wp, { raeume: { wohn: 'Wohnen' } }, JETZT);
  assert.deepEqual(t.map((x) => x.name), ['Außen', 'Wohnen']);
});

test('W3: Außentemperatur hat ein Alter: frisch false, über 60 min und ohne t true', () => {
  const mitT = (t) => ({ ...wp, wetter: { temp: { wert: 0.65, ...(t === undefined ? {} : { t }) } } });
  assert.equal(lese(wp, E, JETZT)[0].alt, false); // Vorlage: 9 min alt
  assert.equal(lese(mitT(JETZT - 3600000), E, JETZT)[0].alt, false); // genau 60 min
  assert.equal(lese(mitT(JETZT - 3600001), E, JETZT)[0].alt, true);
  assert.equal(lese(mitT(JETZT - 61 * 60000), E, JETZT)[0].alt, true);
  assert.equal(lese(mitT(undefined), E, JETZT)[0].alt, true);
  assert.equal(lese(mitT('heute'), E, JETZT)[0].alt, true);
  assert.equal(lese(mitT(null), E, JETZT)[0].alt, true);
  assert.equal(lese(wp, E)[0].alt, true); // ohne jetzt kein Alter bekannt
  assert.equal(lese(mitT(JETZT - 61 * 60000), E, JETZT)[0].c, 0.65); // Wert bleibt, nur alt
});
