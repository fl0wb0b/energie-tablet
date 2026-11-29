'use strict';
// Quelle TeslaBtle (TeslaBleHttpProxy): formt die Antwort von GET /api/proxy/1/status
// in Ladestand und Reichweite der Autos um. Reine Funktion, kein Abruf.
// Die Fahrgestellnummer wird nur zum Zuordnen über die 4. Stelle gelesen und verlässt dieses Modul nie.

const MEILEN_IN_KM = 1.60934;
const { zahl, istObjekt } = require('./hilfen.js');

const leer = (name, schlaeft = null) => ({ name, soc: null, km: null, laedt: null, t: null, schlaeft });

// sleep_status des Proxys: asleep → schläft (true), awake → wach (false), sonst unbekannt (null)
function schlaf(fz) {
  const s = fz && typeof fz.sleep_status === 'string' ? fz.sleep_status.trim().toLowerCase() : '';
  if (s === 'asleep') return true;
  if (s === 'awake') return false;
  return null;
}

function fahrzeugListe(antwort) {
  if (!istObjekt(antwort)) return null;
  const r = antwort.response;
  const inner = istObjekt(r) ? r.response : null;
  return istObjekt(inner) && Array.isArray(inner.vehicles) ? inner.vehicles : null;
}

// antwort: JSON von /api/proxy/1/status; E: Einstellungen (autos mit name und modell)
function lese(antwort, E) {
  const liste = fahrzeugListe(antwort);
  if (!liste) return null;
  const ergebnis = {};
  for (const auto of Array.isArray(E && E.autos) ? E.autos : []) {
    const fz = liste.find((f) => istObjekt(f) && typeof f.vin === 'string' && f.vin.length === 17 && f.vin[3] === auto.modell);
    const cs = fz && istObjekt(fz.charge_state) ? fz.charge_state : null;
    const d = cs && istObjekt(cs.data) ? cs.data : null;
    if (!d) { ergebnis[auto.name] = leer(auto.name, schlaf(fz)); continue; }
    const meilen = zahl(d.battery_range);
    const t = typeof cs.updated_at === 'string' ? Date.parse(cs.updated_at) : NaN;
    ergebnis[auto.name] = {
      name: auto.name,
      soc: zahl(d.battery_level),
      km: meilen === null ? null : Math.round(meilen * MEILEN_IN_KM),
      laedt: d.charging_state === 'Charging',
      t: Number.isFinite(t) ? t : null,
      schlaeft: schlaf(fz),
    };
  }
  return ergebnis;
}

module.exports = { lese };
