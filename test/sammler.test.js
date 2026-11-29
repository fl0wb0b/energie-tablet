'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sammler = require('../src/sammler.js');

const lies = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const abend = lies('evcc_abend.json');
const wpapp = lies('wpapp.json');
const fullCharge = lies('proxy_full_charge.json');
const fzA = lies('proxy_fahrzeug_a.json');
const fzB = lies('proxy_fahrzeug_b.json');

const E = { quellen: { evcc: 'http://192.0.2.1:7070/', wpapp: 'http://192.0.2.2:8090', proxy: 'http://192.0.2.3:5350' } };
const nieFertig = () => new Promise(() => {});

// Nachgebildeter Abruf: zählt je Adresse, Antwort einstellbar (Wert oder Funktion)
function werkstatt() {
  const zaehler = { evcc: 0, wpapp: 0, proxyListe: 0, fahrzeug: 0 };
  const antwort = {
    evcc: { status: 200, json: abend },
    wpapp: { status: 200, json: wpapp },
    proxyListe: { status: 200, json: fullCharge },
    fahrzeuge: { TESTVIN0000000001: { status: 200, json: fzA }, TESTVIN0000000002: { status: 200, json: fzB } },
  };
  const adressen = [];
  const hole = (url, grenze) => {
    adressen.push([url, grenze]);
    let a;
    if (url === 'http://192.0.2.1:7070/api/state') { zaehler.evcc++; a = antwort.evcc; }
    else if (url === 'http://192.0.2.2:8090/api/v1/zustand') { zaehler.wpapp++; a = antwort.wpapp; }
    else if (url === 'http://192.0.2.3:5350/api/full_charge') { zaehler.proxyListe++; a = antwort.proxyListe; }
    else {
      const m = /^http:\/\/192\.0\.2\.3:5350\/api\/1\/vehicles\/([A-Z0-9]+)\/vehicle_data$/.exec(url);
      assert.ok(m, `unerwartete Adresse ${url}`);
      zaehler.fahrzeug++; a = antwort.fahrzeuge[m[1]];
    }
    if (a instanceof Promise) return a;
    if (a === 'wirft') throw new Error('kaputt');
    return Promise.resolve(a);
  };
  const log = { zeilen: [] };
  log.fn = (t) => log.zeilen.push(t);
  return { zaehler, antwort, hole, log, adressen };
}

const leeren = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };
// Falsche Zeit in kleinen Schritten vorrücken, dazwischen offene Promises abwarten
let uhr = null;
async function weiter(ms, schritt = 100) {
  for (let r = ms; r > 0; r -= schritt) { uhr.tick(Math.min(schritt, r)); await leeren(); }
}

test('Sammler', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn });
  t.after(() => s.stopp());

  await t.test('vor der ersten Antwort leer, Start ruft sofort ab', async () => {
    assert.deepEqual(s.roh(), { evcc: null, wpapp: null, proxyAutos: {} });
    assert.deepEqual(s.zeiten(), { evcc: null, wpapp: null, proxy: null });
    assert.equal(s.tick(), 1_000_000);
    assert.equal(w.zaehler.evcc, 1);
    await leeren();
    assert.equal(s.roh().evcc.pvPower, abend.pvPower);
    assert.equal(s.zeiten().evcc, 1_000_000);
  });

  await t.test('Abstände: nach 59,9 s zwölf evcc, zwei WP-App, eine Proxy-Liste; Zeitgrenze 4000 ms', async () => {
    await weiter(59_900);
    assert.equal(w.zaehler.evcc, 12);
    assert.equal(w.zaehler.wpapp, 2);
    assert.equal(w.zaehler.proxyListe, 1);
    assert.ok(w.adressen.every(([, g]) => g === 4000));
    assert.equal(s.tick(), 1_000_000 + 55_000);
  });

  await t.test('EV-Proxy: je Nummer ein Abruf, Ergebnis nach Namen, nichts Geheimes im Protokoll', () => {
    assert.equal(w.zaehler.fahrzeug, 2);
    assert.deepEqual(Object.keys(s.roh().proxyAutos).sort(), ['Model 3', 'Model Y']);
    assert.equal(s.roh().proxyAutos['Model 3'].name, 'Model 3');
    assert.ok(Number.isFinite(s.roh().proxyAutos['Model Y'].soc));
    assert.ok(s.zeiten().proxy === 1_000_000);
    const text = w.log.zeilen.join('\n');
    assert.ok(!text.includes('TESTVIN') && !text.includes('192.0.2') && !text.includes('FEHLER'));
    assert.deepEqual(w.log.zeilen, []); // alles gelang beim ersten Mal: nichts zu melden
  });

  await t.test('Fehlschlag hält die letzte gute Antwort und ihre Zeit; Wechsel wird einmal gemeldet', async () => {
    const zeitGut = s.zeiten().evcc;
    w.antwort.evcc = { status: 0, json: null };
    await weiter(5000);
    await weiter(5000);
    assert.equal(s.roh().evcc.pvPower, abend.pvPower);
    assert.equal(s.zeiten().evcc, zeitGut);
    assert.deepEqual(w.log.zeilen, ['evcc: Abruf ohne Ergebnis (Status 0)']);
    w.antwort.evcc = { status: 200, json: null }; // HTML während eines Neustarts
    await weiter(5000);
    assert.equal(s.zeiten().evcc, zeitGut);
    assert.equal(w.log.zeilen.length, 1);
    w.antwort.evcc = { status: 200, json: abend };
    await weiter(5000);
    assert.ok(s.zeiten().evcc > zeitGut);
    assert.equal(w.log.zeilen.at(-1), 'evcc: antwortet wieder');
    assert.equal(w.log.zeilen.length, 2);
  });

  await t.test('hängender Abruf blockiert andere Quellen nicht und stapelt sich nicht', async () => {
    w.antwort.wpapp = nieFertig();
    await weiter(30_000); // der nächste WP-App-Takt startet den hängenden Abruf
    const vorher = w.zaehler.wpapp;
    const evccVorher = w.zaehler.evcc;
    await weiter(120_000);
    assert.equal(w.zaehler.wpapp, vorher);
    assert.ok(w.zaehler.evcc - evccVorher >= 24);
  });

  await t.test('EV-Proxy: Liste nicht gut lässt alles stehen; Wechsel gemeldet', async () => {
    const vorher = s.roh().proxyAutos;
    const zeitVorher = s.zeiten().proxy;
    w.antwort.proxyListe = { status: 502, json: null };
    await weiter(60_000);
    assert.equal(s.roh().proxyAutos, vorher);
    assert.equal(s.zeiten().proxy, zeitVorher);
    assert.ok(w.log.zeilen.includes('EV-Proxy: Abruf ohne Ergebnis (Status 502)'));
    w.antwort.proxyListe = { status: 200, json: fullCharge };
    await weiter(60_000);
    assert.ok(s.zeiten().proxy > zeitVorher);
    assert.ok(w.log.zeilen.includes('EV-Proxy: antwortet wieder'));
  });

  await t.test('stopp beendet alle Takte', async () => {
    s.stopp();
    const n = { ...w.zaehler };
    await weiter(120_000, 1000);
    assert.deepEqual(w.zaehler, n);
  });
});

test('Sammler: wirft hole, läuft er weiter; erster misslungener Abruf wird einmal gemeldet', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 5_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  w.antwort.evcc = 'wirft';
  w.antwort.wpapp = { status: 503, json: null };
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn });
  t.after(() => s.stopp());
  await weiter(15_000, 1000);
  assert.ok(w.zaehler.evcc >= 3);
  assert.equal(s.roh().evcc, null);
  assert.equal(w.log.zeilen.filter((z) => z.startsWith('evcc:')).length, 1);
  assert.ok(w.log.zeilen.includes('WP-App: Abruf ohne Ergebnis (Status 503)'));
  w.antwort.evcc = { status: 200, json: abend };
  await weiter(5000);
  assert.equal(s.roh().evcc.pvPower, abend.pvPower);
});

test('Sammler: Antwort ohne passenden Aufbau wirft das Lesen nicht aus der Bahn', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  w.antwort.fahrzeuge.TESTVIN0000000001 = { status: 200, json: 'unsinn' };
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn });
  t.after(() => s.stopp());
  await leeren();
  assert.deepEqual(Object.keys(s.roh().proxyAutos).sort(), ['Model 3', 'Model Y']);
  assert.equal(s.roh().proxyAutos['Model 3'].soc, null);
});
