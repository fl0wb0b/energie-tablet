'use strict';
// Nachbildung der Quellen für Probeläufe und Tests: node quellen_nachbildung.js <http-port> [<mqtt-port>]
// Hört nur auf 127.0.0.1. HTTP liefert die Vorlagen aus test/vorlagen (evcc, WP-App, TeslaBtle).
// Mit <mqtt-port> läuft dazu ein kleiner MQTT-Broker (nur für Proben und Tests; er sendet als Server PUBLISH):
// er spielt test/vorlagen/evcc_mqtt.json, wp_mqtt.json (Wärmepumpe, erdacht) und venus_mqtt.json (Zellspannungen der
// Victron-Anlage, erdachte Kennung) ab, sobald abonniert wird, schickt danach im Takt die Momentwerte erneut und zählt
// <wurzel>/updated (Unix-Sekunden) weiter. Derselbe Broker dient für die NAS und die Anlage (zweite Verbindung).
// empfangen() zählt die Pakete der Klienten je Art (3 = PUBLISH: ein Klient, der nur liest, sendet keines).
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

const V = path.join(__dirname, '..', 'test', 'vorlagen');
const WEGE = {
  '/api/state': 'evcc_mittag.json',
  '/api/v1/zustand': 'wpapp.json',
  '/api/proxy/1/status': 'teslable_status.json',
};

function starteHttp(port) {
  const srv = http.createServer((req, res) => {
    const weg = (req.url || '').split('?')[0];
    const name = Object.prototype.hasOwnProperty.call(WEGE, weg) ? WEGE[weg] : null;
    if (!name) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(fs.readFileSync(path.join(V, name)));
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// ---------- MQTT (3.1.1, nur was der Klient braucht)
const laenge = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return Buffer.from(o); };
const kette = (s) => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
const paket = (kopf, rumpf) => Buffer.concat([Buffer.from([kopf]), laenge(rumpf.length), rumpf]);
const publish = (thema, text, retain) => paket(0x30 | (retain ? 1 : 0), Buffer.concat([kette(thema), Buffer.from(String(text), 'utf8')]));

// Passt das Thema auf den Filter (mit + und #)?
function passt(filter, thema) {
  const f = filter.split('/');
  const t = thema.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}

// starteBroker({port, vorlage, wp, venus, taktMs, wurzel}) → Promise<{port, stopp(), verbindungen(), empfangen()}>
function starteBroker({ port = 0, vorlage = path.join(V, 'evcc_mqtt.json'), wp = path.join(V, 'wp_mqtt.json'), venus = path.join(V, 'venus_mqtt.json'),
  taktMs = 10000, wurzel = 'evcc' } = {}) {
  const lies = (p) => (p ? JSON.parse(fs.readFileSync(p, 'utf8')) : []);
  const themen = [...lies(vorlage), ...lies(wp), ...lies(venus)];
  const arten = {};
  const klienten = new Set();
  let anzahl = 0;
  const updated = () => [`${wurzel}/updated`, String(Math.floor(Date.now() / 1000)), false];

  const srv = net.createServer((sock) => {
    anzahl++;
    const k = { sock, filter: [] };
    klienten.add(k);
    let puffer = Buffer.alloc(0);
    const sende = (thema, text, retain) => { if (k.filter.some((f) => passt(f, thema))) sock.write(publish(thema, text, retain)); };
    sock.on('data', (d) => {
      puffer = Buffer.concat([puffer, d]);
      for (;;) {
        if (puffer.length < 2) return;
        let len = 0; let mul = 1; let i = 1; let b;
        do { if (i >= puffer.length) return; b = puffer[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128 && i < 5);
        if (puffer.length < i + len) return;
        const typ = puffer[0] >> 4;
        arten[typ] = (arten[typ] || 0) + 1;
        const rumpf = puffer.subarray(i, i + len);
        puffer = puffer.subarray(i + len);
        if (typ === 1) sock.write(Buffer.from([0x20, 2, 0, 0]));
        else if (typ === 8) {
          const id = rumpf.readUInt16BE(0);
          const neu = [];
          for (let j = 2; j < rumpf.length;) { const n = rumpf.readUInt16BE(j); neu.push(rumpf.subarray(j + 2, j + 2 + n).toString('utf8')); j += 3 + n; }
          k.filter.push(...neu);
          sock.write(paket(0x90, Buffer.concat([Buffer.from([id >> 8, id & 255]), Buffer.alloc(neu.length, 0)])));
          for (const t of themen) sende(t.topic, t.payload, t.retain);
          sende(...updated());
        } else if (typ === 12) sock.write(Buffer.from([0xd0, 0]));
        else if (typ === 14) { sock.end(); return; }
      }
    });
    sock.on('error', () => {});
    sock.on('close', () => klienten.delete(k));
  });

  const takt = setInterval(() => {
    for (const k of klienten) {
      const sende = (thema, text) => { if (k.filter.some((f) => passt(f, thema))) k.sock.write(publish(thema, text, false)); };
      for (const t of themen) if (!t.retain) sende(t.topic, t.payload);
      sende(updated()[0], updated()[1]);
    }
  }, taktMs);

  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({
    port: srv.address().port,
    verbindungen: () => anzahl,
    empfangen: () => ({ ...arten }),
    stopp: () => new Promise((fertig) => {
      clearInterval(takt);
      for (const k of klienten) k.sock.destroy();
      srv.close(() => fertig());
    }),
  })));
}

if (require.main === module) {
  const port = Number(process.argv[2]);
  const mqttPort = process.argv[3] === undefined ? null : Number(process.argv[3]);
  const gut = (p) => Number.isInteger(p) && p >= 0 && p <= 65535;
  if (!gut(port) || (mqttPort !== null && !gut(mqttPort))) {
    console.log('Aufruf: node quellen_nachbildung.js <http-port> [<mqtt-port>]');
    process.exit(1);
  }
  starteHttp(port);
  if (mqttPort !== null) starteBroker({ port: mqttPort });
}

module.exports = { starteBroker, starteHttp, passt };
