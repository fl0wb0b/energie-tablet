'use strict';
// Quelle WP-App: formt die Antwort von /api/v1/zustand in Raum- und Außentemperaturen und das Wetter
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

// Rückgabe {temperaturen: [{name, c, alt}], wetter: {temp, wolken, alt} | null} oder null
function lese(antwort, E, jetztMs) {
  let a = antwort;
  if (istObjekt(a) && istObjekt(a.daten)) a = a.daten;
  if (!istObjekt(a) || !('raeume' in a || 'wetter' in a)) return null;

  const temp = eintrag(a.wetter, 'temp', jetztMs);
  const wolken = eintrag(a.wetter, 'wolken', jetztMs);
  const liste = [{ name: 'Außen', c: temp.wert, alt: temp.alt }];

  const roh = Array.isArray(a.raeume) ? a.raeume.filter(istObjekt) : [];
  const kurz = (E && E.raeume) || {};
  for (const id of Object.keys(kurz)) {
    const r = roh.find((x) => x.id === id);
    const ema = r ? zahl(r.ema) : null;
    if (ema === null) liste.push({ name: kurz[id], c: null, alt: true });
    else liste.push({ name: kurz[id], c: Math.round(ema * 10) / 10, alt: r.frisch === false });
  }

  // Wetter: alt, sobald einer der vorhandenen Werte alt ist (gleiche Grenze wie die Außentemperatur)
  const wetter = temp.wert === null && wolken.wert === null ? null : {
    temp: temp.wert,
    wolken: wolken.wert,
    alt: (temp.wert !== null && temp.alt) || (wolken.wert !== null && wolken.alt),
  };
  return { temperaturen: liste, wetter };
}

module.exports = { lese };
