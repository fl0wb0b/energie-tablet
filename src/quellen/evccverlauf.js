'use strict';
// Verlauf von evcc (GET /api/history/flow?from=…&to=…): Energieflüsse eines Zeitraums → Tageswerte und Autarkie.
// Reine Funktionen, kein Abruf, wirft nie. Energie in kWh, Geld in €, autarkie 0 bis 1 (wie evcc: 1 − Netzbezug / Verbrauch).
// flows[]: {from ∈ pv|battery|grid, to ∈ home|loadpoint|battery|export, energy (kWh), cost, pricedEnergy}; evcc nennt das Ziel der
// Einspeisung „export“ (am echten evcc 0.320 gesehen), hier zählt es wie „grid“. cost: {import, export,
// importEnergy, exportEnergy, avgGrid}; entities[] (je Ladepunkt) wird nicht gebraucht.

const { istObjekt } = require('./hilfen.js');

const VON = ['pv', 'battery', 'grid'];
const NACH = ['home', 'loadpoint', 'battery', 'grid'];
const ZIEL = (x) => (x === 'export' ? 'grid' : x); // Einspeisung heißt bei evcc „export“
const MAX_KWH = 1000000;
const MAX_FLUESSE = 100;
const VERBRAUCHER = ['home', 'loadpoint'];

const menge = (x) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= MAX_KWH ? x : null);
const runde = (x, n = 4) => (x === null ? null : Math.round(x * 10 ** n) / 10 ** n);

// Rückgabe {erzeugt, verbraucht, bezug, eingespeist, akku_geladen, akku_entladen, eigenverbrauch, autarkie, netzkosten, erloes} oder null
function lese(antwort) {
  try {
    if (!istObjekt(antwort) || !Array.isArray(antwort.flows)) return null;
    const f = [];
    for (const x of antwort.flows.slice(0, MAX_FLUESSE)) {
      if (!istObjekt(x) || !VON.includes(x.from) || typeof x.to !== 'string' || !NACH.includes(ZIEL(x.to))) continue;
      const e = menge(x.energy);
      if (e !== null) f.push({ von: x.from, nach: ZIEL(x.to), e });
    }
    const cost = istObjekt(antwort.cost) ? antwort.cost : {};
    if (!f.length) return null;
    const summe = (pruefe) => f.filter(pruefe).reduce((s, x) => s + x.e, 0);
    const verbraucht = summe((x) => VERBRAUCHER.includes(x.nach));
    // Bezug wie evcc: gesamter Netzbezug (auch das Laden des Akkus aus dem Netz); cost.importEnergy, sonst alle Flüsse aus dem Netz
    const kostenBezug = menge(cost.importEnergy);
    const bezug = kostenBezug !== null ? kostenBezug : summe((x) => x.von === 'grid');
    const erzeugt = summe((x) => x.von === 'pv');
    // Einspeisung wie evcc: cost.exportEnergy, sonst alle Flüsse ins Netz
    const kostenEin = menge(cost.exportEnergy);
    const eingespeist = kostenEin !== null ? kostenEin : summe((x) => x.nach === 'grid');
    return {
      erzeugt: runde(erzeugt),
      verbraucht: runde(verbraucht),
      bezug: runde(bezug),
      eingespeist: runde(eingespeist),
      akku_geladen: runde(summe((x) => x.nach === 'battery')),
      akku_entladen: runde(summe((x) => x.von === 'battery')),
      // Eigenverbrauch: erzeugter Strom, der nicht ins Netz ging (kWh)
      eigenverbrauch: runde(erzeugt - summe((x) => x.von === 'pv' && x.nach === 'grid')),
      // Autarkie wie evcc: 1 − Bezug / Verbrauch, auf 0 bis 1 begrenzt
      autarkie: verbraucht > 0 ? runde(Math.max(0, Math.min(1, 1 - bezug / verbraucht))) : null,
      netzkosten: runde(menge(cost.import), 2),
      erloes: runde(menge(cost.export), 2),
    };
  } catch { return null; }
}

// Grenzen der drei Zeiträume in Ortszeit (Mitternacht bis Mitternacht, Monatserster, Neujahr), als UTC-Text wie die Seite von evcc
function zeitraeume(jetztMs) {
  const d = new Date(jetztMs);
  const iso = (j, m, t) => new Date(j, m, t, 0, 0, 0, 0).toISOString();
  const j = d.getFullYear(); const m = d.getMonth(); const t = d.getDate();
  return {
    heute: { from: iso(j, m, t), to: iso(j, m, t + 1) },
    monat: { from: iso(j, m, 1), to: iso(j, m + 1, 1) },
    jahr: { from: iso(j, 0, 1), to: iso(j + 1, 0, 1) },
  };
}

module.exports = { lese, zeitraeume };
