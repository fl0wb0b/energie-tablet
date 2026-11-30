'use strict';
// Abfallkalender auf der Seite (seite/abfallmodell.mjs): Hinweis im Kopf und Modell der Ansicht als reine Funktionen;
// Quelltext von Kopf und Ansicht: nur transform/opacity, Text nur über textContent, Kopf ohne Kalender wie bisher
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const M = () => import('../seite/abfallmodell.mjs');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const T = (art, tag, in_tagen, sorte) => ({ art, tag, in_tagen, sorte });

test('Farben der Sorten', async () => {
  const { FARBEN } = await M();
  assert.deepEqual(FARBEN, { rest: '#8e8e8e', bio: '#9a6a3a', gelb: '#e8c53a', papier: '#4a90d9', sonst: '#ffffff' });
});

test('Hinweis im Kopf: heute/morgen hell, später Wochentag kurz und grau; Farbe der Sorte; ohne Termine null', async () => {
  const { hinweis } = await M();
  assert.deepEqual(hinweis({ termine: [T('Restabfall', '2026-11-30', 0, 'rest')], alt: false }), { farbe: '#8e8e8e', wann: 'heute', arten: 'Restabfall', hell: true });
  assert.deepEqual(hinweis({ termine: [T('Papier', '2026-12-01', 1, 'papier')], alt: false }), { farbe: '#4a90d9', wann: 'morgen', arten: 'Papier', hell: true });
  assert.deepEqual(hinweis({ termine: [T('Bioabfall', '2026-12-03', 3, 'bio')], alt: false }), { farbe: '#9a6a3a', wann: 'Do', arten: 'Bioabfall', hell: false });
  assert.equal(hinweis({ termine: [T('Papier', '2026-12-01', 1, 'papier')], alt: true }).hell, false, 'alter Kalender: grau');
  assert.equal(hinweis({ termine: [T('Sperrmüll', '2026-12-01', 1, 'unbekannt')], alt: false }).farbe, '#ffffff');
  for (const a of [null, undefined, {}, { termine: [] }, { termine: [{ art: 'X', tag: '1.12.', in_tagen: 1 }] }]) assert.equal(hinweis(a), null);
});

test('Mehrere Arten am selben nächsten Tag mit „ + “; zu lang: erste Art und „+n“', async () => {
  const { hinweis } = await M();
  const zwei = hinweis({ termine: [T('Bioabfall', '2026-12-03', 3, 'bio'), T('Gelbe Tonne', '2026-12-03', 3, 'gelb'), T('Papier', '2026-12-08', 8, 'papier')] });
  assert.deepEqual([zwei.wann, zwei.arten, zwei.farbe], ['Do', 'Bioabfall + Gelbe Tonne', '#9a6a3a']);
  const lang = hinweis({ termine: [T('Restabfall', '2026-12-01', 1, 'rest'), T('Gelbe Tonne', '2026-12-01', 1, 'gelb'), T('Papier', '2026-12-01', 1, 'papier')] });
  assert.equal(lang.arten, 'Restabfall +2');
  const zweiLang = hinweis({ termine: [T('Restabfall 14-täglich', '2026-12-01', 1, 'rest'), T('Wertstofftonne', '2026-12-01', 1, 'gelb')] });
  assert.equal(zweiLang.arten, 'Restabfall 14-täglich +1');
});

test('Datum und Abstand: „Do 03.12.“, „heute“, „morgen“, „in 4 Tagen“', async () => {
  const { datumText, wannText, wochentag } = await M();
  assert.equal(datumText('2026-12-03'), 'Do 03.12.');
  assert.equal(datumText('2027-01-01'), 'Fr 01.01.');
  assert.equal(datumText('kaputt'), '');
  assert.equal(wochentag('2026-11-30'), 'Mo');
  assert.deepEqual([0, 1, 4, 16].map(wannText), ['heute', 'morgen', 'in 4 Tagen', 'in 16 Tagen']);
});

test('Modell der Ansicht: der nächste Termin groß, die folgenden (höchstens 6) als Liste; alt; Form', async () => {
  const { modell } = await M();
  const termine = [T('Papier', '2026-11-30', 1, 'papier'), T('Restabfall', '2026-12-01', 2, 'rest'), T('Bioabfall', '2026-12-03', 4, 'bio')];
  const m = modell({ abfall: { termine, alt: false } });
  assert.equal(m.art, 'abfall');
  assert.equal(m.titel, 'Abfall');
  assert.deepEqual(m.naechster, { art: 'Papier', sorte: 'papier', farbe: '#4a90d9', datum: 'Mo 30.11.', wann: 'morgen', bald: true });
  assert.deepEqual(m.liste.map((x) => [x.art, x.datum, x.wann, x.bald]), [['Restabfall', 'Di 01.12.', 'in 2 Tagen', false], ['Bioabfall', 'Do 03.12.', 'in 4 Tagen', false]]);
  assert.equal(m.ueberschrift, 'Nächste Abholungen');
  assert.equal(modell({ abfall: { termine, alt: true } }).ueberschrift, 'Nächste Abholungen · Kalender nicht aktuell');
  const viele = Array.from({ length: 12 }, (_, i) => T(`Art ${i}`, `2026-12-${String(i + 1).padStart(2, '0')}`, i + 1, 'sonst'));
  assert.equal(modell({ abfall: { termine: viele } }).liste.length, 6);
  assert.equal(modell({ abfall: { termine, alt: false } }).form, m.form);
  assert.notEqual(modell({ abfall: { termine: termine.slice(1), alt: false } }).form, m.form);
  assert.equal(modell({ abfall: null }), null);
  assert.equal(modell({ abfall: { termine: [], alt: false } }), null);
  assert.equal(modell({}), null);
});

test('Tippfläche: linker Teil des Kopfes, mindestens 80 px hoch, nur mit Hinweis; Übersichtsmodell trägt den Hinweis', async () => {
  const { imHinweis, TIPP } = await M();
  const { baue, ohneVerbindung } = await import('../seite/modell.mjs');
  assert.ok(TIPP.y1 - TIPP.y0 >= 80);
  assert.ok(TIPP.x1 < 490, 'Datumsfläche bleibt frei');
  const st = { abfall: { termine: [T('Papier', '2026-12-01', 1, 'papier')], alt: false } };
  assert.equal(imHinweis({ x: 120, y: 40 }, st), true);
  assert.equal(imHinweis({ x: 120, y: 90 }, st), false);
  assert.equal(imHinweis({ x: 600, y: 40 }, st), false);
  assert.equal(imHinweis({ x: 120, y: 40 }, {}), false, 'ohne Termine keine Tippfläche');
  assert.deepEqual(baue(st).abfall, { farbe: '#4a90d9', wann: 'morgen', arten: 'Papier', hell: true });
  assert.equal(baue({}).abfall, null, 'ohne Kalender: Kopf wie bisher');
  assert.equal(baue(ohneVerbindung(st)).abfall, null);
});

test('Quelltext: Kopf und Ansicht „Abfall“ bewegen nur transform und opacity, Text nur über textContent; eingebunden', () => {
  const ERLAUBT = new Set(['transform', 'opacity', 'offset', 'duration', 'delay', 'easing', 'iterations', 'fill']);
  const js = ohneKommentare(lies('detailzusatz.mjs'));
  const teil = js.slice(js.indexOf('function abfall('));
  assert.ok(teil.length > 100, 'Abschnitt Abfall gefunden');
  const aufrufe = [...js.matchAll(/\b(anim|schleife|umkehrbar)\(o, [^,]+, \[([\s\S]*?)\]/g)];
  assert.ok(aufrufe.length >= 6, `${aufrufe.length} Bewegungen`);
  for (const a of aufrufe) for (const [, k] of a[2].matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(ERLAUBT.has(k), `${k} in ${a[0].slice(0, 80)}`);
  assert.match(teil, /ausKopf\.push\(/, 'der Hinweis im Kopf wird zum Held');
  const kopf = ohneKommentare(lies('abfallkopf.mjs'));
  for (const q of [js, kopf]) {
    assert.doesNotMatch(q, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
    assert.doesNotMatch(q, /['"]filter['"]|style\.filter|stroke-dashoffset|requestAnimationFrame|setInterval|setTimeout|\.animate\(/);
  }
  assert.match(kopf, /textContent = h\.wann/);
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /Z\.imAbfall\(p, stand\)\) \{ oeffne\('abfall', null, false\); return; \}/);
  assert.match(det, /Z\.kopfAus\(o, HELFER\);/);
  const stern = ohneKommentare(lies('stern.mjs'));
  assert.match(stern, /AbfallKopf\.aufbau\(kopfSvg\)/);
  assert.match(stern, /AbfallKopf\.zeichne\(S\.abfall, m\.abfall\)/);
  const srv = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  for (const n of ['abfallmodell.mjs', 'abfallkopf.mjs']) assert.match(srv, new RegExp(`'${n.replace('.', '\\.')}'`));
  // Die Bühne und ihre Skalierung bleiben unverändert
  assert.match(det, /function richte\(\) \{/);
});
