'use strict';
// Symbol „Wallbox“ (Gehäuse mit Leuchtring um die Steckdose): Zustand des Leuchtrings aus detail.wallbox[].zustand
// (seite/modell.mjs), Zeichnung und Bewegung in der Übersicht (seite/stern.mjs, mit Wegwerf-DOM) und in der Wallbox-Ansicht
// (seite/detail.mjs, im Quelltext).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const modell = () => import('../seite/modell.mjs');
const lp = (zustand) => ({ name: 'EV Charger', zustand, auto: null, w: 0 });
const mit = (...z) => ({ detail: { wallbox: z.map(lp) } });
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));

test('wallboxZustand: lädt vor angesteckt vor frei, über alle Ladepunkte', async () => {
  const { wallboxZustand } = await modell();
  assert.equal(wallboxZustand(mit('lädt', 'frei')), 'lädt');
  assert.equal(wallboxZustand(mit('frei', 'lädt')), 'lädt');
  assert.equal(wallboxZustand(mit('angesteckt', 'lädt')), 'lädt');
  assert.equal(wallboxZustand(mit('angesteckt', 'frei')), 'angesteckt');
  assert.equal(wallboxZustand(mit('frei', 'angesteckt')), 'angesteckt');
  assert.equal(wallboxZustand(mit('frei', 'frei')), 'frei');
  assert.equal(wallboxZustand(mit('frei')), 'frei');
});

test('wallboxZustand: unbekannt oder ohne Ladepunkte gilt frei', async () => {
  const { wallboxZustand } = await modell();
  assert.equal(wallboxZustand(mit(null, null)), 'frei', 'Zustand null (ohne Werte)');
  assert.equal(wallboxZustand(mit(undefined)), 'frei');
  assert.equal(wallboxZustand(mit('schläft', 'Lädt', '')), 'frei', 'fremde Wörter zählen nicht');
  assert.equal(wallboxZustand({ detail: { wallbox: [] } }), 'frei');
  assert.equal(wallboxZustand({ detail: { wallbox: [null, 5, 'lädt'] } }), 'frei', 'Einträge ohne Objekt');
  assert.equal(wallboxZustand({ detail: { wallbox: 'lädt' } }), 'frei');
  assert.equal(wallboxZustand({ detail: null }), 'frei');
  assert.equal(wallboxZustand({}), 'frei');
  assert.equal(wallboxZustand(null), 'frei');
  assert.equal(wallboxZustand(undefined), 'frei');
});

test('baue (Übersicht) und baueDetail (Wallbox-Ansicht) tragen den Zustand des Leuchtrings', async () => {
  const { baue, wartend, ohneVerbindung } = await modell();
  const { baueDetail, form } = await import('../seite/detailmodell.mjs');
  assert.equal(baue(vorlage('stand_laden')).leuchtring, 'lädt');
  assert.equal(baue(vorlage('stand_wb_angesteckt')).leuchtring, 'angesteckt');
  assert.equal(baue(vorlage('stand_wb_frei')).leuchtring, 'frei');
  assert.equal(baue(vorlage('stand_tag')).leuchtring, 'frei', 'ohne detail');
  assert.equal(baue({}).leuchtring, 'frei');
  assert.equal(baue(null).leuchtring, 'frei');
  assert.equal(baue(wartend(vorlage('stand_laden'))).leuchtring, 'frei', 'wartend: Werte unbekannt');
  assert.equal(baue(ohneVerbindung(vorlage('stand_laden'))).leuchtring, 'frei', 'ohne Verbindung');
  for (const [n, z] of [['stand_laden', 'lädt'], ['stand_wb_angesteckt', 'angesteckt'], ['stand_wb_frei', 'frei']]) {
    assert.equal(baueDetail(vorlage(n), 'wallbox').ring.leuchtring, z, n);
  }
  // ändert sich der Zustand, wird die offene Ansicht neu gebaut (Schein und Bogen gibt es nur beim Laden)
  const f = (n) => form(baueDetail(vorlage(n), 'wallbox'));
  assert.notEqual(f('stand_laden'), f('stand_wb_angesteckt'));
  assert.notEqual(f('stand_wb_angesteckt'), f('stand_wb_frei'));
});

test('Farben des Leuchtrings: frei grau, angesteckt grün mit 0,6, lädt voll grün; Bogen hell', async () => {
  const { LEUCHTRING, LEUCHT_BOGEN, FARBE } = await modell();
  assert.deepEqual({ ...LEUCHTRING.frei }, { farbe: '#5a5a5a', deckkraft: 1 });
  assert.deepEqual({ ...LEUCHTRING.angesteckt }, { farbe: FARBE.gibt, deckkraft: 0.6 });
  assert.deepEqual({ ...LEUCHTRING['lädt'] }, { farbe: FARBE.gibt, deckkraft: 1 });
  assert.equal(FARBE.gibt, '#69c350');
  assert.equal(LEUCHT_BOGEN, '#e9ffe2');
});

test('wallboxBogen: eine Umdrehung in 1,6 s, stetig, 0…360', async () => {
  const B = await import('../seite/bewegung.mjs');
  assert.equal(B.WALLBOX_UMLAUF_S, 1.6);
  assert.equal(B.wallboxBogen(0), 0);
  assert.ok(Math.abs(B.wallboxBogen(0.4) - 90) < 1e-9);
  assert.ok(Math.abs(B.wallboxBogen(0.8) - 180) < 1e-9);
  assert.ok(Math.abs(B.wallboxBogen(1.6 + 0.4) - 90) < 1e-6);
  for (let T = 0; T < 20; T += 0.137) { const w = B.wallboxBogen(T); assert.ok(w >= 0 && w < 360, `${T}: ${w}`); }
  assert.ok(B.wallboxBogen(-0.4) >= 0, 'auch vor 0 im Bereich');
});

// ---------- Übersicht mit Wegwerf-DOM
const alle = [];
class El {
  constructor(name) { this.name = name; this.attr = {}; this.kinder = []; this.hoerer = {}; this.style = {}; this.textContent = ''; this.eltern = null; alle.push(this); }
  get firstChild() { return this.kinder[0] || null; }
  removeChild(k) { this.kinder = this.kinder.filter((x) => x !== k); return k; }
  appendChild(k) { this.kinder.push(k); k.eltern = this; return k; }
  setAttribute(n, v) { this.attr[n] = String(v); }
  getAttribute(n) { return n in this.attr ? this.attr[n] : null; }
  removeAttribute(n) { delete this.attr[n]; }
  addEventListener(t, f) { (this.hoerer[t] = this.hoerer[t] || []).push(f); }
  getComputedTextLength() { return 0; }
  getBBox() { throw new Error('keine Messung'); }
}
async function uebersicht() {
  globalThis.document = { getElementById: () => null, createElementNS: (ns, n) => new El(n) };
  const stern = await import('../seite/stern.mjs');
  const { baue } = await modell();
  const start = alle.length;
  const svg = new El('svg');
  stern.aufbau(svg);
  // Leuchtring und Bogen: die beiden Kreise um 0|3,5 mit Radius 6,2 im Symbol
  const kreise = alle.slice(start).filter((e) => e.name === 'circle' && e.attr.cy === '3.5' && e.attr.r === '6.2');
  assert.equal(kreise.length, 2, 'Leuchtring und Bogen');
  const [ring, bogen] = kreise;
  return { stern, baue, ring, bogen };
}

test('Übersicht: Symbol wie die Probe (Gehäuse, Blende, Leuchtring), kein Auto, kein Blitz', async () => {
  const { stern } = await uebersicht();
  const pfade = alle.filter((e) => e.name === 'path').map((e) => e.attr.d);
  assert.ok(pfade.includes(stern.WALLBOX.gehaeuse) && pfade.includes(stern.WALLBOX.blende));
  assert.equal(stern.WALLBOX.gehaeuse, 'M-17.5,-9 C-17.5,-19.5 -10,-21.5 0,-21.5 C10,-21.5 17.5,-19.5 17.5,-9 L16,9 C15.5,18 9,21.5 0,21.5 C-9,21.5 -15.5,18 -16,9 Z');
  assert.equal(stern.WALLBOX.blende, 'M-9.5,-4.5 Q-9.5,-7.5 -6.5,-7.5 L6.5,-7.5 Q9.5,-7.5 9.5,-4.5 L9,9.5 Q8.6,14.5 0,14.5 Q-8.6,14.5 -9,9.5 Z');
  assert.ok(!pfade.includes('M1.5,-21 L-4.5,-13.5 L-0.5,-13.5 L-2.5,-7 L4.5,-15 L0.5,-15 Z'), 'Blitz entfällt');
  assert.ok(!pfade.includes('M-16,7 L-12.5,-4 Q-11.5,-8 -7.5,-8 L7.5,-8 Q11.5,-8 12.5,-4 L16,7 L16,14 L-16,14 Z'), 'Auto entfällt');
  // Größe im Ring wie in der Probe: 1,35 zu r = 54, die Symbole stehen mit 1,12 im Ring
  assert.ok(Math.abs(1.12 * stern.WALLBOX.massstab - 1.35) < 1e-9);
  const g = alle.find((e) => e.name === 'path' && e.attr.d === stern.WALLBOX.gehaeuse).eltern;
  assert.equal(g.attr['stroke-width'], '2.3');
  assert.equal(g.attr.fill, 'none');
  assert.equal(g.attr.stroke, '#fff');
});

test('Übersicht: drei Zustände des Leuchtrings, Bogen läuft nur beim Laden in Stufe voll', async () => {
  const { stern, baue, ring, bogen } = await uebersicht();
  const zeige = (stand, T, stufe) => { stern.zeichne(baue(stand)); stern.bewege(T, stufe); };
  assert.equal(bogen.attr['stroke-dasharray'], '9 30');
  assert.equal(bogen.attr.stroke, '#e9ffe2');
  assert.equal(ring.attr['stroke-width'], '2.6');

  // frei: grau, still, kein Bogen
  zeige(vorlage('stand_wb_frei'), 5, 'voll');
  assert.equal(ring.attr.stroke, '#5a5a5a'); assert.equal(ring.attr.opacity, '1');
  assert.equal(bogen.attr.opacity, '0');
  // angesteckt: grün mit 0,6, still, kein Bogen
  zeige(vorlage('stand_wb_angesteckt'), 5, 'voll');
  assert.equal(ring.attr.stroke, '#69c350'); assert.equal(ring.attr.opacity, '0.6');
  assert.equal(bogen.attr.opacity, '0');
  // lädt: voll grün, Bogen sichtbar und dreht (nur transform), ohne neue Elemente je Bild
  zeige(vorlage('stand_laden'), 4.6, 'voll');
  assert.equal(ring.attr.stroke, '#69c350'); assert.equal(ring.attr.opacity, '1');
  assert.equal(bogen.attr.opacity, '1');
  const d1 = bogen.attr.transform;
  const n = alle.length;
  stern.bewege(5.0, 'voll');
  assert.equal(alle.length, n, 'je Bild keine neuen Elemente');
  assert.notEqual(bogen.attr.transform, d1, 'der Bogen läuft um');
  assert.match(bogen.attr.transform, /^rotate\(-?[\d.]+ 0 3\.5\)$/);
  assert.equal(bogen.attr.d, undefined);
  // lädt in den Stufen ruhig und aus: Ring grün und still, Bogen unsichtbar
  for (const stufe of ['ruhig', 'aus']) {
    stern.bewege(6, stufe);
    assert.equal(bogen.attr.opacity, '0', stufe);
    assert.equal(ring.attr.stroke, '#69c350', stufe);
    const t = bogen.attr.transform;
    stern.bewege(6.7, stufe);
    assert.equal(bogen.attr.transform, t, `${stufe}: still`);
  }
  // Werte unbekannt: frei
  zeige({}, 7, 'voll');
  assert.equal(ring.attr.stroke, '#5a5a5a'); assert.equal(bogen.attr.opacity, '0');
});

test('Wallbox-Ansicht (Quelltext): Symbol aus stern.mjs, Bogen und Schein als eigene Ebenen über schleife, Verlauf statt Filter', () => {
  const q = fs.readFileSync(path.join(__dirname, '..', 'seite', 'detail.mjs'), 'utf8');
  const a = q.indexOf("} else if (id === 'wall') {");
  const b = q.indexOf('// Held: der Ring aus der Übersicht');
  assert.ok(a > 0 && b > a);
  const teil = q.slice(a, b);
  assert.match(teil, /wallboxSymbol\(g, s\)/);
  assert.match(teil, /radial-gradient\(/);
  assert.doesNotMatch(teil, /blur|filter/);
  assert.match(teil, /schleife\(o, schein, \[\{ opacity: [\d.]+ \}, \{ opacity: 1 \}, \{ opacity: [\d.]+ \}\], \{ duration: 2400,/);
  assert.match(teil, /schleife\(o, dreh, \[\{ transform: 'rotate\(0deg\)' \}, \{ transform: 'rotate\(360deg\)' \}\], \{ duration: 1600, easing: 'linear' \}, 'deko'\)/);
  assert.match(teil, /if \(lz === 'lädt'\)/);
  assert.doesNotMatch(teil, /M1\.5,-21/, 'kein Blitz');
});
