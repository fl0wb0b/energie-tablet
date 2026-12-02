'use strict';
// Ansicht „Netz“ in echtem 3D: Modell (Code = Paket modell.json = Binärdatei), Szene aus Fluss und Preisstufe (Drehzahl, Stärke des
// Gaskraftwerks, Leuchten, Lichtstücke je Rolle), Preisstufe und Fluss im Modell der Ansicht, Kamera, Grenzen und Einpassen, Rotor,
// Lichtstücke, Dampf, Ziehen, Rückfall ohne WebGL, Regeln im Quelltext.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'netz_modell.json'), 'utf8')); // unverändert aus paket3d/modell.json
const BIN = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'netz', 'modell.bin'));
const R = () => import('../seite/netz3dmodell.mjs');
const { pruefeGebacken, pruefeDaten } = require('./hilfen_3d.js');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('Modell: Zahlen im Code gleich modell.json (Stoffe, Rotor, Windring, Seile, Dampf, Mast, Scheibe, Ziel, Kamera, Brennweite, Ecken, Bytes)', async () => {
  const { MODELL: M } = await R();
  assert.deepEqual([...M.stoffe], J.stoffe);
  assert.deepEqual([...M.rotor.nabe], J.rotor.nabe);
  assert.deepEqual([...M.rotor.achse], J.rotor.achse);
  assert.equal(M.rotor.radius, J.rotor.radius);
  assert.equal(M.rotor.stellung_grad, J.rotor.stellung_grad);
  assert.deepEqual({ ...M.windring, mitte: [...M.windring.mitte], achse: [...M.windring.achse] }, J.windring);
  assert.deepEqual(M.seile.map((s) => ({ rolle: s.rolle, punkte: s.punkte.map((p) => [...p]) })), J.seile);
  assert.deepEqual(M.dampf.map((d) => ({ ort: [...d.ort], radius: d.radius, quelle: d.quelle })), J.dampf);
  assert.deepEqual({ fuss: [...M.mast.fuss], hoehe: M.mast.hoehe }, J.mast);
  assert.deepEqual({ ...M.scheibe }, J.scheibe);
  assert.deepEqual([...M.ziel], J.ziel);
  assert.deepEqual([...M.kamera], J.kamera);
  assert.equal(M.brennweite, J.brennweite);
  assert.equal(M.bytesJeEcke, J.format.bytes_je_ecke);
  assert.deepEqual(J.format.reihenfolge, ['fest', 'rotor']);
  assert.deepEqual({ ...M.ecken }, J.format.ecken);
  assert.equal(M.bytes, J.format.bytes);
  assert.equal(M.weg, '/bild/netz/modell.bin');
  // acht Seile, je 17 Punkte; Rollen wind | kraftwerk | haus; Fluss zum Haus: die Seile zum Mast enden dort, wo ein Seil „haus“ beginnt
  assert.equal(M.seile.length, 8);
  for (const s of M.seile) { assert.ok(['wind', 'kraftwerk', 'haus'].includes(s.rolle)); assert.equal(s.punkte.length, 17); }
  for (let i = 0; i < 8; i += 2) {
    assert.notEqual(M.seile[i].rolle, 'haus'); assert.equal(M.seile[i + 1].rolle, 'haus');
    assert.deepEqual([...M.seile[i].punkte[16]], [...M.seile[i + 1].punkte[0]], 'am Mast geht es auf dem Seil zum Haus weiter');
    assert.ok(M.seile[i + 1].punkte[16][1] < -1.38, 'das Seil zum Haus läuft nach vorn über die Scheibe hinaus');
  }
});

test('Modell: Binärdatei passt zur Beschreibung (Länge, Dreiecke, Stoffe je Teil, Normalen, Scheibe, Rotor, Windring, Seile, Mast)', async () => {
  const { MODELL: M, teileDesModells, ecke, seilPunkt } = await R();
  assert.equal(BIN.length, 580680);
  assert.equal(BIN.length, (M.ecken.fest + M.ecken.rotor) * M.bytesJeEcke);
  assert.equal(M.ecken.fest % 3, 0); assert.equal(M.ecken.rotor % 3, 0);
  assert.deepEqual(teileDesModells(BIN.length), { fest: { erste: 0, anzahl: 44472 }, rotor: { erste: 44472, anzahl: 13596 } });
  assert.throws(() => teileDesModells(BIN.length - 10), /Modell/);
  const stoffe = { fest: new Set(), rotor: new Set() };
  const box = {}; let normFehler = 0; let rotorWeit = 0; let rotorR = 0;
  for (let i = 0; i < M.ecken.fest + M.ecken.rotor; i++) {
    const e = ecke(dv, i);
    const teil = i < M.ecken.fest ? 'fest' : 'rotor';
    stoffe[teil].add(e.s);
    if (Math.abs(Math.hypot(...e.n) - 1) > 0.03) normFehler++;
    if (teil === 'rotor') { if (abstand(e.p, M.rotor.nabe) > M.rotor.radius + 0.005) rotorWeit++; rotorR = Math.max(rotorR, abstand(e.p, M.rotor.nabe)); continue; }
    const b = box[e.s] || (box[e.s] = { lo: [9, 9, 9], hi: [-9, -9, -9] });
    for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], e.p[k]); b.hi[k] = Math.max(b.hi[k], e.p[k]); }
  }
  const nr = (n) => M.stoffe.indexOf(n);
  assert.deepEqual([...stoffe.fest].sort((a, b) => a - b), M.stoffe.map((_, i) => i), 'alle elf Stoffe in den festen Teilen');
  assert.deepEqual([...stoffe.rotor], [nr('weiss')], 'der Rotor ist weiß');
  assert.equal(normFehler, 0, 'Normalen haben Länge 1');
  // Scheibe: Radius 1,38, Oberseite bei 0
  const S = box[nr('boden')];
  nah(S.hi[0], J.scheibe.radius, 0.003, 'Scheibe x'); nah(-S.lo[1], J.scheibe.radius, 0.003, 'Scheibe y'); nah(S.hi[2], J.scheibe.oben, 0.001, 'Scheibe oben');
  // Rotor: alle Ecken im Radius um die Nabe; steht ein Blatt senkrecht, ist das Windrad etwa 1,76 hoch
  assert.equal(rotorWeit, 0, 'Ecken des Rotors außerhalb des Radius');
  nah(rotorR, M.rotor.radius, 0.005, 'Blattlänge'); nah(M.rotor.nabe[2] + rotorR, 1.76, 0.01, 'Windrad hoch');
  // Windring (grünes Licht) an der Gondel um seine Mitte
  const W = box[nr('licht_gruen')];
  for (const k of [0, 1, 2]) nah((W.lo[k] + W.hi[k]) / 2, J.windring.mitte[k], 0.004, `Windring ${k}`);
  // Seile: jede Ecke liegt nah an einer Mittellinie
  let seilWeit = 0;
  const proben = M.seile.map((_, n) => Array.from({ length: 201 }, (__, j) => seilPunkt(n, j / 200)));
  for (let i = 0; i < M.ecken.fest; i += 7) {
    const e = ecke(dv, i);
    if (e.s !== nr('seil')) continue;
    let d = Infinity;
    for (const liste of proben) for (const q of liste) d = Math.min(d, abstand(e.p, q));
    if (d > 0.012) seilWeit++;
  }
  assert.equal(seilWeit, 0, 'Ecken der Seile weit von den Mittellinien');
  // Mast (Stahl) steht um seinen Fuß; die Spitze etwas über der Höhe
  const ST = box[nr('stahl')];
  assert.ok(ST.lo[1] < J.mast.fuss[1] - 0.05 && ST.hi[2] > J.mast.hoehe, 'Mast vorn und hoch');
});

test('Preisstufe und Fluss im Modell der Ansicht (detailmodell.mjs): Lage des Preises jetzt zwischen kleinstem und größtem, Grenzfälle 0,5', async () => {
  const D = await import('../seite/detailmodell.mjs');
  const { netzPreisstufe: P } = D;
  const preise = [[0, 1, 30], [1, 2, 20], [2, 3, 40]];
  assert.equal(P({ preis_ct: 20, preise }), 0);
  assert.equal(P({ preis_ct: 40, preise }), 1);
  assert.equal(P({ preis_ct: 30, preise }), 0.5);
  nah(P({ preis_ct: 25, preise }), 0.25, 1e-12, 'Viertel');
  // der Preis jetzt zählt mit (liegt er außerhalb der Liste, ist er selbst Grenze)
  assert.equal(P({ preis_ct: 10, preise }), 0);
  assert.equal(P({ preis_ct: 50, preise }), 1);
  // Grenzfälle: ohne Preis, ohne Preise, Spanne unter 1 ct, Unsinn
  for (const n of [null, undefined, {}, { preis_ct: 30 }, { preis_ct: 30, preise: [] }, { preis_ct: null, preise }, { preis_ct: '30', preise },
    { preis_ct: 30, preise: [[0, 1, 30.4], [1, 2, 29.6]] }, { preis_ct: 30, preise: 'x' }, { preis_ct: 30, preise: [[0, 1, 'a'], null, [1, 2]] }, { preis_ct: NaN, preise }]) {
    assert.equal(P(n), 0.5, JSON.stringify(n));
  }
  nah(P({ preis_ct: 30, preise: [[0, 1, 29.4], [1, 2, 30.4]] }), 0.6, 1e-9, 'Spanne genau 1 ct zählt');
  // Fluss wie das Wort unter der Zahl (Schwelle 60 W), ohne Wert null; Preisstufe aus den Vorlagen
  const s = vorlage('stand_laden');
  const mit = (w) => { const x = JSON.parse(JSON.stringify(s)); x.detail.netz.w = w; return D.baueDetail(x, 'netz').szene; };
  assert.deepEqual(mit(5300), { fluss: 'bezug', preisstufe: 1 });
  assert.equal(mit(61).fluss, 'bezug'); assert.equal(mit(60).fluss, 'ruht'); assert.equal(mit(0).fluss, 'ruht'); assert.equal(mit(-60).fluss, 'ruht');
  assert.equal(mit(-61).fluss, 'einspeisung'); assert.equal(mit(null).fluss, null); assert.equal(mit('5').fluss, null);
  assert.deepEqual(D.baueDetail(vorlage('stand_nz_guenstig'), 'netz').szene, { fluss: 'bezug', preisstufe: 0 });
  assert.deepEqual(D.baueDetail(vorlage('stand_nz_einspeisung'), 'netz').szene, { fluss: 'einspeisung', preisstufe: 0.5 });
  assert.deepEqual(D.baueDetail(vorlage('stand_detail'), 'netz').szene, { fluss: 'ruht', preisstufe: 1 });
  assert.deepEqual(D.baueDetail(vorlage('stand_nz_ohne_preise'), 'netz').szene, { fluss: 'bezug', preisstufe: 0.5 });
  assert.equal(D.baueDetail(vorlage('stand_nz_ohne_preise'), 'netz').verlauf, null, 'Aufbau ohne Preisverlauf');
  // die Szene gehört nicht zur Form der Ansicht: neue Werte bauen die Ansicht nicht neu (das 3D zeichnet sie selbst)
  const a = D.baueDetail(vorlage('stand_laden'), 'netz'); const b = D.baueDetail(vorlage('stand_nz_guenstig'), 'netz');
  assert.notDeepEqual(a.szene, b.szene);
  const ohneVerlauf = (m) => JSON.parse(D.form(m)).f;
  assert.deepEqual(ohneVerlauf(a), ohneVerlauf(b));
  assert.doesNotMatch(D.form(a), /preisstufe|szene/);
});

test('Szene: Drehzahl 3 s … 10 s je Umdrehung (gleichmäßig), Stärke des Gaskraftwerks weich von 0,35 bis 0,75, Leuchten, Dampf', async () => {
  const { zustand, drehzahl, gasStaerke, UMLAUF_GUENSTIG_S, UMLAUF_TEUER_S, GAS_AB, GAS_VOLL, FENSTER_MIN } = await R();
  assert.equal(UMLAUF_GUENSTIG_S, 3); assert.equal(UMLAUF_TEUER_S, 10); assert.equal(GAS_AB, 0.35); assert.equal(GAS_VOLL, 0.75);
  nah(1 / drehzahl(0), 3, 1e-12, 'günstig: 3 s'); nah(1 / drehzahl(1), 10, 1e-12, 'teuer: 10 s');
  nah(drehzahl(0.5), (1 / 3 + 1 / 10) / 2, 1e-12, 'Drehzahl dazwischen gleichmäßig');
  for (let p = 0; p < 1; p += 0.05) assert.ok(drehzahl(p + 0.05) < drehzahl(p), 'teurer = langsamer');
  assert.equal(drehzahl(-1), drehzahl(0)); assert.equal(drehzahl(7), drehzahl(1)); assert.equal(drehzahl(NaN), drehzahl(0.5));
  for (const p of [0, 0.2, 0.35]) assert.equal(gasStaerke(p), 0, `k bei ${p}`);
  for (const p of [0.75, 0.9, 1]) assert.equal(gasStaerke(p), 1, `k bei ${p}`);
  nah(gasStaerke(0.55), 0.5, 1e-12, 'Mitte');
  for (let p = 0.35; p < 0.75; p += 0.02) assert.ok(gasStaerke(p + 0.02) > gasStaerke(p));
  assert.ok(gasStaerke(0.36) < 0.01 && gasStaerke(0.74) > 0.99, 'weicher Übergang');
  // Leuchten: Ring an der Gondel 1 − Preisstufe; Band und Schieber k; Fenster schwach bei k = 0, nicht aus; Dampf k
  const g = zustand({ fluss: 'ruht', preisstufe: 0 }); const t = zustand({ fluss: 'ruht', preisstufe: 1 });
  assert.equal(g.gruen, 1); assert.equal(t.gruen, 0); nah(zustand({ preisstufe: 0.3 }).gruen, 0.7, 1e-12, 'grün');
  assert.equal(g.k, 0); assert.equal(g.orange, 0); assert.equal(g.dampf, 0); assert.equal(g.fenster, FENSTER_MIN); assert.ok(FENSTER_MIN > 0.1 && FENSTER_MIN < 0.5);
  assert.equal(t.k, 1); assert.equal(t.orange, 1); assert.equal(t.dampf, 1); assert.equal(t.fenster, 1);
  // ohne Szene oder mit Unsinn: ohne Fluss, Preisstufe 0,5
  for (const x of [undefined, null, 5, 'x', {}, { fluss: 'unsinn', preisstufe: 'teuer' }]) {
    const z = zustand(x); assert.equal(z.fluss, null); assert.equal(z.preisstufe, 0.5); assert.equal(z.stuecke, false);
  }
});

test('Lichtstücke je Rolle: Bezug orange zum Haus (Wind 1 − 0,8 k, Kraftwerk 0,2 + 0,8 k, Haus voll), Einspeisung grün nur zum Haus rückwärts, ruht keine', async () => {
  const { zustand, stueckeJeRolle, MODELL } = await R();
  for (const k of [0, 0.3, 1]) {
    const b = stueckeJeRolle('bezug', k);
    nah(b.wind.hell, 1 - 0.8 * k, 1e-12, 'Wind'); nah(b.kraftwerk.hell, 0.2 + 0.8 * k, 1e-12, 'Kraftwerk'); assert.equal(b.haus.hell, 1);
    for (const r of ['wind', 'kraftwerk', 'haus']) { assert.equal(b[r].farbe, 'nimmt'); assert.equal(b[r].rueck, false); }
    const e = stueckeJeRolle('einspeisung', k);
    assert.equal(e.wind.hell, 0); assert.equal(e.kraftwerk.hell, 0); assert.equal(e.haus.hell, 1);
    assert.equal(e.haus.farbe, 'gibt'); assert.equal(e.haus.rueck, true);
    for (const f of ['ruht', null, undefined]) for (const r of ['wind', 'kraftwerk', 'haus']) assert.equal(stueckeJeRolle(f, k)[r].hell, 0);
  }
  // je Seil aus seiner Rolle
  const z = zustand({ fluss: 'bezug', preisstufe: 1 });
  z.seile.forEach((s, i) => nah(s.hell, { wind: 0.2, kraftwerk: 1, haus: 1 }[MODELL.seile[i].rolle], 1e-12, 'Helligkeit je Seil'));
  assert.equal(z.stuecke, true);
  const e = zustand({ fluss: 'einspeisung', preisstufe: 0 });
  e.seile.forEach((s, i) => assert.equal(s.hell > 0, MODELL.seile[i].rolle === 'haus'));
  assert.equal(zustand({ fluss: 'ruht', preisstufe: 0 }).stuecke, false);
  assert.equal(zustand({ fluss: null, preisstufe: 0 }).stuecke, false);
});

test('Lichtstücke: drei je Seil gleichmäßig verteilt, 2,5 s für eine Seillänge, zum Haus bzw. rückwärts; Bänder nur auf hellen Seilen', async () => {
  const { stueckMitten, stueckPhase, stueckRand, seilPunkt, SEIL_LAENGE, STUECKE, STUECK_S, MODELL, kamera, zustand } = await R();
  assert.equal(STUECKE, 3); assert.equal(STUECK_S, 2.5);
  // Punkte der Seile: Anfang und Ende wie im Modell, Länge der Mittellinie
  MODELL.seile.forEach((s, n) => {
    assert.deepEqual(seilPunkt(n, 0), [...s.punkte[0]]);
    for (let k = 0; k < 3; k++) nah(seilPunkt(n, 1)[k], s.punkte[16][k], 1e-12, 'Ende');
    let l = 0; for (let i = 1; i < 17; i++) l += abstand(s.punkte[i], s.punkte[i - 1]);
    nah(SEIL_LAENGE[n], l, 1e-12, 'Länge');
  });
  for (const T of [0, 0.4, 1.7, 9.9]) {
    for (const rueck of [false, true]) {
      const m = stueckMitten(T, rueck);
      assert.equal(m.length, 3);
      for (let i = 1; i < 3; i++) nah(m[i] - m[i - 1], 1 / 3, 1e-9, 'gleichmäßig');
    }
  }
  // zum Haus: u wächst mit der Zeit; rückwärts: u nimmt ab; nach 2,5 s wieder an derselben Stelle
  const vor = (T) => stueckMitten(T, false)[0]; const rue = (T) => stueckMitten(T, true)[0];
  nah(vor(0.25) - vor(0), 0.1, 1e-9, 'vorwärts'); nah(rue(0.25 + 1e-9) - rue(1e-9), -0.1, 1e-6, 'rückwärts');
  nah(stueckPhase(2.5), 0, 1e-9, 'nach 2,5 s'); nah(stueckPhase(1.25), 0.5, 1e-9, 'halbe Länge in 1,25 s');
  assert.equal(stueckRand(0), 0); assert.equal(stueckRand(1), 0); assert.equal(stueckRand(0.5), 1);
  // Bänder (netz3d.mjs): nur auf Seilen mit Helligkeit, je Stück 6 Abschnitte zu 6 Ecken zu 9 Zahlen, Farbe orange bzw. grün
  const N3 = await import('../seite/netz3d.mjs');
  const K = kamera(0, 0);
  assert.equal(N3.baender(zustand({ fluss: 'ruht', preisstufe: 1 }), 1, K).length, 0);
  const b = N3.baender(zustand({ fluss: 'bezug', preisstufe: 1 }), 1, K);
  assert.equal(b.length, 8 * 3 * 6 * 6 * 9);
  const e = N3.baender(zustand({ fluss: 'einspeisung', preisstufe: 0 }), 1, K);
  assert.equal(e.length, 4 * 3 * 6 * 6 * 9);
  assert.ok(e[5] < e[6] && e[6] > e[7], 'grün'); assert.ok(b[5] > b[6] && b[6] > b[7], 'orange');
  // die Bänder liegen an den Seilen (höchstens Breite und Abstand vor dem Seil)
  for (let i = 0; i < e.length; i += 9) {
    const p = [e[i], e[i + 1], e[i + 2]];
    let d = Infinity; MODELL.seile.forEach((_, n) => { for (let j = 0; j <= 100; j++) d = Math.min(d, abstand(p, seilPunkt(n, j / 100))); });
    assert.ok(d < N3.BAND_BREITE + 0.012, `Band weit vom Seil: ${d}`);
  }
});

test('Rotor: dreht um die Nabe, im Uhrzeigersinn von vorn; eine Umdrehung bei Preisstufe 0 in 3 s', async () => {
  const { rotorMatrix, wende, MODELL, drehzahl } = await R();
  const N = MODELL.rotor.nabe; const A = MODELL.rotor.achse;
  for (const u of [0, 0.1, 0.37, 0.5]) {
    const M = rotorMatrix(u);
    for (let k = 0; k < 3; k++) nah(wende(M, N)[k], N[k], 1e-6, 'Nabe fest');
    const q = [N[0] + A[0] * 0.1, N[1] + A[1] * 0.1, N[2] + A[2] * 0.1];
    for (let k = 0; k < 3; k++) nah(wende(M, q)[k], q[k], 1e-6, 'Achse fest');
  }
  // ein Punkt der Blattspitze: Abstand bleibt, nach einer Viertelumdrehung 90°; von vorn (auf der Seite, in die die Achse zeigt)
  // gesehen im Uhrzeigersinn: (d × d') · Achse < 0
  const tip = [N[0], N[1], N[2] + 0.5];
  const d0 = sub(tip, N);
  for (const u of [0.01, 0.1, 0.2]) {
    const d1 = sub(wende(rotorMatrix(u), tip), N);
    nah(Math.hypot(...d1), 0.5, 1e-6, 'Abstand');
    assert.ok(punkt(kreuz(d0, d1), A) < 0, 'Uhrzeigersinn von vorn');
  }
  nah(punkt(sub(wende(rotorMatrix(0.25), tip), N), d0), 0, 1e-6, 'Viertel');
  const voll = rotorMatrix(drehzahl(0) * 3); const eins = rotorMatrix(0);
  for (let i = 0; i < 16; i++) nah(voll[i], eins[i], 1e-6, `nach 3 s ${i}`);
  // die Achse zeigt zur Kamera der Ausgangslage (der Rotor schaut leicht zur Kamera)
  assert.ok(punkt(A, sub(MODELL.kamera, N)) > 0);
});

test('Dampf: bei k = 0 keiner; über den vier Kühlzellen und dem Schornstein steigen weiche Wolken, werden größer und dünner; von hinten nach vorn', async () => {
  const { dampfWolken, DAMPF, MODELL, kamera } = await R();
  assert.deepEqual(dampfWolken(3, 0, [0, -6, 1]), []);
  const K = kamera(0, 0);
  const w = dampfWolken(3, 1, K.auge);
  assert.equal(w.length, 4 * DAMPF.kuehlzelle.wolken + DAMPF.schornstein.wolken);
  for (let i = 1; i < w.length; i++) assert.ok(abstand(w[i - 1].p, K.auge) >= abstand(w[i].p, K.auge), 'von hinten nach vorn');
  for (const x of w) {
    const q = MODELL.dampf[x.quelle];
    assert.ok(x.p[2] > q.ort[2] + 0.05 && Math.hypot(x.p[0] - q.ort[0], x.p[1] - q.ort[1]) < 0.2, 'über der Quelle'); assert.ok(x.a >= 0 && x.a <= 1.5); assert.ok(x.r > 0.02 && x.r < 0.2);
  }
  // eine Wolke über ihr Leben: steigt, wird größer, nach dem Einblenden dünner; weniger Stärke = weniger Dampf
  const D = DAMPF.schornstein; const eine = (T) => dampfWolken(T, 1, null).find((x) => x.quelle === 4 && x.nr === 0);
  const zu = (alter) => { const T = (((alter - eine(0).alter) % 1) + 1) % 1 * D.leben; const x = eine(T); nah(x.alter, alter, 1e-9, 'Alter'); return x; };
  const a = zu(0.3); const b = zu(0.6); const c = zu(0.9);
  assert.ok(a.p[2] < b.p[2] && b.p[2] < c.p[2], 'steigt'); assert.ok(a.r < b.r && b.r < c.r, 'wächst'); assert.ok(a.a > b.a && b.a > c.a, 'dünner');
  const halb = dampfWolken(3, 0.5, null); const voll = dampfWolken(3, 1, null);
  assert.ok(halb.reduce((s, x) => s + x.a, 0) < voll.reduce((s, x) => s + x.a, 0) * 0.6);
  // zu jeder Zeit eine ganze Schwade (die Wolken einer Quelle sind über ihr Leben verteilt), auch bei T = 0 (ruhige Schwaden)
  for (const T of [0, 1.3, 7]) {
    const s = dampfWolken(T, 1, null).filter((x) => x.quelle === 4);
    const h = s.map((x) => x.p[2]).sort((x, y) => x - y);
    assert.ok(h[h.length - 1] - h[0] > 0.3, `Schwade bei ${T}`);
  }
  // Wolken (netz3d.mjs): Flächen, die zur Kamera schauen (rechts und oben der Kamera), je Wolke 6 Ecken zu 9 Zahlen
  const N3 = await import('../seite/netz3d.mjs');
  const { zustand } = await R();
  assert.equal(N3.wolken(zustand({ preisstufe: 0 }), 3, K).length, 0);
  const f = N3.wolken(zustand({ preisstufe: 1 }), 3, K);
  assert.equal(f.length, w.length * 6 * 9);
  for (let i = 0; i < f.length; i += 9 * 6) {
    const p0 = [f[i], f[i + 1], f[i + 2]]; const p1 = [f[i + 9], f[i + 10], f[i + 11]]; const p2 = [f[i + 18], f[i + 19], f[i + 20]];
    const n = kreuz(sub(p1, p0), sub(p2, p0)); const zuK = sub(K.auge, MODELL.ziel); // Blickrichtung der Kamera
    nah(Math.abs(punkt(n, zuK)) / (Math.hypot(...n) * Math.hypot(...zuK)), 1, 1e-6, 'zur Kamera');
  }
});

test('Kamera: Ausgangslage aus modell.json, ganze Szene in der linken Spalte; nie unter die Scheibe; bei jedem Blick im Rahmen', async () => {
  const W = await R();
  const { kamera, bild, MODELL, HAUPT, FLAECHE, RAHMEN, UMRISS, ABSTAND, EL0, EL_MIN, EL_MAX, grenzeNick, HEIM, ZIEHFLAECHE } = W;
  assert.deepEqual({ ...FLAECHE }, { x: 0, y: 96, b: 540, h: 456 });
  assert.deepEqual({ ...ZIEHFLAECHE }, { x0: 0, x1: 540, y0: 96, y1: 552 });
  assert.ok(ZIEHFLAECHE.x1 < 572, 'die rechte Spalte (ab x 572) bleibt frei');
  assert.ok(RAHMEN.y1 <= FLAECHE.y + FLAECHE.h && RAHMEN.y1 < 562, 'unter der Szene stehen die Zahlen (ab y 562)');
  const k0 = kamera(0, 0);
  assert.deepEqual([k0.s, k0.dx, k0.dy], [1, 0, 0]);
  nah(abstand(k0.auge, MODELL.kamera), 0, 1e-9, 'Auge wie im Probebild');
  const z = bild(k0.vp, MODELL.ziel); nah(z[0], HAUPT.x, 1e-3, 'Ziel x'); nah(z[1], HAUPT.y, 1e-3, 'Ziel y');
  // Ausgangslage groß: die Scheibe nimmt fast die ganze Breite ein, alles mit Rand im Rahmen
  let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9;
  for (const p of UMRISS) { const q = bild(k0.vp, p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  assert.ok(x0 >= RAHMEN.x0 - 0.01 && x1 <= RAHMEN.x1 + 0.01 && y0 >= RAHMEN.y0 - 0.01 && y1 <= RAHMEN.y1 + 0.01, `${x0} ${x1} ${y0} ${y1}`);
  assert.ok(x1 - x0 > 500, `Breite ${x1 - x0}`); assert.ok(y1 - y0 > 420, `Höhe ${y1 - y0}`);
  // Spitze des oberen Blatts und Dampf über dem Schornstein im Bild
  for (const p of [[MODELL.rotor.nabe[0], MODELL.rotor.nabe[1], 1.762], [0.9, 0.3, 1.5]]) { const q = bild(k0.vp, p); assert.ok(q[1] >= RAHMEN.y0 && q[0] <= RAHMEN.x1, `${p}`); }
  // Grenzen der Höhe: knapp über der Scheibe bis steil von oben; das Auge nie unter der Scheibe
  nah(grenzeNick(-5), EL_MIN - EL0, 1e-12, 'unten'); nah(grenzeNick(5), EL_MAX - EL0, 1e-12, 'oben');
  assert.ok(EL_MIN > 0 && EL_MIN < 0.1 && EL_MAX > 1.2 && EL_MAX < Math.PI / 2);
  for (const n of [-5, -0.2, 0, 1, 5]) assert.ok(kamera(0.7, n).auge[2] > MODELL.scheibe.oben + 0.3, 'über der Scheibe');
  // ganz herum: nach 2π dieselbe Ansicht; Abstand bleibt
  const b = kamera(2 * Math.PI, 0); for (let i = 0; i < 16; i++) nah(k0.vp[i], b.vp[i], 1e-4, `vp ${i}`);
  assert.ok(kamera(Math.PI, 0).auge[1] > 4, 'von hinten');
  for (const [g, n] of [[Math.PI, 0], [0.8, 0.5], [-1.2, 1.1], [2, -0.3]]) nah(abstand(kamera(g, n).auge, MODELL.ziel), ABSTAND, 1e-9, 'Abstand');
  // bei jedem Blickwinkel bleibt der Umriss im Rahmen; stetig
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
  assert.ok(kleinste > 0.7, `kleinster Maßstab ${kleinste}`);
  for (let g = 0; g < 2 * Math.PI; g += 0.05) {
    const a = kamera(g, 0.2); const c = kamera(g + 0.01, 0.2);
    assert.ok(Math.abs(a.s - c.s) < 0.02 && Math.abs(a.dx - c.dx) < 6 && Math.abs(a.dy - c.dy) < 6, `Sprung bei ${g}`);
  }
  // alle Ecken des Modells (auch der Rotor in jeder Stellung) liegen im Umriss der Ausgangslage: Scheibe, Rotorkreis, Dampfräume
  const { ecke, rotorMatrix, wende } = W;
  const imRahmen = (p) => { const q = bild(k0.vp, p); return q[0] >= RAHMEN.x0 - 1 && q[0] <= RAHMEN.x1 + 1 && q[1] >= RAHMEN.y0 - 1 && q[1] <= RAHMEN.y1 + 1; };
  let aussen = 0;
  for (let i = 0; i < MODELL.ecken.fest; i += 3) if (!imRahmen(ecke(dv, i).p)) aussen++;
  for (const u of [0, 0.1, 0.2, 0.3]) for (let i = MODELL.ecken.fest; i < MODELL.ecken.fest + MODELL.ecken.rotor; i += 5) if (!imRahmen(wende(rotorMatrix(u), ecke(dv, i).p))) aussen++;
  assert.equal(aussen, 0, 'Ecken außerhalb des Rahmens');
  // Öffnen: Mitte am Mast, Höhe vom vorderen Rand bis zur Blattspitze
  assert.ok(HEIM.hoehe > 380 && HEIM.hoehe < 460, `Höhe ${HEIM.hoehe}`);
  assert.ok(HEIM.mitte[0] > 150 && HEIM.mitte[0] < 300 && HEIM.mitte[1] > 350 && HEIM.mitte[1] < 480, `${HEIM.mitte}`);
});

test('Schein-Teilmenge (vorbereiten): genau die Dreiecke der leuchtenden Stoffe (Band, Schieber, Windring, Fenster)', async () => {
  const N3 = await import('../seite/netz3d.mjs');
  const { MODELL } = await R();
  const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length);
  const v = N3.vorbereiten(buf);
  assert.deepEqual([...N3.LEUCHTEND], ['licht_orange', 'licht_gruen', 'fenster'].map((n) => MODELL.stoffe.indexOf(n)));
  let n = 0;
  for (let i = 0; i < MODELL.ecken.fest; i++) if (N3.LEUCHTEND.includes(dv.getUint8(i * 10 + 9))) n++;
  assert.equal(v.schein.anzahl, n); assert.equal(v.schein.daten.length, 10 * n); assert.equal(n % 3, 0);
  for (let i = 0; i < v.schein.anzahl; i++) assert.ok(N3.LEUCHTEND.includes(v.schein.daten[i * 10 + 9]));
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
  // waagrecht ganz herum: nach mehr als einer Umdrehung zurück zum nächsten ganzen Umlauf, ohne Zurückdrehen
  let r = beginne(ruhelage(), 0);
  for (let i = 1; i <= 120; i++) r = ziehe(r, -10, 0, 0.016, i * 16);
  assert.ok(r.gier > 2 * Math.PI);
  r = lasse(r, 5000); for (let tt = 9000; tt < 14000 && !daheim(r); tt += 16) r = lauf(r, 0.016, tt);
  assert.ok(daheim(r));
  // senkrecht begrenzt
  let s = beginne(ruhelage(), 0);
  for (let i = 1; i <= 300; i++) s = ziehe(s, 0, 30, 0.016, i * 16);
  nah(s.nick, EL_MAX - EL0, 1e-9, 'oben');
  for (let i = 1; i <= 600; i++) s = ziehe(s, 0, -30, 0.016, 6000 + i * 16);
  nah(s.nick, EL_MIN - EL0, 1e-9, 'unten');
  assert.deepEqual(pufferMass(1, 1), { b: 540, h: 456 });
  assert.deepEqual(pufferMass(1, 3), { b: 1080, h: 912 });
  assert.deepEqual(pufferMass(0.6, 2), { b: 648, h: 547 });
  assert.deepEqual(pufferMass(undefined, undefined), { b: 540, h: 456 });
  const d = blickAus('90,30'); nah(d.gier, Math.PI / 2, 1e-12, 'gier'); nah(d.nick, Math.PI / 6, 1e-12, 'nick');
  nah(blickAus('0,180').nick, EL_MAX - EL0, 1e-12, 'begrenzt'); nah(blickAus('0,-90').nick, EL_MIN - EL0, 1e-12, 'nicht unter die Scheibe');
  for (const x of [null, '', '90', 'a,b', '90;30', '1e3,2', '90,30,1']) assert.deepEqual(blickAus(x), { gier: 0, nick: 0 }, String(x));
});

// Wegwerf-DOM: nur, was erzeuge() bis zur Entscheidung braucht
function wegwerfDom(canvas) {
  const hoerer = () => ({ addEventListener() {}, removeEventListener() {} });
  return { doc: { createElement: () => canvas, hidden: false }, win: { requestAnimationFrame() { throw new Error('keine Schleife erwartet'); }, cancelAnimationFrame() {}, performance: { now: () => 0 }, devicePixelRatio: 1 }, box: hoerer(), ebene: hoerer() };
}
const auftrag = (dom, z) => ({ ...dom, szene: { fluss: 'bezug', preisstufe: 1 }, stufe: () => 'voll', darf: () => true, massstab: () => 1, punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null,
  rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; } });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, detail.mjs zeigt dann den großen Ring wie bisher', async () => {
  const N3 = await import('../seite/netz3d.mjs');
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) {
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(N3.erzeuge(auftrag(wegwerfDom(cv), z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
  }
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /o\.nz3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(det, /catch \(e\) \{ console\.error\('Netz 3D:', e\); w = null; \}/);
  // der Ring wie bisher (gleicher Aufruf wie vor der 3D-Ansicht), die Zahlen dann an ihren bisherigen Plätzen
  assert.match(det, /heldRing\(o, 'netz', K, L\.cx, L\.cy, L\.R, m\.ring, \{ dy: -84, f: 0\.58 \}, false, m\.wortRing \? m\.wortRing\.hoch : 0\)/);
  assert.match(det, /wert\(o, hk, L\.cx, L\.cy \+ RINGLAGE\.netz\.top - hoch, m\.werte\.haupt, \{ gr: RINGLAGE\.netz\.gr, ausr: 'mitte', breite: 290, fett: 800, schluessel: 'haupt', passe: 204, wortRing: m\.wortRing \}\)/);
  assert.match(det, /const RING_PHASEN = m\.verlauf \? \[L\.cx, monat \? 566 : 636\] : \[640, 660\];/);
});

test('Rückfall, wenn das Modell nicht geladen werden kann: der Ring bleibt, kein Fehlerdialog, Kontext frei', async () => {
  const N3 = await import('../seite/netz3d.mjs');
  const vorher = globalThis.fetch;
  let verloren = 0;
  const gl = { isContextLost: () => false, getExtension: () => ({ loseContext() { verloren++; } }), deleteBuffer() {}, deleteProgram() {} };
  const cv = { getContext: () => gl, addEventListener() {}, removeEventListener() {}, parentNode: null, width: 300, height: 150, style: {} };
  globalThis.fetch = () => Promise.resolve({ ok: false });
  try {
    const z = { rueckfall: 0, weg: 0 };
    const w = N3.erzeuge(auftrag(wegwerfDom(cv), z));
    assert.ok(w, 'WebGL da: erst der Ring, bis das Modell da ist');
    assert.equal(z.rueckfall, 1);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(z, { rueckfall: 1, weg: 0 }, 'der Ring bleibt');
    assert.equal(w.aktiv, false);
    assert.equal(verloren, 1, 'Kontext freigegeben');
    assert.equal(cv.width, 1);
    w.ende();
  } finally { globalThis.fetch = vorher; }
});

test('Quelltext: WebGL von Hand; Bildschleife nur in netz3d.mjs, laufend nur in „voll“; Ziehen nur in der Szene; Ansicht räumt 3D auf; neue Werte ohne Neubau', () => {
  const w = ohneKommentare(lies('netz3d.mjs'));
  const r = ohneKommentare(lies('netz3dmodell.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./netz3dmodell.mjs', './wp3d.mjs']);
  assert.deepEqual([...r.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wp3dmodell.mjs']);
  assert.doesNotMatch(r, /\b(document|window|requestAnimationFrame|setTimeout|fetch)\b/);
  for (const verboten of [/innerHTML/, /setInterval/, /eval\(/, /new Function/, /['"]filter['"]|style\.filter/]) assert.doesNotMatch(w, verboten);
  assert.match(w, /requestAnimationFrame\(bild\)/);
  assert.doesNotMatch(ohneKommentare(lies('detail.mjs')), /requestAnimationFrame/);
  assert.match(w, /preserveDrawingBuffer: !!a\.standbild/);
  assert.doesNotMatch(w, /toDataURL|data:/);
  assert.equal((w.match(/getContext\('2d'\)/g) || []).length, 1);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;/);
  assert.match(stelle, /zeichne\(T, T \* Z\.drehzahl\)/);
  // läuft selbst immer in Stufe „voll“ (das Windrad dreht immer); sonst steht die Zeit (Rotor, Dampf, Lichtstücke stehen)
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && a\.stufe\(\) === 'voll';/);
  assert.match(w, /if \(laeuftSelbst\(\)\) \{ tLauf \+= dt; umdrehungen = \(umdrehungen \+ dt \* Z\.drehzahl\) % 1; \}/);
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  assert.match(w, /setze\(szene\) \{ Z = R\.zustand\(szene\); anstossen\(\); \}/);
  // Dampf und Lichtstücke ohne Tiefe zu schreiben, nach den festen Teilen; Dampf mit vorab multipliziertem Alpha
  assert.match(w, /gl\.blendFunc\(gl\.ONE, gl\.ONE_MINUS_SRC_ALPHA\);\s*dynamisch\(st\.PD, wolken\(Z, T, K\)\);/);
  // Ziehen nur in ZIEHFLAECHE, Finger am Kasten gefangen; die Fläche nimmt keine Berührung an
  assert.match(w, /const F = R\.ZIEHFLAECHE;\s*if \(p\.x < F\.x0 \|\| p\.x > F\.x1 \|\| p\.y < F\.y0 \|\| p\.y > F\.y1\) return;/);
  assert.match(w, /a\.box\.setPointerCapture\(e\.pointerId\)/);
  assert.match(w, /pointerEvents: 'none'/);
  // detail.mjs: Schließen, Ruhen und Neubau beenden das 3D, Stufe, neue Werte und Standbild gehen weiter; &dreh= nur nach der Prüfung
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.nz3d\) \{ o\.nz3d\.ende\(\); o\.nz3d = null; \}/);
  assert.match(det, /if \(o\.nz3d\) \{ o\.nz3dLage = o\.nz3d\.lage\(\); o\.nz3d\.ende\(\); o\.nz3d = null; \}/);
  assert.match(det, /if \(offen\.nz3d\) offen\.nz3d\.stufe\(\);/);
  assert.match(det, /if \(o\.nz3d\) o\.nz3d\.stelle\(lokal - auf\);/);
  assert.match(det, /if \(o\.art === 'netz' && o\.nz3d\) o\.nz3d\.setze\(m\.szene\);/);
  const start = det.slice(det.indexOf('export function start(erlaubt)'), det.indexOf('function standbild('));
  assert.match(start, /if \(!erlaubt\) return;[\s\S]*drehNz = P\.get\('dreh'\);/);
  assert.equal((det.match(/drehNz/g) || []).length, 3);
  assert.match(det, /standbild: o\.gefroren \? NZM\.blickAus\(drehNz\) : null/);
  // die Leistung in der Szene: Wort als gewöhnliche Bezeichnung, nicht nach der Ringform
  assert.match(det, /o\.felder\.haupt\.ohneRing = true;/);
  assert.match(det, /\(k === 'haupt' \|\| k === 'cop'\) && !f\.ohneRing \? m\.wortRing : null/);
  // die rechte Spalte der Netz-Ansicht wie bisher
  assert.match(det, /verlauf\(o, m\.verlauf, \{ X: 572, Y: 160, W: 650, H: 338 \}\);\s*n\.push\(wert\(o, ebene, 572, y1, m\.werte\.preis, \{ schluessel: 'preis' \}\)\);/);
  assert.match(det, /n\.push\(wert\(o, ebene, 640 \+ \(i - 1\) \* 270, 540, m\.werte\[k\], \{ ausr: 'mitte', breite: 260, schluessel: k \}\)\);/);
  // Lage der Szene: mit Preisverlauf links (bis x 540), ohne verkleinert in der Mitte über der Zeile bei y 540
  assert.match(det, /const NZ_KASTEN = \{ mit: \{ x: 0, q: 1 \}, ohne: \{ x: 397, q: 0\.9 \} \};/);
});

test('Lage: Szene und Zahlen der linken Spalte überdecken sich nicht und bleiben über der unteren Kante; ohne Preisverlauf über der Zeile bei y 540', async () => {
  const { FLAECHE, RAHMEN } = await R();
  const det = ohneKommentare(lies('detail.mjs'));
  const K = JSON.parse(/const NZ_KASTEN = (\{[^;]*\});/.exec(det)[1].replace(/(\w+):/g, '"$1":'));
  const Z = JSON.parse(/const NZ_ZAHLEN = (\{[^;]*\});/.exec(det)[1].replace(/(\w+):/g, '"$1":'));
  // mit Preisverlauf: Szene bis RAHMEN.y1, Leistung (Schrift 58, Wort darunter: etwa 92 px) darunter, Phasenströme (Schrift 34 und
  // Bezeichnung: etwa 66 px) darunter, alles über der Meldungszeile (y 770)
  assert.ok(Z.mit.haupt[1] >= RAHMEN.y1 + 10, 'Leistung unter der Szene');
  assert.ok(Z.mit.phasen[1] >= Z.mit.haupt[1] + 92, 'Phasen unter der Leistung');
  assert.ok(Z.mit.phasen[1] + 66 < 770, 'über der unteren Kante');
  for (const x of [Z.mit.haupt[0] - 150, Z.mit.phasen[0] - 104 - 50]) assert.ok(x >= 0);
  assert.ok(Z.mit.haupt[0] + 150 < 572 && Z.mit.phasen[0] + 104 + 50 < 572, 'links der rechten Spalte');
  // ohne Preisverlauf: Szene verkleinert, mittig, endet über der Zeile bei y 540; die Leistung links daneben
  const unten = FLAECHE.y + (RAHMEN.y1 - FLAECHE.y) * K.ohne.q; const links = K.ohne.x + RAHMEN.x0 * K.ohne.q;
  assert.ok(unten < 530, `unten ${unten}`);
  nah(K.ohne.x + FLAECHE.b * K.ohne.q / 2, 640, 1, 'mittig');
  assert.ok(Z.ohne.haupt[0] + 150 <= links, 'Leistung links der Szene');
  assert.deepEqual(Z.ohne.phasen, [640, 660], 'Phasenströme wie bisher');
  assert.equal(K.mit.x, FLAECHE.x); assert.equal(K.mit.q, 1);
});

// ---------- Gebackenes Licht (ao.bin je Ecke, Schattenbild der Scheibe)
test('Gebackenes Licht: ao.bin hat je Ecke der modell.bin ein Byte (Scheibe frei), Schattenbild der Scheibe 512 × 512 Graustufen, Lage wie ao.json; Stärken in Grenzen', async () => {
  const { MODELL: M, SCHATTEN: S } = await R();
  pruefeDaten({ name: 'netz', M, S });
  const N = await import('../seite/netz3d.mjs');
  assert.ok(N.AO_K > 0.2 && N.AO_K < 0.8 && N.SCHATTEN_K > 0.1 && N.SCHATTEN_K < 0.8 && N.SCHATTEN_AB >= 0.8 && N.SCHATTEN_AB < 1);
});

test('Gebackenes Licht: mit ao.bin und Schattenbild gezeichnet (Rotor und Schein richtig), ohne eines davon wie bisher (3D bleibt, nie der Ring)', async () => {
  await pruefeGebacken({ datei: 'netz3d.mjs', name: 'netz', extra: { szene: { fluss: 'bezug', preisstufe: 1 } }, mitSchatten: true, erwartet: (ao) => [ao] });
});

test('Quelltext: gebackenes Licht des Netzes – Verdeckung vor dem Leuchten, nicht auf Stahl und Gas; Scheibe aus dem Schattenbild, sonst die Kästen; Standbild wartet', () => {
  const w = ohneKommentare(lies('netz3d.mjs'));
  assert.deepEqual([J.stoffe.indexOf('stahl'), J.stoffe.indexOf('gas')], [5, 6]);
  assert.match(w, /if \(uGebacken > 0\.5 && s != 5 && s != 6\) c \*= mix\(\$\{AO_K\.toFixed\(3\)\}, 1\.0, vA\);\n  c = mix\(c, em \* \(0\.8 \+ 0\.2 \* nv\), emA\);/);
  assert.match(w, /if \(uGebacken > 0\.5\) c \*= mix\(\$\{SCHATTEN_K\.toFixed\(3\)\}, 1\.0, smoothstep\(\$\{SCHATTEN_AB\.toFixed\(3\)\}, 1\.0, texture2D\(uSchatten, vec2\(\(vP\.x - /);
  assert.match(w, /else \{\s*float d = min\(min\(kasten\(vP\.xy, vec2\(0\.45, 0\.14\)/);
  assert.match(w, /const GB = gebacken\('netz', R\.MODELL\.bytes \/ R\.MODELL\.bytesJeEcke, true\);/);
  assert.match(w, /Promise\.all\(\[ladeModell\(\), GB\.lade\(win\)\]\)\.then\(\(\[b, g\]\) => starte\(b, g\), \(\) => ende\(\)\);/);
  assert.match(w, /GB\.sofort\(doc, a\.box, /);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;\s*if \(!bereit\) \{ spaeter = t; return; \}/);
  assert.doesNotMatch(w, /generateMipmap/);
});
