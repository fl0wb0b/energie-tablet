'use strict';
// Wärmepumpe über MQTT (HeishaMon und Arbeitszahl): nur die genannten Themen, Werte als Zahl, Zeit der letzten Nachricht unter <wp>/main/.
const test = require('node:test');
const assert = require('node:assert/strict');
const wpmqtt = require('../src/quellen/wpmqtt.js');

const MAIN = ['Main_Outlet_Temp', 'Main_Inlet_Temp', 'Outside_Temp', 'Compressor_Freq', 'DHW_Temp', 'Defrosting_State',
  'ThreeWay_Valve_State', 'Heatpump_State', 'Operating_Mode_State'];

test('Themen: genau die neun Werte unter <wp>/main/ und das Thema der Arbeitszahl, keine Platzhalter', () => {
  const w = wpmqtt.erstelle();
  assert.deepEqual(w.themen, [...MAIN.map((n) => `panasonic_heat_pump/main/${n}`), 'panasonic/cop']);
  assert.ok(w.themen.every((t) => !/[#+]/.test(t)));
  const w2 = wpmqtt.erstelle({ wurzel: 'haus/wp', cop: 'haus/cop' });
  assert.equal(w2.themen[0], 'haus/wp/main/Main_Outlet_Temp');
  assert.equal(w2.themen[w2.themen.length - 1], 'haus/cop');
});

test('Werte: Text → Zahl, unbekannt null; Zeit nur aus Nachrichten unter <wp>/main/', () => {
  const w = wpmqtt.erstelle();
  const leer = w.werte();
  assert.deepEqual(Object.keys(leer), [...MAIN, 'cop']);
  assert.ok(Object.values(leer).every((v) => v === null));
  assert.equal(w.zeit(), null);
  w.nachricht('panasonic/cop', '3.8', false, 1000);
  assert.equal(w.werte().cop, 3.8);
  assert.equal(w.zeit(), null, 'die Arbeitszahl allein zählt nicht für das Alter');
  w.nachricht('panasonic_heat_pump/main/Main_Outlet_Temp', '34.5', true, 2000);
  w.nachricht('panasonic_heat_pump/main/Compressor_Freq', '38', false, 3000);
  w.nachricht('panasonic_heat_pump/main/Outside_Temp', '-2.5', false, 3500);
  assert.equal(w.werte().Main_Outlet_Temp, 34.5);
  assert.equal(w.werte().Compressor_Freq, 38);
  assert.equal(w.werte().Outside_Temp, -2.5);
  assert.equal(w.zeit(), 3500);
  w.nachricht('panasonic_heat_pump/main/DHW_Temp', 'kaputt', false, 4000);
  assert.equal(w.werte().DHW_Temp, null, 'keine Zahl: null');
  w.nachricht('panasonic_heat_pump/main/DHW_Temp', '', false, 4100);
  assert.equal(w.werte().DHW_Temp, null);
});

test('Nur die genannten Themen werden gespeichert, nichts sonst aus <wp>/', () => {
  const w = wpmqtt.erstelle();
  w.nachricht('panasonic_heat_pump/main/Water_Pressure', '1.6', false, 1000);
  w.nachricht('panasonic_heat_pump/main/Error', 'H23', false, 1000);
  w.nachricht('panasonic_heat_pump/commands/SetHeatpump', '1', false, 1000);
  w.nachricht('panasonic_heat_pump/main/Main_Outlet_Temp/x', '1', false, 1000);
  w.nachricht('panasonic_heat_pump/main/__proto__', '1', false, 1000);
  w.nachricht('panasonic_heat_pump/main/Main_Outlet_Temp/set', '1', false, 1000);
  w.nachricht('panasonic/cop/set', '9', false, 1000);
  w.nachricht(`panasonic_heat_pump/main/${'a/'.repeat(5000)}x`, '1', false, 1000);
  w.nachricht('evcc/site/pvPower', '1', false, 1000);
  assert.ok(Object.values(w.werte()).every((v) => v === null));
  assert.deepEqual(Object.keys(w.werte()), [...MAIN, 'cop']);
  assert.equal(w.zeit(), null);
  assert.ok(!('Water_Pressure' in w.werte()) && !('Error' in w.werte()));
});

test('werte() liefert eine Kopie', () => {
  const w = wpmqtt.erstelle();
  w.nachricht('panasonic/cop', '4', false, 1);
  const a = w.werte();
  a.cop = 99;
  assert.equal(w.werte().cop, 4);
});

test('Gespeicherte (retained) Nachrichten: Wert wird übernommen, zählt aber nicht als Zeitpunkt', () => {
  const w = wpmqtt.erstelle();
  w.nachricht('panasonic_heat_pump/main/Outside_Temp', '1.5', true, 1000);
  assert.equal(w.werte().Outside_Temp, 1.5);
  assert.equal(w.zeit(), null, 'nur Gespeichertes: noch keine Zeit');
  w.nachricht('panasonic_heat_pump/main/Outside_Temp', '2.5', false, 2000);
  assert.equal(w.zeit(), 2000);
  w.nachricht('panasonic_heat_pump/main/Outside_Temp', '3.5', true, 3000);
  assert.equal(w.werte().Outside_Temp, 3.5);
  assert.equal(w.zeit(), 2000, 'eine spätere gespeicherte Nachricht schiebt die Zeit nicht vor');
});

test('Fühler ohne Wert: −128 (HeishaMon) und alles ab −100 abwärts ist null bei Temperaturen, −99,9 bleibt', () => {
  const w = wpmqtt.erstelle();
  for (const n of ['DHW_Temp', 'Main_Outlet_Temp', 'Main_Inlet_Temp', 'Outside_Temp']) {
    w.nachricht(`panasonic_heat_pump/main/${n}`, '-128', false, 1000);
    assert.equal(w.werte()[n], null, `${n} −128`);
    w.nachricht(`panasonic_heat_pump/main/${n}`, '-100', false, 1000);
    assert.equal(w.werte()[n], null, `${n} −100`);
    w.nachricht(`panasonic_heat_pump/main/${n}`, '-99.9', false, 1000);
    assert.equal(w.werte()[n], -99.9, `${n} −99,9`);
  }
  // Verdichter ist keine Temperatur: der Wert bleibt, wie er kommt
  w.nachricht('panasonic_heat_pump/main/Compressor_Freq', '-128', false, 1000);
  assert.equal(w.werte().Compressor_Freq, -128);
  // die Meldung selbst zählt als Nachricht der Wärmepumpe
  assert.equal(w.zeit(), 1000);
});
