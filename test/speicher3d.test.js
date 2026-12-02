'use strict';
// Ansicht „Speicher“ in echtem 3D: Modell (Code = Paket modell.json = Binärdatei), Szene im Modell der Ansicht (Ladestand, Fluss,
// Stärke), Zustand daraus (Segmente, Farbe, Lampe, Schimmer, Tempo, Helligkeit und Richtung der Lichtstücke), Kamera, Grenzen und
// Einpassen, Lichtstücke, Ziehen, Rückfall ohne WebGL, Regeln im Quelltext, Lage der Zahlen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'speicher_modell.json'), 'utf8')); // unverändert aus paket3d/modell.json
const BIN = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'speicher', 'modell.bin'));
const R = () => import('../seite/speicher3dmodell.mjs');
const { pruefeGebacken, pruefeDaten } = require('./hilfen_3d.js');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('Modell: Zahlen im Code gleich modell.json (Stoffe, Segmente, Block, Lampe, Kabel, Scheibe, Ziel, Kamera, Brennweite, Ecken, Bytes)', async () => {
  const { MODELL: M } = await R();
  assert.deepEqual([...M.stoffe], J.stoffe);
  assert.deepEqual({ ...M.segmente }, J.segmente);
  assert.deepEqual({ ...M.block, mitte: [...M.block.mitte] }, J.block);
  assert.deepEqual({ ...M.lampe, ort: [...M.lampe.ort] }, J.lampe);
  assert.deepEqual(M.kabel.map((k) => ({ rolle: k.rolle, dicke: k.dicke, punkte: k.punkte.map((p) => [...p]) })), J.kabel);
  assert.deepEqual({ ...M.scheibe }, J.scheibe);
  assert.deepEqual([...M.ziel], J.ziel);
  assert.deepEqual([...M.kamera], J.kamera);
  assert.equal(M.brennweite, J.brennweite);
  assert.equal(M.bytesJeEcke, J.format.bytes_je_ecke);
  assert.deepEqual(J.format.reihenfolge, ['fest']);
  assert.deepEqual({ ...M.ecken }, J.format.ecken);
  assert.equal(M.bytes, J.format.bytes);
  assert.equal(M.weg, '/bild/speicher/modell.bin');
  // zwei Kabel in Entladerichtung: vom Pol oben am Block (Plus links, Minus rechts) nach vorn aus dem Bild
  assert.deepEqual(M.kabel.map((k) => k.rolle), ['plus', 'minus']);
  const oben = M.block.mitte[2] + M.block.hoehe / 2;
  M.kabel.forEach((k, i) => {
    const a = k.punkte[0]; const e = k.punkte[k.punkte.length - 1];
    nah(a[0], i === 0 ? -0.1 : 0.1, 1e-9, 'Pol x'); nah(a[1], M.block.mitte[1], 1e-9, 'Pol y'); assert.ok(a[2] > oben && a[2] < oben + 0.1, 'beginnt am Pol über dem Block');
    assert.ok(e[1] < -0.9 && e[2] < 0.03, 'endet vorn auf der Scheibe');
    assert.ok(Math.hypot(e[0], e[1]) < M.scheibe.radius, 'auf der Scheibe');
  });
});

test('Modell: Binärdatei passt zur Beschreibung (Länge, Stoffe, Normalen, Scheibe, Block, zehn Segmente vor der Front, Lampe, Pole, Kabel)', async () => {
  const { MODELL: M, teileDesModells, ecke, kabelPunkt, segmentLage, SEG_X0, SEG_X1 } = await R();
  assert.equal(BIN.length, 269640);
  assert.equal(BIN.length, M.ecken.fest * M.bytesJeEcke);
  assert.equal(M.ecken.fest % 3, 0);
  assert.deepEqual(teileDesModells(BIN.length), { fest: { erste: 0, anzahl: 26964 } });
  assert.throws(() => teileDesModells(BIN.length - 10), /Modell/);
  const box = {}; let normFehler = 0;
  for (let i = 0; i < M.ecken.fest; i++) {
    const e = ecke(dv, i);
    if (Math.abs(Math.hypot(...e.n) - 1) > 0.03) normFehler++;
    const b = box[e.s] || (box[e.s] = { lo: [9, 9, 9], hi: [-9, -9, -9], n: 0 });
    b.n++;
    for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], e.p[k]); b.hi[k] = Math.max(b.hi[k], e.p[k]); }
  }
  assert.equal(normFehler, 0, 'Normalen haben Länge 1');
  const nr = (n) => M.stoffe.indexOf(n);
  assert.deepEqual(Object.keys(box).map(Number).sort((a, b) => a - b), M.stoffe.map((_, i) => i), 'alle neun Stoffe kommen vor');
  // Scheibe: Radius 1,0, Oberseite bei 0
  const S = box[nr('boden')];
  nah(S.hi[0], J.scheibe.radius, 0.004, 'Scheibe x'); nah(-S.lo[1], J.scheibe.radius, 0.004, 'Scheibe y'); nah(S.hi[2], J.scheibe.oben, 0.001, 'Scheibe oben');
  // Gehäuse wie der Block beschrieben
  const G = box[nr('gehaeuse')]; const B = J.block;
  nah(G.hi[0] - G.lo[0], B.breite, 0.002, 'breit'); nah(G.hi[1] - G.lo[1], B.tiefe, 0.002, 'tief'); nah(G.hi[2] - G.lo[2], B.hoehe, 0.002, 'hoch');
  for (let k = 0; k < 3; k++) nah((G.lo[k] + G.hi[k]) / 2, B.mitte[k], 0.002, `Mitte ${k}`);
  // zehn Segmente, je ein Kasten aus zwölf Dreiecken, genau an segmentLage(k); ihre Vorderseite liegt vor der Frontplatte
  const SG = box[nr('segment_aus')];
  assert.equal(SG.n, 10 * 36);
  nah(SG.lo[0], SEG_X0, 1e-9, 'links'); nah(SG.hi[0], SEG_X1, 1e-9, 'rechts');
  nah((SG.lo[1] + SG.hi[1]) / 2, J.segmente.ebene_y, 1e-9, 'Ebene');
  assert.ok(SG.lo[1] < box[nr('front')].lo[1], 'vor der Frontplatte');
  for (let k = 0; k < 10; k++) {
    const L = segmentLage(k); let n = 0;
    for (let i = 0; i < M.ecken.fest; i++) {
      const e = ecke(dv, i);
      if (e.s !== nr('segment_aus') || e.p[2] < L.z0 - 1e-6 || e.p[2] > L.z1 + 1e-6) continue;
      n++;
    }
    assert.equal(n, 36, `Segment ${k} bei ${L.z0}–${L.z1}`);
  }
  // Lampe: kleine Scheibe am beschriebenen Ort in der Front
  const LA = box[nr('licht_soc')];
  for (let k = 0; k < 3; k += 2) nah((LA.lo[k] + LA.hi[k]) / 2, J.lampe.ort[k], 0.0015, `Lampe ${k}`);
  nah((LA.hi[0] - LA.lo[0]) / 2, J.lampe.radius, 0.0005, 'Lampe Radius');
  // Pole: rot (Plus) links bei x −0,1, schwarz (Minus) rechts; die Kabel beginnen über ihren Polen
  const rot = box[nr('rot')];
  nah((rot.lo[0] + rot.hi[0]) / 2, -0.1, 0.002, 'Pluspol'); assert.ok(rot.hi[2] > G.hi[2], 'auf dem Block');
  nah(M.kabel[0].punkte[0][0], (rot.lo[0] + rot.hi[0]) / 2, 0.002, 'Pluskabel am roten Pol');
  // Kabel: jede Ecke liegt nah an einer Mittellinie (höchstens Dicke und Rundung)
  let kabelWeit = 0; let kabelEcken = 0;
  const proben = M.kabel.map((_, n) => Array.from({ length: 601 }, (__, j) => kabelPunkt(n, j / 600)));
  for (let i = 0; i < M.ecken.fest; i += 3) {
    const e = ecke(dv, i);
    if (e.s !== nr('kabel')) continue;
    kabelEcken++;
    let d = Infinity;
    for (const liste of proben) for (const q of liste) d = Math.min(d, abstand(e.p, q));
    if (d > 0.02) kabelWeit++;
  }
  assert.ok(kabelEcken > 1000);
  assert.equal(kabelWeit, 0, 'Ecken der Kabel weit von den Mittellinien');
});

test('Ladestandsanzeige: Segmente bei 0, 5, 62, 100 % und ohne Wert; der Shader-Zwilling trifft die Segmente der Binärdatei', async () => {
  const { segmente, segmentAn, segmentNr, segmentLage, SEG_X0, SEG_X1, MODELL: M, ecke } = await R();
  assert.deepEqual([...segmente(0)], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...segmente(0.05)], [0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...segmente(0.62)], [1, 1, 1, 1, 1, 1, 0.2, 0, 0, 0], 'wie im Probebild: sechs volle und eines zu 20 %');
  assert.deepEqual([...segmente(1)], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([...segmente(0.7)], [1, 1, 1, 1, 1, 1, 1, 0, 0, 0], 'kein Hauch im achten Segment (Gleitkomma)');
  assert.deepEqual([...segmente(0.68)], [1, 1, 1, 1, 1, 1, 0.8, 0, 0, 0]);
  for (const x of [null, undefined, NaN, '62', Infinity]) assert.deepEqual([...segmente(x)], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], String(x));
  assert.deepEqual([...segmente(1.7)], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'begrenzt');
  // Lage: zehn Plätze übereinander, Segment mittig im Platz
  for (let k = 0; k < 10; k++) {
    const L = segmentLage(k);
    nah(L.z1 - L.z0, M.segmente.hoehe, 1e-12, 'Höhe'); assert.equal(segmentNr((L.z0 + L.z1) / 2), k);
    if (k) nah(L.z0 - segmentLage(k - 1).z0, M.segmente.schritt, 1e-12, 'Schritt');
  }
  // an jeder Ecke der Segmente in der Binärdatei: richtiges Segment, links der Füllkante leuchtend, rechts nicht (bei 62 %)
  const f = segmente(0.62); const s4 = M.stoffe.indexOf('segment_aus');
  let an = 0; let aus = 0;
  for (let i = 0; i < M.ecken.fest; i++) {
    const e = ecke(dv, i);
    if (e.s !== s4) continue;
    const k = segmentNr(e.p[2]); const L = segmentLage(k);
    assert.ok(k >= 0 && k < 10 && e.p[2] >= L.z0 - 1e-6 && e.p[2] <= L.z1 + 1e-6, `Ecke bei z ${e.p[2]} → Segment ${k}`);
    const soll = k < 6 ? 1 : k === 6 ? (e.p[0] < SEG_X0 + 0.2 * (SEG_X1 - SEG_X0) ? 1 : 0) : 0;
    assert.equal(segmentAn(e.p[0], e.p[2], f), soll, `Segment ${k} x ${e.p[0]}`);
    if (soll) an++; else aus++;
  }
  assert.equal(an, 6 * 36 + 18, 'sechs volle Segmente und die linke Hälfte der Ecken des siebten'); assert.equal(aus, 3 * 36 + 18);
  assert.equal(segmentAn(0, 0.05, f), 0, 'unter der Anzeige'); assert.equal(segmentAn(0, 0.9, segmente(1)), 0, 'über der Anzeige');
});

test('Modell der Ansicht (detailmodell.mjs): Szene = Ladestand 0–1, Fluss wie der Bogen, Stärke = |Leistung| je 15 kW; nicht in der Form', async () => {
  const D = await import('../seite/detailmodell.mjs');
  const { FARBE } = await import('../seite/modell.mjs');
  assert.equal(D.SPEICHER_SPITZE_W, 15000);
  const fall = (soc, w) => { const s = vorlage('stand_detail'); Object.assign(s.detail.speicher, { soc, w }); Object.assign(s.ringe.akku, { soc, w }); return D.baueDetail(s, 'speicher'); };
  for (const [soc, w, stand, fluss, staerke, farbe] of [
    [68, -1900, 0.68, 'laedt', 1900 / 15000, FARBE.gibt], [62, 4500, 0.62, 'entlaedt', 0.3, FARBE.nimmt], [62, 61, 0.62, 'entlaedt', 61 / 15000, FARBE.nimmt],
    [62, -61, 0.62, 'laedt', 61 / 15000, FARBE.gibt], [62, 60, 0.62, 'ruht', 0.004, '#fff'], [62, 0, 0.62, 'ruht', 0, '#fff'], [62, null, 0.62, null, null, '#fff'],
    [100, 22000, 1, 'entlaedt', 1, FARBE.nimmt], [140, -30000, 1, 'laedt', 1, FARBE.gibt], [-5, 0, 0, 'ruht', 0, '#fff'], [null, -1900, null, 'laedt', 1900 / 15000, null],
  ]) {
    const m = fall(soc, w);
    assert.equal(m.szene.stand, stand, `Stand bei ${soc}`); assert.equal(m.szene.fluss, fluss, `Fluss bei ${w}`);
    if (staerke === null) assert.equal(m.szene.staerke, null); else nah(m.szene.staerke, staerke, 1e-12, `Stärke bei ${w}`);
    // dieselbe Unterscheidung wie der Bogen des Rings (Farbe und Anteil)
    if (farbe === null) assert.equal(m.bogen, null); else { assert.equal(m.bogen.farbe, farbe); assert.equal(m.bogen.anteil, stand); }
  }
  // aus den Vorlagen
  assert.deepEqual(D.baueDetail(vorlage('stand_detail'), 'speicher').szene, { stand: 0.68, fluss: 'laedt', staerke: 1900 / 15000 });
  assert.deepEqual(D.baueDetail(vorlage('stand_sp3d_entlaedt'), 'speicher').szene, { stand: 0.62, fluss: 'entlaedt', staerke: 0.3 });
  assert.deepEqual(D.baueDetail(vorlage('stand_sp3d_ruht'), 'speicher').szene, { stand: 0.62, fluss: 'ruht', staerke: 0 });
  assert.deepEqual(D.baueDetail(vorlage('stand_sp3d_ohne'), 'speicher').szene, { stand: null, fluss: null, staerke: null });
  assert.deepEqual(D.baueDetail(vorlage('stand_sp3d_leer'), 'speicher').szene, { stand: 0.04, fluss: 'entlaedt', staerke: 350 / 15000 });
  assert.deepEqual(D.baueDetail(vorlage('stand_sp3d_voll'), 'speicher').szene, { stand: 1, fluss: 'ruht', staerke: 0 });
  // Aufbauten der Vorlagen: mit/ohne Verlauf, mit/ohne Zellen
  const aufbau = (n) => { const m = D.baueDetail(vorlage(n), 'speicher'); return [!!m.verlauf, m.zellen]; };
  assert.deepEqual(aufbau('stand_detail'), [true, true]); assert.deepEqual(aufbau('stand_detail_ohne_plan'), [false, true]);
  assert.deepEqual(aufbau('stand_sp3d_ohne_zellen'), [true, false]); assert.deepEqual(aufbau('stand_sp3d_ohne_beides'), [false, false]);
  // die Szene gehört nicht zur Form: eine andere Leistung im selben Fluss baut die Ansicht nicht neu (das 3D zeichnet sie selbst)
  const a = fall(62, 4500); const b = fall(62, 9000);
  assert.notDeepEqual(a.szene, b.szene);
  assert.equal(D.form(a), D.form(b));
  assert.doesNotMatch(D.form(a), /staerke|szene|entlaedt|laedt/);
});

test('Szene: Segmente, Farbe wie der Bogen, Lampe mit Ladestand; Lichtstücke 4 s … 1,5 s, Helligkeit 0,35 + 0,65 × Stärke, Richtung je Fluss', async () => {
  const { zustand, stueckDauer, stueckHell, STUECK_LANGSAM_S, STUECK_SCHNELL_S, FLUSS_FARBE } = await R();
  const { FARBE } = await import('../seite/modell.mjs');
  assert.equal(STUECK_LANGSAM_S, 4); assert.equal(STUECK_SCHNELL_S, 1.5);
  nah(stueckDauer(0), 4, 1e-12, 'langsam'); nah(stueckDauer(1), 1.5, 1e-12, 'schnell'); nah(stueckDauer(0.5), 2.75, 1e-12, 'dazwischen gleichmäßig');
  for (let s = 0; s < 1; s += 0.1) assert.ok(stueckDauer(s + 0.1) < stueckDauer(s), 'mehr Leistung = schneller');
  nah(stueckHell(1), 1, 1e-12, 'hell'); nah(stueckHell(0.2), 0.48, 1e-12, 'Helligkeit'); nah(stueckHell(0), 0.35, 1e-12, 'kleinste');
  assert.deepEqual({ ...FLUSS_FARBE }, { laedt: FARBE.gibt, entlaedt: FARBE.nimmt, ruht: '#fff' });
  // entlädt: orange, vom Pol nach vorn, Schimmer von oben nach unten
  const ent = zustand({ stand: 0.62, fluss: 'entlaedt', staerke: 1 });
  assert.equal(ent.farbe, '#f5a93b'); assert.equal(ent.richtung, 1); assert.equal(ent.schimmer, -1); assert.equal(ent.stuecke, true); assert.equal(ent.laeuft, true);
  assert.equal(ent.dauer, 1.5); assert.equal(ent.hell, 1); assert.equal(ent.lampe, 1); assert.deepEqual([...ent.segmente], [1, 1, 1, 1, 1, 1, 0.2, 0, 0, 0]);
  // lädt: grün, nach hinten zum Pol, Schimmer von unten nach oben
  const lad = zustand({ stand: 0.68, fluss: 'laedt', staerke: 0.2 });
  assert.equal(lad.farbe, '#69c350'); assert.equal(lad.richtung, -1); assert.equal(lad.schimmer, 1); nah(lad.hell, 0.48, 1e-12, 'Helligkeit bei 0,2'); nah(lad.dauer, 3.5, 1e-12, 'Tempo bei 0,2');
  // ruht: weiß, nichts läuft, Segmente und Lampe leuchten
  const ruht = zustand({ stand: 0.62, fluss: 'ruht', staerke: 0 });
  assert.equal(ruht.farbe, '#fff'); assert.equal(ruht.stuecke, false); assert.equal(ruht.laeuft, false); assert.equal(ruht.richtung, 0); assert.equal(ruht.schimmer, 0); assert.equal(ruht.hell, 0);
  assert.equal(ruht.lampe, 1); assert.equal(ruht.segmente[5], 1);
  // ohne Fluss (Leistung fehlt): weiß wie der Bogen, nichts läuft
  const ohneFluss = zustand({ stand: 0.5, fluss: null, staerke: null });
  assert.equal(ohneFluss.farbe, '#fff'); assert.equal(ohneFluss.laeuft, false); assert.equal(ohneFluss.lampe, 1);
  // ohne Ladestand: alle Segmente dunkel, Lampe dunkel, keine Lichtstücke und kein Schimmer, auch wenn geladen wird
  for (const x of [{ stand: null, fluss: 'laedt', staerke: 0.5 }, { stand: null, fluss: null, staerke: null }, {}, null, undefined, 5, { stand: '62', fluss: 'voll' }, { stand: NaN }]) {
    const z = zustand(x);
    assert.deepEqual([...z.segmente], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], JSON.stringify(x)); assert.equal(z.lampe, 0); assert.equal(z.stuecke, false);
    assert.equal(z.schimmer, 0); assert.equal(z.laeuft, false); assert.equal(z.stand, null);
  }
  assert.equal(zustand({ stand: 0.5, staerke: 7 }).staerke, 1); assert.equal(zustand({ stand: 0.5, staerke: -1 }).staerke, 0); assert.equal(zustand({ stand: 3 }).stand, 1);
  // fast leer: ein halbes Segment leuchtet, es läuft trotzdem
  const leer = zustand({ stand: 0.04, fluss: 'entlaedt', staerke: 350 / 15000 });
  assert.deepEqual([...leer.segmente], [0.4, 0, 0, 0, 0, 0, 0, 0, 0, 0]); assert.equal(leer.laeuft, true); assert.ok(leer.hell > 0.35 && leer.hell < 0.37);
});

test('Schimmer: etwa 2 s je Durchgang, beim Laden von unten nach oben, beim Entladen von oben nach unten, nur durch die leuchtenden Segmente', async () => {
  const { zustand, schimmerZ, segmentLage, SCHIMMER_S, SCHIMMER_RAND } = await R();
  assert.equal(SCHIMMER_S, 2);
  const lad = zustand({ stand: 0.62, fluss: 'laedt', staerke: 0.3 }); const ent = zustand({ stand: 0.62, fluss: 'entlaedt', staerke: 0.3 });
  const unten = segmentLage(0).z0 - SCHIMMER_RAND; const oben = segmentLage(6).z1 + SCHIMMER_RAND; // sieben Segmente leuchten (das siebte zu 20 %)
  nah(schimmerZ(0, lad), unten, 1e-12, 'lädt: beginnt unten'); nah(schimmerZ(0.999999, lad), oben, 1e-5, 'lädt: endet oben');
  nah(schimmerZ(0, ent), oben, 1e-12, 'entlädt: beginnt oben'); nah(schimmerZ(0.5, ent), (unten + oben) / 2, 1e-12, 'entlädt: Mitte');
  for (let p = 0; p < 0.95; p += 0.05) { assert.ok(schimmerZ(p + 0.05, lad) > schimmerZ(p, lad), 'aufwärts'); assert.ok(schimmerZ(p + 0.05, ent) < schimmerZ(p, ent), 'abwärts'); }
  nah(schimmerZ(1.25, lad), schimmerZ(0.25, lad), 1e-12, 'Phase über 1'); nah(schimmerZ(-0.75, lad), schimmerZ(0.25, lad), 1e-12, 'Phase unter 0');
  // an den Enden außerhalb der leuchtenden Fläche (das Band ist im Shader 3,5 cm breit: dort unter 1 %)
  assert.ok(Math.exp(-((SCHIMMER_RAND / 0.035) ** 2)) < 0.01);
  // voll: über alle zehn; fast leer: nur über das erste
  nah(schimmerZ(1 - 1e-9, zustand({ stand: 1, fluss: 'laedt' })), segmentLage(9).z1 + SCHIMMER_RAND, 1e-6, 'voll');
  nah(schimmerZ(1 - 1e-9, zustand({ stand: 0.04, fluss: 'laedt' })), segmentLage(0).z1 + SCHIMMER_RAND, 1e-6, 'fast leer');
  // in Ruhe, ohne Fluss, ohne Ladestand, bei 0 %: kein Schimmer
  for (const s of [{ stand: 0.62, fluss: 'ruht' }, { stand: 0.62 }, { stand: null, fluss: 'laedt' }, { stand: 0, fluss: 'laedt' }]) assert.equal(schimmerZ(0.5, zustand(s)), null, JSON.stringify(s));
  assert.equal(schimmerZ(0.5, null), null);
});

test('Lichtstücke: drei je Kabel gleichmäßig verteilt in der Farbe des Bogens; entlädt vom Pol nach vorn, lädt nach hinten zum Pol; in Ruhe keine', async () => {
  const { stueckMitten, stueckPhase, stueckRand, kabelPunkt, KABEL_LAENGE, STUECKE, MODELL, kamera, zustand } = await R();
  assert.equal(STUECKE, 3);
  MODELL.kabel.forEach((k, n) => {
    assert.deepEqual(kabelPunkt(n, 0), [...k.punkte[0]]);
    for (let j = 0; j < 3; j++) nah(kabelPunkt(n, 1)[j], k.punkte[k.punkte.length - 1][j], 1e-12, 'Ende');
    let l = 0; for (let i = 1; i < k.punkte.length; i++) l += abstand(k.punkte[i], k.punkte[i - 1]);
    nah(KABEL_LAENGE[n], l, 1e-12, 'Länge');
    assert.ok(l > 2 && l < 2.6, `Kabellänge ${l}`);
  });
  for (const r of [1, -1]) {
    for (const ph of [0, 0.1, 0.5, 0.97, 3.4, -0.2]) {
      const m = stueckMitten(ph, r);
      assert.equal(m.length, 3);
      for (let i = 1; i < 3; i++) nah(m[i] - m[i - 1], 1 / 3, 1e-9, 'gleichmäßig');
      for (const u of m) assert.ok(u >= 0 && u < 1);
    }
  }
  nah(stueckPhase(1.5, 1.5), 0, 1e-9, 'eine Kabellänge in der Dauer'); nah(stueckPhase(2, 4), 0.5, 1e-9, 'halbe Länge');
  assert.equal(stueckRand(0), 0); assert.equal(stueckRand(1), 0); assert.equal(stueckRand(0.5), 1);
  const P = await import('../seite/speicher3d.mjs');
  const K = kamera(0, 0);
  for (const s of [{ stand: 0.62, fluss: 'ruht', staerke: 0 }, { stand: null, fluss: 'entlaedt', staerke: 0.5 }, { stand: 0.62, fluss: null, staerke: null }, {}]) {
    assert.equal(P.baender(zustand(s), 0.2, K).length, 0, JSON.stringify(s));
  }
  const JE = 3 * 6 * 6 * 9; // je Kabel: drei Stücke zu sechs Abschnitten zu zwei Dreiecken
  const ent = P.baender(zustand({ stand: 0.62, fluss: 'entlaedt', staerke: 0.6 }), 0.2, K);
  const lad = P.baender(zustand({ stand: 0.62, fluss: 'laedt', staerke: 0.6 }), 0.2, K);
  assert.equal(ent.length, 2 * JE); assert.equal(lad.length, 2 * JE);
  const farbe = (b, i) => [b[i + 5], b[i + 6], b[i + 7]];
  for (let i = 0; i < ent.length; i += 9) { assert.deepEqual(farbe(ent, i), P.linear('#f5a93b')); assert.deepEqual(farbe(lad, i), P.linear('#69c350')); }
  assert.deepEqual(P.linear('#fff'), [1, 1, 1]); assert.deepEqual(P.linear('#ffffff'), [1, 1, 1]);
  let hoechste = 0; for (let i = 0; i < ent.length; i += 9) hoechste = Math.max(hoechste, ent[i + 8]);
  nah(hoechste, 0.35 + 0.65 * 0.6, 1e-9, 'Helligkeit');
  // Bänder liegen an ihren Kabeln (erst Plus, dann Minus)
  for (const [von, nr] of [[0, 0], [JE, 1]]) {
    for (let i = von; i < von + JE; i += 9) {
      const p = [ent[i], ent[i + 1], ent[i + 2]]; let d = Infinity;
      for (let j = 0; j <= 600; j++) d = Math.min(d, abstand(p, kabelPunkt(nr, j / 600)));
      assert.ok(d < P.breite(nr) + MODELL.kabel[nr].dicke + 0.005, `Band weit vom Kabel ${nr}: ${d}`);
    }
  }
  // Richtung: mit wachsender Phase rücken die Stücke beim Entladen vom Pol weg (u wächst), beim Laden zum Pol
  const naechstesU = (b) => { // u der Mitte des ersten Stücks auf dem Pluskabel
    let s = [0, 0, 0]; let n = 0; for (let i = 0; i < 6 * 6 * 9; i += 9) { s = [s[0] + b[i], s[1] + b[i + 1], s[2] + b[i + 2]]; n++; }
    const m = s.map((x) => x / n); let best = 0; let d = Infinity;
    for (let j = 0; j <= 2000; j++) { const x = abstand(m, kabelPunkt(0, j / 2000)); if (x < d) { d = x; best = j / 2000; } }
    return best;
  };
  const Ze = zustand({ stand: 0.62, fluss: 'entlaedt', staerke: 0.6 }); const Zl = zustand({ stand: 0.62, fluss: 'laedt', staerke: 0.6 });
  assert.ok(naechstesU(P.baender(Ze, 0.32, K)) > naechstesU(P.baender(Ze, 0.3, K)), 'entlädt: vom Pol nach vorn');
  assert.ok(naechstesU(P.baender(Zl, 0.32, K)) < naechstesU(P.baender(Zl, 0.3, K)), 'lädt: nach hinten zum Pol');
});

test('Kamera: Ausgangslage aus modell.json, ganze Szene groß in der linken Spalte; Block in der Mitte; nie unter die Scheibe; bei jedem Blick im Rahmen', async () => {
  const W = await R();
  const { kamera, bild, MODELL, HAUPT, FLAECHE, RAHMEN, UMRISS, ABSTAND, EL0, EL_MIN, EL_MAX, grenzeNick, HEIM, ZIEHFLAECHE, ecke, F_PX } = W;
  assert.deepEqual({ ...FLAECHE }, { x: 0, y: 96, b: 540, h: 504 });
  assert.deepEqual({ ...ZIEHFLAECHE }, { x0: 0, x1: 540, y0: 96, y1: 600 });
  assert.ok(ZIEHFLAECHE.x1 < 572, 'die rechte Spalte (ab x 572) bleibt frei');
  assert.ok(RAHMEN.y1 <= FLAECHE.y + FLAECHE.h && RAHMEN.y1 < 612, 'unter der Szene stehen die Zahlen');
  const k0 = kamera(0, 0);
  assert.equal(k0.s, 1);
  nah(abstand(k0.auge, MODELL.kamera), 0, 1e-9, 'Auge wie im Probebild');
  nah(EL0 * 180 / Math.PI, 14, 0.01, '14° von oben');
  nah(ABSTAND, 4.3, 0.001, 'Abstand');
  assert.ok(F_PX > 1000, 'groß');
  const z = bild(k0.vp, MODELL.ziel); nah(z[0], HAUPT.x + k0.dx, 1e-3, 'Ziel x'); nah(z[1], HAUPT.y + k0.dy, 1e-3, 'Ziel y');
  let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9;
  for (const p of UMRISS) { const q = bild(k0.vp, p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  assert.ok(x0 >= RAHMEN.x0 - 0.01 && x1 <= RAHMEN.x1 + 0.01 && y0 >= RAHMEN.y0 - 0.01 && y1 <= RAHMEN.y1 + 0.01, `${x0} ${x1} ${y0} ${y1}`);
  assert.ok(x1 - x0 > 510, `Breite ${x1 - x0}`); assert.ok(y1 - y0 > 380, `Höhe ${y1 - y0}`);
  nah((x0 + x1) / 2, 270, 6, 'waagrecht in der Mitte der Spalte');
  // wie im Probebild: der Block in der Mitte, die Front zur Kamera, die Kabel rechts hinter dem Block
  const B = MODELL.block;
  const lo = bild(k0.vp, [B.mitte[0] - B.breite / 2, B.mitte[1] - B.tiefe / 2, B.mitte[2] + B.hoehe / 2]);
  const ru = bild(k0.vp, [B.mitte[0] + B.breite / 2, B.mitte[1] - B.tiefe / 2, B.mitte[2] - B.hoehe / 2]);
  assert.ok(lo[0] > 180 && ru[0] < 360 && ru[0] - lo[0] > 110, `Front ${lo} ${ru}`);
  assert.ok(ru[1] - lo[1] > 220, `Front hoch ${ru[1] - lo[1]}`);
  const kabel = bild(k0.vp, MODELL.kabel[1].punkte[60]);
  assert.ok(kabel[0] > ru[0], 'Kabel rechts neben dem Block');
  nah(grenzeNick(-5), EL_MIN - EL0, 1e-12, 'unten'); nah(grenzeNick(5), EL_MAX - EL0, 1e-12, 'oben');
  assert.ok(EL_MIN > 0 && EL_MIN < 0.1 && EL_MAX > 1.2 && EL_MAX < Math.PI / 2);
  for (const n of [-5, -0.2, 0, 1, 5]) assert.ok(kamera(0.7, n).auge[2] > MODELL.scheibe.oben + 0.2, 'über der Scheibe');
  const b = kamera(2 * Math.PI, 0); for (let i = 0; i < 16; i++) nah(k0.vp[i], b.vp[i], 1e-4, `vp ${i}`);
  assert.ok(kamera(Math.PI, 0).auge[1] > 3.5, 'von hinten');
  for (const [gg, n] of [[Math.PI, 0], [0.8, 0.5], [-1.2, 1.1], [2, -0.3]]) nah(abstand(kamera(gg, n).auge, MODELL.ziel), ABSTAND, 1e-9, 'Abstand');
  let kleinste = 1;
  for (let gg = -Math.PI; gg <= Math.PI + 1e-9; gg += Math.PI / 12) {
    for (const el of [EL_MIN, 0.2, 0.5, 0.9, EL_MAX]) {
      const kk = kamera(gg, el - EL0);
      kleinste = Math.min(kleinste, kk.s);
      for (const p of UMRISS) {
        const q = bild(kk.vp, p);
        assert.ok(q[0] >= RAHMEN.x0 - 0.01 && q[0] <= RAHMEN.x1 + 0.01 && q[1] >= RAHMEN.y0 - 0.01 && q[1] <= RAHMEN.y1 + 0.01, `${gg.toFixed(2)}/${el}: ${q}`);
      }
    }
  }
  assert.ok(kleinste > 0.85, `kleinster Maßstab ${kleinste}`);
  for (let gg = 0; gg < 2 * Math.PI; gg += 0.05) {
    const a = kamera(gg, 0.2); const c = kamera(gg + 0.01, 0.2);
    assert.ok(Math.abs(a.s - c.s) < 0.02 && Math.abs(a.dx - c.dx) < 6 && Math.abs(a.dy - c.dy) < 6, `Sprung bei ${gg}`);
  }
  // alle Ecken des Modells liegen im Rahmen, aus jedem Blickwinkel (der Umriss umfasst die Szene)
  for (const [gg, el] of [[0, EL0], [Math.PI / 2, 0.3], [Math.PI, 0.2], [-Math.PI / 2, 0.6], [0.4, EL_MAX], [2.5, EL_MIN], [-2.2, EL_MIN]]) {
    const kk = kamera(gg, el - EL0); let aussen = 0;
    for (let i = 0; i < MODELL.ecken.fest; i += 3) {
      const q = bild(kk.vp, ecke(dv, i).p);
      if (q[0] < RAHMEN.x0 - 1 || q[0] > RAHMEN.x1 + 1 || q[1] < RAHMEN.y0 - 1 || q[1] > RAHMEN.y1 + 1) aussen++;
    }
    assert.equal(aussen, 0, `Ecken außerhalb des Rahmens bei ${gg}/${el}`);
  }
  // Öffnen: Mitte am Ziel, Höhe vom vorderen Rand der Scheibe bis zu den Kabeln über dem Block
  assert.ok(HEIM.hoehe > 330 && HEIM.hoehe < 480, `Höhe ${HEIM.hoehe}`);
  assert.ok(HEIM.mitte[0] > 230 && HEIM.mitte[0] < 320 && HEIM.mitte[1] > 300 && HEIM.mitte[1] < 400, `${HEIM.mitte}`);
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

test('vorbereiten (speicher3d.mjs): das ganze Modell, dazu der Schein genau aus den Dreiecken der Lampe', async () => {
  const { MODELL: M } = await R();
  const P = await import('../seite/speicher3d.mjs');
  const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length);
  const v = P.vorbereiten(buf);
  assert.equal(v.fest.anzahl, M.ecken.fest); assert.equal(v.fest.daten.length, 10 * M.ecken.fest);
  assert.deepEqual([...v.fest.daten.subarray(0, 40)], [...BIN.subarray(0, 40)]);
  assert.equal(P.LAMPE, M.stoffe.indexOf('licht_soc')); assert.equal(P.SEGMENT, M.stoffe.indexOf('segment_aus'));
  let n = 0; for (let i = 0; i < M.ecken.fest; i++) if (dv.getUint8(i * 10 + 9) === P.LAMPE) n++;
  assert.equal(v.lampe.anzahl, n); assert.ok(n > 0 && n % 3 === 0);
  for (let i = 0; i < v.lampe.anzahl; i++) assert.equal(v.lampe.daten[i * 10 + 9], P.LAMPE);
});

// Wegwerf-DOM: nur, was erzeuge() bis zur Entscheidung braucht
function wegwerfDom(canvas) {
  const hoerer = () => ({ addEventListener() {}, removeEventListener() {} });
  return { doc: { createElement: () => canvas, hidden: false }, win: { requestAnimationFrame() { throw new Error('keine Schleife erwartet'); }, cancelAnimationFrame() {}, performance: { now: () => 0 }, devicePixelRatio: 1 }, box: hoerer(), ebene: hoerer() };
}
const auftrag = (dom, z) => ({ ...dom, szene: { stand: 0.62, fluss: 'entlaedt', staerke: 0.3 }, stufe: () => 'voll', darf: () => true, massstab: () => 1, punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null,
  rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; } });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, detail.mjs zeigt dann den großen Ring mit Bogen wie bisher', async () => {
  const P = await import('../seite/speicher3d.mjs');
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) {
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(P.erzeuge(auftrag(wegwerfDom(cv), z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
  }
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /o\.sp3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(det, /catch \(e\) \{ console\.error\('Speicher 3D:', e\); w = null; \}/);
  // der Ring mit Bogen wie bisher (gleiche Aufrufe wie vor der 3D-Ansicht), die Zahlen dann an ihren bisherigen Plätzen
  const sp = det.slice(det.indexOf('function spLinks('), det.indexOf('BAU.pv = '));
  assert.match(sp, /ring = heldRing\(o, 'akku', K, L\.cx, L\.cy, L\.R, m\.ring, \{ dy: -82, f: 0\.62 \}, true\);/);
  assert.match(sp, /if \(m\.bogen\) ringBogen = bogen\(o, L\.cx, L\.cy, L\.R, 14, m\.bogen\.farbe, m\.bogen\.anteil, 420, 1150\);/);
  assert.match(sp, /if \(imRing\) wert\(o, hk, L\.cx, L\.cy - 38, m\.werte\.haupt, \{ gr: 104, ausr: 'mitte', breite: 260, fett: 800, schluessel: 'haupt', passe: 204 \}\);/);
  assert.match(sp, /if \(imRing\) \{ \[b\.style\.left, b\.style\.top\] = bisher\[i\]; return; \}/);
  assert.match(sp, /ebene\.insertBefore\(ring, box\);\s*if \(ringBogen\) ebene\.insertBefore\(ringBogen, box\);/);
  assert.match(sp, /if \(ringBogen\) \{ ringBogen\.remove\(\); ringBogen = null; \}/);
});

test('Rückfall, wenn das Modell nicht geladen werden kann: der Ring bleibt, kein Fehlerdialog, Kontext frei', async () => {
  const P = await import('../seite/speicher3d.mjs');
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

test('Quelltext: WebGL von Hand; Bildschleife nur in speicher3d.mjs, laufend nur in „voll“ beim Laden oder Entladen; Segmente im Shader; Ansicht räumt 3D auf', () => {
  const w = ohneKommentare(lies('speicher3d.mjs'));
  const r = ohneKommentare(lies('speicher3dmodell.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./speicher3dmodell.mjs', './wp3d.mjs']);
  assert.deepEqual([...r.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wp3dmodell.mjs', './modell.mjs']);
  assert.doesNotMatch(r, /\b(document|window|requestAnimationFrame|setTimeout|fetch)\b/);
  for (const verboten of [/innerHTML/, /setInterval/, /eval\(/, /new Function/, /['"]filter['"]|style\.filter/]) assert.doesNotMatch(w, verboten);
  assert.match(w, /requestAnimationFrame\(bild\)/);
  assert.doesNotMatch(ohneKommentare(lies('detail.mjs')), /requestAnimationFrame/);
  assert.match(w, /preserveDrawingBuffer: !!a\.standbild/);
  assert.doesNotMatch(w, /toDataURL|data:/);
  assert.equal((w.match(/getContext\('2d'\)/g) || []).length, 1);
  // Shader in highp; kein mediump; Glanzlichter über exp() statt pow() nahe 1
  assert.doesNotMatch(w, /mediump/);
  assert.equal((w.match(/precision highp float;/g) || []).length, 2);
  assert.match(w, /exp\(-gz \* \(1\.0 - c\)\)/);
  // Segmente: dieselben Maße wie im Modell, dieselbe Rechnung wie segmentAn(), Füllung je Segment als Uniform aus dem Zustand
  assert.match(w, /const float SX0 = \$\{R\.SEG_X0\.toFixed\(4\)\}; const float SB = \$\{SG\.breite\.toFixed\(4\)\}; const float SU = \$\{SG\.unten\.toFixed\(4\)\}; const float SS = \$\{SG\.schritt\.toFixed\(4\)\}; const float SH = \$\{SG\.hoehe\.toFixed\(4\)\};/);
  assert.match(w, /float f = fuell\(floor\(\(vP\.z - SU\) \/ SS\)\);/);
  assert.match(w, /an = f <= 0\.0 \? 0\.0 : f >= 1\.0 \? 1\.0 : clamp\(\(SX0 \+ f \* SB - vP\.x\) \/ px \+ 0\.5, 0\.0, 1\.0\);/);
  assert.match(r, /export const segmentNr = \(z\) => Math\.floor\(\(z - S\.unten\) \/ S\.schritt\);/);
  assert.match(w, /gl\.uniform1fv\(o\['uFuell\[0\]'\], Z\.segmente\);/);
  // der Schein nur auf der Vorderseite der Front und auf den Segmenten (nichts scheint durch das Gehäuse: Tiefe wie alles andere)
  assert.match(w, /if \(s == 4 \|\| \(s == 3 && N0\.y < -0\.3\)\) \{/);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;/);
  assert.match(stelle, /zeichne\(\{ stueck: R\.stueckPhase\(T, Z\.dauer\), schimmer: R\.stueckPhase\(T, R\.SCHIMMER_S\) \}\)/);
  // läuft selbst nur in Stufe „voll“ beim Laden oder Entladen; sonst stehen Lichtstücke und Schimmer
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && a\.stufe\(\) === 'voll' && Z\.laeuft;/);
  assert.match(w, /if \(laeuftSelbst\(\)\) \{ phasen\.stueck = /);
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  assert.match(w, /setze\(szene\) \{ Z = R\.zustand\(szene\); anstossen\(\); \}/);
  assert.match(w, /const F = R\.ZIEHFLAECHE;\s*if \(p\.x < F\.x0 \|\| p\.x > F\.x1 \|\| p\.y < F\.y0 \|\| p\.y > F\.y1\) return;/);
  assert.match(w, /a\.box\.setPointerCapture\(e\.pointerId\)/);
  assert.match(w, /pointerEvents: 'none'/);
  // detail.mjs: Schließen, Ruhen und Neubau beenden das 3D, Stufe, neue Werte und Standbild gehen weiter
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.sp3d\) \{ o\.sp3d\.ende\(\); o\.sp3d = null; \}/);
  assert.match(det, /function baueAnsicht\(o, m, T\) \{[\s\S]*?if \(o\.sp3d\) \{ o\.sp3dLage = o\.sp3d\.lage\(\); o\.sp3d\.ende\(\); o\.sp3d = null; \}/);
  assert.match(det, /if \(offen\.sp3d\) offen\.sp3d\.stufe\(\);/);
  assert.match(det, /if \(o\.sp3d\) o\.sp3d\.stelle\(lokal - auf\);/);
  assert.match(det, /if \(o\.art === 'speicher' && o\.sp3d\) o\.sp3d\.setze\(m\.szene\);/);
  const start = det.slice(det.indexOf('export function start(erlaubt)'), det.indexOf('function standbild('));
  assert.match(start, /if \(!erlaubt\) return;[\s\S]*drehSp = P\.get\('dreh'\);/);
  assert.equal((det.match(/drehSp\b/g) || []).length, 3);
  assert.match(det, /standbild: o\.gefroren \? SPM\.blickAus\(drehSp\) : null/);
  // die rechte Spalte wie bisher: Verlauf, „heute geladen/entladen“, Zellwerte 3 und 4; ohne Verlauf die Zeilen wie bisher
  const bau = det.slice(det.indexOf('BAU.speicher = (o, m, T) => {'), det.indexOf('function spLinks('));
  assert.match(bau, /verlauf\(o, m\.verlauf, \{ X: 572, Y: 160, W: 650, H: 338 \}\);\s*n\.push\(wert\(o, ebene, 572, y, m\.werte\.geladen, \{ schluessel: 'geladen' \}\)\);\s*n\.push\(wert\(o, ebene, 836, y, m\.werte\.entladen, \{ schluessel: 'entladen' \}\)\);/);
  assert.match(bau, /const lage4 = \[\[160, 'mitte', 210\], \[362, 'mitte', 180\], \[572, 'links'\], \[836, 'links'\]\];/);
  assert.match(bau, /const b = wert\(o, ebene, x, 680, m\.werte\[k\], \{ gr: 34, ausr, breite, schluessel: k \}\);/);
  assert.match(bau, /n\.push\(wert\(o, ebene, 640 \+ \(i - 1\.5\) \* 250, Z \? 540 : 560, m\.werte\[k\], \{ ausr: 'mitte', breite: 240, schluessel: k \}\)\);/);
  assert.match(bau, /n\.push\(wert\(o, ebene, 640 \+ \(i - 1\.5\) \* 250, 650, m\.werte\[k\], \{ gr: 34, ausr: 'mitte', breite: 240, schluessel: k \}\)\);/);
  assert.match(bau, /spLinks\(o, m, K, L, links\);/);
  assert.doesNotMatch(bau, /heldRing\(|bogen\(o/, 'Ring und Bogen nur noch als Rückfall in spLinks');
});

test('Lage: Szene und Zahlen der linken Spalte überdecken sich nicht, in allen Aufbauten; die Reihe unter der Szene steht auf der Höhe der rechten Spalte', async () => {
  const { RAHMEN, FLAECHE, kamera, bild, UMRISS } = await R();
  const det = ohneKommentare(lies('detail.mjs'));
  const json = (name) => JSON.parse(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});`).exec(det)[1].replace(/(\w+):/g, '"$1":').replace(/,\s*\}/g, '}'));
  const KA = json('SP_KASTEN'); const ZA = json('SP_ZAHLEN');
  assert.deepEqual(Object.keys(KA), ['mit', 'zellen', 'ohne']); assert.deepEqual(Object.keys(ZA), ['mit', 'zellen', 'ohne']);
  // Unterkante der Szene im Kasten (Ausgangslage) und des Rahmens (jeder Blick), in Bühnenpixeln
  let unten = 0; for (const p of UMRISS) unten = Math.max(unten, bild(kamera(0, 0).vp, p)[1]);
  for (const art of ['mit', 'zellen', 'ohne']) {
    const { x, q } = KA[art];
    const yb = (y) => FLAECHE.y + (y - FLAECHE.y) * q;
    if (art === 'ohne') nah(x + FLAECHE.b * q / 2, 640, 1, 'ohne Verlauf: in der Mitte, wo bisher der Ring stand');
    else assert.ok(x >= 0 && x + FLAECHE.b * q <= 540 + 0.5, `${art}: in der linken Spalte`);
    const z = ZA[art];
    if (art === 'ohne') {
      // ohne Verlauf: der Ladestand links neben der Szene (wie Netz und PV), die Zeilen darunter wie bisher (ab y 540)
      assert.ok(z.haupt[0] + 85 < x, 'links neben der Szene');
      assert.ok(yb(RAHMEN.y1) < 540, 'über der Zeile');
      continue;
    }
    const reihe = [z.haupt, z.inhalt, z.leistung];
    for (const [px, py] of reihe) assert.ok(py >= yb(RAHMEN.y1) + 4 && py >= yb(unten) + 10, `${art}: Zahlen unter der Szene (${py})`);
    // nebeneinander (Ladestand höchstens 160 px breit, Inhalt und Leistung wie bisher in Kästen zu 210 bzw. 180 px), links der rechten Spalte
    assert.ok(z.haupt[0] - 80 >= 0 && z.haupt[0] + 80 < z.inhalt[0] - 80 && z.inhalt[0] + 80 < z.leistung[0] - 80 && z.leistung[0] + 90 < 572, `${art}: nebeneinander`);
    // Inhalt und Leistung auf der Höhe von „heute geladen/entladen“ (584 mit, 636 ohne Zellen), der Ladestand mit derselben Grundlinie
    const y = art === 'zellen' ? 584 : 636;
    assert.equal(z.inhalt[1], y); assert.equal(z.leistung[1], y);
    nah(z.haupt[1] + 0.8 * 62, y + 0.8 * 44, 3, 'Grundlinie');
    if (art === 'zellen') { assert.deepEqual(z.zelleMin, [z.inhalt[0], 680]); assert.deepEqual(z.zelleMax, [z.leistung[0], 680]); }
  }
  assert.deepEqual(KA, { mit: { x: 0, q: 1 }, zellen: { x: 16, q: 0.94 }, ohne: { x: 410, q: 0.85 } });
});

// ---------- Gebackenes Licht (ao.bin je Ecke, Schattenbild der Scheibe)
test('Gebackenes Licht: ao.bin hat je Ecke der modell.bin ein Byte (Scheibe frei), Schattenbild 512 × 512 Graustufen, Lage wie ao.json; Stärken in Grenzen', async () => {
  const { MODELL: M, SCHATTEN: S } = await R();
  pruefeDaten({ name: 'speicher', M, S });
  const P = await import('../seite/speicher3d.mjs');
  assert.ok(P.AO_K > 0.2 && P.AO_K < 0.8 && P.SCHATTEN_K > 0.1 && P.SCHATTEN_K < 0.8 && P.SCHATTEN_AB >= 0.8 && P.SCHATTEN_AB < 1);
});

test('Gebackenes Licht: gezeichnet mit ao.bin und Schattenbild (Schein der Lampe ohne), ohne eines davon wie bisher (3D bleibt, nie der Ring)', async () => {
  await pruefeGebacken({ datei: 'speicher3d.mjs', name: 'speicher', extra: { szene: { stand: 0.62, fluss: 'entlaedt', staerke: 0.3 } }, mitSchatten: true, erwartet: (ao) => [ao] });
});

test('Quelltext: gebackenes Licht des Speichers – Verdeckung vor der Ladestandsanzeige; Dunkel unter dem Block aus dem Schattenbild, Lichtschatten im Glanz bleibt; Standbild wartet', () => {
  const w = ohneKommentare(lies('speicher3d.mjs'));
  assert.match(w, /if \(uGebacken > 0\.5\) c \*= mix\(\$\{AO_K\.toFixed\(3\)\}, 1\.0, vA\);\n  if \(s == 4 \|\| \(s == 3 && N0\.y < -0\.3\)\) \{/);
  assert.match(w, /if \(uGebacken > 0\.5\) c \*= mix\(\$\{SCHATTEN_K\.toFixed\(3\)\}, 1\.0, smoothstep\(\$\{SCHATTEN_AB\.toFixed\(3\)\}, 1\.0, texture2D\(uSchatten, vec2\(\(vP\.x - /);
  assert.match(w, /else \{\s*float k = kasten\(vP\.xy, vec2\(0\.0, 0\.1\), vec2\(0\.31, 0\.15\), 0\.03\);/);
  assert.match(w, /float schatten = \(1\.0 - smoothstep\(0\.12 \+ 0\.2 \* ts, 0\.34 \+ 0\.45 \* ts, us\)\)/);
  assert.match(w, /const GB = gebacken\('speicher', R\.MODELL\.bytes \/ R\.MODELL\.bytesJeEcke, true\);/);
  assert.match(w, /Promise\.all\(\[ladeModell\(\), GB\.lade\(win\)\]\)\.then\(\(\[b, g\]\) => starte\(b, g\), \(\) => ende\(\)\);/);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;\s*if \(!bereit\) \{ spaeter = t; return; \}/);
  assert.doesNotMatch(w, /generateMipmap/);
});
