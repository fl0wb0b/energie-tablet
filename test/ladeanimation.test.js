'use strict';
// Ladeanimation in der Auto-Ansicht (seite/detail.mjs, seite/stil.css; im Quelltext): beim Laden leuchtet der gefüllte Teil
// des Ladebalkens und atmet, das Lichtband bleibt in der grünen Füllung, die „lädt“-Pille hat einen leuchtenden Rand.
// Nichts hinter oder unter dem Auto (Wunsch des Nutzers vom 01.12.2026). Bewegt wird nur opacity und transform.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');

test('Ladebalken: Lichtband endet an der grünen Füllung (Füllung schneidet ab)', () => {
  const css = lies('stil.css');
  assert.match(css, /\.d-balken \.d-fuell \{[^}]*overflow: hidden;[^}]*\}/);
  // das Lichtband hängt in der Füllung, nicht im Balken
  assert.match(lies('detail.mjs'), /const glanz = lage\(h\('div', 'd-glanz', fuell\)/);
});

test('Ladebalken: Schein und Kopf nur beim Laden, Schein atmet über opacity als Deko', () => {
  const q = lies('detail.mjs');
  const a = q.indexOf('// Ladebalken mit Ladeziel unter dem Bild');
  const b = q.indexOf('// Diese Ladung:');
  assert.ok(a > 0 && b > a);
  const teil = q.slice(a, b);
  assert.match(teil, /if \(m\.laedt && fuellW > 80\) \{\s*\/\/ lädt:[^\n]*\n\s*const bs = lage\(h\('div', 'd-balkenschein', ebene\), BX, BY, fuellW, BH\);/);
  assert.match(teil, /schleife\(o, bi, \[\{ opacity: [\d.]+ \}, \{ opacity: 1 \}, \{ opacity: [\d.]+ \}\], \{ duration: 2200, easing: 'ease-in-out' \}, 'deko',/);
  assert.match(teil, /d-balkenkopf/);
  assert.doesNotMatch(teil, /filter|blur/);
});

test('Stil: Schein als fester Schatten bzw. Verlauf, kein Filter; kein Schein hinter dem Auto', () => {
  const css = lies('stil.css');
  assert.match(css, /\.d-balkenschein-i \{[^}]*box-shadow:[^}]*\}/);
  assert.match(css, /\.d-pillenschein \{[^}]*box-shadow:[^}]*\}/);
  assert.doesNotMatch(css, /ladeschein|ladehof/);
  assert.doesNotMatch(lies('detail.mjs'), /ladeschein|ladehof/);
  assert.doesNotMatch(lies('stern.mjs'), /ladeschein/);
  assert.doesNotMatch(css, /filter:\s*blur/);
});

test('Pille: leuchtender Rand nur, wenn die Auto-Ansicht ihn verlangt (lädt)', () => {
  const q = lies('detail.mjs');
  assert.match(q, /pille\(o, XR, 110, m\.zustand, 300, \{ schein: m\.laedt \}\)/);
  assert.match(q, /if \(schein\) \{\s*const sch = h\('div', 'd-pillenschein', p\);/);
});
