'use strict';
// Ansicht „Räume“ (seite/raeumemodell.mjs): reine Funktionen; Quelltext der Zeichnung (seite/detailzusatz.mjs):
// bewegt nur transform und opacity, Text nur über textContent; Einbindung in detail.mjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const M = () => import('../seite/raeumemodell.mjs');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const R = (x) => ({ id: 'wohn', name: 'Wohnen', temp: 21.4, trend: 0.31, min: 20.5, max: 22, feuchte: 45.6, feuchte_alt: false, alt: false, ...x });
const stand = (liste) => ({ detail: { raeume: liste } });

test('Modell: Name, Temperatur groß mit °, Luftfeuchte ganzzahlig mit %, Trend mit Pfeil und K/h, Band', async () => {
  const { modell } = await M();
  const m = modell(stand([R(), R({ id: 'schlaf', name: 'Schlafen', trend: -0.25 })]));
  assert.equal(m.art, 'raeume');
  assert.equal(m.titel, 'Räume');
  const r = m.raeume[0];
  assert.equal(r.name, 'Wohnen');
  assert.deepEqual([r.temp.zahl, r.temp.einheit, r.temp.grau], ['21,4', '°', false]);
  assert.deepEqual([r.feuchte.zahl, r.feuchte.einheit, r.feuchte.grau, r.feuchteGrau], ['46', '%', false, false]);
  assert.deepEqual([r.trend.pfeil, r.trend.zahl, r.trend.einheit, r.trend.grau], ['↗', '0,3', 'K/h', false]);
  assert.deepEqual([m.raeume[1].trend.pfeil, m.raeume[1].trend.zahl], ['↘', '0,3']);
  assert.deepEqual(r.band, { marke: 0.6, aussen: false, minText: '20,5°', maxText: '22,0°' });
  assert.deepEqual(Object.keys(m.werte), ['r0.temp', 'r0.feuchte', 'r0.trend', 'r1.temp', 'r1.feuchte', 'r1.trend']);
  assert.equal(modell(stand([])), null);
  assert.equal(modell({}), null);
  assert.equal(modell(null), null);
});

test('Trend: unter 0,1 K/h „gleichbleibend“ ohne Pfeil, ab 0,1 mit Pfeil; ohne Wert „–“', async () => {
  const { trend } = await M();
  for (const t of [0, 0.04, -0.09, 0.0999]) assert.deepEqual([trend(t).pfeil, trend(t).zahl, trend(t).einheit], ['', 'gleichbleibend', ''], String(t));
  assert.deepEqual([trend(0.1).pfeil, trend(0.1).zahl], ['↗', '0,1']);
  assert.deepEqual([trend(-0.1).pfeil, trend(-0.1).zahl], ['↘', '0,1']);
  assert.deepEqual([trend(1.26).zahl, trend(null).zahl, trend(null).grau], ['1,3', '–', true]);
  assert.equal(trend(0.5, true).grau, true);
});

test('Band: Marke zwischen min und max; darunter/darüber am Rand und außen (orange); ohne min/max kein Band', async () => {
  const { band, modell, MARKE_AUSSEN } = await M();
  assert.equal(MARKE_AUSSEN, '#f5a93b');
  assert.deepEqual(band(20, 20, 22), { marke: 0, aussen: false, minText: '20,0°', maxText: '22,0°' });
  assert.deepEqual(band(22, 20, 22).marke, 1);
  assert.deepEqual([band(19.2, 20, 22).marke, band(19.2, 20, 22).aussen], [0, true]);
  assert.deepEqual([band(23.5, 20, 22).marke, band(23.5, 20, 22).aussen], [1, true]);
  assert.deepEqual(band(null, 20, 22), { marke: null, aussen: false, minText: '20,0°', maxText: '22,0°' });
  assert.equal(band(21, null, 22), null);
  assert.equal(band(21, 22, 22), null);
  assert.equal(modell(stand([R({ min: null })])).raeume[0].band, null);
});

test('Ohne Luftfeuchte „–“ grau, alte Luftfeuchte grau; alte Temperatur grau; ohne Temperatur „–“ und Trend „–“', async () => {
  const { modell } = await M();
  const m = modell(stand([R({ feuchte: null }), R({ feuchte: 52, feuchte_alt: true }), R({ alt: true }), R({ temp: null, alt: true })]));
  assert.deepEqual([m.raeume[0].feuchte.zahl, m.raeume[0].feuchte.einheit, m.raeume[0].feuchte.grau, m.raeume[0].feuchteGrau], ['–', '', true, true]);
  assert.deepEqual([m.raeume[1].feuchte.zahl, m.raeume[1].feuchte.grau, m.raeume[1].feuchteGrau], ['52', true, true]);
  assert.deepEqual([m.raeume[2].temp.zahl, m.raeume[2].temp.grau, m.raeume[2].trend.grau], ['21,4', true, true]);
  assert.deepEqual([m.raeume[3].temp.zahl, m.raeume[3].temp.einheit, m.raeume[3].trend.zahl], ['–', '', '–']);
  assert.equal(m.raeume[3].band.marke, null);
});

test('Form: gleiche Namen und Marken → gleiche Form (nur Texte wechseln); andere Marke oder Tropfen → neue Form', async () => {
  const { modell } = await M();
  const f = (x) => modell(stand([R(x)])).form;
  assert.equal(f({ feuchte: 45.6 }), f({ feuchte: 47 }));
  assert.equal(f({ trend: 0.3 }), f({ trend: -0.6 }));
  assert.notEqual(f({}), f({ temp: 21.9 }));
  assert.notEqual(f({}), f({ feuchte: null }));
  assert.notEqual(f({}), f({ name: 'Bad' }));
});

test('Lage: bis vier Räume eine Reihe gleich breiter Spalten, mehr zwei Reihen; alles innerhalb der Bühne', async () => {
  const { lage } = await M();
  const v = lage(4);
  assert.deepEqual([v.reihen, v.spalten, v.k], [1, 4, 1]);
  assert.deepEqual(v.zellen.map((z) => z.x), [68, 368, 668, 968]);
  assert.ok(v.zellen.every((z) => z.y === v.zellen[0].y && z.b === 244));
  assert.deepEqual([lage(1).spalten, lage(1).zellen[0].b], [1, 1144]);
  const s = lage(6);
  assert.deepEqual([s.reihen, s.spalten], [2, 3]);
  assert.ok(s.k < 1);
  assert.deepEqual(s.zellen.map((z) => z.y), [112, 112, 112, 444, 444, 444]);
  const f = lage(5);
  assert.deepEqual([f.reihen, f.spalten, f.zellen.length], [2, 3, 5]);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) for (const z of lage(n).zellen) assert.ok(z.x >= 40 && z.x + z.b <= 1240 && z.y + 330 * lage(n).k <= 790, `${n}`);
  assert.equal(lage(0).zellen.length, 0);
});

test('Tippfläche der Temperaturzeile: ganze Zeile unten rechts, mindestens 80 px hoch, nicht im Plan darüber', async () => {
  const { imTempZeile, TEMP_ZEILE } = await M();
  assert.ok(TEMP_ZEILE.y1 - TEMP_ZEILE.y0 >= 80);
  assert.ok(TEMP_ZEILE.x0 <= 790 && TEMP_ZEILE.x1 >= 1240, 'ganze Breite der Zeile');
  assert.equal(imTempZeile({ x: 800, y: 760 }), true);
  assert.equal(imTempZeile({ x: 1230, y: 705 }), true);
  assert.equal(imTempZeile({ x: 1000, y: 690 }), false, 'Satz des Optimizers bleibt frei');
  assert.equal(imTempZeile({ x: 700, y: 760 }), false, 'Meldung links bleibt frei');
  assert.equal(imTempZeile(null), false);
});

test('Quelltext: Ansicht „Räume“ bewegt nur transform und opacity, Text nur über textContent, eingebunden in detail.mjs', () => {
  const js = ohneKommentare(lies('detailzusatz.mjs'));
  const von = js.indexOf('function raeume(');
  const bis = js.indexOf('function kalender(');
  assert.ok(von > 0, 'Abschnitt Räume gefunden');
  const teil = js.slice(von, bis > von ? bis : undefined);
  const ERLAUBT = new Set(['transform', 'opacity', 'offset', 'duration', 'delay', 'easing', 'iterations', 'fill']);
  // Schlüsselbilder über mehrere Zeilen: alles zwischen [ und ] der Bewegungsaufrufe
  const aufrufe = [...teil.matchAll(/\b(anim|schleife|umkehrbar)\(o, [^,]+, \[([\s\S]*?)\]/g)];
  assert.ok(aufrufe.length >= 3, `${aufrufe.length} Bewegungen`);
  for (const a of aufrufe) for (const [, k] of a[2].matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(ERLAUBT.has(k), `${k} in ${a[0].slice(0, 80)}`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(js, /['"]filter['"]|style\.filter|stroke-dashoffset|requestAnimationFrame|setInterval|setTimeout/);
  assert.match(teil, /verbergen\.push\(/, 'die Temperaturzeile der Übersicht verschwindet beim Öffnen');
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /import \* as Z from '\.\/detailzusatz\.mjs';/);
  assert.match(det, /Z\.imRaeume\(p, stand\)\) \{ oeffne\('raeume', null, false\); return; \}/);
  const dm = ohneKommentare(lies('detailmodell.mjs'));
  assert.match(dm, /'raeume'/);
});

test('Ohne Verbindung: die Ansicht behält ihre Räume (Namen), alle Werte „–“; der Dienst liefert die neuen Module aus', async () => {
  const { ohneVerbindung } = await import('../seite/modell.mjs');
  const { modell } = await M();
  const m = modell(ohneVerbindung(stand([R(), R({ id: 'schlaf', name: 'Schlafen' })])));
  assert.deepEqual(m.raeume.map((r) => [r.name, r.temp.zahl, r.feuchte.zahl, r.trend.zahl, r.band]), [['Wohnen', '–', '–', '–', null], ['Schlafen', '–', '–', '–', null]]);
  const srv = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  for (const n of ['detailzusatz.mjs', 'raeumemodell.mjs']) assert.match(srv, new RegExp(`'${n.replace('.', '\\.')}'`));
});
