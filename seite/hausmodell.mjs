// Hausansicht der Übersicht (freigegebene Probe „Variante C“, 02.12.2026): reine Rechnung ohne DOM. Lage aller Teile aus
// szene.json (seite/bild/hausansicht, Paket tablet_arbeit/hausansicht/paket); Zustand, Farbe und Richtung je Ding aus dem Modell
// der Übersicht (modell.mjs baue(): dieselben Ringe wie der Stern); Perlen mit der Punktrechnung der Speichen (bewegung.mjs)
// entlang der Polylinie, nur auf den sichtbaren Stücken; Tag/Nacht wie das Wettersymbol im Kopf; Speichersegmente nach Ladestand;
// Bild des Lüfterstreifens; Tippflächen und Umschalter „Haus · Stern“ mit der gemerkten Stellung. Gezeichnet wird in hausansicht.mjs.
import { FARBE } from './modell.mjs';
import * as B from './bewegung.mjs';
import { segmente } from './speicher3dmodell.mjs';

// Dinge der Szene → Ringe des Modells (modell.mjs, stern.mjs)
export const DINGE = Object.freeze({ pv: 'pv', speicher: 'akku', netz: 'netz', wp: 'wp', haus: 'haus', wallbox: 'wall' });
export const IDS = Object.freeze(Object.keys(DINGE));
// Nummer je Ding beim Aufbau nach dem Laden (wie die Ringe des Sterns: pv, akku, netz, wp, wall, haus)
export const NR = Object.freeze({ pv: 0, speicher: 1, netz: 2, wp: 3, wallbox: 4, haus: 5 });

// Feste Dateien (src/server.js liefert genau diese)
export const WEG = '/bild/hausansicht/';
export const DATEIEN = Object.freeze({ szene: 'szene.json', nacht: 'nacht.webp', tag: 'tag.webp', luefter_nacht: 'luefter_nacht.webp', luefter_tag: 'luefter_tag.webp' });

// Maße und Farben (LIESMICH des Pakets). Der Schein der Bahn sind zwei breite, schwache Ränder unter dem Kern (kein SVG-Filter).
export const MASS = Object.freeze({
  kern: 3, kernNetz: 2.5,
  schein: Object.freeze([Object.freeze([12, 0.16]), Object.freeze([7, 0.3])]), // [Breite, Deckkraft], außen zuerst
  perleR: 6, perleNetz: 4.5 / 5.5, // Kreis der Perle (Hof) bei der größten Perle der Speichen; Netz kleiner
  punktR: 3.6, linie: 1.5,
  lampeR: 1.5, lampeSchein: 4.5,
  wert: 26, name: 23, hof: 6, hofDeckkraft: 0.85,
});
export const FARBEN = Object.freeze({ linie: '#4a4a4a', punktRuht: '#6a6a6a', segment: '#80ff98', lampe: '#80ff98', wert: '#fff', name: '#8e8e8e',
  grau: '#8e8e8e', aktiv: '#fff', inaktiv: '#6e6e6e' });

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const istPunkt = (p) => Array.isArray(p) && p.length >= 2 && istZahl(p[0]) && istZahl(p[1]);
const istRechteck = (r) => !!r && typeof r === 'object' && istZahl(r.x) && istZahl(r.y) && istZahl(r.b) && istZahl(r.h) && r.b > 0 && r.h > 0;
const ZEILEN = ['wert1', 'wert2', 'name'];

// Szene prüfen: alles, was die Zeichnung braucht, in der erwarteten Form; sonst null (die Seite zeigt dann den Stern)
export function pruefeSzene(s) {
  try {
    if (!s || typeof s !== 'object' || !istRechteck(s.flaeche) || !istPunkt(s.nabe)) return null;
    for (const id of IDS) {
      const b = s.bahnen && s.bahnen[id];
      if (!Array.isArray(b) || b.length < 2 || !b.every((p) => istPunkt(p) && (p[2] === 0 || p[2] === 1))) return null;
      const d = s.dinge && s.dinge[id];
      if (!d || typeof d.name !== 'string' || !istPunkt(d.punkt) || !istRechteck(d.tipp)) return null;
      if (!Array.isArray(d.linie) || d.linie.length !== 2 || !d.linie.every(istPunkt)) return null;
      const e = d.etikett;
      if (!e || !istZahl(e.x) || !['links', 'mitte'].includes(e.ausrichtung) || !Array.isArray(e.zeilen) || !e.zeilen.length) return null;
      if (!e.zeilen.every((z) => z && ZEILEN.includes(z.art) && istZahl(z.grundlinie_y))) return null;
    }
    const sg = s.speicher_segmente;
    if (!Array.isArray(sg) || sg.length !== 10 || !sg.every((q) => Array.isArray(q) && q.length === 4 && q.every(istPunkt))) return null;
    if (!istPunkt(s.speicher_lampe) || !Array.isArray(s.mp_lampen) || !s.mp_lampen.every(istPunkt)) return null;
    const L = s.luefter;
    if (!istRechteck(L) || !Number.isInteger(L.bilder) || L.bilder < 1 || !istZahl(L.periode_grad) || !(L.schritt_grad > 0)) return null;
    const U = s.umschalter;
    if (!U || !istZahl(U.punkt && U.punkt.mitte_x)) return null;
    for (const a of ANSICHTEN) if (!U[a] || typeof U[a].text !== 'string' || !istZahl(U[a].mitte_x) || !istZahl(U[a].grundlinie_y) || !istRechteck(U[a].tipp)) return null;
    return s;
  } catch { return null; }
}

// ---------- Bahnen: Polylinie vom Ding (Punkt 0) zur Nabe (letzter Punkt), Weglänge s ab dem Ding
// Sichtbare Stücke [von, bis] in Weglänge: jeder Punkt gilt bis zur Mitte zu seinen Nachbarn, die Grenze zwischen sichtbar und verdeckt
// liegt also in der Mitte zwischen einem sichtbaren und einem verdeckten Punkt.
export function bahn(punkte) {
  const pkt = punkte.map((p) => [p[0], p[1]]);
  const n = pkt.length;
  const s = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pkt[i][0] - pkt[i - 1][0], pkt[i][1] - pkt[i - 1][1]));
  const laenge = s[n - 1];
  const stuecke = [];
  for (let i = 0; i < n; i++) {
    if (punkte[i][2] !== 1) continue;
    const a = i === 0 ? 0 : (s[i - 1] + s[i]) / 2;
    const e = i === n - 1 ? laenge : (s[i] + s[i + 1]) / 2;
    const l = stuecke[stuecke.length - 1];
    if (l && Math.abs(l[1] - a) < 1e-9) l[1] = e; else stuecke.push([a, e]);
  }
  return { pkt, s, laenge, stuecke };
}

// Ort bei der Weglänge x (auf die Bahn begrenzt)
export function ort(b, x) {
  const { pkt, s } = b;
  if (!(x > 0)) return pkt[0].slice();
  if (x >= b.laenge) return pkt[pkt.length - 1].slice();
  let i = 1;
  while (i < s.length - 1 && s[i] < x) i++;
  const f = s[i] > s[i - 1] ? (x - s[i - 1]) / (s[i] - s[i - 1]) : 0;
  return [pkt[i - 1][0] + (pkt[i][0] - pkt[i - 1][0]) * f, pkt[i - 1][1] + (pkt[i][1] - pkt[i - 1][1]) * f];
}
export const sichtbar = (b, x) => b.stuecke.some(([a, e]) => x >= a && x <= e);

// Linienzüge der sichtbaren Stücke (für die Zeichnung), je Stück die Punkte als „x,y x,y …“ (auf 0,1 gerundet)
const r1 = (v) => Math.round(v * 10) / 10;
export function linien(b) {
  return b.stuecke.map(([a, e]) => {
    const z = [ort(b, a)];
    for (let i = 0; i < b.pkt.length; i++) if (b.s[i] > a + 1e-9 && b.s[i] < e - 1e-9) z.push(b.pkt[i]);
    z.push(ort(b, e));
    return z.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
  });
}

// ---------- Zustand je Ding aus dem Ring des Modells (genau wie die Speiche im Stern: Farbe = FARBE[zustand], leuchtet bei gibt/nimmt;
// Richtung +1 zur Nabe hin, −1 von der Nabe zum Ding – entlang der Liste heißt +1 Ding → Nabe, wie s auf der Speiche)
export function bahnZustand(ring) {
  const zustand = ring && typeof ring.zustand === 'string' && FARBE[ring.zustand] ? ring.zustand : 'fehlt';
  const an = zustand === 'gibt' || zustand === 'nimmt';
  return { zustand, an, farbe: FARBE[zustand], richtung: an && (ring.richtung === 1 || ring.richtung === -1) ? ring.richtung : 0,
    punkt: an ? FARBE[zustand] : FARBEN.punktRuht };
}

// Texte des Etiketts aus dem Ring (wie stern.mjs schreibeZeilen / zeigeZahlen): die erste Zeile mit dem Pfeil als eigenem Stück in der
// Farbe des Ziels (Pfeil und Farbe gehören zum Ziel, nicht zum gleitenden Zwischenwert), die zweite (Speicher: Ladestand); grau, wenn
// der Wert fehlt
export function etikettTexte(ring, ziel = ring) {
  const z = ring && Array.isArray(ring.zeilen) ? ring.zeilen : [];
  const erste = typeof z[0] === 'string' ? z[0] : '–';
  const rest = /^[↑↓] /.test(erste) ? erste.slice(2) : erste;
  const pf = ziel && ziel.pfeilFarbe ? ziel.pfeilFarbe : null;
  const zz = ziel && Array.isArray(ziel.zeilen) && typeof ziel.zeilen[0] === 'string' ? ziel.zeilen[0] : erste;
  return {
    wert1: pf ? { pfeil: `${zz.slice(0, 1)} `, pfeilFarbe: pf, rest } : { pfeil: '', pfeilFarbe: null, rest },
    wert2: { pfeil: '', pfeilFarbe: null, rest: typeof z[1] === 'string' ? z[1] : '' },
    grau: !!ziel && ziel.zustand === 'fehlt',
  };
}

// ---------- Perlen: die Punkte der Speichen (bewegung.mjs punkteAus / punkteStill mit der Länge der Bahn) an ihren Ort auf der Bahn;
// wie im Stern bei s + 4 (stern.mjs: k.a + d · (s + 4)). Auf verdeckten Stücken keine Perle (null), sonst {x, y, r, deckkraft}.
// Die Liste folgt den Plätzen der Punkte (Platz j → Perle j).
export const VOR = 4;
export function perlen(b, punkte) {
  return (punkte || []).map((q) => {
    if (!q || !(q.deckkraft > 0)) return null;
    const x = q.s + VOR;
    if (!sichtbar(b, x)) return null;
    const [px, py] = ort(b, x);
    return { x: px, y: py, r: q.radius, deckkraft: q.deckkraft };
  });
}

// ---------- Tag/Nacht wie das Symbol im Kopf (stern.mjs bewegeWetter: Sonne bei w.tag, sonst Mond; w = modell.wetter(), tag =
// stand.wetter.tag !== false). Ohne Wetter bleibt, was zuletzt galt (am Anfang Tag, wie bei fehlendem Feld „tag“).
export function istTag(m, bisher = true) {
  const w = m && m.wetter;
  return w && typeof w === 'object' ? w.tag !== false : bisher !== false;
}
// Überblenden: Anteil des Tagbilds 0 (Nacht) … 1 (Tag); weich über UEBERBLEND_S, sofort beim ersten Bild, ohne Bilderschleife
// (Stufe „aus“) und im Standbild
export const UEBERBLEND_S = 1.2;
export function ueberblende(anteil, tag, dt, sofort) {
  const ziel = tag ? 1 : 0;
  if (sofort || !istZahl(anteil)) return ziel;
  const d = Math.max(0, istZahl(dt) ? dt : 0) / UEBERBLEND_S;
  const neu = anteil < ziel ? Math.min(ziel, anteil + d) : Math.max(ziel, anteil - d);
  return Math.abs(neu - ziel) < 1e-9 ? ziel : neu; // ohne Rest aus der Gleitkommarechnung ganz am Ziel
}

// ---------- Speichersegmente: Füllung je Segment von unten (wie die Speicher-Ansicht in 3D: bis zum Ladestand voll, das oberste
// angefangene anteilig von links); soc in Prozent, ohne Wert alles aus
export const segmentFuellung = (soc) => segmente(istZahl(soc) ? soc / 100 : null);
// Viereck eines Segments (unten links, unten rechts, oben rechts, oben links), angefangen von links bis zum Anteil f
export function segmentViereck(q, f) {
  const k = Math.max(0, Math.min(1, f));
  const mit = (a, b) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  return [q[0], mit(q[0], q[1]), mit(q[3], q[2]), q[3]];
}
// Helligkeit je Segment wie die Balken des Speichersymbols (bewegung.mjs akkuBalken): ohne Fluss leuchten alle gefüllten gleich; bei
// Fluss (nur in „voll“) läuft ein heller Platz durch die gefüllten, beim Laden (−1) von unten nach oben, beim Entladen (+1) von oben
// nach unten, ein Durchgang so lang wie im Symbol (2,6 Takte je s auf drei Balken)
export const SEGMENT_GRUND = 0.72;
export function segmentHell(T, fuell, richtung, i) {
  if (!(fuell[i] > 0)) return 0;
  const n = fuell.filter((f) => f > 0).length;
  if (!richtung || n < 2 || !istZahl(T)) return 1;
  const lauf = Math.floor(T * 2.6 * n / 3) % n;
  return (richtung < 0 ? i : n - 1 - i) === lauf ? 1 : SEGMENT_GRUND;
}

// ---------- Lüfter der Wärmepumpe: Bild des Streifens aus dem Winkel der Übersicht (bewegung.mjs luefterWinkel, nur in „voll“);
// Bild i = Ruhelage − i · Schritt (im Uhrzeigersinn), Bild 0 = Ruhelage = Grundbild
export function luefterBild(L, w, T, voll) {
  if (!voll) return 0;
  const p = L.periode_grad;
  const winkel = ((B.luefterWinkel(istZahl(w) ? w : 0, T) % p) + p) % p;
  return Math.floor(winkel / L.schritt_grad + 1e-9) % L.bilder;
}

// ---------- Tippflächen: Rechteck des Etiketts (aus der Szene, mindestens so groß wie die gemessenen Texte + 8 px je Seite, mindestens
// 96 × 64) und ein Kreis um den Punkt am Ding
export const TIPP = Object.freeze({ b: 96, h: 64, rand: 8, randY: 4, dingR: 36 });
export function tipp(ding, box) {
  let x0 = ding.tipp.x; let y0 = ding.tipp.y; let x1 = x0 + ding.tipp.b; let y1 = y0 + ding.tipp.h;
  if (box && box.width > 0 && box.height > 0 && [box.x, box.y, box.width, box.height].every(istZahl)) {
    x0 = Math.min(x0, box.x - TIPP.rand); x1 = Math.max(x1, box.x + box.width + TIPP.rand);
    y0 = Math.min(y0, box.y - TIPP.randY); y1 = Math.max(y1, box.y + box.height + TIPP.randY);
  }
  if (x1 - x0 < TIPP.b) { const d = (TIPP.b - (x1 - x0)) / 2; x0 -= d; x1 += d; }
  if (y1 - y0 < TIPP.h) { const d = (TIPP.h - (y1 - y0)) / 2; y0 -= d; y1 += d; }
  return { rechteck: { x: x0, y: y0, b: x1 - x0, h: y1 - y0 }, punkt: [ding.punkt[0], ding.punkt[1]], r: TIPP.dingR };
}
export const imRechteck = (r, p) => !!r && !!p && p.x >= r.x && p.x <= r.x + r.b && p.y >= r.y && p.y <= r.y + r.h;
export const imTipp = (t, p) => !!t && !!p && (imRechteck(t.rechteck, p) || Math.hypot(p.x - t.punkt[0], p.y - t.punkt[1]) <= t.r);
// Welches Ding liegt unter p (Reihenfolge der Szene)? tipps: {id: tipp(...)}; sonst null
export function dingBei(tipps, p) {
  for (const id of IDS) if (tipps && imTipp(tipps[id], p)) return id;
  return null;
}

// ---------- Umschalter „Haus · Stern“ und die gemerkte Stellung (je Gerät in localStorage; jeder Zugriff geschützt, ohne Speicher Haus)
export const ANSICHTEN = Object.freeze(['haus', 'stern']);
export const GRUNDSTELLUNG = 'haus';
export const ANSICHT_SCHLUESSEL = 'uebersicht_ansicht';
export function umschalterBei(U, p) {
  for (const a of ANSICHTEN) if (U && U[a] && imRechteck(U[a].tipp, p)) return a;
  return null;
}
// speicher: der Speicher oder eine Funktion, die ihn holt (der Zugriff auf window.localStorage selbst kann werfen)
const holen = (speicher) => (typeof speicher === 'function' ? speicher() : speicher);
export function leseAnsicht(speicher) {
  try {
    const s = holen(speicher);
    const v = s && typeof s.getItem === 'function' ? s.getItem(ANSICHT_SCHLUESSEL) : null;
    return ANSICHTEN.includes(v) ? v : GRUNDSTELLUNG;
  } catch { return GRUNDSTELLUNG; }
}
export function merkeAnsicht(speicher, a) {
  if (!ANSICHTEN.includes(a)) return false;
  try {
    const s = holen(speicher);
    if (!s || typeof s.setItem !== 'function') return false;
    s.setItem(ANSICHT_SCHLUESSEL, a);
    return true;
  } catch { return false; }
}
// &ansicht=haus|stern in der Adresse (Standbilder, Prüfen): gilt für diese Seite, wird nicht gemerkt
export function ansichtAusAdresse(suche) {
  try {
    const v = new URLSearchParams(typeof suche === 'string' ? suche : '').get('ansicht');
    return ANSICHTEN.includes(v) ? v : null;
  } catch { return null; }
}
