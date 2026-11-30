// Ansicht „Räume“: reine Funktionen ohne DOM. Stand (detail.raeume) → Modell für die Zeichnung in detailzusatz.mjs.
// Je Raum eine Spalte: Name, Temperatur groß, Luftfeuchte mit Tropfen, Trend („↗ 0,3 K/h“, unter 0,1 K/h
// „gleichbleibend“), Komfortband von min bis max mit einer Marke für die Temperatur (außerhalb: am Rand und orange).
import { FARBE, zahl } from './modell.mjs';

export const STRICH = '–';
export const TREND_MIN = 0.1; // K je Stunde; darunter gleichbleibend
export const MARKE_AUSSEN = FARBE.nimmt;
// Tippfläche der Temperaturzeile unten rechts in der Übersicht (Bühnenmaß): ganze Zeile, 100 px hoch
export const TEMP_ZEILE = { x0: 780, x1: 1260, y0: 700, y1: 800 };

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const imTempZeile = (p) => !!p && istZahl(p.x) && istZahl(p.y)
  && p.x >= TEMP_ZEILE.x0 && p.x <= TEMP_ZEILE.x1 && p.y >= TEMP_ZEILE.y0 && p.y <= TEMP_ZEILE.y1;

// Trend als Wertblock: Pfeil und Zahl mit „K/h“; unter 0,1 K/h „gleichbleibend“ ohne Pfeil (grau wie eine Bezeichnung)
export function trend(t, grau) {
  if (!istZahl(t)) return { zahl: STRICH, einheit: '', name: '', grau: true, pfeil: '', pfeilFarbe: null, leicht: false };
  if (Math.abs(t) < TREND_MIN - 1e-9) return { zahl: 'gleichbleibend', einheit: '', name: '', grau: true, pfeil: '', pfeilFarbe: null, leicht: true };
  return { zahl: zahl(Math.abs(t), 1), einheit: 'K/h', name: '', grau: !!grau, pfeil: t > 0 ? '↗' : '↘', pfeilFarbe: '#fff', leicht: false };
}

// Komfortband: Lage der Marke 0…1 zwischen min und max; darunter/darüber am Rand und orange; ohne Band null
export function band(temp, min, max) {
  if (!istZahl(min) || !istZahl(max) || min >= max) return null;
  const texte = { minText: `${zahl(min, 1)}°`, maxText: `${zahl(max, 1)}°` };
  if (!istZahl(temp)) return { marke: null, aussen: false, ...texte };
  const anteil = (temp - min) / (max - min);
  return { marke: Math.round(Math.max(0, Math.min(1, anteil)) * 1000) / 1000, aussen: temp < min || temp > max, ...texte };
}

// Lage der Spalten: bis vier Räume nebeneinander, mehr in zwei Reihen (kleiner). Bühne 1280 × 800, Rand 40.
// Je Zelle linke Kante x, Oberkante y und nutzbare Breite b; k = Maßstab der Inhalte.
export function lage(n) {
  const anzahl = Math.max(0, Math.floor(istZahl(n) ? n : 0));
  const reihen = anzahl > 4 ? 2 : 1;
  const spalten = Math.max(1, Math.ceil(anzahl / reihen));
  const breite = 1200 / spalten;
  const k = reihen === 1 ? 1 : 0.56;
  const zellen = [];
  for (let i = 0; i < anzahl; i++) {
    zellen.push({ x: 40 + (i % spalten) * breite + 28, y: 112 + Math.floor(i / spalten) * 332, b: breite - 56 });
  }
  return { k, reihen, spalten, breite, zellen };
}

function raum(r) {
  const temp = istZahl(r.temp) ? r.temp : null;
  const alt = r.alt === true || temp === null;
  const fz = istZahl(r.feuchte) && r.feuchte >= 0 && r.feuchte <= 100 ? r.feuchte : null;
  const feuchteGrau = fz === null || r.feuchte_alt === true;
  return {
    name: String(r.name == null ? '' : r.name),
    temp: { zahl: temp === null ? STRICH : zahl(temp, 1), einheit: temp === null ? '' : '°', name: '', grau: alt, pfeil: '', pfeilFarbe: null, leicht: false },
    feuchte: { zahl: fz === null ? STRICH : String(Math.round(fz)), einheit: fz === null ? '' : '%', name: '', grau: feuchteGrau, pfeil: '', pfeilFarbe: null, leicht: false },
    feuchteGrau,
    trend: trend(temp === null ? null : r.trend, alt),
    band: band(temp, r.min, r.max),
  };
}

// Modell der Ansicht oder null (keine Räume im Stand)
export function modell(stand) {
  const d = stand && istObjekt(stand.detail) ? stand.detail : null;
  const liste = d && Array.isArray(d.raeume) ? d.raeume.filter(istObjekt) : [];
  if (!liste.length) return null;
  const raeume = liste.map(raum);
  const werte = {};
  raeume.forEach((r, i) => { werte[`r${i}.temp`] = r.temp; werte[`r${i}.feuchte`] = r.feuchte; werte[`r${i}.trend`] = r.trend; });
  // Aufbau: Namen, Tropfen grau/hell, Lage der Marken; ändert er sich, wird die Ansicht ohne Bewegung neu gebaut
  const form = JSON.stringify({
    a: 'raeume',
    n: raeume.map((r) => r.name),
    f: raeume.map((r) => r.feuchteGrau),
    b: raeume.map((r) => (r.band ? [r.band.minText, r.band.maxText, r.band.marke === null ? null : Math.round(r.band.marke * 200) / 200, r.band.aussen] : null)),
  });
  return { art: 'raeume', titel: 'Räume', raeume, werte, form };
}
