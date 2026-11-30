// Wörter und Zahlen, die IN einem Ring der Detailansichten stehen: sie dürfen höchstens so breit sein wie die Sehne des Rings
// auf ihrer Höhe abzüglich 2 × LUFT. Passt ein Wort einzeilig nicht, wird es an einem Leerzeichen in zwei Zeilen gebrochen;
// passt auch das nicht, wird die Schrift schrittweise kleiner (nie unter MIN_SCHRIFT), zuletzt mit „…“ gekürzt.
// Reine Funktionen ohne DOM. Höhen y in px von der Mitte des Rings aus nach unten; R ist der Halbmesser des sichtbaren Rings.
export const LUFT = 16;
export const MIN_SCHRIFT = 14;
export const ZEILENABSTAND = 1.15; // Zeilenhöhe bei mehreren Zeilen = Schrift × 1,15 (gerundet); eine Zeile hat die Höhe der Schrift
const SCHRITT = 1;
// Mittlere Zeichenbreite der Schrift Outfit (gemessen am Wetter-Wort, 0,5 em) mit kleinem Sicherheitszuschlag
export const ZEICHEN_EM = 0.54;
export const schaetzeBreite = (text, px) => String(text).length * px * ZEICHEN_EM;

// Breite des Kreises auf der Höhe y (0, wenn y außerhalb liegt)
export function sehne(R, y) {
  if (!(R > 0) || !Number.isFinite(y) || Math.abs(y) >= R) return 0;
  return 2 * Math.sqrt(R * R - y * y);
}

// Kleinster Rand-Abstand der Zeile: die Kante, die am weitesten von der Mitte des Rings liegt, bestimmt die erlaubte Breite
const erlaubt = (R, y0, y1) => sehne(R, Math.max(Math.abs(y0), Math.abs(y1))) - 2 * LUFT;

// Bruch am Leerzeichen, das die breitere der beiden Zeilen am kleinsten macht; ohne Leerzeichen null
function bruch(wort, px, messe) {
  let best = null; let bestB = Infinity;
  for (let i = 1; i < wort.length - 1; i++) {
    if (wort[i] !== ' ') continue;
    const a = wort.slice(0, i); const b = wort.slice(i + 1);
    if (!a || !b) continue;
    const m = Math.max(messe(a, px), messe(b, px));
    if (m < bestB) { bestB = m; best = [a, b]; }
  }
  return best;
}

// wort: Text; R: Halbmesser des Rings; oben: Oberkante des Textblocks (einzeilig, ohne Verschiebung) von der Mitte aus;
// schriftPx: gewünschte Größe; messe(text, px) → Breite in px (Vorgabe: Schätzung).
// Ergebnis: { zeilen, schriftPx, hoch, gekuerzt }. hoch = um wie viele px die ganze Gruppe (Symbol, Temperatur, Wort) nach oben
// rückt, damit sie mit der Mehrhöhe wieder mittig im Ring sitzt (eine Zeile in Ausgangsgröße: 0).
export function wortImRing({ wort, R, oben, schriftPx, messe = schaetzeBreite }) {
  const leer = { zeilen: [], schriftPx, hoch: 0, gekuerzt: false };
  if (typeof wort !== 'string' || wort === '' || !(R > 0) || !Number.isFinite(oben) || !(schriftPx > 0)) return leer;
  const text = wort.trim().replace(/\s+/g, ' ');
  if (text === '') return leer;
  const hoeheVon = (px, n) => px + (n - 1) * Math.round(px * ZEILENABSTAND);
  const hochVon = (px, n) => Math.max(0, (hoeheVon(px, n) - schriftPx) / 2);
  const passt = (zeilen, px) => {
    const hoch = hochVon(px, zeilen.length);
    const zh = Math.round(px * ZEILENABSTAND);
    return zeilen.every((z, i) => {
      const y0 = oben - hoch + i * zh;
      return messe(z, px) <= erlaubt(R, y0, y0 + px) + 1e-9;
    });
  };
  const ergebnis = (zeilen, px, gekuerzt) => ({ zeilen, schriftPx: px, hoch: hochVon(px, zeilen.length), gekuerzt });
  for (let px = Math.floor(schriftPx); px >= MIN_SCHRIFT; px -= SCHRITT) {
    if (passt([text], px)) return ergebnis([text], px, false);
    const zwei = bruch(text, px, messe);
    if (zwei && passt(zwei, px)) return ergebnis(zwei, px, false);
  }
  // Nichts passt: auf der kleinsten Größe einzeilig kürzen
  const px = Math.min(MIN_SCHRIFT, Math.floor(schriftPx));
  for (let n = text.length - 1; n >= 1; n--) {
    const k = `${text.slice(0, n).trimEnd()}…`;
    if (passt([k], px)) return ergebnis([k], px, true);
  }
  return ergebnis(['…'], px, true);
}

// Lage der Zahl samt Wort in den Ringen, die ein Wort unter der Zahl tragen (eine Quelle für Modell und Seite): R Halbmesser des
// Rings, top Oberkante der Zahl von der Mitte aus, gr Schriftgröße der Zahl. Das Wort beginnt NAME_ABSTAND unter der Zahl (.d-name).
export const NAME_ABSTAND = 12;
export const NAME_SCHRIFT = 20;
export const RINGLAGE = {
  wetter: { R: 100, top: -20, gr: 61 }, // Wetter-Ansicht mit Verlauf (kleiner Ring links)
  wetterGross: { R: 150, top: -30, gr: 92 }, // Wetter-Ansicht ohne Verlauf (großer Ring in der Mitte)
  netz: { R: 150, top: -34, gr: 84 },
  wp: { R: 142, top: -30, gr: 92 },
};
// Wort unter der Zahl im Ring RINGLAGE[art]; null, wenn kein Wort da ist
export function ringWort(art, wort, messe) {
  const l = RINGLAGE[art];
  if (!l || typeof wort !== 'string' || wort === '') return null;
  return wortImRing({ wort, R: l.R, oben: l.top + l.gr + NAME_ABSTAND, schriftPx: NAME_SCHRIFT, messe });
}
