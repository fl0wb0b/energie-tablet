'use strict';
// Werte der Ansicht „Räume“ (detail.raeume im Stand): je Raum aus `raeume` der Einstellungen, in deren Reihenfolge.
// Reine Funktion, kein Abruf. temp = gemessener Wert der WP-App (ist.wert), sonst ema; trend in K je Stunde;
// min/max = Komfortband; alt, wenn die WP-App den Raum nicht als frisch meldet (oder gar nicht frisch ist).
// Luftfeuchte aus src/quellen/feuchte.js (alt nach 6 h, nach 24 h null). Keine Gerätenamen, keine Instanzen.
const { zahl, istObjekt } = require('./quellen/hilfen.js');
const feuchte = require('./quellen/feuchte.js');

const runde = (x, n) => (x === null ? null : Math.round(x * 10 ** n) / 10 ** n);

function baue({ wpapp, wpFrisch, feuchte: werte, E, jetzt }) {
  let a = wpFrisch ? wpapp : null;
  if (istObjekt(a) && istObjekt(a.daten)) a = a.daten;
  const roh = istObjekt(a) && Array.isArray(a.raeume) ? a.raeume.filter(istObjekt) : [];
  const namen = E && istObjekt(E.raeume) ? E.raeume : {};
  const fw = istObjekt(werte) ? werte : {};
  return Object.keys(namen).map((id) => {
    const r = roh.find((x) => x.id === id) || null;
    const ist = r && istObjekt(r.ist) ? zahl(r.ist.wert) : null;
    const temp = ist !== null ? ist : r ? zahl(r.ema) : null;
    let min = r ? zahl(r.min) : null;
    let max = r ? zahl(r.max) : null;
    if (min === null || max === null || min >= max) { min = null; max = null; }
    return {
      id,
      name: namen[id],
      temp: runde(temp, 1),
      trend: r ? runde(zahl(r.trend), 2) : null,
      min: runde(min, 1),
      max: runde(max, 1),
      ...feuchte.zustand(fw[id], jetzt),
      alt: !r || r.frisch !== true || temp === null,
    };
  });
}

module.exports = { baue };
