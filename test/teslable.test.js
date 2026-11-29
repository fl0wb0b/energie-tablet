'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const teslable = require('../src/quellen/teslable.js');

const antwort = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'teslable_status.json'), 'utf8'));
const E = { autos: [{ name: 'Model 3', bild: 'a', modell: '3' }, { name: 'Model Y', bild: 'b', modell: 'Y' }] };
const fahrzeuge = (a) => a.response.response.vehicles;

test('Vorlage: beide Autos mit Ladestand, Reichweite in km, Zeit aus updated_at', () => {
  const r = teslable.lese(antwort(), E);
  assert.deepEqual(Object.keys(r), ['Model 3', 'Model Y']);
  assert.deepEqual(r['Model 3'], { name: 'Model 3', soc: 34, km: 138, laedt: false, t: Date.parse('2026-11-29T13:49:04.484+01:00'), schlaeft: true });
  assert.equal(r['Model Y'].soc, 64);
  assert.equal(r['Model Y'].km, 283);
  assert.equal(r['Model Y'].laedt, false);
  assert.equal(r['Model Y'].t, Date.parse('2026-11-26T22:24:01.285+01:00'));
});

test('Rückgabe enthält keine Fahrgestellnummer', () => {
  const text = JSON.stringify(teslable.lese(antwort(), E));
  assert.ok(!text.includes('TESTVIN') && !/vin/i.test(text));
});

test('Ladezustand Charging gilt als laedt', () => {
  const a = antwort();
  fahrzeuge(a)[0].charge_state.data.charging_state = 'Charging';
  assert.equal(teslable.lese(a, E)['Model 3'].laedt, true);
});

test('Antwort ohne vehicles, null, Text, Liste → null', () => {
  const a = antwort();
  delete a.response.response.vehicles;
  assert.equal(teslable.lese(a, E), null);
  for (const x of [null, undefined, 'text', 5, [], {}, { response: null }, { response: { response: null } }, { response: { response: { vehicles: 'x' } } }]) {
    assert.equal(teslable.lese(x, E), null, JSON.stringify(x));
  }
});

test('Fahrzeug ohne charge_state oder ohne data → alles null', () => {
  const a = antwort();
  delete fahrzeuge(a)[0].charge_state;
  delete fahrzeuge(a)[1].charge_state.data;
  const r = teslable.lese(a, E);
  assert.deepEqual(r['Model 3'], { name: 'Model 3', soc: null, km: null, laedt: null, t: null, schlaeft: true });
  assert.deepEqual(r['Model Y'], { name: 'Model Y', soc: null, km: null, laedt: null, t: null, schlaeft: true });
});

test('modell ohne passendes Fahrzeug → alles null', () => {
  const E2 = { autos: [{ name: 'Model S', bild: 'a', modell: 'S' }] };
  assert.deepEqual(teslable.lese(antwort(), E2), { 'Model S': { name: 'Model S', soc: null, km: null, laedt: null, t: null, schlaeft: null } });
});

test('vin kein Text oder nicht 17 Zeichen → Fahrzeug gilt nicht', () => {
  for (const vin of [123, null, 'XXX3TESTVIN00001', 'XXX3TESTVIN0000012']) {
    const a = antwort();
    fahrzeuge(a)[0].vin = vin;
    assert.equal(teslable.lese(a, E)['Model 3'].soc, null, String(vin));
  }
});

test('battery_level als Text → soc null, die übrigen Werte bleiben', () => {
  const a = antwort();
  fahrzeuge(a)[0].charge_state.data.battery_level = '34';
  const r = teslable.lese(a, E)['Model 3'];
  assert.equal(r.soc, null);
  assert.equal(r.km, 138);
});

test('battery_range keine Zahl → km null; unendlich zählt nicht', () => {
  const a = antwort();
  fahrzeuge(a)[0].charge_state.data.battery_range = 'viel';
  fahrzeuge(a)[1].charge_state.data.battery_range = null;
  const r = teslable.lese(a, E);
  assert.equal(r['Model 3'].km, null);
  assert.equal(r['Model Y'].km, null);
  assert.equal(r['Model Y'].soc, 64);
});

test('updated_at unlesbar oder fehlt → t null', () => {
  const a = antwort();
  fahrzeuge(a)[0].charge_state.updated_at = 'gestern';
  delete fahrzeuge(a)[1].charge_state.updated_at;
  const r = teslable.lese(a, E);
  assert.equal(r['Model 3'].t, null);
  assert.equal(r['Model Y'].t, null);
  assert.equal(r['Model 3'].soc, 34);
});

test('E ohne autos → leeres Ergebnis', () => {
  assert.deepEqual(teslable.lese(antwort(), {}), {});
});

test('sleep_status: asleep → schläft, awake → wach, sonst unbekannt', () => {
  for (const [w, erwartet] of [['asleep', true], ['ASLEEP', true], ['awake', false], ['Awake', false], ['offline', null], [null, null], [5, null], [undefined, null]]) {
    const a = antwort();
    if (w === undefined) delete fahrzeuge(a)[0].sleep_status; else fahrzeuge(a)[0].sleep_status = w;
    assert.equal(teslable.lese(a, E)['Model 3'].schlaeft, erwartet, String(w));
  }
});
