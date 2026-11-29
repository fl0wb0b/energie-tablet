'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { nummern, auto } = require('../src/quellen/proxy.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const fc = vorlage('proxy_full_charge.json');
const fzA = vorlage('proxy_fahrzeug_a.json');
const fzB = vorlage('proxy_fahrzeug_b.json');
const leer = (name) => ({ name, soc: null, km: null, laedt: null });
const mitState = (cs) => ({ response: { response: { charge_state: cs } } });

test('nummern: Namen und Nummern aus der Vorlage', () => {
  const n = nummern(fc);
  assert.deepEqual(n.map((x) => x.name).sort(), ['Model 3', 'Model Y']);
  assert.ok(n.every((x) => x.vin.startsWith('TESTVIN')));
});

test('nummern: Unsinn ergibt leere Liste, Einträge ohne Namen fallen weg', () => {
  for (const x of [null, undefined, 'x', 5, [], [{ name: 'a' }]]) assert.deepEqual(nummern(x), []);
  assert.deepEqual(nummern({ A: null, B: 'x', C: [], D: { name: '' }, E: { name: '  ' }, F: { name: 3 }, G: {} }), []);
  assert.deepEqual(nummern({ A: { name: 'Auto' }, B: 5 }), [{ vin: 'A', name: 'Auto' }]);
});

test('auto: Werte aus der Vorlage, Meilen in km, keine Fahrgestellnummer', () => {
  const cs = fzA.response.response.charge_state;
  const a = auto('Model 3', { status: 200, json: fzA });
  assert.equal(a.name, 'Model 3');
  assert.equal(a.soc, cs.battery_level);
  assert.equal(a.km, Math.round(cs.battery_range * 1.60934));
  assert.equal(a.laedt, cs.charging_state === 'Charging');
  assert.ok(!JSON.stringify(a).includes('TESTVIN'));
  const b = auto('Model Y', { status: 200, json: fzB });
  assert.equal(b.km, Math.round(fzB.response.response.charge_state.battery_range * 1.60934));
});

test('auto: laedt nur bei Charging', () => {
  for (const [z, erwartet] of [['Charging', true], ['Complete', false], ['Stopped', false], ['Disconnected', false]]) {
    const r = auto('X', { status: 200, json: mitState({ battery_level: 50, battery_range: 100, charging_state: z }) });
    assert.equal(r.laedt, erwartet, z);
  }
});

test('auto: Status ungleich 200 oder fehlender charge_state ergibt null', () => {
  assert.deepEqual(auto('Model Y', { status: 503, json: { error: 'x' } }), leer('Model Y'));
  assert.deepEqual(auto('M', { status: 404, json: fzA }), leer('M'));
  assert.deepEqual(auto('M', { status: 200, json: {} }), leer('M'));
  assert.deepEqual(auto('M', { status: 200, json: { response: {} } }), leer('M'));
  assert.deepEqual(auto('M', { status: 200, json: { response: { response: {} } } }), leer('M'));
  assert.deepEqual(auto('M', { status: 200, json: null }), leer('M'));
  assert.deepEqual(auto('M', null), leer('M'));
  assert.deepEqual(auto('M', undefined), leer('M'));
});

test('auto: Text oder Unendliches statt Zahl ergibt null', () => {
  const r = auto('M', { status: 200, json: mitState({ battery_level: '80', battery_range: Infinity, charging_state: 'Charging' }) });
  assert.deepEqual(r, { name: 'M', soc: null, km: null, laedt: true });
  const r2 = auto('M', { status: 200, json: mitState({ battery_level: NaN, battery_range: 'x' }) });
  assert.deepEqual(r2, { name: 'M', soc: null, km: null, laedt: false });
});
