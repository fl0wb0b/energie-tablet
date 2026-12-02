// Ansicht „Wallbox“ in echtem 3D: reine Rechnung ohne DOM (Modell, Kamera, Grenzen, Ziehen mit Nachlauf und Rückkehr, Bogen im
// Leuchtring, Lichtstücke auf dem Kabel). Gezeichnet wird in wb3d.mjs. Welt in Metern, z nach oben, die Front der Wallbox zeigt
// nach −y; Matrizen als Float32Array, Spalten zuerst. Matrizen und die Ziehkonstanten kommen aus wp3dmodell.mjs (Ansicht
// „Wärmepumpe“, dort unverändert), damit sich beide Ansichten gleich anfühlen.
import { mal, blick, kegel, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS } from './wp3dmodell.mjs';

export { mal, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS };

// ---------- Modell (seite/bild/wallbox/modell.bin; Zahlen aus dem Paket modell.json, die JSON wird nicht ausgeliefert)
// Je Ecke 10 Bytes: Lage in Millimetern Int16 ×3 (Versatz 0), Normale Int8 ×3 mit 127 = 1 (Versatz 6), Stoffnummer Uint8 (Versatz 9).
// Dreiecke ohne Index: erst die festen Teile (Wallbox und Wand), dann der Stecker (Typ-2-Stecker, Rippen der Tülle, Kabel).
const P3 = (a) => Object.freeze(a);
export const MODELL = Object.freeze({
  weg: '/bild/wallbox/modell.bin',
  bytesJeEcke: 10,
  ecken: Object.freeze({ fest: 80778, stecker: 10488 }),
  bytes: 912660,
  stoffe: Object.freeze(['blau', 'dunkel', 'ring', 'dose', 'gummi', 'stecker', 'kabel', 'wand']),
  ring: Object.freeze({ mitte: P3([0.0, -0.0475, 0.1783]), radius: 0.0652, achse: P3([0, -1, 0]) }),
  // Mittellinie des Kabels vom Stecker nach unten (zum Auto)
  kabel: Object.freeze([
    [0.0, -0.2585, 0.1422], [0.0, -0.2746, 0.1375], [0.0, -0.2885, 0.1298], [0.0001, -0.3005, 0.1198], [0.0002, -0.3107, 0.1079],
    [0.0004, -0.3194, 0.0947], [0.0007, -0.3267, 0.0807], [0.0011, -0.3329, 0.0663], [0.0016, -0.338, 0.0514], [0.0022, -0.342, 0.0359],
    [0.0029, -0.3451, 0.0196], [0.0037, -0.3473, 0.0023], [0.0047, -0.3485, -0.0162], [0.0057, -0.349, -0.036], [0.0069, -0.3486, -0.057],
    [0.0083, -0.3476, -0.0791], [0.0099, -0.3459, -0.102], [0.0116, -0.3437, -0.1255], [0.0137, -0.341, -0.1495], [0.016, -0.3379, -0.1739],
    [0.0187, -0.3344, -0.1988], [0.0218, -0.3304, -0.2246], [0.0254, -0.3261, -0.2516], [0.0296, -0.3215, -0.2801], [0.0345, -0.3164, -0.3103],
    [0.0402, -0.3111, -0.3429], [0.0473, -0.3053, -0.3793], [0.0562, -0.2992, -0.4213], [0.0676, -0.2927, -0.4705], [0.082, -0.2858, -0.5288],
    [0.1, -0.2785, -0.5978],
  ].map(P3)),
  wallbox: Object.freeze({ breite: 0.2917, tiefe: 0.1219, hoehe: 0.3943 }),
  wand: Object.freeze({ mitte: P3([0.0, 0.091, 0.1771]), breite: 0.86, hoehe: 0.82, tiefe: 0.06 }),
  ziel: P3([0.03, 0.0, 0.0671]),
  kamera: P3([0.9945, -2.3872, 0.429]),
  brennweite: 85, // mm bei 36 mm Bildbreite (Probebild)
});

// Schattenbild der Wand (seite/bild/wallbox/schatten.png; Zahlen aus dem Paket ao.json): die Wand von vorn, Textur-u = (x − mitte[0]) /
// groesse + 0,5 nach rechts, v = (z − mitte[1]) / groesse + 0,5 nach oben (Bild oben = v 1); gilt auf der Vorderseite der Wand
export const SCHATTEN = Object.freeze({ ebene: 'y', tiefe: 0.061, mitte: P3([0.0, 0.177]), groesse: 0.8772 });

// Teile der Binärdatei: erste Ecke und Zahl der Ecken je Teil; wirft bei falscher Länge
export function teileDesModells(laenge) {
  if (laenge !== MODELL.bytes) throw new Error(`Modell: ${laenge} statt ${MODELL.bytes} Bytes`);
  return { fest: { erste: 0, anzahl: MODELL.ecken.fest }, stecker: { erste: MODELL.ecken.fest, anzahl: MODELL.ecken.stecker } };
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

// ---------- Zustände (m.ring.leuchtring): aus = kein Stecker, Leuchtring dunkel; angesteckt = Stecker, Ring ruhig grün;
// lädt = dazu der umlaufende Bogen und die Lichtstücke auf dem Kabel
export function zustand(leuchtring) {
  const z = leuchtring === 'lädt' || leuchtring === 'angesteckt' ? leuchtring : 'frei';
  return Object.freeze({ zustand: z, stecker: z !== 'frei', leuchtet: z !== 'frei', laedt: z === 'lädt' });
}

// ---------- Entwurfsfläche 1280 × 800: die linke Spalte (bis x 540) zwischen Kopf (y 96) und den Zahlen darunter (ab y 600)
export const FLAECHE = Object.freeze({ x: 0, y: 96, b: 540, h: 504 });
// Hauptpunkt und Brennweite in Entwurfspixeln: die Wand steht in der Ausgangslage mittig in der Fläche, etwas größer als im
// Probebild (dort 640 px je 36 mm) – so groß, wie die Fläche mit Rand erlaubt
export const HAUPT = Object.freeze({ x: 256, y: 405 });
export const F_PX = 1350;
// Ziehen nur in der linken Spalte (die Bedienflächen rechts beginnen bei x 572)
export const ZIEHFLAECHE = Object.freeze({ x0: FLAECHE.x, x1: FLAECHE.x + FLAECHE.b, y0: FLAECHE.y, y1: FLAECHE.y + FLAECHE.h });
// Umriss (Meter): Wand, Wallbox und Stecker (das Kabel läuft unten aus dem Bild und zählt nicht). Dreht man so, dass der Umriss
// über den Rahmen hinausreichte, wird das Bild verschoben und nötigenfalls verkleinert statt abgeschnitten.
export const UMRISS = Object.freeze([
  Object.freeze({ min: P3([-0.43, 0.061, -0.233]), max: P3([0.43, 0.121, 0.587]) }),
  Object.freeze({ min: P3([-0.146, -0.061, 0.0]), max: P3([0.146, 0.061, 0.394]) }),
  Object.freeze({ min: P3([-0.038, -0.262, 0.131]), max: P3([0.038, -0.051, 0.214]) }),
]);
export const RAHMEN = Object.freeze({ x0: 8, x1: 532, y0: 104, y1: 592 });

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
// Grenzen der Höhe: etwas von unten (kein Boden) bis fast senkrecht von oben
export const EL_MIN = -0.3;
export const EL_MAX = 1.3;
const NAH = 1.6; const FERN = 3.8; // eng um die Szene (Abstand 2,6 m): genaue Tiefe für die dicht aufeinanderliegenden Teile
export const grenzeNick = (nick) => Math.max(EL_MIN - EL0, Math.min(EL_MAX - EL0, nick));

// Lage des Bildes so, dass der Umriss im Rahmen bleibt (wie in der Ansicht „Wärmepumpe“): {s, dx, dy}
export function einpassen(v) {
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (let i = 0; i < 8 * UMRISS.length; i++) {
    const U = UMRISS[i >> 3];
    const p = [(i & 1 ? U.max : U.min)[0], (i & 2 ? U.max : U.min)[1], (i & 4 ? U.max : U.min)[2]];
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
  return { auge, vp: mal(pr, v), s: e.s, dx: e.dx, dy: e.dy };
}

// Weltpunkt → Entwurfsfläche (Pixel der Bühne 1280 × 800)
export function bild(vp, p) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [FLAECHE.x + (x / w * 0.5 + 0.5) * FLAECHE.b, FLAECHE.y + (0.5 - y / w * 0.5) * FLAECHE.h];
}
// Mitte und Höhe der Wallbox im Bild der Ausgangslage (Öffnen: die Szene wächst aus dem Ring der Übersicht)
const K0 = kamera(0, 0);
const WB_OBEN = bild(K0.vp, [0, -0.061, 0.394]); const WB_UNTEN = bild(K0.vp, [0, -0.061, 0.001]);
export const HEIM = Object.freeze({
  mitte: Object.freeze(bild(K0.vp, MODELL.ring.mitte)),
  hoehe: Math.hypot(WB_OBEN[0] - WB_UNTEN[0], WB_OBEN[1] - WB_UNTEN[1]),
});

// ---------- Leuchtring: Winkel um die Ringachse in einer festen Ebene (RING_X nach rechts, RING_Y nach oben, von vorn gesehen,
// gegen den Uhrzeigersinn wachsend). Der helle Bogen (ein Viertel des Umfangs) läuft im Uhrzeigersinn um, eine Umdrehung in
// 1,6 s, und beginnt wie der Bogen im Symbol der Übersicht (rechts, etwas über der Mitte). Im Shader dieselbe Rechnung.
export const RING_X = Object.freeze(norm(kreuz([0, 0, 1], MODELL.ring.achse)));
export const RING_Y = Object.freeze(kreuz(MODELL.ring.achse, RING_X));
export const BOGEN_S = 1.6;
export const BOGEN_ANTEIL = 0.25;
export const BOGEN_START = 0.32; // rad: Mitte des Bogens zur Zeit 0
const ZWEI_PI = 2 * Math.PI;
const umWinkel = (w) => { const x = ((w + Math.PI) % ZWEI_PI + ZWEI_PI) % ZWEI_PI - Math.PI; return x; };
export const bogenWinkel = (T) => umWinkel(BOGEN_START - ZWEI_PI * (((T / BOGEN_S) % 1 + 1) % 1));
export function ringWinkel(p) {
  const d = sub(p, MODELL.ring.mitte);
  return Math.atan2(punkt(d, RING_Y), punkt(d, RING_X));
}
// Helligkeit des Bogens an einem Punkt des Rings (0 … 1), weicher Rand von WEICH rad
export const BOGEN_WEICH = 0.12;
const glatt = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function imBogen(p, T) {
  const d = Math.abs(umWinkel(ringWinkel(p) - bogenWinkel(T)));
  const h = Math.PI * BOGEN_ANTEIL;
  return 1 - glatt(h - BOGEN_WEICH, h + BOGEN_WEICH, d);
}

// ---------- Kabel: Lage entlang der Mittellinie (0 am Stecker, 1 am unteren Ende)
const KL = (() => { const l = [0]; for (let i = 1; i < MODELL.kabel.length; i++) l.push(l[i - 1] + Math.hypot(...sub(MODELL.kabel[i], MODELL.kabel[i - 1]))); return l; })();
export const KABEL_LAENGE = KL[KL.length - 1];
// Punkt bei Anteil u der Länge
export function kabelPunkt(u) {
  const s = Math.max(0, Math.min(1, u)) * KABEL_LAENGE;
  let i = 1;
  while (i < KL.length - 1 && KL[i] < s) i++;
  const a = MODELL.kabel[i - 1]; const b = MODELL.kabel[i]; const t = (s - KL[i - 1]) / Math.max(1e-12, KL[i] - KL[i - 1]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
// Anteil u des nächsten Punkts der Mittellinie zu p (für jede Ecke des Kabels einmal beim Laden)
export function kabelLage(p) {
  let best = Infinity; let u = 0;
  for (let i = 1; i < MODELL.kabel.length; i++) {
    const a = MODELL.kabel[i - 1]; const ab = sub(MODELL.kabel[i], a); const l2 = punkt(ab, ab);
    const t = Math.max(0, Math.min(1, punkt(sub(p, a), ab) / l2));
    const d = Math.hypot(...sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]));
    if (d < best) { best = d; u = (KL[i - 1] + t * (KL[i] - KL[i - 1])) / KABEL_LAENGE; }
  }
  return u;
}
// Lichtstücke: fünf gleichmäßig verteilt, sie wandern vom Stecker nach unten, 2,5 s für die ganze Länge.
// Mitten bei u = phase + n/5 (mod 1); Länge eines Stücks STUECK_ANTEIL des Abstands; im Shader dieselbe Rechnung.
export const STUECKE = 5;
export const STUECK_S = 2.5;
export const STUECK_ANTEIL = 0.34;
export const stueckPhase = (T) => ((T / STUECK_S) % 1 + 1) % 1;
export function lichtstuecke(T) {
  const ph = stueckPhase(T);
  return Array.from({ length: STUECKE }, (_, n) => (ph + n / STUECKE) % 1).sort((a, b) => a - b);
}
const STUECK_WEICH = 0.06; // weicher Rand in Teilen des Abstands
export function stueckHell(u, T) {
  const x = (u - stueckPhase(T)) * STUECKE;
  const d = Math.abs(x - Math.floor(x + 0.5)); // Abstand zur nächsten Mitte, in Teilen des Abstands
  const h = STUECK_ANTEIL / 2;
  return 1 - glatt(h - STUECK_WEICH, h + STUECK_WEICH, d);
}

// ---------- Ziehen, Nachlauf, Rückkehr (wie in der Ansicht „Wärmepumpe“, mit den Grenzen dieser Kamera)
const DAEMPFUNG = 4.35;
const RUECK_TEMPO = 3.7;
const V_MIN = 0.02;
const NAH_HEIM = 0.0015;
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
