'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sammler = require('../src/sammler.js');

const lies = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const abend = lies('evcc_abend.json');
const wpapp = lies('wpapp.json');
const status = lies('teslable_status.json');

const E = { quellen: { evcc: 'http://192.0.2.1:7070/', wpapp: 'http://192.0.2.2:8090', teslable: 'http://192.0.2.3:8080' } };
const nieFertig = () => new Promise(() => {});

// Nachgebildeter Abruf: zählt je Adresse, Antwort einstellbar (Wert oder Funktion)
function werkstatt() {
  const zaehler = { evcc: 0, wpapp: 0, teslable: 0 };
  const antwort = {
    evcc: { status: 200, json: abend },
    wpapp: { status: 200, json: wpapp },
    teslable: { status: 200, json: status },
  };
  const adressen = [];
  const hole = (url, grenze) => {
    adressen.push([url, grenze]);
    let a;
    if (url === 'http://192.0.2.1:7070/api/state') { zaehler.evcc++; a = antwort.evcc; }
    else if (url.startsWith('http://192.0.2.1:7070/api/history/flow?')) { zaehler.verlauf = (zaehler.verlauf || 0) + 1; a = { status: 200, json: { flows: [{ from: 'grid', to: 'home', energy: 1 }] } }; }
    else if (url === 'http://192.0.2.2:8090/api/v1/zustand') { zaehler.wpapp++; a = antwort.wpapp; }
    else if (url.startsWith('http://192.0.2.2:8090/api/v1/tage?')) { zaehler.wptage = (zaehler.wptage || 0) + 1; a = antwort.wptage || { status: 404, json: null }; }
    else {
      // Bei TeslaBtle ist genau ein Weg erlaubt: alles andere ginge per Bluetooth ans Auto
      assert.equal(url, 'http://192.0.2.3:8080/api/proxy/1/status', `unerlaubte Adresse ${url}`);
      zaehler.teslable++; a = antwort.teslable;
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
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn, umgebung: {} });
  t.after(() => s.stopp());

  await t.test('vor der ersten Antwort leer, Start ruft sofort ab', async () => {
    assert.deepEqual(s.roh(), { evcc: null, wpapp: null, wptage: null, teslable: null, wp: null, venus: null, schalter: null, wetterdienst: null, verlauf: { heute: null, monat: null, jahr: null }, feuchte: null, abfall: null, pvfelder: null, geraete: null }, 'ohne mqtt keine Werte der Wärmepumpe');
    assert.deepEqual(s.zeiten(), { evcc: null, wpapp: null, teslable: null, wp: null, venus: null, wptage: null });
    assert.equal(s.tick(), 1_000_000);
    assert.equal(w.zaehler.evcc, 1);
    await leeren();
    assert.equal(s.roh().evcc.pvPower, abend.pvPower);
    assert.equal(s.zeiten().evcc, 1_000_000);
  });

  await t.test('Abstände: nach 59,9 s zwölf evcc, zwei WP-App, ein TeslaBtle; Zeitgrenze 4000 ms', async () => {
    await weiter(59_900);
    assert.equal(w.zaehler.evcc, 12);
    assert.equal(w.zaehler.wpapp, 2);
    assert.equal(w.zaehler.teslable, 1);
    assert.ok(w.adressen.filter(([u]) => !u.includes('/api/history/flow')).every(([, g]) => g === 4000));
    assert.ok(w.adressen.filter(([u]) => u.includes('/api/history/flow')).every(([, g]) => g === 8000), 'Verlauf von evcc: 8 s');
    assert.equal(s.tick(), 1_000_000 + 55_000);
  });

  await t.test('TeslaBtle: ein Abruf, rohe Antwort, nichts Geheimes im Protokoll', () => {
    assert.equal(w.zaehler.teslable, 1);
    assert.deepEqual(s.roh().teslable, status);
    assert.equal(s.zeiten().teslable, 1_000_000);
    const text = w.log.zeilen.join('\n');
    assert.ok(!text.includes('TESTVIN') && !text.includes('192.0.2') && !text.includes('FEHLER'));
    assert.deepEqual(w.log.zeilen, []); // alles gelang beim ersten Mal: nichts zu melden
  });

  await t.test('TeslaBtle: nur /api/proxy/1/status, nie ein Weg zum Auto', () => {
    const tb = w.adressen.map(([u]) => u).filter((u) => u.includes('192.0.2.3'));
    assert.ok(tb.length >= 1);
    assert.ok(tb.every((u) => u === 'http://192.0.2.3:8080/api/proxy/1/status'));
    assert.ok(!w.adressen.some(([u]) => /vehicle_data|wakeup|body_controller|command|vehicles\//.test(u)));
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

  await t.test('TeslaBtle: Fehlschlag hält die letzte gute Antwort; Wechsel gemeldet', async () => {
    const vorher = s.roh().teslable;
    const zeitVorher = s.zeiten().teslable;
    w.antwort.teslable = { status: 502, json: null };
    await weiter(60_000);
    assert.equal(s.roh().teslable, vorher);
    assert.equal(s.zeiten().teslable, zeitVorher);
    assert.ok(w.log.zeilen.includes('TeslaBtle: Abruf ohne Ergebnis (Status 502)'));
    w.antwort.teslable = { status: 200, json: status };
    await weiter(60_000);
    assert.ok(s.zeiten().teslable > zeitVorher);
    assert.ok(w.log.zeilen.includes('TeslaBtle: antwortet wieder'));
    assert.ok(!w.log.zeilen.join('\n').includes('EV-Proxy'));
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
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn, umgebung: {} });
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

test('Sammler: Tageswerte der WP-App (Arbeitszahl heute) im selben Takt nach dem Zustand, nur GET des heutigen Tages; Fehlschlag ohne Meldung', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_795_969_381_906 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const tagVon = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn, umgebung: {} });
  t.after(() => s.stopp());
  await leeren();
  // ältere WP-App ohne Endpunkt: 404, keine Meldung, Zustand bleibt gut
  assert.equal(w.zaehler.wptage, 1);
  const tag = tagVon(Date.now());
  assert.ok(w.adressen.some(([u, g]) => u === `http://192.0.2.2:8090/api/v1/tage?von=${tag}&bis=${tag}` && g === 4000));
  assert.equal(s.roh().wptage, null);
  assert.equal(s.zeiten().wptage, null);
  assert.ok(s.roh().wpapp);
  assert.ok(!w.log.zeilen.some((z) => z.startsWith('WP-App')), w.log.zeilen.join('|'));
  // mit Endpunkt: Antwort roh mit ihrem Tag, Zeit des Abrufs
  const antwort = { daten: { tage: [{ tag, el_kwh: 4, th_kwh: 11.6 }] } };
  w.antwort.wptage = { status: 200, json: antwort };
  await weiter(30_000, 1000);
  assert.equal(w.zaehler.wptage, 2);
  assert.deepEqual(s.roh().wptage, { tag, json: antwort });
  assert.equal(s.zeiten().wptage, Date.now());
  // misslingt der Zustand, entfällt der zweite Abruf; die letzte gute Antwort bleibt
  w.antwort.wpapp = { status: 503, json: null };
  await weiter(30_000, 1000);
  assert.equal(w.zaehler.wptage, 2);
  assert.deepEqual(s.roh().wptage, { tag, json: antwort });
});

test('Sammler: Wetterdienst nur mit WETTER_ADRESSE in der Umgebung; Adresse nie im Protokoll; Abruf mit 15 s und 256 kB', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_795_969_381_906 });
  uhr = t.mock.timers;
  const om = lies('openmeteo.json');
  const ADR = 'https://api.open-meteo.com/v1/forecast?latitude=12.3456&longitude=65.4321';
  const w = werkstatt();
  const geholt = [];
  const hole = (url, grenze, max) => {
    if (url.startsWith('https://api.open-meteo.com/')) { geholt.push([url, grenze, max]); return Promise.resolve({ status: 200, json: om }); }
    return w.hole(url, grenze);
  };
  const s = sammler.starte({ E, hole, log: w.log.fn, umgebung: { WETTER_ADRESSE: ADR } });
  t.after(() => s.stopp());
  await leeren();
  assert.deepEqual(geholt, [[ADR, 15000, 262144]]);
  assert.equal(s.roh().wetterdienst.daten.tage.length, 7);
  assert.ok(!JSON.stringify(s.roh().wetterdienst).includes('12.3456'));
  // fremde Adresse: kein Abruf, eine Zeile ohne Adresse
  const w2 = werkstatt();
  const s2 = sammler.starte({ E, hole: (u, g) => { assert.ok(!u.includes('boese'), u); return w2.hole(u, g); }, log: w2.log.fn, umgebung: { WETTER_ADRESSE: 'https://boese.example/?latitude=12.3456' } });
  t.after(() => s2.stopp());
  await leeren();
  assert.ok(w2.log.zeilen.includes('Wetterdienst: Adresse nicht erlaubt'));
  assert.ok(w2.log.zeilen.every((z) => !z.includes('12.3456') && !z.includes('boese')));
  assert.equal(s2.roh().wetterdienst, null);
});

test('Sammler mit mqtt und quellen.evcc: bei evcc nur /api/history/flow; historyUpdated stößt „heute“ an', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_795_969_381_906 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = { aufrufe: [] };
  f.verbinde = (o) => { f.aufrufe.push(o); f.o = o; return { ende() {} }; };
  const s = sammler.starte({ E: { quellen: { ...E.quellen }, mqtt: { host: '192.0.2.9', port: 1883 } }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s.stopp());
  await leeren();
  assert.equal(w.zaehler.evcc, 0, 'kein /api/state mit mqtt');
  assert.equal(w.zaehler.verlauf, 3);
  assert.equal(s.roh().verlauf.heute.autarkie, 0);
  await weiter(5 * 60000, 60000);
  f.o.beiNachricht('evcc/site/historyUpdated', '1795969500', false);
  await leeren();
  assert.equal(w.zaehler.verlauf, 4);
  const urls = w.adressen.map(([u]) => u).filter((u) => u.startsWith('http://192.0.2.1:7070'));
  assert.ok(urls.every((u) => u.startsWith('http://192.0.2.1:7070/api/history/flow?from=')), 'kein anderer Weg von evcc');
});

test('Sammler: TeslaBtle mit beliebigem JSON wirft nicht und wird roh gehalten', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  w.antwort.teslable = { status: 200, json: 'unsinn' };
  const s = sammler.starte({ E, hole: w.hole, log: w.log.fn, umgebung: {} });
  t.after(() => s.stopp());
  await leeren();
  assert.equal(s.roh().teslable, 'unsinn');
  assert.equal(s.zeiten().teslable, 1000);
});

test('Sammler mit echtem Abruf: bei TeslaBtle nur GET /api/proxy/1/status (nichts, was per Bluetooth ans Auto ginge)', async (t) => {
  const http = require('node:http');
  const { hole } = require('../src/abruf.js');
  const gesehen = { evcc: [], wpapp: [], teslable: [] };
  const server = {};
  const starteServer = (name, json) => new Promise((resolve) => {
    server[name] = http.createServer((req, res) => {
      gesehen[name].push(`${req.method} ${req.url}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
    }).listen(0, '127.0.0.1', resolve);
  });
  await starteServer('evcc', abend);
  await starteServer('wpapp', wpapp);
  await starteServer('teslable', status);
  t.after(() => { for (const x of Object.values(server)) x.close(); });
  const basis = (n) => `http://127.0.0.1:${server[n].address().port}`;
  const s = sammler.starte({ E: { quellen: { evcc: basis('evcc'), wpapp: basis('wpapp'), teslable: basis('teslable') } }, hole, log: () => {}, umgebung: {} });
  for (let i = 0; i < 100 && !(s.zeiten().evcc && s.zeiten().wpapp && s.zeiten().teslable); i++) await new Promise((r) => setTimeout(r, 20));
  s.stopp();
  assert.ok(s.zeiten().teslable, 'TeslaBtle hat geantwortet');
  assert.deepEqual(gesehen.teslable, ['GET /api/proxy/1/status']);
  // bei evcc: der Zustand und der Verlauf (drei Zeiträume), sonst nichts
  assert.deepEqual(gesehen.evcc.filter((x) => !x.startsWith('GET /api/history/flow?from=')), ['GET /api/state']);
  assert.equal(gesehen.evcc.filter((x) => x.startsWith('GET /api/history/flow?from=')).length, 3);
  // bei der WP-App: der Zustand und die Tageswerte des laufenden Tages (Arbeitszahl heute), beides nur GET
  const d = new Date(); const tag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.deepEqual(gesehen.wpapp, ['GET /api/v1/zustand', `GET /api/v1/tage?von=${tag}&bis=${tag}`]);
  assert.equal(s.roh().teslable.response.response.vehicles.length, 2);
});

// ---------- evcc über MQTT
const themenVorlage = lies('evcc_mqtt.json');
const EM = { quellen: { wpapp: 'http://192.0.2.2:8090', teslable: 'http://192.0.2.3:8080' }, mqtt: { host: '192.0.2.9', port: 1883, benutzer: 'tablet', evcc: 'evcc' } };

function falscherBroker() {
  const f = { aufrufe: [], beendet: 0 };
  f.verbinde = (o) => { f.aufrufe.push(o); f.o = o; return { ende: () => { f.beendet++; } }; };
  return f;
}

test('Sammler mit mqtt: kein HTTP-Abruf bei evcc, Werte aus dem Themenbaum, Alter aus dem Empfang', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 2_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = falscherBroker();
  const s = sammler.starte({ E: EM, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: { MQTT_PASSWORT: 'pw-geheim' } });
  t.after(() => s.stopp());
  await leeren();
  assert.equal(f.aufrufe.length, 1);
  assert.equal(f.o.host, '192.0.2.9');
  assert.equal(f.o.port, 1883);
  assert.equal(f.o.benutzer, 'tablet');
  assert.equal(f.o.passwort, 'pw-geheim');
  assert.deepEqual(f.o.themen.slice(0, 5), ['evcc/updated', 'evcc/status', 'evcc/site/#', 'evcc/loadpoints/#', 'evcc/vehicles/#']);
  // Wärmepumpe über dieselbe Verbindung: genau neun Themen unter panasonic_heat_pump/main/ und die Arbeitszahl, keine Platzhalter
  assert.equal(f.o.themen.length, 15);
  assert.ok(f.o.themen.slice(5, 14).every((t) => /^panasonic_heat_pump\/main\/[A-Za-z_]+$/.test(t)));
  assert.equal(f.o.themen[14], 'panasonic/cop');
  assert.equal(s.roh().wp.cop, null);
  assert.equal(s.zeiten().wp, null);
  assert.equal(w.zaehler.evcc, 0);
  assert.ok(!w.adressen.some(([u]) => u.includes('/api/state')));
  assert.equal(s.roh().evcc, null);
  assert.equal(s.zeiten().evcc, null);

  f.o.beiZustand(true);
  for (const x of themenVorlage.filter((y) => y.retain)) f.o.beiNachricht(x.topic, x.payload, true);
  assert.equal(s.zeiten().evcc, null, 'gespeicherte Werte allein: evcc noch nicht da');
  assert.ok(s.roh().evcc);
  await weiter(3000);
  for (const x of themenVorlage.filter((y) => !y.retain)) f.o.beiNachricht(x.topic, x.payload, false);
  assert.equal(s.zeiten().evcc, 2_003_000);
  assert.equal(s.roh().evcc.pvPower, 6200);
  await weiter(10_000);
  f.o.beiNachricht('evcc/updated', String(Math.floor(Date.now() / 1000)), false);
  assert.equal(s.zeiten().evcc, 2_013_000);
  f.o.beiNachricht('panasonic_heat_pump/main/Compressor_Freq', '38', false);
  f.o.beiNachricht('panasonic/cop', '3.8', true);
  assert.equal(s.roh().wp.Compressor_Freq, 38);
  assert.equal(s.roh().wp.cop, 3.8);
  assert.equal(s.zeiten().wp, 2_013_000);
  assert.equal(s.zeiten().evcc, 2_013_000, 'Nachrichten der Wärmepumpe zählen nicht für evcc');

  await weiter(60_000);
  assert.equal(w.zaehler.evcc, 0, 'auch später kein Abruf bei evcc');
  assert.equal(s.tick(), 2_070_000, 'der Takt läuft weiter (Gesundheit)');
  assert.equal(w.zaehler.wpapp, 3);
  assert.equal(w.zaehler.teslable, 2);

  f.o.beiZustand(false);
  f.o.beiZustand(true);
  assert.deepEqual(w.log.zeilen, ['evcc: Broker nicht verbunden', 'evcc: Broker wieder verbunden']);
  assert.ok(!/pw-geheim|192\.0\.2\.9|tablet|FEHLER/.test(w.log.zeilen.join('\n')));
  s.stopp();
  assert.equal(f.beendet, 1);
});

test('Sammler mit mqtt: Vorgaben (Wurzel evcc, ohne Benutzer kein Passwort), erster Aufbau misslingt wird gemeldet', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = falscherBroker();
  const s = sammler.starte({ E: { ...EM, mqtt: { host: '192.0.2.9', port: 1884 } }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: { MQTT_PASSWORT: 'x' } });
  t.after(() => s.stopp());
  assert.equal(f.o.themen[0], 'evcc/updated');
  assert.equal(f.o.benutzer, '');
  assert.equal(f.o.passwort, '');
  f.o.beiZustand(false);
  assert.deepEqual(w.log.zeilen, ['evcc: Broker nicht verbunden']);
  const s2 = sammler.starte({ E: { ...EM, mqtt: { host: '192.0.2.9', port: 1884, evcc: 'haus/evcc' } }, hole: w.hole, log: () => {}, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s2.stopp());
  assert.equal(f.o.themen[0], 'haus/evcc/updated');
  assert.equal(f.o.passwort, '');
  const s3 = sammler.starte({ E: { ...EM, mqtt: { host: '192.0.2.9', port: 1884, wp: 'haus/wp', cop: 'haus/cop' } }, hole: w.hole, log: () => {}, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s3.stopp());
  assert.ok(f.o.themen.includes('haus/wp/main/Outside_Temp') && f.o.themen.includes('haus/cop'));
  assert.ok(!f.o.themen.some((x) => x.startsWith('panasonic')));
});

// ---------- Zellspannungen vom Broker der Victron-Anlage (zweite Verbindung, nur abonnieren)
test('Sammler mit venus: zweite Verbindung ohne Anmeldung, genau drei Themen mit +, Werte nur bei stehender Verbindung', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 5_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = { aufrufe: [], beendet: 0 };
  f.verbinde = (o) => { f.aufrufe.push(o); return { ende: () => { f.beendet++; } }; };
  const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 } }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: { MQTT_PASSWORT: 'pw-geheim' } });
  t.after(() => s.stopp());
  assert.equal(f.aufrufe.length, 2);
  const v = f.aufrufe[1];
  assert.equal(v.host, '192.0.2.11');
  assert.equal(v.port, 1883);
  assert.equal(v.benutzer, '');
  assert.equal(v.passwort, '', 'das Passwort des NAS-Brokers geht nie an die Anlage');
  assert.deepEqual(v.themen, ['N/+/battery/512/System/MinCellVoltage', 'N/+/battery/512/System/MaxCellVoltage', 'N/+/battery/512/Dc/0/Voltage']);
  assert.ok(!f.aufrufe[0].themen.some((x) => x.startsWith('N/')), 'die NAS-Verbindung abonniert nichts von der Anlage');
  // vor dem Aufbau: konfiguriert, aber ohne Werte
  assert.deepEqual(s.roh().venus, { zelle_min_v: null, zelle_max_v: null, spannung_v: null });
  assert.equal(s.zeiten().venus, null);
  v.beiZustand(true);
  v.beiNachricht('N/c0ffee000000/battery/512/System/MinCellVoltage', '{"value": 3.312}', false);
  await weiter(2000);
  v.beiNachricht('N/c0ffee000000/battery/512/Dc/0/Voltage', '{"value": 53.1}', false);
  assert.deepEqual(s.roh().venus, { zelle_min_v: 3.312, zelle_max_v: null, spannung_v: 53.1 });
  assert.equal(s.zeiten().venus, 5_002_000);
  // Nachrichten der Anlage gehen nicht in evcc oder die Wärmepumpe und umgekehrt
  f.aufrufe[0].beiNachricht('N/c0ffee000000/battery/512/System/MaxCellVoltage', '{"value": 3.4}', false);
  assert.equal(s.roh().venus.zelle_max_v, null);
  assert.equal(s.roh().evcc, null);
  assert.ok(!JSON.stringify(s.roh()).includes('c0ffee'));
  // Verbindung weg: Werte null, keine Meldung zu evcc
  v.beiZustand(false);
  assert.deepEqual(s.roh().venus, { zelle_min_v: null, zelle_max_v: null, spannung_v: null });
  assert.equal(s.zeiten().venus, null);
  assert.ok(!w.log.zeilen.some((z) => /evcc/.test(z)), w.log.zeilen.join('\n'));
  assert.ok(!/192\.0\.2\.11|c0ffee|FEHLER/.test(w.log.zeilen.join('\n')));
  s.stopp();
  assert.equal(f.beendet, 2);
});

// ---------- PV nach Modulfeldern (pv_felder): über dieselbe Verbindung zur Venus, nur abonniert, kein darfSenden ohne schalter
test('Sammler mit pv_felder: Themen an der Verbindung zur Venus (keine dritte Verbindung), Werte nur bei stehender Verbindung, ohne schalter kein Senden', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 5_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = { aufrufe: [] };
  f.verbinde = (o) => { f.aufrufe.push(o); return { ende: () => {} }; };
  const pv = lies('pv_felder.json');
  const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, pv_felder: pv }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s.stopp());
  assert.equal(f.aufrufe.length, 2, 'keine dritte Verbindung');
  const v = f.aufrufe[1];
  assert.equal(v.darfSenden, undefined, 'ohne schalter kann die Verbindung nichts senden');
  assert.deepEqual(v.themen.slice(0, 3), ['N/+/battery/512/System/MinCellVoltage', 'N/+/battery/512/System/MaxCellVoltage', 'N/+/battery/512/Dc/0/Voltage']);
  assert.equal(v.themen.length, 3 + 2 + 2 * 4 + 4 * 5); // Zellspannungen, Wechselrichter, vier Laderegler, fünf OpenDTU-Geräte
  assert.ok(v.themen.includes('solar/100000000003/0/power') && v.themen.includes('N/+/pvinverter/32/Ac/Energy/Forward'));
  assert.ok(!f.aufrufe[0].themen.some((x) => x.startsWith('solar/') || x.includes('pvinverter')), 'die NAS-Verbindung abonniert nichts davon');
  assert.deepEqual(s.roh().pvfelder.verbunden, false);
  v.beiZustand(true);
  v.beiNachricht('solar/100000000005/0/power', '470', false);
  v.beiNachricht('N/c0ffee000000/solarcharger/279/Yield/Power', '{"value": 980}', false);
  assert.equal(s.roh().pvfelder.werte[4].geraete[0].w, 470);
  assert.equal(s.roh().pvfelder.werte[6].w, 980);
  assert.equal(s.roh().pvfelder.wach, false);
  // Nachricht über die NAS-Verbindung zählt nicht
  f.aufrufe[0].beiNachricht('solar/100000000001/0/power', '50', false);
  assert.equal(s.roh().pvfelder.werte[5].geraete[0].w, null);
  v.beiZustand(false);
  assert.equal(s.roh().pvfelder.verbunden, false);
  assert.equal(s.roh().pvfelder.werte[6].w, null, 'Verbindung weg: geleert');
  assert.ok(!/192\.0\.2\.11|c0ffee|1000000000|FEHLER/.test(w.log.zeilen.join('\n')));
});

test('Sammler ohne venus: keine zweite Verbindung, roh().venus ist null; venus geht auch ohne mqtt', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = { aufrufe: [] };
  f.verbinde = (o) => { f.aufrufe.push(o); return { ende: () => {} }; };
  const s = sammler.starte({ E: EM, hole: w.hole, log: () => {}, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s.stopp());
  assert.equal(f.aufrufe.length, 1);
  assert.equal(s.roh().venus, null);
  assert.equal(s.zeiten().venus, null);
  const s2 = sammler.starte({ E: { ...E, venus: { host: '192.0.2.11', port: 1883, akku: 7 } }, hole: w.hole, log: () => {}, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s2.stopp());
  assert.equal(f.aufrufe.length, 2);
  assert.equal(f.aufrufe[1].themen[0], 'N/+/battery/7/System/MinCellVoltage');
  assert.ok(w.zaehler.evcc >= 1, 'ohne mqtt holt der Sammler evcc weiter per HTTP');
});

// ---------- Schalten (Zweig schalten): darfSenden nur an der Verbindung zur Venus, Wachhalten, Befehle
const SCH = [
  { name: 'Klingel', instanz: 103, art: 'schalter', symbol: 'klingel' },
  { name: 'Kinderzimmer Boost', instanz: 101, art: 'taster', symbol: 'boost' },
  { name: 'Kinderzimmer', instanz: 100, art: 'temperatur', min: 20, max: 24, schritt: 0.5 },
];
const KV = 'c0ffee000000';
function zweiBroker() {
  const f = { aufrufe: [], beendet: 0, beiEnde: [], gesendet: [], verbunden: [false, false] };
  f.verbinde = (o) => {
    const nr = f.aufrufe.length;
    f.aufrufe.push(o);
    const zustand = o.beiZustand;
    o.beiZustand = (z) => { f.verbunden[nr] = z; zustand(z); };
    const griff = { ende: () => { f.beendet++; f.beiEnde[nr] = f.gesendet.length; } };
    // wie src/mqtt.js: sende nur mit darfSenden, nur verbunden, nur was erlaubt ist
    if (typeof o.darfSenden === 'function') griff.sende = (t, x) => { if (!f.verbunden[nr] || !o.darfSenden(t, x)) return false; f.gesendet.push([nr, t, x, Date.now()]); return true; };
    return griff;
  };
  return f;
}

test('Sammler mit schalter: darfSenden nur an der Venus, nie am Broker der NAS; Wachhalten 1× leer, dann alle 30 s ruhig', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 7_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = zweiBroker();
  const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, schalter: SCH }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s.stopp());
  assert.equal(f.aufrufe.length, 2);
  assert.ok(!('darfSenden' in f.aufrufe[0]), 'Broker der NAS ohne darfSenden');
  assert.equal(typeof f.aufrufe[1].darfSenden, 'function');
  assert.equal(f.aufrufe[1].host, '192.0.2.11');
  const v = f.aufrufe[1];
  assert.deepEqual(v.themen.slice(3), ['N/+/system/0/Serial', 'N/+/switch/103/SwitchableOutput/output_1/State', 'N/+/switch/101/SwitchableOutput/output_1/State',
    'N/+/switch/100/SwitchableOutput/output_1/State', 'N/+/switch/100/SwitchableOutput/output_1/Dimming', 'N/+/switch/100/SwitchableOutput/output_1/Settings/DimmingMin',
    'N/+/switch/100/SwitchableOutput/output_1/Settings/DimmingMax']);
  assert.ok(!f.aufrufe[0].themen.some((x) => x.startsWith('N/')));
  // die Prüfung an der Venus-Verbindung: nichts für den Broker der NAS
  assert.equal(v.darfSenden('evcc/site/x', '1'), false);
  v.beiZustand(true);
  await weiter(1000);
  assert.deepEqual(f.gesendet, [], 'ohne Kennung kein keepalive');
  assert.equal(s.schalte('Klingel', 1).status, 503);
  v.beiNachricht(`N/${KV}/system/0/Serial`, `{"value":"${KV}"}`, true);
  assert.deepEqual(f.gesendet.map((g) => g.slice(0, 3)), [[1, `R/${KV}/keepalive`, '']]);
  await weiter(29_900);
  assert.equal(f.gesendet.length, 1);
  await weiter(30_200);
  const ruhig = f.gesendet.slice(1).map((g) => g.slice(1, 3));
  assert.ok(ruhig.length >= 1 && ruhig.length <= 2, `${ruhig.length}`);
  for (const r of ruhig) assert.deepEqual(r, [`R/${KV}/keepalive`, '{"keepalive-options":["suppress-republish"]}']);
  // Zustand der Schalter ist gemeldet (sonst wird nicht geschaltet)
  v.beiNachricht(`N/${KV}/switch/103/SwitchableOutput/output_1/State`, '{"value":0}', false);
  v.beiNachricht(`N/${KV}/switch/100/SwitchableOutput/output_1/Dimming`, '{"value":21}', false);
  // Befehle: Schalter sofort, Taster 1 und nach 500 ms 0; Protokoll ohne Kennung und Adresse
  const n0 = f.gesendet.length;
  assert.deepEqual(s.schalte('Klingel', 1), { status: 200 });
  assert.deepEqual(f.gesendet.slice(n0).map((g) => g.slice(1, 3)), [[`W/${KV}/switch/103/SwitchableOutput/output_1/State`, '{"value":1}']]);
  assert.deepEqual(s.schalte('Kinderzimmer Boost', 'druck'), { status: 200 });
  await weiter(400);
  assert.equal(f.gesendet.length, n0 + 2);
  await weiter(200);
  assert.deepEqual(f.gesendet.slice(n0 + 1).map((g) => g.slice(1, 3)), [[`W/${KV}/switch/101/SwitchableOutput/output_1/State`, '{"value":1}'], [`W/${KV}/switch/101/SwitchableOutput/output_1/State`, '{"value":0}']]);
  assert.equal(f.gesendet[n0 + 2][3] - f.gesendet[n0 + 1][3], 500);
  assert.equal(s.schalte('Kinderzimmer', 22).status, 503, 'Grenzen der Venus fehlen noch');
  v.beiNachricht(`N/${KV}/switch/100/SwitchableOutput/output_1/Settings/DimmingMin`, '{"value":18}', false);
  v.beiNachricht(`N/${KV}/switch/100/SwitchableOutput/output_1/Settings/DimmingMax`, '{"value":30}', false);
  assert.equal(s.schalte('Kinderzimmer', 22).status, 200);
  assert.equal(s.schalte('Kinderzimmer', 25).status, 400);
  assert.equal(s.schalte('Klingel', 0).status, 200);
  assert.equal(s.schalte('Klingel', 1).status, 429);
  assert.equal(s.schalte('Unbekannt', 1).status, 400);
  assert.ok(f.gesendet.every((g) => g[0] === 1), 'alles nur über die Verbindung zur Venus');
  assert.deepEqual(w.log.zeilen.filter((z) => z.startsWith('Schalten')), ['Schalten: Klingel → an', 'Schalten: Kinderzimmer Boost → gedrückt', 'Schalten: Kinderzimmer → 22 °C', 'Schalten: Klingel → aus']);
  // Stand-Rohdaten: Werte ohne Kennung, Verbindung
  v.beiNachricht(`N/${KV}/switch/103/SwitchableOutput/output_1/State`, '{"value":0}', false);
  const r = s.roh().schalter;
  assert.equal(r.verbunden, true);
  assert.equal(r.werte[103].an, false);
  assert.ok(!JSON.stringify(s.roh()).includes(KV));
  assert.ok(!/c0ffee|192\.0\.2\.11|FEHLER/.test(w.log.zeilen.join('\n')));
  // Verbindung weg: nichts mehr senden, Kennung vergessen
  v.beiZustand(false);
  const n1 = f.gesendet.length;
  await weiter(61_000);
  assert.equal(f.gesendet.length, n1);
  assert.equal(s.schalte('Kindersicherung', 1).status, 400);
  assert.equal(s.schalte('Klingel', 1).status, 503);
  assert.equal(s.roh().schalter.verbunden, false);
  // wieder da: erneut einmal leer, wenn die Kennung kommt
  v.beiZustand(true);
  v.beiNachricht(`N/${KV}/system/0/Serial`, `{"value":"${KV}"}`, true);
  assert.deepEqual(f.gesendet.slice(n1).map((g) => g.slice(1, 3)), [[`R/${KV}/keepalive`, '']]);
  s.stopp();
  const n2 = f.gesendet.length;
  await weiter(61_000);
  assert.equal(f.gesendet.length, n2, 'nach stopp nichts mehr');
});

test('Sammler ohne schalter (oder leer): Venus-Verbindung ohne darfSenden, sendet nie; schalte → 404', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1000 });
  uhr = t.mock.timers;
  for (const extra of [{}, { schalter: [] }]) {
    const w = werkstatt();
    const f = zweiBroker();
    const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, ...extra }, hole: w.hole, log: () => {}, verbinde: f.verbinde, umgebung: {} });
    assert.ok(f.aufrufe.every((o) => !('darfSenden' in o)));
    assert.equal(f.aufrufe[1].themen.length, 3);
    f.aufrufe[1].beiZustand(true);
    f.aufrufe[1].beiNachricht(`N/${KV}/system/0/Serial`, '{"value":"x"}', true);
    await weiter(61_000);
    assert.deepEqual(f.gesendet, []);
    assert.equal(s.schalte('Klingel', 1).status, 404);
    assert.equal(s.roh().schalter, null);
    s.stopp();
  }
});

// Verbindung zur Venus aufbauen, Kennung lernen, Zustände melden; liefert Sammler, Fälschung und Protokoll
function mitVenus(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 7_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = zweiBroker();
  const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, schalter: SCH }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s.stopp());
  const v = f.aufrufe[1];
  v.beiZustand(true);
  v.beiNachricht(`N/${KV}/system/0/Serial`, `{"value":"${KV}"}`, true);
  return { s, f, w, v };
}
const BOOST = `W/${KV}/switch/101/SwitchableOutput/output_1/State`;

test('Taster: reißt die Verbindung vor dem Loslassen, steht das Loslassen aus (Protokoll, 503) und wird nach dem Wiederverbinden nachgeholt', async (t) => {
  const { s, f, w, v } = mitVenus(t);
  assert.deepEqual(s.schalte('Kinderzimmer Boost', 'druck'), { status: 200 });
  await weiter(200);
  v.beiZustand(false);
  await weiter(400);
  assert.deepEqual(f.gesendet.filter((g) => g[1] === BOOST).map((g) => g[2]), ['{"value":1}'], 'die 0 ging nicht hinaus');
  assert.ok(w.log.zeilen.includes('Schalten: Kinderzimmer Boost loslassen steht aus'), w.log.zeilen.join('|'));
  assert.ok(!w.log.zeilen.join('\n').includes(KV));
  assert.equal(s.schalte('Kinderzimmer Boost', 'druck').status, 503, 'kein neuer Druck, solange das Loslassen aussteht');
  assert.equal(f.gesendet.filter((g) => g[1] === BOOST).length, 1);
  // wieder verbunden: erst wenn die Kennung bekannt ist, wird die 0 nachgeholt
  v.beiZustand(true);
  assert.equal(f.gesendet.filter((g) => g[1] === BOOST).length, 1, 'ohne Kennung noch nichts');
  v.beiNachricht(`N/${KV}/system/0/Serial`, `{"value":"${KV}"}`, true);
  assert.deepEqual(f.gesendet.filter((g) => g[1] === BOOST).map((g) => g[2]), ['{"value":1}', '{"value":0}']);
  await weiter(600);
  assert.deepEqual(s.schalte('Kinderzimmer Boost', 'druck'), { status: 200 }, 'danach wieder bedienbar');
  await weiter(600);
  assert.deepEqual(f.gesendet.filter((g) => g[1] === BOOST).map((g) => g[2]), ['{"value":1}', '{"value":0}', '{"value":1}', '{"value":0}']);
});

test('Taster: normales Loslassen nach 500 ms lässt nichts ausstehen; beim Stoppen geht die 0 noch vor dem Trennen hinaus', async (t) => {
  const { s, f } = mitVenus(t);
  assert.equal(s.schalte('Kinderzimmer Boost', 'druck').status, 200);
  await weiter(600);
  assert.deepEqual(f.gesendet.filter((g) => g[1] === BOOST).map((g) => g[2]), ['{"value":1}', '{"value":0}']);
  assert.equal(s.schalte('Kinderzimmer Boost', 'druck').status, 200, 'nichts steht aus');
  await weiter(200);
  const vor = f.gesendet.length;
  s.stopp();
  assert.deepEqual(f.gesendet.slice(vor).map((g) => [g[1], g[2]]), [[BOOST, '{"value":0}']], 'beim Stoppen losgelassen');
  assert.equal(f.beiEnde[1], f.gesendet.length, 'alles gesendet, bevor getrennt wurde');
  assert.equal(f.beendet, 2);
  await weiter(1000);
  assert.equal(f.gesendet.length, vor + 1, 'der Zeitgeber sendet danach nicht noch einmal');
});

test('Bremse: ein Befehl, der nicht gesendet werden konnte (503), verbraucht keinen Platz', async (t) => {
  const { s, f, v } = mitVenus(t);
  v.beiNachricht(`N/${KV}/switch/103/SwitchableOutput/output_1/State`, '{"value":0}', false);
  f.verbunden[1] = false; // Gegenstelle weg, Sammler weiß es noch nicht
  assert.equal(s.schalte('Klingel', 1).status, 503);
  f.verbunden[1] = true;
  assert.equal(s.schalte('Klingel', 1).status, 200, 'sofort danach: kein 429');
});

test('Feuchte der ersten Shelly-Generation: Thema nur an der Verbindung zur Venus, nie am Broker der NAS, nie gesendet', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 7_000_000 });
  uhr = t.mock.timers;
  const w = werkstatt();
  const f = zweiBroker();
  const THEMA = 'shellies/shelly-ht-wohnzimmer/sensor/humidity';
  const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, feuchte: { wohn: { shellies: 'shelly-ht-wohnzimmer' } } }, hole: w.hole, log: w.log.fn, verbinde: f.verbinde, umgebung: {} });
  t.after(() => s.stopp());
  assert.equal(f.aufrufe.length, 2);
  assert.ok(f.aufrufe[1].themen.includes(THEMA), 'an der Venus abonniert');
  assert.ok(!f.aufrufe[0].themen.includes(THEMA), 'nicht am Broker der NAS');
  assert.ok(!('darfSenden' in f.aufrufe[1]), 'ohne Schalter kein Senden');
  f.aufrufe[0].beiNachricht(THEMA, '55', false); // falsche Verbindung: zählt nicht
  assert.equal(s.roh().feuchte.wohn, undefined);
  f.aufrufe[1].beiNachricht(THEMA, '47.5', true); // gespeichert: zählt nicht
  assert.equal(s.roh().feuchte.wohn, undefined);
  f.aufrufe[1].beiNachricht(THEMA, '47.5', false);
  assert.equal(s.roh().feuchte.wohn.rh, 47.5);
  assert.ok(!JSON.stringify(s.roh().feuchte).includes('shelly-ht'), 'kein Gerätename im Stand');
  assert.deepEqual(f.gesendet, []);
});
