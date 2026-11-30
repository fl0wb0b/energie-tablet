'use strict';
// Durchreichen des Klingel-Videos (die Abschottung von go2rtc): Der Dienst nimmt unter GENAU EINEM Weg eine WebSocket-Verbindung an,
//   GET /klingel/ws   (wörtlich, ohne Anfrageteil, ohne Abwandlung)
// und verbindet sie roh, Sockel an Sockel, mit go2rtc unter ws://<video>/api/ws?src=<strom>. Ziel (IPv4 und Port) und Strom kommen nur aus der
// Konfiguration und werden beim Erstellen geprüft; aus der Anfrage wird nichts in die Zieladresse übernommen. go2rtc bekommt eine fest gebaute
// Anfrage (Host, Upgrade, Connection, Sec-WebSocket-Key des Tablets, Version 13) – keine Kopfzeile des Tablets sonst (kein Origin, Cookie,
// keine Erweiterungen oder Protokolle). Die Antwort von go2rtc wird erst geprüft (101 und die zum Schlüssel passende Annahme), dann bekommt
// das Tablet einen eigenen 101-Handschlag; erst danach fließen Bytes in beide Richtungen. Alles andere von go2rtc (/api/streams mit dem
// Passwort der Klingel, /api/config, /api, Abspielseiten) ist über die App nicht erreichbar: es gibt dafür schlicht keinen Weg.
// Die Richtung Tablet → go2rtc bleibt roh (socket.pipe), weil die Antworten von go2rtc der einzige Rückweg sind und der durch den Riegel
// src/klingelrahmen.js läuft (nur Binärdaten, die eine mse-Nachricht und leere Steuerrahmen kommen zum Tablet, nie ein Fehlertext).
// Angenommen wird nur mit eigener Herkunft (wie POST /api/schalte), nur innerhalb eines Klingel-Fensters (fenster(jetzt).offen) und
// höchstens MAX_VERBINDUNGEN zugleich; jede Verbindung endet spätestens zu fenster(jetzt).ende (Klingeln + dauer_s + 30 s).
const net = require('node:net');
const crypto = require('node:crypto');
const klingelrahmen = require('./klingelrahmen.js');

const WEG = '/klingel/ws';
const MAX_VERBINDUNGEN = 2;
const HANDSCHLAG_MS = 3000; // so lange darf go2rtc für Verbindung und 101 brauchen
const KOPF_MAX = 8192; // Antwortkopf von go2rtc höchstens so groß
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const SCHLUESSEL = /^[A-Za-z0-9+/]{21}[AQgw]==$/; // 16 Byte in Base64, wie RFC 6455 verlangt
const STROM = /^[A-Za-z0-9_-]{1,40}$/;
const OKTETT = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OKTETT}(\\.${OKTETT}){3}$`);
const GRUND = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 429: 'Too Many Requests', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout' };

const annahme = (k) => crypto.createHash('sha1').update(k + GUID).digest('base64');

// Absage auf dem rohen Sockel und schließen
function absage(socket, st) {
  try {
    socket.end(`HTTP/1.1 ${st} ${GRUND[st] || 'Error'}\r\nConnection: close\r\nContent-Length: 0\r\nCache-Control: no-store\r\n\r\n`);
  } catch { /* ignorieren */ }
  const t = setTimeout(() => { try { socket.destroy(); } catch { /* ignorieren */ } }, 1000);
  if (typeof t.unref === 'function') t.unref();
}

// Kopf der Antwort von go2rtc: {status, koepfe (klein geschrieben)} oder null
function leseKopf(text) {
  const zeilen = text.split('\r\n');
  const m = /^HTTP\/1\.1 (\d{3})(?: .*)?$/.exec(zeilen[0]);
  if (!m) return null;
  const koepfe = {};
  for (const z of zeilen.slice(1)) {
    const i = z.indexOf(':');
    if (i <= 0) return null;
    const k = z.slice(0, i).trim().toLowerCase();
    if (k in koepfe) return null; // doppelte Kopfzeilen: nicht eindeutig
    koepfe[k] = z.slice(i + 1).trim();
  }
  return { status: Number(m[1]), koepfe };
}

// erstelle({video: {host, port}, strom, fenster(jetzt) → {offen, ende}, uhr, log, verbinde}) → {upgrade(req, socket, head, herkunftOk), anzahl(), stopp(), zielPfad}
function erstelle({ video, strom, fenster, uhr = Date.now, log, verbinde = (o) => net.connect(o) }) {
  if (!video || typeof video.host !== 'string' || !IPV4.test(video.host) || !Number.isInteger(video.port) || video.port < 1 || video.port > 65535
    || typeof strom !== 'string' || !STROM.test(strom) || typeof fenster !== 'function') {
    throw new Error('Klingel: Video-Ziel ungültig');
  }
  const zielPfad = `/api/ws?src=${strom}`;
  const zielHost = `${video.host}:${video.port}`;
  const melde = (t) => { try { if (typeof log === 'function') log(t); } catch { /* Protokoll darf nie stören */ } };
  const offen = new Set();
  let gestoppt = false;

  function upgrade(req, socket, head, herkunftOk) {
    socket.on('error', () => { /* Verbindungsfehler ignorieren */ });
    if (gestoppt) return absage(socket, 503);
    if (req.url !== WEG) return absage(socket, 404);
    if (req.method !== 'GET') return absage(socket, 405);
    if (herkunftOk !== true) return absage(socket, 403);
    const h = req.headers;
    const key = typeof h['sec-websocket-key'] === 'string' ? h['sec-websocket-key'] : '';
    if (String(h.upgrade || '').toLowerCase() !== 'websocket' || !/(^|,)\s*upgrade\s*(,|$)/i.test(String(h.connection || ''))
      || h['sec-websocket-version'] !== '13' || !SCHLUESSEL.test(key)) return absage(socket, 400);
    let f = null;
    try { f = fenster(uhr()); } catch { f = null; }
    const jetzt = uhr();
    if (!f || f.offen !== true || typeof f.ende !== 'number' || !(f.ende > jetzt)) return absage(socket, 403);
    if (offen.size >= MAX_VERBINDUNGEN) return absage(socket, 429);

    socket.pause(); // nichts vom Tablet lesen, bevor go2rtc den Handschlag bestätigt hat
    const v = { fertig: false, oben: null, timer: null, frist: null, ende: null };
    offen.add(v);
    let durch = false;
    const ende = () => {
      if (v.fertig) return;
      v.fertig = true;
      clearTimeout(v.timer);
      clearTimeout(v.frist);
      offen.delete(v);
      try { socket.destroy(); } catch { /* ignorieren */ }
      if (v.oben) { try { v.oben.destroy(); } catch { /* ignorieren */ } }
    };
    v.ende = ende;
    const scheitert = (st) => { if (v.fertig) return; if (!durch) absage(socket, st); ende(); };
    v.timer = setTimeout(ende, f.ende - jetzt);
    socket.on('close', ende);

    let oben;
    try { oben = verbinde({ host: video.host, port: video.port }); } catch { return scheitert(502); }
    v.oben = oben;
    v.frist = setTimeout(() => { if (!durch) scheitert(504); }, HANDSCHLAG_MS);
    oben.on('error', () => scheitert(502));
    oben.on('close', () => { if (durch) ende(); else scheitert(502); });
    oben.on('connect', () => {
      oben.write(`GET ${zielPfad} HTTP/1.1\r\nHost: ${zielHost}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
        + `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    let puffer = Buffer.alloc(0);
    const kopfLesen = (d) => {
      puffer = Buffer.concat([puffer, d]);
      const i = puffer.indexOf('\r\n\r\n');
      if (i < 0) { if (puffer.length > KOPF_MAX) scheitert(502); return; }
      oben.removeListener('data', kopfLesen);
      oben.pause();
      const k = i <= KOPF_MAX ? leseKopf(puffer.slice(0, i).toString('latin1')) : null;
      const rest = puffer.slice(i + 4);
      puffer = null;
      if (!k || k.status !== 101 || String(k.koepfe.upgrade || '').toLowerCase() !== 'websocket'
        || k.koepfe['sec-websocket-accept'] !== annahme(key) || 'sec-websocket-extensions' in k.koepfe || 'sec-websocket-protocol' in k.koepfe) {
        return scheitert(502);
      }
      durch = true;
      clearTimeout(v.frist);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${annahme(key)}\r\n\r\n`);
      let angehalten = false;
      const riegel = klingelrahmen.erstelle({
        weiter: (b) => {
          if (v.fertig) return true;
          let frei = true;
          try { frei = socket.write(b) !== false; } catch { frei = true; }
          if (!frei && !angehalten) { // Rückstau: go2rtc anhalten, bis das Tablet wieder Platz hat
            angehalten = true;
            oben.pause();
            socket.once('drain', () => { angehalten = false; if (!v.fertig) oben.resume(); });
          }
          return frei;
        },
        schluss: ende,
      });
      oben.on('data', (d) => { riegel.schreibe(d); });
      if (rest.length) riegel.schreibe(rest);
      if (v.fertig) return;
      if (head && head.length) oben.write(head);
      socket.pipe(oben);
      oben.resume();
      melde('Klingel: Video verbunden');
    };
    oben.on('data', kopfLesen);
    return undefined;
  }

  return {
    zielPfad,
    upgrade,
    anzahl: () => offen.size,
    stopp() { gestoppt = true; for (const v of [...offen]) v.ende(); },
  };
}

module.exports = { erstelle, WEG, MAX_VERBINDUNGEN };
