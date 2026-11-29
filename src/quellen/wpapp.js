'use strict';
// Quelle WP-App: formt die Antwort von /api/v1/zustand in Raum- und Außentemperaturen um.
// Reine Funktion, kein Abruf.

const zahl = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

function lese(antwort, E) {
  let a = antwort;
  if (istObjekt(a) && istObjekt(a.daten)) a = a.daten;
  if (!istObjekt(a) || !('raeume' in a || 'wetter' in a)) return null;

  const aussen = istObjekt(a.wetter) && istObjekt(a.wetter.temp) ? zahl(a.wetter.temp.wert) : null;
  const liste = [{ name: 'Außen', c: aussen, alt: false }];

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
