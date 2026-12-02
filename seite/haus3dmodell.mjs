// Ansicht „Haus“ in echtem 3D: reine Rechnung ohne DOM (Modell, Szene aus Verbrauch und Speicher, Kamera, Grenzen, Lichtstücke auf
// den Kabeln, Ziehen mit Nachlauf und Rückkehr). Gezeichnet wird in haus3d.mjs. Welt in Metern, z nach oben, die Kamera steht vorn
// (−y); die Szene ist ein Schaubild ohne echten Maßstab (die drei MultiPlus-II sind viel größer als das Haus). Matrizen als
// Float32Array, Spalten zuerst. Matrizen und die Ziehkonstanten kommen aus wp3dmodell.mjs (Ansicht „Wärmepumpe“, dort unverändert),
// damit sich alle 3D-Ansichten gleich anfühlen; die Farben der Lichtstücke aus modell.mjs (wie die Ringe der Übersicht).
import { mal, blick, kegel, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS } from './wp3dmodell.mjs';
import { FARBE } from './modell.mjs';

export { mal, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS };

// ---------- Modell (seite/bild/haus/modell.bin; Zahlen aus dem Paket modell.json, die JSON wird nicht ausgeliefert)
// Je Ecke 10 Bytes: Lage in Millimetern Int16 ×3 (Versatz 0), Normale Int8 ×3 mit 127 = 1 (Versatz 6), Stoffnummer Uint8 (Versatz 9).
// Dreiecke ohne Index, zwei Gruppen: erst „fest“ (Scheibe, Haus, Module, Anbau, Wandscheibe, Kabel, Lampen), dann „geraet“: ein
// MultiPlus-II im eigenen Ursprung (Unterkante, Rückseite, Mitte), dreimal gezeichnet an den Orten GERAETE.
const P3 = (a) => Object.freeze(a);
const kabel = (rolle, dicke, punkte) => Object.freeze({ rolle, dicke, punkte: Object.freeze(punkte.map(P3)) });
export const MODELL = Object.freeze({
  weg: '/bild/haus/modell.bin',
  bytesJeEcke: 10,
  ecken: Object.freeze({ fest: 21216, geraet: 12213 }),
  bytes: 334290,
  stoffe: Object.freeze(['boden', 'dachblau', 'modul', 'putz', 'dunkel', 'stahl', 'fenster', 'dach', 'wand', 'blau', 'kunststoff', 'schild', 'metall', 'kabel', 'licht_gruen']),
  geraete: Object.freeze([P3([0.51, -0.29, 0.15]), P3([0.8, -0.29, 0.15]), P3([1.09, -0.29, 0.15])]),
  geraet: Object.freeze({ massstab: 0.78, breite: 0.2512, hoehe: 0.4407, tiefe: 0.1162 }),
  lampen: Object.freeze([P3([0.4515, -0.398, 0.3372]), P3([0.7415, -0.398, 0.3372]), P3([1.0315, -0.398, 0.3372])]),
  // Mittellinien der sechs Kabel in Flussrichtung: „haus“ vom Gerät (unten heraus) über die Scheibe zur Ecke des Hauses,
  // „speicher“ vom Bildrand vorn (Batterie) in das Gerät
  kabel: Object.freeze([
    kabel('haus', 0.008, [
      [0.4788, -0.36, 0.14], [0.4784, -0.3609, 0.1203], [0.4773, -0.3634, 0.1031], [0.4757, -0.3675, 0.0883], [0.4738, -0.373, 0.0755], [0.4717, -0.3798, 0.0646],
      [0.4697, -0.3877, 0.0555], [0.4679, -0.3967, 0.0479], [0.4665, -0.4065, 0.0416], [0.4656, -0.4171, 0.0364], [0.4655, -0.4283, 0.0322], [0.4663, -0.44, 0.0287],
      [0.4675, -0.4517, 0.0258], [0.4689, -0.4631, 0.0236], [0.47, -0.4736, 0.0218], [0.4704, -0.4829, 0.0206], [0.4697, -0.4905, 0.0197], [0.4675, -0.4959, 0.019],
      [0.4633, -0.4987, 0.0187], [0.4569, -0.4985, 0.0185], [0.4477, -0.4948, 0.0183], [0.4355, -0.4874, 0.0182], [0.4206, -0.4768, 0.0182], [0.4036, -0.4635, 0.0182],
      [0.3848, -0.4482, 0.0183], [0.3648, -0.4316, 0.0184], [0.344, -0.4142, 0.0187], [0.3229, -0.3969, 0.019], [0.302, -0.3801, 0.0195], [0.2817, -0.3645, 0.0202],
      [0.2625, -0.3508, 0.021], [0.2449, -0.3395, 0.022], [0.2286, -0.3304, 0.0232], [0.2138, -0.3233, 0.0248], [0.2001, -0.318, 0.0267], [0.1875, -0.3142, 0.0291],
      [0.1758, -0.3116, 0.032], [0.165, -0.3101, 0.0355], [0.1548, -0.3093, 0.0396], [0.1452, -0.309, 0.0444], [0.136, -0.309, 0.05],
    ]),
    kabel('speicher', 0.01, [
      [0.477, -1.3, 0.02], [0.4978, -1.1602, 0.02], [0.5147, -1.0395, 0.0201], [0.5279, -0.9361, 0.0203], [0.538, -0.8482, 0.0208], [0.5454, -0.7738, 0.0216],
      [0.5505, -0.711, 0.0227], [0.5536, -0.6582, 0.0243], [0.5552, -0.6133, 0.0264], [0.5558, -0.5745, 0.0291], [0.5556, -0.54, 0.0325], [0.5552, -0.5082, 0.0367],
      [0.5545, -0.479, 0.0418], [0.5537, -0.4526, 0.048], [0.5528, -0.4291, 0.0556], [0.5519, -0.4087, 0.0647], [0.551, -0.3917, 0.0755], [0.5502, -0.3781, 0.0883],
      [0.5496, -0.3682, 0.1031], [0.5492, -0.3621, 0.1203], [0.549, -0.36, 0.14],
    ]),
    kabel('haus', 0.008, [
      [0.7688, -0.36, 0.14], [0.7683, -0.3609, 0.1203], [0.7669, -0.3635, 0.1031], [0.7643, -0.3677, 0.0883], [0.7604, -0.3734, 0.0755], [0.7551, -0.3806, 0.0646],
      [0.7482, -0.3892, 0.0555], [0.7396, -0.399, 0.0479], [0.7292, -0.4099, 0.0416], [0.7167, -0.422, 0.0364], [0.7022, -0.435, 0.0322], [0.6854, -0.4489, 0.0287],
      [0.6667, -0.4631, 0.0258], [0.6462, -0.4772, 0.0236], [0.6242, -0.4905, 0.0218], [0.601, -0.5027, 0.0206], [0.5769, -0.5131, 0.0197], [0.552, -0.5212, 0.019],
      [0.5268, -0.5265, 0.0187], [0.5013, -0.5284, 0.0185], [0.476, -0.5265, 0.0183], [0.451, -0.5204, 0.0182], [0.4265, -0.5105, 0.0182], [0.4024, -0.4977, 0.0182],
      [0.3791, -0.4825, 0.0183], [0.3565, -0.4657, 0.0184], [0.3346, -0.4481, 0.0187], [0.3138, -0.4302, 0.019], [0.2939, -0.4129, 0.0195], [0.2751, -0.3967, 0.0202],
      [0.2575, -0.3825, 0.021], [0.2412, -0.3707, 0.022], [0.2261, -0.3612, 0.0232], [0.212, -0.3539, 0.0248], [0.199, -0.3484, 0.0267], [0.1868, -0.3444, 0.0291],
      [0.1755, -0.3418, 0.032], [0.1648, -0.3401, 0.0355], [0.1548, -0.3393, 0.0396], [0.1452, -0.339, 0.0444], [0.136, -0.339, 0.05],
    ]),
    kabel('speicher', 0.01, [
      [0.68, -1.3, 0.02], [0.7132, -1.1602, 0.02], [0.7412, -1.0395, 0.0201], [0.7645, -0.9361, 0.0203], [0.7835, -0.8482, 0.0208], [0.7987, -0.7738, 0.0216],
      [0.8106, -0.711, 0.0227], [0.8197, -0.6582, 0.0243], [0.8264, -0.6133, 0.0264], [0.8313, -0.5745, 0.0291], [0.8347, -0.54, 0.0325], [0.8372, -0.5082, 0.0367],
      [0.8389, -0.479, 0.0418], [0.84, -0.4526, 0.048], [0.8405, -0.4291, 0.0556], [0.8405, -0.4087, 0.0647], [0.8403, -0.3917, 0.0755], [0.8399, -0.3781, 0.0883],
      [0.8395, -0.3682, 0.1031], [0.8391, -0.3621, 0.1203], [0.839, -0.36, 0.14],
    ]),
    kabel('haus', 0.008, [
      [1.0588, -0.36, 0.14], [1.0583, -0.3609, 0.1203], [1.0565, -0.3635, 0.1031], [1.0528, -0.3679, 0.0883], [1.047, -0.3739, 0.0755], [1.0384, -0.3815, 0.0646],
      [1.0267, -0.3906, 0.0555], [1.0113, -0.4012, 0.0479], [0.9919, -0.4133, 0.0416], [0.9679, -0.4268, 0.0364], [0.9389, -0.4417, 0.0322], [0.9046, -0.4577, 0.0287],
      [0.8659, -0.4744, 0.0258], [0.8235, -0.4912, 0.0236], [0.7784, -0.5074, 0.0218], [0.7317, -0.5225, 0.0206], [0.6841, -0.5357, 0.0197], [0.6366, -0.5465, 0.019],
      [0.5902, -0.5543, 0.0187], [0.5458, -0.5584, 0.0185], [0.5043, -0.5582, 0.0183], [0.4665, -0.5533, 0.0182], [0.4323, -0.5443, 0.0182], [0.4013, -0.5318, 0.0182],
      [0.3734, -0.5168, 0.0183], [0.3481, -0.4999, 0.0184], [0.3253, -0.4819, 0.0187], [0.3046, -0.4636, 0.019], [0.2858, -0.4456, 0.0195], [0.2685, -0.4289, 0.0202],
      [0.2525, -0.4141, 0.021], [0.2376, -0.4019, 0.022], [0.2235, -0.3921, 0.0232], [0.2103, -0.3845, 0.0248], [0.1979, -0.3787, 0.0267], [0.1862, -0.3746, 0.0291],
      [0.1752, -0.3719, 0.032], [0.1647, -0.3702, 0.0355], [0.1547, -0.3693, 0.0396], [0.1452, -0.369, 0.0444], [0.136, -0.369, 0.05],
    ]),
    kabel('speicher', 0.01, [
      [0.883, -1.3, 0.02], [0.9286, -1.1602, 0.02], [0.9678, -1.0395, 0.0201], [1.0011, -0.9361, 0.0203], [1.029, -0.8482, 0.0208], [1.052, -0.7738, 0.0216],
      [1.0708, -0.711, 0.0227], [1.0858, -0.6582, 0.0243], [1.0976, -0.6133, 0.0264], [1.1068, -0.5745, 0.0291], [1.1139, -0.54, 0.0325], [1.1193, -0.5082, 0.0367],
      [1.1234, -0.479, 0.0418], [1.1262, -0.4526, 0.048], [1.1281, -0.4291, 0.0556], [1.1292, -0.4087, 0.0647], [1.1296, -0.3917, 0.0755], [1.1296, -0.3781, 0.0883],
      [1.1294, -0.3682, 0.1031], [1.1291, -0.3621, 0.1203], [1.129, -0.36, 0.14],
    ]),
  ]),
  haus: Object.freeze({ first_hoehe: 0.2928, wandhoehe: 0.191, mitte: P3([-0.2969, 0.2939, 0.282]) }),
  wand: Object.freeze({ mitte: P3([0.8, -0.265, 0.33]), breite: 0.94, hoehe: 0.66, tiefe: 0.05 }),
  scheibe: Object.freeze({ radius: 1.38, oben: 0.0 }),
  ziel: P3([0.0, 0.0, 0.2]),
  kamera: P3([1.0894, -4.3693, 2.5943]),
  brennweite: 70, // mm bei 36 mm Bildbreite (Probebild)
});

// Schattenbild der Scheibe (seite/bild/haus/schatten.png; Zahlen aus dem Paket ao.json): der Boden von oben, Textur-u = (x − mitte[0]) /
// groesse + 0,5 nach rechts, v = (y − mitte[1]) / groesse + 0,5 nach hinten (Bild oben = v 1)
export const SCHATTEN = Object.freeze({ ebene: 'z', hoehe: 0.0, mitte: Object.freeze([0.0, 0.0]), groesse: 2.8091 });

// Teile der Binärdatei: erste Ecke und Zahl der Ecken je Gruppe; wirft bei falscher Länge
export function teileDesModells(laenge) {
  if (laenge !== MODELL.bytes) throw new Error(`Modell: ${laenge} statt ${MODELL.bytes} Bytes`);
  return { fest: { erste: 0, anzahl: MODELL.ecken.fest }, geraet: { erste: MODELL.ecken.fest, anzahl: MODELL.ecken.geraet } };
}
// Eine Ecke lesen: Lage in Metern (im Ursprung der Gruppe), Normale, Stoffnummer
export function ecke(dv, i) {
  const o = i * MODELL.bytesJeEcke;
  return {
    p: [dv.getInt16(o, true) / 1000, dv.getInt16(o + 2, true) / 1000, dv.getInt16(o + 4, true) / 1000],
    n: [dv.getInt8(o + 6) / 127, dv.getInt8(o + 7) / 127, dv.getInt8(o + 8) / 127],
    s: dv.getUint8(o + 9),
  };
}

// ---------- Szene aus dem Modell der Ansicht (m.szene = {staerke, speicher} aus detailmodell.mjs)
// staerke: Verbrauch je 15 kW (drei Geräte zu 5 kVA) 0–1, unter der Schwelle 0, ohne Wert null
// speicher: 'entlaedt' | 'laedt' | 'ruht' | null wie der Ring „Speicher“ der Übersicht
const glatt = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const STUECK_LANGSAM_S = 4; // eine Kabellänge bei kleiner Stärke …
export const STUECK_SCHNELL_S = 1.5; // … und bei voller; dazwischen gleichmäßig
export const SPEICHER_S = 2.5; // Lichtstücke am Speicher: fester Takt (der Verbrauch sagt nichts über die Leistung des Speichers)
export const SPEICHER_HELL = 0.8;
export const FENSTER_MIN = 0.25; // Helligkeit der Fenster: 0,25 + 0,75 × Stärke …
export const FENSTER_OHNE = 0.15; // … ohne Wert schwach
export const staerkeVon = (s) => (typeof s === 'number' && Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : null);
export const stueckDauer = (st) => STUECK_LANGSAM_S - (STUECK_LANGSAM_S - STUECK_SCHNELL_S) * (staerkeVon(st) || 0); // s je Kabellänge
export const stueckHell = (st) => { const s = staerkeVon(st); return s ? 0.35 + 0.65 * s : 0; };
export const fensterHell = (st) => { const s = staerkeVon(st); return s === null ? FENSTER_OHNE : FENSTER_MIN + (1 - FENSTER_MIN) * s; };
// Farbe (#rrggbb) der Lichtstücke am Speicher: dieselbe wie der Speicher-Ring der Übersicht (entlädt orange, lädt grün)
export const SPEICHER_FARBE = Object.freeze({ entlaedt: FARBE.nimmt, laedt: FARBE.gibt });
export const HAUS_FARBE = FARBE.nimmt; // Strom ins Haus: orange wie der Ring „Haus“ der Übersicht
const SPEICHER = ['entlaedt', 'laedt', 'ruht'];
export function zustand(szene) {
  const o = szene && typeof szene === 'object' ? szene : {};
  const st = staerkeVon(o.staerke);
  const sp = SPEICHER.includes(o.speicher) ? o.speicher : null;
  const haus = st !== null && st > 0;
  const speicher = sp === 'entlaedt' || sp === 'laedt';
  return Object.freeze({
    staerke: st, speicherArt: sp,
    fenster: fensterHell(st),
    lampe: st !== null ? 1 : 0, // grün, sobald ein Verbrauchswert da ist
    // Kabel zum Haus: vom Gerät ins Haus, Tempo und Helligkeit aus der Stärke
    haus, dauer: stueckDauer(st), hell: stueckHell(st),
    // Kabel zum Speicher: entlädt vom Bildrand zu den Geräten (Richtung +1), lädt umgekehrt (−1)
    speicher, speicherDauer: SPEICHER_S, speicherHell: speicher ? SPEICHER_HELL : 0, richtung: sp === 'laedt' ? -1 : sp === 'entlaedt' ? 1 : 0,
    speicherFarbe: speicher ? SPEICHER_FARBE[sp] : null,
    stuecke: haus || speicher,
  });
}

// ---------- Entwurfsfläche 1280 × 800: die linke Spalte (bis x 540) zwischen Kopf (y 96) und den Zahlen darunter (ab y 612), wie in
// den Ansichten „Wallbox“ und „PV“; gerechnet wird immer in dieser Fläche.
export const FLAECHE = Object.freeze({ x: 0, y: 96, b: 540, h: 504 });
// Hauptpunkt und Brennweite in Entwurfspixeln (das Probebild hat 1200 px je 36 mm bei 70 mm Brennweite: 2333 px; hier auf die Breite
// der Fläche, damit die Scheibe die Breite füllt)
export const HAUPT = Object.freeze({ x: 268, y: 374 });
export const F_PX = 938;
// Ziehen in der ganzen Fläche (die rechte Spalte beginnt bei x 572)
export const ZIEHFLAECHE = Object.freeze({ x0: FLAECHE.x, x1: FLAECHE.x + FLAECHE.b, y0: FLAECHE.y, y1: FLAECHE.y + FLAECHE.h });
// Umriss (Meter) als Punkte: Rand der Scheibe oben und unten, Haus mit Dach und Anbau, Wandscheibe, Geräte, Enden der Kabel nach
// vorn. Dreht man so, dass der Umriss über den Rahmen hinausreichte, wird das Bild verschoben und nötigenfalls verkleinert.
const kreis = (m, r, n) => Array.from({ length: n }, (_, i) => { const w = (i / n) * 2 * Math.PI; return P3([m[0] + r * Math.cos(w), m[1] + r * Math.sin(w), m[2]]); });
const quader = (lo, hi) => Array.from({ length: 8 }, (_, i) => P3([(i & 1 ? hi : lo)[0], (i & 2 ? hi : lo)[1], (i & 4 ? hi : lo)[2]]));
const RU = MODELL.scheibe.radius / Math.cos(Math.PI / 36); // Vieleck um den Kreis (nicht in ihm)
const G = MODELL.geraet;
export const UMRISS = Object.freeze([
  ...kreis([0, 0, 0], RU, 36),
  ...kreis([0, 0, -0.03], RU, 36),
  ...quader([-1.23, -0.6, 0], [0.17, 0.83, 0.3]), // Haus, Dach, Module, Anbau
  ...quader([0.32, -0.3, 0], [1.28, -0.23, 0.67]), // Wandscheibe
  ...MODELL.geraete.flatMap((g) => quader([g[0] - G.breite / 2 - 0.005, g[1] - G.tiefe - 0.005, g[2]], [g[0] + G.breite / 2 + 0.005, g[1], g[2] + G.hoehe + 0.005])),
  ...MODELL.kabel.filter((k) => k.rolle === 'speicher').flatMap((k) => { const e = k.punkte[0]; return quader(e.map((x) => x - 0.02), e.map((x) => x + 0.02)); }),
]);
export const RAHMEN = Object.freeze({ x0: 10, x1: 530, y0: 104, y1: 596 });

// ---------- Vektoren
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- Kamera: Gieren (um die senkrechte Achse durch das Ziel) und Neigen (Höhe über der Waagrechten), Abstand fest
const V0 = sub(MODELL.kamera, MODELL.ziel);
export const ABSTAND = Math.hypot(V0[0], V0[1], V0[2]);
export const AZ0 = Math.atan2(V0[1], V0[0]);
export const EL0 = Math.asin(V0[2] / ABSTAND);
// Grenzen der Höhe: knapp über der Scheibe (nie darunter) bis steil von oben
export const EL_MIN = 0.05;
export const EL_MAX = 1.3;
const NAH = 3.3; const FERN = 7.2; // eng um die Szene (Abstand 5,1 m, Szene im Umkreis von 1,4 m um das Ziel)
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
// vorderen Rand der Scheibe bis zur Oberkante der Wandscheibe
const K0 = kamera(0, 0);
const W = MODELL.wand;
const OBEN = bild(K0.vp, [W.mitte[0], W.mitte[1], W.mitte[2] + W.hoehe / 2]);
const UNTEN = bild(K0.vp, [0, -MODELL.scheibe.radius, -0.03]);
export const HEIM = Object.freeze({
  mitte: Object.freeze(bild(K0.vp, MODELL.ziel)),
  hoehe: Math.hypot(OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]),
});

// ---------- Kabel: Lage entlang der Mittellinie (0 am Anfang, 1 am Ende, in Flussrichtung von modell.json)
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
// Lichtstücke: drei je Kabel gleichmäßig verteilt; eine Kabellänge in zustand().dauer bzw. speicherDauer s (je Kabel, unabhängig von
// seiner Länge). Die Phasen (0–1) werden in haus3d.mjs laufend aufsummiert (eine neue Stärke ändert nur das Tempo, ohne Sprung).
// Mitten bei u = phase + n/3; Richtung −1 (Speicher lädt) läuft gegen die Linie: u = 1 − (phase + n/3).
export const STUECKE = 3;
export const STUECK_M = 0.1; // Länge eines Stücks in Metern (auf kurzen und langen Kabeln gleich)
export const stueckLaenge = (nr) => Math.min(0.3, STUECK_M / KABEL_LAENGE[nr]); // in Teilen der Kabellänge
export const stueckPhase = (T, dauer) => ((T / dauer) % 1 + 1) % 1;
export function stueckMitten(phase, richtung = 1) {
  const ph = ((phase % 1) + 1) % 1;
  return Array.from({ length: STUECKE }, (_, n) => { const u = (ph + n / STUECKE) % 1; return richtung < 0 ? (1 - u) % 1 : u; }).sort((a, b) => a - b);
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
