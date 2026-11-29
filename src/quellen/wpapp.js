'use strict';
// Quelle WP-App: formt die Antwort von /api/v1/zustand in Raum- und Außentemperaturen um.
// Reine Funktion, kein Abruf.

const { zahl, istObjekt } = require('./hilfen.js');

const ALT_MS = 3600000; // Außenwert älter als eine Stunde gilt als alt

function lese(antwort, E, jetztMs) {
  let a = antwort;
  if (istObjekt(a) && istObjekt(a.daten)) a = a.daten;
  if (!istObjekt(a) || !('raeume' in a || 'wetter' in a)) return null;

  const aussen = istObjekt(a.wetter) && istObjekt(a.wetter.temp) ? zahl(a.wetter.temp.wert) : null;
  const t = istObjekt(a.wetter) && istObjekt(a.wetter.temp) ? a.wetter.temp.t : null;
  const aussenAlt = !(typeof t === 'number' && Number.isFinite(t) && Number.isFinite(jetztMs)) || jetztMs - t > ALT_MS;
  const liste = [{ name: 'Außen', c: aussen, alt: aussenAlt }];

  const roh = Array.isArray(a.raeume) ? a.raeume.filter(istObjekt) : [];
  const kurz = (E && E.raeume) || {};
  for (const id of Object.keys(kurz)) {
    const r = roh.find((x) => x.id === id);
    const ema = r ? zahl(r.ema) : null;
    if (ema === null) liste.push({ name: kurz[id], c: null, alt: true });
    else liste.push({ name: kurz[id], c: Math.round(ema * 10) / 10, alt: r.frisch === false });
  }
  return liste;
}

module.exports = { lese };
