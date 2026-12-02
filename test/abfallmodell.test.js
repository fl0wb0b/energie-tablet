'use strict';
// Abfallkalender im Kopf (seite/abfallmodell.mjs, seite/abfallkopf.mjs): links nur noch die Tonnen des nächsten Abholtags und
// der Tag; welche Tonnen, welcher Tag, hell/gedämpft/alt, Zeichnung mit Wegwerf-DOM, Tippfläche; Quelltext ohne Filter, Text nur
// über textContent. Der Kalender dahinter: test/kalender.test.js.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const M = () => import('../seite/abfallmodell.mjs');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const T = (art, tag, in_tagen, sorte) => ({ art, tag, in_tagen, sorte });
const BIO = '#9a6a3a'; const GELB = '#e8c53a'; const PAPIER = '#4a90d9'; const REST = '#8e8e8e';

test('Farben der Sorten', async () => {
  const { FARBEN } = await M();
  assert.deepEqual(FARBEN, { rest: '#8e8e8e', bio: '#9a6a3a', gelb: '#e8c53a', papier: '#4a90d9', sonst: '#ffffff' });
});

test('Hinweis im Kopf: Tonne in der Farbe der Sorte und der Tag (heute, morgen, sonst Wochentag kurz), kein Artname; ohne Termine null', async () => {
  const { hinweis } = await M();
  assert.deepEqual(hinweis({ termine: [T('Restabfall', '2026-11-30', 0, 'rest')], alt: false }), { farben: [REST], wann: 'heute', stufe: 'hell' });
  assert.deepEqual(hinweis({ termine: [T('Papier', '2026-12-01', 1, 'papier')], alt: false }), { farben: [PAPIER], wann: 'morgen', stufe: 'hell' });
  assert.deepEqual(hinweis({ termine: [T('Restabfall', '2026-12-01', 2, 'rest')] }), { farben: [REST], wann: 'Di', stufe: 'hell' });
  assert.deepEqual(hinweis({ termine: [T('Bioabfall', '2026-12-03', 3, 'bio')], alt: false }), { farben: [BIO], wann: 'Do', stufe: 'gedaempft' });
  assert.deepEqual(hinweis({ termine: [T('Papier', '2026-12-04', 5, 'papier')] }), { farben: [PAPIER], wann: 'Fr', stufe: 'gedaempft' });
  assert.equal(hinweis({ termine: [T('Sperrmüll', '2026-12-01', 1, 'unbekannt')], alt: false }).farben[0], '#ffffff');
  for (const a of [null, undefined, {}, { termine: [] }, { termine: [{ art: 'X', tag: '1.12.', in_tagen: 1 }] }]) assert.equal(hinweis(a), null);
});

test('Hinweis: alle Arten des nächsten Tages nebeneinander in der Reihenfolge des Stands (höchstens sechs), spätere Tage nicht', async () => {
  const { hinweis, TONNEN_MAX } = await M();
  const zwei = hinweis({ termine: [T('Bioabfall', '2026-12-04', 2, 'bio'), T('Gelbe Tonne', '2026-12-04', 2, 'gelb'), T('Papier', '2026-12-05', 3, 'papier')] });
  assert.deepEqual(zwei, { farben: [BIO, GELB], wann: 'Fr', stufe: 'hell' });
  const drei = hinweis({ termine: [T('Restabfall', '2026-11-29', 0, 'rest'), T('Gelbe Tonne', '2026-11-29', 0, 'gelb'), T('Papier', '2026-11-29', 0, 'papier')] });
  assert.deepEqual(drei.farben, [REST, GELB, PAPIER]);
  assert.equal(TONNEN_MAX, 6);
  const viele = Array.from({ length: 9 }, (_, i) => T(`Art ${i}`, '2026-12-01', 1, i % 2 ? 'bio' : 'gelb'));
  assert.equal(hinweis({ termine: viele }).farben.length, 6);
});

test('Hinweis: hell bis zwei Tage vor der Abholung, danach gedämpft; alter Kalender: grau (Tonnen und Tag)', async () => {
  const { hinweis, HELL_TAGE } = await M();
  assert.equal(HELL_TAGE, 2);
  const stufe = (n, alt) => hinweis({ termine: [T('Bioabfall', '2026-12-10', n, 'bio'), T('Gelbe Tonne', '2026-12-10', n, 'gelb')], alt }).stufe;
  assert.deepEqual([0, 1, 2, 3, 5, 15].map((n) => stufe(n, false)), ['hell', 'hell', 'hell', 'gedaempft', 'gedaempft', 'gedaempft']);
  assert.deepEqual([0, 1, 2, 3].map((n) => stufe(n, true)), ['alt', 'alt', 'alt', 'alt']);
  assert.deepEqual(hinweis({ termine: [T('Bioabfall', '2026-12-04', 2, 'bio'), T('Gelbe Tonne', '2026-12-04', 2, 'gelb')], alt: true }).farben, [REST, REST]);
});

test('Datum und Abstand: „Do 03.12.“, „heute“, „morgen“, „übermorgen“, „in 4 Tagen“', async () => {
  const { datumText, wannText, wochentag } = await M();
  assert.equal(datumText('2026-12-03'), 'Do 03.12.');
  assert.equal(datumText('2027-01-01'), 'Fr 01.01.');
  assert.equal(datumText('kaputt'), '');
  assert.equal(wochentag('2026-11-30'), 'Mo');
  assert.deepEqual([0, 1, 2, 3, 4, 16].map(wannText), ['heute', 'morgen', 'übermorgen', 'in 3 Tagen', 'in 4 Tagen', 'in 16 Tagen']);
});

test('Tippfläche: so groß wie bisher (linker Teil des Kopfes bis vor die Datumsfläche, ganze Höhe), nur mit Tonnen; Übersichtsmodell trägt den Hinweis', async () => {
  const { imHinweis, TIPP } = await M();
  const { baue, ohneVerbindung } = await import('../seite/modell.mjs');
  assert.deepEqual(TIPP, { x0: 0, x1: 480, y0: 0, y1: 86 });
  const st = { abfall: { termine: [T('Papier', '2026-12-01', 1, 'papier')], alt: false } };
  assert.equal(imHinweis({ x: 44, y: 41 }, st), true, 'auf der Tonne');
  assert.equal(imHinweis({ x: 300, y: 70 }, st), true);
  assert.equal(imHinweis({ x: 120, y: 90 }, st), false);
  assert.equal(imHinweis({ x: 600, y: 40 }, st), false, 'Datumsfläche gehört dem Kalender über das Datum');
  assert.equal(imHinweis({ x: 120, y: 40 }, {}), false, 'ohne Termine keine Tippfläche');
  assert.deepEqual(baue(st).abfall, { farben: [PAPIER], wann: 'morgen', stufe: 'hell' });
  assert.equal(baue({}).abfall, null, 'ohne Kalender: Kopf wie bisher');
  assert.equal(baue(ohneVerbindung(st)).abfall, null);
});

// ---------- Zeichnung mit Wegwerf-DOM
class El {
  constructor(name) { this.name = name; this.attr = {}; this.kinder = []; this.textContent = ''; }
  appendChild(k) { this.kinder.push(k); return k; }
  setAttribute(n, v) { this.attr[n] = String(v); }
}
async function kopf() {
  globalThis.document = { getElementById: () => null, createElementNS: (ns, n) => new El(n) };
  const K = await import('../seite/abfallkopf.mjs');
  const svg = new El('svg');
  const teil = K.aufbau(svg);
  return { K, teil, svg };
}
const sichtbar = (teil) => teil.tonnen.filter((x) => x.g.attr.display === 'inline');

test('Zeichnung: Tonnen nebeneinander in ihrer Farbe (Form wie das Symbol TONNE), dahinter der Tag; Lage wie in der Probe', async () => {
  const { K, teil } = await kopf();
  const { hinweis, TONNE } = await M();
  assert.equal(teil.g.attr.display, 'none', 'vor dem ersten Stand unsichtbar');
  K.zeichne(teil, hinweis({ termine: [T('Bioabfall', '2026-12-04', 2, 'bio'), T('Gelbe Tonne', '2026-12-04', 2, 'gelb'), T('Papier', '2026-12-05', 3, 'papier')] }));
  assert.equal(teil.g.attr.display, 'inline');
  const v = sichtbar(teil);
  assert.deepEqual(v.map((x) => x.g.attr.stroke), [BIO, GELB]);
  assert.deepEqual(v.map((x) => x.g.attr.transform), ['translate(44 41) scale(1.05)', 'translate(78 41) scale(1.05)'], 'wie probe_kopf (kopf.html)');
  // jede Tonne: Schein-Striche und die Linie, je mit den fünf Pfaden der Tonne
  for (const x of v) {
    for (const g of x.g.kinder) assert.deepEqual(g.kinder.map((p) => p.attr.d), TONNE);
    assert.equal(x.g.kinder[x.g.kinder.length - 1].attr['stroke-width'], '2.3');
  }
  assert.equal(teil.t.textContent, 'Fr');
  assert.deepEqual([teil.t.attr.x, teil.t.attr.y, teil.t.attr['font-size'], teil.t.attr['font-weight'], teil.t.attr.fill], ['104', '50', '22', '700', '#fff']);
  // eine Tonne: Tag bei x 70 (wie bisher der Text)
  K.zeichne(teil, hinweis({ termine: [T('Papier', '2026-12-01', 1, 'papier')] }));
  assert.equal(sichtbar(teil).length, 1);
  assert.deepEqual([teil.t.attr.x, teil.t.textContent], ['70', 'morgen']);
  // ohne Termine: alles weg
  K.zeichne(teil, null);
  assert.equal(teil.g.attr.display, 'none');
});

test('Zeichnung: hell mit leichtem Schein und weißem Tag, gedämpft ohne Schein mit grauem Tag, alt alles grau ohne Schein', async () => {
  const { K, teil } = await kopf();
  const { hinweis } = await M();
  const zeige = (n, alt) => K.zeichne(teil, hinweis({ termine: [T('Bioabfall', '2026-12-10', n, 'bio'), T('Gelbe Tonne', '2026-12-10', n, 'gelb')], alt }));
  const schein = () => sichtbar(teil).map((x) => x.schein.map((s) => s.attr.display).join());
  zeige(2, false);
  assert.deepEqual(schein(), ['inline,inline,inline', 'inline,inline,inline']);
  assert.deepEqual(sichtbar(teil).map((x) => x.g.attr.opacity), ['1', '1']);
  assert.equal(teil.t.attr.fill, '#fff');
  zeige(3, false);
  assert.deepEqual(schein(), ['none,none,none', 'none,none,none']);
  assert.deepEqual(sichtbar(teil).map((x) => [x.g.attr.stroke, x.g.attr.opacity]), [[BIO, String(K.GEDAEMPFT)], [GELB, String(K.GEDAEMPFT)]]);
  assert.ok(K.GEDAEMPFT < 1 && K.GEDAEMPFT >= 0.5);
  assert.equal(teil.t.attr.fill, '#8e8e8e');
  zeige(1, true);
  assert.deepEqual(schein(), ['none,none,none', 'none,none,none']);
  assert.deepEqual(sichtbar(teil).map((x) => [x.g.attr.stroke, x.g.attr.opacity]), [[REST, '1'], [REST, '1']]);
  assert.equal(teil.t.attr.fill, '#8e8e8e');
  // Schein: schwache, breite Striche (Deckkraft je Gruppe, damit sich Pfade nicht aufaddieren)
  for (const s of K.SCHEIN) assert.ok(s.breite > 2.3 && s.deckkraft > 0 && s.deckkraft <= 0.35);
});

test('Lage: sechs Tonnen und der längste Tag enden weit vor dem Symbol „Klingel aus“ (x 434) und der Datumsfläche (x 490)', async () => {
  const { K } = await kopf();
  const { TONNEN_MAX } = await M();
  // „morgen“ in 22 px fett ist rund 75 px breit; großzügig 22 × 0,62 je Zeichen
  assert.ok(K.textX(TONNEN_MAX) + 6 * 22 * 0.62 < 434 - 20);
  assert.equal(K.tonneX(0), 44);
  assert.equal(K.textX(2), 104);
});

test('Quelltext: Kopf ohne Filter und Bewegung, Text nur über textContent; Übersicht zeichnet den Hinweis wie bisher ein', () => {
  const kopfQ = ohneKommentare(lies('abfallkopf.mjs'));
  assert.doesNotMatch(kopfQ, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(kopfQ, /['"]filter['"]|filter:|style\.filter|feGaussianBlur|stroke-dashoffset|requestAnimationFrame|setInterval|setTimeout|\.animate\(/);
  assert.match(kopfQ, /teil\.t\.textContent = h\.wann/);
  assert.doesNotMatch(kopfQ, /h\.arten|textLength/, 'kein Artname mehr, nichts zu stauchen');
  const stern = ohneKommentare(lies('stern.mjs'));
  assert.match(stern, /AbfallKopf\.aufbau\(kopfSvg\)/);
  assert.match(stern, /AbfallKopf\.zeichne\(S\.abfall, m\.abfall\)/);
  // Symbol „Klingel aus“ und Datumsfläche bleiben, wo sie sind
  assert.match(stern, /translate\(434\.7 24\) scale\(1\.6\)/);
  assert.match(stern, /x: 490, y: 16, width: 300, height: 52, rx: 26, fill: FL/);
  const srv = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  for (const n of ['abfallmodell.mjs', 'abfallkopf.mjs']) assert.match(srv, new RegExp(`'${n.replace('.', '\\.')}'`));
});
