'use strict';
// Eingefrorener Raum in der Raumzeile der Übersicht: Regel (src/quellen/wpapp.js), Feld eis im Stand (src/stand.js),
// Modell (seite/modell.mjs) und Zeichnung (seite/stern.mjs, mit Wegwerf-DOM). Das Bild selbst: test/server.test.js und bilder.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lese, eingefroren } = require('../src/quellen/wpapp.js');
const stand = require('../src/stand.js');
const { starteHttp } = require('../werkzeuge/quellen_nachbildung.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const JETZT = vorlage('zeit.json').evcc_abend_ms;
const wp = vorlage('wpapp.json');
const mit = (lueften) => ({ ...wp, raeume: wp.raeume.map((r) => (r.id === 'schlaf' ? { ...r, lueften } : r)) });
const eisVon = (antwort) => Object.fromEntries(lese(antwort, E, JETZT).temperaturen.map((t) => [t.name, t.eis]));

test('Regel: eingefroren nur bei Objekt, aktiv genau true und mindestens einer Ansage', () => {
  const ja = { aktiv: true, seit: 1, ansagen: 1 };
  assert.equal(eingefroren({ lueften: ja }), true);
  assert.equal(eingefroren({ lueften: { aktiv: true, seit: null, ansagen: 3 } }), true);
  for (const r of [
    {}, { lueften: undefined }, { lueften: null },                       // Feld fehlt (ältere WP-App) / Dienst läuft nicht
    { lueften: { aktiv: true, seit: 1, ansagen: 0 } },                    // aktiv ohne Ansage
    { lueften: { aktiv: false, seit: null, ansagen: 2 } },                // nicht aktiv
    { lueften: { aktiv: 'true', seit: 1, ansagen: 1 } }, { lueften: { aktiv: 1, seit: 1, ansagen: 1 } },
    { lueften: { aktiv: true, seit: 1, ansagen: '1' } }, { lueften: { aktiv: true, seit: 1, ansagen: 1.5 } },
    { lueften: { aktiv: true, seit: 1 } }, { lueften: { aktiv: true, seit: 1, ansagen: -1 } },
    { lueften: 'x' }, { lueften: [ja] }, { lueften: true }, null, undefined, 'x',
  ]) assert.equal(eingefroren(r), false, JSON.stringify(r));
});

test('lese: eis je Raum, andere Räume unberührt; fehlender Raum und ema ohne Zahl nie eingefroren', () => {
  assert.deepEqual(eisVon(wp), { Wohnen: false, Schlafen: false, 'Kind oben': false, 'Kind unten': false });
  assert.deepEqual(eisVon(mit({ aktiv: true, seit: 5, ansagen: 2 })), { Wohnen: false, Schlafen: true, 'Kind oben': false, 'Kind unten': false });
  assert.equal(eisVon(mit(null)).Schlafen, false);
  assert.equal(eisVon(mit({ aktiv: false, seit: null, ansagen: 2 })).Schlafen, false);
  assert.equal(eisVon(mit({ aktiv: true, seit: 5, ansagen: 0 })).Schlafen, false);
  // Raum fehlt in der Antwort
  const o = { ...mit({ aktiv: true, seit: 5, ansagen: 2 }) }; o.raeume = o.raeume.filter((r) => r.id !== 'schlaf');
  assert.equal(eisVon(o).Schlafen, false);
  // Werte ohne Zahl, aber Ansage: das Eis steht trotzdem (Zahl „–“)
  const k = mit({ aktiv: true, seit: 5, ansagen: 1 }); k.raeume.find((r) => r.id === 'schlaf').ema = null;
  const s = lese(k, E, JETZT).temperaturen.find((t) => t.name === 'Schlafen');
  assert.deepEqual(s, { name: 'Schlafen', c: null, alt: true, eis: true });
});

const frischStand = (antwort, zeitWp = JETZT) => stand.baue({
  roh: { evcc: vorlage('evcc_mittag.json'), wpapp: antwort, teslable: null },
  zeiten: { evcc: JETZT, wpapp: zeitWp, teslable: null },
  jetzt: JETZT, E,
});

test('Stand: eis in jedem Eintrag; WP-App nicht frisch oder ohne WP-App: nie eingefroren; Schlüssel des Stands unverändert', () => {
  const eis = mit({ aktiv: true, seit: 5, ansagen: 2 });
  const s = frischStand(eis);
  assert.deepEqual(s.temperaturen.map((t) => t.eis), [false, true, false, false]);
  assert.equal(Object.keys(s).length, 15);
  const alt = frischStand(eis, JETZT - 10 * 60000); // Zustand der WP-App nicht frisch (Grenze in stand.js)
  assert.equal(alt.temperaturen.length, 4);
  assert.ok(alt.temperaturen.every((t) => t.eis === false && t.c === null && t.alt === true));
  const ohne = frischStand(null, null);
  assert.ok(ohne.temperaturen.every((t) => t.eis === false));
  assert.equal(Object.keys(alt).length, 15); assert.equal(Object.keys(ohne).length, 15);
  // Feld fehlt ganz (ältere WP-App)
  assert.ok(frischStand(wp).temperaturen.every((t) => t.eis === false));
});

test('Nachbildung: wpapp_eis.json ergibt über die Quelle genau Schlafen eingefroren', async () => {
  const web = await starteHttp(0, { wpapp: 'wpapp_eis.json' });
  try {
    const antwort = await (await fetch(`http://127.0.0.1:${web.address().port}/api/v1/zustand`)).json();
    assert.deepEqual(eisVon(antwort), { Wohnen: false, Schlafen: true, 'Kind oben': false, 'Kind unten': false });
  } finally { web.close(); }
});

// ---------- Modell
const modell = () => import('../seite/modell.mjs');

test('Modell: eis nur bei true; ohne Feld, wartend und ohne Verbindung false; Text und alt unverändert', async () => {
  const { baue, wartend, ohneVerbindung } = await modell();
  const m = baue(vorlage('stand_eis.json'));
  assert.deepEqual(m.temperaturen.map((t) => [t.name, t.text, t.alt, t.eis]),
    [['Wohnen', '24,0', false, false], ['Schlafen', '17,5', false, true], ['Kind oben', '23,4', true, false], ['Kind unten', '21,0', false, false]]);
  assert.ok(baue(vorlage('stand_tag.json')).temperaturen.every((t) => t.eis === false), 'ältere Vorlage ohne Feld');
  const s = vorlage('stand_eis.json'); s.temperaturen[0].eis = 'ja'; s.temperaturen[2].eis = 1;
  assert.ok(baue(s).temperaturen.filter((t) => t.eis).length === 1, 'nur true zählt');
  assert.ok(baue(wartend(vorlage('stand_eis.json'))).temperaturen.every((t) => t.eis === false));
  assert.ok(baue(ohneVerbindung(vorlage('stand_eis.json'))).temperaturen.every((t) => t.eis === false));
  const a = baue(vorlage('stand_eis_alt.json')).temperaturen[2];
  assert.deepEqual([a.alt, a.eis], [true, true]);
});

// ---------- Zeichnung mit Wegwerf-DOM
class El {
  constructor(name) { this.name = name; this.attr = {}; this.kinder = []; this.hoerer = {}; this.style = {}; this.textContent = ''; this.eltern = null; }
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
async function zeile(standJson) {
  globalThis.document = { getElementById: () => null, createElementNS: (ns, n) => new El(n) };
  const stern = await import('../seite/stern.mjs');
  const { baue } = await modell();
  const svg = new El('svg');
  stern.aufbau(svg);
  stern.zeichne(baue(standJson));
  const g = stern.zusatzTeile().temp.g;
  const bilder = g.kinder.filter((e) => e.name === 'image');
  const texte = g.kinder.filter((e) => e.name === 'text');
  return { stern, g, bilder, texte };
}
const alsText = (t) => t.kinder.map((k) => k.textContent).join('');
const ausTemp = (ts, eisNamen) => {
  const s = vorlage('stand_tag.json');
  s.temperaturen = ts.map(([name, c, alt]) => ({ name, c, alt: !!alt, eis: eisNamen.includes(name) }));
  return s;
};

test('Zeichnung: ohne Eis kein Bild und Schrift wie heute (Zahl y 743, Name y 770, grau/weiß)', async () => {
  for (const v of ['stand_tag.json', 'stand_eis_aus.json']) {
    const { bilder, texte } = await zeile(vorlage(v));
    assert.equal(bilder.length, 0, v);
    assert.equal(texte.length, 8);
    const zahlen = texte.filter((_, i) => i % 2 === 0); const namen = texte.filter((_, i) => i % 2 === 1);
    assert.ok(zahlen.every((t) => t.attr.y === '743' && t.attr['font-size'] === '27'));
    assert.ok(namen.every((t) => t.attr.y === '770' && t.attr['font-size'] === '15' && t.attr.fill === '#8e8e8e'));
    assert.deepEqual(zahlen.map((t) => t.attr.fill), ['#fff', '#fff', '#8e8e8e', '#fff']);
    assert.ok(zahlen.every((t) => t.kinder[1].attr.fill === '#8e8e8e' && t.kinder[1].attr['font-size'] === '20'));
  }
});

test('Zeichnung: ein eingefrorener Raum – Bild wie im Probebild (x = Mitte − 58,75, y 698,9, 117,5), Schrift weiß/eisblau und tiefer, andere pixelgleich', async () => {
  const ohne = await zeile(vorlage('stand_eis_aus.json'));
  const { bilder, texte, g } = await zeile(vorlage('stand_eis.json'));
  assert.equal(bilder.length, 1);
  const b = bilder[0];
  assert.equal(b.attr.href, '/bild/eis.webp');
  const mitteSchlafen = 790 + 112.5 + 56.25; // zweite von vier Zellen
  assert.ok(Math.abs(Number(b.attr.x) - (mitteSchlafen - 58.75)) < 1e-9, b.attr.x);
  assert.deepEqual([b.attr.y, b.attr.width, b.attr.height], ['698.9', '117.5', '117.5']);
  // das Bild liegt vor allen Texten, also unter ihnen
  assert.ok(g.kinder.indexOf(b) < g.kinder.indexOf(texte[0]));
  // Schlafen: Zahl und Name
  const zahl = texte[2]; const name = texte[3];
  assert.equal(alsText(zahl), '17,5°');
  assert.deepEqual([zahl.attr.x, zahl.attr.y, zahl.attr.fill, zahl.kinder[1].attr.fill], [String(mitteSchlafen), '752', '#ffffff', '#e2f3ff']);
  assert.deepEqual([name.attr.x, name.attr.y, name.attr.fill, name.textContent], [String(mitteSchlafen), '772', '#e2f3ff', 'Schlafen']);
  // die anderen drei: Attribute und Text genau wie ohne Eis (Schlafen selbst hat nur einen anderen Wert)
  for (const i of [0, 1, 4, 5, 6, 7]) {
    assert.deepEqual(texte[i].attr, ohne.texte[i].attr, `Text ${i}`);
    assert.equal(alsText(texte[i]), alsText(ohne.texte[i]));
  }
});

test('Zeichnung: zwei Räume eingefroren, ein Raum mit alten Werten bleibt weiß, Bilder vor allen Texten, nichts über der Nachbarzelle', async () => {
  const z = await zeile(vorlage('stand_eis_zwei.json'));
  assert.equal(z.bilder.length, 2);
  assert.deepEqual(z.bilder.map((b) => Number(b.attr.x) + 58.75), [790 + 168.75, 790 + 393.75]);
  const letztesBild = Math.max(...z.bilder.map((b) => z.g.kinder.indexOf(b)));
  assert.ok(letztesBild < z.g.kinder.indexOf(z.texte[0]), 'alle Bilder vor allen Texten');
  // Bildbreite 117,5 gegenüber Zellbreite 112,5: der Eisblock (79 %) bleibt in der Zelle
  assert.ok(0.79 * Number(z.bilder[0].attr.width) <= 112.5);
  const a = await zeile(vorlage('stand_eis_alt.json')); // Kind oben: alt und eingefroren
  assert.equal(a.bilder.length, 1);
  const zahl = a.texte[4];
  assert.deepEqual([zahl.attr.fill, zahl.attr.y, a.texte[5].attr.fill, a.texte[5].attr.y], ['#ffffff', '752', '#e2f3ff', '772']);
  assert.equal(a.texte[2].attr.fill, '#fff'); // Schlafen daneben weiß wie bisher
  assert.equal(a.texte[2].attr.y, '743');
});

test('Zeichnung: mehr als vier Räume – Eisblock höchstens 94 % der Zelle; bis vier Räume die Größe des Probebilds', async () => {
  const { stern } = await zeile(vorlage('stand_eis.json'));
  for (const n of [1, 2, 3, 4]) assert.deepEqual(stern.eisMass(n), { b: 117.5, y: 698.9 }, `n = ${n}`);
  for (const n of [5, 6, 8]) {
    const zelle = 450 / n;
    const e = stern.eisMass(n);
    assert.ok(e.b < 117.5);
    assert.ok(Math.abs(0.79 * e.b - 0.94 * zelle) < 1e-9, `n = ${n}`);
    assert.equal(e.y, 698.9);
  }
  const ts = [['A', 21], ['B', 22], ['C', 23], ['D', 24], ['E', 25], ['F', 26]];
  const { bilder, texte } = await zeile(ausTemp(ts, ['C', 'F']));
  assert.equal(bilder.length, 2);
  const zelle = 450 / 6;
  bilder.forEach((b, k) => {
    const mitte = 790 + [2, 5][k] * zelle + zelle / 2;
    assert.ok(Math.abs(Number(b.attr.x) + Number(b.attr.width) / 2 - mitte) < 1e-9);
    assert.ok(0.79 * Number(b.attr.width) <= 0.94 * zelle + 1e-9);
    assert.equal(b.attr.y, '698.9');
  });
  assert.equal(texte[4].attr.y, '752'); assert.equal(texte[0].attr.y, '743');
});

test('Zeichnung: ohne Räume nichts; Eis verschwindet beim nächsten Stand ohne Ansage (Zeile wird neu gezeichnet)', async () => {
  const { stern, g, bilder } = await zeile(vorlage('stand_eis.json'));
  assert.equal(bilder.length, 1);
  const { baue } = await modell();
  stern.zeichne(baue(vorlage('stand_eis_aus.json')));
  assert.equal(g.kinder.filter((e) => e.name === 'image').length, 0);
  const leer = vorlage('stand_tag.json'); leer.temperaturen = [];
  stern.zeichne(baue(leer));
  assert.equal(g.kinder.length, 0);
});

test('Detailansichten: Räume verbirgt die ganze Gruppe der Zeile (mit dem Eis); Ort der Temperaturen unverändert', async () => {
  const { stern } = await zeile(vorlage('stand_eis.json'));
  const t = stern.zusatzTeile().temp;
  assert.equal(t.n, 4);
  assert.deepEqual(t.ort(1), { x: 790 + 112.5 + 56.25, y: 743, gr: 27 });
  const q = fs.readFileSync(path.join(__dirname, '..', 'seite', 'detailzusatz.mjs'), 'utf8');
  assert.match(q, /o\.verbergen\.push\(Z\.temp\.g\)/);
});
