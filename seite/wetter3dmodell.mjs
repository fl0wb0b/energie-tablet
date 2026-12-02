// Ansicht „Wetter“ in 3D: reine Rechnung ohne DOM. Aus der Wetterlage (dieselbe Einteilung wie das Wettersymbol im Kopf,
// WETTER_LAGE in stern.mjs, wird hereingereicht), Tag/Nacht, Bewölkung und Wind entsteht eine Szene: Wolken als gebackene Bildtafeln
// in drei Tiefen (vorn größer, heller, schneller; hinten kleiner, blasser, langsamer), Sonne bzw. Mond mit Sternen, Regen, Schnee,
// Nebel und Blitz. Hier stehen Kamera, Lage der Teile zu einer Zeit, Umlauf mit dem Wind und alle Zahlen; gezeichnet wird in
// wetter3d.mjs. Welt in Bildhöhen: die Kamera steht ABSTAND vor der vorderen Ebene (y = 0) und schaut entlang +y, x nach rechts,
// z nach oben. Gerechnet wird meist in Bildkoordinaten (u nach rechts, v nach oben, beide in Bildhöhen, Mitte 0); welt() hebt
// sie in die Tiefe der Ebene, die Matrizen (wp3dmodell.mjs) bilden sie zurück ab – so ziehen ferne Wolken bei gleichem Wind
// langsamer und erscheinen kleiner. Keine Volumen: Wolken sind die gebackenen Bilder aus seite/bild/wetter.
import { mal, blick, kegel } from './wp3dmodell.mjs';

// ---------- Flächen der Szene (Entwurfsfläche 1280 × 800): mit Verlauf links oben über Temperatur und Werten (wo bisher der Ring
// stand, die rechte Spalte beginnt bei x 356 mit den Achsen des Verlaufs), ohne Verlauf groß in der Mitte über der Temperatur.
// Beide mit demselben Seitenverhältnis (ASPEKT), damit die Szene gleich aussieht.
export const ASPEKT = 336 / 178;
export const FLAECHE = Object.freeze({
  mit: Object.freeze({ x: 20, y: 92, b: 336, h: 178 }),
  ohne: Object.freeze({ x: 340, y: 100, b: 600, h: 318 }),
});
export const HALB = ASPEKT / 2; // halbe Breite des Bildes in Bildhöhen

// ---------- Bilder (seite/bild/wetter): sechs Wolkenhaufen 512 × 384 mit Alpha (weiß, Licht von links oben vorn), Mondsichel 256 × 256
export const BILDER = Object.freeze({
  wolken: Object.freeze([0, 1, 2, 3, 4, 5].map((i) => `/bild/wetter/wolke${i}.webp`)),
  mond: '/bild/wetter/mond.webp',
  wolkeMass: Object.freeze([512, 384]),
  mondMass: Object.freeze([256, 256]),
});
export const WOLKEN_SEITEN = 384 / 512; // Höhe je Breite einer Wolkentafel

// ---------- Kamera
export const ABSTAND = 4;
export const TIEFE = Object.freeze({ vorn: 0, mitte: 1.6, hinten: 4, himmel: 12 });
export const EBENEN = Object.freeze(['vorn', 'mitte', 'hinten']);
export const massstab = (y) => ABSTAND / (ABSTAND + y); // Bildgröße je Weltgröße in der Tiefe y
export const ZUG = Object.freeze(EBENEN.map((e) => massstab(TIEFE[e]))); // gleicher Wind: Zug im Bild je Ebene (vorn 1)
export const welt = (u, v, y) => { const s = (ABSTAND + y) / ABSTAND; return [u * s, y, v * s]; };
export function kamera() {
  const n = 0.5; const f = 40; const k = n / ABSTAND;
  const vp = mal(kegel(-HALB * k, HALB * k, -0.5 * k, 0.5 * k, n, f), blick([0, -ABSTAND, 0], [0, 0, 0], [0, 0, 1]));
  return { vp, auge: [0, -ABSTAND, 0] };
}
// Weltpunkt → Bildkoordinaten (u, v) und Tiefe w (zum Prüfen; im Shader macht das uVP)
export function bild(vp, p) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [(x / w) * HALB, (y / w) * 0.5, w];
}

// ---------- fester Zufall (ganze Zahlen hinein, 0 … 1 heraus; gleiche Zahlen, gleiches Ergebnis)
export function zufall(...z) {
  let h = 2166136261;
  for (const x of z) h = Math.imul(h ^ (Math.round(Number(x) || 0) | 0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const zw = (a, b, x) => a + (b - a) * x;
const fract = (x) => x - Math.floor(x);
const zahl = (x) => typeof x === 'number' && Number.isFinite(x);
const begrenze = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- Wind: Zug der Wolken und Schräge von Regen und Schnee
export const WIND_VORGABE = 1.5; // m/s, wenn es keinen Wert gibt
export const windVon = (w) => (zahl(w) && w >= 0 ? Math.min(w, 40) : null);
// Zug der vorderen Wolken in Bildhöhen je Sekunde: bei 0 m/s fast still (etwa 1,4 px/s in der kleinen Fläche), bei 3 m/s gemächlich,
// ab etwa 10 m/s zügig (gut 8 s über die Breite), höchstens bei 15 m/s
export const tempoVon = (w) => 0.008 + 0.022 * Math.min(15, zahl(w) && w >= 0 ? w : WIND_VORGABE);
// Schräge (waagrecht je senkrecht) von Regen und Schnee: bei 0 m/s senkrecht, bei 3,2 m/s etwa 10°, ab 13 m/s etwa 35° (wie die Probe)
export const schraegVon = (w) => 0.055 * Math.min(13, zahl(w) && w >= 0 ? w : WIND_VORGABE);

// ---------- Je Art: Bewölkung (Bereich und Vorgabe ohne Wert, 0 … 1), Farbe der Wolken (Faktor auf das weiße Bild, sRGB)
const WEISS = [0.97, 0.98, 1.0];
export const ART = Object.freeze({
  klar: { bedeckung: [0, 0.12, 0], farbe: WEISS },
  heiter: { bedeckung: [0.15, 0.4, 0.25], farbe: WEISS },
  wolkig: { bedeckung: [0.35, 0.7, 0.55], farbe: WEISS },
  bedeckt: { bedeckung: [0.8, 1, 0.95], farbe: [0.8, 0.82, 0.86] },
  nebel: { bedeckung: [0.3, 0.55, 0.45], farbe: [0.78, 0.8, 0.84] },
  niesel: { bedeckung: [0.75, 1, 0.9], farbe: [0.66, 0.68, 0.73] },
  regen: { bedeckung: [0.8, 1, 0.95], farbe: [0.5, 0.52, 0.57] },
  eisregen: { bedeckung: [0.8, 1, 0.95], farbe: [0.54, 0.57, 0.63] },
  schnee: { bedeckung: [0.75, 1, 0.9], farbe: [0.86, 0.88, 0.92] },
  schauer: { bedeckung: [0.4, 0.75, 0.6], farbe: [0.6, 0.62, 0.68] },
  schneeschauer: { bedeckung: [0.4, 0.75, 0.6], farbe: [0.8, 0.82, 0.87] },
  gewitter: { bedeckung: [0.85, 1, 1], farbe: [0.31, 0.32, 0.36] },
});
export const NACHT = [0.5, 0.53, 0.62]; // Wolken bei Nacht: dunkler, etwas bläulich
export function bedeckungVon(art, wolken) {
  const b = ART[art].bedeckung;
  return begrenze(zahl(wolken) ? wolken / 100 : b[2], b[0], b[1]);
}

// ---------- Niederschlag je Art des Falls (WETTER_LAGE[art].fall): Form, Tropfen je vorderer bzw. mittlerer Wolke, Fallen in
// Bildhöhen je Sekunde (vorn), Länge und Breite der Striche bzw. Größe der Flocken (Bildhöhen), Deckkraft, Farbe (linear)
const REGEN_FARBE = [0.62, 0.76, 1.0];
export const FALL = Object.freeze({
  niesel: { form: 'strich', je: [9, 6], tempo: 0.85, laenge: 0.036, breite: 0.0065, deck: 0.55, farbe: REGEN_FARBE },
  regen: { form: 'strich', je: [28, 19], tempo: 1.55, laenge: 0.078, breite: 0.0085, deck: 0.8, farbe: REGEN_FARBE },
  gewitter: { form: 'strich', je: [30, 20], tempo: 1.8, laenge: 0.085, breite: 0.0085, deck: 0.8, farbe: REGEN_FARBE },
  eis: { form: 'strich', je: [15, 10], tempo: 1.5, laenge: 0.07, breite: 0.008, deck: 0.75, farbe: REGEN_FARBE,
    koerner: { je: [8, 5], tempo: 1.25, groesse: 0.0075, deck: 0.95, farbe: [0.9, 0.95, 1.0] } },
  schnee: { form: 'flocke', je: [18, 13], tempo: 0.2, groesse: [0.013, 0.024], deck: 0.92, farbe: [0.95, 0.97, 1.0] },
});

// ---------- Aufbau der Szene
export const ARTEN = Object.freeze(Object.keys(ART));
export const WOLKEN_PLAETZE = [5, 4, 5]; // höchstens je Ebene (vorn, mitte, hinten)
export const WOLKEN_BREITE = [0.98, 0.79, 0.65]; // Breite der Tafel im Bild (Bildhöhen) je Ebene
export const WOLKEN_DECK = [1, 0.86, 0.62]; // hinten blasser …
export const WOLKEN_HELL = [1, 0.9, 0.76]; // … und dunkler
export const RAND = 0.06; // so weit außerhalb des Bildes, bevor eine Wolke links wieder hereinkommt
export const UNTEN = -0.56; // Tropfen fallen bis knapp unter den unteren Rand
export const anzahl = (c, ebene) => Math.max(0, Math.min(WOLKEN_PLAETZE[ebene], Math.floor(c * WOLKEN_PLAETZE[ebene] + 0.35)));

// Sonne bzw. Mond aus der Lage des Himmels im Symbol ([x, y, Maßstab] im 48er-Feld): je weiter das Symbol die Sonne nach links oben
// schiebt (Wolken davor), desto weiter links oben und kleiner steht sie hier
export function himmelVon(l, tag) {
  if (!Array.isArray(l)) return null;
  const u = -0.2 + l[0] * 0.04; const v = 0.03 - l[1] * 0.022; const q = l[2];
  return tag ? { art: 'sonne', u, v, r: 0.16 * q } : { art: 'mond', u, v, r: 0.135 * q, groesse: 0.36 * q };
}

// Sterne (nur nachts und nur mit freiem Himmel im Symbol): fest verteilt, nicht vor dem Mond, weniger bei mehr Wolken
export const STERNE_MAX = 60;
function sternfeld(c, mond) {
  const n = Math.round(STERNE_MAX * (1 - 0.6 * c));
  const aus = [];
  for (let i = 0; aus.length < n && i < 4 * STERNE_MAX; i++) {
    const u = zw(-HALB + 0.04, HALB - 0.04, zufall(7, i, 1)); const v = zw(-0.44, 0.47, zufall(7, i, 2));
    if (mond && Math.hypot(u - mond.u, v - mond.v) < mond.groesse * 0.62) continue;
    aus.push({ u, v, r: zw(0.0045, 0.0095, zufall(7, i, 3) ** 2), hell: zw(0.45, 1, zufall(7, i, 4)), takt: zw(1.8, 4.6, zufall(7, i, 5)), phase: zufall(7, i, 6) });
  }
  return aus;
}

// Wolken: je Ebene n Plätze in gleichem Abstand über den Umlauf (Bildbreite + Tafel + Rand, mit Niederschlag dazu die Schleppe, um
// die der Regen schräg hinter der Wolke herfällt), so verschoben, dass beim Öffnen die ersten im Bild stehen; die Ebenen versetzt.
// Höhe je Art (mit Niederschlag höher, darunter fällt er); mit Sonne steht die erste vordere Wolke rechts unten vor ihr (wie die Probe).
function wolkenfeld(art, c, himmel, mitFall, schraeg) {
  const aus = [];
  const nebel = art === 'nebel';
  const a = ARTEN.indexOf(art);
  for (let e = 0; e < 3; e++) {
    const n = anzahl(c, e);
    if (!n) continue;
    const breite = WOLKEN_BREITE[e];
    const schleppe = mitFall && e < 2 ? schraeg * (0.5 - UNTEN) * ZUG[e] * 1.05 : 0;
    const huelle = breite * 1.08 * 1.04; // größte Tafel der Ebene (Streuung, Quellen): so weit muss sie draußen sein
    const periode = 2 * HALB + huelle + 2 * RAND + schleppe;
    const abstand = periode / n;
    const hoehe = mitFall || nebel ? [0.15, 0.23, 0.28][e] : [-0.08, 0.04, 0.14][e];
    let anfang = -Math.min(0.7 * HALB, ((n - 1) / 2) * abstand) + [0, 0.5, 0.3][e] * abstand;
    if (himmel && e === 0) anfang = himmel.u + 0.36;
    for (let k = 0; k < n; k++) {
      const z = (x) => zufall(11, a, e, k, x);
      let u = anfang + k * abstand + (z(1) - 0.5) * 0.14;
      let v = hoehe + (z(2) - 0.5) * (mitFall ? 0.06 : 0.16);
      if (himmel && e === 0 && k === 0) { u = himmel.u + 0.36; v = himmel.v - 0.15; }
      aus.push({
        nr: aus.length, ebene: e, bild: (k * 2 + e * 3 + a + Math.floor(z(3) * 2)) % 6,
        u0: u, v, breite: breite * zw(0.92, 1.08, z(4)), huelle, periode, schleppe,
        deck: WOLKEN_DECK[e] * (nebel ? 0.7 : 1), hell: WOLKEN_HELL[e], phase: z(5),
      });
    }
  }
  return aus;
}

// Nebel: flache, stark gestreckte, blasse Wolkenbilder in Bändern über der unteren Hälfte, langsam ziehend ([v, Ebene, Bild,
// Anfang als Anteil der Bildbreite, Breite und Höhe im Bild, Deckkraft])
export const NEBEL_ZUG = 0.35;
export const NEBEL = Object.freeze([[-0.18, 2, 5, 0.1, 2.0, 0.3, 0.22], [-0.34, 1, 2, 0.35, 2.4, 0.36, 0.28], [-0.04, 1, 4, 0.75, 2.2, 0.3, 0.2],
  [-0.44, 0, 5, 0.6, 2.8, 0.42, 0.3]]);
function nebelfeld() {
  return NEBEL.map(([v, e, bild, x, breite, hoehe, deck], nr) => ({ nr, ebene: e, bild, u0: -HALB + x * 2 * HALB, v, breite, hoehe, deck, periode: 2 * HALB + breite + 2 * RAND }));
}

// Zustand der Szene aus szene {art, tag, wolken (%), wind (m/s), alt} und der Tabelle der Lagen (WETTER_LAGE). Ohne bekannte Art:
// leer (der Aufrufer zeigt dann den Ring wie bisher).
export const LEER = Object.freeze({ leer: true, laeuft: false, art: null, wolken: [], sterne: [], nebel: [], himmel: null, fall: null, blitz: false });
export function zustand(szene, lagen) {
  const s = szene && typeof szene === 'object' ? szene : {};
  const art = typeof s.art === 'string' && Object.prototype.hasOwnProperty.call(ART, s.art) && lagen && lagen[s.art] ? s.art : null;
  if (!art) return LEER;
  const L = lagen[art];
  const tag = s.tag !== false;
  const wind = windVon(s.wind);
  const c = bedeckungVon(art, s.wolken);
  const schraeg = schraegVon(wind);
  const himmel = himmelVon(L.himmel, tag);
  const fall = L.fall && FALL[L.fall] ? { art: L.fall, ...FALL[L.fall] } : null;
  const f = ART[art].farbe;
  const wolken = wolkenfeld(art, c, himmel, !!fall, schraeg);
  return {
    leer: false, laeuft: true, art, tag, alt: s.alt === true, wind, bedeckung: c,
    tempo: tempoVon(wind), schraeg,
    farbe: tag ? f.slice() : f.map((x, i) => x * NACHT[i]),
    himmel,
    sterne: !tag && himmel ? sternfeld(c, himmel) : [],
    wolken,
    tropfen: tropfenfeld(wolken, fall),
    fall, blitz: L.blitz === true,
    nebel: L.nebel ? nebelfeld() : [],
  };
}

// ---------- Lage zur Zeit: weg = Zug der vorderen Ebene seit dem Öffnen (Bildhöhen; die Ebenen dahinter ziehen um ihren Maßstab
// langsamer), T = Zeit seit dem Öffnen (s) für das Quellen. Umlauf: rechts hinaus, links (außerhalb des Bildes) wieder herein.
export function umlauf(u, huelle, periode, schleppe = 0) {
  const lo = -HALB - huelle / 2 - RAND - schleppe;
  return lo + fract((u - lo) / periode) * periode;
}
export function wolkenLage(Z, weg, T) {
  if (!Z || Z.leer) return [];
  return Z.wolken.map((w) => {
    const q = 1 + 0.035 * Math.sin(2 * Math.PI * (T / 11 + w.phase)); // quellen (höchstens 4 %, siehe huelle)
    const breite = w.breite * q;
    return {
      nr: w.nr, ebene: w.ebene, bild: w.bild,
      u: umlauf(w.u0 + weg * ZUG[w.ebene], w.huelle, w.periode, w.schleppe),
      v: w.v + 0.012 * Math.sin(2 * Math.PI * (T / 7.3 + w.phase * 1.7)),
      breite, hoehe: breite * WOLKEN_SEITEN, deck: w.deck, hell: w.hell,
    };
  });
}
export function nebelLage(Z, weg) {
  if (!Z || Z.leer) return [];
  return Z.nebel.map((n) => ({ nr: n.nr, ebene: n.ebene, bild: n.bild, u: umlauf(n.u0 + weg * NEBEL_ZUG * ZUG[n.ebene], n.breite, n.periode), v: n.v,
    breite: n.breite, hoehe: n.hoehe, deck: n.deck }));
}

// ---------- Niederschlag: je vordere und mittlere Wolke ein Vorhang unter ihr; jeder Tropfen fällt von knapp über der Unterkante
// der Wolke (dort verdeckt) bis unter den Bildrand, mit dem Wind schräg, und beginnt wieder oben. Ergebnis je Teil: {ebene, form
// ('strich' | 'punkt'), u, v (Mitte), r (halbe Länge bzw. Halbmesser), b (halbe Breite), du, dv (Richtung), deck, farbe}.
export const basis = (w) => w.v - 0.12 * w.breite; // Unterkante, an der der Regen beginnt
// Tropfen je Wolke einmal je Zustand festgelegt (Tempo, Phase, Lage im Vorhang, Schwanken, Größe): im Bild wird nur noch gerechnet,
// wo sie gerade sind. Fallhöhe aus der ruhenden Wolke (ihr leichtes Auf und Ab ändert das Tempo nicht).
function tropfenfeld(wolken, F) {
  return wolken.map((w) => {
    const aus = [];
    if (!F || w.ebene > 1) return aus;
    const L = basis(w) - UNTEN;
    if (!(L > 0)) return aus;
    const teil = (je, nr0, form, tempo, mass, deck, farbe) => {
      for (let k = 0; k < je; k++) {
        const z = (x) => zufall(23, w.nr, nr0 + k, x);
        const sp = zw(0.85, 1.15, z(1));
        aus.push({ form, L, takt: (tempo * ZUG[w.ebene] * sp) / L, phase: z(2), quer: (z(3) - 0.5) * 0.72 * w.breite, sp,
          schwanken: form === 'flocke' ? [zw(2, 3.2, z(4)), z(5)] : null,
          r: form === 'flocke' ? zw(mass[0], mass[1], z(6)) * ZUG[w.ebene] : form === 'korn' ? mass * ZUG[w.ebene] : null, deck, farbe });
      }
    };
    if (F.form === 'flocke') teil(F.je[w.ebene], 0, 'flocke', F.tempo, F.groesse, F.deck, F.farbe);
    else teil(F.je[w.ebene], 0, 'strich', F.tempo, null, F.deck, F.farbe);
    if (F.koerner) teil(F.koerner.je[w.ebene], 100, 'korn', F.koerner.tempo, F.koerner.groesse, F.koerner.deck, F.koerner.farbe);
    return aus;
  });
}
export function niederschlag(Z, wl, T) {
  const aus = [];
  if (!Z || Z.leer || !Z.fall || !Z.tropfen) return aus;
  const F = Z.fall;
  const l = Math.hypot(Z.schraeg, 1); const du = Z.schraeg / l; const dv = -1 / l;
  for (const w of wl) {
    const liste = Z.tropfen[w.nr];
    if (!liste || !liste.length) continue;
    const s0 = ZUG[w.ebene]; const b = basis(w); const nah = w.ebene ? 0.7 : 1;
    for (const t of liste) {
      const s = fract(t.phase + T * t.takt);
      let u = w.u + t.quer + Z.schraeg * s * t.L;
      const v = b - s * t.L;
      const ein = Math.min(1, s / 0.08);
      if (t.form === 'strich') {
        aus.push({ ebene: w.ebene, form: 'strich', u, v, r: (F.laenge * s0 * t.sp) / 2, b: F.breite * s0, du, dv, deck: t.deck * ein * nah, farbe: t.farbe });
      } else {
        if (t.schwanken) u += 0.02 * s0 * Math.sin(2 * Math.PI * (T / t.schwanken[0] + t.schwanken[1]));
        aus.push({ ebene: w.ebene, form: 'punkt', u, v, r: t.r, b: t.r, du: 0, dv: -1, deck: t.deck * ein * (w.ebene ? 0.75 : 1), farbe: t.farbe });
      }
    }
  }
  return aus;
}

// ---------- Sterne funkeln leise (Helligkeit 0,55 … 1 ihres Werts, je Stern eigener Takt)
export function sterne(Z, T) {
  if (!Z || Z.leer) return [];
  return Z.sterne.map((s) => ({ u: s.u, v: s.v, r: s.r, deck: s.hell * (0.775 + 0.225 * Math.cos(2 * Math.PI * (T / s.takt + s.phase))) }));
}

// ---------- Sonne: der Strahlenkranz atmet langsam (Länge 0 … 1) und dreht sich kaum merklich
export const ATEM_S = 6.5;
export const atem = (T) => 0.5 + 0.5 * Math.sin((2 * Math.PI * T) / ATEM_S);
export const dreh = (T) => 0.06 * T;

// ---------- Blitz: selten (das erste Mal kurz nach dem Öffnen, dann alle 4 bis 8 s), je Blitz zwei kurze Lichtstöße der Wolken und
// ein gezackter Strahl aus der vorderen Wolke, die der Mitte am nächsten steht
export const BLITZ_ERSTER = 1.6;
export const BLITZ_DAUER = 0.45;
export function blitzZeiten(bis) {
  const aus = [];
  for (let t = BLITZ_ERSTER, k = 0; t <= bis && k < 100000; k++) { aus.push(t); t += 4 + 4 * zufall(31, k); }
  return aus;
}
export function blitzStaerke(tau) {
  if (!(tau >= 0) || tau > BLITZ_DAUER) return 0;
  const p = (m, s) => Math.exp(-(((tau - m) / s) ** 2));
  return Math.max(p(0.03, 0.035), 0.75 * p(0.21, 0.06));
}
// zur Zeit T: null oder {staerke, strahl: [[u, v] …], ast: [[u, v] …], nr}
export function blitz(Z, wl, T) {
  if (!Z || Z.leer || !Z.blitz) return null;
  let t0 = null; let nr = 0;
  for (let t = BLITZ_ERSTER, k = 0; t <= T && k < 100000; k++) { t0 = t; nr = k; t += 4 + 4 * zufall(31, k); }
  if (t0 === null) return null;
  const staerke = blitzStaerke(T - t0);
  if (!(staerke > 0.02)) return null;
  const vorn = wl.filter((w) => w.ebene === 0 && Math.abs(w.u) < HALB - 0.15);
  if (!vorn.length) return { staerke, strahl: null, ast: null, nr };
  const ziel = (zufall(37, nr) - 0.5) * 0.6;
  const w = vorn.reduce((a, b) => (Math.abs(b.u - ziel) < Math.abs(a.u - ziel) ? b : a));
  const z = (x) => zufall(41, nr, x);
  const oben = basis(w) + 0.04; const unten = -0.44 + 0.06 * z(0);
  const strahl = [];
  let u = w.u + (z(1) - 0.5) * 0.25 * w.breite;
  for (let i = 0; i <= 6; i++) {
    strahl.push([u, oben + ((unten - oben) * i) / 6]);
    u += (z(10 + i) - 0.5) * 0.08 + (i % 2 ? 0.06 : -0.06);
  }
  const a = strahl[2]; const ast = [a, [a[0] + 0.05 + 0.04 * z(3), a[1] - 0.07], [a[0] + 0.08 + 0.05 * z(4), a[1] - 0.15]];
  return { staerke, strahl, ast, nr };
}

// ---------- Zeichenfläche: Gerätepixel, höchstens Faktor 2 je Entwurfspixel
export const pufferMass = (k, dpr, F) => {
  const f = Math.max(0.1, Math.min(2, (Number(k) || 1) * Math.min(2, Math.max(1, Number(dpr) || 1))));
  return { b: Math.round(F.b * f), h: Math.round(F.h * f), f };
};
