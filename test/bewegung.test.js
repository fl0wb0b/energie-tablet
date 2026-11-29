'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const laden = () => import('../seite/bewegung.mjs');

test('Punkte: Anzahl, Tempo, Richtung, Grenzen', async () => {
  const { punkte } = await laden();
  assert.deepEqual(punkte(40, 3, 165, 1), []);
  assert.deepEqual(punkte(60, 3, 165, 1), []);
  assert.equal(punkte(700, 3, 165, 1).length, 2);
  assert.equal(punkte(2600, 3, 165, 1).length, 4);
  assert.equal(punkte(9000, 3, 165, 1).length, 6);
  const a = punkte(2000, 1.0, 165, 1), b = punkte(2000, 1.1, 165, 1), r = punkte(2000, 1.0, 165, -1);
  assert.ok(b[0].s !== a[0].s);
  assert.ok(a.every((p) => p.s >= 0 && p.s <= 165 && p.deckkraft >= 0 && p.deckkraft <= 1));
  assert.ok(Math.abs(a[0].s + r[0].s - 165) < 13); // Gegenrichtung spiegelt
  // Tempo 38 + w/40 Einheiten je Sekunde (2000 W: 88), Punkt 0 nach 0,1 s um 8,8 weiter
  assert.ok(Math.abs((b[0].s - a[0].s) - 8.8) < 1e-9);
  // Mehr Leistung, schneller und größer
  const p2 = punkte(6000, 1.1, 165, 1), p1 = punkte(6000, 1.0, 165, 1);
  assert.ok(p2[0].s - p1[0].s > b[0].s - a[0].s);
  assert.ok(punkte(6000, 1, 165, 1)[0].radius > punkte(100, 1, 165, 1)[0].radius);
  assert.ok(punkte(99999, 1, 165, 1)[0].radius <= 6.0001);
});

test('Punkte blenden an beiden Enden über 14 Einheiten ein und aus', async () => {
  const { punkte } = await laden();
  const weg = 153;
  // Punkt 0 bei T=0 steht bei s=0: unsichtbar; nach 14 Einheiten voll da
  assert.equal(punkte(2000, 0, 165, 1)[0].deckkraft, 0);
  const v = 38 + 2000 / 40;
  assert.ok(Math.abs(punkte(2000, 7 / v, 165, 1)[0].deckkraft - 0.5) < 1e-9);
  assert.equal(punkte(2000, 14 / v, 165, 1)[0].deckkraft, 1);
  assert.ok(punkte(2000, (weg - 7) / v, 165, 1)[0].deckkraft < 0.51);
  // Verteilung: gleichmäßig über den Weg
  const p = punkte(2000, 0, 165, 1);
  assert.ok(Math.abs(p[1].s - p[0].s - weg / 3) < 1e-9);
});

test('Ruhende Punkte: gleichmäßig verteilt, gespiegelt bei Gegenrichtung', async () => {
  const { punkteStill } = await laden();
  assert.deepEqual(punkteStill(0, 165, 1), []);
  const p = punkteStill(3000, 165, 1), q = punkteStill(3000, 165, -1);
  assert.equal(p.length, 4);
  assert.ok(Math.abs(p[0].s + q[0].s - 153) < 1e-9);
  assert.ok(p.every((x) => x.deckkraft > 0 && x.deckkraft <= 1));
});

test('gleite: Anfang, Ende, Mitte, Begrenzung', async () => {
  const { gleite } = await laden();
  assert.equal(gleite(0, 10, 0), 0); assert.equal(gleite(0, 10, 1), 10);
  assert.ok(gleite(0, 10, 0.5) > 4 && gleite(0, 10, 0.5) < 6);
  assert.equal(gleite(0.1, 0.3, 1), 0.3);
  assert.equal(gleite(2, 8, 5), 8); assert.equal(gleite(2, 8, -1), 2);
  assert.ok(gleite(10, 0, 0.3) < 10 && gleite(10, 0, 0.3) > 0);
});

test('stufe: Mittelwert der letzten 5 Sekunden unter 24 geht eine Stufe zurück', async () => {
  const { stufe } = await laden();
  assert.equal(stufe([30, 31, 29, 30, 30], 'voll'), 'voll');
  assert.equal(stufe([20, 22, 19, 21, 20], 'voll'), 'ruhig');
  assert.equal(stufe([10, 10, 10, 10, 10], 'ruhig'), 'aus');
  assert.equal(stufe([10, 10, 10, 10, 10], 'aus'), 'aus');
  assert.equal(stufe([20, 20], 'voll'), 'voll'); // zu wenig Messwerte
  assert.equal(stufe([5, 5, 5, 5, 40, 40, 40, 40, 40], 'voll'), 'voll'); // nur die letzten 5 zählen
  assert.equal(stufe([24, 24, 24, 24, 24], 'voll'), 'voll'); // genau 24 ist nicht darunter
  assert.equal(stufe([1, 1, 1, 1, 1], 'quatsch'), 'ruhig');
});

test('aufbau: je Ring um 0,1 s versetzt, 0,5 s lang', async () => {
  const { aufbau } = await laden();
  assert.equal(aufbau(0, 0), 0); assert.equal(aufbau(2, 5), 1);
  assert.equal(aufbau(0.15, 0), 0);
  assert.ok(Math.abs(aufbau(0.4, 0) - 0.5) < 1e-9);
  assert.ok(aufbau(0.4, 3) === 0);
  assert.equal(aufbau(0.65, 0), 1);
  assert.ok(aufbau(0.5, 1) < aufbau(0.5, 0));
});

test('Lüfter, Akku-Lauf, Atmen, Blitz, Lichtlauf', async () => {
  const { luefterWinkel, akkuBalken, atmen, blitz, lichtlauf } = await laden();
  assert.equal(luefterWinkel(100, 5), 0);
  assert.equal(luefterWinkel(0, 5), 0);
  assert.ok(Math.abs(luefterWinkel(1200, 1) - (150 + 200)) < 1e-9);
  assert.ok(luefterWinkel(1200, 2) >= 0 && luefterWinkel(1200, 2) < 360);
  // Akku: ohne Fluss nur der Ladestand; mit Fluss läuft ein Balken heller mit 2,6 Takten je Sekunde
  assert.equal(akkuBalken(1, 30, 0, 0), 1);
  assert.equal(akkuBalken(1, 30, 0, 2), 0.22);
  const hell = (T, rich) => [0, 1, 2].map((i) => akkuBalken(T, 90, rich, i));
  assert.deepEqual(hell(0, -1), [1, 1, 1]); // alle voll: Lauf nicht sichtbar, aber nie über 1
  const leer = (T, rich) => [0, 1, 2].map((i) => akkuBalken(T, 0, rich, i));
  assert.ok(leer(0, -1)[0] > leer(0, -1)[1]);
  assert.ok(leer(1 / 2.6 + 0.01, -1)[1] > leer(1 / 2.6 + 0.01, -1)[0]);
  assert.ok(leer(0, 1)[2] > leer(0, 1)[0]); // Gegenrichtung läuft von der anderen Seite
  assert.ok(Math.abs(akkuBalken(0, null, -1, 0) - 0.77) < 1e-9); // ohne Ladestand: Grundhelligkeit 0,22 plus Lauf
  assert.ok(Math.abs(atmen(0, 0) - 5.8) < 1e-9);
  assert.ok(atmen(1, 2) >= 5 && atmen(1, 2) <= 6.6);
  assert.ok(blitz(0.3) >= 0.1 && blitz(0.3) <= 1);
  const l = lichtlauf(0.7 * 0.5, 200);
  assert.ok(l.deckkraft > 0 && l.x >= 0 && l.x <= 200 - 26);
  assert.equal(lichtlauf(1.1 / 0.7, 200).deckkraft, 0);
  assert.equal(lichtlauf(0.1, 20).deckkraft >= 0, true);
});

test('zaehltMit: nur mit laufender Schleife und nach der Schonzeit', async () => {
  const { zaehltMit } = await laden();
  assert.equal(zaehltMit(10000, null, 3000), false); // keine Schleife (unsichtbar, vor dem ersten Stand)
  assert.equal(zaehltMit(10000, 8000, 3000), false); // Schonzeit
  assert.equal(zaehltMit(11000, 8000, 3000), true);
  assert.equal(zaehltMit(10000, undefined, 3000), false);
});

test('K1: Abruftakt – 1 s bis zum ersten Empfang nach dem Aufwachen, danach 5 s', async () => {
  const { abrufTakt } = await laden();
  assert.equal(abrufTakt(true), 1000);
  assert.equal(abrufTakt(false), 5000);
});

test('Wetter: Sonne dreht langsam, Wolke zieht leicht hin und her', async () => {
  const { sonneWinkel, wolkeZug } = await laden();
  assert.equal(sonneWinkel(0), 0);
  assert.ok(Math.abs(sonneWinkel(1) - 10) < 1e-9, '10° je Sekunde');
  assert.ok(sonneWinkel(100) >= 0 && sonneWinkel(100) < 360);
  assert.equal(wolkeZug(0), 0);
  for (const t of [0.5, 1.7, 3, 10, 99]) assert.ok(Math.abs(wolkeZug(t)) <= 2.5);
  assert.ok(Math.abs(wolkeZug(Math.PI / 2 / 0.9) - 2.5) < 1e-9);
});

test('Regen im Symbol fällt leicht: 0 bis 3 Einheiten je 0,9 s, blendet dabei aus; sonst still', async () => {
  const { regenFall } = await laden();
  assert.deepEqual(regenFall(0), { dy: 0, deckkraft: 1 });
  for (const t of [0.1, 0.45, 0.8, 5.3, 99.99]) {
    const f = regenFall(t);
    assert.ok(f.dy >= 0 && f.dy <= 3 && f.deckkraft >= 0.35 && f.deckkraft <= 1, String(t));
  }
  assert.ok(Math.abs(regenFall(0.45).dy - 1.5) < 1e-9);
  assert.ok(regenFall(0.8).deckkraft < regenFall(0.2).deckkraft);
  assert.deepEqual(regenFall(0.9), regenFall(0));
});
