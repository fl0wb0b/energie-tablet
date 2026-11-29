'use strict';
// MQTT-Klient gegen einen rohen TCP-Server auf 127.0.0.1: der Test spielt den Broker Byte für Byte
// und liest jeden gesendeten Byte-Strom mit.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const mqtt = require('../src/mqtt.js');

const KURZ = { aufbauMs: 300, keepaliveS: 30, pingMs: 200, pingAusMs: 250, pausenMs: [30, 60, 120] };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function bis(bedingung, ms = 3000) {
  const ende = Date.now() + ms;
  while (!bedingung()) {
    if (Date.now() > ende) throw new Error('Bedingung nicht erreicht');
    await warte(5);
  }
}

// Pakete aus einem Byte-Strom lesen (nur für den Test; Restlänge bis 4 Byte)
function pakete(buf) {
  const aus = [];
  let i = 0;
  while (i < buf.length) {
    const typ = buf[i] >> 4;
    let len = 0; let mul = 1; let j = i + 1; let b;
    do { b = buf[j++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
    aus.push({ typ, flags: buf[i] & 15, body: buf.subarray(j, j + len) });
    i = j + len;
  }
  return aus;
}
const laenge = (n) => { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return Buffer.from(o); };
const text = (s) => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
const publish = (thema, nutzlast, retain = false) => {
  const rumpf = Buffer.concat([text(thema), Buffer.from(nutzlast, 'utf8')]);
  return Buffer.concat([Buffer.from([0x30 | (retain ? 1 : 0)]), laenge(rumpf.length), rumpf]);
};
const CONNACK_OK = Buffer.from([0x20, 2, 0, 0]);
const SUBACK = (id, n) => Buffer.concat([Buffer.from([0x90, 2 + n, id >> 8, id & 255]), Buffer.alloc(n, 0)]);

// Roher Broker: zeichnet je Verbindung den Strom auf; antwort(verbindung, paket) entscheidet, was zurückgeht
function broker(antwort) {
  const b = { verbindungen: [], strom: [] };
  b.server = net.createServer((sock) => {
    const v = { sock, daten: Buffer.alloc(0), pakete: [] };
    b.verbindungen.push(v);
    sock.on('data', (d) => {
      b.strom.push(d);
      v.daten = Buffer.concat([v.daten, d]);
      const alle = pakete(v.daten);
      for (const p of alle.slice(v.pakete.length)) { v.pakete.push(p); antwort(v, p); }
    });
    sock.on('error', () => {});
  });
  return new Promise((r) => b.server.listen(0, '127.0.0.1', () => { b.port = b.server.address().port; r(b); }));
}
const schliesse = (b) => new Promise((r) => { for (const v of b.verbindungen) v.sock.destroy(); b.server.close(() => r()); });

// Normaler Broker: CONNACK, SUBACK, PINGRESP
const normal = (extra) => (v, p) => {
  if (p.typ === 1) v.sock.write(CONNACK_OK);
  else if (p.typ === 8) { v.sock.write(SUBACK(p.body.readUInt16BE(0), 5)); if (extra) extra(v); }
  else if (p.typ === 12) v.sock.write(Buffer.from([0xd0, 0]));
};

function klient(b, mehr = {}) {
  const k = { nachrichten: [], zustaende: [], log: [] };
  k.h = mqtt.verbinde({
    host: '127.0.0.1', port: b.port, themen: ['evcc/site/#', 'evcc/updated'],
    beiNachricht: (t, s, r) => k.nachrichten.push([t, s, r]),
    beiZustand: (z) => k.zustaende.push(z),
    log: (t) => k.log.push(t),
    zeiten: KURZ,
    ...mehr,
  });
  return k;
}

test('mqtt: kein Veröffentlichen im Modul; Zeiten wie verlangt', () => {
  assert.deepEqual(Object.keys(mqtt).sort(), ['ZEITEN', 'verbinde']);
  assert.deepEqual(mqtt.ZEITEN, { aufbauMs: 4000, keepaliveS: 30, pingMs: 30000, pingAusMs: 45000, pausenMs: [1000, 2000, 4000, 8000, 16000, 30000], haltenMs: 30000 });
});

test('mqtt: CONNECT mit Clean Session, Kennung, Keepalive 30; SUBSCRIBE QoS 0; Nachrichten in UTF-8', async () => {
  const b = await broker(normal((v) => {
    // zwei Pakete in einem Stück, eines über drei Stücke verteilt
    v.sock.write(Buffer.concat([publish('evcc/site/pvPower', '1234'), publish('evcc/site/title', 'Wärme ✓', true)]));
    const p = publish('evcc/updated', '1795969381');
    v.sock.write(p.subarray(0, 1));
    setTimeout(() => v.sock.write(p.subarray(1, 5)), 10);
    setTimeout(() => v.sock.write(p.subarray(5)), 20);
  }));
  const k = klient(b);
  try {
    await bis(() => k.nachrichten.length === 3);
    assert.deepEqual(k.nachrichten, [['evcc/site/pvPower', '1234', false], ['evcc/site/title', 'Wärme ✓', true], ['evcc/updated', '1795969381', false]]);
    assert.deepEqual(k.zustaende, [true]);
    const [connect, subscribe] = b.verbindungen[0].pakete;
    assert.equal(connect.typ, 1);
    const c = connect.body;
    assert.equal(c.subarray(0, 6).toString('latin1'), '\x00\x04MQTT');
    assert.equal(c[6], 4); // 3.1.1
    assert.equal(c[7], 0x02); // nur Clean Session, keine Anmeldung
    assert.equal(c.readUInt16BE(8), 30);
    const idLen = c.readUInt16BE(10);
    assert.match(c.subarray(12, 12 + idLen).toString(), /^energie-tablet-[a-z0-9]{8}$/);
    assert.equal(subscribe.typ, 8);
    assert.equal(subscribe.flags, 2);
    const s = subscribe.body;
    let i = 2; const abos = [];
    while (i < s.length) { const n = s.readUInt16BE(i); abos.push([s.subarray(i + 2, i + 2 + n).toString(), s[i + 2 + n]]); i += 3 + n; }
    assert.deepEqual(abos, [['evcc/site/#', 0], ['evcc/updated', 0]]);
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: Anmeldung mit Benutzer und Passwort; nie im Protokoll', async () => {
  const b = await broker(normal());
  const k = klient(b, { benutzer: 'tablet', passwort: 'geheimesWort' });
  try {
    await bis(() => k.zustaende.includes(true));
    const c = b.verbindungen[0].pakete[0].body;
    assert.equal(c[7], 0x02 | 0x80 | 0x40);
    const rest = c.subarray(10).toString('latin1');
    assert.ok(rest.includes('tablet') && rest.includes('geheimesWort'));
    assert.ok(!k.log.join('\n').includes('geheim') && !k.log.join('\n').includes('tablet'));
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: Passwort ohne Benutzer wird nicht gesendet', async () => {
  const b = await broker(normal());
  const k = klient(b, { benutzer: '', passwort: 'geheim' });
  try {
    await bis(() => k.zustaende.includes(true));
    assert.equal(b.verbindungen[0].pakete[0].body[7], 0x02);
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: Ping im Takt; ohne PINGRESP neu verbinden', async () => {
  let antworten = true;
  const b = await broker((v, p) => {
    if (p.typ === 12) { if (antworten) v.sock.write(Buffer.from([0xd0, 0])); return; }
    normal()(v, p);
  });
  const k = klient(b);
  try {
    await bis(() => b.verbindungen[0] && b.verbindungen[0].pakete.filter((p) => p.typ === 12).length >= 2);
    assert.equal(b.verbindungen.length, 1, 'mit Antwort bleibt die Verbindung');
    antworten = false;
    await bis(() => b.verbindungen.length >= 2);
    assert.ok(k.zustaende.includes(false));
    assert.ok(k.log.some((t) => /Ping/.test(t)));
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: ohne CONNACK nach der Zeitgrenze neu verbinden, Pausen wachsen', async () => {
  const zeiten = [];
  const b = await broker((v, p) => { if (p.typ === 1) zeiten.push(Date.now()); });
  const k = klient(b);
  try {
    await bis(() => zeiten.length >= 3, 5000);
    const a1 = zeiten[1] - zeiten[0];
    const a2 = zeiten[2] - zeiten[1];
    assert.ok(a1 >= 300 + 30 - 15, `Abstand 1 ${a1}`);
    assert.ok(a2 >= 300 + 60 - 15, `Abstand 2 ${a2}`);
    assert.deepEqual(k.zustaende, [false]); // nur der Wechsel wird gemeldet
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: Broker weg, dann wieder da', async () => {
  const b = await broker(normal());
  const port = b.port;
  const k = klient(b);
  try {
    await bis(() => k.zustaende.includes(true));
    await schliesse(b);
    await bis(() => k.zustaende.at(-1) === false);
    const b2 = { verbindungen: [] };
    b2.server = net.createServer((sock) => {
      const v = { sock, daten: Buffer.alloc(0), pakete: [] };
      b2.verbindungen.push(v);
      sock.on('data', (d) => { v.daten = Buffer.concat([v.daten, d]); for (const p of pakete(v.daten).slice(v.pakete.length)) { v.pakete.push(p); normal()(v, p); } });
      sock.on('error', () => {});
    });
    await new Promise((r) => b2.server.listen(port, '127.0.0.1', r));
    try {
      await bis(() => k.zustaende.at(-1) === true);
      assert.deepEqual(k.zustaende, [true, false, true]);
    } finally { k.h.ende(); await schliesse(b2); }
  } finally { k.h.ende(); }
});

for (const [name, boese] of [
  ['unbekannter Pakettyp', Buffer.from([0xf0, 0])],
  ['Restlänge über 4 Byte', Buffer.from([0x30, 0xff, 0xff, 0xff, 0xff, 0x01])],
  ['PUBLISH mit QoS 1', Buffer.from([0x32, 5, 0, 1, 0x61, 0, 1])],
  ['Thema länger als das Paket', Buffer.from([0x30, 3, 0, 9, 0x61])],
  ['zweites CONNACK', CONNACK_OK],
]) {
  test(`mqtt: kaputtes Paket (${name}): schließen, neu verbinden, kein Absturz`, async () => {
    let n = 0;
    const b = await broker((v, p) => {
      if (p.typ === 1) { v.sock.write(CONNACK_OK); if (n++ === 0) setTimeout(() => v.sock.write(boese), 20); }
      else if (p.typ === 8) v.sock.write(SUBACK(p.body.readUInt16BE(0), 2));
    });
    const k = klient(b);
    try {
      await bis(() => b.verbindungen.length >= 2 && k.zustaende.at(-1) === true);
      assert.deepEqual(k.zustaende, [true, false, true]);
      assert.ok(b.verbindungen[0].sock.destroyed || b.verbindungen[0].sock.readableEnded);
    } finally { k.h.ende(); await schliesse(b); }
  });
}

test('mqtt: Paket über 1 MiB wird verworfen, neu verbinden', async () => {
  let n = 0;
  const b = await broker((v, p) => {
    if (p.typ === 1) {
      v.sock.write(CONNACK_OK);
      if (n++ === 0) setTimeout(() => v.sock.write(publish('evcc/site/gross', 'x'.repeat(1024 * 1024))), 20);
      else setTimeout(() => v.sock.write(publish('evcc/site/klein', 'ok')), 20);
    }
  });
  const k = klient(b);
  try {
    await bis(() => k.nachrichten.length >= 1);
    assert.deepEqual(k.nachrichten, [['evcc/site/klein', 'ok', false]]);
    assert.ok(b.verbindungen.length >= 2);
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: abgelehnte Anmeldung (CONNACK Code 5) wird gemeldet, ohne Zugangsdaten', async () => {
  const b = await broker((v, p) => { if (p.typ === 1) v.sock.write(Buffer.from([0x20, 2, 0, 5])); });
  const k = klient(b, { benutzer: 'nutzer', passwort: 'pw123' });
  try {
    await bis(() => b.verbindungen.length >= 3);
    assert.equal(k.log.filter((t) => /Code 5/.test(t)).length, 1, 'gleiche Meldung nur einmal');
    assert.ok(!/nutzer|pw123|FEHLER|127\.0\.0\.1/.test(k.log.join('\n')));
    assert.ok(!k.zustaende.includes(true));
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: wirft beiNachricht, läuft der Klient weiter', async () => {
  const b = await broker(normal((v) => v.sock.write(Buffer.concat([publish('a', '1'), publish('b', '2')]))));
  const gesehen = [];
  const k = klient(b, { beiNachricht: (t) => { gesehen.push(t); throw new Error('kaputt'); } });
  try {
    await bis(() => gesehen.length === 2);
    assert.equal(b.verbindungen.length, 1);
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: ende sendet DISCONNECT und verbindet nicht neu; nie ein PUBLISH im Byte-Strom', async () => {
  const b = await broker(normal((v) => v.sock.write(publish('evcc/site/x', '1'))));
  const k = klient(b);
  await bis(() => k.nachrichten.length === 1);
  await warte(450); // ein paar Pings
  k.h.ende();
  await bis(() => b.verbindungen[0].pakete.some((p) => p.typ === 14));
  await warte(200);
  assert.equal(b.verbindungen.length, 1);
  const alle = b.verbindungen.flatMap((v) => v.pakete.map((p) => p.typ));
  assert.ok(!alle.includes(3), 'kein PUBLISH');
  assert.ok(alle.every((t) => [1, 8, 12, 14].includes(t)), `nur CONNECT, SUBSCRIBE, PINGREQ, DISCONNECT: ${alle}`);
  assert.deepEqual(pakete(Buffer.concat(b.strom)).map((p) => p.typ), alle);
  await schliesse(b);
});

// ---------- Senden, eng begrenzt (Zweig schalten)
test('mqtt: ohne darfSenden gibt es kein sende; die Rückgabe hat nur ende', async () => {
  const b = await broker(normal());
  const k = klient(b);
  try {
    assert.deepEqual(Object.keys(k.h), ['ende']);
    const k2 = klient(b, { darfSenden: 'ja' }); // keine Funktion: wie ohne
    assert.deepEqual(Object.keys(k2.h), ['ende']);
    k2.h.ende();
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: mit darfSenden geht nur hinaus, was die Funktion erlaubt (PUBLISH QoS 0 ohne retain); sonst false', async () => {
  const b = await broker(normal());
  const gefragt = [];
  const darfSenden = (t, s) => { gefragt.push([t, s]); if (t === 'wirft') throw new Error('x'); return t === 'R/abc123/keepalive' && (s === '' || s === 'ä'); };
  const k = klient(b, { darfSenden });
  try {
    assert.deepEqual(Object.keys(k.h).sort(), ['ende', 'sende']);
    assert.equal(k.h.sende('R/abc123/keepalive', ''), false, 'vor CONNACK: false');
    await bis(() => k.zustaende.includes(true));
    assert.equal(k.h.sende('R/abc123/keepalive', ''), true);
    assert.equal(k.h.sende('R/abc123/keepalive', 'ä'), true);
    assert.equal(k.h.sende('W/abc123/switch/1/x', '{"value":1}'), false);
    assert.equal(k.h.sende('wirft', ''), false, 'Wurf in darfSenden: false');
    assert.equal(k.h.sende(5, ''), false, 'kein Text: false');
    assert.equal(k.h.sende('R/abc123/keepalive', null), false);
    await warte(100);
    const pub = b.verbindungen[0].pakete.filter((p) => p.typ === 3);
    assert.equal(pub.length, 2);
    for (const p of pub) assert.equal(p.flags, 0, 'QoS 0, ohne retain, ohne DUP');
    const lies = (p) => { const n = p.body.readUInt16BE(0); return [p.body.subarray(2, 2 + n).toString('utf8'), p.body.subarray(2 + n).toString('utf8')]; };
    assert.deepEqual(pub.map(lies), [['R/abc123/keepalive', ''], ['R/abc123/keepalive', 'ä']]);
    k.h.ende();
    assert.equal(k.h.sende('R/abc123/keepalive', ''), false, 'nach ende: false');
    await warte(50);
    assert.equal(b.verbindungen[0].pakete.filter((p) => p.typ === 3).length, 2);
  } finally { k.h.ende(); await schliesse(b); }
});

test('mqtt: nach Verbindungsverlust sendet sende nichts (false), bis CONNACK wieder da ist', async () => {
  let n = 0;
  const b = await broker((v, p) => {
    if (p.typ === 1) { n++; if (n === 1) { v.sock.write(CONNACK_OK); setTimeout(() => v.sock.destroy(), 50); } else setTimeout(() => v.sock.write(CONNACK_OK), 150); }
  });
  const k = klient(b, { darfSenden: () => true });
  try {
    await bis(() => k.zustaende.at(-1) === false);
    assert.equal(k.h.sende('a', '1'), false);
    await bis(() => b.verbindungen.length >= 2);
    assert.equal(k.h.sende('a', '1'), false, 'neue Verbindung ohne CONNACK');
    await bis(() => k.zustaende.at(-1) === true);
    assert.equal(k.h.sende('a', '1'), true);
    await warte(50);
    assert.equal(b.verbindungen[0].pakete.filter((p) => p.typ === 3).length, 0);
    assert.equal(b.verbindungen[1].pakete.filter((p) => p.typ === 3).length, 1);
  } finally { k.h.ende(); await schliesse(b); }
});

// ---------- Nachbesserung aus der Gegenlesung
test('Nachbesserung 4: SUBACK mit 0x80 (Abo abgelehnt) wird gemeldet, neu verbinden mit Pause', async () => {
  const zeiten = [];
  const b = await broker((v, p) => {
    if (p.typ === 1) { zeiten.push(Date.now()); v.sock.write(CONNACK_OK); }
    else if (p.typ === 8) v.sock.write(Buffer.from([0x90, 4, p.body[0], p.body[1], 0, 0x80]));
  });
  const k = klient(b);
  try {
    await bis(() => zeiten.length >= 3, 5000);
    assert.ok(k.log.includes('MQTT: Abo abgelehnt, neu verbinden'), k.log.join('|'));
    assert.ok(zeiten[1] - zeiten[0] >= 30 - 10);
    assert.ok(zeiten[2] - zeiten[1] >= 60 - 10, 'Pause wächst');
  } finally { k.h.ende(); await schliesse(b); }
});

test('Nachbesserung 5: Pause erst zurückgesetzt, wenn die Verbindung die Haltezeit überstanden hat', async () => {
  const zeiten = [];
  // Broker nimmt an und trennt gleich wieder
  const b = await broker((v, p) => {
    if (p.typ === 1) { zeiten.push(Date.now()); v.sock.write(CONNACK_OK); setTimeout(() => v.sock.destroy(), 5); }
  });
  const k = klient(b, { zeiten: { ...KURZ, haltenMs: 400 } });
  try {
    await bis(() => zeiten.length >= 4, 5000);
    const a = zeiten.slice(1).map((z, i) => z - zeiten[i]);
    assert.ok(a[1] >= 60 - 10 && a[2] >= 120 - 10, `Pausen wachsen trotz CONNACK: ${a.join(', ')}`);
    assert.equal(mqtt.ZEITEN.haltenMs, 30000);
  } finally { k.h.ende(); await schliesse(b); }
});
