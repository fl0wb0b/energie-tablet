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
