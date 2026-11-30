// Bereich „Schalten“: reine Funktionen ohne DOM und ohne Abruf. Knopf im Kopf, Gruppen („Anlage“ = Venus-Schalter, dann
// die Gruppen aus geraete), Anordnung der Flächen (bis sechs je Reihe, bei Platzmangel Seiten), Anzeige je Fläche (an, aus,
// unterwegs, nicht geschaltet, grau), der nächste Sollwert und die nächste Helligkeit. Gesendet wird nur über daten.mjs
// (POST /api/schalte mit {name, wert} bzw. {geraet, an|helligkeit}); was an Anlage oder Gerät geht, entscheidet allein der Dienst.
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

export const MAX = 8; // Venus-Schalter
export const MAX_GERAETE = 16;
export const ANLAGE = 'Anlage'; // Gruppe der Venus-Schalter
export const LICHT = '#ffc93c'; // Gelb eines eingeschalteten Lichts (seit 30.11.2026 statt warmem Weiß #f5e6b8)
export const HINWEIS = 'keine Verbindung zur Anlage';
export const UNTERWEGS_MS = 5000; // so lange wartet eine Fläche auf die Bestätigung im Stand
export const FEHL_MS = 2500; // so lange steht danach „nicht geschaltet“
export const TASTE_R = 42; // „−“ und „+“ der Solltemperatur: 84 px
export const DIMM = Object.freeze({ R: 20, TIPP_B: 64, TIPP_H: 64, ABSTAND: 62, SCHRITT: 10, MIN: 10, MAX: 100 }); // feine Leiste der dimmbaren Lichter
const ARTEN = ['schalter', 'taster', 'temperatur'];

// nur lesen und ohne Leistungsmessung: nicht Tasmota (das misst) und weder Leistung noch Energie heute im Stand
const ohneMessung = (x) => x.art !== 'tasmota' && !istZahl(x.leistung_w) && !istZahl(x.heute_kwh);
const hatListe = (l) => Array.isArray(l) && l.some((x) => istObjekt(x) && typeof x.name === 'string');
export const hatSchalter = (stand) => !!stand && (hatListe(stand.schalter) || hatListe(stand.geraete));

// Modell des Bereichs: zuerst stand.schalter (Gruppe „Anlage“, höchstens acht), dann stand.geraete (höchstens 16) mit ihrer
// Gruppe; Einträge ohne Namen oder mit fremder Art entfallen. Geräte: art „licht“ (schaltbar), „anzeige“ (nur lesen mit
// Leistungsmessung, z. B. Gefrierschrank) oder „ansicht“ (nur lesen ohne Leistungsmessung: wie ein Licht, aber nicht bedienbar).
export function modell(stand) {
  const roh = stand && Array.isArray(stand.schalter) ? stand.schalter : [];
  const venus = roh.filter((x) => istObjekt(x) && typeof x.name === 'string' && ARTEN.includes(x.art)).slice(0, MAX).map((x) => ({
    name: x.name,
    quelle: 'venus',
    gruppe: ANLAGE,
    art: x.art,
    symbol: typeof x.symbol === 'string' ? x.symbol : 'schalter',
    an: typeof x.an === 'boolean' ? x.an : null,
    wert: istZahl(x.wert) ? x.wert : null,
    min: istZahl(x.min) ? x.min : null,
    max: istZahl(x.max) ? x.max : null,
    schritt: istZahl(x.schritt) && x.schritt > 0 ? x.schritt : null,
    alt: x.alt !== false,
  }));
  const gr = stand && Array.isArray(stand.geraete) ? stand.geraete : [];
  const geraete = gr.filter((x) => istObjekt(x) && typeof x.name === 'string').slice(0, MAX_GERAETE).map((x) => ({
    name: x.name,
    quelle: 'geraet',
    gruppe: typeof x.gruppe === 'string' && x.gruppe.trim() !== '' && x.gruppe !== ANLAGE ? x.gruppe : 'Geräte',
    art: x.nur_lesen === false ? 'licht' : ohneMessung(x) ? 'ansicht' : 'anzeige',
    symbol: typeof x.symbol === 'string' ? x.symbol : 'schalter',
    an: typeof x.an === 'boolean' ? x.an : null,
    dimmbar: x.dimmbar === true && x.nur_lesen === false,
    helligkeit: istZahl(x.helligkeit) && x.helligkeit >= 0 && x.helligkeit <= 100 ? Math.round(x.helligkeit) : null,
    leistung_w: istZahl(x.leistung_w) && x.leistung_w >= 0 ? x.leistung_w : null,
    heute_kwh: istZahl(x.heute_kwh) && x.heute_kwh >= 0 ? x.heute_kwh : null,
    alt: x.alt !== false,
  }));
  const flaechen = [...venus, ...geraete];
  return { art: 'schalten', titel: 'Schalten', flaechen, hinweis: venus.some((f) => f.alt) ? HINWEIS : '' };
}

// Hat der Stand den gewünschten Zustand bestätigt?
export function bestaetigt(f, a) {
  if (!a) return true;
  if (f.art === 'schalter' || f.art === 'licht') return f.an === (a.ziel === 1);
  if (f.art === 'temperatur') return istZahl(f.wert) && istZahl(a.ziel) && Math.abs(f.wert - a.ziel) < EPS;
  return true; // Taster: bestätigt wird nur das Absenden
}

const gradText = (x) => (istZahl(x) ? `${zahl(x, 1)}°` : STRICH);
const imRand = (f, w, richtung) => istZahl(w) && istZahl(f.min) && istZahl(f.max) && istZahl(f.schritt)
  && (richtung < 0 ? w - f.schritt >= f.min - EPS : w + f.schritt <= f.max + EPS);

// Helligkeit bestätigt? (gewünscht {ziel, seit}: an und genau diese Helligkeit)
export const hellBestaetigt = (f, h) => !h || (f.an === true && f.helligkeit === h.ziel);
const leistungText = (w) => (istZahl(w) ? `${Math.round(w)} W` : STRICH);
const kwhText = (x) => (istZahl(x) ? `heute ${zahl(x, 2)} kWh` : 'heute –');

// Anzeige einer Fläche. a: gewünscht {ziel, seit} oder null (Schalter, Licht: ziel 0/1; Solltemperatur: Wert); fehlBis: bis dahin
// „nicht geschaltet“; jetzt in ms; h (nur dimmbare Lichter): gewünschte Helligkeit {ziel, seit} oder null
export function anzeige(f, a, fehlBis, jetzt, h = null) {
  // Zustand noch nicht gemeldet (Schalter/Licht ohne an, Solltemperatur ohne Wert): gesperrt und grau wie bei alt; nur lesen nie bedienbar
  const bedienbar = !f.alt && (f.art === 'schalter' || f.art === 'licht' ? typeof f.an === 'boolean' : f.art === 'temperatur' ? istZahl(f.wert) : f.art === 'taster');
  const unterwegs = bedienbar && !!a && !bestaetigt(f, a) && istZahl(a.seit) && jetzt - a.seit < UNTERWEGS_MS;
  const hU = bedienbar && f.art === 'licht' && f.dimmbar && !!h && !hellBestaetigt(f, h) && istZahl(h.seit) && jetzt - h.seit < UNTERWEGS_MS;
  const fehl = !f.alt && f.art !== 'ansicht' && !unterwegs && !hU && istZahl(fehlBis) && jetzt < fehlBis;
  let hell = false;
  let wort = STRICH;
  let wertText = null;
  let minus = false;
  let plus = false;
  let warnung = false;
  let prozent = null;
  if (f.art === 'schalter' || f.art === 'licht') {
    const an = unterwegs ? a.ziel === 1 : hU ? true : f.an;
    hell = an === true;
    wort = unterwegs || hU ? 'schaltet …' : an === true ? 'an' : an === false ? 'aus' : STRICH;
    if (f.art === 'licht' && f.dimmbar) {
      prozent = hU ? h.ziel : f.helligkeit;
      minus = bedienbar && istZahl(prozent) && prozent > DIMM.MIN;
      plus = bedienbar && (!istZahl(prozent) || prozent < DIMM.MAX);
    }
  } else if (f.art === 'taster') {
    wort = 'Taster';
  } else if (f.art === 'ansicht') {
    // nur lesen ohne Messung (HomeKit-Shelly): wie ein Licht gezeichnet, nie bedienbar; ohne Antwort grau (nicht orange)
    hell = !f.alt && f.an === true;
    wort = f.alt ? 'keine Antwort' : f.an === true ? 'an' : f.an === false ? 'aus' : STRICH;
  } else if (f.art === 'anzeige') {
    // nur lesen (Gefrierschrank): Leistung im Ring, Energie heute darunter; aus oder ohne Antwort in Orange
    wertText = f.alt ? STRICH : leistungText(f.leistung_w);
    warnung = f.alt || f.an === false;
    wort = f.alt ? 'keine Antwort' : f.an === false ? 'ausgeschaltet' : kwhText(f.heute_kwh);
    hell = !warnung && f.an === true;
  } else {
    const w = unterwegs ? a.ziel : f.wert;
    wertText = gradText(w);
    wort = 'Solltemperatur';
    hell = istZahl(w);
    minus = bedienbar && imRand(f, w, -1);
    plus = bedienbar && imRand(f, w, 1);
  }
  if (f.alt && f.art !== 'anzeige' && f.art !== 'ansicht') { hell = false; if (f.art === 'schalter' || f.art === 'licht') wort = STRICH; } // ohne Verbindung kein Zustand behaupten
  if (fehl) wort = 'nicht geschaltet';
  return { hell, unterwegs: unterwegs || hU, wort, fehl, wertText, bedienbar, minus, plus, warnung, prozent };
}

// Nächste Helligkeit in Zehnerschritten (10 bis 100) vom gewünschten, sonst gemeldeten Wert; null an den Grenzen
export function naechsteHelligkeit(f, h, richtung) {
  const basis = h && istZahl(h.ziel) ? h.ziel : istZahl(f.helligkeit) ? f.helligkeit : null;
  if (basis === null) return richtung > 0 ? DIMM.MIN : null;
  const n = richtung > 0 ? Math.floor(basis / DIMM.SCHRITT) * DIMM.SCHRITT + DIMM.SCHRITT : Math.ceil(basis / DIMM.SCHRITT) * DIMM.SCHRITT - DIMM.SCHRITT;
  const k = Math.max(DIMM.MIN, Math.min(DIMM.MAX, n));
  return k === basis || (richtung > 0 ? k < basis : k > basis) ? null : k;
}

// Nächster Sollwert in Richtung ±1 vom gewünschten (sonst gemeldeten) Wert; null an den Grenzen oder ohne Wert
export function naechster(f, a, richtung) {
  const basis = a && istZahl(a.ziel) ? a.ziel : f.wert;
  if (!imRand(f, basis, richtung)) return null;
  return Number((Math.round((basis + richtung * f.schritt) / f.schritt) * f.schritt).toFixed(3));
}

// Anordnung in Gruppen: Zellen von 190 px (Solltemperatur zwei Zellen, mit „−“ und „+“), bis sechs je Reihe, zwischen zwei
// Gruppen in einer Reihe 24 px Luft, je Reihe mittig. Eine Gruppe beginnt eine neue Reihe, wenn sie nicht mehr ganz in die
// laufende passt; braucht das mehr Seiten als das dichte Füllen (Gruppen laufen in der Reihe weiter), wird dicht gefüllt.
// Reihen: Gruppenkopf 24 px, Ring (außen D = 2R·60/54 ≈ 96 px), Name, Wort; mit dimmbarem Licht zusätzlich die feine Leiste.
// Passen die Reihen nicht in die Höhe, kommen sie auf weitere Seiten. Ergebnis: {lagen: je Fläche {cx, cy, R, breite, taste,
// nameY, wortY, dimmY, seite}, koepfe: [{text, x, y, seite, gruppe}], seiten}
export const RASTER = Object.freeze({ ZELLE: 190, JE_REIHE: 6, LUFT: 24, R: 43, OBEN: 96, UNTEN: 744, REIHE: 184, DIMM: 56, ABSTAND: 12, KOPF: 22 });
const zellen = (art) => (art === 'temperatur' ? 2 : 1);
function reihenBauen(flaechen, zusammen) {
  const reihen = [];
  let r = null;
  let i = 0;
  while (i < flaechen.length) {
    const g = flaechen[i].gruppe;
    let j = i;
    while (j < flaechen.length && flaechen[j].gruppe === g) j++;
    const gruppe = flaechen.slice(i, j).map((_, k) => i + k);
    const bedarf = gruppe.reduce((s2, k) => s2 + zellen(flaechen[k].art), 0);
    if (r && zusammen && r.zellen + bedarf > RASTER.JE_REIHE) r = null; // ganze Gruppe in eine neue Reihe
    let erste = true;
    for (const k of gruppe) {
      const z = zellen(flaechen[k].art);
      if (!r || r.zellen + z > RASTER.JE_REIHE) { r = { teile: [], zellen: 0 }; reihen.push(r); erste = true; }
      if (erste) r.teile.push({ gruppe: g, idx: [] });
      r.teile[r.teile.length - 1].idx.push(k);
      r.zellen += z;
      erste = false;
    }
    i = j;
  }
  return reihen;
}
const reiheHoehe = (r, flaechen) => RASTER.REIHE + (r.teile.some((t) => t.idx.some((k) => flaechen[k].dimmbar)) ? RASTER.DIMM : 0);
function seitenBauen(reihen, flaechen) {
  const seiten = [];
  let platz = -1;
  for (const r of reihen) {
    const hh = reiheHoehe(r, flaechen);
    if (!seiten.length || platz < hh) { seiten.push([]); platz = RASTER.UNTEN - RASTER.OBEN; }
    seiten[seiten.length - 1].push(r);
    platz -= hh + RASTER.ABSTAND;
  }
  return seiten;
}
export function lage(flaechen) {
  const fl = flaechen.map((f) => (typeof f === 'string' ? { art: f, gruppe: ANLAGE } : f));
  const D = (2 * RASTER.R * 60) / 54;
  let seiten = seitenBauen(reihenBauen(fl, true), fl);
  const dicht = seitenBauen(reihenBauen(fl, false), fl);
  if (dicht.length < seiten.length) seiten = dicht;
  const lagen = new Array(fl.length);
  const koepfe = [];
  seiten.forEach((reihen, seite) => {
    // eine Seite: der Block steht senkrecht mittig in der freien Fläche (wenige Flächen hängen nicht oben); mehrere: oben
    const hoehe = reihen.reduce((h, r) => h + reiheHoehe(r, fl), 0) + (reihen.length - 1) * RASTER.ABSTAND;
    let y = RASTER.OBEN + (seiten.length === 1 ? Math.max(0, Math.round((RASTER.UNTEN - RASTER.OBEN - hoehe) / 2)) : 0);
    for (const r of reihen) {
      const breite = r.zellen * RASTER.ZELLE + (r.teile.length - 1) * RASTER.LUFT;
      let x = 640 - breite / 2;
      const cy = Math.round(y + RASTER.KOPF + 4 + D / 2);
      const nameY = Math.round(cy + D / 2 + 8);
      r.teile.forEach((t, ti) => {
        if (ti > 0) x += RASTER.LUFT;
        const neu = t.idx[0] === 0 || fl[t.idx[0] - 1].gruppe !== t.gruppe;
        koepfe.push({ text: t.gruppe, gruppe: t.gruppe, x: Math.round(x + 8), y, seite, fortsetzung: !neu });
        for (const k of t.idx) {
          const b = zellen(fl[k].art) * RASTER.ZELLE;
          lagen[k] = { cx: Math.round(x + b / 2), cy, R: RASTER.R, breite: b, taste: Math.round(D / 2 + 14 + TASTE_R), nameY, wortY: nameY + 26, dimmY: nameY + 26 + 50, seite };
          x += b;
        }
      });
      y += reiheHoehe(r, fl) + RASTER.ABSTAND;
    }
  });
  return { lagen, koepfe: koepfe.filter((k) => !k.fortsetzung), seiten: Math.max(1, seiten.length) };
}

// Punkte unten für die Seiten (nur bei mehr als einer Seite): Mitte, Abstand, Tippfläche je Punkt
export const PUNKTE = Object.freeze({ y: 762, abstand: 44, tipp: 40 }); // unter den Reihen (die enden bei 736), rechts neben der Meldung
export function punkte(n) {
  if (!Number.isInteger(n) || n < 2) return [];
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(640 + (i - (n - 1) / 2) * PUNKTE.abstand), y: PUNKTE.y }));
}

