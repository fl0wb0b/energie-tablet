'use strict';
// Quelle EV-Proxy: formt die Antworten in Ladestand und Reichweite der Autos um.
// Reine Funktionen, kein Abruf. Die Fahrgestellnummer verlässt dieses Modul nie über auto().

const MEILE_IN_KM = 1.60934;
const zahl = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// full_charge-Antwort: Objekt je Fahrgestellnummer -> [{vin, name}]
function nummern(fullCharge) {
  if (!istObjekt(fullCharge)) return [];
  const liste = [];
  for (const [vin, v] of Object.entries(fullCharge)) {
    if (istObjekt(v) && typeof v.name === 'string' && v.name.trim() !== '') liste.push({ vin, name: v.name });
  }
  return liste;
}

// antwort: Ergebnis eines Abrufs {status, json}
function auto(name, antwort) {
  const leer = { name, soc: null, km: null, laedt: null };
  if (!istObjekt(antwort) || antwort.status !== 200) return leer;
  const j = antwort.json;
  const cs = istObjekt(j) && istObjekt(j.response) && istObjekt(j.response.response) ? j.response.response.charge_state : null;
  if (!istObjekt(cs)) return leer;
  const meilen = zahl(cs.battery_range);
  return {
    name,
    soc: zahl(cs.battery_level),
    km: meilen === null ? null : Math.round(meilen * MEILE_IN_KM),
    laedt: cs.charging_state === 'Charging',
  };
}

module.exports = { nummern, auto };
