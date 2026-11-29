'use strict';
// Zellspannungen vom Broker der Victron-Anlage: genau drei Themen, + an der Stelle der Kennung, Grenzen, Alter.
// Die Kennung in diesen Tests ist erdacht.
const test = require('node:test');
const assert = require('node:assert/strict');
const venus = require('../src/quellen/venus.js');

const K = 'c0ffee000000';
const th = (ende, akku = 512, k = K) => `N/${k}/battery/${akku}/${ende}`;
const js = (v) => JSON.stringify({ value: v });

test('Themen: genau die drei, mit + an der Stelle der Kennung, Instanz aus der Konfiguration', () => {
  const v = venus.erstelle({ akku: 512 });
  assert.deepEqual(v.themen, [
    'N/+/battery/512/System/MinCellVoltage',
    'N/+/battery/512/System/MaxCellVoltage',
    'N/+/battery/512/Dc/0/Voltage',
  ]);
  assert.ok(v.themen.every((t) => !t.includes('#') && t.split('/')[1] === '+'));
  assert.equal(venus.erstelle({ akku: 279 }).themen[0], 'N/+/battery/279/System/MinCellVoltage');
});

test('Werte aus {"value": …}, gespeichert ohne Kennung; Zeit aus dem Empfang', () => {
  const v = venus.erstelle({ akku: 512 });
  assert.deepEqual(v.werte(), { zelle_min_v: null, zelle_max_v: null, spannung_v: null });
  assert.equal(v.zeit(), null);
  v.nachricht(th('System/MinCellVoltage'), js(3.312), false, 1000);
  v.nachricht(th('System/MaxCellVoltage'), js(3.341), false, 2000);
  v.nachricht(th('Dc/0/Voltage'), js(53.12), false, 3000);
  assert.deepEqual(v.werte(), { zelle_min_v: 3.312, zelle_max_v: 3.341, spannung_v: 53.12 });
  assert.equal(v.zeit(), 3000);
  assert.ok(!JSON.stringify(v.werte()).includes(K));
  // andere Kennung (zweite Anlage am selben Broker wäre ebenso +): gilt
  v.nachricht(th('System/MinCellVoltage', 512, 'abc123'), js(3.3), false, 4000);
  assert.equal(v.werte().zelle_min_v, 3.3);
  // werte() ist eine Kopie
  const w = v.werte(); w.zelle_min_v = 9;
  assert.equal(v.werte().zelle_min_v, 3.3);
});

test('Andere Themen werden verworfen: andere Instanz, mehr Teile, anderes Ende, Befehle, Platzhalter', () => {
  const v = venus.erstelle({ akku: 512 });
  const falsch = [
    th('System/MinCellVoltage', 513),
    `${th('System/MinCellVoltage')}/x`,
    `${th('Dc/0/Voltage')}/set`,
    th('System/MinCellTemperature'),
    th('Dc/0/Current'),
    th('Dc/1/Voltage'),
    th('Soc'),
    `R/${K}/battery/512/System/MinCellVoltage`,
    `W/${K}/battery/512/System/MinCellVoltage`,
    `N/${K}/system/0/Dc/Battery/Voltage`,
    'N/+/battery/512/System/MinCellVoltage',
    'N/#/battery/512/System/MinCellVoltage',
    'N//battery/512/System/MinCellVoltage',
    `N/${K}/vebus/512/Dc/0/Voltage`,
    `N/${K}/battery/512`,
    `x/N/${K}/battery/512/System/MinCellVoltage`,
  ];
  for (const t of falsch) v.nachricht(t, js(3.3), false, 1000);
  v.nachricht(null, js(3.3), false, 1000);
  assert.deepEqual(v.werte(), { zelle_min_v: null, zelle_max_v: null, spannung_v: null });
  assert.equal(v.zeit(), null);
});

test('Grenzen: Zelle 0 bis 5 V, gesamt 0 bis 100 V, sonst null; kaputte Nutzlast null', () => {
  const v = venus.erstelle({ akku: 512 });
  const probe = (ende, wert) => { v.nachricht(th(ende), typeof wert === 'string' ? wert : js(wert), false, 1); return v.werte(); };
  assert.equal(probe('System/MinCellVoltage', 0).zelle_min_v, 0);
  assert.equal(probe('System/MinCellVoltage', 5).zelle_min_v, 5);
  assert.equal(probe('System/MinCellVoltage', 5.001).zelle_min_v, null);
  assert.equal(probe('System/MaxCellVoltage', -0.1).zelle_max_v, null);
  assert.equal(probe('System/MaxCellVoltage', 3.4).zelle_max_v, 3.4);
  assert.equal(probe('Dc/0/Voltage', 100).spannung_v, 100);
  assert.equal(probe('Dc/0/Voltage', 100.1).spannung_v, null);
  assert.equal(probe('Dc/0/Voltage', -1).spannung_v, null);
  for (const kaputt of ['3.3', '{"value":null}', '{"value":"3.3"}', '{}', '[3.3]', 'null', '', '{"value":']) {
    probe('Dc/0/Voltage', 50);
    assert.equal(probe('Dc/0/Voltage', kaputt).spannung_v, null, kaputt);
  }
});

test('Alter: nach 120 s ohne Nachricht alt; ohne Werte nie alt; leere() nach Verbindungsverlust', () => {
  const v = venus.erstelle({ akku: 512 });
  assert.equal(venus.ALT_MS, 120000);
  assert.equal(venus.istAlt(v.werte(), v.zeit(), 999999), false, 'ohne Werte nicht alt');
  v.nachricht(th('System/MinCellVoltage'), js(3.31), false, 10_000);
  assert.equal(venus.istAlt(v.werte(), v.zeit(), 130_000), false);
  assert.equal(venus.istAlt(v.werte(), v.zeit(), 130_001), true);
  // eine gespeicherte Nachricht schiebt die Zeit nicht vor
  v.nachricht(th('System/MaxCellVoltage'), js(3.35), true, 200_000);
  assert.equal(v.werte().zelle_max_v, 3.35);
  assert.equal(v.zeit(), 10_000);
  v.nachricht(th('Dc/0/Voltage'), js(53.1), false, 200_000);
  assert.equal(venus.istAlt(v.werte(), v.zeit(), 200_000), false);
  assert.equal(venus.istAlt(v.werte(), null, 200_000), true, 'Werte ohne Zeit gelten als alt');
  v.leere();
  assert.deepEqual(v.werte(), { zelle_min_v: null, zelle_max_v: null, spannung_v: null });
  assert.equal(v.zeit(), null);
});
