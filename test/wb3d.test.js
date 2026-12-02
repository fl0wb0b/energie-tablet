'use strict';
// Ansicht „Wallbox“ in echtem 3D: Modell (Code = Paket modell.json = Binärdatei), Kamera, Grenzen und Einpassen, Bogen im
// Leuchtring, Lichtstücke auf dem Kabel, Zustand → Stecker und Leuchten, Ziehen, Rückfall ohne WebGL, Regeln im Quelltext.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'wallbox_modell.json'), 'utf8')); // unverändert aus paket3d/modell.json
const BIN = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'wallbox', 'modell.bin'));
const R = () => import('../seite/wb3dmodell.mjs');
const { pruefeGebacken, pruefeDaten } = require('./hilfen_3d.js');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('Modell: Zahlen im Code gleich modell.json (Stoffe, Ring, Kabel, Wallbox, Wand, Ziel, Kamera, Brennweite, Ecken, Bytes)', async () => {
  const { MODELL: M } = await R();
  assert.deepEqual([...M.stoffe], J.stoffe);
  assert.deepEqual([...M.ring.mitte], J.ring.mitte);
  assert.equal(M.ring.radius, J.ring.radius);
  assert.deepEqual([...M.ring.achse], J.ring.achse);
  assert.deepEqual(M.kabel.map((p) => [...p]), J.kabel);
  assert.deepEqual({ ...M.wallbox }, J.wallbox);
  assert.deepEqual({ ...M.wand, mitte: [...M.wand.mitte] }, J.wand);
  assert.deepEqual([...M.ziel], J.ziel);
  assert.deepEqual([...M.kamera], J.kamera);
  assert.equal(M.brennweite, J.brennweite);
  assert.equal(M.bytesJeEcke, J.format.bytes_je_ecke);
  assert.deepEqual(J.format.reihenfolge, ['fest', 'stecker']);
  assert.deepEqual({ ...M.ecken }, J.format.ecken);
  assert.equal(M.bytes, J.format.bytes);
  assert.equal(M.weg, '/bild/wallbox/modell.bin');
});

test('Modell: Binärdatei passt zur Beschreibung (Länge, Dreiecke, Stoffe je Teil, Normalen, Lage von Wand, Wallbox, Ring und Kabel)', async () => {
  const { MODELL: M, teileDesModells, ecke } = await R();
  assert.equal(BIN.length, 912660);
  assert.equal(BIN.length, (M.ecken.fest + M.ecken.stecker) * M.bytesJeEcke);
  assert.equal(M.ecken.fest % 3, 0); assert.equal(M.ecken.stecker % 3, 0);
  assert.deepEqual(teileDesModells(BIN.length), { fest: { erste: 0, anzahl: 80778 }, stecker: { erste: 80778, anzahl: 10488 } });
  assert.throws(() => teileDesModells(BIN.length - 10), /Modell/);
  const stoffe = { fest: new Set(), stecker: new Set() };
  const box = {}; let normFehler = 0;
  for (let i = 0; i < M.ecken.fest + M.ecken.stecker; i++) {
    const e = ecke(dv, i);
    const teil = i < M.ecken.fest ? 'fest' : 'stecker';
    stoffe[teil].add(e.s);
    const b = box[e.s] || (box[e.s] = { lo: [9, 9, 9], hi: [-9, -9, -9] });
    for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], e.p[k]); b.hi[k] = Math.max(b.hi[k], e.p[k]); }
    if (Math.abs(Math.hypot(...e.n) - 1) > 0.03) normFehler++;
  }
  const nr = (n) => M.stoffe.indexOf(n);
  assert.deepEqual([...stoffe.fest].sort(), ['blau', 'dunkel', 'ring', 'dose', 'gummi', 'wand'].map(nr).sort());
  assert.deepEqual([...stoffe.stecker].sort(), ['stecker', 'kabel'].map(nr).sort());
  assert.equal(normFehler, 0, 'Normalen haben Länge 1');
  // Wand: Mitte, Breite, Höhe, Tiefe wie beschrieben (±1 mm)
  const W = box[nr('wand')];
  for (let k = 0; k < 3; k++) nah((W.lo[k] + W.hi[k]) / 2, J.wand.mitte[k], 0.001, `Wand Mitte ${k}`);
  nah(W.hi[0] - W.lo[0], J.wand.breite, 0.001, 'Wand Breite'); nah(W.hi[2] - W.lo[2], J.wand.hoehe, 0.001, 'Wand Höhe'); nah(W.hi[1] - W.lo[1], J.wand.tiefe, 0.001, 'Wand Tiefe');
  // Wallbox (blau, dunkel, gummi) vor der Wand: Breite und Höhe wie beschrieben, Front nach −y
  const lo = [9, 9, 9]; const hi = [-9, -9, -9];
  for (const s of ['blau', 'dunkel', 'gummi']) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], box[nr(s)].lo[k]); hi[k] = Math.max(hi[k], box[nr(s)].hi[k]); }
  nah(hi[0] - lo[0], J.wallbox.breite, 0.002, 'Wallbox Breite'); nah(hi[2] - lo[2], J.wallbox.hoehe, 0.002, 'Wallbox Höhe');
  assert.ok(hi[1] <= W.lo[1] + 1e-9 && lo[1] < -0.05, 'vor der Wand, Front nach −y');
  // Ring: um seine Mitte, Radius wie beschrieben
  const RB = box[nr('ring')];
  nah((RB.lo[0] + RB.hi[0]) / 2, J.ring.mitte[0], 0.002, 'Ring x'); nah((RB.lo[2] + RB.hi[2]) / 2, J.ring.mitte[2], 0.002, 'Ring z');
  nah((RB.hi[0] - RB.lo[0]) / 2, J.ring.radius, 0.002, 'Ring Radius');
  // Kabel: jede Ecke liegt nah an der Mittellinie; weiter als 1 cm nur die Rippen der Tülle hinter ihrem Anfang (Lage 0, dort
  // leuchtet nichts)
  const { kabelLage, kabelPunkt } = await R();
  let weit = 0; let tuelle = 0;
  for (let i = M.ecken.fest; i < M.ecken.fest + M.ecken.stecker; i++) {
    const e = ecke(dv, i);
    if (e.s !== nr('kabel')) continue;
    const u = kabelLage(e.p); const d = abstand(e.p, kabelPunkt(u));
    if (d > 0.06 || (d > 0.01 && u > 0.01)) weit++;
    if (d > 0.01) tuelle++;
  }
  assert.equal(weit, 0, 'Ecken des Kabels weit von der Mittellinie');
  assert.ok(tuelle > 0 && tuelle < 3000, `Tülle ${tuelle}`);
});

test('Kamera: Ausgangslage aus modell.json, Wand ganz und mittig in der linken Spalte, Kabel läuft unten hinaus; Grenzen und Einpassen', async () => {
  const W = await R();
  const { kamera, bild, MODELL, HAUPT, FLAECHE, RAHMEN, UMRISS, ABSTAND, EL0, EL_MIN, EL_MAX, grenzeNick, HEIM, ZIEHFLAECHE } = W;
  assert.deepEqual({ ...FLAECHE }, { x: 0, y: 96, b: 540, h: 504 });
  assert.deepEqual({ ...ZIEHFLAECHE }, { x0: 0, x1: 540, y0: 96, y1: 600 });
  assert.ok(ZIEHFLAECHE.x1 < 572, 'die rechte Spalte (ab x 572) bleibt frei');
  const k0 = kamera(0, 0);
  assert.deepEqual([k0.s, k0.dx, k0.dy], [1, 0, 0]);
  nah(abstand(k0.auge, MODELL.kamera), 0, 1e-9, 'Auge wie im Probebild');
  const z = bild(k0.vp, MODELL.ziel); nah(z[0], HAUPT.x, 1e-3, 'Ziel x'); nah(z[1], HAUPT.y, 1e-3, 'Ziel y');
  // die Wand ganz im Bild und etwa mittig, mit Rand
  const W2 = MODELL.wand; const ecken = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) ecken.push(bild(k0.vp, [W2.mitte[0] + sx * W2.breite / 2, W2.mitte[1] + sy * W2.tiefe / 2, W2.mitte[2] + sz * W2.hoehe / 2]));
  const xs = ecken.map((p) => p[0]); const ys = ecken.map((p) => p[1]);
  assert.ok(Math.min(...xs) > FLAECHE.x + 30 && Math.max(...xs) < FLAECHE.x + FLAECHE.b - 30, `Wand x ${Math.min(...xs)} … ${Math.max(...xs)}`);
  assert.ok(Math.min(...ys) > FLAECHE.y + 20 && Math.max(...ys) < FLAECHE.y + FLAECHE.h - 20, `Wand y ${Math.min(...ys)} … ${Math.max(...ys)}`);
  nah((Math.min(...xs) + Math.max(...xs)) / 2, FLAECHE.x + FLAECHE.b / 2, 12, 'Wand mittig x');
  // Wallbox etwa so groß wie im Probebild: Höhe etwa 0,46 der Wandhöhe im Bild
  nah(HEIM.hoehe / (Math.max(...ys) - Math.min(...ys)), 0.46, 0.06, 'Verhältnis Wallbox/Wand');
  // das Kabel beginnt im Bild und endet unter der Fläche
  const k = MODELL.kabel;
  assert.ok(bild(k0.vp, k[0])[1] < FLAECHE.y + FLAECHE.h - 100);
  assert.ok(bild(k0.vp, k[k.length - 1])[1] > FLAECHE.y + FLAECHE.h + 50, 'Kabel läuft unten hinaus');
  // Grenzen der Höhe
  nah(grenzeNick(-5), EL_MIN - EL0, 1e-12, 'unten'); nah(grenzeNick(5), EL_MAX - EL0, 1e-12, 'oben');
  assert.ok(EL_MIN < 0 && EL_MAX < Math.PI / 2 && EL_MAX > 1.2);
  // ganz herum: nach 2π dieselbe Ansicht; Abstand bleibt; von hinten hinter der Wand
  const b = kamera(2 * Math.PI, 0); for (let i = 0; i < 16; i++) nah(k0.vp[i], b.vp[i], 1e-4, `vp ${i}`);
  assert.ok(kamera(Math.PI, 0).auge[1] > 2, 'von hinten');
  for (const [g, n] of [[Math.PI, 0], [0.8, 0.5], [-1.2, 1.1], [2, -0.3]]) nah(abstand(kamera(g, n).auge, MODELL.ziel), ABSTAND, 1e-9, 'Abstand');
  // bei jedem Blickwinkel bleibt der Umriss (Wand, Wallbox, Stecker) im Rahmen; stetig
  let kleinste = 1;
  for (let g = -Math.PI; g <= Math.PI + 1e-9; g += Math.PI / 12) {
    for (const el of [EL_MIN, 0, 0.4, 0.8, EL_MAX]) {
      const kk = kamera(g, el - EL0);
      kleinste = Math.min(kleinste, kk.s);
      for (const U of UMRISS) for (let i = 0; i < 8; i++) {
        const q = bild(kk.vp, [(i & 1 ? U.max : U.min)[0], (i & 2 ? U.max : U.min)[1], (i & 4 ? U.max : U.min)[2]]);
        assert.ok(q[0] >= RAHMEN.x0 - 0.01 && q[0] <= RAHMEN.x1 + 0.01 && q[1] >= RAHMEN.y0 - 0.01 && q[1] <= RAHMEN.y1 + 0.01, `${g.toFixed(2)}/${el}: ${q}`);
      }
    }
  }
  assert.ok(kleinste > 0.6, `kleinster Maßstab ${kleinste}`);
  for (let g = 0; g < 2 * Math.PI; g += 0.05) {
    const a = kamera(g, 0.2); const c = kamera(g + 0.01, 0.2);
    assert.ok(Math.abs(a.s - c.s) < 0.02 && Math.abs(a.dx - c.dx) < 6 && Math.abs(a.dy - c.dy) < 6, `Sprung bei ${g}`);
  }
  // alle Ecken von Wand, Wallbox und Stecker (ohne Kabel) liegen im Umriss
  const { ecke } = W; let aussen = 0;
  for (let i = 0; i < MODELL.ecken.fest + MODELL.ecken.stecker; i++) {
    const e = ecke(dv, i);
    if (e.s === MODELL.stoffe.indexOf('kabel')) continue;
    if (!UMRISS.some((U) => e.p.every((v, j) => v >= U.min[j] - 1e-9 && v <= U.max[j] + 1e-9))) aussen++;
  }
  assert.equal(aussen, 0, 'Ecken außerhalb des Umrisses');
  // die Wallbox im Bild: Mitte auf dem Ring, etwa 200 px hoch
  const m = bild(k0.vp, MODELL.ring.mitte); assert.deepEqual([...HEIM.mitte], m);
  assert.ok(HEIM.hoehe > 170 && HEIM.hoehe < 260, `Höhe ${HEIM.hoehe}`);
});

test('Bogen im Leuchtring: ein Viertel des Umfangs, im Uhrzeigersinn von vorn, eine Umdrehung in 1,6 s, Start wie im Symbol', async () => {
  const { bogenWinkel, ringWinkel, imBogen, BOGEN_S, BOGEN_ANTEIL, BOGEN_START, RING_X, RING_Y, MODELL } = await R();
  assert.equal(BOGEN_S, 1.6); assert.equal(BOGEN_ANTEIL, 0.25);
  // Ebene des Rings: von vorn gesehen x nach rechts, z nach oben
  [1, 0, 0].forEach((v, k) => nah(RING_X[k], v, 1e-12, `RING_X ${k}`)); [0, 0, 1].forEach((v, k) => nah(RING_Y[k], v, 1e-12, `RING_Y ${k}`));
  nah(bogenWinkel(0), BOGEN_START, 1e-12, 'Start');
  assert.ok(BOGEN_START > 0 && BOGEN_START < Math.PI / 4, 'rechts, etwas über der Mitte (wie WALLBOX.bogenStart im Symbol)');
  // Uhrzeigersinn von vorn: der Winkel nimmt ab
  const d = (a, b) => ((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  assert.ok(d(bogenWinkel(0.1), bogenWinkel(0)) < 0);
  nah(d(bogenWinkel(0.4), bogenWinkel(0)), -Math.PI / 2, 1e-9, 'Viertelumdrehung in 0,4 s');
  nah(d(bogenWinkel(1.6), bogenWinkel(0)), 0, 1e-9, 'eine Umdrehung in 1,6 s');
  // Punkte des Rings: hell im Bogen, dunkel gegenüber; Breite ein Viertel des Umfangs
  const M = MODELL.ring.mitte; const r = MODELL.ring.radius;
  const auf = (w) => [M[0] + r * Math.cos(w), M[1] - 0.005, M[2] + r * Math.sin(w)];
  for (const T of [0, 0.37, 1.1, 5.2]) {
    const w0 = bogenWinkel(T);
    nah(ringWinkel(auf(w0)), w0, 1e-9, 'Winkel um die Achse');
    assert.equal(imBogen(auf(w0), T), 1);
    assert.equal(imBogen(auf(w0 + Math.PI), T), 0);
    let hell = 0; const N = 720;
    for (let i = 0; i < N; i++) hell += imBogen(auf(i / N * 2 * Math.PI), T);
    nah(hell / N, BOGEN_ANTEIL, 0.01, `Anteil bei ${T}`);
  }
  // von hinten oder von der Seite: derselbe Winkel (Rechnung in der Welt, nicht im Bild)
  assert.equal(ringWinkel([M[0] + r, M[1] + 0.03, M[2]]), 0);
  // Shader: dieselben Zahlen
  const q = ohneKommentare(lies('wb3d.mjs'));
  assert.match(q, /uniform1f\(o\.uBogen, R\.bogenWinkel\(T\)\)/);
  assert.match(q, /atan\(dot\(d, uRingY\), dot\(d, uRingX\)\)/);
  assert.match(q, /PI \* \$\{R\.BOGEN_ANTEIL\.toFixed\(4\)\}/);
});

test('Lichtstücke: fünf gleichmäßig verteilt auf der Mittellinie des Kabels, vom Stecker nach unten, 2,5 s für die ganze Länge', async () => {
  const { lichtstuecke, stueckHell, stueckPhase, kabelPunkt, kabelLage, KABEL_LAENGE, STUECKE, STUECK_S, MODELL } = await R();
  assert.equal(STUECKE, 5); assert.equal(STUECK_S, 2.5);
  // Länge der Mittellinie
  let l = 0; for (let i = 1; i < MODELL.kabel.length; i++) l += abstand(MODELL.kabel[i], MODELL.kabel[i - 1]);
  nah(KABEL_LAENGE, l, 1e-12, 'Länge');
  // Punkte auf der Linie: Anfang am Stecker, Ende unten; kabelLage kehrt kabelPunkt um
  assert.deepEqual(kabelPunkt(0), [...MODELL.kabel[0]]);
  for (let k = 0; k < 3; k++) nah(kabelPunkt(1)[k], MODELL.kabel[MODELL.kabel.length - 1][k], 1e-12, 'Ende');
  for (const u of [0, 0.13, 0.5, 0.77, 1]) nah(kabelLage(kabelPunkt(u)), u, 1e-9, `u ${u}`);
  for (let u = 0.05; u < 1; u += 0.1) assert.ok(kabelPunkt(u + 0.05)[2] < kabelPunkt(u)[2], 'nach unten');
  // gleichmäßig verteilt, wandern nach unten, nach 2,5 s wieder an derselben Stelle
  for (const T of [0, 0.3, 1.7, 9.9]) {
    const s = lichtstuecke(T);
    assert.equal(s.length, 5);
    for (let i = 1; i < 5; i++) nah(s[i] - s[i - 1], 0.2, 1e-9, 'Abstand');
    for (const u of s) { nah(stueckHell(u, T), 1, 1e-9, 'Mitte hell'); nah(stueckHell((u + 0.1) % 1, T), 0, 1e-9, 'dazwischen dunkel'); }
  }
  nah(stueckPhase(0.5) - stueckPhase(0), 0.2, 1e-9, 'in 0,5 s ein Fünftel der Länge');
  nah(stueckPhase(2.5), 0, 1e-9, 'nach 2,5 s ganz durch');
  assert.ok(stueckHell(0.04, 0.1) > 0.9 && stueckHell(0.04, 0.35) < 0.1 && stueckHell(0.14, 0.35) > 0.9, 'Stück von u 0,04 nach 0,14 gewandert');
  // Shader: dieselben Zahlen; die Lage jeder Ecke des Kabels wird beim Laden aus der Mittellinie gerechnet
  const q = ohneKommentare(lies('wb3d.mjs'));
  assert.match(q, /uniform1f\(o\.uPhase, R\.stueckPhase\(T\)\)/);
  assert.match(q, /R\.kabelLage\(R\.ecke\(dv, i\)\.p\)/);
});

test('Lage auf dem Kabel je Ecke und Schein-Teilmengen (vorbereiten): nur Kabel-Ecken haben eine Lage, Ring und Kabel vollständig', async () => {
  const W = await import('../seite/wb3d.mjs');
  const { MODELL } = await R();
  const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length);
  const v = W.vorbereiten(buf);
  const kabel = MODELL.stoffe.indexOf('kabel'); const ring = MODELL.stoffe.indexOf('ring');
  let nKabel = 0; let nRing = 0;
  for (let i = 0; i < v.lage.length; i++) {
    const s = dv.getUint8(i * 10 + 9);
    if (s === kabel) { nKabel++; assert.ok(v.lage[i] >= 0 && v.lage[i] <= 1); } else assert.equal(v.lage[i], -1);
    if (s === ring) nRing++;
  }
  assert.equal(v.kabel.anzahl, nKabel); assert.equal(v.ring.anzahl, nRing);
  assert.equal(v.kabel.daten.length, 10 * nKabel);
  // Schein: ein Quadrat (zwei Dreiecke) in der Ringebene, vor dem Ring
  assert.equal(v.schein.anzahl, 6);
  const sd = new DataView(v.schein.daten.buffer);
  for (let i = 0; i < 6; i++) { assert.equal(sd.getUint8(i * 10 + 9), W.SCHEIN); assert.ok(sd.getInt16(i * 10 + 2, true) / 1000 < MODELL.ring.mitte[1]); }
});

test('Zustand → Stecker, Kabel und Leuchten: aus ohne Stecker und dunkel, angesteckt ruhig grün, lädt mit Bogen und Lichtstücken', async () => {
  const { zustand } = await R();
  assert.deepEqual({ ...zustand('frei') }, { zustand: 'frei', stecker: false, leuchtet: false, laedt: false });
  assert.deepEqual({ ...zustand('angesteckt') }, { zustand: 'angesteckt', stecker: true, leuchtet: true, laedt: false });
  assert.deepEqual({ ...zustand('lädt') }, { zustand: 'lädt', stecker: true, leuchtet: true, laedt: true });
  for (const x of [undefined, null, '', 'unsinn', 'laedt']) assert.equal(zustand(x).zustand, 'frei');
  // gezeichnet: Stecker und Kabel nur mit Z.stecker, Leuchten und Schein nur mit Z.leuchtet, Bogen und Lichtstücke nur mit Z.laedt
  const q = ohneKommentare(lies('wb3d.mjs'));
  assert.match(q, /if \(Z\.stecker\) teil\(st\.b, st\.bL, ba, t\.stecker\.erste, t\.stecker\.anzahl\);/);
  assert.match(q, /gl\.uniform1f\(o\.uLeucht, Z\.leuchtet \? 1 : 0\);/);
  assert.match(q, /gl\.uniform1f\(o\.uLaedt, Z\.laedt \? 1 : 0\);/);
  assert.match(q, /if \(Z\.leuchtet\) \{/);
  // Detailansicht gibt m.ring.leuchtring weiter (aus wallboxZustand in detailmodell.mjs)
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /leuchtring: m\.ring\.leuchtring/);
  assert.match(ohneKommentare(fs.readFileSync(path.join(__dirname, '..', 'seite', 'detailmodell.mjs'), 'utf8')), /leuchtring: wallboxZustand\(stand\)/);
});

test('Ziehen, Nachlauf und Rückkehr nach 4 s wie im WP-Tab; Zeichenfläche höchstens Faktor 2; Blickwinkel aus &dreh= in Grenzen', async () => {
  const { beginne, ziehe, lasse, lauf, ruhelage, inBewegung, rueckkehrAb, daheim, RUECK_MS, EL_MAX, EL_MIN, EL0, pufferMass, blickAus, GIER_JE_PX } = await R();
  const WP = await import('../seite/wp3dmodell.mjs');
  assert.equal(RUECK_MS, 4000); assert.equal(GIER_JE_PX, WP.GIER_JE_PX);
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
  // senkrecht begrenzt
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
  nah(blickAus('0,180').nick, EL_MAX - EL0, 1e-12, 'begrenzt');
  for (const x of [null, '', '90', 'a,b', '90;30', '1e3,2', '90,30,1']) assert.deepEqual(blickAus(x), { gier: 0, nick: 0 }, String(x));
});

// Wegwerf-DOM: nur, was erzeuge() bis zur Entscheidung braucht
function wegwerfDom(canvas) {
  const hoerer = () => ({ addEventListener() {}, removeEventListener() {} });
  return { doc: { createElement: () => canvas, hidden: false }, win: { requestAnimationFrame() { throw new Error('keine Schleife erwartet'); }, cancelAnimationFrame() {}, performance: { now: () => 0 }, devicePixelRatio: 1 }, box: hoerer(), ebene: hoerer() };
}
const auftrag = (dom, z) => ({ ...dom, leuchtring: 'lädt', stufe: () => 'voll', darf: () => true, massstab: () => 1, punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null,
  rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; } });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, detail.mjs zeigt dann den großen Ring wie bisher', async () => {
  const W = await import('../seite/wb3d.mjs');
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) {
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(W.erzeuge(auftrag(wegwerfDom(cv), z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
  }
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /o\.wb3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(det, /catch \(e\) \{ console\.error\('Wallbox 3D:', e\); w = null; \}/);
  // der Ring wie bisher (gleicher Aufruf wie vor der 3D-Ansicht), die Zahlen dann an ihren bisherigen Plätzen
  assert.match(det, /heldRing\(o, 'wall', K, MIT\.cx, MIT\.cy, MIT\.R, m\.ring, \{ dy: -40, f: 0\.62, q: 1\.84 \}, false\)/);
  assert.match(det, /ring: \{ haupt: \[MIT\.cx, MIT\.cy \+ 46\], heute: \[MIT\.cx, 636\] \}/);
});

test('Rückfall, wenn das Modell nicht geladen werden kann: der Ring bleibt, kein Fehlerdialog, Kontext frei', async () => {
  const W = await import('../seite/wb3d.mjs');
  const vorher = globalThis.fetch;
  let verloren = 0;
  const gl = { isContextLost: () => false, getExtension: () => ({ loseContext() { verloren++; } }), deleteBuffer() {}, deleteProgram() {} };
  const cv = { getContext: () => gl, addEventListener() {}, removeEventListener() {}, parentNode: null, width: 300, height: 150, style: {} };
  globalThis.fetch = () => Promise.resolve({ ok: false });
  try {
    const z = { rueckfall: 0, weg: 0 };
    const w = W.erzeuge(auftrag(wegwerfDom(cv), z));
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

test('Quelltext: WebGL von Hand; Bildschleife nur in wb3d.mjs und nur beim Laden in „voll“; Ziehen nur links; Ansicht räumt 3D auf; WP-Tab unverändert eingebunden', () => {
  const w = ohneKommentare(lies('wb3d.mjs'));
  const r = ohneKommentare(lies('wb3dmodell.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wb3dmodell.mjs', './wp3d.mjs']);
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
  // läuft selbst nur beim Laden in Stufe „voll“; sonst steht der Bogen an seinem Start (Zeit 0)
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && Z\.laedt && a\.stufe\(\) === 'voll';/);
  assert.match(w, /zeichne\(selbst \? tLauf : 0\)/);
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  // Ziehen nur in ZIEHFLAECHE (linke Spalte), Finger am Kasten gefangen; die Fläche nimmt keine Berührung an
  assert.match(w, /const F = R\.ZIEHFLAECHE;\s*if \(p\.x < F\.x0 \|\| p\.x > F\.x1 \|\| p\.y < F\.y0 \|\| p\.y > F\.y1\) return;/);
  assert.match(w, /a\.box\.setPointerCapture\(e\.pointerId\)/);
  assert.match(w, /pointerEvents: 'none'/);
  // detail.mjs: Schließen, Ruhen und Neubau beenden das 3D, Stufe und Standbild gehen weiter; &dreh= nur nach der Prüfung auf eine Vorlage
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.wb3d\) \{ o\.wb3d\.ende\(\); o\.wb3d = null; \}/);
  assert.match(det, /function baueAnsicht\(o, m, T\) \{[^}]*\}[^\n]*\n\s*if \(o\.wb3d\) \{ o\.wb3dLage = o\.wb3d\.lage\(\); o\.wb3d\.ende\(\); o\.wb3d = null; \}/);
  assert.match(det, /if \(offen\.wb3d\) offen\.wb3d\.stufe\(\);/);
  assert.match(det, /if \(o\.wb3d\) o\.wb3d\.stelle\(lokal - auf\);/);
  const start = det.slice(det.indexOf('export function start(erlaubt)'), det.indexOf('function standbild('));
  assert.match(start, /if \(!erlaubt\) return;[\s\S]*drehWb = P\.get\('dreh'\);/);
  assert.equal((det.match(/drehWb/g) || []).length, 3);
  assert.match(det, /standbild: o\.gefroren \? WBM\.blickAus\(drehWb\) : null/);
  // die rechte Spalte der Wallbox-Ansicht beginnt weiter bei x 572
  assert.match(det, /const X = 572; const Y0 = 112; const Hges = 600;/);
  // der WP-Tab: einzige Änderung ist das Teilen von programm()
  assert.match(ohneKommentare(lies('wp3d.mjs')), /export function programm\(gl, vs, fs\) \{/);
});

// ---------- Gebackenes Licht (ao.bin je Ecke, Schattenbild der Wand)
test('Gebackenes Licht: ao.bin hat je Ecke der modell.bin ein Byte (Wand frei), Schattenbild der Wand 512 × 512 Graustufen, Lage wie ao.json; Stärken in Grenzen', async () => {
  const { MODELL: M, SCHATTEN: S } = await R();
  pruefeDaten({ name: 'wallbox', M, S });
  const W = await import('../seite/wb3d.mjs');
  assert.ok(W.AO_K > 0.2 && W.AO_K < 0.8 && W.SCHATTEN_K > 0.1 && W.SCHATTEN_K < 0.8 && W.SCHATTEN_AB >= 0.8 && W.SCHATTEN_AB < 1);
});

test('Gebackenes Licht: mit ao.bin und Schattenbild gezeichnet (Stecker und Schein-Teilmengen richtig), ohne eines davon wie bisher (3D bleibt, nie der Ring)', async () => {
  await pruefeGebacken({ datei: 'wb3d.mjs', name: 'wallbox', extra: { leuchtring: 'lädt' }, mitSchatten: true, erwartet: (ao) => [ao] });
});

test('Quelltext: gebackenes Licht der Wallbox – Verdeckung vor dem Leuchten, Wand aus dem Schattenbild, sonst das abgerundete Rechteck; Standbild wartet', () => {
  const w = ohneKommentare(lies('wb3d.mjs'));
  assert.match(w, /if \(uGebacken > 0\.5\) c \*= mix\(\$\{AO_K\.toFixed\(3\)\}, 1\.0, vA\);\n  if \(uLeucht > 0\.5 && s != 2\)/);
  assert.match(w, /if \(s == 7 && vP\.y < 0\.09\) \{\s*if \(uGebacken > 0\.5\) c \*= mix\(\$\{SCHATTEN_K\.toFixed\(3\)\}, 1\.0, smoothstep\(\$\{SCHATTEN_AB\.toFixed\(3\)\}, 1\.0, texture2D\(uSchatten, vec2\(\(vP\.x - /);
  assert.match(w, /else \{ vec2 q = abs\(vec2\(vP\.x - 0\.018, vP\.z - 0\.178\)\) - vec2\(0\.115, 0\.165\);/);
  assert.match(w, /const GB = gebacken\('wallbox', R\.MODELL\.bytes \/ R\.MODELL\.bytesJeEcke, true\);/);
  assert.match(w, /Promise\.all\(\[ladeModell\(\), GB\.lade\(win\)\]\)\.then\(\(\[b, g\]\) => starte\(b, g\), \(\) => ende\(\)\);/);
  assert.match(w, /GB\.sofort\(doc, a\.box, /);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;\s*if \(!bereit\) \{ spaeter = t; return; \}/);
  assert.doesNotMatch(w, /generateMipmap/);
});
