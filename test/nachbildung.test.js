'use strict';
// Nachbildung der Quellen (werkzeuge/quellen_nachbildung.js): der kleine Broker auf 127.0.0.1 spielt die Vorlage ab;
// zugleich Zusammenspiel von src/mqtt.js, evccmqtt und Sammler über echtes TCP.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { starteBroker, starteHttp, passt } = require('../werkzeuge/quellen_nachbildung.js');
const mqtt = require('../src/mqtt.js');
const evccmqtt = require('../src/quellen/evccmqtt.js');
const sammler = require('../src/sammler.js');
const { hole } = require('../src/abruf.js');

const mittag = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'evcc_mittag.json'), 'utf8'));
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function bis(f, ms = 3000) { const e = Date.now() + ms; while (!f()) { if (Date.now() > e) throw new Error('nicht erreicht'); await warte(10); } }

test('Nachbildung: Filter mit + und #', () => {
  assert.ok(passt('evcc/site/#', 'evcc/site/pvPower'));
  assert.ok(passt('evcc/site/#', 'evcc/site/a/b'));
  assert.ok(passt('evcc/+/x', 'evcc/a/x'));
  assert.ok(!passt('evcc/site/#', 'evcc/loadpoints/1'));
  assert.ok(passt('evcc/updated', 'evcc/updated'));
  assert.ok(!passt('evcc/updated', 'evcc/updated/x'));
});

test('Nachbildung: Broker spielt die Vorlage ab und zählt updated weiter; Klient und Themenbaum ergeben den Zustand', async () => {
  const b = await starteBroker({ taktMs: 150 });
  const baum = evccmqtt.erstelle();
  const gesehen = [];
  const h = mqtt.verbinde({ host: '127.0.0.1', port: b.port, themen: baum.themen,
    beiNachricht: (t, s, r) => { gesehen.push([t, r]); baum.nachricht(t, s, r, Date.now()); } });
  try {
    await bis(() => gesehen.filter(([t]) => t === 'evcc/updated').length >= 3);
    assert.deepEqual(baum.zustand(), { ...mittag, interval: 10 });
    assert.ok(Date.now() - baum.zeit() < 1000);
    assert.equal(baum.status(), 'online');
    assert.ok(gesehen.some(([t, r]) => t === 'evcc/loadpoints/1/title' && r === true));
    assert.ok(gesehen.some(([t, r]) => t === 'evcc/site/pvPower' && r === false));
  } finally { h.ende(); await b.stopp(); }
});

test('Nachbildung: Sammler mit mqtt gegen den Broker, Broker weg und wieder da', async () => {
  const b = await starteBroker({ taktMs: 150 });
  const port = b.port;
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const log = [];
  const s = sammler.starte({ E: { mqtt: { host: '127.0.0.1', port }, quellen: { wpapp: q, teslable: q } }, hole, log: (t) => log.push(t), umgebung: {} });
  try {
    await bis(() => s.roh().evcc && s.zeiten().evcc && s.zeiten().wpapp && s.zeiten().teslable);
    assert.equal(s.roh().evcc.pvPower, 6200);
    await b.stopp();
    await bis(() => log.includes('evcc: Broker nicht verbunden'));
    const zeitWeg = s.zeiten().evcc;
    await warte(300);
    assert.equal(s.zeiten().evcc, zeitWeg, 'ohne Broker bleibt die Zeit stehen');
    const b2 = await starteBroker({ port, taktMs: 150 });
    try {
      await bis(() => log.includes('evcc: Broker wieder verbunden') && s.zeiten().evcc > zeitWeg, 5000);
    } finally { s.stopp(); await b2.stopp(); }
  } finally { s.stopp(); web.close(); }
  assert.ok(!/127\.0\.0\.1|FEHLER/.test(log.join('\n')));
});

test('Nachbildung: Wetterdienst unter /v1/forecast (nur mit VORLAGEN=1 von 127.0.0.1) und Verlauf von evcc unter /api/history/flow', async () => {
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const ordner = path.join(__dirname, 'tmp', 'nachbildung_wetter');
  fs.mkdirSync(ordner, { recursive: true });
  const E = { mqtt: { host: '127.0.0.1', port: 9 }, quellen: { evcc: q, wpapp: q, teslable: q }, daten: { ordner } };
  const log = [];
  const s = sammler.starte({ E, hole, log: (t) => log.push(t), verbinde: () => ({ ende() {} }), umgebung: { WETTER_ADRESSE: `${q}/v1/forecast?latitude=0&longitude=0`, VORLAGEN: '1' } });
  const ohne = sammler.starte({ E: { ...E, daten: { ordner: path.join(ordner, 'nicht') } }, hole, log: (t) => log.push(t), verbinde: () => ({ ende() {} }), umgebung: { WETTER_ADRESSE: `${q}/v1/forecast` } });
  try {
    await bis(() => s.roh().wetterdienst);
    assert.equal(s.roh().wetterdienst.daten.tage.length, 7);
    // Verlauf von evcc ebenfalls aus der Nachbildung (quellen.evcc neben mqtt)
    await bis(() => s.roh().verlauf.heute);
    assert.equal(s.roh().verlauf.heute.autarkie, Math.round((1 - 3.7 / 17.9) * 10000) / 10000);
    assert.ok(fs.existsSync(path.join(ordner, 'wetterdienst.json')));
    assert.equal(ohne.roh().wetterdienst, null);
    assert.ok(log.includes('Wetterdienst: Adresse nicht erlaubt'));
    assert.ok(!/127\.0\.0\.1/.test(log.join('\n')));
  } finally {
    s.stopp(); ohne.stopp(); web.close();
    for (const n of fs.readdirSync(ordner)) fs.unlinkSync(path.join(ordner, n));
    fs.rmdirSync(ordner);
  }
});

test('Nachbildung: Broker spielt auch die Themen der Wärmepumpe ab; der Sammler speichert nur die genannten', async () => {
  const b = await starteBroker({ taktMs: 150 });
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const s = sammler.starte({ E: { mqtt: { host: '127.0.0.1', port: b.port }, quellen: { wpapp: q, teslable: q } }, hole, log: () => {}, umgebung: {} });
  try {
    await bis(() => s.roh().wp && s.roh().wp.cop !== null && s.zeiten().wp);
    const w = s.roh().wp;
    assert.equal(w.Main_Outlet_Temp, 34.5);
    assert.equal(w.Compressor_Freq, 38);
    assert.equal(w.cop, 3.8);
    assert.ok(!('Water_Pressure' in w), 'nicht genannte Themen werden nicht gespeichert');
    const t0 = s.zeiten().wp;
    await bis(() => s.zeiten().wp > t0, 2000);
  } finally { s.stopp(); await b.stopp(); web.close(); }
});

test('Nachbildung: Zellspannungen über eine zweite Verbindung; nur die drei Themen, nie ein PUBLISH an den Broker', async () => {
  const b = await starteBroker({ taktMs: 150 });
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const log = [];
  const s = sammler.starte({ E: { mqtt: { host: '127.0.0.1', port: b.port }, venus: { host: '127.0.0.1', port: b.port, akku: 512 }, quellen: { wpapp: q, teslable: q } },
    hole, log: (t) => log.push(t), umgebung: {} });
  try {
    await bis(() => s.roh().venus && s.roh().venus.spannung_v !== null && s.roh().venus.zelle_max_v !== null && s.roh().venus.zelle_min_v !== null);
    assert.deepEqual(s.roh().venus, { zelle_min_v: 3.312, zelle_max_v: 3.341, spannung_v: 53.14 }, 'Instanz 513 und Soc zählen nicht');
    const t0 = s.zeiten().venus;
    await bis(() => s.zeiten().venus > t0, 2000);
    assert.equal(b.verbindungen(), 2);
    const e = b.empfangen();
    assert.equal(e[3] || 0, 0, 'kein PUBLISH, also auch kein Wachhalte-Befehl');
    assert.equal(e[8], 2, 'je Verbindung ein SUBSCRIBE');
    assert.ok(!JSON.stringify(s.roh()).includes('c0ffee'));
  } finally { s.stopp(); await b.stopp(); web.close(); }
  assert.ok(!/127\.0\.0\.1|c0ffee|FEHLER/.test(log.join('\n')));
});

// ---------- Schalten (Zweig schalten): der ganze Weg POST → Sammler → Venus-Verbindung → Broker → N/… → Stand
test('Nachbildung: keepalive bringt die Schalter, POST /api/schalte geht nur über die Venus-Verbindung und kommt als N/… zurück', async () => {
  const server = require('../src/server.js');
  const stand = require('../src/stand.js');
  const http = require('node:http');
  const b = await starteBroker({ taktMs: 150 });
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const log = [];
  const E = {
    mqtt: { host: '127.0.0.1', port: b.port }, venus: { host: '127.0.0.1', port: b.port, akku: 512 }, quellen: { wpapp: q, teslable: q },
    schalter: [
      { name: 'Klingel', instanz: 103, art: 'schalter', symbol: 'klingel' },
      { name: 'Kindersicherung', instanz: 104, art: 'schalter', symbol: 'schloss' },
      { name: 'Kinderzimmer Boost', instanz: 101, art: 'taster', symbol: 'boost' },
      { name: 'Kinderzimmer', instanz: 100, art: 'temperatur', min: 20, max: 24, schritt: 0.5, symbol: 'temperatur' },
    ],
  };
  const s = sammler.starte({ E, hole, log: (t) => log.push(t), umgebung: {} });
  const srv = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E }), tick: s.tick,
    seitenOrdner: __dirname, schalte: s.schalte });
  const post = (k) => new Promise((ok, nein) => {
    const req = http.request({ host: '127.0.0.1', port: srv.port, method: 'POST', path: '/api/schalte', agent: false,
      headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${srv.port}` } }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); });
    req.on('error', nein); req.end(JSON.stringify(k));
  });
  const liste = () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E }).schalter;
  try {
    await bis(() => liste().every((x) => !x.alt) && liste()[0].an === true && liste()[3].wert === 21.5);
    assert.deepEqual(liste().map((x) => [x.name, x.an, x.wert]), [['Klingel', true, null], ['Kindersicherung', false, null], ['Kinderzimmer Boost', null, null], ['Kinderzimmer', null, 21.5]]);
    assert.equal(await post({ name: 'Klingel', wert: 0 }), 200);
    await bis(() => liste()[0].an === false);
    assert.equal(await post({ name: 'Kinderzimmer', wert: 23 }), 200);
    await bis(() => liste()[3].wert === 23);
    assert.equal(await post({ name: 'Kinderzimmer Boost', wert: 'druck' }), 200);
    await bis(() => b.veroeffentlicht().filter((p) => p.thema.endsWith('/switch/101/SwitchableOutput/output_1/State')).length === 2);
    assert.equal(await post({ name: 'Kinderzimmer', wert: 30 }), 400);
    const pub = b.veroeffentlicht();
    // alles von der Verbindung zur Venus (Abo auf Serial), nichts von der Verbindung für evcc und die Wärmepumpe
    assert.ok(pub.every((p) => p.filter.includes('N/+/system/0/Serial') && !p.filter.includes('evcc/updated')));
    assert.ok(pub.every((p) => p.flags === 0), 'QoS 0 ohne retain');
    const ohneK = pub.map((p) => [p.thema.replace('c0ffee000000', 'K'), p.text]);
    assert.deepEqual(ohneK[0], ['R/K/keepalive', '']);
    assert.deepEqual(ohneK.filter(([t]) => t.startsWith('W/')), [
      ['W/K/switch/103/SwitchableOutput/output_1/State', '{"value":0}'],
      ['W/K/switch/100/SwitchableOutput/output_1/Dimming', '{"value":23}'],
      ['W/K/switch/101/SwitchableOutput/output_1/State', '{"value":1}'],
      ['W/K/switch/101/SwitchableOutput/output_1/State', '{"value":0}'],
    ]);
    assert.ok(ohneK.every(([t, x]) => t.startsWith('W/') || (t === 'R/K/keepalive' && (x === '' || x === '{"keepalive-options":["suppress-republish"]}'))));
    assert.ok(!JSON.stringify(liste()).includes('c0ffee'));
  } finally { s.stopp(); await srv.stopp(); await b.stopp(); web.close(); }
  assert.ok(!/127\.0\.0\.1|c0ffee|FEHLER/.test(log.join('\n')));
  assert.deepEqual(log.filter((z) => z.startsWith('Schalten')), ['Schalten: Klingel → aus', 'Schalten: Kinderzimmer → 23 °C', 'Schalten: Kinderzimmer Boost → gedrückt']);
});

// ---------- PV nach Modulfeldern (Zweig pvfelder): über die Verbindung zur Venus, nur abonniert, nie ein PUBLISH unter solar/
test('Nachbildung: PV-Felder über die Verbindung zur Venus (Venus-Themen und OpenDTU unter solar/), Stand ohne Seriennummern, nichts unter solar/ gesendet', async () => {
  const stand = require('../src/stand.js');
  const pvKonf = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'pv_felder.json'), 'utf8'));
  const b = await starteBroker({ taktMs: 150 });
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const log = [];
  const E = {
    mqtt: { host: '127.0.0.1', port: b.port }, venus: { host: '127.0.0.1', port: b.port, akku: 512 }, quellen: { wpapp: q, teslable: q },
    schalter: [{ name: 'Klingel', instanz: 103, art: 'schalter', symbol: 'klingel' }],
    pv_felder: pvKonf,
  };
  const s = sammler.starte({ E, hole, log: (t) => log.push(t), umgebung: {} });
  const felder = () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E }).detail.pv.felder;
  try {
    await bis(() => felder().werte.every((w) => !w.alt), 5000);
    const f = felder();
    assert.deepEqual(f.werte.map((w) => w.w), [3640, 520, 1690, 260, 470, 85, 980, 1240]);
    assert.equal(f.summe_w, 8885);
    assert.deepEqual(f.werte.map((w) => w.heute_kwh), [null, 1.3, 3.8, 0.6, 1, 0.3, 2.3, 2.8], 'Wechselrichter ohne Tageszähler: kein Tagesbeginn');
    const pub = b.veroeffentlicht();
    assert.ok(pub.length > 0, 'keepalive ging hinaus');
    assert.ok(pub.every((p) => !p.thema.startsWith('solar')), 'nie etwas unter solar/');
    assert.ok(pub.every((p) => /^R\/c0ffee000000\/keepalive$/.test(p.thema)), 'nur der Wachhalte-Befehl');
    const text = JSON.stringify(stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E }));
    assert.doesNotMatch(text, /1000000000\d\d|c0ffee|instanz|seriennummern/);
  } finally { s.stopp(); await b.stopp(); web.close(); }
  assert.ok(!/127\.0\.0\.1|c0ffee|1000000000|FEHLER/.test(log.join('\n')));
});

test('Nachbildung: WP-App mit Anlage und Tageswerten – der Stand bekommt die Felder der Ansicht „Wärmepumpe“', async () => {
  const stand = require('../src/stand.js');
  const web = await starteHttp(0);
  const q = `http://127.0.0.1:${web.address().port}`;
  const s = sammler.starte({ E: { quellen: { wpapp: q } }, hole, log: () => {}, umgebung: {} });
  try {
    await bis(() => s.roh().wpapp && s.roh().wptage);
    const w = stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E: { raeume: {} } }).detail.wp;
    assert.deepEqual([w.soll, w.durchfluss, w.leise, w.heizstab, w.stoerung, w.lauf_min, w.starts_heute, w.arbeitszahl_heute], [32, 15.9, false, false, null, 125, 22, 2.91]);
  } finally { s.stopp(); web.close(); }
});
