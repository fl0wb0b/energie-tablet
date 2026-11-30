'use strict';
// Türklingel auf der Seite: reine Rechenfunktionen (seite/klingelmodell.mjs) und Text/Zeitgeber-Regeln am Quelltext von seite/klingel.mjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const laden = () => import('../seite/klingelmodell.mjs');

test('lese/aktiv/sollOeffnen: nur laufendes Fenster, ein geschlossenes Klingeln geht nicht wieder auf', async () => {
  const K = await laden();
  assert.equal(K.lese(null), null);
  assert.equal(K.lese(undefined), null);
  assert.deepEqual(K.lese({ seit: null, bis: null, video: false }), { seit: null, bis: null, video: false });
  assert.deepEqual(K.lese({ seit: 1000, bis: 61000, video: 'ja' }), { seit: 1000, bis: 61000, video: false });
  assert.deepEqual(K.lese({ seit: 1000, bis: 500, video: true }), { seit: 1000, bis: null, video: true });
  const k = K.lese({ seit: 100000, bis: 160000, video: true });
  assert.equal(K.aktiv(k, 99000), true, 'kleine Uhrabweichung vor dem Klingeln');
  assert.equal(K.aktiv(k, 159999), true);
  assert.equal(K.aktiv(k, 160000), false);
  assert.equal(K.aktiv(K.lese({ seit: null, bis: null }), 100000), false);
  assert.equal(K.sollOeffnen(k, 120000, null), true);
  assert.equal(K.sollOeffnen(k, 120000, 100000), false);
  assert.equal(K.sollOeffnen(k, 120000, 50000), true);
});

test('Restzeit, Ring und Uhrzeit wie im Entwurf („noch 48 s“, Ring 48/60)', async () => {
  const K = await laden();
  assert.equal(K.restS(48000), 48);
  assert.equal(K.restS(47001), 48);
  assert.equal(K.restS(-5), 0);
  assert.equal(K.restText(48), 'noch 48 s');
  const U = 2 * Math.PI * 66;
  assert.equal(K.ringStrich(48000, 60000), `${(U * 0.8).toFixed(2)} ${U.toFixed(2)}`);
  assert.equal(K.ringStrich(-1, 60000), `0.00 ${U.toFixed(2)}`);
  assert.equal(K.ringStrich(90000, 60000), `${U.toFixed(2)} ${U.toFixed(2)}`);
  const d = new Date(2026, 10, 30, 10, 51, 7).getTime();
  assert.equal(K.uhrzeit(d), '10:51');
  assert.equal(K.uhrzeit(new Date(2026, 10, 30, 7, 5).getTime()), '07:05');
  assert.equal(K.uhrzeit(null), '–');
});

test('MSE: Angebot nur abspielbarer Codecs; Antwort von go2rtc nur in der erwarteten Form', async () => {
  const K = await laden();
  assert.equal(K.codecs((t) => t.includes('avc1.640029') || t.includes('avc1.42E01E')), 'avc1.640029,avc1.42E01E');
  assert.equal(K.codecs(() => { throw new Error('x'); }), '');
  assert.equal(K.mseTyp('{"type":"mse","value":"video/mp4; codecs=\\"avc1.640029\\""}'), 'video/mp4; codecs="avc1.640029"');
  for (const x of ['{"type":"error","value":"rtsp://a:b@c"}', '{"type":"mse","value":"<b>"}', 'kaputt', '{"type":"mse","value":"video/mp4; codecs=\\"avc1\\"; x"}', '{"type":"mse"}']) {
    assert.equal(K.mseTyp(x), null, x);
  }
  assert.equal(K.aufholen(10, 8), 9.7);
  assert.equal(K.aufholen(10, 9), null);
  assert.equal(K.aufholen(undefined, 1), null);
});

test('nochmal: Video neu verbinden nur ohne Bild und ohne Verbindung, höchstens 3 Versuche, frühestens 1,5 s nach dem vorigen', async () => {
  const K = await laden();
  assert.equal(K.VERSUCHE_MAX, 3);
  assert.equal(K.NEU_VERSUCH_MS, 1500);
  assert.equal(K.nochmal(1, 1500, false, false), true);
  assert.equal(K.nochmal(2, 5000, false, false), true);
  assert.equal(K.nochmal(1, 1499, false, false), false, 'zu früh');
  assert.equal(K.nochmal(3, 60000, false, false), false, 'drei Versuche sind genug');
  assert.equal(K.nochmal(1, 5000, true, false), false, 'es war schon ein Bild da');
  assert.equal(K.nochmal(1, 5000, false, true), false, 'Verbindung steht noch');
  assert.equal(K.nochmal(0, 5000, false, false), true);
  for (const x of [undefined, null, NaN, 'a']) assert.equal(K.nochmal(x, 5000, false, false), false, String(x));
  assert.equal(K.nochmal(1, undefined, false, false), false);
});

test('Seite: Text nur über textContent, kein innerHTML, kein eigener Dauer-Zeitgeber, nur der eine WebSocket-Weg', () => {
  const t = fs.readFileSync(path.join(__dirname, '..', 'seite', 'klingel.mjs'), 'utf8').split('\n').filter((z) => !/^\s*\/\//.test(z)).join('\n');
  assert.doesNotMatch(t, /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(t, /setInterval|setTimeout|requestAnimationFrame/);
  const ws = t.match(/new WebSocket\(([^)]*)\)/g) || [];
  assert.deepEqual(ws, ['new WebSocket(`ws://${location.host}/klingel/ws`)']);
  assert.match(t, /K\.nochmal\(/, 'Neuversuch über die Rechenregel');
  assert.match(t, /function takt\(\)[\s\S]*nochmal/, 'ausgelöst aus takt()');
  assert.match(t, /muted = true/);
  assert.match(t, /playsinline/);
  // Schlüsselbilder nur mit opacity und transform
  for (const [, kf] of t.matchAll(/\.animate\(\[([^\]]*)\]/g)) {
    for (const [, k] of kf.matchAll(/([A-Za-z]+)\s*:/g)) assert.ok(['opacity', 'transform'].includes(k), `${k} in ${kf}`);
  }
  const daten = fs.readFileSync(path.join(__dirname, '..', 'seite', 'daten.mjs'), 'utf8');
  assert.equal((daten.match(/setInterval\(/g) || []).length, 3, 'weiter genau drei Zeitgeber (Abruf, Ausfall, Messung)');
});
