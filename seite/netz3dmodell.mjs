// Ansicht „Netz“ in echtem 3D: reine Rechnung ohne DOM (Modell, Szene aus Fluss und Preisstufe, Kamera, Grenzen, Rotor,
// Lichtstücke auf den Seilen, Dampf, Ziehen mit Nachlauf und Rückkehr). Gezeichnet wird in netz3d.mjs. Welt in Metern, z nach
// oben, die Kamera steht vorn (−y); die Szene ist ein Schaubild ohne echten Maßstab. Matrizen als Float32Array, Spalten zuerst.
// Matrizen und die Ziehkonstanten kommen aus wp3dmodell.mjs (Ansicht „Wärmepumpe“, dort unverändert), damit sich alle drei
// Ansichten gleich anfühlen.
import { mal, blick, kegel, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS } from './wp3dmodell.mjs';

export { mal, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS };

// ---------- Modell (seite/bild/netz/modell.bin; Zahlen aus dem Paket modell.json, die JSON wird nicht ausgeliefert)
// Je Ecke 10 Bytes: Lage in Millimetern Int16 ×3 (Versatz 0), Normale Int8 ×3 mit 127 = 1 (Versatz 6), Stoffnummer Uint8 (Versatz 9).
// Dreiecke ohne Index: erst die festen Teile, dann der Rotor (Nabe, Haube, drei Blätter).
const P3 = (a) => Object.freeze(a);
const seil = (rolle, punkte) => Object.freeze({ rolle, punkte: Object.freeze(punkte.map(P3)) });
export const MODELL = Object.freeze({
  weg: '/bild/netz/modell.bin',
  bytesJeEcke: 10,
  ecken: Object.freeze({ fest: 44472, rotor: 13596 }),
  bytes: 580680,
  stoffe: Object.freeze(['weiss', 'hell', 'mittel', 'dunkel', 'boden', 'stahl', 'gas', 'licht_orange', 'licht_gruen', 'fenster', 'seil']),
  rotor: Object.freeze({ nabe: P3([-0.8146, 0.2423, 1.202]), achse: P3([-0.4067, -0.9135, 0.0]), radius: 0.56, stellung_grad: 18.0 }),
  windring: Object.freeze({ mitte: P3([-0.8048, 0.2643, 1.202]), radius: 0.036, achse: P3([-0.4067, -0.9135, 0.0]) }),
  // Mittellinien der acht Seile, Punkte in Flussrichtung zum Haus: vom Windrad bzw. Kraftwerk zum Mast, vom Mast nach vorn
  seile: Object.freeze([
    seil('wind', [
      [-0.68, 0.3, 0.055], [-0.6447, 0.2189, 0.0685], [-0.6136, 0.1473, 0.0821], [-0.586, 0.0837, 0.0958], [-0.5613, 0.0269, 0.1098], [-0.5389, -0.0246, 0.1242],
      [-0.5183, -0.072, 0.1391], [-0.4988, -0.1167, 0.1546], [-0.48, -0.16, 0.1709], [-0.4612, -0.2033, 0.188], [-0.4417, -0.248, 0.2069], [-0.4211, -0.2954, 0.2285],
      [-0.3988, -0.3469, 0.2537], [-0.374, -0.4037, 0.2835], [-0.3464, -0.4673, 0.3187], [-0.3153, -0.5389, 0.3603], [-0.28, -0.62, 0.4092],
    ]),
    seil('haus', [
      [-0.28, -0.62, 0.4092], [-0.3061, -0.6905, 0.3823], [-0.3291, -0.7528, 0.3601], [-0.3496, -0.8081, 0.3422], [-0.3679, -0.8575, 0.3278], [-0.3844, -0.9022, 0.3166],
      [-0.3997, -0.9434, 0.3078], [-0.4141, -0.9823, 0.3011], [-0.428, -1.02, 0.2957], [-0.4419, -1.0577, 0.2912], [-0.4563, -1.0966, 0.2878], [-0.4716, -1.1378, 0.2858],
      [-0.4881, -1.1825, 0.2853], [-0.5064, -1.2319, 0.2867], [-0.5269, -1.2872, 0.2902], [-0.5499, -1.3495, 0.2961], [-0.576, -1.42, 0.3046],
    ]),
    seil('kraftwerk', [
      [0.06, -0.24, 0.2], [0.0653, -0.2735, 0.2058], [0.07, -0.3031, 0.2121], [0.0741, -0.3293, 0.2189], [0.0778, -0.3528, 0.2262], [0.0812, -0.3741, 0.234],
      [0.0843, -0.3936, 0.2424], [0.0872, -0.4121, 0.2513], [0.09, -0.43, 0.2608], [0.0928, -0.4479, 0.271], [0.0957, -0.4664, 0.2824], [0.0988, -0.4859, 0.2956],
      [0.1022, -0.5072, 0.3112], [0.1059, -0.5307, 0.3297], [0.11, -0.5569, 0.3518], [0.1147, -0.5865, 0.3781], [0.12, -0.62, 0.4092],
    ]),
    seil('haus', [
      [0.12, -0.62, 0.4092], [0.1186, -0.6905, 0.3823], [0.1173, -0.7528, 0.3601], [0.1162, -0.8081, 0.3422], [0.1152, -0.8575, 0.3278], [0.1144, -0.9022, 0.3166],
      [0.1135, -0.9434, 0.3078], [0.1128, -0.9823, 0.3011], [0.112, -1.02, 0.2957], [0.1112, -1.0577, 0.2912], [0.1105, -1.0966, 0.2878], [0.1096, -1.1378, 0.2858],
      [0.1087, -1.1825, 0.2853], [0.1078, -1.2319, 0.2867], [0.1067, -1.2872, 0.2902], [0.1054, -1.3495, 0.2961], [0.104, -1.42, 0.3046],
    ]),
    seil('wind', [
      [-0.68, 0.3, 0.055], [-0.6403, 0.2189, 0.0773], [-0.6053, 0.1473, 0.0986], [-0.5742, 0.0837, 0.1191], [-0.5464, 0.0269, 0.1393], [-0.5212, -0.0246, 0.1592],
      [-0.4981, -0.072, 0.1792], [-0.4762, -0.1167, 0.1996], [-0.455, -0.16, 0.2205], [-0.4338, -0.2033, 0.2423], [-0.4119, -0.248, 0.266], [-0.3888, -0.2954, 0.2927],
      [-0.3636, -0.3469, 0.3235], [-0.3358, -0.4037, 0.3594], [-0.3047, -0.4673, 0.4014], [-0.2697, -0.5389, 0.4507], [-0.23, -0.62, 0.5084],
    ]),
    seil('haus', [
      [-0.23, -0.62, 0.5084], [-0.253, -0.6905, 0.4771], [-0.2733, -0.7528, 0.4511], [-0.2914, -0.8081, 0.4297], [-0.3075, -0.8575, 0.4123], [-0.3221, -0.9022, 0.3983],
      [-0.3355, -0.9434, 0.387], [-0.3482, -0.9823, 0.3778], [-0.3605, -1.02, 0.3701], [-0.3728, -1.0577, 0.3633], [-0.3855, -1.0966, 0.3575], [-0.3989, -1.1378, 0.3529],
      [-0.4135, -1.1825, 0.3497], [-0.4296, -1.2319, 0.348], [-0.4477, -1.2872, 0.3481], [-0.468, -1.3495, 0.3501], [-0.491, -1.42, 0.3542],
    ]),
    seil('kraftwerk', [
      [0.18, -0.24, 0.2], [0.1703, -0.2735, 0.2145], [0.1617, -0.3031, 0.2285], [0.1541, -0.3293, 0.2422], [0.1473, -0.3528, 0.2556], [0.1412, -0.3741, 0.269],
      [0.1355, -0.3936, 0.2825], [0.1302, -0.4121, 0.2963], [0.125, -0.43, 0.3104], [0.1198, -0.4479, 0.3253], [0.1145, -0.4664, 0.3415], [0.1088, -0.4859, 0.3598],
      [0.1027, -0.5072, 0.3809], [0.0959, -0.5307, 0.4056], [0.0883, -0.5569, 0.4345], [0.0797, -0.5865, 0.4686], [0.07, -0.62, 0.5084],
    ]),
    seil('haus', [
      [0.07, -0.62, 0.5084], [0.0655, -0.6905, 0.4771], [0.0615, -0.7528, 0.4511], [0.058, -0.8081, 0.4297], [0.0549, -0.8575, 0.4123], [0.052, -0.9022, 0.3983],
      [0.0494, -0.9434, 0.387], [0.0469, -0.9823, 0.3778], [0.0445, -1.02, 0.3701], [0.0421, -1.0577, 0.3633], [0.0396, -1.0966, 0.3575], [0.037, -1.1378, 0.3529],
      [0.0341, -1.1825, 0.3497], [0.031, -1.2319, 0.348], [0.0275, -1.2872, 0.3481], [0.0235, -1.3495, 0.3501], [0.019, -1.42, 0.3542],
    ]),
  ]),
  dampf: Object.freeze([
    Object.freeze({ ort: P3([0.62, -0.18, 0.145]), radius: 0.04, quelle: 'kuehlzelle' }),
    Object.freeze({ ort: P3([0.725, -0.18, 0.145]), radius: 0.04, quelle: 'kuehlzelle' }),
    Object.freeze({ ort: P3([0.83, -0.18, 0.145]), radius: 0.04, quelle: 'kuehlzelle' }),
    Object.freeze({ ort: P3([0.935, -0.18, 0.145]), radius: 0.04, quelle: 'kuehlzelle' }),
    Object.freeze({ ort: P3([0.69, 0.2, 0.886]), radius: 0.03, quelle: 'schornstein' }),
  ]),
  mast: Object.freeze({ fuss: P3([-0.08, -0.62, 0]), hoehe: 0.62 }),
  scheibe: Object.freeze({ radius: 1.38, oben: 0.0 }),
  ziel: P3([-0.05, 0.0, 0.56]),
  kamera: P3([1.1452, -5.6232, 1.8872]),
  brennweite: 70, // mm bei 36 mm Bildbreite (Probebild)
});

// Schattenbild der Scheibe (seite/bild/netz/schatten.png; Zahlen aus dem Paket ao.json): der Boden von oben, Textur-u = (x − mitte[0]) /
// groesse + 0,5 nach rechts, v = (y − mitte[1]) / groesse + 0,5 nach hinten (Bild oben = v 1)
export const SCHATTEN = Object.freeze({ ebene: 'z', hoehe: 0.0, mitte: Object.freeze([0.0, 0.0]), groesse: 2.8091 });

// Teile der Binärdatei: erste Ecke und Zahl der Ecken je Teil; wirft bei falscher Länge
export function teileDesModells(laenge) {
  if (laenge !== MODELL.bytes) throw new Error(`Modell: ${laenge} statt ${MODELL.bytes} Bytes`);
  return { fest: { erste: 0, anzahl: MODELL.ecken.fest }, rotor: { erste: MODELL.ecken.fest, anzahl: MODELL.ecken.rotor } };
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

// ---------- Szene aus dem Modell der Ansicht (m.szene = {fluss, preisstufe} aus detailmodell.mjs). Den echten Wind- oder Gasanteil
// im Netz kennt die Anzeige nicht; der Strompreis steht dafür: günstig = viel Wind, teuer = das Gaskraftwerk läuft.
const glatt = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const UMLAUF_GUENSTIG_S = 3; // eine Umdrehung des Rotors bei Preisstufe 0 …
export const UMLAUF_TEUER_S = 10; // … und bei Preisstufe 1; die Drehzahl dazwischen gleichmäßig
export const GAS_AB = 0.35; // Gaskraftwerk: Stärke 0 bis zu dieser Preisstufe …
export const GAS_VOLL = 0.75; // … und 1 ab dieser, dazwischen weicher Übergang
export const FENSTER_MIN = 0.25; // Hallenfenster bei Stärke 0: schwach, nicht aus
export const ROLLEN = Object.freeze(['wind', 'kraftwerk', 'haus']);
const stufeVon = (p) => (typeof p === 'number' && Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0.5);
export const drehzahl = (p) => { const s = stufeVon(p); return (1 - s) / UMLAUF_GUENSTIG_S + s / UMLAUF_TEUER_S; }; // Umdrehungen je s
export const gasStaerke = (p) => glatt(GAS_AB, GAS_VOLL, stufeVon(p));
// Lichtstücke je Rolle: Helligkeit (0 = keine), Farbe ('nimmt' orange | 'gibt' grün), rückwärts (vom Bildrand zum Mast)
export function stueckeJeRolle(fluss, k) {
  if (fluss === 'bezug') {
    return { wind: { hell: 1 - 0.8 * k, farbe: 'nimmt', rueck: false }, kraftwerk: { hell: 0.2 + 0.8 * k, farbe: 'nimmt', rueck: false }, haus: { hell: 1, farbe: 'nimmt', rueck: false } };
  }
  if (fluss === 'einspeisung') {
    return { wind: { hell: 0, farbe: 'gibt', rueck: true }, kraftwerk: { hell: 0, farbe: 'gibt', rueck: true }, haus: { hell: 1, farbe: 'gibt', rueck: true } };
  }
  const aus = { hell: 0, farbe: 'nimmt', rueck: false };
  return { wind: aus, kraftwerk: aus, haus: aus };
}
export function zustand(szene) {
  const s = szene && typeof szene === 'object' ? szene : {};
  const fluss = s.fluss === 'bezug' || s.fluss === 'einspeisung' || s.fluss === 'ruht' ? s.fluss : null;
  const p = stufeVon(s.preisstufe);
  const k = gasStaerke(p);
  const je = stueckeJeRolle(fluss, k);
  return Object.freeze({
    fluss, preisstufe: p, drehzahl: drehzahl(p), gruen: 1 - p, k,
    orange: k, fenster: FENSTER_MIN + (1 - FENSTER_MIN) * k, dampf: k,
    seile: Object.freeze(MODELL.seile.map((x) => Object.freeze({ ...je[x.rolle] }))),
    stuecke: MODELL.seile.some((x) => je[x.rolle].hell > 0),
  });
}

// ---------- Entwurfsfläche 1280 × 800: die linke Spalte (bis x 540) zwischen Kopf (y 96) und den Zahlen darunter (ab y 566).
// Ohne Preisverlauf steht dieselbe Fläche verkleinert in der Mitte (detail.mjs); gerechnet wird immer in dieser Fläche.
export const FLAECHE = Object.freeze({ x: 0, y: 96, b: 540, h: 456 });
// Hauptpunkt und Brennweite in Entwurfspixeln: die Szene der Ausgangslage füllt die Fläche mit Rand (wie im Probebild, dort 1200 px
// je 36 mm bei 70 mm Brennweite, die Scheibe nimmt 92 % der Breite ein)
export const HAUPT = Object.freeze({ x: 260, y: 336 });
export const F_PX = 1100;
// Ziehen in der ganzen Fläche (die Bedienflächen rechts beginnen bei x 572)
export const ZIEHFLAECHE = Object.freeze({ x0: FLAECHE.x, x1: FLAECHE.x + FLAECHE.b, y0: FLAECHE.y, y1: FLAECHE.y + FLAECHE.h });
// Umriss (Meter) als Punkte: Rand der Scheibe oben und unten, Kreis der Blattspitzen, Turm, Mast, Enden der Seile nach vorn und die
// Räume, die der Dampf einnimmt. Dreht man so, dass der Umriss über den Rahmen hinausreichte, wird das Bild verschoben und
// nötigenfalls verkleinert statt abgeschnitten.
const kreis = (m, ax, ay, r, n) => Array.from({ length: n }, (_, i) => { const w = (i / n) * 2 * Math.PI; return P3([0, 1, 2].map((k) => m[k] + r * (Math.cos(w) * ax[k] + Math.sin(w) * ay[k]))); });
const quader = (lo, hi) => Array.from({ length: 8 }, (_, i) => P3([(i & 1 ? hi : lo)[0], (i & 2 ? hi : lo)[1], (i & 4 ? hi : lo)[2]]));
const RQ = (() => { const a = MODELL.rotor.achse; const q = [-a[1], a[0], 0]; const l = Math.hypot(q[0], q[1]); return [q[0] / l, q[1] / l, 0]; })();
export const UMRISS = Object.freeze([
  ...kreis([0, 0, 0], [1, 0, 0], [0, 1, 0], MODELL.scheibe.radius, 36),
  ...kreis([0, 0, -0.03], [1, 0, 0], [0, 1, 0], MODELL.scheibe.radius, 36),
  ...kreis(MODELL.rotor.nabe, RQ, [0, 0, 1], MODELL.rotor.radius + 0.01, 36),
  ...MODELL.seile.filter((s) => s.rolle === 'haus').map((s) => s.punkte[s.punkte.length - 1]),
  P3([-0.08, -0.62, 0.68]),
  ...quader([0.55, -0.27, 0.15], [1.1, -0.05, 0.78]), // Dampf über den Kühlzellen
  ...quader([0.6, 0.12, 0.88], [0.98, 0.36, 1.5]), // Dampf über dem Schornstein
]);
export const RAHMEN = Object.freeze({ x0: 10, x1: 530, y0: 102, y1: 548 });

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
const NAH = 3.2; const FERN = 8.8; // eng um die Szene (Abstand 5,9 m, Szene im Umkreis von 2,2 m um das Ziel)
export const grenzeNick = (nick) => Math.max(EL_MIN - EL0, Math.min(EL_MAX - EL0, nick));

// Lage des Bildes so, dass der Umriss im Rahmen bleibt (wie in den Ansichten „Wärmepumpe“ und „Wallbox“): {s, dx, dy}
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
  // rechts und oben der Kamera in der Welt (für Flächen, die zur Kamera schauen: Dampf, Lichtstücke)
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
// Mitte und Höhe der Szene im Bild der Ausgangslage (Öffnen: die Szene wächst aus dem Ring der Übersicht): Mitte am Mast, Höhe vom
// vorderen Rand der Scheibe bis zur Spitze des oberen Blatts
const K0 = kamera(0, 0);
const OBEN = bild(K0.vp, [MODELL.rotor.nabe[0], MODELL.rotor.nabe[1], MODELL.rotor.nabe[2] + MODELL.rotor.radius]);
const UNTEN = bild(K0.vp, [0, -MODELL.scheibe.radius, -0.03]);
export const HEIM = Object.freeze({
  mitte: Object.freeze(bild(K0.vp, [MODELL.mast.fuss[0], MODELL.mast.fuss[1], MODELL.mast.hoehe / 2])),
  hoehe: Math.hypot(OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]),
});

// ---------- Rotor: dreht um die Achse der Nabe, im Uhrzeigersinn von vorn (Blick entgegen der Achse): der Winkel um die Achse
// nimmt ab. Winkel in Umdrehungen (laufend aufsummiert, damit eine neue Drehzahl keinen Sprung macht).
export function rotorMatrix(umdrehungen) {
  const w = -2 * Math.PI * (Number(umdrehungen) || 0);
  const a = MODELL.rotor.achse; const c = Math.cos(w); const s = Math.sin(w); const t = 1 - c;
  const [x, y, z] = norm(a);
  // Drehung (Rodrigues), Spalten zuerst
  const R = [t * x * x + c, t * x * y + s * z, t * x * z - s * y, t * x * y - s * z, t * y * y + c, t * y * z + s * x, t * x * z + s * y, t * y * z - s * x, t * z * z + c];
  const m = MODELL.rotor.nabe;
  const tx = m[0] - (R[0] * m[0] + R[3] * m[1] + R[6] * m[2]);
  const ty = m[1] - (R[1] * m[0] + R[4] * m[1] + R[7] * m[2]);
  const tz = m[2] - (R[2] * m[0] + R[5] * m[1] + R[8] * m[2]);
  return new Float32Array([R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, tx, ty, tz, 1]);
}
export const wende = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];

// ---------- Seile: Lage entlang der Mittellinie (0 am Anfang = Windrad, Kraftwerk bzw. Mast; 1 am Ende = Mast bzw. Bildrand)
const LAENGEN = MODELL.seile.map((x) => { const l = [0]; for (let i = 1; i < x.punkte.length; i++) l.push(l[i - 1] + Math.hypot(...sub(x.punkte[i], x.punkte[i - 1]))); return l; });
export const SEIL_LAENGE = Object.freeze(LAENGEN.map((l) => l[l.length - 1]));
export function seilPunkt(nr, u) {
  const P = MODELL.seile[nr].punkte; const L = LAENGEN[nr];
  const s = Math.max(0, Math.min(1, u)) * L[L.length - 1];
  let i = 1;
  while (i < L.length - 1 && L[i] < s) i++;
  const a = P[i - 1]; const b = P[i]; const t = (s - L[i - 1]) / Math.max(1e-12, L[i] - L[i - 1]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
// Lichtstücke: drei je Seil gleichmäßig verteilt, 2,5 s für eine Seillänge (je Seil, unabhängig von seiner Länge); sie laufen zum
// Haus (u wächst) oder rückwärts (Einspeisung: vom Bildrand zum Mast). Mitten bei u = phase + n/3 (mod 1), rückwärts 1 − das.
export const STUECKE = 3;
export const STUECK_S = 2.5;
export const STUECK_M = 0.075; // Länge eines Stücks in Metern (auf kurzen und langen Seilen gleich)
export const stueckLaenge = (nr) => Math.min(0.3, STUECK_M / SEIL_LAENGE[nr]); // in Teilen der Seillänge
export const stueckPhase = (T) => ((T / STUECK_S) % 1 + 1) % 1;
export function stueckMitten(T, rueck) {
  const ph = stueckPhase(T);
  return Array.from({ length: STUECKE }, (_, n) => { const u = (ph + n / STUECKE) % 1; return rueck ? (1 - u) % 1 : u; }).sort((a, b) => a - b);
}
// Ein- und Ausblenden an den Enden der Seile (nicht am Mast: dort geht es auf dem nächsten Seil weiter)
export const stueckRand = (u) => glatt(0, 0.05, u) * glatt(0, 0.05, 1 - u);

// ---------- Dampf: weiche, aufsteigende Schwaden aus Flächen, die zur Kamera schauen (in netz3d.mjs mit weichem Rand gezeichnet).
// Je Quelle eine Reihe von Wolken, jede steigt in LEBEN s auf, wird größer und dünner und treibt leicht nach rechts hinten (wie im
// Probebild). Die Wolken einer Quelle sind gleichmäßig über ihr Leben verteilt: zu jeder Zeit steht eine ganze Schwade.
export const DAMPF = Object.freeze({
  kuehlzelle: Object.freeze({ wolken: 7, leben: 4.2, steigen: 0.46, treiben: P3([0.06, 0.04]), r0: 0.045, r1: 0.15, dichte: 1.5 }),
  schornstein: Object.freeze({ wolken: 9, leben: 5.2, steigen: 0.46, treiben: P3([0.15, 0.05]), r0: 0.045, r1: 0.18, dichte: 1.0 }),
});
// Wolken zur Zeit T (s) bei Stärke k, von hinten nach vorn (gesehen von auge) sortiert: {p, r, a (Deckkraft), saat, alter, quelle, nr}
export function dampfWolken(T, k, auge) {
  if (!(k > 0.002)) return [];
  const aus = [];
  MODELL.dampf.forEach((q, qi) => {
    const D = DAMPF[q.quelle];
    for (let i = 0; i < D.wolken; i++) {
      const saat = qi * 17 + i * 5.3;
      const alter = ((T / D.leben + i / D.wolken + qi * 0.137) % 1 + 1) % 1;
      const h = D.steigen * (0.15 + 0.85 * Math.pow(alter, 0.85));
      const wackel = 0.012 * Math.sin(saat * 1.7 + alter * 5.0);
      const p = [q.ort[0] + D.treiben[0] * alter + wackel, q.ort[1] + D.treiben[1] * alter, q.ort[2] + h];
      const r = (D.r0 + (D.r1 - D.r0) * Math.pow(alter, 0.8)) * (0.75 + 0.25 * k);
      const a = D.dichte * k * glatt(0, 0.08, alter) * Math.pow(1 - alter, 1.25);
      aus.push({ p, r, a, saat, alter, quelle: qi, nr: i });
    }
  });
  const d = (w) => (auge ? Math.hypot(...sub(w.p, auge)) : 0);
  return aus.sort((x, y) => d(y) - d(x));
}

// ---------- Ziehen, Nachlauf, Rückkehr (wie in den Ansichten „Wärmepumpe“ und „Wallbox“, mit den Grenzen dieser Kamera)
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
