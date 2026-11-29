'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lese } = require('../src/quellen/wpapp.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'einstellungen.beispiel.json'), 'utf8'));
const wp = vorlage('wpapp.json');

test('lese: Außen zuerst, dann Räume in Reihenfolge von E.raeume', () => {
  const t = lese(wp, E);
  assert.equal(t[0].name, 'Außen');
  assert.equal(t[0].c, wp.wetter.temp.wert);
  assert.equal(t[0].alt, false);
  assert.deepEqual(t.slice(1).map((x) => x.name), ['Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.deepEqual(t.slice(1).map((x) => x.c), [24.0, 20.5, 23.4, 21.0]);
  assert.equal(t.find((x) => x.name === 'Kind oben').alt, true);
  assert.equal(t.find((x) => x.name === 'Wohnen').alt, false);
});

test('lese: Antwort unter daten, Unsinn ergibt null', () => {
  assert.equal(lese({ daten: wp }, E)[0].c, wp.wetter.temp.wert);
  for (const x of ['x', null, undefined, 5, [], {}, { daten: 'x' }, { foo: 1 }]) assert.equal(lese(x, E), null);
});

test('lese: Raum fehlt in der Antwort oder ema keine Zahl', () => {
  const o = { ...wp, raeume: wp.raeume.filter((r) => r.id !== 'schlaf') };
  const s = lese(o, E).find((x) => x.name === 'Schlafen');
  assert.deepEqual(s, { name: 'Schlafen', c: null, alt: true });
  const o2 = { ...wp, raeume: wp.raeume.map((r) => (r.id === 'wohn' ? { ...r, ema: '24' } : r)) };
  assert.deepEqual(lese(o2, E).find((x) => x.name === 'Wohnen'), { name: 'Wohnen', c: null, alt: true });
});

test('lese: Außentemperatur fehlt oder ist keine Zahl', () => {
  assert.equal(lese({ raeume: wp.raeume }, E)[0].c, null);
  assert.equal(lese({ ...wp, wetter: { temp: { wert: 'kalt' } } }, E)[0].c, null);
  assert.equal(lese({ ...wp, wetter: {} }, E)[0].c, null);
});

test('lese: nur wetter oder nur raeume genügt; unbekannte Räume fehlen', () => {
  assert.equal(lese({ wetter: wp.wetter }, E).length, 5);
  assert.equal(lese({ raeume: [{ id: 'keller', name: 'Keller', ema: 15, frisch: true }] }, { raeume: { wohn: 'Wohnen' } }).length, 2);
  const t = lese(wp, { raeume: { wohn: 'Wohnen' } });
  assert.deepEqual(t.map((x) => x.name), ['Außen', 'Wohnen']);
});
