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

test('zuBeimAufwachen: nur eine Überlagerung, die länger als 3 s offen ist, wird beim Aufwachen geschlossen', async () => {
  const K = await laden();
  assert.equal(K.ZU_ALT_MS, 3000);
  assert.equal(K.zuBeimAufwachen(0), false, 'frisch geöffnet bleibt offen');
  assert.equal(K.zuBeimAufwachen(900), false);
  assert.equal(K.zuBeimAufwachen(3000), false, 'genau 3 s noch nicht');
  assert.equal(K.zuBeimAufwachen(3001), true);
  assert.equal(K.zuBeimAufwachen(60000), true);
  for (const x of [undefined, null, NaN, 'a', -5]) assert.equal(K.zuBeimAufwachen(x), false, String(x));
});

test('startSprung: Abspielzeit nur setzen, wenn sie mehr als 0,05 s vor dem Anfang des Puffers liegt', async () => {
  const K = await laden();
  assert.equal(K.startSprung(0.4, 0), 0.4);
  assert.equal(K.startSprung(12.5, 0), 12.5);
  assert.equal(K.startSprung(0.05, 0), null, 'genau 0,05 s noch nicht');
  assert.equal(K.startSprung(0.04, 0), null);
  assert.equal(K.startSprung(1, 1), null, 'schon am Anfang');
  assert.equal(K.startSprung(1, 2), null, 'schon weiter hinten');
  for (const [a, b] of [[undefined, 0], [0.4, undefined], [NaN, 0], [0.4, NaN], [null, 0], ['1', 0]]) assert.equal(K.startSprung(a, b), null, `${a} ${b}`);
});

test('diagnoseZeilen: fünf Zeilen, Zeiten ab dem Öffnen mit einer Nachkommastelle und Komma, fehlende als „–“', async () => {
  const K = await laden();
  assert.deepEqual(K.diagnoseZeilen({ verzug: 400, auf: 5000, ws: 5100, mse: 6000, daten: 6100, puffer: 6100, bild: 6600, versuche: 1 }), [
    'erfahren nach 0,4 s',
    'offen +0,0 · ws +0,1',
    'mse +1,0 · Daten +1,1',
    'Puffer +1,1 · Bild +1,6',
    'Versuche 1',
  ]);
  assert.deepEqual(K.diagnoseZeilen({ verzug: null, auf: 5000, ws: 5100, mse: null, daten: null, puffer: null, bild: null, versuche: 2 }), [
    'erfahren nach –',
    'offen +0,0 · ws +0,1',
    'mse – · Daten –',
    'Puffer – · Bild –',
    'Versuche 2',
  ]);
  assert.deepEqual(K.diagnoseZeilen({}), ['erfahren nach –', 'offen – · ws –', 'mse – · Daten –', 'Puffer – · Bild –', 'Versuche 0']);
  assert.equal(K.diagnoseZeilen({ verzug: 1250, auf: 0, ws: 12340, versuche: 1 })[0], 'erfahren nach 1,3 s');
  assert.equal(K.diagnoseZeilen({ verzug: 1250, auf: 0, ws: 12340, versuche: 1 })[1], 'offen +0,0 · ws +12,3');
  assert.ok(K.diagnoseZeilen({ verzug: -200, auf: 0, versuche: 1 })[0].endsWith('0,0 s'), 'negativer Verzug (Uhrabweichung) wird 0,0');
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
