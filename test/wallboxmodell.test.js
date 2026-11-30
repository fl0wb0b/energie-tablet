'use strict';
// Wallbox steuern auf der Seite (seite/wallboxmodell.mjs): reine Funktionen ohne DOM. Steuerung aus dem Stand, Flächen
// (aktiv, „Schnell“ in Orange, unterwegs, nicht geschaltet, gesperrt), Ladeziel in Fünferschritten, Lage der Reihe.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const M = () => import('../seite/wallboxmodell.mjs');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const ALLE = ['off', 'pv', 'minpv', 'now', 'smart'];

test('steuerung: aus detail.wallbox; ohne steuerung null; nur bekannte Modi; gesperrt, wenn nicht ausdrücklich false', async () => {
  const { steuerung } = await M();
  assert.equal(steuerung({ name: 'Garage', modus_roh: 'off', steuerung: null }), null);
  assert.equal(steuerung(null), null);
  assert.deepEqual(steuerung({ modus_roh: 'smart', ziel: 80, steuerung: { modi: ALLE, gesperrt: false } }), { modi: ALLE, gesperrt: false, aktiv: 'smart', ziel: 80 });
  assert.deepEqual(steuerung({ modus_roh: 'turbo', ziel: null, steuerung: { modi: ['pv', 'x', 'off'], gesperrt: false } }), { modi: ['off', 'pv'], gesperrt: false, aktiv: null, ziel: null });
  assert.equal(steuerung({ steuerung: { modi: ALLE } }).gesperrt, true);
  assert.equal(steuerung({ steuerung: { modi: [], gesperrt: false } }), null);
  assert.equal(steuerung({ ziel: 150, steuerung: { modi: ALLE, gesperrt: false } }).ziel, null);
});

test('anzeige: aktiv hell, „Schnell“ aktiv in Orange; unterwegs bis bestätigt oder 5 s; danach „nicht geschaltet“', async () => {
  const { steuerung, anzeige, bestaetigt, UNTERWEGS_MS, FEHL_MS } = await M();
  const s = steuerung({ modus_roh: 'smart', ziel: 80, steuerung: { modi: ALLE, gesperrt: false } });
  let a = anzeige(s, {}, {}, 1000);
  assert.deepEqual(a.flaechen.map((f) => [f.wort, f.an, f.orange]), [['Aus', false, false], ['Sonne', false, false], ['Min + Sonne', false, false], ['Schnell', false, false], ['Smart', true, false]]);
  assert.equal(a.status, '');
  assert.equal(a.bedienbar, true);
  const schnell = steuerung({ modus_roh: 'now', steuerung: { modi: ALLE, gesperrt: false } });
  assert.deepEqual(anzeige(schnell, {}, {}, 1000).flaechen.find((f) => f.an), { modus: 'now', wort: 'Schnell', an: true, orange: true, unterwegs: false, rahmen: false });
  // unterwegs zu „Schnell“
  const w = { modus: { ziel: 'now', seit: 1000 } };
  a = anzeige(s, w, {}, 1000 + UNTERWEGS_MS - 1);
  assert.deepEqual(a.flaechen.filter((f) => f.an).map((f) => [f.modus, f.unterwegs]), [['now', true]]);
  assert.equal(a.status, 'schaltet …');
  assert.equal(bestaetigt(s, 'modus', w.modus), false);
  assert.equal(bestaetigt(schnell, 'modus', w.modus), true);
  a = anzeige(s, w, {}, 1000 + UNTERWEGS_MS);
  assert.equal(a.flaechen.find((f) => f.an).modus, 'smart', 'nach 5 s wieder der gemeldete');
  a = anzeige(s, {}, { modus: 9000 }, 9000 - FEHL_MS);
  assert.equal(a.status, 'nicht geschaltet');
  assert.equal(a.fehl, true);
  assert.equal(anzeige(s, {}, { modus: 9000 }, 9000).status, '');
});

test('anzeige: gesperrt → nichts hell, nur Rahmen am gemeldeten Modus, Ladeziel ohne −/+, kein „unterwegs“', async () => {
  const { steuerung, anzeige } = await M();
  const s = steuerung({ modus_roh: 'pv', ziel: 80, steuerung: { modi: ALLE, gesperrt: true } });
  const a = anzeige(s, { modus: { ziel: 'now', seit: 1000 }, ziel: { ziel: 85, seit: 1000 } }, { modus: 2000 }, 1500);
  assert.equal(a.bedienbar, false);
  assert.ok(a.flaechen.every((f) => !f.an && !f.orange && !f.unterwegs));
  assert.deepEqual(a.flaechen.filter((f) => f.rahmen).map((f) => f.modus), ['pv']);
  assert.equal(a.status, '');
  assert.deepEqual(a.ziel, { text: '80', unterwegs: false, minus: false, plus: false });
  assert.equal(anzeige(null, {}, {}, 0).bedienbar, false);
});

test('Ladeziel: Fünferschritte von 20 bis 100, vom gewünschten Wert aus; an den Grenzen gesperrt; ohne Auto kein Ziel', async () => {
  const { naechstesZiel, steuerung, anzeige } = await M();
  assert.equal(naechstesZiel(80, 1), 85);
  assert.equal(naechstesZiel(80, -1), 75);
  assert.equal(naechstesZiel(82, 1), 85);
  assert.equal(naechstesZiel(82, -1), 80);
  assert.equal(naechstesZiel(100, 1), null);
  assert.equal(naechstesZiel(20, -1), null);
  assert.equal(naechstesZiel(18, 1), 20);
  assert.equal(naechstesZiel(18, -1), null);
  assert.equal(naechstesZiel(null, 1), null);
  const s = steuerung({ modus_roh: 'pv', ziel: 95, steuerung: { modi: ALLE, gesperrt: false } });
  let a = anzeige(s, { ziel: { ziel: 100, seit: 0 } }, {}, 10);
  assert.deepEqual(a.ziel, { text: '100', unterwegs: true, minus: true, plus: false });
  assert.equal(a.status, 'schaltet …');
  a = anzeige(steuerung({ ziel: 20, steuerung: { modi: ALLE, gesperrt: false } }), {}, {}, 10);
  assert.deepEqual([a.ziel.minus, a.ziel.plus], [false, true]);
  assert.equal(anzeige(steuerung({ ziel: null, steuerung: { modi: ALLE, gesperrt: false } }), {}, {}, 10).ziel, null);
});

test('Lage: Flächen mindestens 80 px hoch, alle fünf in der Reihe rechts neben dem Ring; Wörter passen (notfalls zweizeilig)', async () => {
  const { kacheln, zeilen, REIHE, TASTE_R, WORT } = await M();
  assert.ok(REIHE.H >= 80);
  assert.ok(2 * TASTE_R >= 80);
  const k = kacheln(5);
  assert.equal(k.length, 5);
  assert.equal(k[0].x, REIHE.X);
  assert.ok(k[4].x + k[4].w <= REIHE.X + REIHE.B, 'endet am rechten Rand');
  for (let i = 1; i < 5; i++) assert.ok(k[i].x >= k[i - 1].x + k[i - 1].w + 8, 'Luft dazwischen');
  assert.ok(kacheln(2).every((x) => x.w <= REIHE.MAX_B));
  assert.deepEqual(kacheln(0), []);
  assert.deepEqual(zeilen(WORT.minpv, k[2].w, 22), ['Min +', 'Sonne']);
  for (const m of ['off', 'pv', 'now', 'smart']) assert.deepEqual(zeilen(WORT[m], k[0].w, 22), [WORT[m]]);
  assert.deepEqual(zeilen('Min + Sonne', 300, 22), ['Min + Sonne']);
});

test('Vorlagen der Standbilder: Smart und Aus; Schnell; gesperrt', async () => {
  const { steuerung } = await M();
  const s = (n) => vorlage(n).detail.wallbox.map(steuerung);
  assert.deepEqual(s('stand_wb.json').map((x) => [x.aktiv, x.gesperrt]), [['smart', false], ['off', false]]);
  assert.ok(s('stand_wb_schnell.json').some((x) => x.aktiv === 'now'));
  assert.ok(s('stand_wb_gesperrt.json').every((x) => x.gesperrt));
});

test('Seite: Wallbox-Befehle nur über den Sender (POST /api/schalte), Tipp prüft die Bedienbarkeit, Text über textContent', () => {
  const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
  const ohne = (t) => t.replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(ohne(lies('wallboxmodell.mjs')), /fetch\(|XMLHttpRequest|innerHTML|document\./);
  const det = ohne(lies('detail.mjs'));
  assert.match(det, /if \(!st \|\| !wbAnzeige\(p\)\.bedienbar\) return;/);
  assert.match(det, /wbSende\(schl, \{ ladepunkt: p\.name, modus \}\)/);
  assert.match(det, /wbSende\(schl, \{ ladepunkt: p\.name, ziel: w\.ziel \}\)/);
  assert.doesNotMatch(det, /innerHTML|insertAdjacentHTML/);
  // nur transform und opacity bewegt
  for (const m of det.matchAll(/\.animate\(\[([^\]]*)\]/g)) assert.doesNotMatch(m[1], /(width|height|left|top|color|background|filter)\s*:/, m[1]);
});
