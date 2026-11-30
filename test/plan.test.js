'use strict';
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { baue } = require('../src/plan.js');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const abend = vorlage('evcc_abend.json');
const JETZT = vorlage('zeit.json').evcc_abend_ms;
const kopie = (x) => JSON.parse(JSON.stringify(x));
const reihen = (a) => a.evopt.res.batteries;
const typ = (a, t) => a.evopt.details.batteryDetails.findIndex((b) => b.type === t);

// Hilfen: je eine tiefe Kopie der Vorlage, dann verändert
const flacherPreis = (a) => { const k = kopie(a); k.forecast.grid.forEach((e) => { e[2] = 0.3; }); return k; };
const reiheGekuerzt = (a) => { const k = kopie(a); reihen(k)[typ(k, 'battery')].state_of_charge.pop(); return k; };
const zeitenVertauscht = (a) => { const k = kopie(a); const t = k.evopt.details.timestamp; [t[3], t[4]] = [t[4], t[3]]; return k; };
const ohneLaden = (a) => { const k = kopie(a); const r = reihen(k)[typ(k, 'vehicle')]; r.charging_power = r.charging_power.map(() => 0); return k; };
const ohneTief = (a) => { const k = kopie(a); const r = reihen(k)[typ(k, 'battery')]; r.state_of_charge = r.state_of_charge.map(() => r.state_of_charge[0]); return k; };

// kleine eigene Antwort: Viertelstunden ab 18:00 Ortszeit, Akku 10 kWh, Auto 60 kWh
const START = Date.parse('2026-11-29T18:00:00+01:00'); // So
function mini({ n = 160, soc = () => 5000, lade = () => 0, titel = 'EV Charger (Model 3)', grid, solar } = {}) {
  const ts = []; for (let i = 0; i < n; i++) ts.push(new Date(START + i * 900000).toISOString());
  const idx = [...ts.keys()];
  return {
    evopt: {
      details: { timestamp: ts, batteryDetails: [{ type: 'vehicle', title: titel, capacity: 60 }, { type: 'battery', title: 'Akku', capacity: 10 }] },
      res: { batteries: [
        { state_of_charge: idx.map(() => 0), charging_power: idx.map(lade), discharging_power: idx.map(() => 0) },
        { state_of_charge: idx.map(soc), charging_power: idx.map(() => 0), discharging_power: idx.map(() => 0) },
      ] },
    },
    forecast: { solar, grid },
  };
}
const gridEintrag = (hVon, hBis, preis) => [(START + hVon * 3600000) / 1000, (START + hBis * 3600000) / 1000, preis];

test('Vorlage: Form, Grenzen, Satz', () => {
  const p = baue(abend, JETZT, ['Model 3']);
  assert.equal(p.h, 30);
  assert.ok(p.soc.length > 10);
  assert.ok(p.soc.every(([h, x], i, a) => h >= 0 && h <= 30 && x >= 0 && x <= 100 && (i === 0 || h >= a[i - 1][0])));
  assert.ok(p.lade.every(([a, b], i, l) => b > a && a >= 0 && b <= 30 && (i === 0 || a > l[i - 1][1])));
  assert.ok(p.sonne.every(([h, w], i, a) => h >= 0 && h <= 30 && w >= 0 && (i === 0 || h > a[i - 1][0])));
  assert.match(p.satz, /^Akku bis (Mo |Di |Mi |Do |Fr |Sa |So )?\d\d:\d\d auf \d+ %, Model 3 lädt ab (Mo |Di |Mi |Do |Fr |Sa |So )?\d\d:\d\d$/);
});

test('Hülle result wird angenommen, gleiches Ergebnis', () => {
  assert.deepEqual(baue({ result: abend }, JETZT, ['Model 3']), baue(abend, JETZT, ['Model 3']));
});

test('Vorlage: Marken 18, Mo, 6, 12, 18 (Sonntag Abend)', () => {
  const m = baue(abend, JETZT, []).marken;
  assert.deepEqual(m.map((x) => x[1]), ['18', 'Mo', '6', '12', '18']);
  assert.ok(m.every(([h]) => h >= 0 && h <= 30));
  const mitternacht = new Date('2026-11-30T00:00:00+01:00').getTime();
  assert.equal(m[1][0], Math.round((mitternacht - JETZT) / 3.6e6 * 1000) / 1000);
});

test('Vorlage: günstig leer bei flachem Preis, sonst im Fenster und zusammengefasst', () => {
  assert.deepEqual(baue(flacherPreis(abend), JETZT, []).guenstig, []);
  const g = baue(abend, JETZT, []).guenstig;
  assert.ok(g.every(([a, b], i) => a >= 0 && b <= 30 && b > a && (i === 0 || a > g[i - 1][1])));
});

test('ungültige Eingaben ergeben null', () => {
  assert.equal(baue({ ...abend, evopt: undefined }, JETZT, []), null);
  assert.equal(baue(null, JETZT, []), null);
  assert.equal(baue(reiheGekuerzt(abend), JETZT, []), null);
  assert.equal(baue(zeitenVertauscht(abend), JETZT, []), null);
  const leer = kopie(abend); leer.evopt.details.timestamp = [];
  assert.equal(baue(leer, JETZT, []), null);
  const kaputt = kopie(abend); kaputt.evopt.details.timestamp[2] = 'kein Datum';
  assert.equal(baue(kaputt, JETZT, []), null);
  const gleich = kopie(abend); gleich.evopt.details.timestamp[2] = gleich.evopt.details.timestamp[1];
  assert.equal(baue(gleich, JETZT, []), null);
});

test('Satzregel 4: kein Ereignis', () => {
  assert.equal(baue(ohneLaden(ohneTief(abend)), JETZT, ['Model 3']).satz, 'Kein Ereignis in den nächsten Stunden');
});

test('Satzregel 2: nur Ladezeit, Wochentag nur wenn nicht heute, Name Auto ohne Treffer', () => {
  // Laden ab 19:00 (heute), Akku konstant
  const a = mini({ lade: (i) => (i >= 4 && i < 8 ? 3000 : 0) });
  const p = baue(a, START, ['Model Y']);
  assert.equal(p.satz, 'Auto lädt ab 19:00');
  assert.deepEqual(p.lade, [[1, 2]]);
  assert.equal(baue(a, START, ['Model 3']).satz, 'Model 3 lädt ab 19:00');
  // Laden ab 02:00 am Folgetag
  const b = mini({ lade: (i) => (i >= 32 && i < 40 ? 3000 : 0) });
  assert.equal(baue(b, START, ['Model 3']).satz, 'Model 3 lädt ab Mo 02:00');
});

test('Laden: 200 W Schwelle, Lücken trennen Bereiche', () => {
  const a = mini({ lade: (i) => ([2, 3, 6].includes(i) ? 3000 : i === 10 ? 200 : 0) });
  assert.deepEqual(baue(a, START, []).lade, [[0.5, 1], [1.5, 1.75]]);
});

test('Satzregel 3: nur Akku-Tief, erster bei Gleichstand, Schwelle 5 Punkte', () => {
  // Akku 80 % -> 40 % bei Schritt 8 und 12 (gleich tief) -> Mo? nein, heute 20:00
  const a = mini({ soc: (i) => (i < 8 ? 8000 : i === 8 || i === 12 ? 4000 : 6000) });
  assert.equal(baue(a, START, []).satz, 'Akku am tiefsten um 20:00 (40 %)');
  const b = mini({ soc: (i) => (i === 8 ? 7600 : 8000) }); // nur 4 Punkte
  assert.equal(baue(b, START, []).satz, 'Kein Ereignis in den nächsten Stunden');
  const c = mini({ soc: (i) => (i === 8 ? 7500 : 8000) }); // genau 5 Punkte
  assert.equal(baue(c, START, []).satz, 'Akku am tiefsten um 20:00 (75 %)');
  // Tief am Folgetag
  const d = mini({ soc: (i) => (i === 40 ? 3000 : 8000) });
  assert.equal(baue(d, START, []).satz, 'Akku am tiefsten um Mo 04:00 (30 %)');
});

test('Satzregel 1: Akku-Tief und Ladezeit, Prozente und Stunden', () => {
  const a = mini({ soc: (i) => (i < 8 ? 8000 : 2000), lade: (i) => (i >= 20 ? 3000 : 0) });
  const p = baue(a, START, ['Model 3']);
  assert.equal(p.satz, 'Akku bis 20:00 auf 20 %, Model 3 lädt ab 23:00');
  assert.deepEqual(p.soc[0], [0, 80]);
  assert.deepEqual(p.lade, [[5, 30]]);
});

test('soc leer ohne Akku-Batterie', () => {
  const a = mini(); a.evopt.details.batteryDetails[1].type = 'sonst';
  assert.deepEqual(baue(a, START, []).soc, []);
});

test('Schritte: nur vor Stunde 30 beginnend und nach Stunde 0 endend, Beginn vor jetzt wird 0', () => {
  const p = baue(mini(), START + 20 * 60000, []); // jetzt 18:20
  // Schritt 0 (18:00-18:15) endet vor jetzt: fehlt; Schritt 1 (18:15-18:30) läuft: Beginn -> 0
  assert.equal(p.soc.length, 121);
  assert.equal(p.soc[0][0], 0);
  assert.equal(p.soc[1][0], Math.round(10 / 60 * 1000) / 1000); // 18:30 = 10 min nach jetzt
  assert.ok(p.soc.at(-1)[0] <= 30);
});

test('günstig: unteres Fünftel, Abstand 0,02, zusammengefasst, Fenster 0..30', () => {
  const grid = [
    gridEintrag(-2, 0, 0.10),   // vor dem Fenster, zählt nicht für Min
    gridEintrag(0, 1, 0.30),
    gridEintrag(1, 2, 0.20),
    gridEintrag(2, 3, 0.21),    // ≤ 0.20 + 0.2*0.20 = 0.24 -> günstig, schließt an
    gridEintrag(3, 4, 0.40),
    gridEintrag(4, 5, 0.22),    // günstig, eigener Bereich
    gridEintrag(29, 31, 0.20),  // ragt über 30 hinaus -> auf 30 begrenzt
    gridEintrag(31, 33, 0.20),  // nach dem Fenster
  ];
  const p = baue(mini({ grid }), START, []);
  assert.deepEqual(p.guenstig, [[1, 3], [4, 5], [29, 30]]);
  const flach = [gridEintrag(0, 1, 0.30), gridEintrag(1, 2, 0.31)];
  assert.deepEqual(baue(mini({ grid: flach }), START, []).guenstig, []);
  assert.deepEqual(baue(mini({}), START, []).guenstig, []);
});

test('sonne: Sekunden in Stunden, 0..30, ohne Vorhersage leer', () => {
  const s = (h, w) => [(START + h * 3600000) / 1000, w];
  const solar = { timeseries: [s(-1, 5), s(0, 10), s(1.5, 300), s(30, 20), s(30.5, 9)] };
  assert.deepEqual(baue(mini({ solar }), START, []).sonne, [[0, 10], [1.5, 300], [30, 20]]);
  assert.deepEqual(baue(mini({}), START, []).sonne, []);
});

// ---------- Schlussprüfung W2: alter oder gescheiterter Plan
const ERSTE = Date.parse(abend.evopt.details.timestamp[0]);
test('W2: Alter der ersten Zeit: 59 min Plan, 61 min null', () => {
  assert.ok(baue(abend, ERSTE + 59 * 60000, ['Model 3']));
  assert.equal(baue(abend, ERSTE + 61 * 60000, ['Model 3']), null);
  assert.equal(baue(abend, ERSTE + 10 * 3600000, ['Model 3']), null);
  assert.equal(baue(abend, ERSTE + 55 * 3600000, ['Model 3']), null);
});

test('W2: Status nicht Optimal ergibt null, ohne Status oder Optimal ergibt Plan', () => {
  const k = kopie(abend); k.evopt.res.status = 'Infeasible';
  assert.equal(baue(k, JETZT, ['Model 3']), null);
  const ok = kopie(abend); ok.evopt.res.status = 'Optimal';
  assert.ok(baue(ok, JETZT, ['Model 3']));
  const ohne = kopie(abend); delete ohne.evopt.res.status;
  assert.ok(baue(ohne, JETZT, ['Model 3']));
});

test('W2: letzte Zeit nicht nach jetzt ergibt null', () => {
  const letzte = Date.parse(abend.evopt.details.timestamp.at(-1));
  assert.equal(baue(abend, letzte, ['Model 3']), null);
  // eigene kurze Antwort, die vor jetzt endet
  const a = mini({ n: 4 });
  assert.equal(baue(a, START + 3 * 900000, []), null);
  assert.ok(baue(a, START + 3 * 900000 - 1000, []));
});

// ---------- W4: Akku-Tief = erstes lokales Minimum
test('W4: Satz an der Vorlage nennt das nächste Tief, Listen nicht leer', () => {
  const p = baue(abend, JETZT, ['Model 3']);
  assert.equal(p.satz, 'Akku bis 23:45 auf 13 %, Model 3 lädt ab Mo 04:15');
  assert.ok(p.lade.length > 0 && p.guenstig.length > 0 && p.sonne.length > 0);
});

test('W4: zwei Täler: das erste lokale Minimum zählt, auch wenn das zweite tiefer ist', () => {
  // Schritte je 15 min: 80 -> 50 (Schritt 8) -> 60 (ab Schritt 12 mehr als 1 Punkt drüber) -> 20 (Schritt 30)
  const verlauf = (i) => (i <= 8 ? 8000 - i * 375 : i <= 16 ? 5000 + (i - 8) * 125 : Math.max(2000, 6000 - (i - 16) * 285));
  const a = mini({ soc: verlauf });
  assert.equal(baue(a, START, []).satz, 'Akku am tiefsten um 20:00 (50 %)');
  // Steigt der Verlauf nie mehr als 1,0 Punkte über das laufende Minimum: Minimum des ganzen Fensters
  const b = mini({ soc: (i) => 8000 - i * 20 });
  assert.equal(baue(b, START, []).satz, 'Akku am tiefsten um Mo 23:45 (56 %)'); // letzter Schritt im 30-h-Fenster
  // Wiederanstieg von nur 1,0 Punkten zählt noch nicht als Ende des Tals, erst mehr
  const c = mini({ soc: (i) => (i < 8 ? 8000 - i * 500 : i === 8 ? 4000 : i < 20 ? 4100 : 4500) });
  assert.equal(baue(c, START, []).satz, 'Akku am tiefsten um 20:00 (40 %)');
});

test('Günstige Zeiten: sehr lange Preisliste (200 000 Einträge im Fenster) ohne Math.min/max(...) – wirft nicht', () => {
  const a = JSON.parse(JSON.stringify(abend));
  const s0 = Math.floor(JETZT / 1000);
  a.forecast.grid = Array.from({ length: 200000 }, (_, i) => [s0 + i * 0.5, s0 + i * 0.5 + 0.5, i % 1000 < 100 ? 0.1 : 0.3]);
  const p = baue(a, JETZT, []);
  assert.ok(p === null || Array.isArray(p.guenstig));
  if (p) assert.ok(p.guenstig.length > 0);
});
