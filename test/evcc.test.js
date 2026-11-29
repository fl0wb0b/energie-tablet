'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lese } = require('../src/quellen/evcc.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'einstellungen.beispiel.json'), 'utf8'));
const abend = vorlage('evcc_abend.json');
const mittag = vorlage('evcc_mittag.json');
const lp = (antwort, titel) => antwort.loadpoints.find((l) => l.title === titel);
const ohneLp = (antwort, titel) => ({ ...antwort, loadpoints: antwort.loadpoints.filter((l) => l.title !== titel) });

test('Abend: Werte, unbekannter Ladepunkt zählt zum Haus, Summenprobe', () => {
  const s = lese(abend, E);
  assert.equal(s.akku.soc, abend.battery.soc);
  assert.equal(s.akku.w, abend.battery.power);
  assert.equal(s.akku.kap_kwh, abend.battery.capacity);
  assert.equal(s.pv, abend.pvPower);
  assert.equal(s.netz, abend.grid.power);
  assert.equal(s.wp, lp(abend, 'Panasonic Leisha').chargePower);
  assert.equal(s.haus, abend.homePower + lp(abend, 'BWWP').chargePower);
  const q = s.pv + Math.max(s.netz, 0) + Math.max(s.akku.w, 0);
  const v = s.haus + s.wp + s.wall + Math.max(-s.netz, 0) + Math.max(-s.akku.w, 0);
  assert.ok(Math.abs(q - v) <= Math.max(100, 0.05 * Math.max(q, v)));
  assert.deepEqual(s.meldungen, []);
});

test('preis_ct: Euro je kWh mal 100, eine Stelle', () => {
  assert.equal(lese(abend, E).preis_ct, 31.8);
  assert.equal(lese({ ...abend, tariffGrid: 0.12345 }, E).preis_ct, 12.3);
  assert.equal(lese({ ...abend, tariffGrid: '0.3' }, E).preis_ct, null);
  const { tariffGrid, ...ohne } = abend;
  assert.equal(lese(ohne, E).preis_ct, null);
});

test('mit und ohne Hülle result', () => {
  assert.deepEqual(lese({ result: abend }, E), lese(abend, E));
});

test('keine brauchbare Antwort: null', () => {
  for (const x of ['<html>', null, undefined, 5, [], {}, { result: 'x' }, { foo: 1 }]) assert.equal(lese(x, E), null, String(x));
});

test('Text ist kein Wert', () => {
  assert.equal(lese({ ...abend, pvPower: '12.3' }, E).pv, null);
  assert.equal(lese({ ...abend, pvPower: NaN }, E).pv, null);
  assert.equal(lese({ ...abend, pvPower: Infinity }, E).pv, null);
  assert.equal(lese({ ...abend, grid: { power: '5' } }, E).netz, null);
  assert.equal(lese({ ...abend, battery: { power: 1, soc: '50', capacity: null } }, E).akku.soc, null);
});

test('haus: nie unter 0, ohne homePower null', () => {
  assert.equal(lese({ ...abend, homePower: -500, loadpoints: [] }, E).haus, 0);
  assert.equal(lese({ ...abend, homePower: '900' }, E).haus, null);
});

test('Antwort ohne battery', () => {
  const { battery, ...ohne } = abend;
  const s = lese(ohne, E);
  assert.deepEqual(s.akku, { w: null, soc: null, kap_kwh: null });
  assert.equal(s.pv, abend.pvPower);
});

test('fehlender wp-Ladepunkt: null und Meldung', () => {
  const s = lese(ohneLp(abend, 'Panasonic Leisha'), E);
  assert.equal(s.wp, null);
  assert.match(s.meldungen.join(), /Ladepunkt „Panasonic Leisha“ nicht gefunden/);
});

test('Wallbox: Summe, fehlender Titel meldet, keiner da gibt null', () => {
  assert.equal(lese(mittag, E).wall, 2300);
  const s = lese(ohneLp(mittag, 'Garage'), E);
  assert.equal(s.wall, 2300);
  assert.match(s.meldungen.join(), /Ladepunkt „Garage“ nicht gefunden/);
  const k = lese(ohneLp(ohneLp(mittag, 'Garage'), 'EV Charger'), E);
  assert.equal(k.wall, null);
  assert.equal(k.meldungen.filter((m) => /nicht gefunden/.test(m)).length, 2);
  assert.ok(k.meldungen.every((m) => !/FEHLER/.test(m)));
});

test('Wallbox: fehlende Leistung zählt 0', () => {
  const a = { ...mittag, loadpoints: mittag.loadpoints.map((l) => (l.title === 'Garage' ? { ...l, chargePower: undefined } : l)) };
  assert.equal(lese(a, E).wall, 2300);
});

test('Titel vergleichen genau, Leerzeichen am Rand zählen nicht', () => {
  const a = { ...mittag, loadpoints: mittag.loadpoints.map((l) => (l.title === 'EV Charger' ? { ...l, title: ' EV Charger ' } : l)) };
  assert.equal(lese(a, E).wall, 2300);
  const b = { ...mittag, loadpoints: mittag.loadpoints.map((l) => (l.title === 'EV Charger' ? { ...l, title: 'ev charger' } : l)) };
  assert.equal(lese(b, E).wall, 0);
  assert.match(lese(b, E).meldungen.join(), /Ladepunkt „EV Charger“ nicht gefunden/);
});

test('Ladepunkte: Felder, laedt ab über 100 W, auto-Kennzeichen', () => {
  const s = lese(mittag, E);
  const ev = s.ladepunkte.find((l) => l.titel === 'EV Charger');
  assert.deepEqual(ev, { titel: 'EV Charger', w: 2300, fahrzeug: 'Model 3', soc: 52, km: 210, laedt: true, verbunden: true, auto: true });
  assert.equal(s.ladepunkte.find((l) => l.titel === 'Panasonic Leisha').auto, false);
  assert.equal(s.ladepunkte.find((l) => l.titel === 'BWWP').auto, false);
  assert.equal(s.ladepunkte.find((l) => l.titel === 'Garage').auto, true);
  const grenze = (w) => lese({ ...mittag, loadpoints: [{ title: 'X', chargePower: w, connected: 'ja', vehicleTitle: 5 }] }, E).ladepunkte[0];
  assert.equal(grenze(100).laedt, false);
  assert.equal(grenze(101).laedt, true);
  assert.equal(grenze(101).verbunden, false);
  assert.equal(grenze(101).fahrzeug, '');
  assert.equal(grenze(101).soc, null);
});

test('Mittag: Haus mit unbekanntem Ladepunkt', () => {
  const s = lese(mittag, E);
  assert.equal(s.pv, 6200);
  assert.equal(s.haus, 900 + lp(mittag, 'BWWP').chargePower);
  assert.equal(s.wp, 1100);
  assert.equal(s.akku.w, -1900);
  assert.equal(s.akku.soc, 68);
});
