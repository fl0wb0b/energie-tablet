'use strict';
// Riegel für die Richtung Videodienst → Tablet (src/klingelrahmen.js): WebSocket-Rahmen (RFC 6455, unmaskiert) werden gelesen;
// durch kommen nur Binärdaten, eine einzige Textnachricht der Form {type:"mse",value:"video/mp4; codecs=…"} sowie leere Steuerrahmen.
const test = require('node:test');
const assert = require('node:assert/strict');
const { erstelle } = require('../src/klingelrahmen.js');

const GEHEIM = 'rtsp://erdacht:erdacht@192.0.2.9/Preview';

// Rahmen bauen (Server → Client, unmaskiert); opts.maske / opts.rsv zum Verfälschen
function rahmen(op, nutz, { fin = true, rsv = 0, maske = false, laenge } = {}) {
  const n = laenge === undefined ? nutz.length : laenge;
  const b0 = (fin ? 0x80 : 0) | (rsv << 4) | op;
  const m = maske ? 0x80 : 0;
  let kopf;
  if (n < 126) kopf = Buffer.from([b0, m | n]);
  else if (n < 65536) kopf = Buffer.from([b0, m | 126, n >> 8, n & 255]);
  else { kopf = Buffer.alloc(10); kopf[0] = b0; kopf[1] = m | 127; kopf.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([kopf, maske ? Buffer.from([1, 2, 3, 4]) : Buffer.alloc(0), nutz]);
}
const text = (s, o) => rahmen(1, Buffer.from(s), o);
const MSE = JSON.stringify({ type: 'mse', value: 'video/mp4; codecs="avc1.640029,mp4a.40.2"' });

function lauf(eingabe, { stuecke = 'ganz', rueck } = {}) {
  const aus = [];
  let schluss = 0;
  const r = erstelle({ weiter: (b) => { aus.push(Buffer.from(b)); return rueck; }, schluss: () => { schluss += 1; } });
  const teile = [];
  if (stuecke === 'ganz') teile.push(eingabe);
  else if (stuecke === 'byte') for (let i = 0; i < eingabe.length; i++) teile.push(eingabe.subarray(i, i + 1));
  else {
    let s = typeof stuecke === 'number' ? stuecke : 1;
    const zufall = () => { s = (s * 1103515245 + 12345) % 2147483648; return s; };
    for (let i = 0; i < eingabe.length;) { const n = 1 + (zufall() % 1500); teile.push(eingabe.subarray(i, i + n)); i += n; }
  }
  const ergebnisse = teile.map((t) => r.schreibe(t));
  return { aus: Buffer.concat(aus), schluss, ergebnisse, r };
}
const ART = ['ganz', 'zufall', 'byte'];

test('gute mse-Nachricht kommt bytegleich an, in jeder Stückelung', () => {
  const e = text(MSE);
  for (const art of ART) {
    const l = lauf(e, { stuecke: art });
    assert.ok(l.aus.equals(e), art);
    assert.equal(l.schluss, 0, art);
  }
  // value mit Komma, ohne Leerzeichen nach dem Semikolon, genau 200 Zeichen
  const ok = ['video/mp4; codecs="avc1.64002A"', 'video/mp4;codecs="a,b.c"'];
  for (const v of ok) { const x = text(JSON.stringify({ type: 'mse', value: v })); const l = lauf(x); assert.ok(l.aus.equals(x), v); assert.equal(l.schluss, 0); }
  const lang = `video/mp4; codecs="${'a'.repeat(200 - 'video/mp4; codecs=""'.length)}"`;
  assert.equal(lang.length, 200);
  const x200 = text(JSON.stringify({ type: 'mse', value: lang }));
  assert.ok(x200.length - 4 <= 512);
  assert.ok(lauf(x200).aus.equals(x200));
  const x201 = text(JSON.stringify({ type: 'mse', value: `video/mp4; codecs="${'a'.repeat(201 - 'video/mp4; codecs=""'.length)}"` }));
  const l201 = lauf(x201);
  assert.equal(l201.aus.length, 0);
  assert.equal(l201.schluss, 1);
});

test('Fehlernachricht mit Zugang: kein Byte davon bei weiter, schluss genau einmal', () => {
  const fehler = text(JSON.stringify({ type: 'error', value: GEHEIM }));
  for (const art of ART) {
    const l = lauf(fehler, { stuecke: art });
    assert.equal(l.aus.length, 0, art);
    assert.equal(l.schluss, 1, art);
  }
  // auch hinter guten Daten: das Gute kommt an, das Böse nicht, und nichts mehr danach
  const gut = rahmen(2, Buffer.from('abc'));
  const l = lauf(Buffer.concat([gut, fehler, gut]));
  assert.ok(l.aus.equals(gut));
  assert.equal(l.schluss, 1);
  assert.ok(!l.aus.toString('latin1').includes('rtsp'));
});

test('Text, der nicht genau {type:"mse",value:<Codec>} ist: nichts weiter, schluss einmal', () => {
  const faelle = [
    JSON.stringify({ type: 'mse', value: 'video/mp4; codecs="avc1.640029"', extra: 1 }),
    JSON.stringify({ type: 'mse' }),
    JSON.stringify({ value: 'video/mp4; codecs="avc1.640029"' }),
    JSON.stringify({ type: 'mse', value: 'video/webm; codecs="vp9"' }),
    JSON.stringify({ type: 'mse', value: `video/mp4; codecs="x"; ${GEHEIM}` }),
    JSON.stringify({ type: 'mse', value: 'video/mp4; codecs=""' }),
    JSON.stringify({ type: 'mse', value: 'video/mp4;  codecs="a"' }),
    JSON.stringify({ type: 'mse', value: 'video/mp4; codecs="a b"' }),
    JSON.stringify({ type: 'mse', value: 'video/mp4; codecs="a"\n' }),
    JSON.stringify({ type: 'mse', value: 42 }),
    JSON.stringify({ type: 'mse', value: ['video/mp4; codecs="a"'] }),
    JSON.stringify({ type: 'MSE', value: 'video/mp4; codecs="a"' }),
    JSON.stringify([{ type: 'mse', value: 'video/mp4; codecs="a"' }]),
    'null', '"mse"', '42', '', '{"type":"mse","value":', 'kein json', `{"type":"mse","value":"video/mp4; codecs=\\"a\\""}${' '.repeat(3)}x`,
  ];
  for (const f of faelle) {
    for (const art of ART) {
      const l = lauf(text(f), { stuecke: art });
      assert.equal(l.aus.length, 0, `${art}: ${f.slice(0, 50)}`);
      assert.equal(l.schluss, 1, `${art}: ${f.slice(0, 50)}`);
    }
  }
});

test('Text mit 512 Bytes wird noch geprüft, mit 513 sofort nach dem Kopf abgebrochen (ohne zu sammeln)', () => {
  const x513 = text('x'.repeat(513));
  const l = lauf(x513);
  assert.equal(l.aus.length, 0);
  assert.equal(l.schluss, 1);
  // nur der Kopf genügt: Länge 513 → sofort schluss, auch wenn die Nutzlast nie kommt
  const nurKopf = x513.subarray(0, 4);
  const k = lauf(nurKopf);
  assert.equal(k.schluss, 1);
  assert.equal(k.aus.length, 0);
  // 512 Bytes (kein mse) → geprüft und abgelehnt, ebenfalls schluss
  const l512 = lauf(text('x'.repeat(512)));
  assert.equal(l512.schluss, 1);
  // größere Länge im Textkopf (16 Bit): sofort schluss
  const gross = lauf(rahmen(1, Buffer.alloc(0), { laenge: 600 }).subarray(0, 4));
  assert.equal(gross.schluss, 1);
});

test('Text ohne FIN und Fortsetzung einer Textnachricht: schluss', () => {
  const a = lauf(text(MSE, { fin: false }));
  assert.equal(a.aus.length, 0);
  assert.equal(a.schluss, 1);
  // Fortsetzung ohne vorherige Binärnachricht (also einer Textnachricht)
  const b = lauf(rahmen(0, Buffer.from('abc')));
  assert.equal(b.aus.length, 0);
  assert.equal(b.schluss, 1);
  // Text mitten in einer fragmentierten Binärnachricht
  const c = lauf(Buffer.concat([rahmen(2, Buffer.from('ab'), { fin: false }), text(MSE)]));
  assert.ok(c.aus.equals(rahmen(2, Buffer.from('ab'), { fin: false })));
  assert.equal(c.schluss, 1);
  // neue Binärnachricht, obwohl die vorige nicht beendet ist
  const d = lauf(Buffer.concat([rahmen(2, Buffer.from('ab'), { fin: false }), rahmen(2, Buffer.from('cd'))]));
  assert.equal(d.schluss, 1);
  assert.ok(!d.aus.includes(Buffer.from('cd')));
});

test('Binär mit 5, 300 und 70000 Bytes: ganz, in zufälligen Stücken, byteweise – Ausgabe bytegleich', () => {
  for (const n of [0, 5, 125, 126, 300, 65535, 65536, 70000]) {
    const nutz = Buffer.alloc(n); for (let i = 0; i < n; i++) nutz[i] = (i * 31 + 7) & 255;
    const e = rahmen(2, nutz);
    for (const art of [...ART, 17, 99]) {
      if (art === 'byte' && n > 1000) continue; // nur zur Laufzeit gekürzt, die Logik ist gleich
      const l = lauf(e, { stuecke: art });
      assert.ok(l.aus.equals(e), `${n} ${art}`);
      assert.equal(l.schluss, 0);
    }
  }
  // 70000 Bytes byteweise einmal vollständig
  const n70 = Buffer.alloc(70000, 0x5a);
  const e70 = rahmen(2, n70);
  assert.ok(lauf(e70, { stuecke: 'byte' }).aus.equals(e70));
});

test('Binärnutzlast wird nicht zwischengepuffert: Bytes kommen sofort, auch bevor der Rahmen vollständig ist', () => {
  const nutz = Buffer.alloc(1000, 1);
  const e = rahmen(2, nutz);
  const aus = [];
  const r = erstelle({ weiter: (b) => { aus.push(Buffer.from(b)); }, schluss: () => {} });
  r.schreibe(e.subarray(0, 4 + 100));
  assert.equal(Buffer.concat(aus).length, 104, 'Kopf und die ersten 100 Bytes sind schon draußen');
  r.schreibe(e.subarray(104));
  assert.ok(Buffer.concat(aus).equals(e));
});

test('Mehrere Rahmen in einem Strom, bunt gemischt', () => {
  const teile = [rahmen(2, Buffer.from('eins')), text(MSE), rahmen(9, Buffer.from('p')), rahmen(2, Buffer.alloc(300, 7)), rahmen(10, Buffer.alloc(0))];
  const erwartet = Buffer.concat([teile[0], teile[1], Buffer.from([0x89, 0]), teile[3], Buffer.from([0x8a, 0])]);
  for (const art of [...ART, 5]) {
    const l = lauf(Buffer.concat(teile), { stuecke: art });
    assert.ok(l.aus.equals(erwartet), String(art));
    assert.equal(l.schluss, 0);
  }
});

test('fragmentierte Binärnachricht: 2 ohne FIN, Fortsetzung 0 ohne FIN, 0 mit FIN – unverändert; danach wieder neue Nachricht', () => {
  const e = Buffer.concat([rahmen(2, Buffer.from('aaa'), { fin: false }), rahmen(0, Buffer.from('bbb'), { fin: false }), rahmen(0, Buffer.from('ccc')), rahmen(2, Buffer.from('neu'))]);
  for (const art of ART) {
    const l = lauf(e, { stuecke: art });
    assert.ok(l.aus.equals(e), art);
    assert.equal(l.schluss, 0);
  }
  // Steuerrahmen (Ping) mitten in einer fragmentierten Nachricht ist erlaubt
  const m = Buffer.concat([rahmen(2, Buffer.from('aa'), { fin: false }), rahmen(9, Buffer.from('x')), rahmen(0, Buffer.from('bb'))]);
  const l = lauf(m);
  assert.ok(l.aus.equals(Buffer.concat([rahmen(2, Buffer.from('aa'), { fin: false }), Buffer.from([0x89, 0]), rahmen(0, Buffer.from('bb'))])));
  assert.equal(l.schluss, 0);
});

test('Close mit Grundtext: genau 88 00 an das Tablet, dann schluss; nichts mehr danach', () => {
  const close = rahmen(8, Buffer.concat([Buffer.from([0x03, 0xe8]), Buffer.from(`Grund ${GEHEIM}`)]));
  for (const art of ART) {
    const l = lauf(Buffer.concat([close, rahmen(2, Buffer.from('danach'))]), { stuecke: art });
    assert.ok(l.aus.equals(Buffer.from([0x88, 0x00])), art);
    assert.equal(l.schluss, 1, art);
  }
  const leer = lauf(rahmen(8, Buffer.alloc(0)));
  assert.ok(leer.aus.equals(Buffer.from([0x88, 0x00])));
  assert.equal(leer.schluss, 1);
  // Close ohne FIN: schluss ohne Close-Rahmen
  const ohne = lauf(rahmen(8, Buffer.alloc(0), { fin: false }));
  assert.equal(ohne.aus.length, 0);
  assert.equal(ohne.schluss, 1);
});

test('Ping und Pong: nur leere Rahmen gehen weiter, die Nutzlast nicht', () => {
  for (const art of ART) {
    const p = lauf(rahmen(9, Buffer.from(`nutz ${GEHEIM}`.slice(0, 125))), { stuecke: art });
    assert.ok(p.aus.equals(Buffer.from([0x89, 0x00])), art);
    assert.equal(p.schluss, 0);
    const q = lauf(rahmen(10, Buffer.from('x')), { stuecke: art });
    assert.ok(q.aus.equals(Buffer.from([0x8a, 0x00])), art);
    const z = lauf(Buffer.concat([rahmen(9, Buffer.alloc(125, 1)), rahmen(2, Buffer.from('b'))]), { stuecke: art });
    assert.ok(z.aus.equals(Buffer.concat([Buffer.from([0x89, 0]), rahmen(2, Buffer.from('b'))])), art);
  }
  // mehr als 125 Bytes oder ohne FIN: schluss
  const lang = lauf(rahmen(9, Buffer.alloc(126)));
  assert.equal(lang.schluss, 1);
  assert.equal(lang.aus.length, 0);
  assert.equal(lauf(rahmen(10, Buffer.alloc(2), { fin: false })).schluss, 1);
  assert.equal(lauf(rahmen(8, Buffer.alloc(200))).schluss, 1);
});

test('Maske, RSV-Bits, unbekannter Opcode, riesige Länge: schluss ohne Ausgabe', () => {
  const faelle = {
    'Maske binär': rahmen(2, Buffer.from('abc'), { maske: true }),
    'Maske text': text(MSE, { maske: true }),
    'RSV1': rahmen(2, Buffer.from('abc'), { rsv: 4 }),
    'RSV2': rahmen(2, Buffer.from('abc'), { rsv: 2 }),
    'RSV3': rahmen(2, Buffer.from('abc'), { rsv: 1 }),
    'Opcode 3': rahmen(3, Buffer.from('abc')),
    'Opcode 7': rahmen(7, Buffer.alloc(0)),
    'Opcode 11': rahmen(11, Buffer.alloc(0)),
    'Opcode 15': rahmen(15, Buffer.alloc(0)),
    '64 Bit über 2^31': rahmen(2, Buffer.alloc(0), { laenge: 2 ** 31 + 1 }).subarray(0, 10),
    '64 Bit 2^32': rahmen(2, Buffer.alloc(0), { laenge: 2 ** 32 }).subarray(0, 10),
    '64 Bit 2^53': rahmen(2, Buffer.alloc(0), { laenge: 2 ** 53 - 1 }).subarray(0, 10),
    '64 Bit oberstes Bit': Buffer.concat([Buffer.from([0x82, 127, 0x80, 0, 0, 0, 0, 0, 0, 1])]),
  };
  for (const [name, e] of Object.entries(faelle)) {
    for (const art of ART) {
      const l = lauf(e, { stuecke: art });
      assert.equal(l.aus.length, 0, `${name} ${art}`);
      assert.equal(l.schluss, 1, `${name} ${art}`);
    }
  }
  // 64-Bit-Länge bis 2^31 ist erlaubt: Kopf geht sofort durch
  const ok = lauf(rahmen(2, Buffer.alloc(0), { laenge: 2 ** 31 }).subarray(0, 10));
  assert.equal(ok.schluss, 0);
  assert.equal(ok.aus.length, 10);
  // 64-Bit-Länge, die klein genug für 16 Bit wäre, ist nicht verboten
  const klein = Buffer.concat([Buffer.from([0x82, 127, 0, 0, 0, 0, 0, 0, 0, 3]), Buffer.from('abc')]);
  assert.ok(lauf(klein).aus.equals(klein));
});

test('nach schluss kommt nichts mehr, auch kein zweites schluss', () => {
  const bad = text(JSON.stringify({ type: 'error', value: GEHEIM }));
  const gut = rahmen(2, Buffer.from('gut'));
  for (const art of ART) {
    const l = lauf(Buffer.concat([bad, gut, bad, gut]), { stuecke: art });
    assert.equal(l.aus.length, 0, art);
    assert.equal(l.schluss, 1, art);
  }
  const aus = [];
  let s = 0;
  const r = erstelle({ weiter: (b) => { aus.push(b); }, schluss: () => { s += 1; } });
  r.schreibe(bad);
  r.schreibe(gut);
  r.schreibe(rahmen(8, Buffer.alloc(0)));
  r.schreibe(Buffer.from([0xff]));
  assert.equal(aus.length, 0);
  assert.equal(s, 1);
});

test('Rückgabe von schreibe: false, sobald weiter false meldet (Rückstau); sonst true', () => {
  const e = rahmen(2, Buffer.from('abc'));
  assert.equal(lauf(e, { rueck: false }).ergebnisse[0], false);
  assert.equal(lauf(e, { rueck: true }).ergebnisse[0], true);
  assert.equal(lauf(e).ergebnisse[0], true);
});

test('mse-Nachricht wird neu gebaut: doppelte Schlüssel oder Leerraum im Original kommen nie beim Tablet an', () => {
  const gut = 'video/mp4; codecs="avc1.640029"';
  const erwartet = text(JSON.stringify({ type: 'mse', value: gut }));
  for (const roh of [
    `{"type":"error","value":"${GEHEIM}","type":"mse","value":${JSON.stringify(gut)}}`,
    `{ "value" : ${JSON.stringify(gut)} ,\n "type" : "mse" }`,
  ]) {
    const l = lauf(text(roh));
    assert.equal(l.schluss, 0, roh.slice(0, 20));
    assert.ok(l.aus.equals(erwartet), 'kanonische Form');
    assert.equal(l.aus.includes(Buffer.from(GEHEIM)), false);
  }
});
