// Bereich „Schalten“: reine Funktionen ohne DOM und ohne Abruf. Knopf im Kopf, Anordnung der Flächen, Anzeige je
// Fläche (an, aus, unterwegs, nicht geschaltet, grau) und der nächste Sollwert. Gesendet wird nur über daten.mjs
// (POST /api/schalte mit Name und Wert); was an die Anlage geht, entscheidet allein der Dienst.
import { zahl } from './modell.mjs';

const STRICH = '–';
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const EPS = 1e-6;

// Knopf oben rechts im Kopf: runde Fläche wie das Zurück-Zeichen (54 px), ganz rechts; Tippfläche bis an den Rand
export const KNOPF = Object.freeze({ x: 1213, y: 43, r: 27 });
export const knopfFlaeche = Object.freeze({ x0: 1160, x1: 1280, y0: 0, y1: 86 });
export const imKnopf = (p) => !!p && p.x >= knopfFlaeche.x0 && p.x <= knopfFlaeche.x1 && p.y >= knopfFlaeche.y0 && p.y <= knopfFlaeche.y1;
// rechter Rand von „Strom … ct“, wenn der Knopf da ist (sonst 1240 wie bisher)
export const PREIS_X = 1164;

export const MAX = 8;
export const HINWEIS = 'keine Verbindung zur Anlage';
export const UNTERWEGS_MS = 5000; // so lange wartet eine Fläche auf die Bestätigung im Stand
export const FEHL_MS = 2500; // so lange steht danach „nicht geschaltet“
export const TASTE_R = 42; // „−“ und „+“: 84 px
const ARTEN = ['schalter', 'taster', 'temperatur'];

export const hatSchalter = (stand) => !!stand && Array.isArray(stand.schalter) && stand.schalter.some((x) => istObjekt(x) && typeof x.name === 'string');

// Modell des Bereichs aus stand.schalter; Einträge ohne Namen oder mit fremder Art entfallen, höchstens acht
export function modell(stand) {
  const roh = stand && Array.isArray(stand.schalter) ? stand.schalter : [];
  const flaechen = roh.filter((x) => istObjekt(x) && typeof x.name === 'string' && ARTEN.includes(x.art)).slice(0, MAX).map((x) => ({
    name: x.name,
    art: x.art,
    symbol: typeof x.symbol === 'string' ? x.symbol : 'schalter',
    an: typeof x.an === 'boolean' ? x.an : null,
    wert: istZahl(x.wert) ? x.wert : null,
    min: istZahl(x.min) ? x.min : null,
    max: istZahl(x.max) ? x.max : null,
    schritt: istZahl(x.schritt) && x.schritt > 0 ? x.schritt : null,
    alt: x.alt !== false,
  }));
  return { art: 'schalten', titel: 'Schalten', flaechen, hinweis: flaechen.some((f) => f.alt) ? HINWEIS : '' };
}

// Hat der Stand den gewünschten Zustand bestätigt?
export function bestaetigt(f, a) {
  if (!a) return true;
  if (f.art === 'schalter') return f.an === (a.ziel === 1);
  if (f.art === 'temperatur') return istZahl(f.wert) && istZahl(a.ziel) && Math.abs(f.wert - a.ziel) < EPS;
  return true; // Taster: bestätigt wird nur das Absenden
}

const gradText = (x) => (istZahl(x) ? `${zahl(x, 1)}°` : STRICH);
const imRand = (f, w, richtung) => istZahl(w) && istZahl(f.min) && istZahl(f.max) && istZahl(f.schritt)
  && (richtung < 0 ? w - f.schritt >= f.min - EPS : w + f.schritt <= f.max + EPS);

// Anzeige einer Fläche. a: gewünscht {ziel, seit} oder null; fehlBis: bis dahin „nicht geschaltet“; jetzt in ms
export function anzeige(f, a, fehlBis, jetzt) {
  // Zustand noch nicht gemeldet (Schalter ohne an, Solltemperatur ohne Wert): gesperrt und grau wie bei alt
  const bedienbar = !f.alt && (f.art === 'schalter' ? typeof f.an === 'boolean' : f.art === 'temperatur' ? istZahl(f.wert) : true);
  const unterwegs = bedienbar && !!a && !bestaetigt(f, a) && istZahl(a.seit) && jetzt - a.seit < UNTERWEGS_MS;
  const fehl = !f.alt && !unterwegs && istZahl(fehlBis) && jetzt < fehlBis;
  let hell = false;
  let wort = STRICH;
  let wertText = null;
  let minus = false;
  let plus = false;
  if (f.art === 'schalter') {
    const an = unterwegs ? a.ziel === 1 : f.an;
    hell = an === true;
    wort = unterwegs ? 'schaltet …' : an === true ? 'an' : an === false ? 'aus' : STRICH;
  } else if (f.art === 'taster') {
    wort = 'Taster';
  } else {
    const w = unterwegs ? a.ziel : f.wert;
    wertText = gradText(w);
    wort = 'Solltemperatur';
    hell = istZahl(w);
    minus = bedienbar && imRand(f, w, -1);
    plus = bedienbar && imRand(f, w, 1);
  }
  if (f.alt) { hell = false; if (f.art === 'schalter') wort = STRICH; } // ohne Verbindung kein Zustand behaupten
  if (fehl) wort = 'nicht geschaltet';
  return { hell, unterwegs, wort, fehl, wertText, bedienbar, minus, plus };
}

// Nächster Sollwert in Richtung ±1 vom gewünschten (sonst gemeldeten) Wert; null an den Grenzen oder ohne Wert
export function naechster(f, a, richtung) {
  const basis = a && istZahl(a.ziel) ? a.ziel : f.wert;
  if (!imRand(f, basis, richtung)) return null;
  return Number((Math.round((basis + richtung * f.schritt) / f.schritt) * f.schritt).toFixed(3));
}

// Anordnung: bis vier Flächen in einer Reihe, sonst zwei Reihen (oben die erste Hälfte). Solltemperatur ist 1,8 Teile
// breit (Ring mit „−“ und „+“). Gleich große Ringe; jede Lage {cx, cy, R, breite, taste, nameY, wortY}.
export function lage(arten) {
  const n = arten.length;
  const reihen = n <= 4 ? [arten.map((_, i) => i)] : [arten.map((_, i) => i).slice(0, Math.ceil(n / 2)), arten.map((_, i) => i).slice(Math.ceil(n / 2))];
  const eine = reihen.length === 1;
  const teil = (i) => (arten[i] === 'temperatur' ? 1.8 : 1);
  const u = reihen.map((r) => Math.min(1200 / r.reduce((s, i) => s + teil(i), 0), eine ? 300 : 270));
  // Ring (außen D = 2R·60/54): normal D ≤ u − 24; Solltemperatur D/2 + 14 + 2·TASTE_R ≤ (1,8u − 12)/2
  let R = eine ? 100 : 72;
  reihen.forEach((r, k) => {
    R = Math.min(R, ((u[k] - 24) * 54) / 120);
    if (r.some((i) => arten[i] === 'temperatur')) R = Math.min(R, ((1.8 * u[k] - 12 - 28 - 4 * TASTE_R) * 54) / 120);
  });
  R = Math.floor(R);
  const D = (2 * R * 60) / 54;
  const cys = eine ? [372] : [205, 485];
  const aus = new Array(n);
  reihen.forEach((r, k) => {
    const breite = r.reduce((s, i) => s + teil(i) * u[k], 0);
    let x = 640 - breite / 2;
    for (const i of r) {
      const b = teil(i) * u[k];
      const cy = cys[k];
      const nameY = Math.round(cy + D / 2 + 30);
      aus[i] = { cx: Math.round(x + b / 2), cy, R, breite: b, taste: Math.round(D / 2 + 14 + TASTE_R), nameY, wortY: nameY + 36 };
      x += b;
    }
  });
  return aus;
}

// y des Hinweises „keine Verbindung zur Anlage“
export const hinweisY = (n) => (n <= 4 ? 640 : 700);
