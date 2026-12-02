'use strict';
// Ansicht „Wärmepumpe“ in echtem 3D: Modell (Code = Paket modell.json = Binärdatei), Kamera und Ausgangslage (deckt sich mit
// dem früheren gerenderten Bild), Gieren/Neigen mit Grenzen, Nachlauf und Rückkehr, Lüfter, Lichtpunkte, Rückfall ohne WebGL,
// Regeln im Quelltext.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'wp_modell.json'), 'utf8')); // unverändert aus paket3d/modell.json
const BIN = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'wp', 'modell.bin'));
const R = () => import('../seite/wp3dmodell.mjs');
const { pruefeGebacken, pruefeDaten } = require('./hilfen_3d.js');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
// Bildpixel des 1800er Bildes → Entwurfsfläche (Bild bei x 40, y 172, Breite 1200)
const ausBild = (p) => [40 + p[0] * 2 / 3, 172 + p[1] * 2 / 3];

test('Modell: Zahlen im Code gleich modell.json (Stoffe, Achse, Anker, Ziel, Kamera, Brennweite, Ecken, Bytes)', async () => {
  const { MODELL: M } = await R();
  assert.deepEqual([...M.stoffe], J.stoffe);
  for (let i = 0; i < 3; i++) nah(M.achse[i], J.achse[i], 1e-9, `achse ${i}`);
  assert.deepEqual(Object.keys(M.anker).sort(), Object.keys(J.anker).sort());
  for (const k in J.anker) assert.deepEqual([...M.anker[k]], J.anker[k], k);
  assert.deepEqual([...M.ziel], J.ziel);
  assert.deepEqual([...M.kamera], J.kamera);
  assert.equal(M.brennweite, J.brennweite);
  assert.equal(M.bytesJeEcke, J.format.bytes_je_ecke);
  assert.deepEqual(J.format.reihenfolge, ['fest', 'luefter']);
  assert.deepEqual({ ...M.ecken }, J.format.ecken);
  assert.equal(M.ecken.fest, 3 * J.dreiecke.fest);
  assert.equal(M.ecken.luefter, 3 * J.dreiecke.luefter);
  assert.equal(M.bytes, J.format.bytes);
  assert.equal(M.weg, '/bild/wp/modell.bin');
});

test('Modell: Binärdatei passt zur Beschreibung (Länge, Stoffnummern 0–7, Grenzen, Normalen, Lüfter nur Flügel um die Achse)', async () => {
  const { MODELL: M, teileDesModells, ecke } = await R();
  assert.equal(BIN.length, J.format.bytes);
  assert.equal(BIN.length, (M.ecken.fest + M.ecken.luefter) * M.bytesJeEcke);
  const t = teileDesModells(BIN.length);
  assert.deepEqual(t, { fest: { erste: 0, anzahl: 17868 }, luefter: { erste: 17868, anzahl: 9012 } });
  assert.throws(() => teileDesModells(BIN.length - 10), /Modell/);
  const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
  const stoffe = new Set(); const lo = [9, 9, 9]; const hi = [-9, -9, -9];
  let normFehler = 0; const luefterStoffe = new Set(); let luefterRadius = 0;
  for (let i = 0; i < M.ecken.fest + M.ecken.luefter; i++) {
    const e = ecke(dv, i);
    assert.ok(Number.isInteger(e.s) && e.s >= 0 && e.s <= 7, `Stoff ${e.s} bei Ecke ${i}`);
    stoffe.add(e.s);
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], e.p[k]); hi[k] = Math.max(hi[k], e.p[k]); }
    if (Math.abs(Math.hypot(...e.n) - 1) > 0.03) normFehler++;
    if (i >= M.ecken.fest) {
      luefterStoffe.add(e.s);
      luefterRadius = Math.max(luefterRadius, Math.hypot(e.p[0] - M.achse[0], e.p[2] - M.achse[2]));
    }
  }
  assert.deepEqual([...stoffe].sort(), [0, 1, 2, 3, 4, 5, 6, 7], 'alle acht Stoffe kommen vor');
  assert.deepEqual([...luefterStoffe], [M.stoffe.indexOf('fluegel')], 'der Lüfter besteht aus Flügeln');
  assert.ok(luefterRadius < 0.3, `Lüfter reicht ${luefterRadius} m um die Achse`);
  assert.equal(normFehler, 0, 'Normalen haben Länge 1');
  // Welt in Metern, z nach oben: vom Gerät (x um 0) bis zum Heizkörper (x bis 3,48), Boden bei z 0
  assert.ok(lo[0] > -0.6 && hi[0] < 3.6, `x ${lo[0]} … ${hi[0]}`);
  assert.ok(lo[1] > -0.3 && hi[1] < 0.3, `y ${lo[1]} … ${hi[1]}`);
  assert.equal(lo[2], 0); assert.ok(hi[2] < 1.1, `z bis ${hi[2]}`);
  // Anker liegen auf den leuchtenden Rohren: Vorlauf (Stoff 6) oben, Rücklauf (Stoff 7) unten
  for (const [s, z] of [[6, J.anker.vor_von[2]], [7, J.anker.rue_von[2]]]) {
    let zl = 9; let zh = -9; let xl = 9; let xh = -9;
    for (let i = 0; i < M.ecken.fest; i++) { const e = ecke(dv, i); if (e.s === s) { zl = Math.min(zl, e.p[2]); zh = Math.max(zh, e.p[2]); xl = Math.min(xl, e.p[0]); xh = Math.max(xh, e.p[0]); } }
    nah((zl + zh) / 2, z, 0.002, `Mitte des Rohrs ${s}`);
    nah(xl, J.anker.vor_von[0], 0.03, `Anfang des Rohrs ${s}`);
    nah(xh, J.anker.vor_bis[0], 0.01, `Ende des Rohrs ${s}`);
  }
});

test('Ausgangslage deckt sich mit dem früheren Bild: die Rohre liegen, wo sie im Bild lagen (±3 px), Lüfter in seinem Feld', async () => {
  const { HEIM, kamera, bild, BILD, HAUPT, F_PX, MODELL } = await R();
  const { WP_ANLAGE: WA } = await import('../seite/detailmodell.mjs');
  assert.deepEqual({ x: BILD.x, y: BILD.y, b: BILD.breite }, { x: WA.lage.x, y: WA.lage.y, b: WA.lage.breite });
  nah(BILD.hoehe, WA.bild.hoehe * 2 / 3, 1e-9, 'Höhe');
  nah(HAUPT.x, 640, 1e-9, 'Hauptpunkt x'); nah(HAUPT.y, 172 + 620 / 3, 1e-9, 'Hauptpunkt y');
  nah(F_PX, 1200 * 70 / 36, 1e-9, 'Brennweite in Pixeln');
  // Das Ziel liegt auf dem Hauptpunkt
  const z = bild(kamera(0, 0).vp, MODELL.ziel);
  nah(z[0], HAUPT.x, 1e-3, 'Ziel x'); nah(z[1], HAUPT.y, 1e-3, 'Ziel y');
  // Rohre: die im Bild gemessenen Enden des leuchtenden Teils (513|202 … 1335|212, 517|390,5 … 1332|402,5) liegen auf der
  // Linie zwischen den projizierten Ankern (±3 px) und innerhalb der Anker; die Anker sind die Rohrenden an den Anschlüssen
  for (const [k, a, b] of [['vorlauf', 'vor_von', 'vor_bis'], ['ruecklauf', 'rue_von', 'rue_bis']]) {
    const A = HEIM[a]; const B = HEIM[b];
    for (const q of [WA[k].von, WA[k].bis]) {
      const p = ausBild(q);
      const u = ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / ((B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2);
      const nx = A[0] + u * (B[0] - A[0]); const ny = A[1] + u * (B[1] - A[1]);
      assert.ok(Math.hypot(p[0] - nx, p[1] - ny) <= 3, `${k} ${q}: ${Math.hypot(p[0] - nx, p[1] - ny).toFixed(2)} px neben dem Rohr`);
      assert.ok(u > 0 && u < 1, `${k} ${q} liegt zwischen den Ankern (u ${u.toFixed(3)})`);
    }
    // Höhe der Enden im Bild ±3 px
    nah(A[1], ausBild(WA[k].von)[1], 3, `${k} links Höhe`);
    nah(B[1], ausBild(WA[k].bis)[1], 3, `${k} rechts Höhe`);
    // die Enden der Anker reichen höchstens 16 px (Entwurf) über den leuchtenden Teil hinaus (Anschlussstücke)
    assert.ok(ausBild(WA[k].von)[0] - A[0] >= 0 && ausBild(WA[k].von)[0] - A[0] <= 16, `${k} links ${A[0]}`);
    assert.ok(B[0] - ausBild(WA[k].bis)[0] >= 0 && B[0] - ausBild(WA[k].bis)[0] <= 16, `${k} rechts ${B[0]}`);
  }
  // Achse des Lüfters in der Mitte des Lüfterfelds des Bildes (Fenster des Bildblatts, nicht genau um die Achse gelegt: ±6 px)
  const L = WA.luefter;
  const m = bild(kamera(0, 0).vp, MODELL.achse);
  const soll = ausBild([L.x + L.breite / 2, L.y + L.hoehe / 2]);
  nah(m[0], soll[0], 6, 'Lüfter x'); nah(m[1], soll[1], 6, 'Lüfter y');
  // Fuß des Geräts unter der Stromzeile, Fuß des Heizkörpers über „Heizstab …“ (Text bei x 1060)
  assert.ok(HEIM.geraet[0] > 200 && HEIM.geraet[0] < 300 && HEIM.geraet[1] > 480 && HEIM.geraet[1] < 560, `Gerät ${HEIM.geraet}`);
  nah(HEIM.hk[0], 1060, 10, 'Heizkörper x');
});

test('Gieren frei ganz herum, Neigen von knapp unter der Waagrechten bis fast senkrecht; Ziel bleibt auf dem (verschobenen) Hauptpunkt', async () => {
  const { kamera, bild, grenzeNick, EL0, EL_MIN, EL_MAX, MODELL, HAUPT, ABSTAND, ziehe, beginne, ruhelage, GIER_JE_PX, NICK_JE_PX } = await R();
  assert.ok(EL_MIN < 0 && EL_MIN > -0.1, 'knapp unter der Waagrechten');
  assert.ok(EL_MAX > 1.3 && EL_MAX < Math.PI / 2, 'fast senkrecht von oben');
  nah(grenzeNick(-5), EL_MIN - EL0, 1e-12, 'untere Grenze');
  nah(grenzeNick(5), EL_MAX - EL0, 1e-12, 'obere Grenze');
  assert.equal(grenzeNick(0.3), 0.3);
  // ganz herum: nach 2π dieselbe Ansicht
  const a = kamera(0, 0); const b = kamera(2 * Math.PI, 0);
  for (let i = 0; i < 16; i++) nah(a.vp[i], b.vp[i], 1e-4, `vp ${i}`);
  // halb herum: von hinten (Kamera hinter dem Gerät, y > 0); das Ziel liegt auf dem Hauptpunkt, verschoben wie eingepasst
  for (const [g, n] of [[Math.PI, 0], [0.8, 0.5], [-1.2, 1.1], [2, -0.3]]) {
    const k = kamera(g, n);
    const z = bild(k.vp, MODELL.ziel);
    nah(z[0], HAUPT.x + k.dx, 1e-3, `Ziel x bei ${g},${n}`); nah(z[1], HAUPT.y + k.dy, 1e-3, `Ziel y bei ${g},${n}`);
    nah(Math.hypot(k.auge[0] - MODELL.ziel[0], k.auge[1] - MODELL.ziel[1], k.auge[2] - MODELL.ziel[2]), ABSTAND, 1e-9, 'Abstand bleibt');
  }
  assert.ok(kamera(Math.PI, 0).auge[1] > 8, 'von hinten');
  const oben = kamera(0, 99).auge; const el = Math.asin((oben[2] - MODELL.ziel[2]) / ABSTAND);
  nah(el, EL_MAX, 1e-9, 'von oben, höchstens EL_MAX');
  const unten = kamera(0, -99).auge; nah(Math.asin((unten[2] - MODELL.ziel[2]) / ABSTAND), EL_MIN, 1e-9, 'unten höchstens EL_MIN');
  // Ziehen: waagrecht ohne Grenze, senkrecht begrenzt
  let l = beginne(ruhelage(), 0);
  for (let i = 1; i <= 100; i++) l = ziehe(l, -20, 0, 0.016, i * 16);
  nah(l.gier, 100 * 20 * GIER_JE_PX, 1e-9, 'Gieren summiert sich über 2π hinaus');
  assert.ok(l.gier > 2 * Math.PI);
  for (let i = 1; i <= 200; i++) l = ziehe(l, 0, 30, 0.016, 2000 + i * 16);
  nah(l.nick, EL_MAX - EL0, 1e-9, 'Neigen nach oben begrenzt');
  for (let i = 1; i <= 400; i++) l = ziehe(l, 0, -30, 0.016, 6000 + i * 16);
  nah(l.nick, EL_MIN - EL0, 1e-9, 'Neigen nach unten begrenzt');
  assert.ok(NICK_JE_PX > 0 && GIER_JE_PX > 0);
});

test('Einpassen: die Anlage bleibt bei jedem Blickwinkel ganz im Rahmen (verschoben, nötigenfalls verkleinert); Ausgangslage unverändert', async () => {
  const { kamera, bild, UMRISS, RAHMEN, MODELL, teileDesModells, ecke, EL_MIN, EL_MAX, EL0 } = await R();
  const k0 = kamera(0, 0);
  assert.deepEqual([k0.s, k0.dx, k0.dy], [1, 0, 0]);
  // alle Ecken des Modells liegen in den Quadern des Umrisses
  const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
  const t = teileDesModells(BIN.length);
  let aussen = 0;
  for (let i = 0; i < t.fest.anzahl + t.luefter.anzahl; i++) {
    const p = ecke(dv, i).p;
    if (!UMRISS.some((U) => p.every((v, j) => v >= U.min[j] - 1e-9 && v <= U.max[j] + 1e-9))) aussen++;
  }
  assert.equal(aussen, 0, 'Ecken außerhalb des Umrisses');
  let kleinste = 1;
  for (let g = -Math.PI; g <= Math.PI + 1e-9; g += Math.PI / 12) {
    for (const el of [EL_MIN, 0, 0.3, 0.7, 1.0, EL_MAX]) {
      const k = kamera(g, el - EL0);
      assert.ok(k.s > 0 && k.s <= 1);
      kleinste = Math.min(kleinste, k.s);
      for (const U of UMRISS) for (let i = 0; i < 8; i++) {
        const q = bild(k.vp, [(i & 1 ? U.max : U.min)[0], (i & 2 ? U.max : U.min)[1], (i & 4 ? U.max : U.min)[2]]);
        assert.ok(q[0] >= RAHMEN.x0 - 0.01 && q[0] <= RAHMEN.x1 + 0.01 && q[1] >= RAHMEN.y0 - 0.01 && q[1] <= RAHMEN.y1 + 0.01, `${g.toFixed(2)}/${el}: ${q}`);
      }
    }
  }
  assert.ok(kleinste > 0.35, `kleinster Maßstab ${kleinste}`);
  // stetig: kleine Drehung, kleine Änderung
  for (let g = 0; g < 2 * Math.PI; g += 0.05) {
    const a = kamera(g, 0.2); const b = kamera(g + 0.01, 0.2);
    assert.ok(Math.abs(a.s - b.s) < 0.02 && Math.abs(a.dx - b.dx) < 6 && Math.abs(a.dy - b.dy) < 6, `Sprung bei ${g}`);
  }
  assert.ok(MODELL.ziel);
});

test('Texte bleiben lesbar: im Rahmen zwischen Kopf und unterer Reihe, Vorlauf und Rücklauf nie enger als TEXT_ABSTAND', async () => {
  const { kamera, anker, textVersatz, TEXTBLOECKE, TEXTRAHMEN, TEXT_ABSTAND, EL0, EL_MIN, EL_MAX } = await R();
  assert.deepEqual(textVersatz(anker(kamera(0, 0).vp)), { tv: [0, 0], tr: [0, 0], tm: [0, 0], ts: [0, 0], hk: [0, 0] });
  for (let g = -Math.PI; g <= Math.PI + 1e-9; g += Math.PI / 16) {
    for (const el of [EL_MIN, 0.2, 0.6, 1.0, EL_MAX]) {
      const v = textVersatz(anker(kamera(g, el - EL0).vp));
      for (const k in TEXTBLOECKE) {
        const b = TEXTBLOECKE[k]; const d = v[k];
        assert.ok(b[0] + d[0] >= TEXTRAHMEN.x0 - 1e-6 && b[2] + d[0] <= TEXTRAHMEN.x1 + 1e-6 && b[1] + d[1] >= TEXTRAHMEN.y0 - 1e-6 && b[3] + d[1] <= TEXTRAHMEN.y1 + 1e-6, `${k} bei ${g.toFixed(2)}/${el}`);
      }
      assert.ok((TEXTBLOECKE.tr[1] + v.tr[1]) - (TEXTBLOECKE.tv[1] + v.tv[1]) >= TEXT_ABSTAND - 1e-6, `Abstand bei ${g.toFixed(2)}/${el}`);
    }
  }
});

test('Nachlauf und Rückkehr: nach dem Loslassen läuft es aus, nach 4 s ohne Berührung weich zurück in die Ausgangslage', async () => {
  const { beginne, ziehe, lasse, lauf, ruhelage, inBewegung, rueckkehrAb, daheim, RUECK_MS } = await R();
  assert.equal(RUECK_MS, 4000);
  let l = beginne(ruhelage(), 1000);
  for (let i = 1; i <= 10; i++) l = ziehe(l, -15, 4, 0.016, 1000 + i * 16);
  const g0 = l.gier; const t0 = 1160;
  l = lasse(l, t0);
  assert.ok(l.vg > 0, 'Nachlauf nach links gezogen: Gieren wächst');
  assert.ok(inBewegung(l, t0));
  // Nachlauf: es dreht weiter, aber gedämpft; nach gut 1 s steht es
  let t = t0;
  for (let i = 0; i < 90; i++) { t += 16; l = lauf(l, 0.016, t); }
  assert.ok(l.gier > g0, 'weitergedreht');
  assert.equal(l.vg, 0); assert.equal(l.vn, 0);
  const stand = { ...l };
  assert.equal(inBewegung(l, t), false, 'kein Bild nötig, solange gewartet wird');
  assert.equal(rueckkehrAb(l), t0 + 4000);
  // bis 4 s nach dem Loslassen bleibt es stehen
  l = lauf(l, 0.016, t0 + 3990);
  assert.equal(l.gier, stand.gier); assert.equal(l.nick, stand.nick);
  // danach weich zurück (erst ein Teil, dann ganz)
  t = t0 + 4000;
  l = lauf(l, 0.016, t);
  assert.ok(l.gier < stand.gier && l.gier > 0, 'erster Schritt zurück, weich');
  assert.ok(inBewegung(l, t));
  for (let i = 0; i < 300 && !daheim(l); i++) { t += 16; l = lauf(l, 0.016, t); }
  assert.ok(daheim(l), 'zurück in der Ausgangslage');
  assert.ok(t - (t0 + 4000) < 3000, `Rückkehr in ${t - t0 - 4000} ms`);
  assert.equal(inBewegung(l, t), false); assert.equal(rueckkehrAb(l), null);
  // fast ganz herum gedreht: zurück zum nächsten vollen Umlauf (nicht rückwärts herum), am Ende wieder 0
  let r = { ...ruhelage(), gier: 2 * Math.PI - 0.3, nick: 0.4, zuletzt: 0 };
  let tt = 4000;
  const erste = lauf(r, 0.016, tt);
  assert.ok(erste.gier > r.gier, 'vorwärts zum vollen Umlauf');
  for (let i = 0; i < 400 && !daheim(r); i++) { tt += 16; r = lauf(r, 0.016, tt); }
  assert.ok(daheim(r));
  // während des Ziehens bewegt der Lauf nichts
  const z = beginne({ ...ruhelage(), gier: 1 }, 0);
  assert.deepEqual(lauf(z, 0.016, 99999), z);
  // stillgehaltener Finger: kein Nachlauf
  let s = beginne(ruhelage(), 0); s = ziehe(s, -30, 0, 0.016, 16); s = lasse(s, 500);
  assert.equal(s.vg, 0);
});

test('Lüfter: dreht um seine Achse im Uhrzeigersinn von vorn, eine Umdrehung in 1,5 s; Lichtpunkte laufen Vorlauf hin, Rücklauf zurück', async () => {
  const { luefterMatrix, MODELL, LUEFTER_S, lichtpunkte, HEIM, PUNKT_S, PUNKTE } = await R();
  assert.equal(LUEFTER_S, 1.5);
  const an = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  const A = MODELL.achse;
  for (const T of [0, 0.2, 0.7, 1.3]) { const q = an(luefterMatrix(T), A); for (let i = 0; i < 3; i++) nah(q[i], A[i], 1e-6, `Achse fest bei ${T}`); }
  // ein Punkt über der Achse: von vorn gesehen (x nach rechts, z nach oben) wandert er nach rechts = Uhrzeigersinn
  const oben = [A[0], A[1], A[2] + 0.2];
  const q = an(luefterMatrix(0.1), oben);
  assert.ok(q[0] > A[0] + 0.05, 'oben nach rechts');
  nah(q[1], oben[1], 1e-6, 'y bleibt');
  const voll = an(luefterMatrix(LUEFTER_S), oben);
  for (let i = 0; i < 3; i++) nah(voll[i], oben[i], 1e-5, 'nach 1,5 s wieder da');
  // Lichtpunkte
  assert.equal(PUNKT_S, 2.6); assert.equal(PUNKTE, 4);
  const p0 = lichtpunkte(0.1, HEIM); const p1 = lichtpunkte(0.3, HEIM);
  assert.equal(p0.length, 2 * PUNKTE);
  const vl0 = p0.filter((x) => x.art === 0); const vl1 = p1.filter((x) => x.art === 0);
  const rl0 = p0.filter((x) => x.art === 1); const rl1 = p1.filter((x) => x.art === 1);
  assert.ok(vl1[0].x > vl0[0].x, 'Vorlauf zum Heizkörper');
  assert.ok(rl1[0].x < rl0[0].x, 'Rücklauf zum Gerät');
  for (const x of p0) {
    assert.ok(x.deckkraft >= 0 && x.deckkraft <= 1);
    assert.equal(x.ry, 9); assert.ok(x.rx <= 22 && x.rx >= 6);
  }
});

test('Zeichenfläche: Gerätepixel, höchstens Faktor 2; Blickwinkel aus &dreh= nur in Grenzen', async () => {
  const { pufferMass, FLAECHE, drehAus, EL_MAX, EL0 } = await R();
  assert.deepEqual(FLAECHE, { x: 0, y: 86, b: 1280, h: 520 });
  assert.deepEqual(pufferMass(1, 1.5), { b: 1920, h: 780 });
  assert.deepEqual(pufferMass(1, 3), { b: 2560, h: 1040 });
  assert.deepEqual(pufferMass(0.6, 2), { b: 1536, h: 624 });
  assert.deepEqual(pufferMass(2, 2), { b: 2560, h: 1040 });
  assert.deepEqual(pufferMass(0.6, 1), { b: 768, h: 312 });
  assert.deepEqual(pufferMass(undefined, undefined), { b: 1280, h: 520 });
  const d = drehAus('90,30');
  nah(d[0], Math.PI / 2, 1e-12, 'gier'); nah(d[1], Math.PI / 6, 1e-12, 'nick');
  nah(drehAus('0,180')[1], EL_MAX - EL0, 1e-12, 'nick begrenzt');
  for (const x of [null, '', '90', 'a,b', '90;30', '1e3,2', '90,30,1', '<x>,1']) assert.equal(drehAus(x), null, String(x));
  assert.ok(drehAus('-180.5,-4'));
});

// Wegwerf-DOM: nur, was erzeuge() bis zur Entscheidung braucht
function wegwerfDom(canvas) {
  const hoerer = () => ({ addEventListener() {}, removeEventListener() {} });
  return { doc: { createElement: () => canvas, hidden: false }, win: { requestAnimationFrame() { throw new Error('keine Schleife erwartet'); }, cancelAnimationFrame() {}, performance: { now: () => 0 }, devicePixelRatio: 1 }, box: hoerer(), ebene: hoerer() };
}
const auftrag = (dom, z) => ({ ...dom, texte: {}, an: true, bewegt: true, stufe: () => 'voll', darf: () => true, massstab: () => 1, punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null,
  rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; } });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück (Fläche ohne getContext, getContext null oder Wurf), detail.mjs zeigt dann das Bild', async () => {
  const W = await import('../seite/wp3d.mjs');
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) {
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(W.erzeuge(auftrag(wegwerfDom(cv), z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
  }
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /o\.wp3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(det, /catch \(e\) \{ console\.error\('Wärmepumpe 3D:', e\); w = null; \}/);
});

test('Rückfall, wenn das Modell nicht geladen werden kann: das Bild bleibt, kein Fehlerdialog, Kontext frei', async () => {
  const W = await import('../seite/wp3d.mjs');
  const vorher = globalThis.fetch;
  let verloren = 0;
  const gl = { isContextLost: () => false, getExtension: () => ({ loseContext() { verloren++; } }), deleteBuffer() {}, deleteProgram() {} };
  const cv = { getContext: () => gl, addEventListener() {}, removeEventListener() {}, parentNode: null, width: 300, height: 150, style: {} };
  globalThis.fetch = () => Promise.resolve({ ok: false });
  try {
    const z = { rueckfall: 0, weg: 0 };
    const w = W.erzeuge(auftrag(wegwerfDom(cv), z));
    assert.ok(w, 'WebGL da: erst das Bild, bis das Modell da ist');
    assert.equal(z.rueckfall, 1);
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(z, { rueckfall: 1, weg: 0 }, 'das Bild bleibt');
    assert.equal(w.aktiv, false);
    assert.equal(verloren, 1, 'Kontext freigegeben');
    assert.equal(cv.width, 1);
    w.ende();
  } finally { globalThis.fetch = vorher; }
});

test('Quelltext: WebGL von Hand ohne Bibliothek; Bildschleife nur in wp3d.mjs; Standbild-Ersatz nur im Standbild-Modus; Ansicht räumt 3D auf', () => {
  const w = ohneKommentare(lies('wp3d.mjs'));
  const r = ohneKommentare(lies('wp3dmodell.mjs'));
  // nur eigene Module
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wp3dmodell.mjs']);
  assert.doesNotMatch(r, /\bimport\b/);
  // Rechenmodul ohne DOM
  assert.doesNotMatch(r, /\b(document|window|requestAnimationFrame|setTimeout|fetch)\b/);
  for (const verboten of [/innerHTML/, /setInterval/, /eval\(/, /new Function/, /['"]filter['"]|style\.filter/]) assert.doesNotMatch(w, verboten);
  // Bildschleife: requestAnimationFrame nur hier, nicht in detail.mjs
  assert.match(w, /requestAnimationFrame\(bild\)/);
  assert.doesNotMatch(ohneKommentare(lies('detail.mjs')), /requestAnimationFrame/);
  // Standbild: preserveDrawingBuffer und die Kopie auf eine 2D-Fläche nur mit standbild (kein data:-Bild, die Inhaltsrichtlinie verbietet es)
  assert.match(w, /preserveDrawingBuffer: !!a\.standbild/);
  assert.doesNotMatch(w, /toDataURL|data:/);
  assert.equal((w.match(/getContext\('2d'\)/g) || []).length, 1);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); texteHeim(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;/);
  assert.match(stelle, /getContext\('2d'\)\.drawImage\(cv, 0, 0\)/);
  // läuft selbst nur in Stufe „voll“, wenn der Lüfter dreht; Lichtpunkte nur dann
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && a\.bewegt && a\.stufe\(\) === 'voll';/);
  assert.match(w, /const punkteSichtbar = \(\) => a\.bewegt && \(!!a\.standbild \|\| a\.stufe\(\) === 'voll'\);/);
  // verborgene Seite: keine Bilder
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  // Kontext verloren: Bild statt 3D
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  // detail.mjs: beim Schließen, Ruhen (zu → aufraeumen) und Neubau wird das 3D beendet; Stufe geht weiter
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.wp3d\) \{ o\.wp3d\.ende\(\); o\.wp3d = null; \}/);
  assert.match(det, /function baueAnsicht\(o, m, T\) \{\s*if \(o\.wp3d\) \{ o\.wp3dLage = o\.wp3d\.lage\(\); o\.wp3d\.ende\(\); o\.wp3d = null; \}/);
  assert.match(det, /if \(offen\.wp3d\) offen\.wp3d\.stufe\(\);/);
  assert.match(det, /if \(o\.wp3d\) o\.wp3d\.stelle\(lokal - auf\);/);
  // &dreh= nur in start() nach der Prüfung auf eine Vorlage
  const start = det.slice(det.indexOf('export function start(erlaubt)'), det.indexOf('function standbild('));
  assert.match(start, /if \(!erlaubt\) return;[\s\S]*dreh = drehAus\(P\.get\('dreh'\)\);/);
  assert.equal((det.match(/drehAus\(/g) || []).length, 1);
  // die Fläche nimmt keine Berührung an (der Kasten der Anlage fängt den Finger)
  assert.match(w, /pointerEvents: 'none'/);
  assert.match(w, /a\.box\.setPointerCapture\(e\.pointerId\)/);
});

// ---------- Gebackenes Licht (ao.bin je Ecke; die Wärmepumpe hat keine große Fläche und kein Schattenbild)
test('Gebackenes Licht: ao.bin hat je Ecke der modell.bin ein Byte (Reihenfolge wie ao.json), kein Schattenbild; Stärke in Grenzen', async () => {
  const { MODELL: M } = await R();
  pruefeDaten({ name: 'wp', M, S: null });
  const W = await import('../seite/wp3d.mjs');
  assert.ok(W.AO_K > 0.2 && W.AO_K < 0.8, `AO_K ${W.AO_K}`);
});

test('Gebackenes Licht: mit ao.bin dämpft die Verdeckung je Ecke das Licht; ohne ao.bin zeichnet die Ansicht wie bisher (3D bleibt, nie das Bild)', async () => {
  await pruefeGebacken({ datei: 'wp3d.mjs', name: 'wp', extra: { texte: {}, an: true, bewegt: true }, mitSchatten: false, erwartet: (ao) => [ao] });
});

test('Lader des gebackenen Lichts (gebacken() in wp3d.mjs): einmal je Seite, Rückfall null bei fehlender oder falscher Datei, Standbild synchron bzw. mit <img>', async () => {
  const W = await import('../seite/wp3d.mjs');
  const vorher = { fetch: globalThis.fetch, XHR: globalThis.XMLHttpRequest };
  let holen = 0; let antwort = () => new Uint8Array(6);
  globalThis.fetch = () => { holen++; const d = antwort(); return Promise.resolve(d ? { ok: true, arrayBuffer: () => Promise.resolve(d.buffer) } : { ok: false }); };
  class Bild { set src(w) { this.weg = w; setImmediate(() => { this.naturalWidth = this.naturalHeight = Bild.mass; if (Bild.mass) this.onload(); else this.onerror(); }); } }
  Bild.mass = 512;
  try {
    // ohne Schattenbild: nur ao.bin; Länge muss passen
    const g0 = W.gebacken('test', 6, false);
    const a = await g0.lade({ Image: Bild });
    assert.equal(a.ao.length, 6); assert.equal(a.bild, null);
    assert.equal(await g0.lade({ Image: Bild }), a, 'behalten'); assert.equal(holen, 1);
    antwort = () => new Uint8Array(5);
    const g1 = W.gebacken('test', 6, true);
    assert.equal(await g1.lade({ Image: Bild }), null, 'falsche Länge'); assert.equal(g1.da, null);
    antwort = () => new Uint8Array(6);
    const b = await g1.lade({ Image: Bild });
    assert.equal(b.ao.length, 6); assert.equal(b.bild.weg, '/bild/test/schatten.png'); assert.equal(holen, 3, 'nach Fehlschlag neu geladen');
    for (const m of [0, 256]) { Bild.mass = m; assert.equal(await W.gebacken('test', 6, true).lade({ Image: Bild }), null, `Bild ${m}`); }
    antwort = () => null;
    assert.equal(await W.gebacken('test', 6, true).lade({ Image: Bild }), null, 'ao.bin fehlt');
    assert.equal(await W.gebacken('test', 6, true).lade({}), null, 'ohne Image kein Wurf');
    // Standbild: ao.bin synchron (XMLHttpRequest), das Bild als <img> im Kasten, danach wieder heraus; fertig genau einmal
    let status = 200;
    globalThis.XMLHttpRequest = class { open(m, w, asyn) { assert.equal(asyn, false); this.w = w; } overrideMimeType() {} send() { this.status = status; this.responseText = String.fromCharCode(1, 2, 3, 250, 251, 252); } };
    const kasten = { kinder: [], appendChild(k) { this.kinder.push(k); k.parentNode = this; }, removeChild(k) { this.kinder = this.kinder.filter((x) => x !== k); k.parentNode = null; } };
    const img = () => { const e = { style: {}, hoerer: {}, addEventListener(t, f) { this.hoerer[t] = f; }, parentNode: null }; return e; };
    const doc = { createElement: (t) => { assert.equal(t, 'img'); return img(); } };
    let rufe = [];
    W.gebacken('test', 6, false).sofort(doc, kasten, (g) => rufe.push(g));
    assert.equal(rufe.length, 1, 'ohne Schattenbild sofort'); assert.deepEqual([...rufe[0].ao], [1, 2, 3, 250, 251, 252]); assert.equal(kasten.kinder.length, 0);
    rufe = [];
    W.gebacken('test', 6, true).sofort(doc, kasten, (g) => rufe.push(g));
    assert.equal(rufe.length, 0, 'wartet auf das Bild'); assert.equal(kasten.kinder.length, 1);
    const e = kasten.kinder[0];
    assert.equal(e.src, '/bild/test/schatten.png'); assert.equal(e.style.opacity, '0');
    e.naturalWidth = e.naturalHeight = 512; e.hoerer.load(); e.hoerer.error();
    assert.equal(rufe.length, 1, 'genau einmal'); assert.equal(rufe[0].bild, e); assert.equal(kasten.kinder.length, 0, 'wieder heraus');
    rufe = [];
    W.gebacken('test', 6, true).sofort(doc, kasten, (g) => rufe.push(g));
    kasten.kinder[0].hoerer.error();
    assert.deepEqual(rufe, [null]); assert.equal(kasten.kinder.length, 0);
    rufe = []; status = 404;
    W.gebacken('test', 6, true).sofort(doc, kasten, (g) => rufe.push(g));
    assert.deepEqual(rufe, [null], 'ohne ao.bin sofort null'); assert.equal(kasten.kinder.length, 0, 'dann auch kein Bild');
  } finally { globalThis.fetch = vorher.fetch; globalThis.XMLHttpRequest = vorher.XHR; }
});

test('Quelltext: gebackenes Licht der Wärmepumpe – Verdeckung nur mit uGebacken, nicht auf den leuchtenden Rohren; Standbild wartet; Lader und Hilfen geteilt', () => {
  const w = ohneKommentare(lies('wp3d.mjs'));
  assert.match(w, /if \(uGebacken > 0\.5 && s < 6\) c \*= mix\(\$\{AO_K\.toFixed\(3\)\}, 1\.0, vA\);\n  if \(s >= 6\) c = mix\(c, em \* \(0\.62 \+ 0\.22 \* nv\), uAn\);/);
  assert.match(w, /attribute float aAO;[^`]*vA = aAO;/);
  assert.match(w, /const GB = gebacken\('wp', R\.MODELL\.bytes \/ R\.MODELL\.bytesJeEcke, false\);/);
  assert.match(w, /Promise\.all\(\[ladeModell\(\), GB\.lade\(win\)\]\)\.then\(\(\[b, g\]\) => starte\(b, g\), \(\) => ende\(\)\);/);
  assert.match(w, /GB\.sofort\(doc, a\.box, /);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); texteHeim(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;\s*if \(!bereit\) \{ spaeter = t; return; \}/);
  // geteilte Hilfen: Byte je Ecke normiert, Textur ein Kanal, linear, CLAMP, ohne Mipmaps, ohne Farbumrechnung
  assert.match(w, /gl\.vertexAttribPointer\(i, 1, gl\.UNSIGNED_BYTE, true, 1, 0\)/);
  assert.match(w, /gl\.texImage2D\(gl\.TEXTURE_2D, 0, gl\.LUMINANCE, gl\.LUMINANCE, gl\.UNSIGNED_BYTE, bild\)/);
  assert.match(w, /gl\.pixelStorei\(gl\.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl\.NONE\)/);
  for (const p of ['TEXTURE_WRAP_S', 'TEXTURE_WRAP_T']) assert.match(w, new RegExp(`gl\\.texParameteri\\(gl\\.TEXTURE_2D, gl\\.${p}, gl\\.CLAMP_TO_EDGE\\)`));
  assert.match(w, /gl\.texParameteri\(gl\.TEXTURE_2D, gl\.TEXTURE_MIN_FILTER, gl\.LINEAR\)/);
  assert.doesNotMatch(w, /generateMipmap/);
  // die Übersicht (stern3d.mjs) bleibt ohne gebackenes Licht
  assert.doesNotMatch(ohneKommentare(lies('stern3d.mjs')), /gebacken|aAO|ao\.bin|schatten\.png/);
});
