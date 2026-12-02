// Zeichnung: baut das SVG einmal auf (aufbau) und zeichnet ein Anzeigemodell hinein (zeichne).
// Kein Abruf, keine Bewegung. Maße, Farben und Symbole wie im Prototyp (entwurf_stern.html).
import { FARBE, wetterWortPasst, LEUCHTRING, LEUCHT_BOGEN } from './modell.mjs';
import * as B from './bewegung.mjs';
import { KNOPF, PREIS_X } from './schaltmodell.mjs';
import * as AbfallKopf from './abfallkopf.mjs';
import * as D3 from './stern3d.mjs'; // 3D-Bühne unter dem SVG (Ringe, Speichen, Perlen, Nabe); ohne WebGL bleibt alles 2D
// Hausansicht links statt des Sterns (Grundstellung; Umschalter „Haus · Stern“): Zeichnung in hausansicht.mjs, Rechnung in hausmodell.mjs
import * as Haus from './hausansicht.mjs';
import { ANSICHTEN, leseAnsicht, merkeAnsicht, ansichtAusAdresse, imTipp } from './hausmodell.mjs';

const NS = 'http://www.w3.org/2000/svg';
const GRUEN = FARBE.gibt;
const ORANGE = FARBE.nimmt;
const RUHE = FARBE.ruht;
const GRAU = '#8e8e8e';
const FL = '#1c1c1c';
const WEISS = '#fff';

const M = { x: 384, y: 440 };
const R = 222;
const r = 54;
const X0 = 790;
const X1 = 1240;
const XT = 1050;
const AUTO_Y = [100, 258];
const AUTO_B = 262;
const AUTO_H = 150;
const PX = X0;
const PW = X1 - X0;
const PY = 480;
const PH = 104;
const MELDUNG_MAX = 44;
const EINBLENDEN_S = 0.2; // 3D-Bühne: Ring nach dem Schließen einer Detailansicht wieder einblenden
const WARN_SCHRIFT = 23; // Warnung in der Fußzeile: Schriftgröße der Bezeichnungen, Farbe Orange

// Reihenfolge wie im Prototyp (Winkel in Grad, 0 = rechts, im Uhrzeigersinn); oben: Text über dem Ring
const KNOTEN = [
  ['pv', -90, 'PV', true],
  ['akku', -30, 'Speicher', true],
  ['netz', 30, 'Netz', false],
  ['wp', 90, 'Wärmepumpe', false],
  ['wall', 150, 'Wallbox', false],
  ['haus', 210, 'Haus', true],
];

const el = (n, a, p) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, a[k]);
  if (p) p.appendChild(e);
  return e;
};
const txt = (x, y, s, a, p) => {
  const e = el('text', { x, y, ...a }, p);
  e.textContent = s;
  return e;
};
const grenz = (x, a, b) => Math.max(a, Math.min(b, x));
const leere = (e) => { while (e.firstChild) e.removeChild(e.firstChild); };

// Schreibt ein Attribut nur, wenn es sich geändert hat (spart Arbeit je Bild)
const setze = (e, n, v) => {
  const c = e.__c || (e.__c = {});
  if (c[n] === v) return;
  c[n] = v;
  e.setAttribute(n, v);
};
const rund = (x) => Math.round(x * 100) / 100;
const text = (e, s) => { if (e.textContent !== s) e.textContent = s; };

let S = null; // Zustand des aufgebauten Bildes

// Für die Detailansichten: Lage der Ringe und Autos (Entwurfsfläche) und die Elemente, die beim Öffnen verschwinden
export const ORT = { M, R, r, autoX: 778, autoY: AUTO_Y, autoB: AUTO_B, autoH: AUTO_H, autoRechts: X1,
  // Block „Optimizer“ (Tippfläche) und das kleine Schaubild darin
  plan: { x0: X0, y0: 436, x1: X1, y1: 696, px: PX, py: PY, pw: PW, ph: PH } };
// In der Hausansicht kommen die Knoten aus den Dingen des Hauses: Ort am Ding (die Ansicht wächst von dort), der Punkt am Ding
// verschwindet beim Öffnen, dazu die Tippflächen (tipp)
export function teile() {
  if (!S) return null;
  const knoten = {};
  const haus = hausAktiv() ? Haus.teile(S.haus) : null;
  for (const id in S.knoten) {
    const k = S.knoten[id];
    knoten[id] = haus && haus[id] ? haus[id] : { x: k.x, y: k.y, g: k.g, ring: [k.kreis, k.bild] };
  }
  return { knoten, autos: S.autos.map((a) => ({ g: a.g, bild: a.bild })), plan: { g: S.opt } };
}
// Tippen auf einen Knoten aus teile(): Ring des Sterns im Umkreis 80, Ding der Hausansicht über seine Tippflächen
export const imKnoten = (k, p) => (k && k.tipp ? imTipp(k.tipp, p) : Math.hypot(p.x - k.x, p.y - k.y) <= 80);

// Für die Ansichten „Räume“ und „Abfall“ (detailzusatz.mjs): Temperaturzeile unten rechts (Gruppe, Anzahl der Einträge,
// Lage des Eintrags i: Mitte x, Grundlinie y, Schriftgröße)
export function zusatzTeile() {
  if (!S) return null;
  const n = S.m && Array.isArray(S.m.temperaturen) ? S.m.temperaturen.length : 0;
  return { temp: { g: S.temp, n, ort: (i) => (i >= 0 && i < n ? { x: X0 + i * (PW / n) + PW / n / 2, y: 743, gr: 27 } : null) },
    abfall: S.abfall ? S.abfall.g : null };
}

export function aufbau(svg) {
  if (S && S.d3) { S.d3.ende(); S.d3 = null; }
  leere(svg);
  S = { svg, knoten: {}, autos: [], planJson: null, m: null, T: 99, stufe: 'aus', wG: {}, bw: [0, 0], jetzt: null };
  // ---------- Hausansicht ganz unten (Grundbild der Fläche, Flüsse, Werte); ihr Umschalter kommt ganz nach oben (Ende von aufbau)
  const hausGrund = el('g', { display: 'none' }, svg);
  // ---------- Fahrzeugbilder (unter allem anderen): freigestellt, ganz und unverzerrt im Feld
  for (let i = 0; i < 2; i++) {
    const g = el('g', { transform: `translate(778 ${AUTO_Y[i]})` }, svg);
    const bild = el('image', { x: 0, y: 0, width: AUTO_B, height: AUTO_H, preserveAspectRatio: 'xMidYMid meet' }, g);
    const ersatz = el('g', { visibility: 'hidden' }, g);
    const a = { bild, ersatz, g, href: '', gezeichnet: '' };
    bild.addEventListener('error', () => { zeigeErsatz(a, true); });
    bild.addEventListener('load', () => { zeigeErsatz(a, false); });
    S.autos.push(a);
  }

  // ---------- Kopf (eigene Ebene #kopf, damit er mit dem Wetter stehen bleibt, wenn eine Detailansicht offen ist)
  const kopfSvg = (typeof document !== 'undefined' && document.getElementById('kopf')) || svg;
  if (kopfSvg !== svg) leere(kopfSvg);
  S.datum = el('rect', { x: 490, y: 16, width: 300, height: 52, rx: 26, fill: FL }, kopfSvg); // Datumsfläche (öffnet den Kalender)
  S.kopf = txt(640, 50, '', { 'text-anchor': 'middle', 'font-size': 23, 'font-weight': 700, fill: WEISS }, kopfSvg);
  const preis = el('text', { x: 1240, y: 50, 'text-anchor': 'end', 'font-size': 21, fill: GRAU }, kopfSvg);
  el('tspan', {}, preis).textContent = 'Strom ';
  S.preis = el('tspan', { fill: WEISS, 'font-weight': 700 }, preis);
  S.preisText = preis;
  // Knopf „Schalten“ ganz rechts (nur mit Schaltern im Stand): runde Fläche wie das Zurück-Zeichen, zwei Schalter im Linienstil
  S.knopf = el('g', { display: 'none' }, kopfSvg);
  S.knopfKreis = el('circle', { cx: KNOPF.x, cy: KNOPF.y, r: KNOPF.r - 1, fill: FL, stroke: '#3a3a3a', 'stroke-width': 2 }, S.knopf);
  const sy = el('g', { transform: `translate(${KNOPF.x} ${KNOPF.y})`, fill: 'none', stroke: WEISS, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, S.knopf);
  el('rect', { x: -10.5, y: -10, width: 21, height: 8.5, rx: 4.25 }, sy);
  el('circle', { cx: 6.25, cy: -5.75, r: 2.3, fill: WEISS, stroke: 'none' }, sy);
  el('rect', { x: -10.5, y: 1.5, width: 21, height: 8.5, rx: 4.25 }, sy);
  el('circle', { cx: -6.25, cy: 5.75, r: 2.3 }, sy);
  el('line', { x1: 0, y1: 84, x2: 1280, y2: 84, stroke: '#262626', 'stroke-width': 2 }, kopfSvg);
  wetterAufbau(kopfSvg);
  S.abfall = AbfallKopf.aufbau(kopfSvg); // Hinweis auf den nächsten Abholtermin, links im Kopf
  // Durchgestrichene Glocke links neben der Datumsfläche, solange die Klingel ausgeschaltet ist (kein Antippen, keine Bewegung)
  S.klingelAus = el('g', { display: 'none', transform: 'translate(434.7 24) scale(1.6)', fill: 'none', stroke: '#f5a93b', 'stroke-width': 1.9,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none' }, kopfSvg);
  for (const d of ['M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5', 'M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7', 'M10.3 21a1.94 1.94 0 0 0 3.4 0', 'm2 2 20 20']) el('path', { d }, S.klingelAus);

  // ---------- Stern
  const speichen = el('g', {}, svg);
  const punkte = el('g', {}, svg);
  KNOTEN.forEach(([id, w, name, oben], nr) => {
    const k = { id, oben, nr };
    k.x = M.x + R * Math.cos(w * Math.PI / 180);
    k.y = M.y + R * Math.sin(w * Math.PI / 180);
    const dx = (M.x - k.x) / R;
    const dy = (M.y - k.y) / R;
    k.dx = dx; k.dy = dy;
    k.a = { x: k.x + dx * (r + 3), y: k.y + dy * (r + 3) };
    k.len = R - r - 3;
    k.linie = el('line', { x1: k.a.x, y1: k.a.y, x2: M.x, y2: M.y, 'stroke-width': 3, 'stroke-linecap': 'round' }, speichen);
    // feste Punkte je Speiche, einer je Platz (bewegung.mjs); bewegt nur über transform und opacity
    k.p = [];
    for (let i = 0; i < B.PLAETZE.length; i++) k.p.push(el('circle', { r: 5, opacity: 0 }, punkte));
    k.pz = null; // Zustand der Punkte dieser Speiche (Phase, Richtung, Deckkraft je Platz)
    k.g = el('g', {}, svg);
    k.kreis = el('circle', { cx: k.x, cy: k.y, r, fill: FL, 'stroke-width': 5 }, k.g);
    k.bild = el('g', { transform: `translate(${k.x} ${k.y}) scale(1.12)`, fill: 'none', stroke: WEISS, 'stroke-width': 2.6,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, k.g);
    // Zwei Textzeilen, je mit einem Pfeil-Stück und dem Rest (bleiben bestehen, nur der Inhalt wechselt)
    k.zeilen = [0, 1].map(() => {
      const t = el('text', { 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 700, fill: WEISS }, k.g);
      return { t, pfeil: el('tspan', {}, t), rest: el('tspan', {}, t) };
    });
    k.name = txt(k.x, oben ? k.y - r - 20 : k.y + r + 36, name, { 'font-size': 23, fill: GRAU, 'text-anchor': 'middle' }, k.g);
    S.knoten[id] = k;
  });
  S.nabe = el('circle', { cx: M.x, cy: M.y, r: 9, fill: GRAU }, svg);
  symbole(S.knoten);
  // 3D-Bühne: wird beim ersten Bild aufgebaut (Hülle #uebersicht aus index.html); bis dahin und ohne WebGL alles 2D
  S.speichenG = speichen; S.punkteG = punkte;
  S.d3 = null; S.mit3d = false; S.ohne3d = false; S.d3sperre = false; S.d3verluste = 0; S.beobachter = null;
  S.huelle = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('uebersicht') : null;
  if (!S.huelle || S.huelle === svg) S.ohne3d = true;

  // ---------- rechte Spalte: Autos (Text)
  S.autoText = AUTO_Y.map((y) => autoZeile(y));
  el('line', { x1: X0, y1: 428, x2: X1, y2: 428, stroke: '#222', 'stroke-width': 2 }, svg);

  // ---------- Optimizer (ganzer Block als eine Gruppe: Tippfläche öffnet die Ansicht „Optimizer“, die ihn dabei verbirgt)
  S.opt = el('g', {}, svg);
  txt(X0, 462, 'Optimizer', { 'font-size': 22, fill: GRAU }, S.opt);
  S.stunden = txt(X1, 462, '', { 'font-size': 17, fill: '#5f5f5f', 'text-anchor': 'end' }, S.opt);
  S.plan = el('g', {}, S.opt);
  S.kein = txt(X0, 520, 'kein Plan', { 'font-size': 20, fill: GRAU, visibility: 'hidden' }, S.opt);
  el('line', { x1: X0, y1: 700, x2: X1, y2: 700, stroke: '#222', 'stroke-width': 2 }, svg);
  S.temp = el('g', {}, svg);

  // ---------- Meldung
  S.meldung = txt(40, 784, '', { 'font-size': 15, fill: GRAU }, svg);
  // Warnung (Gefrierschrank aus / ohne Antwort): Warnzeichen im Linienstil und bis zu drei Zeilen, die letzte auf der Zeile der Meldung
  S.warn = el('g', { visibility: 'hidden' }, svg);
  S.warnZeichen = el('g', { fill: 'none', stroke: ORANGE, 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, S.warn);
  el('path', { d: 'M0,-11 L12,10 L-12,10 Z' }, S.warnZeichen);
  el('path', { d: 'M0,-3 L0,3 M0,6.5 L0,6.6' }, S.warnZeichen);
  S.warnText = [0, 1, 2].map(() => txt(70, 784, '', { 'font-size': WARN_SCHRIFT, fill: ORANGE }, S.warn));

  // ---------- Hausansicht: gewählte Stellung (Adresse &ansicht=, sonst je Gerät gemerkt, sonst Haus); Szene im Standbild synchron
  const hausOben = el('g', {}, svg);
  S.ansicht = startAnsicht();
  S.hausAn = false;
  S.haus = null;
  S.haus = Haus.erzeuge({ grund: hausGrund, oben: hausOben, standbild: istStandbild(), geaendert: hausGeaendert });
  pruefeAnsicht();
}

// ---------- Hausansicht oder Stern
const istStandbild = () => {
  try { return typeof location !== 'undefined' && (/[#&]t=([0-9.]+)/.test(location.hash || '') || new URLSearchParams(location.search || '').has('vorlage')); } catch { return false; }
};
const speicher = () => window.localStorage; // Zugriff kann werfen (fängt hausmodell.mjs ab)
function startAnsicht() {
  let suche = '';
  try { suche = typeof location !== 'undefined' ? location.search || '' : ''; } catch { suche = ''; }
  return ansichtAusAdresse(suche) || leseAnsicht(speicher);
}
// Hausansicht sichtbar: gewählt und kein Rückfall (Szene oder nötiges Grundbild fehlt: dann der Stern, ohne Meldung)
const hausAktiv = () => !!S && S.ansicht === 'haus' && Haus.zustand(S.haus) !== 'fehlt';
// Szene geladen bzw. fehlt, Grundbild fehlt: neu entscheiden und ein Bild zeichnen (auch ohne Bilderschleife)
function hausGeaendert() {
  if (!S || !S.haus) return;
  pruefeAnsicht();
  if (S.m) { Haus.zeichne(S.haus, S.m); bewege(S.T, S.stufe); }
}
// Sichtbare Ansicht herstellen. Haus: die 3D-Bühne des Sterns läuft nicht (Kontext frei wie ruhe3d), die Teile des Sterns im SVG
// sind verborgen; Stern: die Teile wieder da, die Bühne baut das nächste Bild auf.
function pruefeAnsicht() {
  const zustand = Haus.zustand(S.haus);
  Haus.umschalter(S.haus, zustand !== 'fehlt', S.ansicht);
  const an = hausAktiv();
  if (an === S.hausAn) return;
  S.hausAn = an;
  if (an) {
    if (S.d3) { S.d3.ende(); S.d3 = null; }
    if (S.mit3d) zeige3d(false);
  }
  for (const id in S.knoten) { if (an) S.knoten[id].g.setAttribute('display', 'none'); else S.knoten[id].g.removeAttribute('display'); }
  for (const e of [S.speichenG, S.punkteG, S.nabe]) { if (an || S.mit3d) e.setAttribute('display', 'none'); else e.removeAttribute('display'); }
  Haus.zeige(S.haus, an);
}
// Umschalten (Tipp auf „Haus“ bzw. „Stern“): Stellung je Gerät merken, sofort zeigen
export function setzeAnsicht(a) {
  if (!S || !ANSICHTEN.includes(a)) return;
  S.ansicht = a;
  merkeAnsicht(speicher, a);
  pruefeAnsicht();
  if (S.m) bewege(S.T, S.stufe);
}
// Für detail.mjs (treffer): Tipp auf den Umschalter? Dann umschalten und true
export function umschalten(p) {
  if (!S || Haus.zustand(S.haus) === 'fehlt') return false;
  const a = Haus.umschalterBei(S.haus, p);
  if (!a) return false;
  if (a !== S.ansicht) setzeAnsicht(a);
  return true;
}
// Gezeigte Ansicht ('haus' | 'stern'), z. B. für Tests und Diagnose
export const ansicht = () => (S ? (hausAktiv() ? 'haus' : 'stern') : null);

// Wetter im Kopf: rechts neben der Datumsfläche, links von „Strom“. Symbol im Linienstil der Ringsymbole
// (Sonne, Mond, Wolke, dazu Regen, Niesel, Schnee, Nebel, Blitz), in Farbe (Sonne gelb, Wolke hellgrau, Regen blau,
// Schnee weiß, Nebel grau, Gewitter gelb-blau; alt: alles grau), daneben die Außentemperatur groß und ein Wort klein.
export const WOLKE = 'M-10,7 L9,7 A5.5,5.5 0 0 0 9.5,-3.9 A7.5,7.5 0 0 0 -4.5,-4.5 A5.8,5.8 0 0 0 -10,7 Z';
export const MOND = 'M6,-8 A10,10 0 1 0 6,8 A8.2,8.2 0 0 1 6,-8 Z';
export const BLITZ = 'M3,7 L-1.5,13 L1.5,13 L-0.5,18 L5.5,11 L2.2,11 Z';
export const WETTER_FARBE = { sonne: '#e8c53a', mond: '#e6e0c8', wolke: '#c9c9c9', regen: '#4a90d9', schnee: '#fff', nebel: '#8e8e8e', blitz: '#e8c53a' };
// Lage der Teile je Art: [x, y, Maßstab] oder null (unsichtbar); fall (Regen, Schnee …) und blitz in der Lage der vorderen Wolke
const OBEN = { hinten: [-6, -9, 0.7], vorne: [2, -4, 1] };
export const WETTER_LAGE = {
  klar: { himmel: [0, 0, 1], hinten: null, vorne: null },
  heiter: { himmel: [-3, -3, 0.9], hinten: null, vorne: [6, 7, 0.65] },
  wolkig: { himmel: [-6, -6, 0.75], hinten: null, vorne: [4, 5, 1] },
  bedeckt: { himmel: null, hinten: [-6, -5, 0.8], vorne: [4, 5, 1] },
  nebel: { himmel: null, hinten: null, vorne: [1, -7, 0.9], nebel: [0, 0, 1] },
  niesel: { himmel: null, ...OBEN, fall: 'niesel' },
  regen: { himmel: null, ...OBEN, fall: 'regen' },
  eisregen: { himmel: null, ...OBEN, fall: 'eis' },
  schnee: { himmel: null, ...OBEN, fall: 'schnee' },
  schauer: { himmel: [-7, -8, 0.7], hinten: null, vorne: [2, -4, 1], fall: 'regen' },
  schneeschauer: { himmel: [-7, -8, 0.7], hinten: null, vorne: [2, -4, 1], fall: 'schnee' },
  gewitter: { himmel: null, ...OBEN, fall: 'gewitter', blitz: true },
};
export const FAELLE = ['regen', 'niesel', 'schnee', 'eis', 'gewitter'];

// Ein Teil des Symbols in die Gruppe g zeichnen (Einheiten um 0/0 wie die Ringsymbole). Rückgabe: Liste [Element, Attribut,
// Farbe] der farbigen Elemente, damit faerbe() sie grau stellen kann. hof: Füllung der Wolke (Grund).
export function zeichneTeil(g, teil, hof = '#000') {
  const F = WETTER_FARBE;
  const liste = [];
  const merke = (e, a, c) => { liste.push([e, a, c]); return e; };
  const strich = (n, a, c) => merke(el(n, { ...a, stroke: c, fill: 'none' }, g), 'stroke', c);
  const punkt = (x, y, r, c) => merke(el('circle', { cx: x, cy: y, r, fill: c, stroke: 'none' }, g), 'fill', c);
  if (teil === 'sonne') {
    strich('circle', { cx: 0, cy: 0, r: 6 }, F.sonne);
    for (let i = 0; i < 8; i++) {
      const w = i * Math.PI / 4;
      strich('line', { x1: rund(9.5 * Math.cos(w)), y1: rund(9.5 * Math.sin(w)), x2: rund(13 * Math.cos(w)), y2: rund(13 * Math.sin(w)) }, F.sonne);
    }
  } else if (teil === 'mond') strich('path', { d: MOND, transform: 'rotate(-20)' }, F.mond);
  else if (teil === 'wolke') {
    merke(el('path', { d: WOLKE, fill: hof, stroke: F.wolke }, g), 'stroke', F.wolke);
  } else if (teil === 'regen' || teil === 'gewitter') {
    const xs = teil === 'regen' ? [-4.5, 1.5, 7.5] : [-5, 9];
    for (const x of xs) strich('line', { x1: x, y1: 10, x2: x - 2, y2: 15 }, F.regen);
  } else if (teil === 'niesel') {
    for (const [x, y] of [[-4.5, 11], [1.5, 14], [7.5, 11]]) punkt(x, y, 1.3, F.regen);
  } else if (teil === 'schnee') {
    for (const [x, y] of [[-4.5, 11.5], [1.5, 15], [7.5, 11.5]]) punkt(x, y, 1.8, F.schnee);
  } else if (teil === 'eis') {
    for (const x of [-4.5, 7.5]) strich('line', { x1: x, y1: 10, x2: x - 2, y2: 15 }, F.regen);
    punkt(1.5, 13.5, 1.8, F.schnee);
  } else if (teil === 'nebel') {
    for (const [x1, x2, y] of [[-12, 9, 4], [-8, 13, 9], [-12, 7, 14]]) strich('line', { x1, y1: y, x2, y2: y }, F.nebel);
  } else if (teil === 'blitz') {
    merke(el('path', { d: BLITZ, fill: F.blitz, stroke: 'none' }, g), 'fill', F.blitz);
  }
  return liste;
}
// Farben gezeichneter Teile (Liste aus zeichneTeil): alt = alles grau, sonst die eigene Farbe
export function faerbe(liste, alt) {
  for (const [e, a, c] of liste) setze(e, a, alt ? GRAU : c);
}
// Ganzes Symbol ohne Bewegung (Spalten je Tag in der Wetter-Ansicht); ohne bekannte Art nichts
export function wetterSymbol(g, art, tag, alt, hof = '#000') {
  const L = WETTER_LAGE[art];
  if (!L) return;
  const teil = (lage, name) => {
    if (!lage) return;
    const t = el('g', { transform: `translate(${lage[0]} ${lage[1]}) scale(${lage[2]})` }, g);
    const liste = zeichneTeil(t, name, hof);
    if (alt) faerbe(liste, true);
  };
  teil(L.himmel, tag ? 'sonne' : 'mond');
  teil(L.hinten, 'wolke');
  teil(L.vorne, 'wolke');
  if (L.fall) teil(L.vorne, L.fall);
  if (L.blitz) teil(L.vorne, 'blitz');
  if (L.nebel) teil(L.nebel, 'nebel');
}

function wetterAufbau(svg) {
  const g = el('g', { display: 'none' }, svg);
  const sym = el('g', { transform: `translate(${WETTER_SYMBOL.x} ${WETTER_SYMBOL.y}) scale(${WETTER_SYMBOL.k})`, fill: 'none', 'stroke-width': 2.2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  const farbig = [];
  const teil = (eltern, name) => { farbig.push(...zeichneTeil(eltern, name)); return eltern; };
  const sonne = el('g', {}, sym);
  const dreh = teil(el('g', {}, sonne), 'sonne');
  const mond = teil(el('g', {}, sym), 'mond');
  const hinten = teil(el('g', {}, sym), 'wolke');
  // Niederschlag hinter der vorderen Wolke (die Wolke deckt den Ansatz der Striche)
  const faelle = {};
  for (const f of FAELLE) {
    const aussen = el('g', {}, sym);
    faelle[f] = { aussen, innen: teil(el('g', {}, aussen), f) };
  }
  const vorne = teil(el('g', {}, sym), 'wolke');
  const blitz = teil(el('g', {}, sym), 'blitz');
  const nebel = teil(el('g', {}, sym), 'nebel');
  const t = el('text', { x: 878, y: 52, 'font-size': 30, 'font-weight': 700, fill: WEISS }, g);
  const temp = el('tspan', {}, t);
  const wort = el('tspan', { dx: 9, 'font-size': 17, 'font-weight': 400, fill: GRAU }, t);
  S.wetter = { g, sym, sonne, dreh, mond, hinten, vorne, faelle, blitz, nebel, farbig, temp, wort, t, w: null };
}

// Für den Bereich „Schalten“: Kreis des Knopfs im Kopf (hell, solange der Bereich offen ist)
export const schaltKnopf = () => (S && S.knopfKreis ? S.knopfKreis : null);
// Für den Kalender: Datumsfläche im Kopf (etwas heller, solange der Kalender offen ist)
export const datumFlaeche = () => (S && S.datum ? S.datum : null);

// Für die Wetter-Ansicht: Umriss des Wetters im Kopf (Bühnenmaß, der Kopf ist 1:1), Mitte des Symbols und die Gruppe;
// ohne Wetter im Kopf null
export const WETTER_SYMBOL = { x: 842, y: 42, k: 1.2 };
export function kopfWetter() {
  if (!S || !S.wetter || !S.wetter.w) return null;
  let r = null;
  try { r = S.wetter.g.getBBox(); } catch { r = null; }
  if (!r || !(r.width > 0)) return null;
  return { g: S.wetter.g, x: r.x, y: r.y, width: r.width, height: r.height };
}

const lage = (e, l, zug = 0) => {
  setze(e, 'visibility', l ? 'visible' : 'hidden');
  if (l) setze(e, 'transform', `translate(${rund(l[0] + zug)} ${l[1]}) scale(${l[2]})`);
};

function zeichneWetter(m) {
  const W = S.wetter;
  const w = m.wetter;
  W.w = w;
  setze(W.g, 'display', w ? 'inline' : 'none'); // display, weil Kinder mit visibility=visible ein verstecktes Elternteil durchbrechen
  if (!w) return;
  faerbe(W.farbig, w.alt);
  setze(W.t, 'fill', w.alt ? GRAU : WEISS);
  text(W.temp, w.temp);
  text(W.wort, w.wort);
  // Platz bis „Strom“ messen (Lage von „Strom“ ist schon gesetzt); passt das Wort nicht, entfällt es
  let passt = true;
  try {
    const b = W.t.getBBox(); const p = S.preisText.getBBox();
    passt = !(b.width > 0 && p.width > 0) || wetterWortPasst(b.x + b.width, p.x);
  } catch { passt = true; }
  if (!passt) text(W.wort, '');
}

// Nur der Kopf (Wetter): solange eine Detailansicht die Übersicht ganz verdeckt
export function bewegeKopf(T, stufe) {
  if (!S) return;
  bewegeWetter(T, stufe === 'voll');
}

// Bewegung des Wetters: bei voll dreht die Sonne langsam, die Wolke zieht leicht, Regen und Schnee fallen leicht; sonst still
function bewegeWetter(T, voll) {
  const W = S.wetter;
  const w = W && W.w;
  if (!w) return;
  const l = WETTER_LAGE[w.art] || { himmel: null, hinten: null, vorne: null };
  const zug = voll ? B.wolkeZug(T) : 0;
  lage(W.sonne, w.tag ? l.himmel : null);
  lage(W.mond, w.tag ? null : l.himmel);
  lage(W.hinten, l.hinten, -0.6 * zug);
  lage(W.vorne, l.vorne, zug);
  lage(W.blitz, l.blitz ? l.vorne : null, zug);
  lage(W.nebel, l.nebel || null);
  const fall = voll ? B.regenFall(T) : { dy: 0, deckkraft: 1 };
  for (const f of FAELLE) {
    const x = W.faelle[f];
    lage(x.aussen, l.fall === f ? l.vorne : null, zug);
    if (l.fall === f) {
      setze(x.innen, 'transform', `translate(0 ${rund(fall.dy)})`);
      setze(x.innen, 'opacity', rund(fall.deckkraft));
    }
  }
  setze(W.dreh, 'transform', `rotate(${rund(voll && w.tag ? B.sonneWinkel(T) : 0)})`);
}

// Symbole: weiß, im 48er-Feld um 0/0 (Zeichnung aus dem Prototyp)
function symbole(K) {
  let b = K.pv.bild;
  el('polygon', { points: '-15,3 15,3 19,17 -19,17' }, b);
  el('line', { x1: -5, y1: 3, x2: -6.4, y2: 17 }, b);
  el('line', { x1: 5, y1: 3, x2: 6.4, y2: 17 }, b);
  el('line', { x1: -17, y1: 10, x2: 17, y2: 10 }, b);
  el('path', { d: 'M-7.5,-2 A7.5,7.5 0 0 1 7.5,-2', fill: WEISS }, b);
  K.pv.strahl = [];
  for (let i = 0; i < 5; i++) K.pv.strahl.push(el('line', {}, b));

  b = K.akku.bild;
  el('rect', { x: -19, y: -10, width: 34, height: 20, rx: 3.5 }, b);
  el('rect', { x: 16.5, y: -4.5, width: 3.5, height: 9, rx: 1, fill: WEISS, stroke: 'none' }, b);
  K.akku.balken = [0, 1, 2].map((i) => el('rect', { x: -15 + i * 9.2, y: -6, width: 7, height: 12, rx: 1.2, fill: WEISS, stroke: 'none' }, b));

  b = K.netz.bild;
  [[0, -20, -11, 20], [0, -20, 11, 20], [-14, -10, 14, -10], [-10, -2, 10, -2], [-6.6, 4, 11, 20], [6.6, 4, -11, 20], [-14, -10, -14, -6], [14, -10, 14, -6]]
    .forEach((z) => el('line', { x1: z[0], y1: z[1], x2: z[2], y2: z[3] }, b));

  b = K.haus.bild;
  el('path', { d: 'M-15,0 L0,-14 L15,0 L15,17 L-15,17 Z', fill: WEISS, stroke: 'none' }, b);
  el('polyline', { points: '-20,2 0,-17 20,2' }, b);
  el('path', { d: 'M2.5,-5 L-5.5,6 L-0.5,6 L-3,15 L6,3 L1,3 Z', fill: FL, stroke: 'none' }, b);

  b = K.wp.bild;
  el('rect', { x: -19, y: -14, width: 38, height: 27, rx: 4 }, b);
  el('circle', { cx: -5, cy: -0.5, r: 9, 'stroke-width': 2.1 }, b);
  K.wp.rad = el('g', {}, b);
  for (let i = 0; i < 3; i++) {
    el('ellipse', { cx: -5, cy: -5, rx: 2.3, ry: 4.6, fill: WEISS, stroke: 'none', transform: `rotate(${i * 120} -5 -0.5)` }, K.wp.rad);
  }
  [-7, -1, 5].forEach((y) => el('line', { x1: 10, y1: y, x2: 14, y2: y, 'stroke-width': 2.1 }, b));
  el('line', { x1: -13, y1: 13, x2: -13, y2: 18 }, b);
  el('line', { x1: 13, y1: 13, x2: 13, y2: 18 }, b);

  b = K.wall.bild;
  K.wall.leuchtring = wallboxSymbol(b);
}

// Symbol „Wallbox“: Gehäuse, Blende und Leuchtring um die Steckdose (Zeichnung der Probe, im Ring wie dort mit 1,35 zu r = 54).
// Rückgabe: Leuchtring (ring) und der helle Bogen (bogen), der beim Laden darüber umläuft (Drehung um LED.cx/LED.cy)
export const WALLBOX = Object.freeze({
  gehaeuse: 'M-17.5,-9 C-17.5,-19.5 -10,-21.5 0,-21.5 C10,-21.5 17.5,-19.5 17.5,-9 L16,9 C15.5,18 9,21.5 0,21.5 C-9,21.5 -15.5,18 -16,9 Z',
  blende: 'M-9.5,-4.5 Q-9.5,-7.5 -6.5,-7.5 L6.5,-7.5 Q9.5,-7.5 9.5,-4.5 L9,9.5 Q8.6,14.5 0,14.5 Q-8.6,14.5 -9,9.5 Z',
  led: Object.freeze({ cx: 0, cy: 3.5, r: 6.2 }),
  massstab: 1.35 / 1.12, // die Symbole stehen mit 1,12 im Ring
  bogenStrich: '9 30', // etwa ein Viertel des Umfangs (2π · 6,2 ≈ 39)
  bogenStart: -60,
});
export function wallboxSymbol(eltern, mk = el) {
  const g = mk('g', { transform: `scale(${WALLBOX.massstab.toFixed(4)})`, fill: 'none', stroke: WEISS, 'stroke-width': 2.3 }, eltern);
  mk('path', { d: WALLBOX.gehaeuse }, g);
  mk('path', { d: WALLBOX.blende, stroke: GRAU, 'stroke-width': 1.5 }, g);
  const { cx, cy, r: lr } = WALLBOX.led;
  const ring = mk('circle', { cx, cy, r: lr, stroke: LEUCHTRING.frei.farbe, 'stroke-width': 2.6 }, g);
  const bogen = mk('circle', { cx, cy, r: lr, stroke: LEUCHT_BOGEN, 'stroke-width': 2.6, 'stroke-dasharray': WALLBOX.bogenStrich,
    transform: `rotate(${WALLBOX.bogenStart} ${cx} ${cy})`, opacity: 0 }, g);
  return { g, ring, bogen };
}

function autoZeile(y) {
  const g = el('g', {}, S.svg);
  const name = txt(XT, y + 40, '', { 'font-size': 22, fill: GRAU }, g);
  const stand = txt(X1, y + 40, '', { 'font-size': 15, fill: GRAU, 'text-anchor': 'end' }, g); // „Stand …“ bei altem Stand, rechtsbündig in der Namenszeile
  const soc = el('text', { x: XT, y: y + 92, 'font-size': 56, 'font-weight': 800, fill: WEISS, 'letter-spacing': -1 }, g);
  const zahl = el('tspan', {}, soc);
  el('tspan', { 'font-size': 25, 'font-weight': 400, fill: GRAU, dx: 6, 'letter-spacing': 0 }, soc).textContent = '%';
  const km = txt(XT, y + 124, '', { 'font-size': 23, 'font-weight': 700, fill: WEISS }, g);
  const ohne = txt(XT, y + 78, 'ohne Werte', { 'font-size': 22, fill: GRAU, visibility: 'hidden' }, g);
  el('rect', { x: XT, y: y + 138, width: X1 - XT, height: 4, rx: 2, fill: '#2a2a2a' }, g);
  const balken = el('rect', { x: XT, y: y + 138, width: 0, height: 4, rx: 2, fill: WEISS }, g);
  const glanz = el('rect', { x: XT, y: y + 138, width: 26, height: 4, rx: 2, fill: WEISS, opacity: 0 }, g);
  return { g, name, stand, soc, zahl, km, ohne, balken, glanz };
}

// Ersatzbild für einen unbekannten Bildnamen: schlichte Seitenansicht in Grau (Limousine bei „3“, sonst höher gezeichnet)
function zeichneErsatz(a, hoch) {
  const g = a.ersatz;
  leere(g);
  const f = { fill: '#262626', stroke: GRAU, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
  const karosserie = hoch
    ? 'M38,104 L38,86 Q38,76 50,74 L82,69 L98,40 Q102,34 110,34 L172,34 Q182,34 188,42 L206,70 L216,74 Q226,76 226,88 L226,104 Z'
    : 'M38,104 L38,90 Q38,82 50,80 L84,74 L106,50 Q110,46 118,46 L158,46 Q168,46 174,52 L196,74 L216,80 Q226,82 226,92 L226,104 Z';
  el('path', { d: karosserie, ...f }, g);
  const fenster = hoch
    ? 'M104,46 L110,40 L136,40 L136,68 L94,68 Z M144,40 L172,40 L196,68 L144,68 Z'
    : 'M110,56 L116,52 L140,52 L140,74 L98,74 Z M148,52 L160,52 L180,74 L148,74 Z';
  el('path', { d: fenster, fill: 'none', stroke: GRAU, 'stroke-width': 2.2, 'stroke-linejoin': 'round' }, g);
  for (const cx of [80, 186]) {
    el('circle', { cx, cy: 106, r: 16, fill: '#151515', stroke: GRAU, 'stroke-width': 3 }, g);
    el('circle', { cx, cy: 106, r: 5, fill: GRAU }, g);
  }
}

function zeigeErsatz(a, an) {
  a.ersatz.setAttribute('visibility', an ? 'visible' : 'hidden');
  a.bild.setAttribute('visibility', an ? 'hidden' : 'visible');
}

export function zeichne(m) {
  if (!S) throw new Error('aufbau zuerst aufrufen');
  S.m = m;
  S.wG = {};
  for (const id in m.ringe) S.wG[id] = m.ringe[id].w;
  text(S.kopf, m.kopf);
  text(S.preis, m.preis);
  setze(S.knopf, 'display', m.schalter ? 'inline' : 'none');
  setze(S.preisText, 'x', m.schalter ? PREIS_X : 1240);
  zeichneKnoten(m);
  zeichneAutos(m);
  zeichnePlan(m);
  zeichneTemperaturen(m);
  zeichneWetter(m);
  setze(S.klingelAus, 'display', m.klingelAus ? 'inline' : 'none');
  AbfallKopf.zeichne(S.abfall, m.abfall); // Tonnen und Tag enden weit vor dem Symbol „Klingel aus“
  if (S.d3) S.d3.messen(); // die Bühne misst bei jedem neuen Stand nach (Fenster des WebViews)
  const fuss = typeof m.fusszeile === 'string' ? m.fusszeile : m.meldung;
  zeichneWarnung(m);
  text(S.meldung, m.warnung === true ? '' : fuss.length > MELDUNG_MAX ? `${fuss.slice(0, MELDUNG_MAX - 1)}…` : fuss);
  Haus.zeichne(S.haus, m); // auch in Stellung „Stern“: beim Umschalten stimmt alles sofort
  bewege(S.T, S.stufe);
}

// Warnung in der Fußzeile: orange, in der Schriftgröße der Bezeichnungen, mit Warnzeichen davor; die Zeilen stehen untereinander,
// die letzte auf der Zeile der gewöhnlichen Meldung (y 784), links von der Wärmepumpe
function zeichneWarnung(m) {
  const z = m.warnung === true && Array.isArray(m.warnzeilen) ? m.warnzeilen.filter((x) => typeof x === 'string').slice(0, S.warnText.length) : [];
  setze(S.warn, 'visibility', z.length ? 'visible' : 'hidden');
  S.warnText.forEach((t, i) => {
    const von = S.warnText.length - z.length; // unbenutzte Zeilen oben
    const k = i - von;
    text(t, k >= 0 ? z[k] : '');
    setze(t, 'y', 784 - (S.warnText.length - 1 - i) * 28);
  });
  if (z.length) setze(S.warnZeichen, 'transform', `translate(50 ${784 - (z.length - 1) * 28 - 8})`);
}

// Textzeilen außerhalb des Rings: oben von unten gezählt, unten von oben nach unten
function schreibeZeilen(k, zeilen, pfeilFarbe, fehlt) {
  const n = zeilen.length;
  k.zeilen.forEach((z, i) => {
    if (i >= n) { text(z.pfeil, ''); text(z.rest, ''); return; }
    setze(z.t, 'y', k.oben ? k.y - r - 52 - (n - 1 - i) * 32 : k.y + r + 68 + i * 32);
    setze(z.t, 'x', k.x);
    setze(z.t, 'fill', fehlt ? GRAU : WEISS);
    const t = zeilen[i];
    if (i === 0 && pfeilFarbe) {
      text(z.pfeil, `${t.slice(0, 1)} `);
      setze(z.pfeil, 'fill', pfeilFarbe);
      text(z.rest, t.slice(2));
    } else {
      text(z.pfeil, '');
      text(z.rest, t);
    }
  });
}

// Farben, Linien und Texte eines neuen Standes; die Bewegung folgt in bewege()
function zeichneKnoten(m) {
  for (const id in S.knoten) {
    const k = S.knoten[id];
    const ring = m.ringe[id];
    const an = ring.zustand === 'gibt' || ring.zustand === 'nimmt';
    setze(k.kreis, 'stroke', FARBE[ring.zustand]);
    setze(k.bild, 'opacity', ring.zustand === 'fehlt' ? 0.35 : 1);
    setze(k.linie, 'stroke', an ? '#8a8a8a' : '#333');
    schreibeZeilen(k, ring.zeilen, ring.pfeilFarbe, ring.zustand === 'fehlt');
  }
  // Leuchtring der Wallbox in der Farbe seines Zustands (der Bogen beim Laden folgt in bewege())
  const lr = S.knoten.wall.leuchtring;
  const lz = LEUCHTRING[m.leuchtring] || LEUCHTRING.frei;
  setze(lr.ring, 'stroke', lz.farbe);
  setze(lr.ring, 'opacity', lz.deckkraft);
}

// Gleitende Zahlen: Texte, Ladebalken und Leistungen aus dem Zwischenstand mG; Zustand und Farbe bleiben vom Ziel mZiel
export function zeigeZahlen(mZiel, mG) {
  if (!S) return;
  for (const id in S.knoten) {
    const k = S.knoten[id];
    const ziel = mZiel.ringe[id];
    const g = mG.ringe[id];
    S.wG[id] = g.w;
    const zeilen = g.zeilen.slice();
    // Pfeil und Farbe gehören zum Ziel, nicht zum Zwischenwert
    const rest = /^[↑↓] /.test(zeilen[0]) ? zeilen[0].slice(2) : zeilen[0];
    zeilen[0] = ziel.pfeilFarbe ? `${ziel.zeilen[0].slice(0, 1)} ${rest}` : rest;
    schreibeZeilen(k, zeilen, ziel.pfeilFarbe, ziel.zustand === 'fehlt');
  }
  S.autos.forEach((a, i) => {
    const auto = mG.autos[i];
    if (!auto || !mZiel.autos[i]) return;
    const z = S.autoText[i];
    text(z.zahl, auto.soc);
    const bw = auto.socWert === null ? 0 : (X1 - XT) * grenz(auto.socWert, 0, 100) / 100;
    S.bw[i] = bw;
    setze(z.balken, 'width', rund(bw).toFixed(1));
  });
  Haus.zeigeZahlen(S.haus, mZiel, mG);
}

// Zustände der Punkte je Speiche von außen setzen (nur Film mit Lastfolge: rechnerisch hergeleitet, folge.mjs)
export function setzePunkte(zustaende) {
  if (!S) return;
  for (const id in S.knoten) S.knoten[id].pz = (zustaende && zustaende[id]) || null;
  Haus.setzePunkte(S.haus, zustaende); // dieselben Zustände für die Perlen der Hausansicht
}

// Bewegung für die Zeit T (Sekunden seit Aufbau) und die Stufe 'voll' | 'ruhig' | 'aus'. Setzt nur Attribute vorhandener Elemente.
export function bewege(T, stufe) {
  if (!S) return;
  const dt = grenz(T - S.T, 0, 0.1); // für das Einblenden eines Rings der 3D-Bühne
  S.T = T; S.stufe = stufe;
  const m = S.m;
  if (!m) return;
  const voll = stufe === 'voll';
  const laufen = stufe !== 'aus';
  // Hausansicht oder Stern (mit 3D-Bühne); was beide teilen (Autos, Wetter, Plan), läuft danach
  pruefeAnsicht();
  if (S.hausAn) Haus.bewege(S.haus, T, stufe, dt, S.wG);
  if (!S.hausAn && !S.d3 && !S.ohne3d && !S.d3sperre) starte3d();
  const d3 = S.d3 ? { ringe: {}, nabe: null } : null; // Zustand für die 3D-Bühne (aus demselben Modell wie das 2D-Bild)
  if (!S.hausAn) {
    for (const id in S.knoten) {
      const k = S.knoten[id];
      const ring = m.ringe[id];
      const an = ring.zustand === 'gibt' || ring.zustand === 'nimmt';
      const farbe = FARBE[ring.zustand];
      const w = Math.abs(S.wG[id] || 0);
      const ein = voll ? B.aufbau(T, k.nr) : 1;
      const e = B.sanft(ein);
      setze(k.g, 'opacity', rund(e));
      setze(k.g, 'transform', ein >= 1 ? '' : `translate(${k.x} ${k.y}) scale(${rund(0.86 + 0.14 * e)}) translate(${-k.x} ${-k.y})`);
      setze(k.linie, 'visibility', e > 0 ? 'visible' : 'hidden'); // keine Rundkappe als Punkt, solange nichts da ist
      setze(k.linie, 'x2', rund(k.a.x + (M.x - k.a.x) * e));
      setze(k.linie, 'y2', rund(k.a.y + (M.y - k.a.y) * e));
      const strich = an ? rund(voll ? B.atmen(T, k.nr) : 5.8) : 5;
      if (!S.mit3d) setze(k.kreis, 'stroke-width', strich);
      // Laufende Punkte: der Zustand wird je Bild fortgeschrieben (stetig, auch wenn w gleitet); Stufe „aus“: ruhende Punkte,
      // der Zustand beginnt danach neu
      let pt;
      if (laufen) {
        k.pz = B.schritt(k.pz, { T, w, richtung: an && ein >= 1 ? ring.richtung : 0 });
        pt = B.punkteAus(k.pz, w, k.len);
      } else {
        k.pz = null;
        pt = an && ein >= 1 ? B.punkteStill(w, k.len, ring.richtung) : [];
      }
      // 3D-Bühne: Ring, Speiche und Perlen zeichnet sie; die 2D-Punkte bleiben dann unberührt (sie sind verborgen)
      if (d3) {
        // Ring der Bühne: verschwindet sofort, wenn eine Detailansicht aus ihm wächst (detail.mjs verbirgt den Kreis), und blendet nach
        // dem Schließen in EINBLENDEN_S weich ein, solange die Bilder laufen (sonst und im Standbild sofort)
        const verborgen = !!(k.kreis.style && k.kreis.style.visibility === 'hidden');
        k.sicht = verborgen ? 0 : !laufen || S.d3standbild ? 1 : Math.min(1, (k.sicht === undefined ? 1 : k.sicht) + dt / EINBLENDEN_S);
        d3.ringe[id] = { zustand: ring.zustand, an, e, strich, punkte: pt, sicht: k.sicht };
      }
      if (!S.mit3d) {
        k.p.forEach((c, i) => {
          const q = pt[i];
          if (!q || !(q.deckkraft > 0)) { setze(c, 'opacity', 0); return; }
          setze(c, 'transform', `translate(${rund(k.a.x + k.dx * (q.s + 4))} ${rund(k.a.y + k.dy * (q.s + 4))}) scale(${(q.radius / 5).toFixed(3)})`);
          setze(c, 'fill', farbe);
          setze(c, 'opacity', rund(q.deckkraft));
        });
      }
    }
    const nabeR = 9; // die Nabe pulsiert nicht (Nutzer 02.12.2026: „knoten bitte nicht animieren“); nur das Einblenden beim Laden bleibt
    const nabeDeck = voll ? rund(grenz(T / 0.4, 0, 1)) : 1;
    setze(S.nabe, 'r', nabeR);
    setze(S.nabe, 'opacity', nabeDeck);
    if (d3) d3.nabe = { r: nabeR, deckkraft: nabeDeck };

    const pvAn = m.ringe.pv.zustand === 'gibt';
    S.knoten.pv.strahl.forEach((l, i) => {
      const w = (-150 + i * 30) * Math.PI / 180;
      const a = 11.5;
      const b = a + (pvAn ? (voll ? B.strahl(T, i) : 3.2) : 2.2);
      setze(l, 'x1', rund(a * Math.cos(w))); setze(l, 'y1', rund(-2 + a * Math.sin(w)));
      setze(l, 'x2', rund(b * Math.cos(w))); setze(l, 'y2', rund(-2 + b * Math.sin(w)));
      setze(l, 'opacity', pvAn ? 1 : 0.45);
    });
    const akku = m.ringe.akku;
    S.knoten.akku.balken.forEach((b, i) => setze(b, 'opacity', rund(B.akkuBalken(T, akku.soc, voll ? akku.richtung : 0, i))));
    const wp = S.wG.wp || 0;
    setze(S.knoten.wp.rad, 'transform', `rotate(${rund(voll ? B.luefterWinkel(wp, T) : 0)} -5 -0.5)`);
    // Wallbox lädt: heller Bogen läuft im Leuchtring um (nur bei voll; sonst steht der Ring still in seiner Farbe, ohne Bogen)
    const lr = S.knoten.wall.leuchtring;
    const bogen = m.leuchtring === 'lädt' && voll;
    setze(lr.bogen, 'opacity', bogen ? 1 : 0);
    setze(lr.bogen, 'transform', `rotate(${bogen ? rund(WALLBOX.bogenStart + B.wallboxBogen(T)) : WALLBOX.bogenStart} ${WALLBOX.led.cx} ${WALLBOX.led.cy})`);
  }

  S.autos.forEach((a, i) => {
    const z = S.autoText[i];
    const auto = m.autos[i];
    if (auto && auto.laedt && voll && S.bw[i] > 30) {
      const l = B.lichtlauf(T, S.bw[i]);
      setze(z.glanz, 'x', rund(XT + l.x));
      setze(z.glanz, 'opacity', rund(l.deckkraft));
    } else setze(z.glanz, 'opacity', 0);
  });
  bewegeWetter(T, voll);
  if (S.jetzt) {
    const j = voll ? B.jetzt(T) : { r: 6.6, deckkraft: 1 };
    setze(S.jetzt, 'r', rund(j.r));
    setze(S.jetzt, 'opacity', rund(j.deckkraft));
  }
  // 3D-Bühne zuletzt: sie zeichnet nur, wenn sich etwas geändert hat; kann sie nicht mehr, gilt wieder das 2D-Bild
  if (d3 && S.d3 && !S.d3.zeichne(d3)) verlust3d();
}

// ---------- 3D-Bühne (stern3d.mjs): Aufbau beim ersten Bild, Rückfall auf 2D, Ruhen
// Im SVG werden dann nur Ring-Kreis (Füllung und Strich), Speichen, Punkte und Nabe verborgen; Symbole und Texte bleiben.
function zeige3d(an) {
  S.mit3d = an;
  for (const id in S.knoten) {
    const k = S.knoten[id];
    if (an) k.kreis.setAttribute('visibility', 'hidden'); else k.kreis.removeAttribute('visibility');
  }
  for (const e of [S.speichenG, S.punkteG, S.nabe]) { if (an) e.setAttribute('display', 'none'); else e.removeAttribute('display'); }
  if (S.huelle.classList) S.huelle.classList.toggle('mit3d', an);
  beobachte(an);
}
// Öffnet eine Detailansicht, verbirgt sie den Ring der Übersicht (style.visibility am Kreis, detail.mjs); die Bühne zeichnet ihn
// dann sofort nicht mehr und nach dem Schließen wieder (weich, siehe bewege) – auch ohne laufende Bilderschleife (Stufe „aus“, Standbild)
function beobachte(an) {
  if (S.beobachter) { S.beobachter.disconnect(); S.beobachter = null; }
  if (!an || typeof MutationObserver !== 'function') return;
  S.beobachter = new MutationObserver(() => { if (S && S.d3) bewege(S.T, S.stufe); });
  for (const id in S.knoten) S.beobachter.observe(S.knoten[id].kreis, { attributes: true, attributeFilter: ['style'] });
}
function starte3d() {
  let d = null;
  let standbild = false;
  try {
    standbild = typeof location !== 'undefined' && /[#&]t=([0-9.]+)/.test(location.hash || ''); // wie daten.mjs (#t=)
    d = D3.erzeuge({ doc: document, win: typeof window !== 'undefined' ? window : null, huelle: S.huelle, buehne: document.getElementById('buehne'),
      standbild, rueckfall: () => { if (S && S.d3) { S.d3 = null; verlust3d(); } } });
  } catch { d = null; }
  if (!d) { S.ohne3d = true; if (S.mit3d) zeige3d(false); return; }
  S.d3 = d; S.d3standbild = standbild;
  if (!S.mit3d) zeige3d(true);
}
// Bühne verloren (Kontext weg, Fehler beim Zeichnen): sofort die 2D-Übersicht; neuer Versuch erst beim nächsten Aufwachen,
// nach dem dritten Verlust nicht mehr
function verlust3d() {
  if (S.d3) { S.d3.ende(); S.d3 = null; }
  S.d3verluste++;
  S.d3sperre = true;
  if (S.d3verluste >= 3) S.ohne3d = true;
  if (S.mit3d) { zeige3d(false); bewege(S.T, S.stufe); }
}
// Seite ruht (Bildschirm aus, Schoner, verborgen): Bühne ganz freigeben (Puffer, Kontext); beim Aufwachen baut das nächste Bild
// sie neu auf. Das SVG bleibt solange im 3D-Zustand (es ist nichts zu sehen).
export function ruhe3d(ruht) {
  if (!S) return;
  if (ruht) {
    S.d3sperre = true;
    if (S.d3) { S.d3.ende(); S.d3 = null; }
  } else {
    S.d3sperre = false;
    Haus.neuVersuch(S.haus); // Aufwachen nach einem Rückfall der Hausansicht: Szene bzw. Grundbild neu laden
  }
}

function zeichneAutos(m) {
  S.autos.forEach((a, i) => {
    const z = S.autoText[i];
    const auto = m.autos[i];
    a.g.setAttribute('visibility', auto ? 'visible' : 'hidden');
    z.g.setAttribute('visibility', auto ? 'visible' : 'hidden');
    if (!auto) return;
    a.g.setAttribute('opacity', auto.fehlt ? 0.45 : 1);
    z.g.setAttribute('opacity', auto.fehlt ? 0.5 : 1);
    const href = auto.bild ? `/bild/${auto.bild}.png` : '';
    if (a.href !== href) {
      a.href = href;
      zeigeErsatz(a, false);
      if (href) a.bild.setAttribute('href', href); else { a.bild.removeAttribute('href'); zeigeErsatz(a, true); }
    }
    const art = /3/.test(auto.name) ? 'limousine' : 'hoch';
    if (a.gezeichnet !== art) { a.gezeichnet = art; zeichneErsatz(a, art === 'hoch'); }
    z.name.textContent = auto.name;
    z.soc.setAttribute('visibility', auto.fehlt ? 'hidden' : 'visible');
    z.km.setAttribute('visibility', auto.fehlt ? 'hidden' : 'visible');
    z.ohne.setAttribute('visibility', auto.fehlt ? 'visible' : 'hidden');
    z.zahl.textContent = auto.soc;
    z.km.textContent = auto.km;
    const bw = auto.socWert === null ? 0 : (X1 - XT) * grenz(auto.socWert, 0, 100) / 100;
    S.bw[i] = bw;
    setze(z.balken, 'width', rund(bw).toFixed(1));
    // Alter Stand (Auto schläft, Wert von früher): Zahlen und Balken grau, Zeit des Stands rechts in der Namenszeile
    const alt = !!auto.alt && !auto.fehlt;
    z.soc.setAttribute('fill', alt ? GRAU : WEISS);
    z.km.setAttribute('fill', alt ? GRAU : WEISS);
    z.balken.setAttribute('fill', alt ? GRAU : auto.laedt ? GRUEN : WEISS);
    z.stand.textContent = alt && auto.stand ? auto.stand : '';
  });
}

function zeichnePlan(m) {
  const p = m.plan;
  const json = JSON.stringify(p);
  S.kein.setAttribute('visibility', p ? 'hidden' : 'visible');
  S.stunden.textContent = p ? `nächste ${p.h || 30} Stunden` : '';
  if (S.planJson === json) return;
  S.planJson = json;
  const g = S.plan;
  leere(g);
  S.jetzt = null;
  if (!p) return;
  const H = p.h || 30;
  const xz = (t) => PX + grenz(t, 0, H) / H * PW;
  const sonne = Array.isArray(p.sonne) ? p.sonne : [];
  const soc = Array.isArray(p.soc) ? p.soc : [];
  let mx = 3000; // Schleife statt Math.max(...)
  for (const z of sonne) if (z[1] > mx) mx = z[1];
  const ys = (w) => PY + PH - w / mx * PH;
  const yp = (v) => PY + PH - v / 100 * PH;
  (p.marken || []).forEach((mk) => {
    el('line', { x1: xz(mk[0]), y1: PY, x2: xz(mk[0]), y2: PY + PH, stroke: '#1d1d1d', 'stroke-width': 2 }, g);
    txt(xz(mk[0]), PY + PH + 38, mk[1], { 'font-size': 16, fill: '#6e6e6e', 'text-anchor': 'middle' }, g);
  });
  if (sonne.length) {
    const schritt = sonne.length > 1 ? sonne[1][0] - sonne[0][0] : 0.25;
    let d = `M${xz(sonne[0][0])},${PY + PH}`;
    sonne.forEach((z) => { d += ` L${xz(z[0] + schritt / 2).toFixed(1)},${ys(z[1]).toFixed(1)}`; });
    d += ` L${xz(sonne[sonne.length - 1][0] + schritt)},${PY + PH} Z`;
    el('path', { d, fill: GRUEN, opacity: 0.3 }, g);
  }
  if (soc.length) {
    el('path', { d: `M${soc.map((z) => `${xz(z[0]).toFixed(1)},${yp(z[1]).toFixed(1)}`).join(' L')}`, fill: 'none', stroke: WEISS,
      'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g);
  }
  el('line', { x1: PX, y1: PY + PH, x2: PX + PW, y2: PY + PH, stroke: '#3a3a3a', 'stroke-width': 2 }, g);
  (p.guenstig || []).forEach((z) => el('rect', { x: xz(z[0]), y: PY + PH + 7, width: Math.max(2, xz(z[1]) - xz(z[0]) + 0.5), height: 5, fill: GRUEN }, g));
  (p.lade || []).forEach((z) => el('rect', { x: xz(z[0]), y: PY + PH + 15, width: Math.max(3, xz(z[1]) - xz(z[0]) + 0.5), height: 5, fill: ORANGE }, g));
  S.jetzt = el('circle', { cx: PX, cy: PY + PH, r: 6.6, fill: WEISS }, g);
  const y = PY + PH + 66;
  let x = X0;
  [[GRUEN, 0.45, 'Sonne'], [WEISS, 1, 'Akku'], [GRUEN, 1, 'günstig'], [ORANGE, 1, 'Auto lädt']].forEach((l) => {
    el('rect', { x, y: y - 9, width: 14, height: l[1] < 1 ? 10 : 4, rx: 2, fill: l[0], opacity: l[1] }, g);
    txt(x + 20, y, l[2], { 'font-size': 15, fill: '#6e6e6e' }, g);
    x += 38 + l[2].length * 8.6;
  });
  const satz = txt(X0, PY + PH + 100, p.satz || '', { 'font-size': 20, 'font-weight': 700, fill: WEISS }, g);
  // Ist der Satz länger als die Spalte, wird er auf die Spaltenbreite gestaucht
  try {
    if (satz.getComputedTextLength() > PW) { satz.setAttribute('textLength', PW); satz.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
  } catch { /* ohne Messung bleibt er unverändert */ }
}

// Eingefrorener Raum (Ansage „zu lange gelüftet“): hinter Zahl und Name liegt der Eisblock (eis.webp, 352 × 352, der Block
// selbst 79 % der Bildbreite). Bis vier Räume 117,5 breit; bei mehr Räumen so klein, dass der Block höchstens 94 % der Zelle belegt.
// Die Oberkante des Bildes bleibt bei y 698,9. Zahl und Name sind weiß bzw. eisblau und 9 bzw. 2 px tiefer, auch bei alten Werten.
export const EIS = { y: 698.9, b: 117.5, block: 0.79, anteil: 0.94, zahl: '#ffffff', grad: '#e2f3ff', name: '#e2f3ff', dyZahl: 9, dyName: 2 };
export function eisMass(n, zelle = PW / n) {
  const b = Math.min(EIS.b, (EIS.anteil * zelle) / EIS.block);
  return { b, y: EIS.y };
}

function zeichneTemperaturen(m) {
  const g = S.temp;
  leere(g);
  const n = m.temperaturen.length;
  const mitte = (i) => X0 + i * (PW / n) + PW / n / 2;
  // erst alle Eisblöcke, dann alle Texte: nichts Fremdes liegt über einem Text
  m.temperaturen.forEach((z, i) => {
    if (!z.eis) return;
    const e = eisMass(n);
    el('image', { href: '/bild/eis.webp', x: mitte(i) - e.b / 2, y: e.y, width: e.b, height: e.b, preserveAspectRatio: 'xMidYMid meet' }, g);
  });
  m.temperaturen.forEach((z, i) => {
    const x = mitte(i);
    const eis = z.eis === true;
    const t = el('text', { x, y: eis ? 743 + EIS.dyZahl : 743, 'text-anchor': 'middle', 'font-size': 27, 'font-weight': 700, fill: eis ? EIS.zahl : z.alt ? GRAU : WEISS }, g);
    el('tspan', {}, t).textContent = z.text;
    if (z.text !== '–') el('tspan', { 'font-size': 20, 'font-weight': 400, fill: eis ? EIS.grad : GRAU, dx: 1 }, t).textContent = '°';
    txt(x, eis ? 770 + EIS.dyName : 770, z.name, { 'text-anchor': 'middle', 'font-size': 15, fill: eis ? EIS.name : GRAU }, g);
  });
}
