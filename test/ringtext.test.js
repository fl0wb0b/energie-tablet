'use strict';
// Wörter und Zahlen im Ring der Detailansichten: höchstens so breit wie die Sehne des Rings auf ihrer Höhe abzüglich 2 × 16 px Luft;
// sonst zweizeilig, dann kleinere Schrift (nie unter 14 px), zuletzt mit „…“ gekürzt (seite/ringtext.mjs, reine Funktionen).
const test = require('node:test');
const assert = require('node:assert/strict');

const M = () => import('../seite/ringtext.mjs');
// Einheitliche Messung im Test: 10 px je Zeichen bei 20 px Schrift (0,5 em)
const messe = (t, px) => t.length * px * 0.5;

test('sehne: Breite des Kreises auf Höhe y, ohne Treffer 0', async () => {
  const { sehne } = await M();
  assert.equal(sehne(100, 0), 200);
  assert.ok(Math.abs(sehne(100, 60) - 160) < 1e-9);
  assert.equal(sehne(100, 100), 0);
  assert.equal(sehne(100, 130), 0);
});

test('kurzes Wort bleibt einzeilig in voller Schrift und der Block rückt nicht', async () => {
  const { wortImRing } = await M();
  const r = wortImRing({ wort: 'Regen', R: 100, oben: 53, schriftPx: 20, messe });
  assert.deepEqual(r.zeilen, ['Regen']);
  assert.equal(r.schriftPx, 20);
  assert.equal(r.hoch, 0);
  assert.equal(r.gekuerzt, false);
});

test('„gefrierender Regen“ im Ring mit R 100: zwei Zeilen, Gruppe rückt nach oben, jede Zeile mit Luft im Ring', async () => {
  const { wortImRing, sehne, LUFT, MIN_SCHRIFT, ZEILENABSTAND } = await M();
  const r = wortImRing({ wort: 'gefrierender Regen', R: 100, oben: 53, schriftPx: 20, messe });
  assert.deepEqual(r.zeilen, ['gefrierender', 'Regen']);
  assert.ok(r.schriftPx >= MIN_SCHRIFT && r.schriftPx <= 20);
  assert.ok(r.hoch > 0);
  // Prüfung von außen: jede Zeile liegt mit ihrer äußeren Kante innerhalb der Sehne abzüglich 2 × Luft
  const zh = Math.round(r.schriftPx * ZEILENABSTAND);
  r.zeilen.forEach((z, i) => {
    const y0 = 53 - r.hoch + i * zh; const y1 = y0 + r.schriftPx;
    const grenze = sehne(100, Math.max(Math.abs(y0), Math.abs(y1))) - 2 * LUFT;
    assert.ok(messe(z, r.schriftPx) <= grenze + 1e-9, `${z}: ${messe(z, r.schriftPx)} > ${grenze}`);
  });
});

test('Gruppe sitzt wieder mittig: hoch ist die halbe Mehrhöhe gegenüber einer Zeile in Ausgangsgröße', async () => {
  const { wortImRing, ZEILENABSTAND } = await M();
  const r = wortImRing({ wort: 'gefrierender Regen', R: 100, oben: 53, schriftPx: 20, messe });
  const hoehe = r.schriftPx + (r.zeilen.length - 1) * Math.round(r.schriftPx * ZEILENABSTAND);
  assert.equal(r.hoch, Math.max(0, (hoehe - 20) / 2));
});

test('zu schmal auch für zwei Zeilen: Schrift schrittweise kleiner, nie unter 14 px', async () => {
  const { wortImRing, MIN_SCHRIFT } = await M();
  const breit = (t, px) => t.length * px * 0.62; // breitere Schrift: erst bei kleinerer Größe passt es
  const r = wortImRing({ wort: 'gefrierender Regen', R: 100, oben: 53, schriftPx: 20, messe: breit });
  assert.ok(r.schriftPx < 20);
  assert.ok(r.schriftPx >= MIN_SCHRIFT);
});

test('passt nichts: auf 14 px mit „…“ gekürzt, nie breiter als erlaubt', async () => {
  const { wortImRing, sehne, LUFT, MIN_SCHRIFT } = await M();
  const r = wortImRing({ wort: 'gefrierender Regen', R: 40, oben: 10, schriftPx: 20, messe });
  assert.equal(r.schriftPx, MIN_SCHRIFT);
  assert.equal(r.gekuerzt, true);
  assert.equal(r.zeilen.length, 1);
  assert.ok(r.zeilen[0].endsWith('…'));
  assert.ok(messe(r.zeilen[0], r.schriftPx) <= sehne(40, 10 + MIN_SCHRIFT) - 2 * LUFT + 1e-9);
});

test('Wort ohne Leerzeichen („Einspeisung“) wird nie gebrochen, sondern kleiner oder gekürzt', async () => {
  const { wortImRing } = await M();
  const r = wortImRing({ wort: 'Schneeschauerwolkenbruch', R: 100, oben: 53, schriftPx: 20, messe });
  assert.equal(r.zeilen.length, 1);
  assert.ok(r.gekuerzt || r.schriftPx < 20);
});

test('leeres oder fremdes Wort: keine Zeilen, kein Wurf', async () => {
  const { wortImRing } = await M();
  for (const w of ['', null, undefined, 5, {}]) {
    const r = wortImRing({ wort: w, R: 100, oben: 53, schriftPx: 20, messe });
    assert.deepEqual(r.zeilen, []);
    assert.equal(r.hoch, 0);
  }
});

test('Zahl im Ring (Schalten): einzeilig, passt oder wird kleiner', async () => {
  const { wortImRing } = await M();
  const r = wortImRing({ wort: '21,5°', R: 100, oben: -10, schriftPx: 55, messe });
  assert.deepEqual(r.zeilen, ['21,5°']);
  assert.equal(r.schriftPx, 55);
  const e = wortImRing({ wort: '1234567,5°', R: 100, oben: -10, schriftPx: 55, messe });
  assert.equal(e.zeilen.length, 1);
  assert.ok(e.schriftPx < 55);
});

test('Wörter des Wetters im Ring der Wetter-Ansicht (R 100) bleiben alle innerhalb des Rings', async () => {
  const { wortImRing, sehne, LUFT, ZEILENABSTAND } = await M();
  const WOERTER = ['klar', 'heiter', 'wolkig', 'bedeckt', 'Nebel', 'Niesel', 'Regen', 'gefrierender Regen', 'Schnee', 'Schauer', 'Schneeschauer', 'Gewitter'];
  for (const w of WOERTER) {
    const r = wortImRing({ wort: w, R: 100, oben: 53, schriftPx: 20, messe });
    const zh = Math.round(r.schriftPx * ZEILENABSTAND);
    r.zeilen.forEach((z, i) => {
      const y0 = 53 - r.hoch + i * zh; const y1 = y0 + r.schriftPx;
      assert.ok(messe(z, r.schriftPx) <= sehne(100, Math.max(Math.abs(y0), Math.abs(y1))) - 2 * LUFT + 1e-9, w);
    });
  }
});

test('der Dienst liefert seite/ringtext.mjs aus (Liste der festen Dateien)', () => {
  const srv = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'server.js'), 'utf8');
  assert.match(srv, /'ringtext\.mjs'/);
});
