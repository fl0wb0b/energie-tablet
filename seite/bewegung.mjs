// Bewegung: reine Rechenfunktionen ohne DOM. Formeln wie im Prototyp (entwurf_stern.html).
// Gezeichnet wird in stern.mjs, getaktet in daten.mjs.

export const STUFEN = ['voll', 'ruhig', 'aus'];
export const SCHWELLE_W = 60;
export const GLEIT_S = 0.9;
export const MIN_BILDER = 24;
const RAND = 14; // Ein- und Ausblenden der Punkte an den Enden der Speiche
const REST = 12; // vom Weg der Speiche geht dieses Stück ab

const grenz = (x, a, b) => Math.max(a, Math.min(b, x));

export const sanft = (x) => (x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2);

const anzahl = (w) => (w > SCHWELLE_W ? Math.min(6, 2 + Math.floor(w / 1300)) : 0);
const radius = (w) => 4.2 + Math.min(1.8, w / 3500);

// Punkte auf einer Speiche. richtung +1: zum Knotenpunkt hin, −1: vom Knotenpunkt weg (s gespiegelt).
export function punkte(w, T, laenge, richtung) {
  const anz = anzahl(w);
  const weg = laenge - REST;
  const v = 38 + Math.min(130, w / 40);
  const aus = [];
  for (let i = 0; i < anz; i++) {
    let s = (((T * v + i * weg / anz) % weg) + weg) % weg;
    const deckkraft = grenz(Math.min(s, weg - s) / RAND, 0, 1);
    if (richtung < 0) s = weg - s;
    aus.push({ s, deckkraft, radius: radius(w) });
  }
  return aus;
}

// Ruhende Punkte (Stufe „aus“): gleichmäßig verteilt
export function punkteStill(w, laenge, richtung) {
  const anz = anzahl(w);
  const weg = laenge - REST;
  const aus = [];
  for (let i = 0; i < anz; i++) {
    let s = (i + 0.5) * weg / anz;
    const deckkraft = grenz(Math.min(s, weg - s) / RAND, 0, 1);
    if (richtung < 0) s = weg - s;
    aus.push({ s, deckkraft, radius: radius(w) });
  }
  return aus;
}

// Wert zwischen von und nach; anteil 0…1
export function gleite(von, nach, anteil) {
  const e = sanft(grenz(anteil, 0, 1));
  if (e <= 0) return von;
  if (e >= 1) return nach;
  return von + (nach - von) * e;
}

// Stufe aus den Bildern je Sekunde: Mittelwert der letzten 5 unter 24 → eine Stufe ruhiger als gewünscht
export function stufe(bilderJeSekunde, gewuenscht) {
  const i = Math.max(0, STUFEN.indexOf(gewuenscht));
  const letzte = bilderJeSekunde.slice(-5);
  if (letzte.length < 5) return STUFEN[i];
  const mittel = letzte.reduce((a, b) => a + b, 0) / letzte.length;
  return STUFEN[mittel < MIN_BILDER ? Math.min(i + 1, STUFEN.length - 1) : i];
}

// Aufbau des Rings nr zur Zeit T seit dem Laden oder Aufwachen: 0…1
export const aufbau = (T, nr) => grenz((T - 0.15 - nr * 0.1) / 0.5, 0, 1);

// Lüfter der Wärmepumpe: Winkel in Grad (dreht ab 100 W)
export const luefterWinkel = (w, T) => (w > 100 ? (T * (150 + w / 6)) % 360 : 0);

// Deckkraft des Akku-Balkens i (0…2): Ladestand als Grundhelligkeit, bei Fluss läuft ein Balken heller (2,6 Takte je s).
// richtung −1 (Laden) läuft von Balken 0 nach 2, +1 (Entladen) umgekehrt, 0 ruht.
export function akkuBalken(T, soc, richtung, i) {
  let h = soc !== null && soc / 100 >= (i + 0.5) / 3 ? 1 : 0.22;
  if (richtung !== 0) {
    const lauf = Math.floor(T * 2.6) % 3;
    if ((richtung < 0 ? i : 2 - i) === lauf) h = Math.min(1, h + 0.55);
  }
  return h;
}

// Strichbreite eines aktiven Rings
export const atmen = (T, nr) => 5 + 0.8 * (1 + Math.sin(2.6 * T + nr));

// Länge der PV-Strahlen (Zusatz zur Grundlänge)
export const strahl = (T, i) => 3.2 + 2.2 * Math.sin(T * 3 - i * 0.9);

// Wetter im Kopf: die Sonne dreht langsam (10° je Sekunde), die Wolke zieht leicht hin und her (±2,5)
export const sonneWinkel = (T) => (T * 10) % 360;
export const wolkeZug = (T) => 2.5 * Math.sin(T * 0.9);

// Blitz an der Wallbox, solange geladen wird
export const blitz = (T) => 0.55 + 0.45 * Math.sin(T * 6);

// Lichtlauf auf dem Ladebalken: x (ab Balkenanfang) und Deckkraft
export function lichtlauf(T, breite) {
  const gp = (T * 0.7) % 1.3;
  return {
    x: Math.max(0, Math.min(breite - 26, gp * breite - 13)),
    deckkraft: gp < 1 ? 0.85 * Math.sin(gp * Math.PI) : 0,
  };
}

// „Jetzt“-Punkt im Plan
export const jetzt = (T) => ({ r: 5 + 1.6 * (1 + Math.sin(T * 3)), deckkraft: 0.55 + 0.45 * Math.cos(T * 3) });

// Zählt diese Sekunde für die Messung der Bilder je Sekunde mit? Nur wenn eine Bilderschleife läuft (taktStart nicht null)
// und ihre ersten schonzeitMs vorbei sind (Aufbau, Laden, Aufwachen).
export const zaehltMit = (jetztMs, taktStart, schonzeitMs) => typeof taktStart === 'number' && jetztMs - taktStart >= schonzeitMs;

// Abruftakt des Standes: bis zum ersten Empfang nach dem Aufwachen jede Sekunde, danach alle 5 s
export const abrufTakt = (wartet) => (wartet ? 1000 : 5000);

// Fehlende Fahrzeugbilder: nach jedem Aufwachen und sonst höchstens alle 10 min neu laden
export const BILD_NEU_MS = 600000;
export const bildFaellig = (letzterVersuchMs, jetztMs) => jetztMs - letzterVersuchMs >= BILD_NEU_MS;
// Adresse mit Zähler, damit der Browser wirklich neu fragt
export const bildAdresse = (adresse, zaehler) => `${adresse}?v=${zaehler}`;
