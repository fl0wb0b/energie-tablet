// Ansicht „PV“, Seite „Felder“ (freigegebener Entwurf B4): reine Funktionen ohne DOM. detail.pv.felder des Dienstes →
// fertige Lagen (Bühnenmaß 1280 × 800), Farben, Deckkräfte und Texte; seite/detail.mjs zeichnet nur.
// Zeichnung: Bildmaß (z. B. 784 × 859) eingepasst wie im Entwurf (bei 784 × 859: Maßstab 1, Versatz −10 / 34). Jedes Teil
// eines Felds ist ein Raster gleich großer Zellen (b × h, quer = gedreht) um seine Mitte, gedreht um den Winkel der Oberkante.
// Füllung, Rand und Schein folgen der Auslastung des Werts, zu dem das Feld gehört (Stärke = (Anteil / 60 %)^0,75).
// Der Schein sind zwei breite, schwache Ränder ohne Filter (nichts wird bei einem neuen Stand neu weichgezeichnet).
import { zahl } from './modell.mjs';

export const STRICH = '–';
export const ORANGE = '#f5a93b';
const WEISS = '#fff';
const GRAU = '#8e8e8e';
const RUHE = '#4a4a4a';
const GRAD = Math.PI / 180;
// Lage der Zeichnung auf der Bühne wie im Entwurf: Bildmaß 784 × 859 bei Maßstab 1 ab (−10 | 34)
export const RAHMEN = Object.freeze({ x: -10, y: 34, b: 784, h: 859 });
// Liste rechts
export const LISTE = Object.freeze({ X0: 884, X1: 1240, Y0: 232, ZH: 56, BALKEN: 132, UNTEN: 790 });
// Umschalter im Kopf rechts neben dem Titel: Tippfläche je 96 × 56
export const UMSCHALTER = Object.freeze([
  Object.freeze({ seite: 'verlauf', text: 'Verlauf', x: 152, y: 14, b: 104, h: 56 }),
  Object.freeze({ seite: 'felder', text: 'Felder', x: 270, y: 14, b: 96, h: 56 }),
]);
export const SEITEN = ['verlauf', 'felder'];
// „an“ erst ab 5 W: ein Wechsel zwischen 0 und wenigen Watt (Rauschen der Wechselrichter bei Dämmerung) baut die Seite nicht neu
export const AN_AB_W = 5;

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const f3 = (x) => x.toFixed(3);

// Stärke 0 … 1 aus dem Anteil an der Nennleistung: ab 60 % voll, Winterwerte sollen sich sichtbar unterscheiden
export const staerke = (anteil) => (istZahl(anteil) ? Math.pow(Math.min(1, Math.max(0, anteil / 0.6)), 0.75) : 0);

// Seiten der Ansicht: „Verlauf“ zuerst (Nutzer 02.12.2026: „Verlauf als hautpseite und Felder als zweiten tab“), „Felder“ dahinter nur,
// wenn die Zeichnung mindestens ein Teil hat
export const seiten = (felder) => (istObjekt(felder) && istObjekt(felder.zeichnung) && anzahl(felder.zeichnung.teile) > 0 ? ['verlauf', 'felder'] : ['verlauf']);
// Gewünschte Seite (beim Öffnen aus ?zeige=pv:verlauf) → gültige Seite
export function startSeite(felder, wunsch) {
  const l = seiten(felder);
  return l.includes(wunsch) ? wunsch : l[0];
}
// Nachbarseite beim Wischen (dx < 0: nach links gewischt → nächste); keine: null
export function nachbar(felder, seite, dx) {
  const l = seiten(felder);
  const j = l.indexOf(seite);
  const i = j + (dx < 0 ? 1 : -1);
  return j >= 0 && i >= 0 && i < l.length ? l[i] : null;
}

// ---------- Geometrie (Bildmaß)
function masse(t, z) {
  const cb = t.lage === 'quer' ? z.h : z.b;
  const ch = t.lage === 'quer' ? z.b : z.h;
  return { cb, ch, B: t.spalten * cb + (t.spalten - 1) * z.abstand, H: t.reihen * ch + (t.reihen - 1) * z.abstand };
}
function achsen(w) {
  const u = [Math.cos(w * GRAD), Math.sin(w * GRAD)];
  return { u, v: [-u[1], u[0]] };
}
const add = (p, a, k) => [p[0] + a[0] * k, p[1] + a[1] * k];
function ursprung(t, z) {
  const { B, H } = masse(t, z);
  const { u, v } = achsen(t.winkel);
  return add(add(t.mitte, u, -B / 2), v, -H / 2);
}
// Ecken eines Teils: links oben, rechts oben, rechts unten, links unten (entlang der gedrehten Achsen)
export function ecken(t, z) {
  const { B, H } = masse(t, z);
  const { u, v } = achsen(t.winkel);
  const o = ursprung(t, z);
  return [o, add(o, u, B), add(add(o, u, B), v, H), add(o, v, H)];
}
// Alle Zellen eines Teils (je vier Ecken), Reihe für Reihe
export function zellen(t, z) {
  const { cb, ch } = masse(t, z);
  const { u, v } = achsen(t.winkel);
  const o = ursprung(t, z);
  const aus = [];
  for (let r = 0; r < t.reihen; r++) for (let c = 0; c < t.spalten; c++) {
    const a = add(add(o, u, c * (cb + z.abstand)), v, r * (ch + z.abstand));
    aus.push([a, add(a, u, cb), add(add(a, u, cb), v, ch), add(a, v, ch)]);
  }
  return aus;
}
// Rasterlinien genau in der Mitte der Fugen zwischen den Zellen (je [p1, p2])
export function fugen(t, z) {
  const { cb, ch, B, H } = masse(t, z);
  const { u, v } = achsen(t.winkel);
  const o = ursprung(t, z);
  const P = (x, y) => add(add(o, u, x), v, y);
  const aus = [];
  for (let i = 1; i < t.spalten; i++) { const x = i * (cb + z.abstand) - z.abstand / 2; aus.push([P(x, 0), P(x, H)]); }
  for (let i = 1; i < t.reihen; i++) { const y = i * (ch + z.abstand) - z.abstand / 2; aus.push([P(0, y), P(B, y)]); }
  return aus;
}

// Bildmaß → Bühne: eingepasst in RAHMEN (bei 784 × 859 genau Maßstab 1 ab −10 | 34)
export function einpassen(bild) {
  const b = istObjekt(bild) && istZahl(bild.b) && bild.b > 0 ? bild.b : RAHMEN.b;
  const h = istObjekt(bild) && istZahl(bild.h) && bild.h > 0 ? bild.h : RAHMEN.h;
  const k = Math.min(RAHMEN.b / b, RAHMEN.h / h);
  return { k, x: RAHMEN.x + (RAHMEN.b - b * k) / 2, y: RAHMEN.y + (RAHMEN.h - h * k) / 2 };
}
export const pfad = (pts, zu = true) => `M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')}${zu ? ' Z' : ''}`;

// ---------- Texte
export const kwText = (w) => (istZahl(w) ? zahl(w / 1000, w < 9995 ? 2 : 1) : STRICH);
const kwpText = (kwp) => `${zahl(kwp, kwp >= 10 ? 2 : 1)} kWp`;

// Farben und Deckkräfte eines Werts (an = Leistung über 0 und nicht alt; sonst grau wie in der Nacht)
export function stil(w) {
  const an = !!w && w.alt !== true && istZahl(w.w) && w.w >= AN_AB_W;
  const st = an ? staerke(w.anteil) : 0;
  return {
    an,
    st,
    feld: an ? { fill: ORANGE, 'fill-opacity': f3(0.06 + 0.7 * st), stroke: ORANGE, 'stroke-opacity': f3(0.3 + 0.7 * st) }
      : { fill: '#141414', 'fill-opacity': '1', stroke: '#3e3e3e', 'stroke-opacity': '1' },
    gitter: an ? { stroke: '#000', 'stroke-opacity': '0.55' } : { stroke: '#2c2c2c', 'stroke-opacity': '1' },
    schein: an ? [f3(0.1 * st * st), f3(0.02 + 0.24 * st)] : ['0', '0'],
    ring: an ? { stroke: ORANGE, 'stroke-opacity': f3(0.45 + 0.55 * st), text: WEISS } : { stroke: RUHE, 'stroke-opacity': '1', text: GRAU },
    klammer: an ? { farbe: ORANGE, op: f3(0.5 + 0.5 * st) } : { farbe: '#5a5a5a', op: '1' },
    balken: an ? f3(0.55 + 0.45 * st) : null,
  };
}

// Form: ändert sie sich, baut die Seite ohne Bewegung neu (an/aus, alt, Namen, Felder); sonst wechseln nur Texte und Deckkräfte
export function form(felder) {
  if (!istObjekt(felder)) return 'ohne';
  const werte = Array.isArray(felder.werte) ? felder.werte : [];
  return JSON.stringify([werte.map((w) => [w.name, w.gruppe, w.felder, stil(w).an, w.alt === true]), istZahl(felder.summe_w) && felder.summe_w >= AN_AB_W,
    istZahl(felder.heute_kwh) && felder.heute_kwh > 0, istObjekt(felder.zeichnung) ? [anzahl(felder.zeichnung.teile), anzahl(felder.zeichnung.marken)] : null]);
}

const anzahl = (l) => (Array.isArray(l) ? l.length : 0);

// ---------- Modell der Seite
const H_MARKE = 38;
export function modell(felder) {
  if (!istObjekt(felder) || !istObjekt(felder.zeichnung) || !istObjekt(felder.zeichnung.zelle)) return null;
  const Zg = felder.zeichnung;
  const zl = Zg.zelle;
  const E = einpassen(Zg.bild);
  const T = (p) => [E.x + E.k * p[0], E.y + E.k * p[1]];
  const Tz = (z) => ({ b: z.b * E.k, h: z.h * E.k, abstand: z.abstand * E.k });
  const werte = Array.isArray(felder.werte) ? felder.werte : [];
  const zuWert = new Map();
  werte.forEach((w, i) => { for (const f of Array.isArray(w.felder) ? w.felder : []) zuWert.set(f, i); });
  const stile = werte.map(stil);
  const nacht = !stile.some((x) => x.an);

  // Werte mit Texten
  const wl = werte.map((w, i) => {
    const s = stile[i];
    const ok = w.alt !== true && istZahl(w.w);
    return {
      name: w.name,
      felder: Array.isArray(w.felder) ? w.felder : [],
      gruppe: w.gruppe,
      alt: w.alt === true,
      an: s.an,
      stil: s,
      kw: ok ? kwText(w.w) : STRICH,
      einheit: ok ? 'kW' : '', // ohne Zahl keine Einheit
      kwp: istZahl(w.kwp) ? kwpText(w.kwp) : '',
      prozent: ok && istZahl(w.anteil) ? `${Math.round(100 * w.anteil)} %` : STRICH,
      heute: istZahl(w.heute_kwh) ? `heute ${zahl(w.heute_kwh, 1)} kWh` : `heute ${STRICH}`,
      balkenB: s.an ? Math.max(4, LISTE.BALKEN * Math.min(1, Math.max(0, w.anteil || 0))) : 0,
    };
  });

  // Teile: Ecken und Fugen auf der Bühne
  const teile = (Array.isArray(Zg.teile) ? Zg.teile : []).filter((t) => zuWert.has(t.feld)).map((t) => {
    const tb = { ...t, mitte: T(t.mitte) };
    const z = Tz(zl);
    return { feld: t.feld, wert: zuWert.get(t.feld), ecken: ecken(tb, z), fugen: fugen(tb, z) };
  });

  // Umrisse: Dach und Schuppen gefüllt, First gestrichelt
  const strich = nacht ? '#333' : '#4a4a4a';
  const umrisse = (Array.isArray(Zg.umrisse) ? Zg.umrisse : []).map((u) => ({
    art: u.art, d: pfad(u.punkte.map(T), u.art !== 'first'), strich, fuellung: u.art === 'first' ? 'none' : '#0b0b0b',
    breite: u.art === 'first' ? 1 : 1.5, strichel: u.art === 'first' ? '6 5' : null,
  }));

  // Marken: schwarze Pille mit Feldnummer(n) im Ring und Leistung; ohne Leistung (Nacht, alt) nur die Nummer(n)
  const marken = (Array.isArray(Zg.marken) ? Zg.marken : []).filter((k) => zuWert.has(k.feld)).map((k) => {
    const i = zuWert.get(k.feld);
    const w = wl[i];
    const mehr = w.felder.length > 1;
    const mitWert = w.an;
    const W = mitWert ? (mehr ? 156 : 126) : (mehr ? 67 : 38);
    let x;
    let y;
    let klammer = null;
    if (k.seite === 'klammer') {
      const o = T(k.oben);
      const u = T(k.unten);
      const X = E.x + E.k * k.x;
      const my = (o[1] + u[1]) / 2;
      klammer = {
        d: `M${o[0] + 4},${o[1]} L${X - 8},${o[1]} Q${X},${o[1]} ${X},${o[1] + 8} L${X},${u[1] - 8} Q${X},${u[1]} ${X - 8},${u[1]} L${u[0] + 4},${u[1]}`,
        punkte: [[o[0] + 3, o[1]], [u[0] + 3, u[1]]],
        linie: [X, my, X + 12, my],
      };
      x = X + 12;
      y = my - H_MARKE / 2;
    } else {
      const p = T(k.an);
      x = k.seite === 'links' ? p[0] - W : p[0] - W / 2;
      y = p[1] - H_MARKE / 2;
    }
    return {
      wert: i, x, y, b: W, h: H_MARKE, mitWert, klammer,
      ringe: w.felder.map((nr, j) => ({ x: x + 20 + j * 29, y: y + H_MARKE / 2, nr })),
      text: { x: x + W - 13, y: y + H_MARKE / 2 + 8 },
    };
  });

  // Liste rechts: Kopf „x kW jetzt“, „heute erzeugt“, dann je Gruppe ein Titel und die Zeilen
  const gruppen = [];
  wl.forEach((w, i) => {
    let g = gruppen.find((x) => x.name === w.gruppe);
    if (!g) { g = { name: w.gruppe, werte: [] }; gruppen.push(g); }
    g.werte.push(i);
  });
  const platz = LISTE.UNTEN - LISTE.Y0 - gruppen.reduce((a, g, j) => a + (j === 0 ? 6 : 14) + 24, 0);
  const zh = wl.length ? Math.max(40, Math.min(LISTE.ZH, platz / wl.length)) : LISTE.ZH;
  const liste = [];
  let y = LISTE.Y0;
  gruppen.forEach((g, j) => {
    y += j === 0 ? 6 : 14;
    liste.push({ art: 'kopf', text: String(g.name).toLocaleUpperCase('de-DE'), y: y + 14 });
    y += 24;
    for (const i of g.werte) { liste.push({ art: 'zeile', wert: i, y }); y += zh; }
  });
  const summeAn = istZahl(felder.summe_w) && felder.summe_w >= AN_AB_W;
  const kwp = istZahl(felder.kwp) ? zahl(felder.kwp, 1) : STRICH;
  const summe = {
    an: summeAn,
    zahl: istZahl(felder.summe_w) ? zahl(felder.summe_w / 1000, 1) : STRICH,
    zeile: summeAn && istZahl(felder.kwp) && felder.kwp > 0 ? `jetzt · ${Math.round((100 * felder.summe_w) / (felder.kwp * 1000))} % von ${kwp} kWp` : `jetzt · ${kwp} kWp`,
    heute: istZahl(felder.heute_kwh) ? zahl(felder.heute_kwh, 1) : STRICH,
    heuteAn: summeAn || (istZahl(felder.heute_kwh) && felder.heute_kwh > 0),
  };
  return { nacht, werte: wl, teile, umrisse, marken, liste, summe };
}
