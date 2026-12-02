'use strict';
// Anlagenbild der Ansicht „Wärmepumpe“: Maße im Code (WP_ANLAGE in seite/detailmodell.mjs) gleich denen des Bildpakets
// (test/vorlagen/wp_anlage.json, unverändert aus anlage.json übernommen); die drei Bilder in seite/bild/wp passen dazu.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'wp_anlage.json'), 'utf8'));
const ORDNER = path.join(__dirname, '..', 'seite', 'bild', 'wp');

// Breite und Höhe einer WebP-Datei (erweitertes Format VP8X: Leinwand 24 Bit, minus 1) und ob sie einen Alphakanal hat
function webp(datei) {
  const b = fs.readFileSync(datei);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.toString('ascii', 8, 12), 'WEBP');
  assert.equal(b.toString('ascii', 12, 16), 'VP8X', `${datei}: erweitertes Format`);
  return { b: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1, alpha: (b[20] & 0x10) !== 0 };
}

test('WP_ANLAGE: Maße gleich anlage.json (Bild, Lüfterfeld, Vorlauf, Rücklauf, Gerät, Heizkörper)', async () => {
  const { WP_ANLAGE: A } = await import('../seite/detailmodell.mjs');
  assert.deepEqual(A.bild, { breite: J.bild.breite, hoehe: J.bild.hoehe });
  const L = J.luefter;
  assert.deepEqual(A.luefter, { x: L.x, y: L.y, breite: L.breite, hoehe: L.hoehe, bilder: L.bilder });
  assert.equal(L.spalten * L.zeilen, L.bilder);
  assert.equal(L.grad_je_bild * L.bilder, 120, 'zwölf Bilder sind eine Flügelteilung');
  for (const k of ['vorlauf', 'ruecklauf']) assert.deepEqual(A[k], { von: J[k].von, bis: J[k].bis, dicke: J[k].dicke }, k);
  assert.deepEqual(A.geraet, J.geraet);
  assert.deepEqual(A.heizkoerper, J.heizkoerper);
  // Lage in der Ansicht: x 40, y 172, Breite 1200 (Faktor 1200/1800)
  assert.deepEqual(A.lage, { x: 40, y: 172, breite: 1200 });
  assert.equal(A.lage.breite / A.bild.breite, 2 / 3);
});

test('Bilder in seite/bild/wp: genau die drei aus dem Paket (Rückfall der 3D-Ansicht), das Modell und seine gebackene Verdeckung, Bilder mit durchsichtigem Grund und den Maßen aus anlage.json', () => {
  assert.deepEqual(fs.readdirSync(ORDNER).sort(), ['anlage.webp', 'anlage_aus.webp', 'ao.bin', 'luefter.webp', 'modell.bin']);
  assert.deepEqual(Object.values(J.bild.dateien).sort(), ['anlage.webp', 'anlage_aus.webp']);
  for (const n of ['anlage.webp', 'anlage_aus.webp']) assert.deepEqual(webp(path.join(ORDNER, n)), { b: J.bild.breite, h: J.bild.hoehe, alpha: true }, n);
  assert.equal(J.luefter.datei, 'luefter.webp');
  assert.deepEqual(webp(path.join(ORDNER, 'luefter.webp')), { b: J.luefter.breite * J.luefter.spalten, h: J.luefter.hoehe * J.luefter.zeilen, alpha: true });
});
