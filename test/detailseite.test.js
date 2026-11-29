'use strict';
// Detailansichten im Quelltext: bewegt wird nur transform und opacity; ?zeige= nur zusammen mit einer Vorlage;
// der Entwurf mit festen Beispielwerten (beispiel.mjs) ist nicht im Repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

test('Bewegung nur über transform und opacity (Schlüsselbilder), keine Filter, kein stroke-dashoffset, keine CSS-Übergänge', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const ERLAUBT = new Set(['transform', 'opacity', 'offset', 'duration', 'delay', 'easing', 'iterations', 'fill']);
  // Schlüsselbilder: jede Zeile mit anim(, schleife(, umkehrbar( oder .animate( sowie die gesammelten Drehbilder
  const zeilen = js.split('\n').filter((z) => /\b(anim|schleife|umkehrbar)\(o,|\.animate\(|\b(r|l|e|kf)\.push\(\{/.test(z) && !/^\s*function /.test(z));
  assert.ok(zeilen.length > 20, `${zeilen.length} Zeilen mit Bewegung gefunden`);
  for (const z of zeilen) {
    for (const [, k] of z.matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(ERLAUBT.has(k), `${k} in: ${z.trim()}`);
  }
  for (const verboten of [/['"]filter['"]|style\.filter|filter:/, /stroke-dashoffset/, /requestAnimationFrame/]) assert.doesNotMatch(js, verboten);
  const css = ohneKommentare(lies('stil.css'));
  assert.doesNotMatch(css, /transition|animation|filter/);
});

test('?zeige= gilt nur zusammen mit einer Vorlage (die es nur mit VORLAGEN=1 gibt)', () => {
  const d = ohneKommentare(lies('daten.mjs'));
  assert.match(d, /const mitVorlage = vorlage !== null && VORLAGE\.test\(vorlage\);/);
  assert.match(d, /Detail\.start\(mitVorlage\);/);
  assert.equal((d.match(/Detail\.start\(/g) || []).length, 1);
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /export function start\(erlaubt\) \{\s*if \(!erlaubt\) return;/);
});

test('beispiel.mjs (feste Werte des Entwurfs) ist nicht im Repo und wird nirgends geladen', () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'seite', 'beispiel.mjs')));
  for (const n of fs.readdirSync(path.join(__dirname, '..', 'seite')).filter((x) => /\.(mjs|html)$/.test(x))) {
    assert.doesNotMatch(lies(n), /beispiel/, n);
  }
});

test('Bildschirm aus schließt die Ansicht; Stufe und Stand gehen an die Ansicht', () => {
  const d = ohneKommentare(lies('daten.mjs'));
  assert.match(d, /function ruhen\(\) \{\s*ruht = true;\s*detailZu\(\);/);
  assert.match(d, /Detail\.setzeStufe\(/);
  assert.match(d, /stufeAnDetail\(neu\)/);
  assert.match(d, /Detail\.setzeStand\(stand\)/);
  assert.match(d, /if \(Detail\.verdeckt\(\)\) bewegeKopf\(/);
});

test('Aufrufe an die Detailansicht stehen nur in geschützten Hüllen (try/catch), ein Wurf hält nichts an', () => {
  const q = lies('daten.mjs');
  for (const aufruf of ['Detail.setzeStufe(', 'Detail.zu(', 'Detail.setzeStand(']) {
    const stellen = q.split(aufruf).length - 1;
    assert.equal(stellen, 1, `${aufruf} nur einmal, in einer Hülle`);
    const i = q.indexOf(aufruf);
    const davor = q.slice(Math.max(0, i - 120), i);
    assert.match(davor, /try\s*\{[^}]*$/, `${aufruf} steht in try`);
  }
});

test('Zahl im Ring: jede Leistung im Ring wird auf die Breite des Rings angepasst (Luft links und rechts), auch beim Auffrischen', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const ringZahlen = js.match(/wert\(o, ebene, [^\n]*schluessel: '(haupt|cop)'[^\n]*\)\);/g) || [];
  assert.equal(ringZahlen.length, 6, 'Speicher, PV, Netz, Wallbox, Haus, Wärmepumpe');
  for (const z of ringZahlen) assert.match(z, /passe: \d/, z);
  assert.match(js, /function passeZahl\(/);
  assert.match(js, /function setzeWert\(f, w\) \{[^}]*passeZahl\(/);
});
