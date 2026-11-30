// Wallbox steuern in der Wallbox-Ansicht: reine Funktionen ohne DOM und ohne Abruf. Lademodus als Reihe aus Flächen wie in
// evcc, Ladeziel mit „−“/„+“ in Fünferschritten, Anzeige je Ladepunkt (aktiv, unterwegs, nicht geschaltet, gesperrt).
// Gesendet wird nur über daten.mjs (POST /api/schalte mit {ladepunkt, modus} bzw. {ladepunkt, ziel}); was an evcc geht
// und an welchen Ladepunkt, entscheidet allein der Dienst (src/evccsteuern.js).

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export const MODI = Object.freeze(['off', 'pv', 'minpv', 'now', 'smart']);
export const WORT = Object.freeze({ off: 'Aus', pv: 'Sonne', minpv: 'Min + Sonne', now: 'Schnell', smart: 'Smart' });
export const ZIEL_MIN = 20;
export const ZIEL_MAX = 100;
export const ZIEL_SCHRITT = 5;
export const UNTERWEGS_MS = 5000; // wie im Bereich „Schalten“
export const FEHL_MS = 2500;
// Lage der Flächen in der Ansicht (Bühnenmaß): rechts neben dem großen Ring, je Ladepunkt eine Reihe
export const REIHE = Object.freeze({ X: 572, B: 668, H: 84, LUFT: 10, MAX_B: 160 });
export const TASTE_R = 42; // „−“ und „+“ beim Ladeziel: 84 px

// Steuerung eines Ladepunkts aus detail.wallbox[i]; ohne steuerung (kein quellen.evcc) null
export function steuerung(x) {
  if (!istObjekt(x) || !istObjekt(x.steuerung)) return null;
  const modi = MODI.filter((m) => Array.isArray(x.steuerung.modi) && x.steuerung.modi.includes(m));
  if (!modi.length) return null;
  const ziel = istZahl(x.ziel) && x.ziel >= 1 && x.ziel <= 100 ? Math.round(x.ziel) : null;
  return { modi, gesperrt: x.steuerung.gesperrt !== false, aktiv: typeof x.modus_roh === 'string' && MODI.includes(x.modus_roh) ? x.modus_roh : null, ziel };
}

// Flächen einer Reihe: gleich breit, höchstens MAX_B, linksbündig an X
export function kacheln(n) {
  if (!Number.isInteger(n) || n <= 0) return [];
  const w = Math.min(REIHE.MAX_B, (REIHE.B - REIHE.LUFT * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(REIHE.X + i * (w + REIHE.LUFT)), w: Math.floor(w) }));
}

// Wort einer Fläche in einer oder zwei Zeilen, damit es mit Luft in die Breite passt (Schätzung 0,56 em je Zeichen)
export function zeilen(wort, breite, px) {
  const passt = (t) => t.length * px * 0.56 <= breite - 20;
  if (passt(wort) || !wort.includes(' ')) return [wort];
  const teile = wort.split(' ');
  // Trennung, bei der die längere Zeile am kürzesten ist
  let best = null;
  for (let i = 1; i < teile.length; i++) {
    const z = [teile.slice(0, i).join(' '), teile.slice(i).join(' ')];
    const l = Math.max(z[0].length, z[1].length);
    if (!best || l < best.l) best = { z, l };
  }
  return best.z;
}

// Nächstes Ladeziel in Richtung ±1 (Fünferschritte, 20 bis 100); vom gewünschten, sonst gemeldeten Wert; null an den Grenzen
export function naechstesZiel(basis, richtung) {
  if (!istZahl(basis)) return null;
  const gerastert = richtung > 0 ? Math.floor(basis / ZIEL_SCHRITT) * ZIEL_SCHRITT + ZIEL_SCHRITT : Math.ceil(basis / ZIEL_SCHRITT) * ZIEL_SCHRITT - ZIEL_SCHRITT;
  const n = Math.max(ZIEL_MIN, Math.min(ZIEL_MAX, gerastert));
  return n === basis || (richtung > 0 ? n < basis : n > basis) ? null : n;
}

const laeuft = (a, jetzt) => !!a && istZahl(a.seit) && jetzt - a.seit < UNTERWEGS_MS;

// Anzeige eines Ladepunkts. s: steuerung(…); wunsch: {modus: {ziel, seit} | null, ziel: {ziel, seit} | null};
// fehlBis: {modus, ziel} (bis dahin „nicht geschaltet“); jetzt in ms
export function anzeige(s, wunsch, fehlBis, jetzt) {
  const w = wunsch || {};
  const f = fehlBis || {};
  const bedienbar = !!s && !s.gesperrt;
  const mU = bedienbar && !!w.modus && w.modus.ziel !== s.aktiv && laeuft(w.modus, jetzt);
  const zU = bedienbar && !!w.ziel && w.ziel.ziel !== s.ziel && laeuft(w.ziel, jetzt);
  const zeigeModus = mU ? w.modus.ziel : s ? s.aktiv : null;
  const flaechen = (s ? s.modi : []).map((m) => {
    const an = m === zeigeModus;
    return { modus: m, wort: WORT[m], an: bedienbar && an, orange: bedienbar && an && m === 'now', unterwegs: an && mU, rahmen: !bedienbar && an };
  });
  const fehl = (k) => bedienbar && istZahl(f[k]) && jetzt < f[k];
  const status = mU || zU ? 'schaltet …' : fehl('modus') || fehl('ziel') ? 'nicht geschaltet' : '';
  const zw = zU ? w.ziel.ziel : s ? s.ziel : null;
  const ziel = s && s.ziel !== null ? {
    text: istZahl(zw) ? String(zw) : '–',
    unterwegs: zU,
    minus: bedienbar && naechstesZiel(zw, -1) !== null,
    plus: bedienbar && naechstesZiel(zw, 1) !== null,
  } : null;
  return { bedienbar, flaechen, status, fehl: status === 'nicht geschaltet', ziel };
}

// Hat der Stand den gewünschten Zustand bestätigt?
export const bestaetigt = (s, art, a) => !a || !s || (art === 'modus' ? s.aktiv === a.ziel : s.ziel === a.ziel);
