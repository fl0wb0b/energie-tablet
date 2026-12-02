'use strict';
// Symbol „Klingel aus“ in der Kopfleiste: Rechenregel (seite/modell.mjs), Lage im Kopf und Abstand zum Abfallhinweis.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const modell = () => import('../seite/modell.mjs');
const sw = (o) => ({ name: 'Klingel', art: 'schalter', symbol: 'klingel', an: false, alt: false, ...o });

test('klingelAus: nur der Schalter mit Symbol klingel, aus und nicht veraltet', async () => {
  const { klingelAus } = await modell();
  assert.equal(klingelAus([sw()]), true);
  assert.equal(klingelAus([sw({ an: true })]), false, 'an');
  assert.equal(klingelAus([sw({ alt: true })]), false, 'veraltet');
  assert.equal(klingelAus([sw({ alt: undefined })]), false, 'ohne alt-Angabe wie veraltet');
  assert.equal(klingelAus([sw({ an: null })]), false, 'Zustand unbekannt');
  assert.equal(klingelAus([]), false, 'kein Schalter');
  assert.equal(klingelAus(null), false);
  assert.equal(klingelAus(undefined), false);
  assert.equal(klingelAus('x'), false);
  assert.equal(klingelAus([null, 5, 'a']), false);
  assert.equal(klingelAus([sw({ symbol: 'schloss', name: 'Kindersicherung' })]), false, 'falsches Symbol');
  assert.equal(klingelAus([sw({ symbol: 'schloss', name: 'Kindersicherung' }), sw()]), true, 'mehrere Schalter');
  assert.equal(klingelAus([sw({ symbol: 'schloss', an: false }), sw({ an: true })]), false, 'anderer Schalter aus, Klingel an');
});

test('baue: klingelAus kommt aus stand.schalter', async () => {
  const { baue } = await modell();
  assert.equal(baue({ schalter: [sw()] }).klingelAus, true);
  assert.equal(baue({ schalter: [sw({ an: true })] }).klingelAus, false);
  assert.equal(baue({}).klingelAus, false);
  assert.equal(baue(null).klingelAus, false);
});

test('Abfallhinweis (Tonnen und Tag, ohne Artname): endet immer vor dem Symbol, nichts muss gestaucht werden', async () => {
  const A = await import('../seite/abfallkopf.mjs');
  const { TONNEN_MAX } = await import('../seite/abfallmodell.mjs');
  // längster Tag „morgen“ (22 px fett, großzügig 0,62 × Schrift je Zeichen) hinter sechs Tonnen
  assert.ok(A.textX(TONNEN_MAX) + 6 * A.KOPF_ABFALL.schrift * 0.62 < 434.7);
  assert.equal(A.breiteMax, undefined, 'keine Stauchung mehr');
});

test('Quelltext: Symbol in der Kopf-Ebene an festem Platz, ohne Antippen, Text/Zeitgeber/Abruf unverändert', () => {
  const q = fs.readFileSync(path.join(__dirname, '..', 'seite', 'stern.mjs'), 'utf8');
  assert.match(q, /translate\(434\.7 24\) scale\(1\.6\)/);
  assert.match(q, /'pointer-events': 'none'/);
  for (const d of ['M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5', 'M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7', 'M10.3 21a1.94 1.94 0 0 0 3.4 0', 'm2 2 20 20']) {
    assert.ok(q.includes(d), d);
  }
  assert.match(q, /#f5a93b/);
  assert.doesNotMatch(q, /innerHTML|setInterval|fetch\(/);
});
