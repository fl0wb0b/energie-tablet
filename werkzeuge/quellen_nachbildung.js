'use strict';
// Nachbildung der Quellen für Probeläufe und Tests: node quellen_nachbildung.js <http-port> [<mqtt-port> [<geraete-port>]]
// Hört nur auf 127.0.0.1. HTTP liefert die Vorlagen aus test/vorlagen (evcc mit Verlauf, WP-App, TeslaBtle, Wetterdienst unter /v1/forecast)
// und unter /abfall.ics den erdachten Abfallkalender (abfall_beispiel.ics; für lokale Läufe
// ABFALL_ADRESSE=http://127.0.0.1:<port>/abfall.ics, nur mit VORLAGEN=1).
// Die WP-App antwortet unter /api/v1/zustand mit wpapp.json samt der erdachten Anlage und Maschine aus wpapp_anlage.json (Zeiten = jetzt)
// (mit starteHttp(port, { wpapp: 'wpapp_eis.json' }) die Vorlage mit dem Feld lueften je Raum)
// und unter /api/v1/tage mit den erdachten Tageswerten aus wpapp_tage.json (Tag = heute).
// Mit <mqtt-port> läuft dazu ein kleiner MQTT-Broker (nur für Proben und Tests; er sendet als Server PUBLISH):
// er spielt test/vorlagen/evcc_mqtt.json, wp_mqtt.json (Wärmepumpe, erdacht) und venus_mqtt.json (Zellspannungen der
// Victron-Anlage, erdachte Kennung) ab, sobald abonniert wird, schickt danach im Takt die Momentwerte erneut und zählt
// <wurzel>/updated (Unix-Sekunden) weiter. Dazu feuchte_mqtt.json: Luftfeuchte der Venus-Fühler 103, 104, 106 (und 105, nicht
// eingetragen), eines Shelly H&T „ht-wohn“ (erdacht) und eines Shelly H&T der ersten Generation (shellies/shelly-ht-wohnzimmer/sensor/humidity mit der nackten Zahl, erdacht). Dazu pv_mqtt.json (mit status/last_update = jetzt): Leistungen je Modulfeld (erdacht, Werte des Entwurfs B4):
// PV-Wechselrichter 32 und Laderegler 0, 1, 277, 279 der Venus (N/…) sowie fünf OpenDTU-Geräte unter solar/<Seriennummer>/…
// (dazu je ein nicht eingetragenes Gerät). Derselbe Broker dient für die NAS und die Anlage (zweite Verbindung).
// Schalter der Anlage (test/vorlagen/venus_schalter.json, erdacht): das gespeicherte N/<K>/system/0/Serial kommt beim
// Abonnieren; die Themen der Schalter erst nach R/<K>/keepalive mit leerer Nutzlast (wie die Venus; mit
// suppress-republish nicht). W/<K>/switch/… spiegelt er als N/<K>/switch/… zurück und merkt sich den Wert.
// empfangen() zählt die Pakete der Klienten je Art (3 = PUBLISH: ein Klient, der nur liest, sendet keines);
// veroeffentlicht() listet jedes empfangene PUBLISH mit den Abos der sendenden Verbindung.
// Wallbox (mit starteHttp(port, {evcc: true}), so auch beim Aufruf von der Befehlszeile): /api/state bekommt je Ladepunkt
// einen erdachten Lademodus (EV Charger smart, Garage off, die Wärmepumpen pv) und bei BWWP und Panasonic Leisha
// chargerFeatureHeating; POST /api/loadpoints/<n>/mode/<modus> und …/limitsoc/<prozent> nimmt sie an (nur was
// src/evccsteuern.js erlaubt, sonst 404), merkt sich den Wert, spiegelt ihn in /api/state und über den Broker
// (evcc/loadpoints/<n>/mode bzw. …/limitSoc und effectiveLimitSoc); befehle() listet die angenommenen POST.
// Geräte (starteGeraete, mit <geraete-port>; der Dienst nimmt ihn nur mit VORLAGEN=1 als GERAETE_PORT für Geräte auf
// 127.0.0.1): EIN Server bildet alle drei Arten zugleich nach, erdacht: HomeKit-Firmware (GET /rpc/Shelly.GetInfoExt mit
// Schaltern id 1 bis 8 und einem Taster-Eingang id 0; POST /rpc/Shelly.SetState nur in genau der erlaubten Form), RGBW2
// (GET /status, GET /color/0?turn=on|off[&gain=n]) und Tasmota (GET /cm?cmnd=Status%208, GET /cm?cmnd=Power; nur lesend).
// Alles andere 404 bzw. 400. befehle() listet die angenommenen Befehle.
// Türklingel (zweiter Zweig klingel; mit <klingel-port> <go2rtc-port> <fully-port>, alle erdacht):
//   starteKlingel: Reolink-Schnittstelle POST /cgi-bin/api.cgi?cmd=Login|GetEvents|Logout (Zugang beliebig außer leer, Token „probe<n>“);
//     visitor.alarm_state steht alle klingelnAlleMs (Vorgabe 45 s) für 3 s auf 1, klingle() löst sofort aus. anfragen() listet Befehle.
//   starteGo2rtc: nur der WebSocket-Weg /api/ws?src=klingel; auf {"type":"mse"} antwortet er mit {"type":"mse","value":"video/mp4; …"} und
//     schickt danach alle 500 ms einen binären Rahmen mit Testdaten (kein echtes Video). Alles andere 404. anfragen() listet die Köpfe.
//   starteFully: nur GET /?cmd=screenOn bzw. /?cmd=stopScreensaver &type=json&password=<irgendwas> → {"status":"OK"}; befehle() listet sie (ohne Passwort).
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { erlaubt: evccErlaubt } = require('../src/evccsteuern.js');

const V = path.join(__dirname, '..', 'test', 'vorlagen');
const WEGE = {
  '/api/state': 'evcc_mittag.json',
  '/api/v1/zustand': 'wpapp.json',
  '/api/proxy/1/status': 'teslable_status.json',
  '/v1/forecast': 'openmeteo.json', // Wetterdienst (erdacht); nur mit VORLAGEN=1 darf der Dienst http://127.0.0.1 dafür nehmen
  '/api/history/flow': 'evcc_verlauf.json', // Verlauf von evcc (erdacht), für jeden Zeitraum dieselbe Antwort
};

// Wetterdienst: die Vorlage beginnt an ihrem Tag; alle Zeiten werden um ganze Tage auf heute (Ortszeit) verschoben
const zwei = (n) => String(n).padStart(2, '0');
function aufHeute(text) {
  const om = JSON.parse(text);
  const erster = om.hourly && om.hourly.time && om.hourly.time[0];
  if (typeof erster !== 'string') return text;
  const [j, m, t] = erster.slice(0, 10).split('-').map(Number);
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const tage = Math.round((heute.getTime() - new Date(j, m - 1, t).getTime()) / 86400000);
  const schiebe = (z) => {
    if (typeof z !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(z)) return z;
    const d = new Date(Number(z.slice(0, 4)), Number(z.slice(5, 7)) - 1, Number(z.slice(8, 10)) + tage);
    return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}${z.slice(10)}`;
  };
  for (const b of ['hourly', 'daily']) for (const k of ['time', 'sunrise', 'sunset']) if (om[b] && Array.isArray(om[b][k])) om[b][k] = om[b][k].map(schiebe);
  if (om.current) {
    const d = new Date(); d.setMinutes(Math.floor(d.getMinutes() / 15) * 15, 0, 0);
    om.current.time = `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}T${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  }
  return JSON.stringify(om);
}

// WP-App: Zustand mit Anlage und Maschine (Zeiten jetzt), Tageswerte des heutigen Tages
function wpappZustand(vorlage = 'wpapp.json') {
  const z = JSON.parse(fs.readFileSync(path.join(V, vorlage), 'utf8'));
  const { anlage, maschine } = JSON.parse(fs.readFileSync(path.join(V, 'wpapp_anlage.json'), 'utf8'));
  const t = Date.now() - 20000;
  for (const k of Object.keys(anlage)) anlage[k].t = t;
  return JSON.stringify({ ...z, anlage, maschine: { ...maschine, t } });
}
function wpappTage() {
  const d = new Date();
  const heute = `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
  return fs.readFileSync(path.join(V, 'wpapp_tage.json'), 'utf8').replace(/\$heute/g, heute);
}

// Erdachte Lademodi und Kennzeichen der Heizgeräte je Ladepunkt (Nummer ab 1 wie in evcc_mittag.json)
const LADEPUNKTE_START = { 1: { mode: 'smart', chargerFeatureHeating: false }, 2: { mode: 'pv', chargerFeatureHeating: true }, 3: { mode: 'pv', chargerFeatureHeating: true }, 4: { mode: 'off', chargerFeatureHeating: false } };
function evccLage() {
  const lage = {};
  for (const [n, x] of Object.entries(LADEPUNKTE_START)) lage[n] = { ...x };
  return lage;
}
// Themen für den Broker aus der Lage (gespeichert, wie evcc)
const evccThemen = (lage) => Object.entries(lage).flatMap(([n, x]) => Object.entries(x).map(([k, v]) => ({ topic: `evcc/loadpoints/${n}/${k}`, payload: String(v), retain: true })));

function starteHttp(port, { evcc = false, beiBefehl, wpapp = 'wpapp.json' } = {}) {
  const lage = evcc ? evccLage() : null;
  const befehle = [];
  const srv = http.createServer((req, res) => {
    const weg = (req.url || '').split('?')[0];
    if (req.method === 'POST') {
      req.resume();
      const url = req.url || '';
      if (!lage || !evccErlaubt('POST', url)) { res.writeHead(404); return res.end(); }
      const t = url.split('/');
      const n = t[3];
      if (!lage[n]) { res.writeHead(404); return res.end(); }
      befehle.push(url);
      const neu = t[4] === 'mode' ? { mode: t[5] } : { limitSoc: Number(t[5]), effectiveLimitSoc: Number(t[5]) };
      Object.assign(lage[n], neu);
      if (typeof beiBefehl === 'function') beiBefehl(n, neu);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ result: t[5] }));
    }
    if (weg === '/api/state' && lage) {
      const a = JSON.parse(fs.readFileSync(path.join(V, WEGE[weg]), 'utf8'));
      const z = a.result || a;
      (z.loadpoints || []).forEach((lp, i) => { if (lage[i + 1]) Object.assign(lp, lage[i + 1]); });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(a));
    }
    if (weg === '/api/v1/zustand' || weg === '/api/v1/tage') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(weg === '/api/v1/zustand' ? wpappZustand(wpapp) : wpappTage());
    }
    if (weg === '/abfall.ics') {
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(V, 'abfall_beispiel.ics')));
    }
    const name = Object.prototype.hasOwnProperty.call(WEGE, weg) ? WEGE[weg] : null;
    if (!name) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    const inhalt = fs.readFileSync(path.join(V, name));
    res.end(weg === '/v1/forecast' ? aufHeute(inhalt.toString('utf8')) : inhalt);
  });
  srv.befehle = () => [...befehle];
  srv.evccThemen = () => (lage ? evccThemen(lage) : []);
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// ---------- MQTT (3.1.1, nur was der Klient braucht)
const laenge = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return Buffer.from(o); };
const kette = (s) => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
const paket = (kopf, rumpf) => Buffer.concat([Buffer.from([kopf]), laenge(rumpf.length), rumpf]);
// Nutzlast „$jetzt_s“ ist die aktuelle Unix-Zeit in Sekunden (status/last_update der OpenDTU-Geräte), sonst unverändert
const nutzlast = (text) => (text === '$jetzt_s' ? String(Math.floor(Date.now() / 1000)) : String(text));
const publish = (thema, text, retain) => paket(0x30 | (retain ? 1 : 0), Buffer.concat([kette(thema), Buffer.from(nutzlast(text), 'utf8')]));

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

// starteBroker({port, vorlage, wp, venus, schalter, feuchte, pv, taktMs, wurzel}) → Promise<{port, stopp(), verbindungen(), empfangen(), veroeffentlicht()}>
function starteBroker({ port = 0, vorlage = path.join(V, 'evcc_mqtt.json'), wp = path.join(V, 'wp_mqtt.json'), venus = path.join(V, 'venus_mqtt.json'),
  schalter = path.join(V, 'venus_schalter.json'), feuchte = path.join(V, 'feuchte_mqtt.json'), pv = path.join(V, 'pv_mqtt.json'), taktMs = 10000, wurzel = 'evcc', zusatz = [] } = {}) {
  const lies = (p) => (p ? JSON.parse(fs.readFileSync(p, 'utf8')) : []);
  const sch = lies(schalter);
  // gespeicherte Themen der Schalter (Serial) kommen beim Abonnieren, die übrigen nur nach keepalive
  const themen = [...lies(vorlage), ...lies(wp), ...lies(venus), ...sch.filter((t) => t.retain), ...lies(feuchte), ...lies(pv), ...zusatz];
  const schaltStand = new Map(sch.filter((t) => !t.retain).map((t) => [t.topic, t.payload]));
  const serial = sch.find((t) => /^N\/[^/]+\/system\/0\/Serial$/.test(t.topic));
  const kennung = serial ? serial.topic.split('/')[1] : null;
  const gesendet = [];
  const arten = {};
  const klienten = new Set();
  let anzahl = 0;
  const updated = () => [`${wurzel}/updated`, String(Math.floor(Date.now() / 1000)), false];

  // an alle Klienten mit passendem Abo (wie ein Broker)
  const anAlle = (thema, text) => { for (const k of klienten) if (k.filter.some((f) => passt(f, thema))) k.sock.write(publish(thema, text, false)); };
  function beiPublish(k, rumpf, flags) {
    const n = rumpf.readUInt16BE(0);
    const thema = rumpf.subarray(2, 2 + n).toString('utf8');
    const qos = (flags >> 1) & 3;
    const text = rumpf.subarray(2 + n + (qos ? 2 : 0)).toString('utf8');
    gesendet.push({ thema, text, flags, filter: [...k.filter] });
    if (!kennung) return;
    if (thema === `R/${kennung}/keepalive`) {
      if (text === '') for (const [t, x] of schaltStand) anAlle(t, x);
      return;
    }
    const t = thema.split('/');
    if (t[0] === 'W' && t[1] === kennung && t[2] === 'switch') {
      const nThema = ['N', ...t.slice(1)].join('/');
      schaltStand.set(nThema, text);
      anAlle(nThema, text);
    }
  }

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
        const flags = puffer[0] & 15;
        arten[typ] = (arten[typ] || 0) + 1;
        const rumpf = puffer.subarray(i, i + len);
        puffer = puffer.subarray(i + len);
        if (typ === 1) sock.write(Buffer.from([0x20, 2, 0, 0]));
        else if (typ === 3) beiPublish(k, rumpf, flags);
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
    veroeffentlicht: () => gesendet.map((g) => ({ ...g, filter: [...g.filter] })),
    // ein Thema als Broker selbst veröffentlichen (gespeichert: neue Abonnenten bekommen es auch)
    veroeffentliche: (thema, text) => {
      const alt = themen.findIndex((t) => t.topic === thema);
      if (alt >= 0) themen.splice(alt, 1);
      themen.push({ topic: thema, payload: String(text), retain: true });
      anAlle(thema, String(text));
    },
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
  const geraetePort = process.argv[4] === undefined ? null : Number(process.argv[4]);
  const klingelPorts = process.argv.slice(5, 8).map(Number);
  const gut = (p) => Number.isInteger(p) && p >= 0 && p <= 65535;
  if (!gut(port) || (mqttPort !== null && !gut(mqttPort)) || (geraetePort !== null && !gut(geraetePort)) || !klingelPorts.every(gut)) {
    console.log('Aufruf: node quellen_nachbildung.js <http-port> [<mqtt-port> [<geraete-port> [<klingel-port> <go2rtc-port> <fully-port>]]]');
    process.exit(1);
  }
  let broker = null;
  const beiBefehl = (n, neu) => { if (broker) for (const [k, v] of Object.entries(neu)) broker.veroeffentliche(`evcc/loadpoints/${n}/${k}`, v); };
  starteHttp(port, { evcc: true, beiBefehl }).then((web) => {
    if (mqttPort !== null) starteBroker({ port: mqttPort, zusatz: web.evccThemen() }).then((b) => { broker = b; });
  });
  if (geraetePort !== null) starteGeraete(geraetePort);
  if (klingelPorts.length === 3) {
    starteKlingel(klingelPorts[0]);
    starteGo2rtc(klingelPorts[1]);
    starteFully(klingelPorts[2]);
  }
}

// ---------- Türklingel (erdacht): Reolink-Schnittstelle mit Login, GetEvents, Logout
function starteKlingel(port = 0, { klingelnAlleMs = 45000 } = {}) {
  const anfragen = [];
  const gueltig = new Set();
  let nr = 0;
  let klingeltBis = 0;
  const takt = klingelnAlleMs > 0 ? setInterval(() => { klingeltBis = Date.now() + 3000; }, klingelnAlleMs) : null;
  const json = (res, o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const srv = http.createServer((req, res) => {
    let rumpf = '';
    req.on('data', (d) => { if (rumpf.length < 4096) rumpf += d; });
    req.on('end', () => {
      const u = new URL(req.url || '/', 'http://x');
      const cmd = u.searchParams.get('cmd');
      if (req.method !== 'POST' || u.pathname !== '/cgi-bin/api.cgi') { res.writeHead(404); res.end(); return; }
      anfragen.push(cmd);
      if (cmd === 'Login') {
        let o = null;
        try { o = JSON.parse(rumpf)[0].param.User; } catch { o = null; }
        if (!o || !o.userName || !o.password) return json(res, [{ cmd, code: 1, error: { detail: 'login failed', rspCode: -7 } }]);
        const tk = `probe${++nr}`;
        gueltig.add(tk);
        return json(res, [{ cmd, code: 0, value: { Token: { leaseTime: 3600, name: tk } } }]);
      }
      if (!gueltig.has(u.searchParams.get('token'))) return json(res, [{ cmd, code: 1, error: { detail: 'please login first', rspCode: -6 } }]);
      if (cmd === 'GetEvents') return json(res, [{ cmd, code: 0, value: { channel: 0, md: { alarm_state: 0, support: 1 }, visitor: { alarm_state: Date.now() < klingeltBis ? 1 : 0, support: 1 } } }]);
      if (cmd === 'Logout') { gueltig.delete(u.searchParams.get('token')); return json(res, [{ cmd, code: 0, value: { rspCode: 200 } }]); }
      res.writeHead(400); res.end();
    });
  });
  srv.anfragen = () => [...anfragen];
  srv.klingle = () => { klingeltBis = Date.now() + 3000; };
  srv.on('close', () => clearInterval(takt));
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// ---------- go2rtc (erdacht): nur WebSocket /api/ws?src=klingel
function starteGo2rtc(port = 0) {
  const anfragen = [];
  const srv = http.createServer((req, res) => { anfragen.push(`${req.method} ${req.url}`); res.writeHead(404); res.end(); });
  srv.on('upgrade', (req, sock) => {
    anfragen.push(`${req.method} ${req.url} (WebSocket)`);
    sock.on('error', () => {});
    const key = req.headers['sec-websocket-key'];
    if (req.url !== '/api/ws?src=klingel' || typeof key !== 'string') { sock.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n'); return; }
    const acc = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
    let takt = null;
    const rahmen = (op, d) => Buffer.concat([Buffer.from([0x80 | op, d.length]), d]);
    sock.on('data', (d) => {
      // erster Textrahmen des Tablets (maskiert, kurz): Antwort mse, dann Testdaten
      if (takt || d.length < 6 || (d[0] & 0x0f) !== 1) return;
      sock.write(rahmen(1, Buffer.from('{"type":"mse","value":"video/mp4; codecs=\\"avc1.640029\\""}')));
      takt = setInterval(() => sock.write(rahmen(2, Buffer.from('TESTDATEN'))), 500);
    });
    sock.on('close', () => clearInterval(takt));
  });
  srv.anfragen = () => [...anfragen];
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// ---------- Fully Kiosk (erdacht): nur screenOn und stopScreensaver
function starteFully(port = 0) {
  const befehle = [];
  const srv = http.createServer((req, res) => {
    const m = /^\/\?cmd=(screenOn|stopScreensaver)&type=json&password=[^&]+$/.exec(req.url || '');
    if (req.method !== 'GET' || !m) { res.writeHead(404); res.end(); return; }
    befehle.push(m[1]);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"status":"OK","statustext":"Switching the screen on"}');
  });
  srv.befehle = () => [...befehle];
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

// ---------- Geräte (erdacht): ein Server für HomeKit-Firmware, RGBW2 und Tasmota
function starteGeraete(port = 0, { schalter = { 1: true, 2: false, 3: true, 4: false, 5: false, 6: true, 7: false, 8: false }, licht = { ison: true, gain: 40 },
  tasmota = { an: true, w: 112, heute: 0.58 } } = {}) {
  const hk = { ...schalter };
  const rgb = { ison: licht.ison, gain: licht.gain, red: 255, green: 180, blue: 90, white: 0, mode: 'color' };
  const ta = { ...tasmota };
  const befehle = [];
  const json = (res, st, o) => { res.writeHead(st, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const srv = http.createServer((req, res) => {
    let rumpf = '';
    req.on('data', (d) => { if (rumpf.length < 1024) rumpf += d; });
    req.on('end', () => {
      const url = req.url || '';
      if (req.method === 'GET' && url === '/rpc/Shelly.GetInfoExt') {
        return json(res, 200, { id: 'erdacht', app: 'Plus1', version: '2.16.0', components: [{ id: 0, type: 3, name: 'Eingang', state: false },
          ...Object.entries(hk).map(([id, st]) => ({ id: Number(id), type: 0, name: `Schalter ${id}`, state: st }))] });
      }
      if (req.method === 'POST' && url === '/rpc/Shelly.SetState') {
        const m = /^\{"id":([0-8]),"type":0,"state":\{"state":(true|false)\}\}$/.exec(rumpf);
        if (!m || !(m[1] in hk)) return json(res, 400, { code: 400 });
        hk[m[1]] = m[2] === 'true';
        befehle.push(`POST ${url} ${rumpf}`);
        return json(res, 200, {});
      }
      if (req.method === 'GET' && url === '/status') return json(res, 200, { lights: [{ ...rgb }], meters: [{ power: rgb.ison ? 4.2 : 0 }] });
      const c = /^\/color\/0\?turn=(on|off)(?:&gain=([0-9]{1,3}))?$/.exec(url);
      if (req.method === 'GET' && c) {
        rgb.ison = c[1] === 'on';
        if (c[2] !== undefined) rgb.gain = Math.max(0, Math.min(100, Number(c[2])));
        befehle.push(`GET ${url}`);
        return json(res, 200, { ...rgb });
      }
      if (req.method === 'GET' && url === '/cm?cmnd=Status%208') return json(res, 200, { StatusSNS: { Time: '2026-11-30T12:00:00', ENERGY: { Total: 812.3, Yesterday: 1.1, Today: ta.heute, Power: ta.an ? ta.w : 0 } } });
      if (req.method === 'GET' && url === '/cm?cmnd=Power') return json(res, 200, { POWER: ta.an ? 'ON' : 'OFF' });
      res.writeHead(404);
      res.end();
    });
  });
  srv.befehle = () => [...befehle];
  srv.setzeTasmota = (x) => Object.assign(ta, x);
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r(srv)));
}

module.exports = { starteBroker, starteHttp, starteGeraete, starteKlingel, starteGo2rtc, starteFully, passt };
