'use strict';
// Ansicht „Haus“ in echtem 3D: Modell (Code = Paket modell.json = Binärdatei, ein MultiPlus dreimal), Stärke des Verbrauchs und
// Speicher im Modell der Ansicht, Szene daraus (Fenster, Lampen, Tempo, Helligkeit, Richtung und Farbe der Lichtstücke), Kamera,
// Grenzen und Einpassen, Lichtstücke, Ziehen, Rückfall ohne WebGL, Regeln im Quelltext, Lage der Zahlen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'haus_modell.json'), 'utf8')); // unverändert aus paket3d/modell.json
const BIN = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', 'haus', 'modell.bin'));
const R = () => import('../seite/haus3dmodell.mjs');
const { pruefeGebacken, pruefeDaten } = require('./hilfen_3d.js');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
const dv = new DataView(BIN.buffer, BIN.byteOffset, BIN.length);
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

test('Modell: Zahlen im Code gleich modell.json (Stoffe, Geräte, Lampen, Kabel, Haus, Wand, Scheibe, Ziel, Kamera, Brennweite, Ecken, Bytes)', async () => {
  const { MODELL: M } = await R();
  assert.deepEqual([...M.stoffe], J.stoffe);
  assert.deepEqual(M.geraete.map((g) => [...g]), J.geraete);
  assert.deepEqual({ ...M.geraet }, J.geraet);
  assert.deepEqual(M.lampen.map((g) => [...g]), J.lampen);
  assert.deepEqual(M.kabel.map((k) => ({ rolle: k.rolle, dicke: k.dicke, punkte: k.punkte.map((p) => [...p]) })), J.kabel);
  assert.deepEqual({ ...M.haus, mitte: [...M.haus.mitte] }, J.haus);
  assert.deepEqual({ ...M.wand, mitte: [...M.wand.mitte] }, J.wand);
  assert.deepEqual({ ...M.scheibe }, J.scheibe);
  assert.deepEqual([...M.ziel], J.ziel);
  assert.deepEqual([...M.kamera], J.kamera);
  assert.equal(M.brennweite, J.brennweite);
  assert.equal(M.bytesJeEcke, J.format.bytes_je_ecke);
  assert.deepEqual(J.format.reihenfolge, ['fest', 'geraet']);
  assert.deepEqual({ ...M.ecken }, J.format.ecken);
  assert.equal(M.bytes, J.format.bytes);
  assert.equal(M.weg, '/bild/haus/modell.bin');
  // sechs Kabel in Flussrichtung: je Gerät eines zum Haus (vom Gerät unten heraus zur Hausecke) und eines vom Bildrand vorn ins Gerät
  assert.deepEqual(M.kabel.map((k) => k.rolle), ['haus', 'speicher', 'haus', 'speicher', 'haus', 'speicher']);
  M.kabel.forEach((k, i) => {
    const g = M.geraete[Math.floor(i / 2)]; const a = k.punkte[0]; const e = k.punkte[k.punkte.length - 1];
    if (k.rolle === 'haus') {
      assert.ok(Math.abs(a[0] - g[0]) < 0.1 && a[2] < g[2] && a[2] > 0.1, 'beginnt unten am Gerät');
      assert.ok(e[0] < 0.2 && e[0] > 0.1, 'endet an der Ecke des Hauses');
    } else {
      assert.ok(a[1] <= -1.3, 'beginnt vorn am Bildrand');
      assert.ok(Math.abs(e[0] - g[0]) < 0.1 && Math.abs(e[2] - 0.14) < 1e-9, 'endet unten im Gerät');
    }
  });
});

test('Modell: Binärdatei passt zur Beschreibung (Länge, Gruppen, Stoffe, Normalen, Scheibe, Haus, Wand, Gerät im eigenen Ursprung, Lampen im Schild, Kabel)', async () => {
  const { MODELL: M, teileDesModells, ecke, kabelPunkt } = await R();
  assert.equal(BIN.length, 334290);
  assert.equal(BIN.length, (M.ecken.fest + M.ecken.geraet) * M.bytesJeEcke);
  assert.equal(M.ecken.fest % 3, 0); assert.equal(M.ecken.geraet % 3, 0);
  assert.deepEqual(teileDesModells(BIN.length), { fest: { erste: 0, anzahl: 21216 }, geraet: { erste: 21216, anzahl: 12213 } });
  assert.throws(() => teileDesModells(BIN.length - 10), /Modell/);
  const boxen = (von, n) => {
    const box = {}; let normFehler = 0;
    for (let i = von; i < von + n; i++) {
      const e = ecke(dv, i);
      if (Math.abs(Math.hypot(...e.n) - 1) > 0.03) normFehler++;
      const b = box[e.s] || (box[e.s] = { lo: [9, 9, 9], hi: [-9, -9, -9], n: 0 });
      b.n++;
      for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], e.p[k]); b.hi[k] = Math.max(b.hi[k], e.p[k]); }
    }
    assert.equal(normFehler, 0, 'Normalen haben Länge 1');
    return box;
  };
  const nr = (n) => M.stoffe.indexOf(n);
  const fest = boxen(0, M.ecken.fest); const ger = boxen(M.ecken.fest, M.ecken.geraet);
  // „fest“: Scheibe, Haus, Module, Anbau, Wand, Kabel, Lampen; „geraet“: Gehäuse, Kunststoff, Schild, Wandhalter (Stoff „metall“ wurde
  // beim Vereinfachen ganz weggelassen)
  assert.deepEqual(Object.keys(fest).map(Number).sort((a, b) => a - b), ['boden', 'dachblau', 'modul', 'putz', 'dunkel', 'stahl', 'fenster', 'dach', 'wand', 'kabel', 'licht_gruen'].map(nr).sort((a, b) => a - b));
  assert.deepEqual(Object.keys(ger).map(Number).sort((a, b) => a - b), ['stahl', 'blau', 'kunststoff', 'schild'].map(nr).sort((a, b) => a - b));
  // Scheibe: Radius 1,38, Oberseite bei 0
  const S = fest[nr('boden')];
  nah(S.hi[0], J.scheibe.radius, 0.004, 'Scheibe x'); nah(-S.lo[1], J.scheibe.radius, 0.004, 'Scheibe y'); nah(S.hi[2], J.scheibe.oben, 0.001, 'Scheibe oben');
  // Haus: Dach bis zur Firsthöhe, Module knapp darüber, Wände vom Boden bis unter das Dach; links davon der Anbau
  nah(fest[nr('dachblau')].hi[2], J.haus.first_hoehe, 0.002, 'First');
  assert.ok(fest[nr('modul')].hi[2] <= J.haus.first_hoehe + 0.005, 'Module auf dem Dach');
  assert.ok(fest[nr('putz')].lo[2] === 0 && fest[nr('putz')].hi[2] < J.haus.first_hoehe, 'Wände');
  assert.ok(fest[nr('dunkel')].hi[0] < fest[nr('putz')].lo[0], 'Anbau links');
  // Wandscheibe wie beschrieben
  const W = fest[nr('wand')]; const w = J.wand;
  nah(W.hi[0] - W.lo[0], w.breite, 0.004, 'Wand breit'); nah(W.hi[2] - W.lo[2], w.hoehe, 0.004, 'Wand hoch'); nah(W.hi[1] - W.lo[1], w.tiefe, 0.004, 'Wand tief');
  nah((W.lo[0] + W.hi[0]) / 2, w.mitte[0], 0.004, 'Wand x');
  // Gerät im eigenen Ursprung: Unterkante bei 0, Rückseite bei 0 (Vorderseite −y), mittig; so breit, hoch und tief wie beschrieben
  let lo = [9, 9, 9]; let hi = [-9, -9, -9];
  for (const b of Object.values(ger)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.lo[k]); hi[k] = Math.max(hi[k], b.hi[k]); }
  nah(lo[2], 0, 0.002, 'Unterkante'); nah(hi[1], 0, 0.002, 'Rückseite'); nah((lo[0] + hi[0]) / 2, 0, 0.003, 'mittig');
  nah(hi[0] - lo[0], J.geraet.breite, 0.003, 'breit'); nah(hi[2] - lo[2], J.geraet.hoehe, 0.003, 'hoch'); nah(hi[1] - lo[1], J.geraet.tiefe, 0.003, 'tief');
  // an den drei Orten hängt das Gerät an der Vorderseite der Wandscheibe
  for (const g of M.geraete) nah(g[1], w.mitte[1] - w.tiefe / 2, 1e-9, 'an der Wand');
  // je Ort eine Lampe im Schild des Geräts (Schild 0,4 mm vor dem Frontdeckel, Lampe davor)
  const sch = ger[nr('schild')];
  M.lampen.forEach((l, i) => {
    const g = M.geraete[i];
    assert.ok(l[0] > g[0] + sch.lo[0] && l[0] < g[0] + sch.hi[0] && l[2] > g[2] + sch.lo[2] && l[2] < g[2] + sch.hi[2], `Lampe ${i} im Schild`);
    nah(l[1], g[1] + sch.lo[1], 0.003, `Lampe ${i} vorn am Schild`);
  });
  const LA = fest[nr('licht_gruen')];
  assert.ok(LA.lo[0] <= M.lampen[0][0] && LA.hi[0] >= M.lampen[2][0] && LA.lo[2] <= M.lampen[0][2] && LA.hi[2] >= M.lampen[0][2], 'Lampen im Modell an den Orten');
  // Kabel: jede Ecke liegt nah an einer Mittellinie (höchstens Dicke und Rundung)
  let kabelWeit = 0;
  const proben = M.kabel.map((_, n) => Array.from({ length: 301 }, (__, j) => kabelPunkt(n, j / 300)));
  for (let i = 0; i < M.ecken.fest; i += 5) {
    const e = ecke(dv, i);
    if (e.s !== nr('kabel')) continue;
    let d = Infinity;
    for (const liste of proben) for (const q of liste) d = Math.min(d, abstand(e.p, q));
    if (d > 0.02) kabelWeit++;
  }
  assert.equal(kabelWeit, 0, 'Ecken der Kabel weit von den Mittellinien');
});

test('vorbereiten (haus3d.mjs): Gruppen getrennt, Schein genau aus den Dreiecken der Lampen bzw. der Fenster', async () => {
  const { MODELL: M } = await R();
  const P = await import('../seite/haus3d.mjs');
  const buf = BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length);
  const v = P.vorbereiten(buf);
  assert.equal(v.fest.anzahl, M.ecken.fest); assert.equal(v.fest.daten.length, 10 * M.ecken.fest);
  assert.equal(v.geraet.anzahl, M.ecken.geraet); assert.equal(v.geraet.daten.length, 10 * M.ecken.geraet);
  assert.deepEqual([...v.geraet.daten.subarray(0, 20)], [...BIN.subarray(M.ecken.fest * 10, M.ecken.fest * 10 + 20)]);
  assert.equal(P.LAMPE, M.stoffe.indexOf('licht_gruen')); assert.equal(P.FENSTER, M.stoffe.indexOf('fenster'));
  for (const [teil, s] of [[v.lampen, P.LAMPE], [v.fenster, P.FENSTER]]) {
    let n = 0; for (let i = 0; i < M.ecken.fest; i++) if (dv.getUint8(i * 10 + 9) === s) n++;
    assert.equal(teil.anzahl, n); assert.ok(n > 0 && n % 3 === 0);
    for (let i = 0; i < teil.anzahl; i++) assert.equal(teil.daten[i * 10 + 9], s);
  }
});

test('Modell der Ansicht (detailmodell.mjs): Stärke = Verbrauch je 15 kW, unter 60 W 0, ohne Wert null; Speicher wie der Ring der Übersicht', async () => {
  const D = await import('../seite/detailmodell.mjs');
  const { hausStaerke: S } = D;
  assert.equal(D.HAUS_SPITZE_W, 15000);
  assert.equal(S({ w: 7500 }), 0.5); assert.equal(S({ w: 15000 }), 1); assert.equal(S({ w: 22000 }), 1, 'begrenzt auf 1');
  nah(S({ w: 900 }), 0.06, 1e-12, '900 W');
  for (const w of [60, 0, -100, 59.9]) assert.equal(S({ w }), 0, String(w));
  assert.ok(S({ w: 61 }) > 0);
  for (const h of [{}, { w: null }, { w: '5000' }, { w: NaN }, { w: Infinity }, null, undefined]) assert.equal(S(h), null, JSON.stringify(h));
  // Speicher: entlädt (Ring „nimmt“, orange), lädt (Ring „gibt“, grün), ruht, ohne Wert null – dieselbe Unterscheidung wie die Übersicht
  const M = await import('../seite/modell.mjs');
  const fall = (akku) => { const s = vorlage('stand_detail'); s.ringe.akku.w = akku; return s; };
  for (const [akku, sp, zustand] of [[1500, 'entlaedt', 'nimmt'], [-1900, 'laedt', 'gibt'], [61, 'entlaedt', 'nimmt'], [-61, 'laedt', 'gibt'], [60, 'ruht', 'ruht'], [-60, 'ruht', 'ruht'], [0, 'ruht', 'ruht'], [null, null, 'fehlt']]) {
    const s = fall(akku);
    assert.equal(M.baue(s).ringe.akku.zustand, zustand, `Übersicht bei ${akku}`);
    assert.equal(D.baueDetail(s, 'haus').szene.speicher, sp, `Szene bei ${akku}`);
  }
  // aus den Vorlagen: viel Verbrauch + entlädt, wenig Verbrauch + lädt, ohne Werte
  const viel = D.baueDetail(vorlage('stand_haus3d_viel'), 'haus').szene;
  nah(viel.staerke, 11000 / 15000, 1e-12, 'viel'); assert.equal(viel.speicher, 'entlaedt');
  const wenig = D.baueDetail(vorlage('stand_haus3d_wenig'), 'haus').szene;
  nah(wenig.staerke, 400 / 15000, 1e-12, 'wenig'); assert.equal(wenig.speicher, 'laedt');
  assert.deepEqual(D.baueDetail(vorlage('stand_haus3d_ohne'), 'haus').szene, { staerke: null, speicher: null });
  // die Szene gehört nicht zur Form der Ansicht: neue Werte bauen die Ansicht nicht neu (das 3D zeichnet sie selbst)
  const a = D.baueDetail(vorlage('stand_detail'), 'haus'); const b = JSON.parse(JSON.stringify(vorlage('stand_detail')));
  b.detail.haus.w = 3000;
  const m2 = D.baueDetail(b, 'haus');
  assert.notDeepEqual(a.szene, m2.szene);
  assert.equal(D.form(a), D.form(m2));
  assert.doesNotMatch(D.form(a), /staerke|szene|entlaedt|laedt/);
});

test('Szene: Fenster 0,25 + 0,75 × Stärke (ohne Wert 0,15), Lampen mit Wert; Lichtstücke zum Haus 4 s … 1,5 s, Helligkeit 0,35 + 0,65 × Stärke; Speicher in Richtung und Farbe des Rings', async () => {
  const { zustand, stueckDauer, stueckHell, fensterHell, STUECK_LANGSAM_S, STUECK_SCHNELL_S, SPEICHER_FARBE, HAUS_FARBE } = await R();
  const { FARBE } = await import('../seite/modell.mjs');
  assert.equal(STUECK_LANGSAM_S, 4); assert.equal(STUECK_SCHNELL_S, 1.5);
  nah(stueckDauer(0), 4, 1e-12, 'langsam'); nah(stueckDauer(1), 1.5, 1e-12, 'schnell'); nah(stueckDauer(0.5), 2.75, 1e-12, 'dazwischen gleichmäßig');
  for (let s = 0; s < 1; s += 0.1) assert.ok(stueckDauer(s + 0.1) < stueckDauer(s), 'mehr Verbrauch = schneller');
  nah(stueckHell(1), 1, 1e-12, 'hell'); nah(stueckHell(0.2), 0.48, 1e-12, 'Helligkeit'); assert.equal(stueckHell(0), 0); assert.equal(stueckHell(null), 0);
  nah(fensterHell(0), 0.25, 1e-12, 'Fenster bei 0'); nah(fensterHell(1), 1, 1e-12, 'Fenster voll'); nah(fensterHell(0.4), 0.55, 1e-12, 'Fenster 0,4'); assert.equal(fensterHell(null), 0.15);
  assert.equal(HAUS_FARBE, FARBE.nimmt);
  assert.deepEqual({ ...SPEICHER_FARBE }, { entlaedt: FARBE.nimmt, laedt: FARBE.gibt });
  const voll = zustand({ staerke: 1, speicher: 'entlaedt' });
  assert.equal(voll.haus, true); assert.equal(voll.fenster, 1); assert.equal(voll.lampe, 1); assert.equal(voll.dauer, 1.5); assert.equal(voll.hell, 1);
  assert.equal(voll.speicher, true); assert.equal(voll.richtung, 1); assert.equal(voll.speicherFarbe, '#f5a93b'); assert.ok(voll.speicherHell > 0); assert.equal(voll.stuecke, true);
  const laedt = zustand({ staerke: 0.2, speicher: 'laedt' });
  assert.equal(laedt.richtung, -1); assert.equal(laedt.speicherFarbe, '#69c350'); nah(laedt.hell, 0.48, 1e-12, 'Helligkeit bei 0,2'); nah(laedt.fenster, 0.4, 1e-12, 'Fenster bei 0,2');
  // Verbrauch 0: Fenster 0,25, Lampen an, keine Lichtstücke zum Haus; Speicher ruht: keine am Speicher
  const null0 = zustand({ staerke: 0, speicher: 'ruht' });
  assert.equal(null0.fenster, 0.25); assert.equal(null0.lampe, 1); assert.equal(null0.haus, false); assert.equal(null0.hell, 0);
  assert.equal(null0.speicher, false); assert.equal(null0.richtung, 0); assert.equal(null0.speicherHell, 0); assert.equal(null0.stuecke, false);
  // nur der Speicher läuft (Haus ruht): es wird trotzdem laufend gezeichnet
  assert.equal(zustand({ staerke: 0, speicher: 'laedt' }).stuecke, true);
  // ohne Werte und Unsinn: schwache Fenster, Lampen dunkel, nichts läuft
  for (const x of [{ staerke: null, speicher: null }, {}, null, undefined, 5, { staerke: 'viel', speicher: 'voll' }, { staerke: NaN }]) {
    const z = zustand(x);
    assert.equal(z.fenster, 0.15, JSON.stringify(x)); assert.equal(z.lampe, 0); assert.equal(z.haus, false); assert.equal(z.speicher, false); assert.equal(z.stuecke, false);
    assert.equal(z.speicherArt, null); assert.equal(z.staerke, null);
  }
  assert.equal(zustand({ staerke: 7 }).staerke, 1); assert.equal(zustand({ staerke: -1 }).staerke, 0);
});

test('Lichtstücke: drei je Kabel gleichmäßig verteilt; zum Haus vom Gerät ins Haus (orange), Speicher entlädt zum Gerät (orange), lädt zum Bildrand (grün)', async () => {
  const { stueckMitten, stueckPhase, stueckRand, kabelPunkt, KABEL_LAENGE, STUECKE, MODELL, kamera, zustand } = await R();
  assert.equal(STUECKE, 3);
  MODELL.kabel.forEach((k, n) => {
    assert.deepEqual(kabelPunkt(n, 0), [...k.punkte[0]]);
    for (let j = 0; j < 3; j++) nah(kabelPunkt(n, 1)[j], k.punkte[k.punkte.length - 1][j], 1e-12, 'Ende');
    let l = 0; for (let i = 1; i < k.punkte.length; i++) l += abstand(k.punkte[i], k.punkte[i - 1]);
    nah(KABEL_LAENGE[n], l, 1e-12, 'Länge');
  });
  for (const r of [1, -1]) {
    for (const ph of [0, 0.1, 0.5, 0.97, 3.4, -0.2]) {
      const m = stueckMitten(ph, r);
      assert.equal(m.length, 3);
      for (let i = 1; i < 3; i++) nah(m[i] - m[i - 1], 1 / 3, 1e-9, 'gleichmäßig');
      for (const u of m) assert.ok(u >= 0 && u < 1);
    }
  }
  nah(stueckMitten(0.1)[0] - stueckMitten(0)[0], 0.1, 1e-9, 'vorwärts mit der Linie');
  for (const u of stueckMitten(0, -1)) assert.ok(stueckMitten(0.1, -1).some((v) => Math.abs(v - ((u - 0.1 + 1) % 1)) < 1e-9), 'rückwärts gegen die Linie');
  nah(stueckPhase(1.5, 1.5), 0, 1e-9, 'eine Kabellänge in der Dauer'); nah(stueckPhase(2, 4), 0.5, 1e-9, 'halbe Länge');
  assert.equal(stueckRand(0), 0); assert.equal(stueckRand(1), 0); assert.equal(stueckRand(0.5), 1);
  const P = await import('../seite/haus3d.mjs');
  const K = kamera(0, 0); const ph = { haus: 0.2, speicher: 0.2 };
  assert.equal(P.baender(zustand({ staerke: 0, speicher: 'ruht' }), ph, K).length, 0);
  assert.equal(P.baender(zustand({ staerke: null, speicher: null }), ph, K).length, 0);
  const JE = 3 * 6 * 6 * 9; // je Kabel: drei Stücke zu sechs Abschnitten zu zwei Dreiecken
  // nur zum Haus (Speicher ruht): drei Kabel, orange
  const nurHaus = P.baender(zustand({ staerke: 0.6, speicher: 'ruht' }), ph, K);
  assert.equal(nurHaus.length, 3 * JE);
  const farbe = (b, i) => [b[i + 5], b[i + 6], b[i + 7]];
  const orange = P.linear('#f5a93b'); const gruen = P.linear('#69c350');
  for (let i = 0; i < nurHaus.length; i += 9) assert.deepEqual(farbe(nurHaus, i), orange);
  let hoechste = 0; for (let i = 0; i < nurHaus.length; i += 9) hoechste = Math.max(hoechste, nurHaus[i + 8]);
  nah(hoechste, 0.35 + 0.65 * 0.6, 1e-9, 'Helligkeit');
  // Bänder liegen an ihren Kabeln (Haus: Kabel 0, 2, 4)
  const naheKabel = (b, nrn) => {
    for (let i = 0; i < b.length; i += 9) {
      const p = [b[i], b[i + 1], b[i + 2]]; let d = Infinity; let best = -1;
      for (const nr of nrn) for (let j = 0; j <= 400; j++) { const x = abstand(p, kabelPunkt(nr, j / 400)); if (x < d) { d = x; best = nr; } }
      assert.ok(d < P.breite(best) + MODELL.kabel[best].dicke + 0.005, `Band weit vom Kabel: ${d}`);
    }
  };
  naheKabel(nurHaus, [0, 2, 4]);
  // nur der Speicher (Haus ruht): entlädt orange, lädt grün, an den Kabeln 1, 3, 5
  const ent = P.baender(zustand({ staerke: 0, speicher: 'entlaedt' }), ph, K);
  const lad = P.baender(zustand({ staerke: 0, speicher: 'laedt' }), ph, K);
  assert.equal(ent.length, 3 * JE); assert.equal(lad.length, 3 * JE);
  for (let i = 0; i < ent.length; i += 9) { assert.deepEqual(farbe(ent, i), orange); assert.deepEqual(farbe(lad, i), gruen); }
  naheKabel(ent, [1, 3, 5]); naheKabel(lad, [1, 3, 5]);
  // Richtung: mit wachsender Phase rücken die Stücke beim Entladen zum Gerät (Ende der Linie), beim Laden zum Bildrand (Anfang)
  const mitteY = (b) => { let s = 0; let n = 0; for (let i = 0; i < JE; i += 9) { s += b[i + 1]; n++; } return s / n; }; // Kabel 1, erstes Stück
  const e0 = P.baender(zustand({ staerke: 0, speicher: 'entlaedt' }), { haus: 0, speicher: 0.3 }, K); const e1 = P.baender(zustand({ staerke: 0, speicher: 'entlaedt' }), { haus: 0, speicher: 0.32 }, K);
  assert.ok(mitteY(e1) > mitteY(e0), 'entlädt: nach hinten zum Gerät');
  const l0 = P.baender(zustand({ staerke: 0, speicher: 'laedt' }), { haus: 0, speicher: 0.3 }, K); const l1 = P.baender(zustand({ staerke: 0, speicher: 'laedt' }), { haus: 0, speicher: 0.32 }, K);
  assert.ok(mitteY(l1) < mitteY(l0), 'lädt: nach vorn zum Bildrand');
  // beides: sechs Kabel
  assert.equal(P.baender(zustand({ staerke: 1, speicher: 'laedt' }), ph, K).length, 6 * JE);
});

test('Kamera: Ausgangslage aus modell.json, ganze Szene groß in der linken Spalte; drei Geräte rechts vom Haus; nie unter die Scheibe; bei jedem Blick im Rahmen', async () => {
  const W = await R();
  const { kamera, bild, MODELL, HAUPT, FLAECHE, RAHMEN, UMRISS, ABSTAND, EL0, EL_MIN, EL_MAX, grenzeNick, HEIM, ZIEHFLAECHE, ecke } = W;
  assert.deepEqual({ ...FLAECHE }, { x: 0, y: 96, b: 540, h: 504 });
  assert.deepEqual({ ...ZIEHFLAECHE }, { x0: 0, x1: 540, y0: 96, y1: 600 });
  assert.ok(ZIEHFLAECHE.x1 < 572, 'die rechte Spalte (ab x 572) bleibt frei');
  assert.ok(RAHMEN.y1 <= FLAECHE.y + FLAECHE.h && RAHMEN.y1 < 612, 'unter der Szene stehen die Zahlen (ab y 612)');
  const k0 = kamera(0, 0);
  assert.equal(k0.s, 1);
  nah(abstand(k0.auge, MODELL.kamera), 0, 1e-9, 'Auge wie im Probebild');
  nah(EL0 * 180 / Math.PI, 28, 0.01, '28° von oben');
  const z = bild(k0.vp, MODELL.ziel); nah(z[0], HAUPT.x + k0.dx, 1e-3, 'Ziel x'); nah(z[1], HAUPT.y + k0.dy, 1e-3, 'Ziel y');
  let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9;
  for (const p of UMRISS) { const q = bild(k0.vp, p); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  assert.ok(x0 >= RAHMEN.x0 - 0.01 && x1 <= RAHMEN.x1 + 0.01 && y0 >= RAHMEN.y0 - 0.01 && y1 <= RAHMEN.y1 + 0.01, `${x0} ${x1} ${y0} ${y1}`);
  assert.ok(x1 - x0 > 510, `Breite ${x1 - x0}`); assert.ok(y1 - y0 > 290, `Höhe ${y1 - y0}`);
  // wie im Probebild: das Haus links, die drei Geräte rechts nebeneinander, von links nach rechts, alle sichtbar über der Scheibe
  const haus = bild(k0.vp, MODELL.haus.mitte);
  const g = MODELL.geraete.map((p) => bild(k0.vp, [p[0], p[1] - MODELL.geraet.tiefe, p[2] + MODELL.geraet.hoehe / 2]));
  assert.ok(haus[0] < 260 && g[0][0] > haus[0] + 80, `${haus} ${g[0]}`);
  assert.ok(g[0][0] < g[1][0] && g[1][0] < g[2][0] && g[2][0] < RAHMEN.x1, `${g}`);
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
  assert.ok(kleinste > 0.8, `kleinster Maßstab ${kleinste}`);
  for (let gg = 0; gg < 2 * Math.PI; gg += 0.05) {
    const a = kamera(gg, 0.2); const c = kamera(gg + 0.01, 0.2);
    assert.ok(Math.abs(a.s - c.s) < 0.02 && Math.abs(a.dx - c.dx) < 6 && Math.abs(a.dy - c.dy) < 6, `Sprung bei ${gg}`);
  }
  // alle Ecken des Modells liegen im Rahmen, aus jedem Blickwinkel, auch die drei Geräte an ihren Orten (der Umriss umfasst die Szene)
  for (const [gg, el] of [[0, EL0], [Math.PI / 2, 0.3], [Math.PI, 0.2], [-Math.PI / 2, 0.6], [0.4, EL_MAX], [2.5, EL_MIN]]) {
    const kk = kamera(gg, el - EL0); let aussen = 0;
    const pruefe = (p) => { const q = bild(kk.vp, p); if (q[0] < RAHMEN.x0 - 1 || q[0] > RAHMEN.x1 + 1 || q[1] < RAHMEN.y0 - 1 || q[1] > RAHMEN.y1 + 1) aussen++; };
    for (let i = 0; i < MODELL.ecken.fest; i += 3) pruefe(ecke(dv, i).p);
    for (const o of MODELL.geraete) for (let i = MODELL.ecken.fest; i < MODELL.ecken.fest + MODELL.ecken.geraet; i += 9) pruefe(plus(ecke(dv, i).p, o));
    assert.equal(aussen, 0, `Ecken außerhalb des Rahmens bei ${gg}/${el}`);
  }
  // Öffnen: Mitte am Ziel, Höhe vom vorderen Rand der Scheibe bis zur Oberkante der Wandscheibe
  assert.ok(HEIM.hoehe > 250 && HEIM.hoehe < 420, `Höhe ${HEIM.hoehe}`);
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
const auftrag = (dom, z) => ({ ...dom, szene: { staerke: 1, speicher: 'entlaedt' }, stufe: () => 'voll', darf: () => true, massstab: () => 1, punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null,
  rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; } });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, detail.mjs zeigt dann den großen Ring wie bisher', async () => {
  const P = await import('../seite/haus3d.mjs');
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) {
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(P.erzeuge(auftrag(wegwerfDom(cv), z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
  }
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /o\.hs3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(det, /catch \(e\) \{ console\.error\('Haus 3D:', e\); w = null; \}/);
  // der Ring wie bisher (gleicher Aufruf wie vor der 3D-Ansicht), die Zahlen dann an ihren bisherigen Plätzen
  assert.match(det, /heldRing\(o, 'haus', K, MIT\.cx, MIT\.cy, MIT\.R, m\.ring, \{ dy: -82, f: 0\.62 \}, false\)/);
  assert.match(det, /wert\(o, hk, MIT\.cx, MIT\.cy - 30, m\.werte\.haupt, \{ gr: 92, ausr: 'mitte', breite: 300, fett: 800, schluessel: 'haupt', passe: 204 \}\)/);
  assert.match(det, /const \[x, y\] = imRing \? \[MIT\.cx, 636\] : HAUS_ZAHLEN\.heute;/);
});

test('Rückfall, wenn das Modell nicht geladen werden kann: der Ring bleibt, kein Fehlerdialog, Kontext frei', async () => {
  const P = await import('../seite/haus3d.mjs');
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

test('Quelltext: WebGL von Hand; Bildschleife nur in haus3d.mjs, laufend nur in „voll“ mit Lichtstücken; ein Gerät dreimal; Ziehen nur in der Szene; Ansicht räumt 3D auf', () => {
  const w = ohneKommentare(lies('haus3d.mjs'));
  const r = ohneKommentare(lies('haus3dmodell.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./haus3dmodell.mjs', './wp3d.mjs']);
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
  // das Gerät: ein Puffer, dreimal gezeichnet, je verschoben an seinen Ort
  assert.match(w, /uniform vec3 uVersatz;/);
  assert.match(w, /vec3 p = aP \* 0\.001 \+ uVersatz \+ n \* uDick;/);
  assert.match(w, /for \(const g of R\.MODELL\.geraete\) \{ gl\.uniform3fv\(o\.uVersatz, g\); teil\(st\.bGeraet, st\.gb \? st\.bAoGeraet : null, st\.v\.geraet\.anzahl\); \}/);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;/);
  assert.match(stelle, /zeichne\(\{ haus: R\.stueckPhase\(T, Z\.dauer\), speicher: R\.stueckPhase\(T, Z\.speicherDauer\) \}\)/);
  // läuft selbst nur in Stufe „voll“, solange Lichtstücke laufen; sonst stehen sie gleichmäßig verteilt
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && a\.stufe\(\) === 'voll' && Z\.stuecke;/);
  assert.match(w, /if \(laeuftSelbst\(\)\) \{ phasen\.haus = /);
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  assert.match(w, /setze\(szene\) \{ Z = R\.zustand\(szene\); anstossen\(\); \}/);
  assert.match(w, /const F = R\.ZIEHFLAECHE;\s*if \(p\.x < F\.x0 \|\| p\.x > F\.x1 \|\| p\.y < F\.y0 \|\| p\.y > F\.y1\) return;/);
  assert.match(w, /a\.box\.setPointerCapture\(e\.pointerId\)/);
  assert.match(w, /pointerEvents: 'none'/);
  // detail.mjs: Schließen, Ruhen und Neubau beenden das 3D, Stufe, neue Werte und Standbild gehen weiter
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.hs3d\) \{ o\.hs3d\.ende\(\); o\.hs3d = null; \}/);
  assert.match(det, /function baueAnsicht\(o, m, T\) \{[\s\S]*?if \(o\.hs3d\) \{ o\.hs3dLage = o\.hs3d\.lage\(\); o\.hs3d\.ende\(\); o\.hs3d = null; \}/);
  assert.match(det, /if \(offen\.hs3d\) offen\.hs3d\.stufe\(\);/);
  assert.match(det, /if \(o\.hs3d\) o\.hs3d\.stelle\(lokal - auf\);/);
  assert.match(det, /if \(o\.art === 'haus' && o\.hs3d\) o\.hs3d\.setze\(m\.szene\);/);
  const start = det.slice(det.indexOf('export function start(erlaubt)'), det.indexOf('function standbild('));
  assert.match(start, /if \(!erlaubt\) return;[\s\S]*drehHaus = P\.get\('dreh'\);/);
  assert.equal((det.match(/drehHaus/g) || []).length, 3);
  assert.match(det, /standbild: o\.gefroren \? HSM\.blickAus\(drehHaus\) : null/);
  // die rechte Spalte wie bisher: Summe, Balken, Teile, Strich, Eigenstrom
  const bau = det.slice(det.indexOf('BAU.haus = (o, m, T) => {'), det.indexOf('BAU.wp = '));
  assert.match(bau, /hausLinks\(o, m, K\);/);
  assert.match(bau, /const X = 572; const BW = 650; const BY = 236; const BH = 20;\s*n\.push\(wert\(o, ebene, X, 112, m\.werte\.gesamt, \{ gr: 60, schluessel: 'gesamt' \}\)\);/);
  assert.match(bau, /const px = X \+ \(i % 2\) \* 330; const py = 300 \+ Math\.floor\(i \/ 2\) \* 116;/);
  assert.match(bau, /const strich = lage\(h\('div', 'd-strich', ebene\), X, 560, BW\);/);
  assert.match(bau, /kleinerRing\(o, X \+ 24, 636 \+ 20, m\.sonne, 900\);\s*n\.push\(wert\(o, ebene, X \+ 64, 636, m\.werte\.sonne, \{ schluessel: 'sonne' \}\)\);/);
  assert.doesNotMatch(bau, /heldRing\(/, 'der Ring nur noch als Rückfall in hausLinks');
});

test('Lage: Szene und Zahlen der linken Spalte überdecken sich nicht; Zahlen wie in den Ansichten „Wallbox“ und „PV“', async () => {
  const { RAHMEN } = await R();
  const det = ohneKommentare(lies('detail.mjs'));
  const Z = JSON.parse(/const HAUS_ZAHLEN = (\{[^;]*\});/.exec(det)[1].replace(/(\w+):/g, '"$1":'));
  assert.ok(Z.haupt[1] >= RAHMEN.y1 + 10 && Z.heute[1] >= RAHMEN.y1 + 10, 'Zahlen unter der Szene');
  assert.ok(Z.haupt[1] + 100 < 770 && Z.heute[1] + 80 < 770, 'über der unteren Kante');
  assert.ok(Z.haupt[0] - 140 >= 0 && Z.haupt[0] + 125 <= Z.heute[0] - 125, 'nebeneinander');
  assert.ok(Z.heute[0] + 130 < 572, 'links der rechten Spalte');
  assert.deepEqual(Z, { haupt: [150, 612], heute: [404, 626] });
  assert.match(det, /szene: \{ haupt: \[150, 612\], heute: \[404, 626\] \}/, 'wie die Wallbox');
});

// ---------- Gebackenes Licht (ao.bin je Ecke, Schattenbild der Scheibe)
test('Gebackenes Licht: ao.bin hat je Ecke der modell.bin ein Byte (Gruppen „fest“, „geraet“; Scheibe frei), Schattenbild 512 × 512 Graustufen, Lage wie ao.json', async () => {
  const { MODELL: M, SCHATTEN: S } = await R();
  pruefeDaten({ name: 'haus', M, S });
  const H = await import('../seite/haus3d.mjs');
  assert.ok(H.AO_K > 0.2 && H.AO_K < 0.8 && H.SCHATTEN_K > 0.1 && H.SCHATTEN_K < 0.8 && H.SCHATTEN_AB >= 0.8 && H.SCHATTEN_AB < 1);
});

test('Gebackenes Licht: das Gerät trägt seine eigenen Werte (alle drei Orte), gezeichnet mit ao.bin und Schattenbild, ohne eines davon wie bisher', async () => {
  const { MODELL: M } = await R();
  await pruefeGebacken({ datei: 'haus3d.mjs', name: 'haus', extra: { szene: { staerke: 1, speicher: 'entlaedt' } }, mitSchatten: true,
    erwartet: (ao) => [ao.subarray(0, M.ecken.fest), ao.subarray(M.ecken.fest, M.ecken.fest + M.ecken.geraet)] });
});

test('Quelltext: gebackenes Licht des Hauses – Verdeckung vor dem Leuchten, nicht auf Putz und Stahl; Gerät mit eigenem Puffer; Scheibe aus dem Schattenbild, sonst die Kästen', () => {
  const w = ohneKommentare(lies('haus3d.mjs'));
  assert.deepEqual([J.stoffe.indexOf('putz'), J.stoffe.indexOf('stahl')], [3, 5]);
  assert.match(w, /if \(uGebacken > 0\.5 && s != 3 && s != 5\) c \*= mix\(\$\{AO_K\.toFixed\(3\)\}, 1\.0, vA\);\n  c = mix\(c, em \* \(0\.85 \+ 0\.15 \* nv\), emA\);/);
  assert.match(w, /if \(uGebacken > 0\.5\) c \*= mix\(\$\{SCHATTEN_K\.toFixed\(3\)\}, 1\.0, smoothstep\(\$\{SCHATTEN_AB\.toFixed\(3\)\}, 1\.0, texture2D\(uSchatten, vec2\(\(vP\.x - /);
  assert.match(w, /else \{\s*float w = kasten\(vP\.xy, vec2\(0\.8, -0\.265\)/);
  assert.match(w, /st\.bAo = aoPuffer\(gl, g\.ao\.subarray\(0, f\)\); st\.bAoGeraet = aoPuffer\(gl, g\.ao\.subarray\(f, f \+ st\.v\.geraet\.anzahl\)\);/);
  assert.match(w, /const GB = gebacken\('haus', R\.MODELL\.bytes \/ R\.MODELL\.bytesJeEcke, true\);/);
  assert.match(w, /Promise\.all\(\[ladeModell\(\), GB\.lade\(win\)\]\)\.then\(\(\[b, g\]\) => starte\(b, g\), \(\) => ende\(\)\);/);
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(tot \|\| !aktiv \|\| !a\.standbild\) return;\s*if \(!bereit\) \{ spaeter = t; return; \}/);
  assert.doesNotMatch(w, /generateMipmap/);
});
