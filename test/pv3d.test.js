'use strict';
// Ansicht „PV“ (Seite „Verlauf“) in echtem 3D: Modell (Code = Paket modell.json = Binärdatei), Sammelschienen, Stärke der Sonne im
// Modell der Ansicht, Szene daraus (Zellen, Glanz, Lampe, Tempo und Helligkeit der Lichtstücke), Sonnenglanz, Kamera, Grenzen und
// Einpassen, Lichtstücke, Ziehen, Rückfall ohne WebGL, Regeln im Quelltext, Lage der Zahlen, Wischen und Ziehen getrennt.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'pv_modell.json'), 'utf8')); // unverändert aus paket3d/modell.json
const BIN = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'pv', 'modell.bin'));
const R = () => import('../seite/pv3dmodell.mjs');
const { pruefeGebacken, pruefeDaten } = require('./hilfen_3d.js');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };

test('Modell: Zahlen im Code gleich modell.json (Stoffe, Modul, Kabel, Lampe, Regler, Wand, Scheibe, Ziel, Kamera, Brennweite, Ecken, Bytes)', async () => {
  const { MODELL: M } = await R();
  assert.deepEqual([...M.stoffe], J.stoffe);
  const modul = { ...M.modul }; for (const k of ['mitte', 'quer', 'hoch', 'normale']) modul[k] = [...M.modul[k]];
  assert.deepEqual(modul, J.modul);
  assert.deepEqual(M.kabel.map((k) => ({ rolle: k.rolle, dicke: k.dicke, punkte: k.punkte.map((p) => [...p]) })), J.kabel);
  assert.deepEqual({ ...M.lampe, ort: [...M.lampe.ort], achse: [...M.lampe.achse] }, J.lampe);
  assert.deepEqual({ ...M.regler, mitte: [...M.regler.mitte] }, J.regler);
  assert.deepEqual({ ...M.wand, mitte: [...M.wand.mitte] }, J.wand);
  assert.deepEqual({ ...M.scheibe }, J.scheibe);
  assert.deepEqual([...M.ziel], J.ziel);
  assert.deepEqual([...M.kamera], J.kamera);
  assert.equal(M.brennweite, J.brennweite);
  assert.equal(M.bytesJeEcke, J.format.bytes_je_ecke);
  assert.deepEqual(J.format.reihenfolge, ['fest']);
  assert.deepEqual({ ...M.ecken }, J.format.ecken);
  assert.equal(M.bytes, J.format.bytes);
  assert.equal(M.weg, '/bild/pv/modell.bin');
  // vier Kabel in Flussrichtung: zwei vom Modul zum Regler, zwei vom Regler nach vorn über die Scheibe hinaus
  assert.deepEqual(M.kabel.map((k) => k.rolle), ['modul', 'modul', 'speicher', 'speicher']);
  for (const k of M.kabel.slice(0, 2)) {
    assert.ok(k.punkte[0][2] > 1.3, 'beginnt oben am Modul (Anschlussdose)');
    nah(k.punkte[k.punkte.length - 1][1], M.regler.mitte[1], 1e-9, 'endet in der Klemmenreihe des Reglers');
  }
  for (const k of M.kabel.slice(2)) {
    nah(k.punkte[0][1], M.regler.mitte[1], 1e-9, 'beginnt in der Klemmenreihe');
    assert.ok(k.punkte[k.punkte.length - 1][1] <= -1.3, 'läuft nach vorn');
  }
  // Achsen des Moduls: rechtwinklig, Länge 1, die Vorderseite schaut zur Kamera
  for (const [a, b] of [['quer', 'hoch'], ['quer', 'normale'], ['hoch', 'normale']]) nah(punkt(M.modul[a], M.modul[b]), 0, 1e-3, `${a}·${b}`);
  for (const a of ['quer', 'hoch', 'normale']) nah(Math.hypot(...M.modul[a]), 1, 1e-3, a);
  assert.ok(punkt(M.modul.normale, sub(M.kamera, M.modul.mitte)) > 0);
});

test('Modell: Binärdatei passt zur Beschreibung (Länge, Dreiecke, Stoffe, Normalen, Scheibe, Zellen, Lampe, Regler, Wand, Kabel)', async () => {
  const { MODELL: M, teileDesModells, ecke, kabelPunkt, modulLokal } = await R();
  assert.equal(BIN.length, 512280);
  assert.equal(BIN.length, M.ecken.fest * M.bytesJeEcke);
  assert.equal(M.ecken.fest % 3, 0);
  assert.deepEqual(teileDesModells(BIN.length), { fest: { erste: 0, anzahl: 51228 } });
  assert.throws(() => teileDesModells(BIN.length - 10), /Modell/);
  const box = {}; let normFehler = 0;
  for (let i = 0; i < M.ecken.fest; i++) {
    const e = ecke(dv, i);
    if (Math.abs(Math.hypot(...e.n) - 1) > 0.03) normFehler++;
    const b = box[e.s] || (box[e.s] = { lo: [9, 9, 9], hi: [-9, -9, -9], n: 0 });
    b.n++;
    for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], e.p[k]); b.hi[k] = Math.max(b.hi[k], e.p[k]); }
  }
  const nr = (n) => M.stoffe.indexOf(n);
  assert.deepEqual(Object.keys(box).map(Number).sort((a, b) => a - b), M.stoffe.map((_, i) => i), 'alle dreizehn Stoffe');
  assert.equal(normFehler, 0, 'Normalen haben Länge 1');
  // Scheibe: Radius 1,38, Oberseite bei 0
  const S = box[nr('boden')];
  nah(S.hi[0], J.scheibe.radius, 0.004, 'Scheibe x'); nah(-S.lo[1], J.scheibe.radius, 0.004, 'Scheibe y'); nah(S.hi[2], J.scheibe.oben, 0.001, 'Scheibe oben');
  // Zellen: auf der Glasfläche des Moduls (Breite × Höhe), Oberseite in der Ebene der Mitte
  let zelleWeit = 0;
  for (let i = 0; i < M.ecken.fest; i++) {
    const e = ecke(dv, i);
    if (e.s !== nr('zelle')) continue;
    const l = modulLokal(e.p);
    if (Math.abs(l[0]) > M.modul.breite / 2 || Math.abs(l[1]) > M.modul.hoehe / 2 || l[2] > 0.0025 || l[2] < -0.004) zelleWeit++;
  }
  assert.equal(zelleWeit, 0, 'Zellen außerhalb der Glasfläche');
  // Lampe um ihren Ort; Regler (blau) um seine Mitte; Wandscheibe wie beschrieben
  const L = box[nr('licht_gruen')];
  for (const k of [0, 2]) nah((L.lo[k] + L.hi[k]) / 2, J.lampe.ort[k], 0.004, `Lampe ${k}`);
  assert.ok(L.lo[1] <= J.lampe.ort[1] + 0.003 && L.hi[1] >= J.lampe.ort[1] - 0.003, 'Lampe y');
  const B = box[nr('blau')];
  for (const k of [0, 2]) assert.ok(B.lo[k] < J.regler.mitte[k] && B.hi[k] > J.regler.mitte[k], `Regler ${k}`);
  const W = box[nr('wand')]; const w = J.wand;
  nah(W.hi[0] - W.lo[0], w.breite, 0.004, 'Wand breit'); nah(W.hi[2] - W.lo[2], w.hoehe, 0.004, 'Wand hoch'); nah(W.hi[1] - W.lo[1], w.tiefe, 0.004, 'Wand tief');
  nah((W.lo[0] + W.hi[0]) / 2, w.mitte[0], 0.004, 'Wand x');
  // Kabel: jede Ecke liegt nah an einer Mittellinie (höchstens Dicke und Rundung)
  let kabelWeit = 0;
  const proben = M.kabel.map((_, n) => Array.from({ length: 301 }, (__, j) => kabelPunkt(n, j / 300)));
  for (let i = 0; i < M.ecken.fest; i += 5) {
    const e = ecke(dv, i);
    if (e.s !== nr('kabel')) continue;
    let d = Infinity;
    for (const liste of proben) for (const q of liste) d = Math.min(d, abstand(e.p, q));
    if (d > 0.022) kabelWeit++;
  }
  assert.equal(kabelWeit, 0, 'Ecken der Kabel weit von den Mittellinien');
});

test('Sammelschienen: genau 18 schmale Streifen (Stoff „alu“) auf den Zellen, an den gerechneten Stellen; Rahmen und Gestell bleiben', async () => {
  const { MODELL: M, istSchiene, ecke, modulLokal, SCHIENEN_X, ZELLEN, SPALTE_0, TEILUNG } = await R();
  assert.equal(SCHIENEN_X.length, 18);
  nah(SPALTE_0, -0.4625, 1e-9, 'erste Spalte'); nah(TEILUNG, 0.185, 1e-12, 'Teilung');
  const treffer = new Set(); let n = 0;
  for (let i = 0; i < M.ecken.fest; i += 3) {
    if (!istSchiene(dv, i)) continue;
    n++;
    for (let j = 0; j < 3; j++) {
      const e = ecke(dv, i + j);
      assert.equal(M.stoffe[e.s], 'alu');
      const x = modulLokal(e.p)[0];
      const k = SCHIENEN_X.reduce((b, s, m) => (Math.abs(s - x) < Math.abs(SCHIENEN_X[b] - x) ? m : b), 0);
      assert.ok(Math.abs(SCHIENEN_X[k] - x) < ZELLEN.schieneBreite / 2 + 0.0015, `Schiene bei ${x}`);
      treffer.add(k);
    }
  }
  assert.equal(n, 18 * 12, 'je Schiene ein Kasten aus 12 Dreiecken');
  assert.equal(treffer.size, 18);
  // vorbereiten (pv3d.mjs): ohne die Schienen; Schein = genau die Dreiecke der Lampe
  const P = await import('../seite/pv3d.mjs');
  const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length);
  const v = P.vorbereiten(buf);
  assert.equal(v.schienen, 18 * 36);
  assert.equal(v.fest.anzahl, M.ecken.fest - 18 * 36); assert.equal(v.fest.daten.length, 10 * v.fest.anzahl);
  let alu = 0; let aluDa = 0;
  for (let i = 0; i < M.ecken.fest; i++) if (dv.getUint8(i * 10 + 9) === 1) alu++;
  for (let i = 0; i < v.fest.anzahl; i++) if (v.fest.daten[i * 10 + 9] === 1) aluDa++;
  assert.equal(alu - aluDa, 18 * 36, 'nur die Schienen fehlen: Rahmen, Gestell und Träger bleiben');
  assert.equal(P.LAMPE, M.stoffe.indexOf('licht_gruen'));
  let lampe = 0; for (let i = 0; i < M.ecken.fest; i++) if (dv.getUint8(i * 10 + 9) === P.LAMPE) lampe++;
  assert.equal(v.schein.anzahl, lampe); assert.ok(lampe > 0 && lampe % 3 === 0);
  for (let i = 0; i < v.schein.anzahl; i++) assert.equal(v.schein.daten[i * 10 + 9], P.LAMPE);
});

test('Stärke der Sonne im Modell der Ansicht (detailmodell.mjs): Leistung je kWp der Felder bzw. je größtem Wert der Vorhersage (mind. 1 kW), Grenzfälle', async () => {
  const D = await import('../seite/detailmodell.mjs');
  const { pvStaerke: S } = D;
  const verlauf = [[0, 0], [1, 2000], [2, 4000], [3, 500]];
  assert.equal(S({ w: 2000, verlauf }), 0.5);
  assert.equal(S({ w: 6000, verlauf }), 1, 'begrenzt auf 1');
  assert.equal(S({ w: 3000, felder: { kwp: 10 }, verlauf }), 0.3, 'mit Feldern zählen die kWp');
  assert.equal(S({ w: 3000, felder: { kwp: 0 }, verlauf }), 0.75, 'kWp 0: Vorhersage');
  assert.equal(S({ w: 3000, felder: { kwp: '10' }, verlauf }), 0.75, 'kWp ohne Zahl: Vorhersage');
  assert.equal(S({ w: 500 }), 0.5, 'ohne Vorhersage: 1 kW');
  assert.equal(S({ w: 500, verlauf: [[0, 300], [1, 800]] }), 0.5, 'Vorhersage unter 1 kW: 1 kW');
  assert.equal(S({ w: 500, verlauf: [[0, null], 'x', null, [1]] }), 0.5, 'Unsinn in der Vorhersage');
  // bis 60 W (die Übersicht zeigt „ruht“) 0, auch negativ; ohne Wert null
  for (const w of [60, 0, -100, 59.9]) assert.equal(S({ w, verlauf }), 0, String(w));
  assert.ok(S({ w: 61, verlauf }) > 0);
  for (const p of [{}, { w: null }, { w: '5000' }, { w: NaN }, null, undefined]) assert.equal(S(p), null, JSON.stringify(p));
  // aus den Vorlagen: volle Sonne (6,2 kW bei höchstens 3,8 kW Vorhersage), wenig (6,2 kW von 37,92 kWp), Nacht, ohne Verlauf
  assert.equal(D.baueDetail(vorlage('stand_detail'), 'pv').szene.staerke, 1);
  nah(D.baueDetail(vorlage('stand_pf_tag'), 'pv').szene.staerke, 6200 / 37920, 1e-12, 'wenig');
  assert.equal(D.baueDetail(vorlage('stand_pv3d_nacht'), 'pv').szene.staerke, 0);
  const ohne = D.baueDetail(vorlage('stand_pv3d_ohne_verlauf'), 'pv');
  assert.equal(ohne.verlauf, null, 'Aufbau ohne Verlauf'); assert.equal(ohne.szene.staerke, 1);
  // die Szene gehört nicht zur Form der Ansicht: neue Werte bauen die Ansicht nicht neu (das 3D zeichnet sie selbst)
  const a = D.baueDetail(vorlage('stand_detail'), 'pv'); const b = JSON.parse(JSON.stringify(vorlage('stand_detail')));
  b.detail.pv.w = 3000;
  const m2 = D.baueDetail(b, 'pv');
  assert.notDeepEqual(a.szene, m2.szene);
  assert.equal(D.form(a), D.form(m2));
  assert.doesNotMatch(D.form(a), /staerke|szene/);
});

test('Szene: Zellen hell mit der Stärke, Glanz und Lampe nur bei Sonne; Lichtstücke 4 s … 1,5 s je Kabellänge, Helligkeit 0,35 + 0,65 × Stärke', async () => {
  const { zustand, stueckDauer, stueckHell, STUECK_LANGSAM_S, STUECK_SCHNELL_S, ZELLE_MIN } = await R();
  assert.equal(STUECK_LANGSAM_S, 4); assert.equal(STUECK_SCHNELL_S, 1.5);
  nah(stueckDauer(0), 4, 1e-12, 'langsam'); nah(stueckDauer(1), 1.5, 1e-12, 'schnell'); nah(stueckDauer(0.5), 2.75, 1e-12, 'dazwischen gleichmäßig');
  for (let s = 0; s < 1; s += 0.1) assert.ok(stueckDauer(s + 0.1) < stueckDauer(s), 'mehr Sonne = schneller');
  nah(stueckHell(1), 1, 1e-12, 'hell'); nah(stueckHell(0.2), 0.35 + 0.65 * 0.2, 1e-12, 'Helligkeit'); assert.equal(stueckHell(0), 0); assert.equal(stueckHell(null), 0);
  const voll = zustand({ staerke: 1 }); const wenig = zustand({ staerke: 0.2 });
  assert.equal(voll.an, true); assert.equal(voll.zellen, 1); assert.equal(voll.glanz, 1); assert.equal(voll.lampe, 1); assert.equal(voll.stuecke, true); assert.equal(voll.dauer, 1.5);
  assert.ok(wenig.zellen > ZELLE_MIN && wenig.zellen < voll.zellen); assert.ok(wenig.glanz > 0 && wenig.glanz < voll.glanz); assert.equal(wenig.lampe, 1);
  nah(wenig.hell, 0.48, 1e-12, 'Helligkeit bei 0,2');
  assert.deepEqual([...voll.farben], ['sonne', 'sonne', 'gibt', 'gibt'], 'gelb vom Modul, grün zum Speicher');
  // Nacht (0) und ohne Wert (null): dunkle Zellen, kein Glanz, Lampe dunkel, keine Lichtstücke
  for (const x of [{ staerke: 0 }, { staerke: null }, {}, null, undefined, 5, { staerke: 'viel' }, { staerke: NaN }]) {
    const z = zustand(x);
    assert.equal(z.an, false, JSON.stringify(x)); assert.equal(z.zellen, ZELLE_MIN); assert.equal(z.glanz, 0); assert.equal(z.lampe, 0); assert.equal(z.stuecke, false); assert.equal(z.hell, 0);
  }
  assert.equal(zustand({ staerke: 0 }).staerke, 0); assert.equal(zustand({}).staerke, null);
  assert.equal(zustand({ staerke: 7 }).staerke, 1); assert.equal(zustand({ staerke: -1 }).staerke, 0);
});

test('Sonnenglanz: steht oben links auf dem Glas (Ausgangslage), wandert in „voll“ in 8 s über das Glas; die Spiegelung trifft ihn in der Ausgangslage', async () => {
  const { glanzOrt, GLANZ_0, GLANZ_S, sonne, modulPunkt, MODELL, kamera, bild } = await R();
  const M = MODELL.modul;
  assert.equal(GLANZ_S, 8);
  assert.deepEqual(glanzOrt(3, false), [...GLANZ_0]);
  for (let k = 0; k < 2; k++) nah(glanzOrt(0, true)[k], GLANZ_0[k], 1e-12, 'bei T = 0 wie in der Ausgangslage');
  assert.ok(GLANZ_0[0] < -0.3 && GLANZ_0[1] > 0.3, 'oben links');
  // ein Durchgang in 8 s, von links außerhalb nach rechts außerhalb; der Sprung zurück liegt außerhalb des Glases
  for (const T of [0.5, 2, 5.3]) { const a = glanzOrt(T, true); const b = glanzOrt(T + GLANZ_S, true); nah(a[0], b[0], 1e-9, 'Periode'); nah(a[1], b[1], 1e-9, 'Periode'); }
  const xs = Array.from({ length: 81 }, (_, i) => glanzOrt(i * 0.1, true)[0]);
  let spruenge = 0; for (let i = 1; i < xs.length; i++) { if (xs[i] < xs[i - 1]) { spruenge++; assert.ok(xs[i - 1] > M.breite / 2 + 0.1 && xs[i] < -M.breite / 2 - 0.1, 'Sprung außerhalb'); } }
  assert.equal(spruenge, 1);
  assert.ok(Math.min(...xs) < -M.breite / 2 && Math.max(...xs) > M.breite / 2, 'ganz über das Glas');
  // Sonne: Spiegelung der Blickrichtung der Ausgangslage am Ort des Glanzes; auf dem Glas ist der Glanz dort am hellsten
  const L = sonne(GLANZ_0);
  nah(Math.hypot(...L), 1, 1e-9, 'Länge'); assert.ok(L[2] > 0.3, 'Sonne oben');
  const hell = (q, h) => { const P = modulPunkt(q, h); const V = norm(sub(MODELL.kamera, P)); const N = M.normale; const d = punkt(N, V); return punkt([2 * d * N[0] - V[0], 2 * d * N[1] - V[1], 2 * d * N[2] - V[2]], L); };
  let best = [0, 0]; let bw = -2;
  for (let q = -0.56; q <= 0.56; q += 0.02) for (let h = -0.85; h <= 0.85; h += 0.02) { const w = hell(q, h); if (w > bw) { bw = w; best = [q, h]; } }
  nah(best[0], GLANZ_0[0], 0.02, 'quer'); nah(best[1], GLANZ_0[1], 0.02, 'hoch');
  // im Bild oben links auf dem Modul
  const K = kamera(0, 0); const g = bild(K.vp, modulPunkt(...GLANZ_0)); const m = bild(K.vp, M.mitte);
  assert.ok(g[0] < m[0] - 60 && g[1] < m[1] - 60, `Glanz bei ${g}`);
});

test('Lichtstücke: drei je Kabel gleichmäßig verteilt, laufen in Flussrichtung; Bänder gelb vom Modul, grün zum Speicher, an den Kabeln; nachts keine', async () => {
  const { stueckMitten, stueckPhase, stueckRand, kabelPunkt, KABEL_LAENGE, STUECKE, MODELL, kamera, zustand } = await R();
  assert.equal(STUECKE, 3);
  MODELL.kabel.forEach((k, n) => {
    assert.deepEqual(kabelPunkt(n, 0), [...k.punkte[0]]);
    for (let j = 0; j < 3; j++) nah(kabelPunkt(n, 1)[j], k.punkte[k.punkte.length - 1][j], 1e-12, 'Ende');
    let l = 0; for (let i = 1; i < k.punkte.length; i++) l += abstand(k.punkte[i], k.punkte[i - 1]);
    nah(KABEL_LAENGE[n], l, 1e-12, 'Länge');
  });
  for (const ph of [0, 0.1, 0.5, 0.97, 3.4, -0.2]) {
    const m = stueckMitten(ph);
    assert.equal(m.length, 3);
    for (let i = 1; i < 3; i++) nah(m[i] - m[i - 1], 1 / 3, 1e-9, 'gleichmäßig');
    for (const u of m) assert.ok(u >= 0 && u < 1);
  }
  nah(stueckMitten(0.1)[0] - stueckMitten(0)[0], 0.1, 1e-9, 'in Flussrichtung');
  nah(stueckPhase(1.5, 1.5), 0, 1e-9, 'eine Kabellänge in der Dauer'); nah(stueckPhase(2, 4), 0.5, 1e-9, 'halbe Länge');
  assert.equal(stueckRand(0), 0); assert.equal(stueckRand(1), 0); assert.equal(stueckRand(0.5), 1);
  const P = await import('../seite/pv3d.mjs');
  const K = kamera(0, 0);
  assert.equal(P.baender(zustand({ staerke: 0 }), 0.2, K).length, 0);
  assert.equal(P.baender(zustand({ staerke: null }), 0.2, K).length, 0);
  const b = P.baender(zustand({ staerke: 0.6 }), 0.2, K);
  assert.equal(b.length, 4 * 3 * 6 * 6 * 9);
  const jeKabel = b.length / 4;
  const farbe = (i) => [b[i + 5], b[i + 6], b[i + 7]];
  const gelb = farbe(0); const gruen = farbe(2 * jeKabel);
  assert.ok(gelb[0] > gelb[1] && gelb[1] > gelb[2] * 3, 'gelb'); assert.ok(gruen[1] > gruen[0] && gruen[1] > gruen[2], 'grün');
  assert.deepEqual(farbe(jeKabel), gelb); assert.deepEqual(farbe(3 * jeKabel), gruen);
  let hoechste = 0; for (let i = 0; i < b.length; i += 9) hoechste = Math.max(hoechste, b[i + 8]);
  nah(hoechste, 0.35 + 0.65 * 0.6, 1e-9, 'Helligkeit');
  for (let i = 0; i < b.length; i += 9) {
    const nr = Math.floor(i / jeKabel); const p = [b[i], b[i + 1], b[i + 2]];
    let d = Infinity; for (let j = 0; j <= 400; j++) d = Math.min(d, abstand(p, kabelPunkt(nr, j / 400)));
    assert.ok(d < P.breite(nr) + MODELL.kabel[nr].dicke + 0.005, `Band weit vom Kabel: ${d}`);
  }
});

test('Kamera: Ausgangslage aus modell.json, ganze Szene groß in der linken Spalte; nie unter die Scheibe; bei jedem Blick im Rahmen', async () => {
  const W = await R();
  const { kamera, bild, MODELL, HAUPT, FLAECHE, RAHMEN, UMRISS, ABSTAND, EL0, EL_MIN, EL_MAX, grenzeNick, HEIM, ZIEHFLAECHE } = W;
  assert.deepEqual({ ...FLAECHE }, { x: 0, y: 96, b: 540, h: 504 });
  assert.deepEqual({ ...ZIEHFLAECHE }, { x0: 0, x1: 540, y0: 96, y1: 600 });
  assert.ok(ZIEHFLAECHE.x1 < 572, 'die rechte Spalte (ab x 572) bleibt frei');
  assert.ok(RAHMEN.y1 <= FLAECHE.y + FLAECHE.h && RAHMEN.y1 < 612, 'unter der Szene stehen die Zahlen (ab y 612)');
  const k0 = kamera(0, 0);
  assert.equal(k0.s, 1);
  nah(abstand(k0.auge, MODELL.kamera), 0, 1e-9, 'Auge wie im Probebild');
  const z = bild(k0.vp, MODELL.ziel); nah(z[0], HAUPT.x + k0.dx, 1e-3, 'Ziel x'); nah(z[1], HAUPT.y + k0.dy, 1e-3, 'Ziel y');
  let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9;
  for (const p of UMRISS) { const q = bild(k0.vp, p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  assert.ok(x0 >= RAHMEN.x0 - 0.01 && x1 <= RAHMEN.x1 + 0.01 && y0 >= RAHMEN.y0 - 0.01 && y1 <= RAHMEN.y1 + 0.01, `${x0} ${x1} ${y0} ${y1}`);
  assert.ok(x1 - x0 > 500, `Breite ${x1 - x0}`); assert.ok(y1 - y0 > 400, `Höhe ${y1 - y0}`);
  // wie im Probebild: Modul links, Regler rechts davor
  const modul = bild(k0.vp, MODELL.modul.mitte); const regler = bild(k0.vp, MODELL.regler.mitte);
  assert.ok(modul[0] < 260 && regler[0] > 330 && regler[1] > modul[1], `${modul} ${regler}`);
  nah(grenzeNick(-5), EL_MIN - EL0, 1e-12, 'unten'); nah(grenzeNick(5), EL_MAX - EL0, 1e-12, 'oben');
  assert.ok(EL_MIN > 0 && EL_MIN < 0.1 && EL_MAX > 1.2 && EL_MAX < Math.PI / 2);
  for (const n of [-5, -0.2, 0, 1, 5]) assert.ok(kamera(0.7, n).auge[2] > MODELL.scheibe.oben + 0.3, 'über der Scheibe');
  const b = kamera(2 * Math.PI, 0); for (let i = 0; i < 16; i++) nah(k0.vp[i], b.vp[i], 1e-4, `vp ${i}`);
  assert.ok(kamera(Math.PI, 0).auge[1] > 4, 'von hinten');
  for (const [g, n] of [[Math.PI, 0], [0.8, 0.5], [-1.2, 1.1], [2, -0.3]]) nah(abstand(kamera(g, n).auge, MODELL.ziel), ABSTAND, 1e-9, 'Abstand');
  let kleinste = 1;
  for (let g = -Math.PI; g <= Math.PI + 1e-9; g += Math.PI / 12) {
    for (const el of [EL_MIN, 0.2, 0.5, 0.9, EL_MAX]) {
      const kk = kamera(g, el - EL0);
      kleinste = Math.min(kleinste, kk.s);
      for (const p of UMRISS) {
        const q = bild(kk.vp, p);
        assert.ok(q[0] >= RAHMEN.x0 - 0.01 && q[0] <= RAHMEN.x1 + 0.01 && q[1] >= RAHMEN.y0 - 0.01 && q[1] <= RAHMEN.y1 + 0.01, `${g.toFixed(2)}/${el}: ${q}`);
      }
    }
  }
  assert.ok(kleinste > 0.75, `kleinster Maßstab ${kleinste}`);
  for (let g = 0; g < 2 * Math.PI; g += 0.05) {
    const a = kamera(g, 0.2); const c = kamera(g + 0.01, 0.2);
    assert.ok(Math.abs(a.s - c.s) < 0.02 && Math.abs(a.dx - c.dx) < 6 && Math.abs(a.dy - c.dy) < 6, `Sprung bei ${g}`);
  }
  // alle Ecken des Modells liegen im Rahmen, aus jedem Blickwinkel (der Umriss umfasst die Szene)
  const { ecke } = W;
  for (const [g, el] of [[0, EL0], [Math.PI / 2, 0.3], [Math.PI, 0.2], [-Math.PI / 2, 0.6], [0.4, EL_MAX], [2.5, EL_MIN]]) {
    const kk = kamera(g, el - EL0); let aussen = 0;
    for (let i = 0; i < MODELL.ecken.fest; i += 3) { const q = bild(kk.vp, ecke(dv, i).p); if (q[0] < RAHMEN.x0 - 1 || q[0] > RAHMEN.x1 + 1 || q[1] < RAHMEN.y0 - 1 || q[1] > RAHMEN.y1 + 1) aussen++; }
    assert.equal(aussen, 0, `Ecken außerhalb des Rahmens bei ${g}/${el}`);
  }
  // Öffnen: Mitte am Ziel, Höhe vom vorderen Rand der Scheibe bis zur Oberkante des Moduls
  assert.ok(HEIM.hoehe > 360 && HEIM.hoehe < 470, `Höhe ${HEIM.hoehe}`);
  assert.ok(HEIM.mitte[0] > 200 && HEIM.mitte[0] < 340 && HEIM.mitte[1] > 280 && HEIM.mitte[1] < 420, `${HEIM.mitte}`);
});

test('Ziehen, Nachlauf und Rückkehr nach 4 s wie im WP-Tab; Zeichenfläche höchstens Faktor 2; Blickwinkel aus &dreh= in Grenzen', async () => {
  const { beginne, ziehe, lasse, lauf, ruhelage, inBewegung, rueckkehrAb, daheim, RUECK_MS, EL_MAX, EL_MIN, EL0, pufferMass, blickAus, GIER_JE_PX, NICK_JE_PX } = await R();
  const WP = await import('../seite/wp3dmodell.mjs');
  assert.equal(RUECK_MS, 4000); assert.equal(GIER_JE_PX, WP.GIER_JE_PX); assert.equal(NICK_JE_PX, WP.NICK_JE_PX);
  let l = beginne(ruhelage(), 1000);
  for (let i = 1; i <= 10; i++) l = ziehe(l, -15, 4, 0.016, 1000 + i * 16);
  const g0 = l.gier; l = lasse(l, 1160);
  assert.ok(l.vg > 0 && inBewegung(l, 1160));
  let t = 1160;
  for (let i = 0; i < 90; i++) { t += 16; l = lauf(l, 0.016, t); }
  assert.ok(l.gier > g0); assert.equal(l.vg, 0); assert.equal(inBewegung(l, t), false);
  assert.equal(rueckkehrAb(l), 5160);
  for (t = 5160; t < 9000 && !daheim(l); t += 16) l = lauf(l, 0.016, t);
  assert.ok(daheim(l) && t - 5160 < 3000);
  let r = beginne(ruhelage(), 0);
  for (let i = 1; i <= 120; i++) r = ziehe(r, -10, 0, 0.016, i * 16);
  assert.ok(r.gier > 2 * Math.PI);
  r = lasse(r, 5000); for (let tt = 9000; tt < 14000 && !daheim(r); tt += 16) r = lauf(r, 0.016, tt);
  assert.ok(daheim(r));
  let s = beginne(ruhelage(), 0);
  for (let i = 1; i <= 300; i++) s = ziehe(s, 0, 30, 0.016, i * 16);
  nah(s.nick, EL_MAX - EL0, 1e-9, 'oben');
  for (let i = 1; i <= 600; i++) s = ziehe(s, 0, -30, 0.016, 6000 + i * 16);
  nah(s.nick, EL_MIN - EL0, 1e-9, 'unten');
  assert.deepEqual(pufferMass(1, 1), { b: 540, h: 504 });
  assert.deepEqual(pufferMass(1, 3), { b: 1080, h: 1008 });
  assert.deepEqual(pufferMass(0.6, 2), { b: 648, h: 605 });
  assert.deepEqual(pufferMass(undefined, undefined), { b: 540, h: 504 });
  const d = blickAus('90,30'); nah(d.gier, Math.PI / 2, 1e-12, 'gier'); nah(d.nick, Math.PI / 6, 1e-12, 'nick');
  nah(blickAus('0,180').nick, EL_MAX - EL0, 1e-12, 'begrenzt'); nah(blickAus('0,-90').nick, EL_MIN - EL0, 1e-12, 'nicht unter die Scheibe');
  for (const x of [null, '', '90', 'a,b', '90;30', '1e3,2', '90,30,1']) assert.deepEqual(blickAus(x), { gier: 0, nick: 0 }, String(x));
});

// Wegwerf-DOM: nur, was erzeuge() bis zur Entscheidung braucht
function wegwerfDom(canvas) {
  const hoerer = () => ({ addEventListener() {}, removeEventListener() {} });
  return { doc: { createElement: () => canvas, hidden: false }, win: { requestAnimationFrame() { throw new Error('keine Schleife erwartet'); }, cancelAnimationFrame() {}, performance: { now: () => 0 }, devicePixelRatio: 1 }, box: hoerer(), ebene: hoerer() };
}
const auftrag = (dom, z) => ({ ...dom, szene: { staerke: 1 }, stufe: () => 'voll', darf: () => true, massstab: () => 1, punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null,
  rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; } });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, detail.mjs zeigt dann den großen Ring wie bisher', async () => {
  const P = await import('../seite/pv3d.mjs');
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) {
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(P.erzeuge(auftrag(wegwerfDom(cv), z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
  }
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /o\.pv3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(det, /catch \(e\) \{ console\.error\('PV 3D:', e\); w = null; \}/);
  // der Ring wie bisher (gleicher Aufruf wie vor der 3D-Ansicht), die Zahlen dann an ihren bisherigen Plätzen
  assert.match(det, /heldRing\(o, 'pv', K, L\.cx, L\.cy, L\.R, m\.ring, \{ dy: -82, f: 0\.62 \}, false\)/);
  assert.match(det, /wert\(o, hk, L\.cx, L\.cy - 30, m\.werte\.haupt, \{ gr: 92, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 204 \}\)/);
  assert.match(det, /const \[x, y\] = imRing \? \[L\.cx, 636\] : PV_ZAHLEN\.mit\.heute;/);
  assert.match(det, /n\.push\(wert\(o, ebene, 640 \+ \(i - 1\) \* 260, 560, m\.werte\[k\], \{ ausr: 'mitte', breite: 250, schluessel: k \}\)\);/);
});

test('Rückfall, wenn das Modell nicht geladen werden kann: der Ring bleibt, kein Fehlerdialog, Kontext frei', async () => {
  const P = await import('../seite/pv3d.mjs');
  const vorher = globalThis.fetch;
  let verloren = 0;
  const gl = { isContextLost: () => false, getExtension: () => ({ loseContext() { verloren++; } }), deleteBuffer() {}, deleteProgram() {} };
  const cv = { getContext: () => gl, addEventListener() {}, removeEventListener() {}, parentNode: null, width: 300, height: 150, style: {} };
  globalThis.fetch = () => Promise.resolve({ ok: false });
  try {
    const z = { rueckfall: 0, weg: 0 };
    const w = P.erzeuge(auftrag(wegwerfDom(cv), z));
    assert.ok(w, 'WebGL da: erst der Ring, bis das Modell da ist');
    assert.equal(z.rueckfall, 1);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(z, { rueckfall: 1, weg: 0 }, 'der Ring bleibt');
    assert.equal(w.aktiv, false);
    assert.equal(w.zieht(1), false, 'ohne Szene zieht kein Finger');
    assert.equal(verloren, 1, 'Kontext freigegeben');
    assert.equal(cv.width, 1);
    w.ende();
  } finally { globalThis.fetch = vorher; }
});

test('Quelltext: WebGL von Hand; Bildschleife nur in pv3d.mjs, laufend nur in „voll“ bei Sonne; Ziehen nur in der Szene; Ansicht räumt 3D auf', () => {
  const w = ohneKommentare(lies('pv3d.mjs'));
  const r = ohneKommentare(lies('pv3dmodell.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./pv3dmodell.mjs', './wp3d.mjs']);
  assert.deepEqual([...r.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wp3dmodell.mjs']);
  assert.doesNotMatch(r, /\b(document|window|requestAnimationFrame|setTimeout|fetch)\b/);
  for (const verboten of [/innerHTML/, /setInterval/, /eval\(/, /new Function/, /['"]filter['"]|style\.filter/]) assert.doesNotMatch(w, verboten);
  assert.match(w, /requestAnimationFrame\(bild\)/);
  assert.doesNotMatch(ohneKommentare(lies('detail.mjs')), /requestAnimationFrame/);
  assert.match(w, /preserveDrawingBuffer: !!a\.standbild/);
  assert.doesNotMatch(w, /toDataURL|data:/);
  assert.equal((w.match(/getContext\('2d'\)/g) || []).length, 1);
  // Shader mit feinen Mustern (Sammelschienen, Glanz) in highp; kein mediump
  assert.doesNotMatch(w, /mediump/);
  assert.equal((w.match(/precision highp float;/g) || []).length, 2);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;/);
  assert.match(stelle, /zeichne\(T, R\.stueckPhase\(T, Z\.dauer\)\)/);
  // läuft selbst nur in Stufe „voll“ bei Sonne; sonst steht die Zeit (Glanz steht, Lichtstücke stehen gleichmäßig verteilt)
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && a\.stufe\(\) === 'voll' && Z\.an;/);
  assert.match(w, /if \(laeuftSelbst\(\)\) \{ tLauf \+= dt; phase = \(phase \+ dt \/ Z\.dauer\) % 1; \}/);
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  assert.match(w, /setze\(szene\) \{ Z = R\.zustand\(szene\); anstossen\(\); \}/);
  assert.match(w, /const F = R\.ZIEHFLAECHE;\s*if \(p\.x < F\.x0 \|\| p\.x > F\.x1 \|\| p\.y < F\.y0 \|\| p\.y > F\.y1\) return;/);
  assert.match(w, /a\.box\.setPointerCapture\(e\.pointerId\)/);
  assert.match(w, /pointerEvents: 'none'/);
  // detail.mjs: Schließen, Ruhen, Neubau und Seitenwechsel beenden das 3D, Stufe, neue Werte und Standbild gehen weiter
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.pv3d\) \{ o\.pv3d\.ende\(\); o\.pv3d = null; \}/);
  assert.match(det, /function baueAnsicht\(o, m, T\) \{[\s\S]*?if \(o\.pv3d\) \{ o\.pv3dLage = o\.pv3d\.lage\(\); o\.pv3d\.ende\(\); o\.pv3d = null; \}/);
  assert.match(det, /function wechslePvSeite\(seite\) \{[\s\S]*?baueAnsicht\(o, m, T\)/);
  assert.match(det, /if \(offen\.pv3d\) offen\.pv3d\.stufe\(\);/);
  assert.match(det, /if \(o\.pv3d\) o\.pv3d\.stelle\(lokal - auf\);/);
  assert.match(det, /if \(o\.art === 'pv' && o\.pv3d\) o\.pv3d\.setze\(m\.szene\);/);
  const start = det.slice(det.indexOf('export function start(erlaubt)'), det.indexOf('function standbild('));
  assert.match(start, /if \(!erlaubt\) return;[\s\S]*drehPv = P\.get\('dreh'\);/);
  assert.equal((det.match(/drehPv/g) || []).length, 3);
  assert.match(det, /standbild: o\.gefroren \? PVM\.blickAus\(drehPv\) : null/);
  // die rechte Spalte der Seite „Verlauf“ wie bisher
  assert.match(det, /verlauf\(o, m\.verlauf, \{ X: 572, Y: 160, W: 650, H: 338 \}\);\s*n\.push\(wert\(o, ebene, 572, 636, m\.werte\.erwartetHeute, \{ schluessel: 'erwartetHeute' \}\)\);\s*n\.push\(wert\(o, ebene, 836, 636, m\.werte\.erwartetMorgen, \{ schluessel: 'erwartetMorgen' \}\)\);/);
  // Seite „Felder“ zuerst und unverändert: die Szene wird erst nach ihr gebaut
  const bau = det.slice(det.indexOf('BAU.pv = (o, m, T) => {'), det.indexOf('function pvLinks('));
  assert.ok(bau.indexOf("if (o.pvSeite === 'felder' && pvFelder(o, m)) return { ursprung: K };") < bau.indexOf('pvLinks(o, m, K, L);'));
});

test('Wischen und Ziehen getrennt: ein Finger, der die Szene dreht, wechselt nie die Seite; außerhalb der Szene wischt er wie bisher', async () => {
  const det = ohneKommentare(lies('detail.mjs'));
  // die Szene fängt den Finger an der Ebene (vor dem Hörer der Bühne); die Bühne merkt sich beim Aufsetzen, ob er die Szene dreht
  assert.match(det, /buehne\.addEventListener\('pointerdown', \(e\) => \{\s*unten = \{ x: e\.clientX, y: e\.clientY, dreht: !!\(offen && offen\.pv3d && offen\.pv3d\.zieht\(e\.pointerId\)\) \};/);
  assert.match(det, /const dreht = unten\.dreht;\s*unten = null;/);
  assert.match(det, /if \(offen && offen\.art === 'pv' && !dreht && offen\.bereit && !offen\.zu && Math\.abs\(dx\) >= 60 \* mass\.k && Math\.abs\(dx\) > 1\.5 \* Math\.abs\(dy\)\) \{/);
  // zieht(): nur der Finger, den die Szene gefangen hat
  const w = ohneKommentare(lies('pv3d.mjs'));
  assert.match(w, /zieht: \(id\) => !tot && ziehId !== null && ziehId === id,/);
  assert.match(w, /a\.ebene\.addEventListener\('pointerdown', unten\);/);
  const { ZIEHFLAECHE } = await R();
  assert.ok(ZIEHFLAECHE.x1 <= 540, 'rechts der Szene (Verlauf, Zahlen) bleibt Wischen');
});

test('Lage: Szene und Zahlen der linken Spalte überdecken sich nicht; ohne Verlauf mittig über der Zeile bei y 560, die Leistung links daneben', async () => {
  const { FLAECHE, RAHMEN } = await R();
  const det = ohneKommentare(lies('detail.mjs'));
  const K = JSON.parse(/const PV_KASTEN = (\{[^;]*\});/.exec(det)[1].replace(/(\w+):/g, '"$1":'));
  const Z = JSON.parse(/const PV_ZAHLEN = (\{[^;]*\});/.exec(det)[1].replace(/(\w+):/g, '"$1":'));
  // mit Verlauf: Szene bis RAHMEN.y1, Leistung (Schrift 62) und „heute erzeugt“ nebeneinander darunter, über der Meldungszeile (y 770)
  assert.ok(Z.mit.haupt[1] >= RAHMEN.y1 + 10 && Z.mit.heute[1] >= RAHMEN.y1 + 10, 'Zahlen unter der Szene');
  assert.ok(Z.mit.haupt[1] + 100 < 770 && Z.mit.heute[1] + 80 < 770, 'über der unteren Kante');
  assert.ok(Z.mit.haupt[0] - 140 >= 0 && Z.mit.haupt[0] + 125 <= Z.mit.heute[0] - 125, 'nebeneinander (die Zahlen sind höchstens 250 bzw. 240 px breit)');
  assert.ok(Z.mit.heute[0] + 130 < 572, 'links der rechten Spalte');
  // wie in der Ansicht „Wallbox“
  assert.match(det, /szene: \{ haupt: \[150, 612\], heute: \[404, 626\] \}/);
  assert.deepEqual(Z.mit, { haupt: [150, 612], heute: [404, 626] });
  // ohne Verlauf: Szene verkleinert, mittig, endet über der Zeile bei y 560; die Leistung links daneben (wie in der Ansicht „Netz“)
  const unten = FLAECHE.y + (RAHMEN.y1 - FLAECHE.y) * K.ohne.q; const links = K.ohne.x + RAHMEN.x0 * K.ohne.q;
  assert.ok(unten < 550, `unten ${unten}`);
  nah(K.ohne.x + FLAECHE.b * K.ohne.q / 2, 640, 1, 'mittig');
  assert.ok(Z.ohne.haupt[0] + 140 <= links, 'Leistung links der Szene');
  assert.equal(K.mit.x, FLAECHE.x); assert.equal(K.mit.q, 1);
});

// ---------- Gebackenes Licht (ao.bin je Ecke, Schattenbild der Scheibe)
test('Gebackenes Licht: ao.bin hat je Ecke der modell.bin ein Byte (Scheibe und Wand frei), Schattenbild 512 × 512 Graustufen, Lage wie ao.json; Stärken in Grenzen', async () => {
  const { MODELL: M, SCHATTEN: S } = await R();
  pruefeDaten({ name: 'pv', M, S });
  const P = await import('../seite/pv3d.mjs');
  assert.ok(P.AO_K > 0.2 && P.AO_K < 0.8 && P.SCHATTEN_K > 0.1 && P.SCHATTEN_K < 0.8 && P.SCHATTEN_AB >= 0.8 && P.SCHATTEN_AB < 1);
});

test('Gebackenes Licht: Verdeckung geht mit, wenn die Sammelschienen herausfallen (aoFuer); gezeichnet mit ao.bin und Schattenbild, ohne eines davon wie bisher', async () => {
  const RM = await R(); const M = RM.MODELL;
  const P = await import('../seite/pv3d.mjs');
  const ao = new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'pv', 'ao.bin')));
  const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length);
  const v = P.vorbereiten(buf);
  const a = P.aoFuer(v, ao);
  assert.equal(a.length, v.fest.anzahl);
  // dieselbe Ecke an derselben Stelle: Lage, Normale und Stoff der behaltenen Ecke gleich der Ecke der modell.bin, deren Wert sie trägt
  let j = 0;
  for (let i = 0; i < M.ecken.fest; i += 3) {
    if (RM.istSchiene(dv, i)) continue;
    for (let k = 0; k < 3; k++) {
      assert.equal(a[j + k], ao[i + k]);
      assert.deepEqual([...v.fest.daten.subarray((j + k) * 10, (j + k) * 10 + 10)], [...BIN.subarray((i + k) * 10, (i + k) * 10 + 10)]);
    }
    j += 3;
  }
  assert.equal(j, v.fest.anzahl);
  await pruefeGebacken({ datei: 'pv3d.mjs', name: 'pv', extra: { szene: { staerke: 1 } }, mitSchatten: true, erwartet: (x) => [P.aoFuer(v, x)] });
});

test('Quelltext: gebackenes Licht der PV – Verdeckung vor Glas, Glanz und Lampe, nicht auf der Zellenfläche; Scheibe aus dem Schattenbild, sonst die Kästen; Standbild wartet', () => {
  const w = ohneKommentare(lies('pv3d.mjs'));
  assert.match(w, /if \(uGebacken > 0\.5 && glas < 0\.5\) c \*= mix\(\$\{AO_K\.toFixed\(3\)\}, 1\.0, vA\);\n  if \(glas > 0\.5\) \{/);
  assert.match(w, /if \(uGebacken > 0\.5\) c \*= mix\(\$\{SCHATTEN_K\.toFixed\(3\)\}, 1\.0, smoothstep\(\$\{SCHATTEN_AB\.toFixed\(3\)\}, 1\.0, texture2D\(uSchatten, vec2\(\(vP\.x - /);
  assert.match(w, /else \{\s*float w = kasten\(vP\.xy, vec2\(0\.8, -0\.34\)/);
  assert.match(w, /st\.bAo = aoPuffer\(gl, aoFuer\(st\.v, g\.ao\)\);/);
  assert.match(w, /const GB = gebacken\('pv', R\.MODELL\.bytes \/ R\.MODELL\.bytesJeEcke, true\);/);
  assert.match(w, /Promise\.all\(\[ladeModell\(\), GB\.lade\(win\)\]\)\.then\(\(\[b, g\]\) => starte\(b, g\), \(\) => ende\(\)\);/);
  assert.match(w, /GB\.sofort\(doc, a\.box, /);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;\s*if \(!bereit\) \{ spaeter = t; return; \}/);
  assert.doesNotMatch(w, /generateMipmap/);
});
