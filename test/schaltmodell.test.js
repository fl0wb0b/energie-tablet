'use strict';
// Bereich „Schalten“ der Seite (seite/schaltmodell.mjs): reine Funktionen ohne DOM. Knopf im Kopf, Anordnung,
// Anzeige je Fläche (an, aus, unterwegs, nicht geschaltet, grau), nächster Sollwert an den Grenzen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const st = vorlage('stand_schalten.json');
const kopie = (o) => JSON.parse(JSON.stringify(o));
const M = () => import('../seite/schaltmodell.mjs');

test('Knopf oben rechts: 54 px wie das Zurück-Zeichen, Tippfläche mindestens 80 px, ganz rechts im Kopf', async () => {
  const { KNOPF, knopfFlaeche, imKnopf, PREIS_X } = await M();
  assert.equal(KNOPF.r * 2, 54);
  assert.equal(KNOPF.x + KNOPF.r, 1240, 'rechter Rand wie bisher der Strompreis');
  assert.ok(KNOPF.y - KNOPF.r >= 0 && KNOPF.y + KNOPF.r <= 84);
  const f = knopfFlaeche;
  assert.ok(f.x1 - f.x0 >= 80 && f.y1 - f.y0 >= 80);
  assert.ok(f.y1 <= 86, 'nur im Kopf');
  assert.ok(f.x0 > 1100, 'nicht über dem Wetter');
  assert.ok(PREIS_X < KNOPF.x - KNOPF.r - 10, 'Strom … ct rückt links daneben');
  assert.ok(imKnopf({ x: 1213, y: 43 }) && imKnopf({ x: f.x0 + 1, y: 2 }) && !imKnopf({ x: 1100, y: 43 }) && !imKnopf({ x: 1213, y: 120 }));
});

test('hatSchalter: nur mit nicht leerer Liste', async () => {
  const { hatSchalter } = await M();
  assert.equal(hatSchalter(st), true);
  for (const x of [null, [], 'x', { a: 1 }]) assert.equal(hatSchalter({ ...st, schalter: x }), false, JSON.stringify(x));
  assert.equal(hatSchalter(null), false);
});

test('modell: Flächen in der Reihenfolge des Stands, Wörter, Sollwert als „21,5°“; grau mit Hinweis ohne Verbindung', async () => {
  const { modell, HINWEIS } = await M();
  const m = modell(st);
  assert.equal(m.art, 'schalten');
  assert.equal(m.titel, 'Schalten');
  assert.deepEqual(m.flaechen.map((f) => [f.name, f.art, f.symbol]), [['Klingel', 'schalter', 'klingel'], ['Kindersicherung', 'schalter', 'schloss'],
    ['Kinderzimmer Boost', 'taster', 'boost'], ['Kinderzimmer', 'temperatur', 'temperatur']]);
  assert.equal(m.hinweis, '');
  assert.equal(HINWEIS, 'keine Verbindung zur Anlage');
  const alt = modell(vorlage('stand_schalten_alt.json'));
  assert.equal(alt.hinweis, HINWEIS);
  assert.ok(alt.flaechen.every((f) => f.alt));
  // Unsinn im Stand: wird übersprungen, Name nur als Text
  const k = kopie(st);
  k.schalter.push(null, 5, { name: 7 }, { name: 'X', art: 'rakete' });
  assert.equal(modell(k).flaechen.length, 4);
  // höchstens acht
  k.schalter = Array.from({ length: 12 }, (_, i) => ({ name: `S${i}`, art: 'schalter', an: false, alt: false }));
  assert.equal(modell(k).flaechen.length, 8);
});

test('anzeige: an hell, aus grau, Taster und Solltemperatur; alt nicht bedienbar', async () => {
  const { modell, anzeige } = await M();
  const [kl, ks, bo, tz] = modell(st).flaechen;
  assert.deepEqual(anzeige(kl, null, 0, 0), { hell: true, unterwegs: false, wort: 'an', fehl: false, wertText: null, bedienbar: true, minus: false, plus: false });
  assert.deepEqual(anzeige(ks, null, 0, 0), { hell: false, unterwegs: false, wort: 'aus', fehl: false, wertText: null, bedienbar: true, minus: false, plus: false });
  assert.equal(anzeige(bo, null, 0, 0).wort, 'Taster');
  assert.equal(anzeige(bo, null, 0, 0).hell, false);
  const t = anzeige(tz, null, 0, 0);
  assert.deepEqual([t.wertText, t.wort, t.minus, t.plus, t.hell], ['21,5°', 'Solltemperatur', true, true, true]);
  assert.deepEqual([anzeige({ ...tz, wert: 20 }, null, 0, 0).minus, anzeige({ ...tz, wert: 20 }, null, 0, 0).plus], [false, true], 'am unteren Rand gesperrt');
  assert.deepEqual([anzeige({ ...tz, wert: 24 }, null, 0, 0).minus, anzeige({ ...tz, wert: 24 }, null, 0, 0).plus], [true, false], 'am oberen Rand gesperrt');
  assert.equal(anzeige({ ...tz, wert: null }, null, 0, 0).wertText, '–');
  assert.equal(anzeige({ ...kl, an: null }, null, 0, 0).wort, '–');
  // Zustand noch nicht gemeldet: gesperrt und grau wie bei alt (Schalter ohne an, Solltemperatur ohne Wert)
  const u = anzeige({ ...kl, an: null }, null, 0, 0);
  assert.deepEqual([u.bedienbar, u.hell], [false, false]);
  const tn = anzeige({ ...tz, wert: null }, null, 0, 0);
  assert.deepEqual([tn.bedienbar, tn.hell, tn.minus, tn.plus], [false, false, false, false]);
  assert.equal(anzeige(bo, null, 0, 0).bedienbar, true, 'Taster hat keinen Zustand und bleibt bedienbar');
  for (const f of modell(vorlage('stand_schalten_alt.json')).flaechen) {
    const a = anzeige(f, null, 0, 0);
    assert.equal(a.bedienbar, false, f.name);
    assert.equal(a.hell, false);
    assert.equal(a.minus || a.plus, false);
    if (f.art === 'schalter') assert.equal(a.wort, '–', 'ohne Verbindung kein Zustand');
  }
});

test('anzeige: unterwegs bis bestätigt (5 s), dann zurück mit „nicht geschaltet“ (2,5 s)', async () => {
  const { modell, anzeige, bestaetigt, UNTERWEGS_MS, FEHL_MS } = await M();
  assert.equal(UNTERWEGS_MS, 5000);
  assert.equal(FEHL_MS, 2500);
  const [kl, ks, , tz] = modell(st).flaechen;
  const a = { ziel: 1, seit: 1000 };
  const u = anzeige(ks, a, 0, 1500);
  assert.deepEqual([u.hell, u.unterwegs, u.wort], [true, true, 'schaltet …'], 'unterwegs: kein Zustandswort, sondern „schaltet …“');
  assert.equal(anzeige(kl, { ziel: 0, seit: 1000 }, 0, 1500).wort, 'schaltet …');
  assert.equal(anzeige(ks, a, 0, 1000 + UNTERWEGS_MS).wort, 'aus', 'nach 5 s ohne Bestätigung wieder der gemeldete Zustand');
  assert.equal(anzeige(ks, null, 0, 1500).wort, 'aus');
  assert.equal(bestaetigt(ks, a), false);
  assert.equal(bestaetigt({ ...ks, an: true }, a), true);
  assert.equal(bestaetigt(kl, { ziel: 0 }), false);
  assert.equal(bestaetigt(tz, { ziel: 21.5 }), true);
  assert.equal(bestaetigt(tz, { ziel: 22 }), false);
  const tu = anzeige(tz, { ziel: 22, seit: 0 }, 0, 100);
  assert.deepEqual([tu.wertText, tu.unterwegs], ['22,0°', true]);
  // nach 5 s ohne Bestätigung: nicht mehr unterwegs
  assert.equal(anzeige(ks, a, 0, 1000 + UNTERWEGS_MS).unterwegs, false);
  // „nicht geschaltet“ bis fehlBis, Zustand wie gemeldet
  const f = anzeige(ks, null, 9000, 8000);
  assert.deepEqual([f.hell, f.wort, f.fehl], [false, 'nicht geschaltet', true]);
  assert.equal(anzeige(ks, null, 9000, 9000).wort, 'aus');
});

test('naechster: Sollwert ± Schritt ab dem gewünschten (sonst gemeldeten) Wert, nie über die Grenzen', async () => {
  const { modell, naechster } = await M();
  const tz = modell(st).flaechen[3];
  assert.equal(naechster(tz, null, 1), 22);
  assert.equal(naechster(tz, null, -1), 21);
  assert.equal(naechster(tz, { ziel: 23.5 }, 1), 24);
  assert.equal(naechster(tz, { ziel: 24 }, 1), null, 'oben gesperrt');
  assert.equal(naechster({ ...tz, wert: 20 }, null, -1), null, 'unten gesperrt');
  assert.equal(naechster({ ...tz, wert: null }, null, 1), null, 'ohne Wert nichts');
  assert.equal(naechster({ ...tz, schritt: 0.1, wert: 21.3 }, null, 1), 21.4);
});

test('lage: eine Reihe bis vier Flächen, sonst zwei; Solltemperatur breiter; nichts überlappt, alles in der Bühne', async () => {
  const { lage, TASTE_R } = await M();
  assert.ok(TASTE_R * 2 >= 80, '− und + mindestens 80 px');
  for (const arten of [['schalter', 'schalter', 'taster', 'temperatur'], ['schalter'], ['temperatur'], ['schalter', 'temperatur', 'temperatur'],
    Array(8).fill('schalter'), Array(8).fill('temperatur'), ['schalter', 'schalter', 'schalter', 'schalter', 'temperatur'], ['taster', 'temperatur', 'schalter', 'schalter', 'schalter', 'temperatur']]) {
    const l = lage(arten);
    assert.equal(l.length, arten.length);
    const kaesten = [];
    l.forEach((p, i) => {
      const D = (2 * p.R * 60) / 54;
      kaesten.push([p.cx - D / 2, p.cy - D / 2, p.cx + D / 2, p.cy + D / 2]);
      if (arten[i] === 'temperatur') {
        for (const s of [-1, 1]) kaesten.push([p.cx + s * p.taste - TASTE_R, p.cy - TASTE_R, p.cx + s * p.taste + TASTE_R, p.cy + TASTE_R]);
        assert.ok(p.taste - TASTE_R > D / 2, 'Tasten außerhalb des Rings');
      }
      // Name und Wort darunter
      const nb = Math.min(240, p.breite - 16) / 2;
      assert.ok(nb * 2 >= 150, 'Platz für den Namen');
      kaesten.push([p.cx - nb, p.nameY, p.cx + nb, p.wortY + 24]);
      assert.ok(p.R >= 40);
    });
    for (const k of kaesten) assert.ok(k[0] >= 20 && k[2] <= 1260 && k[1] >= 90 && k[3] <= 760, `${arten} ${k}`);
    for (let i = 0; i < kaesten.length; i++) for (let j = i + 1; j < kaesten.length; j++) {
      const [a, b] = [kaesten[i], kaesten[j]];
      const ueber = a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      assert.ok(!ueber, `${arten}: ${a} / ${b}`);
    }
  }
  const vier = lage(['schalter', 'schalter', 'taster', 'temperatur']);
  assert.ok(vier.every((p) => p.cy === vier[0].cy), 'eine Reihe');
  assert.ok(vier[0].R >= 90, 'große Ringe');
});

test('wunsch kennt schalten (?zeige=schalten, nur mit Vorlage)', async () => {
  const { wunsch } = await import('../seite/detailmodell.mjs');
  assert.deepEqual(wunsch('schalten'), [{ art: 'schalten' }]);
  assert.deepEqual(wunsch('wp,schalten'), [{ art: 'wp' }, { art: 'schalten' }]);
});

test('Seite: Schaltbefehle nur über den Sender aus daten.mjs (POST /api/schalte), Namen nur über textContent', () => {
  const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
  const ohne = (t) => t.replace(/\/\/[^\n]*/g, '');
  for (const n of ['detail.mjs', 'schaltmodell.mjs', 'stern.mjs', 'modell.mjs', 'detailmodell.mjs', 'bewegung.mjs']) {
    assert.doesNotMatch(ohne(lies(n)), /fetch\(|XMLHttpRequest|innerHTML|outerHTML|insertAdjacentHTML/, n);
  }
  const d = ohne(lies('daten.mjs'));
  assert.equal((d.match(/fetch\(/g) || []).length, 2, 'Stand und Schalten');
  assert.match(d, /fetch\('\/api\/schalte', \{ method: 'POST'/);
  assert.match(d, /try \{ Detail\.setzeSender\(schalte\); \}/);
  assert.doesNotMatch(d, /innerHTML/);
  // der Tipp prüft die Bedienbarkeit (auch: Zustand unbekannt), bevor etwas gesendet wird
  const det = ohne(lies('detail.mjs'));
  assert.match(det, /if \(!SM\.anzeige\(f, a, null, jetzt\)\.bedienbar\) return;/);
});
