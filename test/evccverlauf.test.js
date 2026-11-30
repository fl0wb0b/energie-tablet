'use strict';
// Verlauf von evcc (GET /api/history/flow): Rechnung der Autarkie an erdachten Flüssen, kaputte Antworten, Zeitgrenzen der drei
// Zeiträume in Ortszeit (Monats- und Jahreswechsel, Zeitumstellung), Abruftakt mit historyUpdated, Werte nach 2 h null.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const verlauf = require('../src/quellen/evccverlauf.js');
const verlaufabruf = require('../src/verlaufabruf.js');

// erdachte Antwort: zehn Flüsse wie bei evcc, Kosten, CO2, ein Ladepunkt unter entities
function antwort(ueber = {}) {
  const f = (from, to, energy, cost = 0) => ({ from, to, energy, cost, pricedEnergy: energy });
  return {
    flows: [
      f('pv', 'home', 6), f('pv', 'loadpoint', 2), f('pv', 'battery', 4), f('pv', 'grid', 3, 0.24),
      f('battery', 'home', 3), f('battery', 'loadpoint', 0.5), f('battery', 'grid', 0),
      f('grid', 'home', 1.5, 0.45), f('grid', 'loadpoint', 1, 0.3), f('grid', 'battery', 0.5, 0.1),
    ],
    cost: { import: 0.85, export: 0.24, importEnergy: 3, exportEnergy: 3, avgGrid: 0.283 },
    co2: { consumption: 1000, consumptionEnergy: 14, baseline: 3000, avgCo2: 71 },
    entities: [{ name: 'lp1', flows: [] }],
    ...ueber,
  };
}

test('Autarkie und Tageswerte aus den Flüssen', () => {
  const w = verlauf.lese(antwort());
  // verbraucht: nach home und loadpoint = 6 + 2 + 3 + 0,5 + 1,5 + 1 = 14
  assert.equal(w.verbraucht, 14);
  // Autarkie wie evcc: 1 − gesamter Netzbezug (cost.importEnergy = 3, mit dem Laden des Akkus aus dem Netz) / 14
  assert.equal(w.autarkie, Math.round((1 - 3 / 14) * 10000) / 10000);
  assert.equal(w.erzeugt, 15);
  assert.equal(w.bezug, 3);
  assert.equal(w.eingespeist, 3);
  assert.equal(w.akku_geladen, 4.5);
  assert.equal(w.akku_entladen, 3.5);
  assert.equal(w.eigenverbrauch, 12, 'PV, die nicht ins Netz ging');
  assert.equal(w.netzkosten, 0.85);
  assert.equal(w.erloes, 0.24);
  assert.deepEqual(Object.keys(w).sort(), ['akku_entladen', 'akku_geladen', 'autarkie', 'bezug', 'eigenverbrauch', 'eingespeist', 'erloes', 'erzeugt', 'netzkosten', 'verbraucht']);
});

test('Autarkie wie evcc: der Akku lädt aus dem Netz, das zählt zum Bezug (1 − Bezug / Verbrauch)', () => {
  // erdacht: Akku lädt nachts 3 kWh aus dem Netz und gibt tags 2 kWh ans Haus; PV 4 kWh ans Haus, 1 kWh direkt aus dem Netz
  const fluesse = [
    { from: 'pv', to: 'home', energy: 4 }, { from: 'grid', to: 'battery', energy: 3 },
    { from: 'battery', to: 'home', energy: 2 }, { from: 'grid', to: 'home', energy: 1 },
  ];
  // ohne cost.importEnergy: Summe aller Flüsse aus dem Netz (3 + 1 = 4) bei 7 kWh Verbrauch
  const ohne = verlauf.lese({ flows: fluesse });
  assert.equal(ohne.verbraucht, 7);
  assert.equal(ohne.bezug, 4);
  assert.equal(ohne.autarkie, Math.round((1 - 4 / 7) * 10000) / 10000, 'nicht 1 − 1/7: der Netzstrom im Akku zählt mit');
  // mit cost.importEnergy: der Wert von evcc gilt (auch wenn er von der Summe der Flüsse abweicht)
  const mit = verlauf.lese({ flows: fluesse, cost: { importEnergy: 5 } });
  assert.equal(mit.bezug, 5);
  assert.equal(mit.autarkie, Math.round((1 - 5 / 7) * 10000) / 10000);
  // unsinniges importEnergy: wieder die Summe der Flüsse
  for (const x of [-1, 'x', null, 2000000]) assert.equal(verlauf.lese({ flows: fluesse, cost: { importEnergy: x } }).bezug, 4, String(x));
  // Bezug größer als Verbrauch: 0; ganz ohne Netz: 1
  assert.equal(verlauf.lese({ flows: fluesse, cost: { importEnergy: 9 } }).autarkie, 0);
  assert.equal(verlauf.lese({ flows: [{ from: 'pv', to: 'home', energy: 4 }] }).autarkie, 1);
});

test('Unbekannte Flüsse, negative oder unsinnig große Werte werden verworfen; kaputte Antwort wirft nie', () => {
  const a = antwort();
  a.flows.push({ from: 'wind', to: 'home', energy: 5 }, { from: 'grid', to: 'auto', energy: 5 }, { from: 'grid', to: 'home', energy: -1 },
    { from: 'grid', to: 'home', energy: 1000001 }, { from: 'grid', to: 'home', energy: 'viel' }, null, 'x', { from: '__proto__', to: 'home', energy: 1 });
  assert.deepEqual(verlauf.lese(a), verlauf.lese(antwort()));
  for (const k of [null, undefined, 'x', 5, [], {}, { flows: 'x' }, { flows: [null] }]) assert.equal(verlauf.lese(k), null, JSON.stringify(k));
  // ohne Verbrauch: Autarkie null
  const leer = verlauf.lese({ flows: [{ from: 'pv', to: 'grid', energy: 2 }], cost: {} });
  assert.deepEqual([leer.verbraucht, leer.autarkie, leer.eingespeist], [0, null, 2]);
  // Bezug ohne Flüsse aus dem Netz: cost.importEnergy
  const nurKosten = verlauf.lese({ flows: [{ from: 'pv', to: 'home', energy: 2 }], cost: { import: 1.2, importEnergy: 4 } });
  assert.deepEqual([nurKosten.bezug, nurKosten.netzkosten, nurKosten.autarkie], [4, 1.2, 0], 'mehr Bezug als Verbrauch: auf 0 begrenzt');
  // unsinnige Kosten: null
  assert.equal(verlauf.lese(antwort({ cost: { import: -3, export: 'x' } })).netzkosten, null);
  // alles aus dem Netz: Autarkie 0
  assert.equal(verlauf.lese({ flows: [{ from: 'grid', to: 'home', energy: 3 }] }).autarkie, 0);
});

test('Zeitgrenzen: heute, Monat, Jahr von Mitternacht bis Mitternacht Ortszeit, als UTC gesendet', () => {
  const z = verlauf.zeitraeume(new Date(2026, 10, 30, 14, 5).getTime());
  assert.deepEqual(z.heute, { from: '2026-11-29T23:00:00.000Z', to: '2026-11-30T23:00:00.000Z' });
  assert.deepEqual(z.monat, { from: '2026-10-31T23:00:00.000Z', to: '2026-11-30T23:00:00.000Z' });
  assert.deepEqual(z.jahr, { from: '2025-12-31T23:00:00.000Z', to: '2026-12-31T23:00:00.000Z' });
  // Jahreswechsel: Silvester kurz vor Mitternacht
  const s = verlauf.zeitraeume(new Date(2026, 11, 31, 23, 59).getTime());
  assert.deepEqual(s.heute, { from: '2026-12-30T23:00:00.000Z', to: '2026-12-31T23:00:00.000Z' });
  assert.deepEqual(s.monat.to, '2026-12-31T23:00:00.000Z');
  const n = verlauf.zeitraeume(new Date(2027, 0, 1, 0, 0, 30).getTime());
  assert.deepEqual(n.heute.from, '2026-12-31T23:00:00.000Z');
  assert.deepEqual(n.jahr, { from: '2026-12-31T23:00:00.000Z', to: '2027-12-31T23:00:00.000Z' });
  // Zeitumstellung: der 29.03.2026 hat 23 Stunden, der 25.10.2026 hat 25; im Sommer liegt Mitternacht bei 22:00 UTC
  assert.deepEqual(verlauf.zeitraeume(new Date(2026, 2, 29, 12).getTime()).heute, { from: '2026-03-28T23:00:00.000Z', to: '2026-03-29T22:00:00.000Z' });
  assert.deepEqual(verlauf.zeitraeume(new Date(2026, 9, 25, 12).getTime()).heute, { from: '2026-10-24T22:00:00.000Z', to: '2026-10-25T23:00:00.000Z' });
  assert.deepEqual(verlauf.zeitraeume(new Date(2026, 3, 10, 12).getTime()).monat, { from: '2026-03-31T22:00:00.000Z', to: '2026-04-30T22:00:00.000Z' });
});

// ---------- Abruf
const leeren = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
function werkstatt() {
  const aufrufe = [];
  let antworten = (url) => ({ status: 200, json: antwort() });
  const hole = (url, grenze, max) => { aufrufe.push({ url, grenze, max }); const a = antworten(url); if (a === 'wirft') throw new Error('x'); return Promise.resolve(a); };
  const zeilen = [];
  return { hole, aufrufe, zeilen, log: (t) => zeilen.push(t), setze: (f) => { antworten = f; } };
}
const art = (url) => {
  const u = new URL(url);
  const von = new Date(u.searchParams.get('from'));
  const bis = new Date(u.searchParams.get('to'));
  const tage = (bis - von) / 86400000;
  return tage < 2 ? 'heute' : tage < 40 ? 'monat' : 'jahr';
};
const START = new Date(2026, 10, 30, 14, 2).getTime();

test('Abruf: beim Start alle drei Zeiträume; heute alle 15 min, Monat und Jahr stündlich; 8 s, 256 kB; nur /api/history/flow', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: START });
  const w = werkstatt();
  const a = verlaufabruf.erstelle({ basis: 'http://192.0.2.1:7070/', hole: w.hole, log: w.log });
  t.after(() => a.stopp());
  await leeren();
  assert.deepEqual(w.aufrufe.map((x) => art(x.url)).sort(), ['heute', 'jahr', 'monat']);
  for (const x of w.aufrufe) {
    assert.match(x.url, /^http:\/\/192\.0\.2\.1:7070\/api\/history\/flow\?from=[^&]+&to=[^&]+$/);
    assert.deepEqual([x.grenze, x.max], [8000, 262144]);
  }
  const s = a.stand(START);
  assert.equal(s.heute.autarkie, verlauf.lese(antwort()).autarkie);
  assert.ok(s.monat && s.jahr);
  t.mock.timers.tick(15 * 60000); await leeren();
  assert.deepEqual(w.aufrufe.slice(3).map((x) => art(x.url)), ['heute']);
  for (let i = 0; i < 3; i++) { t.mock.timers.tick(15 * 60000); await leeren(); }
  assert.deepEqual(w.aufrufe.slice(4).map((x) => art(x.url)).sort(), ['heute', 'heute', 'heute', 'jahr', 'monat']);
});

test('Abruf: historyUpdated holt „heute“ neu, höchstens alle 5 Minuten', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: START });
  const w = werkstatt();
  const a = verlaufabruf.erstelle({ basis: 'http://192.0.2.1:7070', hole: w.hole, log: w.log });
  t.after(() => a.stopp());
  await leeren();
  const heute = () => w.aufrufe.filter((x) => art(x.url) === 'heute').length;
  assert.equal(heute(), 1);
  a.aktualisiert('1796000000'); await leeren();
  assert.equal(heute(), 1, 'erst vor einem Augenblick geholt: warten bis 5 min');
  a.aktualisiert('1796000001'); await leeren();
  t.mock.timers.tick(5 * 60000); await leeren();
  assert.equal(heute(), 2, 'nach 5 min genau einmal');
  a.aktualisiert('1796000001'); await leeren();
  t.mock.timers.tick(60000); await leeren();
  assert.equal(heute(), 2, 'gleicher Wert: kein Abruf');
  t.mock.timers.tick(4 * 60000); await leeren();
  a.aktualisiert('1796000300'); await leeren();
  assert.equal(heute(), 3, '5 min seit dem letzten: sofort');
});

test('Abruf: Fehlschlag wirft nicht, eine Zeile je Wechsel; Werte nach 2 Stunden ohne guten Abruf null', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: START });
  const w = werkstatt();
  const a = verlaufabruf.erstelle({ basis: 'http://192.0.2.1:7070', hole: w.hole, log: w.log });
  t.after(() => a.stopp());
  await leeren();
  assert.ok(a.stand(START).heute);
  w.setze(() => 'wirft');
  t.mock.timers.tick(15 * 60000); await leeren();
  w.setze(() => ({ status: 500, json: null }));
  t.mock.timers.tick(15 * 60000); await leeren();
  w.setze(() => ({ status: 200, json: { flows: 'kaputt' } }));
  t.mock.timers.tick(15 * 60000); await leeren();
  assert.deepEqual(w.zeilen, ['Verlauf (evcc): Abruf ohne Ergebnis']);
  assert.ok(a.stand(Date.now()).heute, 'unter 2 h: der letzte gute bleibt');
  for (let i = 0; i < 76; i++) { t.mock.timers.tick(60000); await leeren(); }
  const s = a.stand(Date.now());
  assert.equal(s.heute, null);
  assert.equal(s.monat, null, 'auch Monat und Jahr (stündlich gescheitert)');
  w.setze(() => ({ status: 200, json: antwort() }));
  t.mock.timers.tick(15 * 60000); await leeren();
  assert.deepEqual(w.zeilen, ['Verlauf (evcc): Abruf ohne Ergebnis', 'Verlauf (evcc): antwortet wieder']);
  assert.ok(a.stand(Date.now()).heute);
  assert.ok(w.zeilen.every((z) => !/192\.0\.2|FEHLER/.test(z)));
});

test('Ohne quellen.evcc kein Abruf und keine Werte', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: START });
  const w = werkstatt();
  const a = verlaufabruf.erstelle({ basis: undefined, hole: w.hole, log: w.log });
  await leeren();
  t.mock.timers.tick(3 * 3600000); await leeren();
  assert.equal(w.aufrufe.length, 0);
  assert.deepEqual(a.stand(Date.now()), { heute: null, monat: null, jahr: null });
  a.aktualisiert('5');
  a.stopp();
});

test('Einspeisung: evcc nennt das Ziel „export“ – zählt wie „grid“ (echte Antwort vom 30.11.2026 nachgebildet)', () => {
  const a = {
    flows: [
      { from: 'pv', to: 'home', energy: 190.7 }, { from: 'pv', to: 'battery', energy: 417 }, { from: 'pv', to: 'loadpoint', energy: 172.1 },
      { from: 'pv', to: 'export', energy: 8.5 }, { from: 'battery', to: 'home', energy: 274.2 }, { from: 'battery', to: 'loadpoint', energy: 315.2 },
      { from: 'battery', to: 'export', energy: 6.6 }, { from: 'grid', to: 'home', energy: 88.6 }, { from: 'grid', to: 'battery', energy: 182 },
      { from: 'grid', to: 'loadpoint', energy: 387.6 },
    ],
    cost: { import: 152.1, export: 1.05, importEnergy: 660.52, exportEnergy: 15.04, avgGrid: 0.297 },
  };
  const v = verlauf.lese(a);
  assert.equal(v.eingespeist, 15.04); // aus cost.exportEnergy
  assert.equal(v.erzeugt, 788.3); // mit dem Teil, der ins Netz ging
  assert.equal(v.eigenverbrauch, 779.8);
  assert.equal(v.akku_entladen, 596);
  assert.equal(v.verbraucht, 1428.4); // unverändert: Einspeisung ist kein Verbrauch
  // ohne cost.exportEnergy: Summe der Flüsse nach „export“
  assert.equal(verlauf.lese({ flows: a.flows, cost: {} }).eingespeist, 15.1);
  // ein Ziel, das weder bekannt noch „export“ ist, bleibt draußen; kein Text → nie werfen
  assert.equal(verlauf.lese({ flows: [{ from: 'pv', to: 'home', energy: 1 }, { from: 'pv', to: 'exportx', energy: 5 }, { from: 'pv', to: 7, energy: 5 }], cost: {} }).erzeugt, 1);
});

