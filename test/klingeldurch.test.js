'use strict';
// Durchreichen des Klingel-Videos (src/klingeldurch.js über src/server.js): genau ein Weg GET /klingel/ws (WebSocket), fest verbunden mit
// ws://<video>/api/ws?src=<strom>. Die go2rtc-Attrappe auf 127.0.0.1 zeichnet jede Anfrage auf und hätte auf jedem anderen Weg ein „Geheimnis“
// (wie /api/streams das Passwort der Klingel) – die Tests prüfen mit vielen Gegenbeispielen, dass nichts davon erreichbar ist.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const server = require('../src/server.js');
const klingeldurch = require('../src/klingeldurch.js');

const GEHEIM = 'GEHEIM-rtsp://nutzer:passwort@klingel';
const TESTDATEN = Buffer.from('TESTDATEN-VIDEO-0123456789');
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const annahme = (k) => crypto.createHash('sha1').update(k + GUID).digest('base64');
const TMP = path.join(__dirname, 'tmp', 'klingeldurch-test');

// ---------- go2rtc-Attrappe: zeichnet jede Anfrage roh auf; /api/ws?src=klingel mit Upgrade → 101 und ein Rahmen mit Testdaten,
// alles andere → 200 mit dem Geheimnis (so würde ein Durchgriff sofort auffallen)
let go2rtc;
let goPort;
const gesehen = []; // rohe Köpfe der Anfragen an die Attrappe
let goArt = 'gut'; // 'gut' | 'falsche_annahme' | 'stumm' | 'abgelehnt' | 'fehler_gleich' | 'fehler_spaet' | 'mse_binaer'
let goZu = 0; // wie viele Verbindungen zur Attrappe geschlossen wurden
const ERDACHT = 'rtsp://erdacht:erdacht@192.0.2.9/Preview';
const textRahmen = (o) => { const t = Buffer.from(JSON.stringify(o)); return Buffer.concat([Buffer.from([0x81, t.length]), t]); }; // FIN + Text, unmaskiert
let goEmpfangen = Buffer.alloc(0);
function rahmen(daten) { return Buffer.concat([Buffer.from([0x82, daten.length]), daten]); } // FIN + binär, unmaskiert (Server)

test.before(async () => {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(path.join(TMP, 'index.html'), '<!doctype html><title>x</title>');
  go2rtc = net.createServer((s) => {
    let roh = Buffer.alloc(0);
    let kopfDa = false;
    s.on('error', () => {});
    s.on('close', () => { goZu += 1; });
    s.on('data', (d) => {
      if (kopfDa) { goEmpfangen = Buffer.concat([goEmpfangen, d]); return; }
      roh = Buffer.concat([roh, d]);
      const i = roh.indexOf('\r\n\r\n');
      if (i < 0) return;
      kopfDa = true;
      const kopf = roh.slice(0, i).toString('latin1');
      goEmpfangen = Buffer.concat([goEmpfangen, roh.slice(i + 4)]);
      gesehen.push(kopf);
      const zeilen = kopf.split('\r\n');
      const key = (zeilen.find((z) => /^sec-websocket-key:/i.test(z)) || '').split(':')[1];
      const istWs = /^GET \/api\/ws\?src=klingel HTTP\/1\.1$/.test(zeilen[0]) && key;
      if (goArt === 'stumm') return;
      if (!istWs || goArt === 'abgelehnt') { s.end(`HTTP/1.1 200 OK\r\nContent-Length: ${GEHEIM.length}\r\n\r\n${GEHEIM}`); return; }
      const acc = goArt === 'falsche_annahme' ? annahme('AAAAAAAAAAAAAAAAAAAAAA==') : annahme(key.trim());
      const antwort = `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`;
      const fehler = textRahmen({ type: 'error', value: ERDACHT });
      if (goArt === 'fehler_gleich') { s.write(Buffer.concat([Buffer.from(antwort), fehler])); return; } // im selben Paket wie der Antwortkopf
      if (goArt === 'mse_binaer') { s.write(Buffer.concat([Buffer.from(antwort), textRahmen({ type: 'mse', value: 'video/mp4; codecs="avc1.640029"' })])); s.write(rahmen(TESTDATEN)); return; }
      s.write(antwort);
      s.write(rahmen(TESTDATEN));
      if (goArt === 'fehler_spaet') setTimeout(() => { try { s.write(fehler); } catch { /* ignorieren */ } }, 150);
    });
  });
  await new Promise((r) => go2rtc.listen(0, '127.0.0.1', r));
  goPort = go2rtc.address().port;
});
test.after(() => { go2rtc.close(); fs.rmSync(TMP, { recursive: true, force: true }); });

// ---------- Dienst mit Durchreichen; fensterWert steuert das Klingel-Fenster
let fensterWert = { offen: true, ende: Date.now() + 60000 };
async function mitDienst(fn, { strom = 'klingel' } = {}) {
  const durch = klingeldurch.erstelle({ video: { host: '127.0.0.1', port: goPort }, strom, fenster: () => fensterWert });
  const s = await server.starte({
    E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({ t: 1 }), tick: () => Date.now(), seitenOrdner: TMP,
    klingel: { stand: () => ({ seit: null, bis: null, video: false }), durch },
  });
  try { await fn(s.port, durch); } finally { await s.stopp(); durch.stopp(); }
}

// Rohe Anfrage an den Dienst; liefert alles, was zurückkommt, bis zum Ende oder nach ms
function roh(port, text, ms = 700) {
  return new Promise((resolve) => {
    const c = net.connect(port, '127.0.0.1');
    let aus = Buffer.alloc(0);
    const fertig = () => { clearTimeout(t); c.destroy(); resolve(aus); };
    const t = setTimeout(fertig, ms);
    c.on('data', (d) => { aus = Buffer.concat([aus, d]); });
    c.on('end', fertig);
    c.on('error', fertig);
    c.on('connect', () => c.write(text));
  });
}
const KEY = 'dGhlIHNhbXBsZSBub25jZQ==';
function wsAnfrage(port, weg, { origin, host, methode = 'GET', extra = '', key = KEY, version = '13', upgrade = 'websocket' } = {}) {
  const h = host === undefined ? `127.0.0.1:${port}` : host;
  const o = origin === undefined ? `http://${h}` : origin;
  return `${methode} ${weg} HTTP/1.1\r\nHost: ${h}\r\n${o === null ? '' : `Origin: ${o}\r\n`}Upgrade: ${upgrade}\r\nConnection: Upgrade\r\n`
    + `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: ${version}\r\n${extra}\r\n`;
}
const status = (b) => { const m = /^HTTP\/1\.1 (\d{3})/.exec(b.toString('latin1')); return m ? Number(m[1]) : 0; };

test('erstelle: Ziel nur IPv4 mit Port und ein Strom aus Buchstaben, Ziffern, _ und -', () => {
  const f = () => ({ offen: true, ende: Date.now() + 1000 });
  for (const [video, strom] of [
    [{ host: 'evil.example', port: 1984 }, 'klingel'], [{ host: '127.0.0.1', port: 0 }, 'klingel'], [{ host: '127.0.0.1', port: 1984 }, 'klingel&src=x'],
    [{ host: '127.0.0.1', port: 1984 }, 'kl/../x'], [{ host: '127.0.0.1', port: 1984 }, ''], [null, 'klingel'], [{ host: '127.0.0.1\r\nX: 1', port: 1984 }, 'klingel'],
  ]) assert.throws(() => klingeldurch.erstelle({ video, strom, fenster: f }), /ungültig/, JSON.stringify([video, strom]));
  const d = klingeldurch.erstelle({ video: { host: '172.17.0.1', port: 1984 }, strom: 'klingel', fenster: f });
  assert.equal(d.zielPfad, '/api/ws?src=klingel');
  d.stopp();
});

test('der eine Weg: Handschlag 101 mit richtiger Annahme, Testdaten kommen an, go2rtc sieht genau GET /api/ws?src=klingel ohne Origin/Cookie', async () => {
  gesehen.length = 0;
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  await mitDienst(async (port) => {
    const b = await roh(port, wsAnfrage(port, '/klingel/ws', { extra: 'Cookie: sitzung=1\r\nAuthorization: Basic eDp5\r\nX-Forwarded-For: 1.2.3.4\r\nSec-WebSocket-Extensions: permessage-deflate\r\nSec-WebSocket-Protocol: geheim\r\n' }));
    const t = b.toString('latin1');
    assert.equal(status(b), 101, t.slice(0, 80));
    assert.match(t, new RegExp(`Sec-WebSocket-Accept: ${annahme(KEY).replace(/[+/=]/g, '\\$&')}\\r\\n`));
    assert.doesNotMatch(t, /Sec-WebSocket-Extensions|Sec-WebSocket-Protocol/i);
    assert.ok(b.includes(TESTDATEN), 'Testdaten der Attrappe kommen beim Tablet an');
    assert.ok(!t.includes('GEHEIM'));
  });
  assert.equal(gesehen.length, 1);
  const z = gesehen[0].split('\r\n');
  assert.equal(z[0], 'GET /api/ws?src=klingel HTTP/1.1');
  assert.deepEqual(z.slice(1).map((x) => x.split(':')[0].toLowerCase()).sort(), ['connection', 'host', 'sec-websocket-key', 'sec-websocket-version', 'upgrade']);
  assert.ok(z.includes(`Host: 127.0.0.1:${goPort}`));
  assert.ok(z.includes(`Sec-WebSocket-Key: ${KEY}`));
});

test('Daten vom Tablet gehen unverändert an go2rtc (auch Bytes direkt nach dem Handschlag)', async () => {
  goEmpfangen = Buffer.alloc(0);
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  const maske = Buffer.from([1, 2, 3, 4]);
  const nutz = Buffer.from('{"type":"mse","value":"avc1.640029"}');
  const maskiert = Buffer.from(nutz.map((x, i) => x ^ maske[i % 4]));
  const rahmenC = Buffer.concat([Buffer.from([0x81, 0x80 | nutz.length]), maske, maskiert]);
  await mitDienst(async (port) => {
    await roh(port, Buffer.concat([Buffer.from(wsAnfrage(port, '/klingel/ws')), rahmenC]));
  });
  assert.ok(goEmpfangen.equals(rahmenC), 'der Rahmen des Tablets kommt Byte für Byte an');
});

test('GEGENBEISPIELE: kein anderer Weg erreicht go2rtc – weder als WebSocket noch als GET, auch nicht mit .., Kodierung, anderem src', async () => {
  gesehen.length = 0;
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  const wege = [
    '/klingel/ws?src=andere', '/klingel/ws?src=klingel', '/klingel/ws?', '/klingel/ws/', '/klingel/ws/../../api/streams', '/klingel/../api/streams',
    '/klingel/%2e%2e/api/streams', '/klingel/%2E%2E/%2E%2E/api/config', '/klingel%2Fws', '/klingel%2fws', '/KLINGEL/WS', '/Klingel/ws', '//klingel/ws',
    '/./klingel/ws', '/klingel/./ws', '/klingel//ws', '/klingel/ws%00', '/klingel/ws%20', '/klingel/ws;x', '/klingel/ws#x', '/klingel/ws\\',
    '/api/ws?src=klingel', '/api/ws', '/api/streams', '/api/streams?src=klingel', '/api/config', '/api', '/api/stream.mp4?src=klingel',
    '/stream.html?src=klingel&mode=mse', '/klingel/stream.html', '/klingel/video-rtc.js', '/klingel/video-stream.js', '/klingel/api/streams',
    '/klingel/ws/api/streams', '/klingel', '/klingel/', `http://127.0.0.1:${goPort}/api/streams`, `http://127.0.0.1:${goPort}/klingel/ws`,
    '*', '/klingel/ws?src=klingel%26x', '/%6blingel/ws', '/klingel/w%73',
  ];
  await mitDienst(async (port) => {
    for (const w of wege) {
      const a = await roh(port, wsAnfrage(port, w), 400);
      assert.notEqual(status(a), 101, `Upgrade auf ${w}`);
      assert.ok(!a.toString('latin1').includes('GEHEIM'), `Geheimnis über ${w}`);
      const g = await roh(port, `GET ${w} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`, 400);
      assert.ok(!g.toString('latin1').includes('GEHEIM'), `Geheimnis über GET ${w}`);
      assert.ok([0, 400, 404].includes(status(g)), `GET ${w}: ${status(g)}`);
    }
    // der eine Weg als gewöhnliches GET (ohne Upgrade): nicht gefunden, nichts an go2rtc
    const g = await roh(port, `GET /klingel/ws HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`);
    assert.equal(status(g), 404);
  });
  assert.deepEqual(gesehen, [], 'go2rtc hat keine einzige Anfrage gesehen');
});

test('GEGENBEISPIELE: falsche Herkunft, Methode, Kopfzeilen → abgelehnt, nichts an go2rtc', async () => {
  gesehen.length = 0;
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  await mitDienst(async (port) => {
    const faelle = [
      [{ origin: null }, 403], [{ origin: 'http://evil.example' }, 403], [{ origin: `https://127.0.0.1:${port}` }, 403], [{ origin: 'null' }, 403],
      [{ host: 'evil.example', origin: 'http://evil.example' }, 403], [{ host: 'tablet.local:8091', origin: 'http://tablet.local:8091' }, 403],
      [{ methode: 'POST' }, 405], [{ key: 'kurz' }, 400], [{ key: 'dGhlIHNhbXBsZSBub25jZQ' }, 400], [{ version: '8' }, 400], [{ upgrade: 'h2c' }, 400],
    ];
    for (const [o, st] of faelle) {
      const a = await roh(port, wsAnfrage(port, '/klingel/ws', o), 400);
      assert.equal(status(a), st, JSON.stringify(o));
    }
  });
  assert.deepEqual(gesehen, []);
});

test('außerhalb des Klingel-Fensters keine Verbindung; höchstens zwei zugleich; Ende spätestens zum Fensterende', { timeout: 8000 }, async () => {
  gesehen.length = 0;
  await mitDienst(async (port, durch) => {
    fensterWert = { offen: false, ende: Date.now() + 60000 };
    assert.equal(status(await roh(port, wsAnfrage(port, '/klingel/ws'), 400)), 403);
    fensterWert = { offen: true, ende: Date.now() - 1 };
    assert.equal(status(await roh(port, wsAnfrage(port, '/klingel/ws'), 400)), 403);
    assert.equal(gesehen.length, 0);

    // zwei offene Verbindungen, die dritte → 429
    fensterWert = { offen: true, ende: Date.now() + 1500 };
    const offen = [];
    for (let i = 0; i < 2; i++) {
      const c = net.connect(port, '127.0.0.1');
      c.on('error', () => {});
      let erst = Buffer.alloc(0);
      await new Promise((r) => { c.on('data', (d) => { erst = Buffer.concat([erst, d]); if (erst.includes(TESTDATEN)) r(); }); c.on('connect', () => c.write(wsAnfrage(port, '/klingel/ws'))); });
      assert.equal(status(erst), 101);
      offen.push(c);
    }
    assert.equal(durch.anzahl(), 2);
    assert.equal(status(await roh(port, wsAnfrage(port, '/klingel/ws'), 400)), 429);
    // Fensterende: beide werden vom Dienst geschlossen
    const zu = offen.map((c) => new Promise((r) => c.on('close', r)));
    const t0 = Date.now();
    await Promise.all(zu);
    assert.ok(Date.now() - t0 < 2500, 'zum Fensterende geschlossen');
    assert.equal(durch.anzahl(), 0);
  });
  assert.equal(gesehen.length, 2, 'nur die zwei angenommenen Verbindungen erreichten go2rtc');
});

test('go2rtc antwortet falsch oder gar nicht: 502/504 an das Tablet, nichts von go2rtc kommt durch', async () => {
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  try {
    for (const [art, st] of [['falsche_annahme', 502], ['abgelehnt', 502]]) {
      goArt = art;
      await mitDienst(async (port, durch) => {
        const a = await roh(port, wsAnfrage(port, '/klingel/ws'), 1000);
        assert.equal(status(a), st, art);
        assert.ok(!a.toString('latin1').includes('GEHEIM'), art);
        assert.ok(!a.includes(TESTDATEN), art);
        assert.equal(durch.anzahl(), 0);
      });
    }
    goArt = 'stumm';
    await mitDienst(async (port) => {
      const a = await roh(port, wsAnfrage(port, '/klingel/ws'), 4500);
      assert.equal(status(a), 504);
    });
  } finally { goArt = 'gut'; }
});

// Wartet, bis die Gegenstelle zu ist (oder ms um sind); liefert alles, was bis dahin ankam, und ob sie geschlossen wurde
function lies(port, text, ms) {
  return new Promise((resolve) => {
    const c = net.connect(port, '127.0.0.1');
    let aus = Buffer.alloc(0);
    let zu = false;
    const t = setTimeout(() => { c.destroy(); resolve({ aus, zu }); }, ms);
    c.on('data', (d) => { aus = Buffer.concat([aus, d]); });
    const fertig = () => { zu = true; clearTimeout(t); c.destroy(); resolve({ aus, zu }); };
    c.on('close', fertig);
    c.on('error', () => {});
    c.on('connect', () => c.write(text));
  });
}

test('Fehlernachricht von go2rtc mit Zugang (im Paket des Antwortkopfs oder später): kein Byte davon beim Tablet, beide Seiten werden geschlossen', async () => {
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  try {
    for (const art of ['fehler_gleich', 'fehler_spaet']) {
      goArt = art;
      const zuVorher = goZu;
      await mitDienst(async (port, durch) => {
        const { aus, zu } = await lies(port, wsAnfrage(port, '/klingel/ws'), 2500);
        const t = aus.toString('latin1');
        assert.equal(status(aus), 101, art);
        assert.ok(zu, `${art}: Tablet-Seite geschlossen`);
        assert.ok(!t.includes('erdacht') && !t.includes('rtsp') && !t.includes('error') && !t.includes('192.0.2.9'), `${art}: nichts vom Zugang beim Tablet`);
        const rumpf = aus.subarray(aus.indexOf('\r\n\r\n') + 4);
        assert.ok(rumpf.equals(art === 'fehler_spaet' ? rahmen(TESTDATEN) : Buffer.alloc(0)), `${art}: nach dem Kopf nur die Binärdaten`);
        await new Promise((r) => setTimeout(r, 100));
        assert.equal(durch.anzahl(), 0, `${art}: Verbindung aufgeräumt`);
        assert.equal(goZu, zuVorher + 1, `${art}: go2rtc-Seite geschlossen`);
      });
    }
  } finally { goArt = 'gut'; }
});

test('mse-Nachricht und Binärdaten von go2rtc kommen beim Tablet bytegleich an', async () => {
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  try {
    goArt = 'mse_binaer';
    await mitDienst(async (port) => {
      const erwartet = Buffer.concat([textRahmen({ type: 'mse', value: 'video/mp4; codecs="avc1.640029"' }), rahmen(TESTDATEN)]);
      const { aus } = await lies(port, wsAnfrage(port, '/klingel/ws'), 600);
      assert.equal(status(aus), 101);
      assert.ok(aus.subarray(aus.indexOf('\r\n\r\n') + 4).equals(erwartet));
    });
  } finally { goArt = 'gut'; }
});

test('ohne Durchreichen (kein klingel.video): Upgrade-Anfragen werden wie gewöhnliche Anfragen behandelt, nie 101', async () => {
  const s = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({ t: 1 }), tick: () => Date.now(), seitenOrdner: TMP });
  try {
    const a = await roh(s.port, wsAnfrage(s.port, '/klingel/ws'));
    assert.equal(status(a), 404);
    const k = await roh(s.port, `GET /api/klingel HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
    assert.equal(status(k), 404, 'ohne klingel gibt es /api/klingel nicht');
  } finally { await s.stopp(); }
});

test('/api/klingel: Stand der Klingel, no-store; Seite bekommt media-src blob: und connect-src ws nur mit klingel', async () => {
  fensterWert = { offen: true, ende: Date.now() + 60000 };
  await mitDienst(async (port) => {
    const r = await new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: '/api/klingel' }, (res) => {
      let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => resolve({ st: res.statusCode, k: res.headers, j: JSON.parse(t) }));
    }));
    assert.equal(r.st, 200);
    assert.equal(r.k['cache-control'], 'no-store');
    assert.deepEqual(r.j, { seit: null, bis: null, video: false });
    const p = await new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: '/' }, (res) => { res.resume(); resolve(res.headers); }));
    assert.equal(p['content-security-policy'], `default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; media-src 'self' blob:; connect-src 'self' ws://127.0.0.1:${port}`);
    const pe = await new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: '/', headers: { Host: 'evil.example' } }, (res) => { res.resume(); resolve(res.headers); }));
    assert.equal(pe['content-security-policy'], "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; media-src 'self' blob:; connect-src 'self'", 'fremder Host kommt nie in die Kopfzeile');
  });
  const s = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({ t: 1 }), tick: () => Date.now(), seitenOrdner: TMP });
  try {
    const p = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: s.port, path: '/' }, (res) => { res.resume(); resolve(res.headers); }));
    assert.equal(p['content-security-policy'], "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'", 'ohne klingel unverändert');
  } finally { await s.stopp(); }
});
