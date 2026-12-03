'use strict';
// Quelle WP-App: formt die Antwort von /api/v1/zustand in die Raumtemperaturen und das Wetter
// (Außentemperatur, Bewölkung in Prozent) um. Reine Funktion, kein Abruf.

const { zahl, istObjekt } = require('./hilfen.js');

const ALT_MS = 3600000; // Außenwert älter als eine Stunde gilt als alt

// Wert und Alter eines Eintrags {wert, t} aus daten.wetter
function eintrag(wetter, name, jetztMs) {
  const e = istObjekt(wetter) && istObjekt(wetter[name]) ? wetter[name] : null;
  const wert = e ? zahl(e.wert) : null;
  const t = e ? e.t : null;
  const alt = !(typeof t === 'number' && Number.isFinite(t) && Number.isFinite(jetztMs)) || jetztMs - t > ALT_MS;
  return { wert, alt };
}

// Raum eingefroren: die Ansage „zu lange gelüftet“ lief (lueften ist ein Objekt, aktiv genau true, mindestens eine Ansage).
// Fehlt das Feld oder ist es null (Ansage-Dienst aus, ältere WP-App), ist der Raum nicht eingefroren. Die Frische des
// Zustands prüft der Aufrufer: lese() wird nur bei frischem Zustand der WP-App gerufen (stand.js).
function eingefroren(r) {
  const l = istObjekt(r) ? r.lueften : null;
  return istObjekt(l) && l.aktiv === true && Number.isInteger(l.ansagen) && l.ansagen >= 1;
}

// Rückgabe {temperaturen: [{name, c, alt, eis}], wetter: {temp, wolken, alt} | null,
//   jetzt: {temp, wolken, rh, wind, taupunkt, alt} | null} oder null (jetzt: für die Wetter-Ansicht)
function lese(antwort, E, jetztMs) {
  let a = antwort;
  if (istObjekt(a) && istObjekt(a.daten)) a = a.daten;
  if (!istObjekt(a) || !('raeume' in a || 'wetter' in a)) return null;

  const temp = eintrag(a.wetter, 'temp', jetztMs);
  const wolken = eintrag(a.wetter, 'wolken', jetztMs);
  const liste = []; // nur die Räume; die Außentemperatur steht im Wetter

  const roh = Array.isArray(a.raeume) ? a.raeume.filter(istObjekt) : [];
  const kurz = (E && E.raeume) || {};
  for (const id of Object.keys(kurz)) {
    const r = roh.find((x) => x.id === id);
    // Gemessener Wert (ist.wert) wie in der Ansicht „Räume“ (src/raeume.js), nur ohne Messung der geglättete (ema): die
    // Zeile zeigte bis 03.12.2026 immer ema und lag dadurch bis 0,7 K neben der Raumtemperatur (Nutzer: „stimmt nicht überein“)
    const ist = r && istObjekt(r.ist) ? zahl(r.ist.wert) : null;
    const temp = ist !== null ? ist : r ? zahl(r.ema) : null;
    if (temp === null) liste.push({ name: kurz[id], c: null, alt: true, eis: eingefroren(r) });
    else liste.push({ name: kurz[id], c: Math.round(temp * 10) / 10, alt: r.frisch === false, eis: eingefroren(r) });
  }

  // Wetter: alt, sobald einer der vorhandenen Werte alt ist (gleiche Grenze wie die Außentemperatur)
  const wetter = temp.wert === null && wolken.wert === null ? null : {
    temp: temp.wert,
    wolken: wolken.wert,
    alt: (temp.wert !== null && temp.alt) || (wolken.wert !== null && wolken.alt),
  };
  // Jetzt für die Wetter-Ansicht: dazu Luftfeuchte (%), Wind (m/s), Taupunkt (°C); alt wie oben
  const mehr = ['rh', 'wind', 'taupunkt'].map((n) => [n, eintrag(a.wetter, n, jetztMs)]);
  const alle = [['temp', temp], ['wolken', wolken], ...mehr];
  const jetzt = alle.every(([, e]) => e.wert === null) ? null : {
    ...Object.fromEntries(alle.map(([n, e]) => [n, e.wert])),
    alt: alle.some(([, e]) => e.wert !== null && e.alt),
  };
  return { temperaturen: liste, wetter, jetzt };
}

module.exports = { lese, eingefroren };
