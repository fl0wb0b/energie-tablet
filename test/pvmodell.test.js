'use strict';
// Seite „Felder“ der Ansicht „PV“ (seite/pvmodell.mjs): Geometrie (gleich große Zellen, keine Überlappung in der Vorlage,
// Lage wie Entwurf B4), Texte, Farben, Form, Seiten. Reine Funktionen ohne DOM.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pvfelder = require('../src/quellen/pvfelder.js');

const M = () => import('../seite/pvmodell.mjs');
const V = path.join(__dirname, 'vorlagen');
const lies = (n) => JSON.parse(fs.readFileSync(path.join(V, n), 'utf8'));
const KONF = lies('pv_felder.json');
const felder = (lage) => lies(`stand_pf_${lage}.json`).detail.pv.felder;
const kopie = (o) => JSON.parse(JSON.stringify(o));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const laenge = (a) => Math.hypot(a[0], a[1]);

// Abstand zweier konvexer Vierecke auf der besten Trennachse (> 0: getrennt)
function abstand(A, B) {
  let best = -Infinity;
  for (const P of [A, B]) for (let i = 0; i < 4; i++) {
    const e = sub(P[(i + 1) % 4], P[i]);
    const n = [-e[1] / laenge(e), e[0] / laenge(e)];
    const pa = A.map((p) => dot(p, n));
    const pb = B.map((p) => dot(p, n));
    best = Math.max(best, Math.min(...pb) - Math.max(...pa), Math.min(...pa) - Math.max(...pb));
  }
  return best;
}

test('Geometrie: alle Zellen genau gleich groß (20 × 29, quer gedreht) und rechtwinklig; 134 Zellen wie im Entwurf', async () => {
  const { zellen } = await M();
  let n = 0;
  for (const t of KONF.teile) {
    const zs = zellen(t, KONF.zelle);
    assert.equal(zs.length, t.reihen * t.spalten);
    for (const q of zs) {
      const a = laenge(sub(q[1], q[0]));
      const b = laenge(sub(q[3], q[0]));
      assert.ok(Math.abs(dot(sub(q[1], q[0]), sub(q[3], q[0]))) < 1e-9, 'rechtwinklig');
      const [kurz, lang] = [Math.min(a, b), Math.max(a, b)];
      assert.ok(Math.abs(kurz - 20) < 1e-9 && Math.abs(lang - 29) < 1e-9, `${kurz} × ${lang}`);
      assert.ok(t.lage === 'hoch' ? Math.abs(a - 20) < 1e-9 : Math.abs(a - 29) < 1e-9, 'quer = gedreht');
      n++;
    }
  }
  assert.equal(n, 134);
});

test('Geometrie: Ecken wie in schema_b4.json (Entwurf B4) und wie im Dienst; keine Überlappung der Teile, zwischen Feldern mindestens 3 px Fuge', async () => {
  const { ecken, zellen } = await M();
  const b4Datei = path.join(__dirname, '..', '..', 'tablet_arbeit', 'pv', 'schema_b4.json');
  const b4 = fs.existsSync(b4Datei) ? JSON.parse(fs.readFileSync(b4Datei, 'utf8')) : null;
  const E = KONF.teile.map((t) => ecken(t, KONF.zelle));
  KONF.teile.forEach((t, i) => {
    const dienst = pvfelder.ecken(t, KONF.zelle);
    E[i].forEach((p, j) => assert.ok(laenge(sub(p, dienst[j])) < 1e-9));
    if (b4) E[i].forEach((p, j) => assert.ok(laenge(sub(p, b4.teile[i].ecken[j])) < 0.02, `Teil ${i} Ecke ${j}`));
  });
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const min = KONF.teile[i].feld === KONF.teile[j].feld ? 1 : 3; // Feld 9: Streifen und untere Reihe 2,5 px auseinander
    assert.ok(abstand(E[i], E[j]) >= min, `Teile ${i}/${j} (Feld ${KONF.teile[i].feld}/${KONF.teile[j].feld}): ${abstand(E[i], E[j]).toFixed(2)} px`);
  }
  // Zellen liegen in ihrem Teil, Nachbarzellen mit genau 2 px Fuge
  KONF.teile.forEach((t, i) => {
    const zs = zellen(t, KONF.zelle);
    const innen = (p, Q) => Q.every((a, k) => { const b = Q[(k + 1) % 4]; return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-6; });
    for (const q of zs) for (const p of q) assert.ok(innen(p, E[i]), `Zelle in Teil ${i}`);
    if (zs.length > 1 && t.spalten > 1) assert.ok(Math.abs(abstand(zs[0], zs[1]) - 2) < 1e-9);
  });
});

test('Geometrie: Fugenlinien genau zwischen den Zellen; Einpassen 784 × 859 = Maßstab 1 ab (−10 | 34)', async () => {
  const { fugen, einpassen, ecken } = await M();
  const t = KONF.teile.find((x) => x.feld === 8);
  const f = fugen(t, KONF.zelle);
  assert.equal(f.length, 11 + 3);
  const e = ecken(t, KONF.zelle);
  // erste senkrechte Fuge 21 px von der linken Kante, über die ganze Höhe
  assert.ok(Math.abs(laenge(sub(f[0][0], e[0])) - 21) < 1e-9);
  assert.ok(Math.abs(laenge(sub(f[0][1], f[0][0])) - (4 * 29 + 3 * 2)) < 1e-9);
  assert.deepEqual(einpassen({ b: 784, h: 859 }), { k: 1, x: -10, y: 34 });
  const halb = einpassen({ b: 1568, h: 1718 });
  assert.deepEqual([halb.k, halb.x, halb.y], [0.5, -10, 34]);
  assert.deepEqual(einpassen(null), { k: 1, x: -10, y: 34 });
});

test('Texte: Leistung unter 10 kW mit zwei, darüber mit einer Nachkommastelle; Komma; „–“ ohne Wert', async () => {
  const { kwText, STRICH } = await M();
  assert.deepEqual([3640, 85, 0, 9994, 9996, 12345, 15320].map(kwText), ['3,64', '0,09', '0,00', '9,99', '10,0', '12,3', '15,3']);
  assert.equal(kwText(null), STRICH);
  assert.equal(kwText(NaN), STRICH);
});

test('Modell Tag: Summe, Liste in Gruppen, Marken an den Stellen des Entwurfs B4', async () => {
  const { modell } = await M();
  const m = modell(felder('tag'));
  assert.deepEqual(m.summe, { an: true, zahl: '8,9', zeile: 'jetzt · 23 % von 37,9 kWp', heute: '19,9', heuteAn: true });
  assert.equal(m.nacht, false);
  assert.deepEqual(m.werte.map((w) => [w.name, w.kwp, w.kw, w.einheit, w.prozent, w.heute]), [
    ['SUN2000', '15,32 kWp', '3,64', 'kW', '24 %', 'heute 7,8 kWh'],
    ['DC N/W', '5,0 kWp', '0,52', 'kW', '10 %', 'heute 1,3 kWh'],
    ['DC S/O', '4,3 kWp', '1,69', 'kW', '39 %', 'heute 3,8 kWh'],
    ['DC N/W', '2,4 kWp', '0,26', 'kW', '11 %', 'heute 0,6 kWh'],
    ['Mikro L3', '1,7 kWp', '0,47', 'kW', '28 %', 'heute 1,0 kWh'],
    ['Mikro L1', '3,4 kWp', '0,09', 'kW', '3 %', 'heute 0,3 kWh'],
    ['DC S/O', '2,4 kWp', '0,98', 'kW', '41 %', 'heute 2,3 kWh'],
    ['Mikro L2', '3,4 kWp', '1,24', 'kW', '36 %', 'heute 2,8 kWh'],
  ]);
  assert.deepEqual(m.liste.map((z) => (z.art === 'kopf' ? z.text : z.wert)), ['HAUS', 0, 1, 2, 3, 4, 5, 'GARTEN', 6, 7]);
  assert.deepEqual(m.liste.map((z) => z.y), [252, 262, 318, 374, 430, 486, 542, 626, 636, 692]);
  // Marken (Bühne = Bild + (−10 | 34)): Feld 1 links an (433 | 102), Feld 6 mittig auf (476 | 498), 5 + 8 an der Klammer x 656
  const mk = (f) => m.marken.find((k) => m.werte[k.wert].felder.includes(f));
  assert.deepEqual([mk(1).x, mk(1).y, mk(1).b], [423 - 126, 136 - 19, 126]);
  assert.deepEqual([mk(6).x, mk(6).y, mk(6).b], [466 - 63, 532 - 19, 126]);
  assert.deepEqual([mk(5).x, mk(5).b, mk(5).ringe.map((r) => r.nr)], [646 + 12, 156, [5, 8]]);
  assert.equal(mk(5).klammer.d, 'M579,457 L638,457 Q646,457 646,465 L646,659 Q646,667 638,667 L620,667');
  assert.deepEqual(m.teile.map((t) => t.feld), [1, 2, 3, 4, 5, 6, 7, 8, 9, 9]);
  assert.equal(m.teile[7].fugen.length, 14);
  assert.deepEqual(m.umrisse.map((u) => [u.art, u.fuellung, u.strichel, u.strich]), [['dach', '#0b0b0b', null, '#4a4a4a'], ['first', 'none', '6 5', '#4a4a4a'], ['schuppen', '#0b0b0b', null, '#4a4a4a']]);
  assert.match(m.umrisse[1].d, /^M342\.0,580\.4 L593\.0,536\.5$/);
});

test('Stil: Füllung, Rand, Schein nach der Stärke ((Anteil / 60 %)^0,75); aus und alt grau ohne Orange', async () => {
  const { stil, staerke, ORANGE } = await M();
  assert.equal(staerke(0.6), 1);
  assert.equal(staerke(0.9), 1);
  assert.equal(staerke(0), 0);
  assert.ok(Math.abs(staerke(0.3) - Math.pow(0.5, 0.75)) < 1e-12);
  const an = stil({ w: 1690, anteil: 0.393, alt: false });
  const st = Math.pow(0.393 / 0.6, 0.75);
  assert.deepEqual(an.feld, { fill: ORANGE, 'fill-opacity': (0.06 + 0.7 * st).toFixed(3), stroke: ORANGE, 'stroke-opacity': (0.3 + 0.7 * st).toFixed(3) });
  assert.deepEqual(an.schein, [(0.1 * st * st).toFixed(3), (0.02 + 0.24 * st).toFixed(3)]);
  for (const w of [{ w: 0, anteil: 0, alt: false }, { w: null, anteil: null, alt: true }, { w: 500, anteil: 0.2, alt: true }]) {
    const s = stil(w);
    assert.equal(s.an, false);
    assert.ok(!JSON.stringify(s).includes(ORANGE), 'kein Orange');
    assert.deepEqual(s.schein, ['0', '0']);
    assert.deepEqual(s.feld, { fill: '#141414', 'fill-opacity': '1', stroke: '#3e3e3e', 'stroke-opacity': '1' });
  }
});

test('Modell Nacht: Marken nur mit Feldnummer, alles grau; Wert alt: „–“ ohne Einheit, kein Orange', async () => {
  const { modell, ORANGE } = await M();
  const n = modell(felder('nacht'));
  assert.equal(n.nacht, true);
  assert.deepEqual(n.marken.map((k) => [k.mitWert, k.b]), [[false, 67], [false, 38], [false, 38], [false, 38], [false, 38], [false, 38], [false, 38], [false, 38]]);
  assert.deepEqual(n.summe, { an: false, zahl: '0,0', zeile: 'jetzt · 37,9 kWp', heute: '0,0', heuteAn: false });
  assert.ok(n.umrisse.every((u) => u.strich === '#333'));
  assert.ok(!JSON.stringify(n.werte.map((w) => w.stil)).includes(ORANGE));
  assert.deepEqual(n.werte.map((w) => w.kw), Array(8).fill('0,00'));
  const a = modell(felder('alt'));
  const l1 = a.werte[5];
  assert.deepEqual([l1.kw, l1.einheit, l1.prozent, l1.heute, l1.an, l1.alt, l1.balkenB], ['–', '', '–', 'heute –', false, true, 0]);
  assert.ok(!JSON.stringify(l1.stil).includes(ORANGE));
  assert.equal(a.marken.find((k) => k.wert === 5).mitWert, false);
  assert.equal(a.werte[0].an, true);
  assert.equal(a.summe.zahl, '8,8');
});

test('Form: gleiche Form bei neuen Zahlen (nur Texte und Deckkräfte), neue Form bei an/aus und alt', async () => {
  const { form } = await M();
  const t = felder('tag');
  const z = kopie(t);
  z.werte[0].w = 7000; z.werte[0].anteil = 0.457; z.summe_w = 12000; z.heute_kwh = 25;
  assert.equal(form(z), form(t));
  const aus = kopie(t);
  aus.werte[3].w = 0;
  assert.notEqual(form(aus), form(t));
  assert.notEqual(form(felder('alt')), form(t));
  assert.equal(form(null), 'ohne');
});

test('Seiten: „Verlauf“ zuerst, mit Feldern dahinter „Felder“; ohne nur „Verlauf“; Wischen', async () => {
  const { seiten, startSeite, nachbar, UMSCHALTER } = await M();
  const f = felder('tag');
  assert.deepEqual(seiten(f), ['verlauf', 'felder']);
  assert.deepEqual(seiten(null), ['verlauf']);
  assert.equal(startSeite(f, undefined), 'verlauf');
  assert.equal(startSeite(f, 'felder'), 'felder');
  assert.equal(startSeite(null, 'felder'), 'verlauf');
  assert.equal(nachbar(f, 'verlauf', -100), 'felder');
  assert.equal(nachbar(f, 'felder', 100), 'verlauf');
  assert.equal(nachbar(f, 'felder', -100), null);
  assert.equal(nachbar(f, 'verlauf', 100), null);
  assert.equal(nachbar(null, 'verlauf', 100), null);
  // Tippflächen mindestens 80 × 56 in der Entwurfsfläche, rechts neben dem Titel, vor dem Datum (x 490)
  for (const u of UMSCHALTER) assert.ok(u.b >= 80 && u.h >= 56 && u.x >= 140 && u.x + u.b < 490);
  assert.ok(UMSCHALTER[0].x + UMSCHALTER[0].b <= UMSCHALTER[1].x, 'überlappen nicht');
});

test('Modell mit Unsinn wirft nicht; pvmodell.mjs ohne DOM, ohne Abruf', async () => {
  const { modell, form } = await M();
  for (const x of [null, undefined, {}, { zeichnung: null }, { werte: 'x', zeichnung: { bild: null, zelle: { b: 20, h: 29, abstand: 2 } } }, { werte: [], zeichnung: { teile: [] } }]) {
    assert.doesNotThrow(() => modell(x));
    assert.doesNotThrow(() => form(x));
  }
  const text = fs.readFileSync(path.join(__dirname, '..', 'seite', 'pvmodell.mjs'), 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(text, /document\.|window\.|fetch\(|XMLHttpRequest|innerHTML/);
});

test('detailmodell: Ansicht „PV“ trägt die Felder des Stands; ?zeige=pv:verlauf und pv:felder', async () => {
  const { baueDetail, wunsch } = await import('../seite/detailmodell.mjs');
  assert.equal(baueDetail(lies('stand_pf_tag.json'), 'pv').pvFelder.summe_w, 8885);
  assert.equal(baueDetail(lies('stand_detail.json'), 'pv').pvFelder, null);
  assert.deepEqual(wunsch('pv:verlauf'), [{ art: 'pv', arg: 'verlauf' }]);
  assert.deepEqual(wunsch('pv:felder,pv'), [{ art: 'pv', arg: 'felder' }, { art: 'pv' }]);
  assert.deepEqual(wunsch('pv:x'), []);
});

// ---------- Nachbesserung aus der Gegenlesung
test('an erst ab 5 W: ein Wechsel zwischen 0 und wenigen Watt baut die Seite nicht neu, nur Deckkräfte und Texte', async () => {
  const { form, stil, modell } = await M();
  const t = felder('tag');
  for (const wenig of [0, 1, 2.5, 4]) {
    const z = kopie(t);
    z.werte[3].w = wenig; z.werte[3].anteil = wenig / 2400;
    const n = kopie(t);
    n.werte[3].w = 0; n.werte[3].anteil = 0;
    assert.equal(form(z), form(n), `${wenig} W: dieselbe Form wie 0 W`);
    assert.equal(stil(z.werte[3]).an, false);
    assert.equal(modell(z).werte[3].an, false);
  }
  const fuenf = kopie(t);
  fuenf.werte[3].w = 5; fuenf.werte[3].anteil = 5 / 2400;
  assert.equal(stil(fuenf.werte[3]).an, true, 'ab 5 W an');
  assert.notEqual(form(fuenf), form((() => { const x = kopie(t); x.werte[3].w = 0; return x; })()));
  // Summe: von 0 auf wenige Watt bleibt die Form
  const nacht = kopie(felder('nacht'));
  const wenigSumme = kopie(nacht);
  wenigSumme.summe_w = 3;
  assert.equal(form(wenigSumme), form(nacht));
  assert.equal(modell(wenigSumme).summe.an, false);
});

test('Seiten: „Felder“ nur mit einer Zeichnung, die mindestens ein Teil hat', async () => {
  const { seiten, startSeite, nachbar } = await M();
  const f = felder('tag');
  assert.deepEqual(seiten(f), ['verlauf', 'felder']);
  for (const ohne of [{ werte: [] }, { werte: [], zeichnung: null }, { werte: [], zeichnung: {} }, { werte: [], zeichnung: { teile: [] } }, { werte: [], zeichnung: { teile: 'x' } }]) {
    assert.deepEqual(seiten(ohne), ['verlauf'], JSON.stringify(ohne));
    assert.equal(startSeite(ohne, 'felder'), 'verlauf');
    assert.equal(nachbar(ohne, 'verlauf', 100), null);
  }
  assert.deepEqual(seiten({ werte: [], zeichnung: { teile: [{ feld: 1 }] } }), ['verlauf', 'felder']);
});
