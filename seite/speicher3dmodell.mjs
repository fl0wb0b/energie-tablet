// Ansicht „Speicher“ in echtem 3D: reine Rechnung ohne DOM (Modell, Szene aus Ladestand, Fluss und Stärke, Ladestandsanzeige,
// Schimmer, Kamera, Grenzen, Lichtstücke auf den Kabeln, Ziehen mit Nachlauf und Rückkehr). Gezeichnet wird in speicher3d.mjs. Welt
// in Metern, z nach oben, die Kamera steht vorn (−y); die Szene ist ein Schaubild: ein Batteriemodul auf einer Scheibe, zwei Kabel
// von den Polen hinter der rechten Seite hinunter und nach vorn aus dem Bild. Matrizen als Float32Array, Spalten zuerst. Matrizen
// und die Ziehkonstanten kommen aus wp3dmodell.mjs (Ansicht „Wärmepumpe“, dort unverändert), damit sich alle 3D-Ansichten gleich
// anfühlen; die Farben aus modell.mjs (wie der Bogen des Rings).
import { mal, blick, kegel, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS } from './wp3dmodell.mjs';
import { FARBE } from './modell.mjs';

export { mal, EINHEIT, GIER_JE_PX, NICK_JE_PX, RUECK_MS };

// ---------- Modell (seite/bild/speicher/modell.bin; Zahlen aus dem Paket modell.json, die JSON wird nicht ausgeliefert)
// Je Ecke 10 Bytes: Lage in Millimetern Int16 ×3 (Versatz 0), Normale Int8 ×3 mit 127 = 1 (Versatz 6), Stoffnummer Uint8 (Versatz 9).
// Dreiecke ohne Index, eine Gruppe „fest“. Die leuchtenden Teile der Segmente und die Lichtstücke stehen nicht im Modell: die Seite
// rechnet sie selbst aus Ladestand und Fluss.
const P3 = (a) => Object.freeze(a);
const kabel = (rolle, dicke, punkte) => Object.freeze({ rolle, dicke, punkte: Object.freeze(punkte.map(P3)) });
export const MODELL = Object.freeze({
  weg: '/bild/speicher/modell.bin',
  bytesJeEcke: 10,
  ecken: Object.freeze({ fest: 26964 }),
  bytes: 269640,
  stoffe: Object.freeze(['boden', 'dunkel', 'gehaeuse', 'front', 'segment_aus', 'schwarz', 'rot', 'kabel', 'licht_soc']),
  // zehn Segmente der Ladestandsanzeige: Unterkante des ersten Platzes, Schritt je Segment, Höhe eines Segments (mittig im Platz),
  // Mitte und Breite in x, Ebene (Mitte der 4 mm dicken Segmente) in y
  segmente: Object.freeze({ anzahl: 10, unten: 0.17, schritt: 0.062, hoehe: 0.05, mitte_x: -0.02, breite: 0.24, ebene_y: -0.038 }),
  block: Object.freeze({ mitte: P3([0.0, 0.1, 0.5]), breite: 0.5, tiefe: 0.26, hoehe: 0.92 }),
  lampe: Object.freeze({ ort: P3([0.165, -0.038, 0.71]), radius: 0.009 }),
  // Mittellinien der beiden Kabel vom Pol (oben am Block) über den Bogen hinter der rechten Seite hinunter und nach vorn aus dem
  // Bild, also in Entladerichtung
  kabel: Object.freeze([
    kabel('plus', 0.013, [
      [-0.1, 0.1, 1.025], [-0.0994, 0.1006, 1.0393], [-0.0977, 0.1022, 1.0523], [-0.0949, 0.1048, 1.0639], [-0.0911, 0.1083, 1.0744], [-0.0862, 0.1126, 1.0837],
      [-0.0804, 0.1175, 1.0919], [-0.0737, 0.123, 1.099], [-0.066, 0.129, 1.1052], [-0.0576, 0.1353, 1.1105], [-0.0483, 0.1419, 1.1149], [-0.0383, 0.1487, 1.1185],
      [-0.0276, 0.1555, 1.1213], [-0.0162, 0.1624, 1.1235], [-0.0041, 0.1691, 1.1251], [0.0085, 0.1755, 1.1261], [0.0217, 0.1817, 1.1267], [0.0353, 0.1874, 1.1268],
      [0.0494, 0.1927, 1.1264], [0.0639, 0.1976, 1.1256], [0.0785, 0.2021, 1.1244], [0.0933, 0.2062, 1.1227], [0.1082, 0.21, 1.1205], [0.123, 0.2134, 1.1178],
      [0.1377, 0.2165, 1.1146], [0.1522, 0.2192, 1.1109], [0.1664, 0.2216, 1.1067], [0.1802, 0.2237, 1.1019], [0.1935, 0.2255, 1.0967], [0.2062, 0.227, 1.0908],
      [0.2182, 0.2283, 1.0845], [0.2295, 0.2293, 1.0775], [0.24, 0.23, 1.07], [0.2495, 0.2305, 1.0619], [0.2582, 0.2308, 1.0531], [0.266, 0.2308, 1.0437],
      [0.273, 0.2307, 1.0334], [0.2793, 0.2303, 1.0224], [0.2849, 0.2297, 1.0104], [0.2898, 0.2289, 0.9975], [0.2942, 0.2279, 0.9836], [0.298, 0.2267, 0.9687],
      [0.3013, 0.2253, 0.9526], [0.3041, 0.2238, 0.9353], [0.3066, 0.222, 0.9168], [0.3087, 0.2201, 0.897], [0.3105, 0.218, 0.8758], [0.312, 0.2158, 0.8532],
      [0.3133, 0.2133, 0.8292], [0.3145, 0.2108, 0.8036], [0.3155, 0.208, 0.7766], [0.3164, 0.2051, 0.7485], [0.3172, 0.202, 0.7193], [0.3178, 0.1987, 0.6893],
      [0.3184, 0.1952, 0.6587], [0.3188, 0.1914, 0.6275], [0.3192, 0.1875, 0.596], [0.3194, 0.1833, 0.5644], [0.3196, 0.1789, 0.5329], [0.3198, 0.1742, 0.5015],
      [0.3199, 0.1693, 0.4706], [0.32, 0.1641, 0.4402], [0.32, 0.1586, 0.4105], [0.32, 0.1528, 0.3818], [0.32, 0.1467, 0.3542], [0.32, 0.1403, 0.3278],
      [0.32, 0.1335, 0.3026], [0.3199, 0.1264, 0.2787], [0.3199, 0.1189, 0.256], [0.3197, 0.111, 0.2346], [0.3196, 0.1027, 0.2143], [0.3193, 0.0939, 0.1952],
      [0.319, 0.0846, 0.1772], [0.3185, 0.0748, 0.1604], [0.318, 0.0645, 0.1448], [0.3173, 0.0536, 0.1302], [0.3165, 0.0421, 0.1168], [0.3155, 0.0301, 0.1044],
      [0.3144, 0.0174, 0.0931], [0.3131, 0.004, 0.0829], [0.3117, -0.01, 0.0737], [0.31, -0.0247, 0.0655], [0.3081, -0.0401, 0.0583], [0.3058, -0.0563, 0.0519],
      [0.3032, -0.0731, 0.0464], [0.3002, -0.0906, 0.0417], [0.2966, -0.1087, 0.0377], [0.2925, -0.1276, 0.0344], [0.2878, -0.1471, 0.0316], [0.2824, -0.1673, 0.0294],
      [0.2763, -0.1881, 0.0276], [0.2694, -0.2096, 0.0263], [0.2616, -0.2317, 0.0252], [0.2529, -0.2545, 0.0245], [0.2433, -0.2779, 0.024], [0.2326, -0.302, 0.0236],
      [0.2208, -0.3267, 0.0233], [0.2079, -0.352, 0.0231], [0.1937, -0.3782, 0.0229], [0.1782, -0.4054, 0.0227], [0.1614, -0.4338, 0.0226], [0.143, -0.4635, 0.0224],
      [0.1231, -0.4949, 0.0223], [0.1015, -0.5281, 0.0222], [0.0782, -0.5633, 0.0222], [0.0531, -0.6007, 0.0221], [0.0261, -0.6405, 0.0221], [-0.0028, -0.6828, 0.022],
      [-0.0338, -0.7279, 0.022], [-0.067, -0.776, 0.022], [-0.1023, -0.8272, 0.022], [-0.14, -0.8818, 0.022], [-0.18, -0.94, 0.022],
    ]),
    kabel('minus', 0.013, [
      [0.1, 0.1, 1.025], [0.1006, 0.1006, 1.0393], [0.1022, 0.1022, 1.0523], [0.1049, 0.1048, 1.0639], [0.1085, 0.1083, 1.0744], [0.113, 0.1126, 1.0837],
      [0.1183, 0.1175, 1.0919], [0.1242, 0.123, 1.099], [0.1308, 0.129, 1.1052], [0.138, 0.1353, 1.1105], [0.1456, 0.1419, 1.1149], [0.1536, 0.1487, 1.1185],
      [0.1619, 0.1555, 1.1213], [0.1704, 0.1624, 1.1235], [0.1791, 0.1691, 1.1251], [0.1879, 0.1755, 1.1261], [0.1967, 0.1817, 1.1267], [0.2054, 0.1874, 1.1268],
      [0.214, 0.1927, 1.1264], [0.2225, 0.1976, 1.1256], [0.2309, 0.2021, 1.1244], [0.2391, 0.2062, 1.1227], [0.2471, 0.21, 1.1205], [0.255, 0.2134, 1.1178],
      [0.2627, 0.2165, 1.1146], [0.2702, 0.2192, 1.1109], [0.2774, 0.2216, 1.1067], [0.2844, 0.2237, 1.1019], [0.2911, 0.2255, 1.0967], [0.2976, 0.227, 1.0908],
      [0.3037, 0.2283, 1.0845], [0.3095, 0.2293, 1.0775], [0.315, 0.23, 1.07], [0.3201, 0.2305, 1.0619], [0.3249, 0.2308, 1.0531], [0.3294, 0.2308, 1.0437],
      [0.3336, 0.2307, 1.0334], [0.3374, 0.2303, 1.0224], [0.341, 0.2297, 1.0104], [0.3443, 0.2289, 0.9975], [0.3473, 0.2279, 0.9836], [0.3501, 0.2267, 0.9687],
      [0.3526, 0.2253, 0.9526], [0.3549, 0.2238, 0.9353], [0.357, 0.222, 0.9168], [0.3588, 0.2201, 0.897], [0.3605, 0.218, 0.8758], [0.362, 0.2158, 0.8532],
      [0.3633, 0.2133, 0.8292], [0.3645, 0.2108, 0.8036], [0.3655, 0.208, 0.7766], [0.3664, 0.2051, 0.7485], [0.3672, 0.202, 0.7193], [0.3678, 0.1987, 0.6893],
      [0.3684, 0.1952, 0.6587], [0.3688, 0.1914, 0.6275], [0.3692, 0.1875, 0.596], [0.3694, 0.1833, 0.5644], [0.3696, 0.1789, 0.5329], [0.3698, 0.1742, 0.5015],
      [0.3699, 0.1693, 0.4706], [0.37, 0.1641, 0.4402], [0.37, 0.1586, 0.4105], [0.37, 0.1528, 0.3818], [0.37, 0.1467, 0.3542], [0.37, 0.1403, 0.3278],
      [0.37, 0.1335, 0.3026], [0.3699, 0.1264, 0.2787], [0.3699, 0.1189, 0.256], [0.3697, 0.111, 0.2346], [0.3696, 0.1027, 0.2143], [0.3693, 0.0939, 0.1952],
      [0.369, 0.0846, 0.1772], [0.3685, 0.0748, 0.1604], [0.368, 0.0645, 0.1448], [0.3673, 0.0536, 0.1302], [0.3665, 0.0421, 0.1168], [0.3655, 0.0301, 0.1044],
      [0.3644, 0.0174, 0.0931], [0.3631, 0.004, 0.0829], [0.3617, -0.01, 0.0737], [0.36, -0.0247, 0.0655], [0.3581, -0.0401, 0.0583], [0.3558, -0.0563, 0.0519],
      [0.3532, -0.0731, 0.0464], [0.3502, -0.0906, 0.0417], [0.3466, -0.1087, 0.0377], [0.3425, -0.1276, 0.0344], [0.3378, -0.1471, 0.0316], [0.3324, -0.1673, 0.0294],
      [0.3263, -0.1881, 0.0276], [0.3194, -0.2096, 0.0263], [0.3116, -0.2317, 0.0252], [0.3029, -0.2545, 0.0245], [0.2933, -0.2779, 0.024], [0.2826, -0.302, 0.0236],
      [0.2708, -0.3267, 0.0233], [0.2579, -0.352, 0.0231], [0.2437, -0.3782, 0.0229], [0.228, -0.4054, 0.0227], [0.2107, -0.4338, 0.0226], [0.1918, -0.4635, 0.0224],
      [0.171, -0.4949, 0.0223], [0.1482, -0.5281, 0.0222], [0.1232, -0.5633, 0.0222], [0.096, -0.6007, 0.0221], [0.0664, -0.6405, 0.0221], [0.0342, -0.6828, 0.022],
      [-0.0007, -0.7279, 0.022], [-0.0384, -0.776, 0.022], [-0.0791, -0.8272, 0.022], [-0.1229, -0.8818, 0.022], [-0.17, -0.94, 0.022],
    ]),
  ]),
  scheibe: Object.freeze({ radius: 1.0, oben: 0.0 }),
  ziel: P3([0.08, -0.1, 0.5]),
  kamera: P3([1.507, -4.0207, 1.5403]),
  brennweite: 70, // mm bei 36 mm Bildbreite (Probebild)
});

// Schattenbild der Scheibe (seite/bild/speicher/schatten.png; Zahlen aus dem Paket ao.json): der Boden von oben, Textur-u = (x − mitte[0]) /
// groesse + 0,5 nach rechts, v = (y − mitte[1]) / groesse + 0,5 nach hinten (Bild oben = v 1)
export const SCHATTEN = Object.freeze({ ebene: 'z', hoehe: 0.0, mitte: Object.freeze([0.0, 0.0]), groesse: 2.0339 });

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

// ---------- Ladestandsanzeige: zehn Segmente übereinander; Segment k liegt mittig in seinem Platz (unten + k × schritt, Höhe schritt)
const S = MODELL.segmente;
export const SEG_X0 = S.mitte_x - S.breite / 2; // linke Kante aller Segmente (angefangene leuchten von hier aus)
export const SEG_X1 = S.mitte_x + S.breite / 2;
export function segmentLage(k) {
  const z0 = S.unten + k * S.schritt + (S.schritt - S.hoehe) / 2;
  return { x0: SEG_X0, x1: SEG_X1, z0, z1: z0 + S.hoehe };
}
// Füllung je Segment (0–1, von unten): bis zum Stand voll, das oberste angefangene anteilig in der Breite (von links). Auf 1/10 000
// gerundet: 0,7 × 10 ist in Gleitkomma 7,000000000000001, das achte Segment bliebe sonst als Hauch „angefangen“.
export function segmente(stand) {
  const s = standVon(stand);
  return Object.freeze(Array.from({ length: S.anzahl }, (_, k) => (s === null ? 0 : Math.max(0, Math.min(1, Math.round((s * S.anzahl - k) * 1e4) / 1e4)))));
}
// Dieselbe Rechnung wie der Shader (speicher3d.mjs, Stoff „segment_aus“) für einen Punkt (x, z) einer Segmentfläche: Nummer des
// Segments aus der Höhe, leuchtend links der Füllkante (ohne die Glättung auf einen Bildpunkt)
export const segmentNr = (z) => Math.floor((z - S.unten) / S.schritt);
export function segmentAn(x, z, fuell) {
  const k = segmentNr(z);
  const f = k >= 0 && k < S.anzahl ? fuell[k] : 0;
  return f <= 0 ? 0 : f >= 1 ? 1 : x < SEG_X0 + f * S.breite ? 1 : 0;
}

// ---------- Szene aus dem Modell der Ansicht (m.szene = {stand, fluss, staerke} aus detailmodell.mjs)
// stand: Ladestand 0–1, ohne Wert null; fluss: 'laedt' | 'entlaedt' | 'ruht' | null wie der Bogen des Rings; staerke: Betrag der
// Leistung je 15 kW, 0–1, ohne Wert null
const glatt = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const STUECK_LANGSAM_S = 4; // eine Kabellänge bei kleiner Stärke …
export const STUECK_SCHNELL_S = 1.5; // … und bei voller; dazwischen gleichmäßig
export const SCHIMMER_S = 2; // ein Durchgang des Schimmers durch die leuchtenden Segmente
export const standVon = (s) => (typeof s === 'number' && Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : null);
export const staerkeVon = (s) => (typeof s === 'number' && Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : null);
export const stueckDauer = (st) => STUECK_LANGSAM_S - (STUECK_LANGSAM_S - STUECK_SCHNELL_S) * (staerkeVon(st) || 0); // s je Kabellänge
export const stueckHell = (st) => 0.35 + 0.65 * (staerkeVon(st) || 0);
// Farbe (#rrggbb) von Segmenten, Lampe und Lichtstücken: dieselbe wie der Bogen (lädt grün, entlädt orange, ruht und ohne Fluss weiß)
export const FLUSS_FARBE = Object.freeze({ laedt: FARBE.gibt, entlaedt: FARBE.nimmt, ruht: '#fff' });
const FLUESSE = ['laedt', 'entlaedt', 'ruht'];
export function zustand(szene) {
  const o = szene && typeof szene === 'object' ? szene : {};
  const stand = standVon(o.stand);
  const fluss = FLUESSE.includes(o.fluss) ? o.fluss : null;
  const st = staerkeVon(o.staerke);
  // es läuft etwas (Lichtstücke, Schimmer), solange geladen oder entladen wird und ein Ladestand da ist
  const laeuft = stand !== null && (fluss === 'laedt' || fluss === 'entlaedt');
  return Object.freeze({
    stand, fluss, staerke: st,
    farbe: FLUSS_FARBE[fluss] || FLUSS_FARBE.ruht,
    segmente: segmente(stand),
    lampe: stand !== null ? 1 : 0, // leuchtet, sobald ein Ladestand da ist
    // Lichtstücke: entlädt vom Pol nach vorn (Richtung +1 entlang der Linie), lädt umgekehrt (−1); Tempo und Helligkeit aus der Stärke
    stuecke: laeuft, richtung: !laeuft ? 0 : fluss === 'entlaedt' ? 1 : -1,
    dauer: stueckDauer(st), hell: laeuft ? stueckHell(st) : 0,
    // Schimmer: lädt von unten nach oben (+1), entlädt von oben nach unten (−1)
    schimmer: !laeuft ? 0 : fluss === 'laedt' ? 1 : -1,
    laeuft,
  });
}
// Schimmer: Mitte des hellen Bandes (z in Metern) zur Phase 0–1 eines Durchgangs, oder null (nichts leuchtet, nichts läuft). Das Band
// läuft von knapp unter dem ersten bis knapp über das oberste leuchtende Segment (beim Entladen umgekehrt); an den Enden steht es
// außerhalb der leuchtenden Fläche, ein Durchgang beginnt und endet also unsichtbar.
export const SCHIMMER_RAND = 0.08; // so weit läuft das Band über die leuchtende Fläche hinaus (m; das Band ist im Shader 3,5 cm breit)
export function schimmerZ(phase, Z) {
  if (!Z || !Z.schimmer) return null;
  const n = Z.segmente.filter((f) => f > 0).length;
  if (!n) return null;
  const a = segmentLage(0).z0 - SCHIMMER_RAND; const b = segmentLage(n - 1).z1 + SCHIMMER_RAND;
  const ph = ((phase % 1) + 1) % 1;
  return Z.schimmer > 0 ? a + (b - a) * ph : b - (b - a) * ph;
}

// ---------- Entwurfsfläche 1280 × 800: die linke Spalte (bis x 540) zwischen Kopf (y 96) und den Zahlen darunter (ab y 612), wie in
// den Ansichten „Haus“, „Wallbox“ und „PV“; gerechnet wird immer in dieser Fläche (detail.mjs verkleinert den Kasten bei Bedarf).
export const FLAECHE = Object.freeze({ x: 0, y: 96, b: 540, h: 504 });
// Hauptpunkt und Brennweite in Entwurfspixeln (das Probebild hat 1200 px je 36 mm bei 70 mm Brennweite: 2333 px; hier auf die Breite
// der Fläche, damit die Scheibe die Breite füllt)
export const HAUPT = Object.freeze({ x: 280, y: 352 });
export const F_PX = 1145;
// Ziehen in der ganzen Fläche (die rechte Spalte beginnt bei x 572)
export const ZIEHFLAECHE = Object.freeze({ x0: FLAECHE.x, x1: FLAECHE.x + FLAECHE.b, y0: FLAECHE.y, y1: FLAECHE.y + FLAECHE.h });
// Umriss (Meter) als Punkte: Rand der Scheibe oben und unten, Block mit Sockel, Griffen und Polen, die Kabel über dem Block und ihre
// Enden vorn auf der Scheibe. Dreht man so, dass der Umriss über den Rahmen hinausreichte, wird das Bild verschoben und nötigenfalls
// verkleinert.
const kreis = (m, r, n) => Array.from({ length: n }, (_, i) => { const w = (i / n) * 2 * Math.PI; return P3([m[0] + r * Math.cos(w), m[1] + r * Math.sin(w), m[2]]); });
const quader = (lo, hi) => Array.from({ length: 8 }, (_, i) => P3([(i & 1 ? hi : lo)[0], (i & 2 ? hi : lo)[1], (i & 4 ? hi : lo)[2]]));
const RU = MODELL.scheibe.radius / Math.cos(Math.PI / 36); // Vieleck um den Kreis (nicht in ihm)
export const UMRISS = Object.freeze([
  ...kreis([0, 0, 0], RU, 36),
  ...kreis([0, 0, -0.03], RU, 36),
  ...quader([-0.33, -0.065, 0], [0.33, 0.265, 1.045]), // Block, Sockel, Griffe, Pole mit Tüllen
  ...quader([-0.12, 0.08, 1.0], [0.39, 0.25, 1.145]), // Kabel über dem Block und hinter der rechten Seite
  ...MODELL.kabel.flatMap((k) => { const e = k.punkte[k.punkte.length - 1]; return quader(e.map((x) => x - 0.02), e.map((x) => x + 0.02)); }),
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
const NAH = 2.85; const FERN = 5.8; // eng um die Szene (Abstand 4,3 m, Szene im Umkreis von 1,25 m um das Ziel)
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
// vorderen Rand der Scheibe bis zur Oberkante der Kabel über dem Block
const K0 = kamera(0, 0);
const OBEN = bild(K0.vp, [0.2, 0.2, 1.14]);
const UNTEN = bild(K0.vp, [0, -MODELL.scheibe.radius, -0.03]);
export const HEIM = Object.freeze({
  mitte: Object.freeze(bild(K0.vp, MODELL.ziel)),
  hoehe: Math.hypot(OBEN[0] - UNTEN[0], OBEN[1] - UNTEN[1]),
});

// ---------- Kabel: Lage entlang der Mittellinie (0 am Pol, 1 vorn am Bildrand, in Entladerichtung von modell.json)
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
// Lichtstücke: drei je Kabel gleichmäßig verteilt; eine Kabellänge in zustand().dauer s. Die Phase (0–1) wird in speicher3d.mjs
// laufend aufsummiert (eine neue Stärke ändert nur das Tempo, ohne Sprung). Mitten bei u = phase + n/3; Richtung −1 (lädt) läuft
// gegen die Linie: u = 1 − (phase + n/3).
export const STUECKE = 3;
export const STUECK_M = 0.1; // Länge eines Stücks in Metern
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
