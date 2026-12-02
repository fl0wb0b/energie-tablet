// Ansicht „PV“ (Seite „Verlauf“) in echtem 3D: reine Rechnung ohne DOM (Modell, Szene aus der Stärke der Sonne, Kamera, Grenzen,
// Sonnenglanz auf dem Glas, Lichtstücke auf den Kabeln, Ziehen mit Nachlauf und Rückkehr). Gezeichnet wird in pv3d.mjs. Welt in
// Metern, z nach oben, die Kamera steht vorn (−y); die Szene ist ein Schaubild ohne echten Maßstab (der Laderegler ist 2,1-fach
// vergrößert). Matrizen als Float32Array, Spalten zuerst. Matrizen und die Ziehkonstanten kommen aus wp3dmodell.mjs (Ansicht
// „Wärmepumpe“, dort unverändert), damit sich alle 3D-Ansichten gleich anfühlen.
import { mal, blick, kegel, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS } from './wp3dmodell.mjs';

export { mal, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS };

// ---------- Modell (seite/bild/pv/modell.bin; Zahlen aus dem Paket modell.json, die JSON wird nicht ausgeliefert)
// Je Ecke 10 Bytes: Lage in Millimetern Int16 ×3 (Versatz 0), Normale Int8 ×3 mit 127 = 1 (Versatz 6), Stoffnummer Uint8 (Versatz 9).
// Dreiecke ohne Index, eine Gruppe „fest“ (nichts dreht sich).
const P3 = (a) => Object.freeze(a);
const kabel = (rolle, dicke, punkte) => Object.freeze({ rolle, dicke, punkte: Object.freeze(punkte.map(P3)) });
export const MODELL = Object.freeze({
  weg: '/bild/pv/modell.bin',
  bytesJeEcke: 10,
  ecken: Object.freeze({ fest: 51228 }),
  bytes: 512280,
  stoffe: Object.freeze(['boden', 'alu', 'zelle', 'rueckseite', 'dunkel', 'stahl', 'wand', 'blau', 'schwarz', 'klemme', 'metall', 'kabel', 'licht_gruen']),
  // Solarmodul: Mitte der Zellenoberfläche, Achsen (quer, hoch, Normale zur Vorderseite), Breite und Höhe der Glasfläche
  modul: Object.freeze({
    mitte: P3([-0.4366, 0.2094, 0.8669]), quer: P3([0.9511, 0.309, 0.0]), hoch: P3([-0.1638, 0.504, 0.848]), normale: P3([0.2621, -0.8065, 0.5299]),
    breite: 1.134, hoehe: 1.722,
  }),
  // Mittellinien der vier Kabel in Flussrichtung: vom Modul (Anschlussdose hinten oben) in die Klemmen des Reglers, vom Regler nach
  // vorn aus dem Bild zum Speicher
  kabel: Object.freeze([
    kabel('modul', 0.01, [
      [-0.5627, 0.5975, 1.4386], [-0.5436, 0.6233, 1.3415], [-0.5224, 0.6407, 1.2323], [-0.4991, 0.6499, 1.1142], [-0.4737, 0.6507, 0.9904], [-0.446, 0.6434, 0.8641],
      [-0.4162, 0.6278, 0.7384], [-0.3842, 0.6041, 0.6165], [-0.3499, 0.5723, 0.5016], [-0.3135, 0.5325, 0.3969], [-0.2747, 0.4846, 0.3055], [-0.2337, 0.4289, 0.2298],
      [-0.1907, 0.3668, 0.1691], [-0.1459, 0.2995, 0.1216], [-0.0996, 0.2284, 0.0857], [-0.052, 0.1551, 0.0599], [-0.0033, 0.0809, 0.0424], [0.0461, 0.0073, 0.0316],
      [0.0961, -0.0644, 0.0259], [0.1464, -0.1326, 0.0237], [0.1967, -0.1961, 0.0233], [0.2468, -0.2536, 0.0234], [0.2963, -0.305, 0.0238], [0.3449, -0.3506, 0.0244],
      [0.3921, -0.3906, 0.0253], [0.4376, -0.425, 0.0265], [0.4809, -0.4543, 0.028], [0.5218, -0.4784, 0.0299], [0.5598, -0.4977, 0.0323], [0.5945, -0.5123, 0.0351],
      [0.6256, -0.5225, 0.0383], [0.6528, -0.5284, 0.0423], [0.6761, -0.5306, 0.0481], [0.6959, -0.5299, 0.0569], [0.7123, -0.5267, 0.0702], [0.7256, -0.5219, 0.0892],
      [0.736, -0.5159, 0.1152], [0.7436, -0.5095, 0.1495], [0.7489, -0.5033, 0.1934], [0.7518, -0.4979, 0.2482], [0.7528, -0.4939, 0.3153],
    ]),
    kabel('modul', 0.01, [
      [-0.5327, 0.5975, 1.4386], [-0.514, 0.6233, 1.3415], [-0.494, 0.6407, 1.2323], [-0.4726, 0.6497, 1.1142], [-0.4494, 0.6502, 0.9904], [-0.4245, 0.6423, 0.8641],
      [-0.3976, 0.626, 0.7384], [-0.3685, 0.6013, 0.6165], [-0.3372, 0.568, 0.5016], [-0.3035, 0.5264, 0.3969], [-0.2672, 0.4762, 0.3055], [-0.2283, 0.4179, 0.2298],
      [-0.1868, 0.3526, 0.1691], [-0.1432, 0.282, 0.1216], [-0.0977, 0.2077, 0.0857], [-0.0504, 0.1312, 0.0599], [-0.0017, 0.054, 0.0424], [0.0481, -0.0222, 0.0316],
      [0.0988, -0.0959, 0.0259], [0.1502, -0.1655, 0.0237], [0.2019, -0.2294, 0.0233], [0.2538, -0.2864, 0.0234], [0.3053, -0.3365, 0.0238], [0.356, -0.3801, 0.0244],
      [0.4055, -0.4175, 0.0253], [0.4533, -0.449, 0.0265], [0.499, -0.475, 0.028], [0.5422, -0.4958, 0.0299], [0.5824, -0.5119, 0.0323], [0.6191, -0.5234, 0.0351],
      [0.6519, -0.5308, 0.0383], [0.6805, -0.5344, 0.0423], [0.705, -0.5349, 0.0481], [0.7256, -0.5327, 0.0569], [0.7427, -0.5285, 0.0702], [0.7565, -0.5229, 0.0892],
      [0.7671, -0.5165, 0.1152], [0.775, -0.5097, 0.1495], [0.7803, -0.5034, 0.1934], [0.7833, -0.4979, 0.2482], [0.7843, -0.4939, 0.3153],
    ]),
    kabel('speicher', 0.013, [
      [0.8158, -0.4939, 0.3153], [0.8164, -0.4989, 0.2932], [0.8183, -0.5075, 0.2695], [0.8208, -0.5197, 0.2445], [0.8237, -0.5353, 0.219], [0.8267, -0.5541, 0.1933],
      [0.8292, -0.576, 0.1681], [0.8311, -0.6007, 0.1439], [0.8318, -0.6282, 0.1212], [0.8309, -0.6581, 0.1006], [0.8282, -0.6905, 0.0826], [0.8233, -0.7252, 0.0676],
      [0.8154, -0.7631, 0.0554], [0.8038, -0.8051, 0.0458], [0.788, -0.8524, 0.0385], [0.7673, -0.9058, 0.0331], [0.7409, -0.9664, 0.0294], [0.7083, -1.0351, 0.027],
      [0.6687, -1.1129, 0.0257], [0.6214, -1.2009, 0.0251], [0.5658, -1.3, 0.025],
    ]),
    kabel('speicher', 0.013, [
      [0.8473, -0.4939, 0.3153], [0.8479, -0.4989, 0.2932], [0.8498, -0.5075, 0.2695], [0.8523, -0.5197, 0.2445], [0.8553, -0.5353, 0.219], [0.8582, -0.5541, 0.1933],
      [0.8608, -0.576, 0.1681], [0.8626, -0.6007, 0.1439], [0.8633, -0.6282, 0.1212], [0.8624, -0.6581, 0.1006], [0.8598, -0.6905, 0.0826], [0.8547, -0.7252, 0.0676],
      [0.8464, -0.7631, 0.0554], [0.8337, -0.8051, 0.0458], [0.8157, -0.8524, 0.0385], [0.7913, -0.9058, 0.0331], [0.7595, -0.9664, 0.0294], [0.7192, -1.0351, 0.027],
      [0.6694, -1.1129, 0.0257], [0.6091, -1.2009, 0.0251], [0.5373, -1.3, 0.025],
    ]),
  ]),
  lampe: Object.freeze({ ort: P3([0.5963, -0.5968, 0.3366]), achse: P3([0, -1, 0]), radius: 0.009 }),
  regler: Object.freeze({ mitte: P3([0.8, -0.4939, 0.5]), massstab: 2.1 }),
  wand: Object.freeze({ mitte: P3([0.8, -0.34, 0.44]), breite: 0.86, hoehe: 0.88, tiefe: 0.05 }),
  scheibe: Object.freeze({ radius: 1.38, oben: 0.0 }),
  ziel: P3([0.05, -0.05, 0.62]),
  kamera: P3([1.5477, -5.2732, 1.9748]),
  brennweite: 70, // mm bei 36 mm Bildbreite (Probebild)
});

// Schattenbild der Scheibe (seite/bild/pv/schatten.png; Zahlen aus dem Paket ao.json): der Boden von oben, Textur-u = (x − mitte[0]) /
// groesse + 0,5 nach rechts, v = (y − mitte[1]) / groesse + 0,5 nach hinten (Bild oben = v 1)
export const SCHATTEN = Object.freeze({ ebene: 'z', hoehe: 0.0, mitte: Object.freeze([0.0, 0.0]), groesse: 2.8091 });

// Teile der Binärdatei: erste Ecke und Zahl der Ecken; wirft bei falscher Länge
export function teileDesModells(laenge) {
  if (laenge !== MODELL.bytes) throw new Error(`Modell: ${laenge} statt ${MODELL.bytes} Bytes`);
  return { fest: { erste: 0, anzahl: MODELL.ecken.fest } };
}
// Eine Ecke lesen: Lage in Metern, Normale, Stoffnummer
export function ecke(dv, i) {
  const o = i * MODELL.bytesJeEcke;
  return {
    p: [dv.getInt16(o, true) / 1000, dv.getInt16(o + 2, true) / 1000, dv.getInt16(o + 4, true) / 1000],
    n: [dv.getInt8(o + 6) / 127, dv.getInt8(o + 7) / 127, dv.getInt8(o + 8) / 127],
    s: dv.getUint8(o + 9),
  };
}

// ---------- Zellen und Sammelschienen (Maße aus szene.py): 6 Spalten zu 18 Halbzellen, je Spalte drei feine Sammelschienen. Die
// Schienen sind im Modell 1,2 mm breit, schmaler als ein Bildpunkt: als Dreiecke flimmerten sie; sie werden deshalb beim Laden aus
// den Dreiecken genommen (istSchiene) und im Shader der Zellen geglättet gezeichnet (Lage in Modulachsen, Breite je Bildpunkt).
const M = MODELL.modul;
export const ZELLEN = Object.freeze({ spalten: 6, breite: 0.182, luecke: 0.003, schienen: P3([-0.055, 0, 0.055]), schieneBreite: 0.0012, schieneLaenge: M.hoehe - 0.06 });
export const SPALTE_0 = -(ZELLEN.spalten * ZELLEN.breite + (ZELLEN.spalten - 1) * ZELLEN.luecke) / 2 + ZELLEN.breite / 2; // Mitte der ersten Spalte (quer)
export const TEILUNG = ZELLEN.breite + ZELLEN.luecke;
export const SCHIENEN_X = Object.freeze(Array.from({ length: ZELLEN.spalten }, (_, c) => ZELLEN.schienen.map((b) => SPALTE_0 + c * TEILUNG + b)).flat());
// Punkt (Welt) → Modulachsen [quer, hoch, über der Zellenoberfläche]
export function modulLokal(p) {
  const d = [p[0] - M.mitte[0], p[1] - M.mitte[1], p[2] - M.mitte[2]];
  const f = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2];
  return [f(M.quer), f(M.hoch), f(M.normale)];
}
// Dreieck ab Ecke i eine Sammelschiene? (Stoff „alu“, alle drei Ecken innerhalb der Zellenfläche, höchstens 4 mm über bzw. unter der
// Zellenoberfläche; Rahmen, Gestell und Träger liegen außerhalb dieser Fläche bzw. hinter dem Modul)
const ALU = MODELL.stoffe.indexOf('alu');
export function istSchiene(dv, i) {
  for (let j = 0; j < 3; j++) {
    const e = ecke(dv, i + j);
    if (e.s !== ALU) return false;
    const l = modulLokal(e.p);
    if (!(Math.abs(l[0]) < 0.54 && Math.abs(l[1]) < ZELLEN.schieneLaenge / 2 + 0.006 && Math.abs(l[2]) < 0.004)) return false;
  }
  return true;
}

// ---------- Szene aus dem Modell der Ansicht (m.szene = {staerke} aus detailmodell.mjs: 0–1 oder null)
const glatt = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const STUECK_LANGSAM_S = 4; // eine Kabellänge bei kleiner Stärke …
export const STUECK_SCHNELL_S = 1.5; // … und bei voller; dazwischen gleichmäßig
export const ZELLE_MIN = 0.3; // Helligkeit der Zellen nachts (dunkel, nicht schwarz) …
export const staerkeVon = (s) => (typeof s === 'number' && Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : null);
export const stueckDauer = (st) => STUECK_LANGSAM_S - (STUECK_LANGSAM_S - STUECK_SCHNELL_S) * (staerkeVon(st) || 0); // s je Kabellänge
export const stueckHell = (st) => { const s = staerkeVon(st); return s ? 0.35 + 0.65 * s : 0; };
export function zustand(szene) {
  const st = staerkeVon(szene && typeof szene === 'object' ? szene.staerke : null);
  const an = st !== null && st > 0;
  return Object.freeze({
    staerke: st, an,
    zellen: ZELLE_MIN + (1 - ZELLE_MIN) * (st || 0), // … und bei voller Sonne 1
    glanz: an ? 0.25 + 0.75 * st : 0, // Sonnenglanz auf dem Glas
    lampe: an ? 1 : 0,
    dauer: stueckDauer(st), hell: stueckHell(st), stuecke: an,
    farben: Object.freeze(MODELL.kabel.map((k) => (k.rolle === 'modul' ? 'sonne' : 'gibt'))),
  });
}

// ---------- Entwurfsfläche 1280 × 800: die linke Spalte (bis x 540) zwischen Kopf (y 96) und den Zahlen darunter (ab y 612), wie in
// der Ansicht „Wallbox“. Ohne Verlauf steht dieselbe Fläche verkleinert in der Mitte (detail.mjs); gerechnet wird immer in dieser Fläche.
export const FLAECHE = Object.freeze({ x: 0, y: 96, b: 540, h: 504 });
// Hauptpunkt und Brennweite in Entwurfspixeln: die Szene der Ausgangslage füllt die Fläche mit Rand (wie im Probebild, dort 1200 px
// je 36 mm bei 70 mm Brennweite, die Scheibe nimmt 95 % der Breite ein)
export const HAUPT = Object.freeze({ x: 275, y: 338 });
export const F_PX = 1060;
// Ziehen in der ganzen Fläche (die rechte Spalte beginnt bei x 572)
export const ZIEHFLAECHE = Object.freeze({ x0: FLAECHE.x, x1: FLAECHE.x + FLAECHE.b, y0: FLAECHE.y, y1: FLAECHE.y + FLAECHE.h });
// Umriss (Meter) als Punkte: Rand der Scheibe oben und unten, Ecken des Moduls samt Rahmen und Gestell, Wandscheibe, Regler, Enden der
// Kabel nach vorn. Dreht man so, dass der Umriss über den Rahmen hinausreichte, wird das Bild verschoben und nötigenfalls verkleinert.
const kreis = (m, r, n) => Array.from({ length: n }, (_, i) => { const w = (i / n) * 2 * Math.PI; return P3([m[0] + r * Math.cos(w), m[1] + r * Math.sin(w), m[2]]); });
const quader = (lo, hi) => Array.from({ length: 8 }, (_, i) => P3([(i & 1 ? hi : lo)[0], (i & 2 ? hi : lo)[1], (i & 4 ? hi : lo)[2]]));
const RU = MODELL.scheibe.radius / Math.cos(Math.PI / 36); // Vieleck um den Kreis (nicht in ihm)
const modulEcken = [];
for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [0.012, -0.045]) {
  const q = (M.breite / 2 + 0.005) * a; const h = (M.hoehe / 2 + 0.005) * b;
  modulEcken.push(P3([0, 1, 2].map((k) => M.mitte[k] + q * M.quer[k] + h * M.hoch[k] + c * M.normale[k])));
}
export const UMRISS = Object.freeze([
  ...kreis([0, 0, 0], RU, 36),
  ...kreis([0, 0, -0.03], RU, 36),
  ...modulEcken,
  ...quader([0.36, -0.37, 0], [1.24, -0.31, 0.89]), // Wandscheibe
  ...quader([0.48, -0.59, 0.26], [1.12, -0.36, 0.74]), // Regler mit Klemmen und Kühlkörper
  ...MODELL.kabel.filter((k) => k.rolle === 'speicher').flatMap((k) => { const e = k.punkte[k.punkte.length - 1]; return quader(e.map((x) => x - 0.02), e.map((x) => x + 0.02)); }),
]);
export const RAHMEN = Object.freeze({ x0: 10, x1: 530, y0: 104, y1: 596 });

// ---------- Vektoren
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- Kamera: Gieren (um die senkrechte Achse durch das Ziel) und Neigen (Höhe über der Waagrechten), Abstand fest
const V0 = sub(MODELL.kamera, MODELL.ziel);
export const ABSTAND = Math.hypot(V0[0], V0[1], V0[2]);
export const AZ0 = Math.atan2(V0[1], V0[0]);
export const EL0 = Math.asin(V0[2] / ABSTAND);
// Grenzen der Höhe: knapp über der Scheibe (nie darunter) bis steil von oben
export const EL_MIN = 0.05;
export const EL_MAX = 1.3;
const NAH = 3.4; const FERN = 8.0; // eng um die Szene (Abstand 5,6 m, Szene im Umkreis von 1,8 m um das Ziel)
export const grenzeNick = (nick) => Math.max(EL_MIN - EL0, Math.min(EL_MAX - EL0, nick));

// Lage des Bildes so, dass der Umriss im Rahmen bleibt (wie in den anderen 3D-Ansichten): {s, dx, dy}
export function einpassen(v) {
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (const p of UMRISS) {
    const xc = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12];
    const yc = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13];
    const zc = Math.max(NAH, -(v[2] * p[0] + v[6] * p[1] + v[10] * p[2] + v[14]));
    const dx = F_PX * xc / zc; const dy = -F_PX * yc / zc;
    x0 = Math.min(x0, dx); x1 = Math.max(x1, dx); y0 = Math.min(y0, dy); y1 = Math.max(y1, dy);
  }
  const rx0 = RAHMEN.x0 - HAUPT.x; const rx1 = RAHMEN.x1 - HAUPT.x; const ry0 = RAHMEN.y0 - HAUPT.y; const ry1 = RAHMEN.y1 - HAUPT.y;
  const s = Math.min(1, (rx1 - rx0) / Math.max(1e-9, x1 - x0), (ry1 - ry0) / Math.max(1e-9, y1 - y0));
  const schieb = (a, b, r0, r1) => (s * a < r0 ? r0 - s * a : s * b > r1 ? r1 - s * b : 0);
  return { s, dx: schieb(x0, x1, rx0, rx1), dy: schieb(y0, y1, ry0, ry1) };
}

export function kamera(gier, nick) {
  const el = EL0 + grenzeNick(nick); const az = AZ0 + gier; const Z = MODELL.ziel;
  const auge = [Z[0] + ABSTAND * Math.cos(el) * Math.cos(az), Z[1] + ABSTAND * Math.cos(el) * Math.sin(az), Z[2] + ABSTAND * Math.sin(el)];
  const v = blick(auge, Z, [0, 0, 1]);
  const e = einpassen(v);
  const k = NAH / (F_PX * e.s); const hx = HAUPT.x + e.dx; const hy = HAUPT.y + e.dy;
  const pr = kegel((FLAECHE.x - hx) * k, (FLAECHE.x + FLAECHE.b - hx) * k, -(FLAECHE.y + FLAECHE.h - hy) * k, (hy - FLAECHE.y) * k, NAH, FERN);
  // rechts und oben der Kamera in der Welt (für Flächen, die zur Kamera schauen: Lichtstücke)
  const f = norm(sub(Z, auge)); const rechts = norm(kreuz(f, [0, 0, 1])); const oben = kreuz(rechts, f);
  return { auge, vp: mal(pr, v), s: e.s, dx: e.dx, dy: e.dy, rechts, oben };
}

// Weltpunkt → Entwurfsfläche (Pixel der Bühne 1280 × 800, Fläche in der linken Spalte)
export function bild(vp, p) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [FLAECHE.x + (x / w * 0.5 + 0.5) * FLAECHE.b, FLAECHE.y + (0.5 - y / w * 0.5) * FLAECHE.h];
}
// Mitte und Höhe der Szene im Bild der Ausgangslage (Öffnen: die Szene wächst aus dem Ring der Übersicht): Mitte am Ziel, Höhe vom
// vorderen Rand der Scheibe bis zur oberen Kante des Moduls
const K0 = kamera(0, 0);
const OBEN = bild(K0.vp, [0, 1, 2].map((k) => M.mitte[k] + (M.hoehe / 2) * M.hoch[k]));
const UNTEN = bild(K0.vp, [0, -MODELL.scheibe.radius, -0.03]);
export const HEIM = Object.freeze({
  mitte: Object.freeze(bild(K0.vp, MODELL.ziel)),
  hoehe: Math.hypot(OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]),
});

// ---------- Sonnenglanz: ein heller Fleck auf dem Glas, oben links wie im Probebild. In Stufe „voll“ wandert er in GLANZ_S über das
// Glas (von links außerhalb nach rechts außerhalb, leicht fallend; der Sprung zum Anfang liegt außerhalb des Glases); sonst steht er.
// Die Sonne steht so, dass der Fleck in der Ausgangslage dort liegt (Spiegelung der Blickrichtung an der Glasfläche); dreht man die
// Kamera, wandert er wie ein echter Spiegel mit.
export const GLANZ_S = 8;
export const GLANZ_0 = P3([-0.46, 0.5]); // Lage in der Ausgangslage (quer, hoch)
const GLANZ_VON = -0.75; const GLANZ_BIS = 0.75; const GLANZ_FALL = -0.25; // je Durchgang
const GLANZ_PHASE_0 = (GLANZ_0[0] - GLANZ_VON) / (GLANZ_BIS - GLANZ_VON);
export function glanzOrt(T, laeuft) {
  const ph = laeuft ? (((T / GLANZ_S + GLANZ_PHASE_0) % 1) + 1) % 1 : GLANZ_PHASE_0;
  const t = ph - GLANZ_PHASE_0;
  return [GLANZ_VON + (GLANZ_BIS - GLANZ_VON) * ph, GLANZ_0[1] + GLANZ_FALL * t];
}
export const modulPunkt = (q, h) => [0, 1, 2].map((k) => M.mitte[k] + q * M.quer[k] + h * M.hoch[k]);
// Richtung zur Sonne (Welt, Länge 1), damit der Glanz in der Ausgangslage am Ort (q, h) des Glases liegt
export function sonne(ort) {
  const G = modulPunkt(ort[0], ort[1]);
  const V = norm(sub(MODELL.kamera, G)); const N = M.normale; const d = punkt(N, V);
  return norm([2 * d * N[0] - V[0], 2 * d * N[1] - V[1], 2 * d * N[2] - V[2]]);
}

// ---------- Kabel: Lage entlang der Mittellinie (0 am Anfang = Modul bzw. Regler; 1 am Ende = Regler bzw. Bildrand vorn)
const LAENGEN = MODELL.kabel.map((x) => { const l = [0]; for (let i = 1; i < x.punkte.length; i++) l.push(l[i - 1] + Math.hypot(...sub(x.punkte[i], x.punkte[i - 1]))); return l; });
export const KABEL_LAENGE = Object.freeze(LAENGEN.map((l) => l[l.length - 1]));
export function kabelPunkt(nr, u) {
  const P = MODELL.kabel[nr].punkte; const L = LAENGEN[nr];
  const s = Math.max(0, Math.min(1, u)) * L[L.length - 1];
  let i = 1;
  while (i < L.length - 1 && L[i] < s) i++;
  const a = P[i - 1]; const b = P[i]; const t = (s - L[i - 1]) / Math.max(1e-12, L[i] - L[i - 1]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
// Lichtstücke: drei je Kabel gleichmäßig verteilt; eine Kabellänge in zustand().dauer s (je Kabel, unabhängig von seiner Länge).
// Die Phase (0–1) wird in pv3d.mjs laufend aufsummiert (eine neue Stärke ändert nur das Tempo, ohne Sprung). Mitten bei u = phase + n/3.
export const STUECKE = 3;
export const STUECK_M = 0.13; // Länge eines Stücks in Metern (auf kurzen und langen Kabeln gleich)
export const stueckLaenge = (nr) => Math.min(0.3, STUECK_M / KABEL_LAENGE[nr]); // in Teilen der Kabellänge
export const stueckPhase = (T, dauer) => ((T / dauer) % 1 + 1) % 1;
export function stueckMitten(phase) {
  const ph = ((phase % 1) + 1) % 1;
  return Array.from({ length: STUECKE }, (_, n) => (ph + n / STUECKE) % 1).sort((a, b) => a - b);
}
// Ein- und Ausblenden an den Enden der Kabel
export const stueckRand = (u) => glatt(0, 0.05, u) * glatt(0, 0.05, 1 - u);

// ---------- Ziehen, Nachlauf, Rückkehr (wie in den anderen 3D-Ansichten, mit den Grenzen dieser Kamera)
const DAEMPFUNG = 4.35;
const RUECK_TEMPO = 3.7;
const V_MIN = 0.02;
const NAH_HEIM = 0.0015;
const ZWEI_PI = 2 * Math.PI;
export const ruhelage = () => ({ gier: 0, nick: 0, vg: 0, vn: 0, ziehen: false, zuletzt: 0, bewegt: 0 });
export function beginne(l, jetzt) { return { ...l, ziehen: true, vg: 0, vn: 0, zuletzt: jetzt, bewegt: jetzt }; }
export function ziehe(l, dx, dy, dt, jetzt) {
  const dg = -dx * GIER_JE_PX;
  const nick = grenzeNick(l.nick + dy * NICK_JE_PX);
  const dn = nick - l.nick;
  const t = Math.max(0.008, dt);
  return { ...l, gier: l.gier + dg, nick, vg: 0.5 * l.vg + 0.5 * dg / t, vn: 0.5 * l.vn + 0.5 * dn / t, zuletzt: jetzt, bewegt: jetzt };
}
export function lasse(l, jetzt) {
  const still = jetzt - l.bewegt > 80;
  return { ...l, ziehen: false, vg: still ? 0 : l.vg, vn: still ? 0 : l.vn, zuletzt: jetzt };
}
export const daheim = (l) => l.gier === 0 && l.nick === 0;
export function lauf(l, dt, jetzt) {
  if (l.ziehen) return l;
  const n = { ...l };
  const d = Math.max(0, Math.min(0.1, dt));
  if (n.vg !== 0 || n.vn !== 0) {
    n.gier += n.vg * d;
    const nick = grenzeNick(n.nick + n.vn * d);
    if (nick !== n.nick + n.vn * d) n.vn = 0;
    n.nick = nick;
    const f = Math.exp(-DAEMPFUNG * d);
    n.vg *= f; n.vn *= f;
    if (Math.abs(n.vg) < V_MIN) n.vg = 0;
    if (Math.abs(n.vn) < V_MIN) n.vn = 0;
  }
  if (jetzt - n.zuletzt >= RUECK_MS && !daheim(n)) {
    const g0 = Math.round(n.gier / ZWEI_PI) * ZWEI_PI;
    const f = 1 - Math.exp(-RUECK_TEMPO * d);
    n.gier += (g0 - n.gier) * f; n.nick += (0 - n.nick) * f;
    n.vg = 0; n.vn = 0;
    if (Math.abs(n.gier - g0) < NAH_HEIM && Math.abs(n.nick) < NAH_HEIM) { n.gier = 0; n.nick = 0; }
  }
  return n;
}
export const inBewegung = (l, jetzt) => l.ziehen || l.vg !== 0 || l.vn !== 0 || (!daheim(l) && jetzt - l.zuletzt >= RUECK_MS);
export const rueckkehrAb = (l) => (daheim(l) ? null : l.zuletzt + RUECK_MS);

// Pixel der Zeichenfläche: Gerätepixel, höchstens Faktor 2 je Entwurfspixel
export const pufferMass = (massstab, dpr) => {
  const f = Math.max(0.1, Math.min(2, (Number(massstab) || 1) * Math.min(2, Math.max(1, Number(dpr) || 1))));
  return { b: Math.round(FLAECHE.b * f), h: Math.round(FLAECHE.h * f) };
};

// Blickwinkel aus der Adresse (&dreh=<gier>,<nick> in Grad; nur für Standbilder): {gier, nick} in rad (Ausgangslage ohne Angabe)
export function blickAus(text) {
  const m = /^(-?[0-9]{1,4}(?:\.[0-9]{1,3})?),(-?[0-9]{1,3}(?:\.[0-9]{1,3})?)$/.exec(String(text || ''));
  if (!m) return { gier: 0, nick: 0 };
  return { gier: parseFloat(m[1]) * Math.PI / 180, nick: grenzeNick(parseFloat(m[2]) * Math.PI / 180) };
}
