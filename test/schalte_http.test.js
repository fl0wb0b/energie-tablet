'use strict';
// POST /api/schalte: der einzige Weg mit POST. Methode, Herkunft (Origin = eigener Host), Inhaltstyp, Größe, Form;
// die Antwort bestätigt nur das Absenden. Alles gegen einen Server auf 127.0.0.1 mit nachgebildetem schalte().
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const server = require('../src/server.js');

const TMP = path.join(__dirname, 'tmp', 'schalte-http-test');
let s;
let antwort = { status: 200 };
const aufrufe = [];

function anfrage({ methode = 'POST', weg = '/api/schalte', koerper, koepfe = {} }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: s.port, method: methode, path: weg, agent: false, headers: koepfe }, (res) => {
      const teile = [];
      res.on('data', (d) => teile.push(d));
      res.on('end', () => {
        const text = Buffer.concat(teile).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* kein JSON */ }
        resolve({ status: res.statusCode, kopf: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (koerper !== undefined) req.write(koerper);
    req.end();
  });
}
const eigen = () => `http://127.0.0.1:${s.port}`;
const gut = (koerper, mehr = {}) => anfrage({ koerper, koepfe: { 'Content-Type': 'application/json', Origin: eigen(), ...mehr } });

test.before(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(path.join(TMP, 'index.html'), '<!doctype html><title>x</title>');
  s = await server.starte({
    E: { adresse: '127.0.0.1', port: 0 },
    stand: () => ({ t: 1 }),
    tick: () => Date.now(),
    seitenOrdner: TMP,
    schalte: (name, wert) => { aufrufe.push([name, wert]); if (antwort === 'wirft') throw new Error('x'); return antwort; },
  });
});
test.after(async () => {
  await s.stopp();
  fs.rmSync(TMP, { recursive: true, force: true });
});

test('POST mit richtigem Inhalt: 200 {"ok":true}; Name und Wert gehen unverändert an schalte', async () => {
  aufrufe.length = 0;
  for (const [koerper, name, wert] of [
    ['{"name":"Klingel","wert":1}', 'Klingel', 1],
    ['{"name":"Kinderzimmer Boost","wert":"druck"}', 'Kinderzimmer Boost', 'druck'],
    ['{"wert":23.5,"name":"Kinderzimmer"}', 'Kinderzimmer', 23.5],
  ]) {
    const r = await gut(koerper);
    assert.equal(r.status, 200, koerper);
    assert.deepEqual(r.json, { ok: true });
    assert.deepEqual(aufrufe.at(-1), [name, wert]);
    assert.equal(r.kopf['content-security-policy'], "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'", 'CSP unverändert');
    assert.equal(r.kopf['cache-control'], 'no-store');
  }
  const r = await gut('{"name":"Klingel","wert":0}', { 'Content-Type': 'application/json; charset=utf-8' });
  assert.equal(r.status, 200);
});

test('GET und HEAD auf /api/schalte: 405 mit Allow POST; andere Wege mit POST weiter 405', async () => {
  for (const m of ['GET', 'HEAD', 'PUT', 'DELETE']) {
    const r = await anfrage({ methode: m });
    assert.equal(r.status, 405, m);
    assert.equal(r.kopf.allow, 'POST');
  }
  for (const w of ['/api/stand', '/', '/api/schalte/x', '/api/Schalte', '/api/schalte/', '//api/schalte']) {
    const r = await anfrage({ weg: w, koerper: '{"name":"Klingel","wert":1}', koepfe: { 'Content-Type': 'application/json', Origin: eigen() } });
    assert.equal(r.status, 405, w);
    assert.equal(r.kopf.allow, 'GET, HEAD', w);
  }
});

test('Origin fehlt oder passt nicht zum eigenen Host: 403, schalte wird nicht aufgerufen', async () => {
  aufrufe.length = 0;
  const k = '{"name":"Klingel","wert":1}';
  for (const origin of [undefined, 'null', '', `http://127.0.0.2:${s.port}`, `http://127.0.0.1:${s.port + 1}`, `https://127.0.0.1:${s.port}`,
    'http://127.0.0.1', `http://127.0.0.1:${s.port}/`, `http://localhost:${s.port}`, 'http://boese.example', `http://127.0.0.1:${s.port}.boese.example`]) {
    const koepfe = { 'Content-Type': 'application/json' };
    if (origin !== undefined) koepfe.Origin = origin;
    const r = await anfrage({ koerper: k, koepfe });
    assert.equal(r.status, 403, String(origin));
  }
  // Host ist ein Name (Umleitung über DNS): auch mit passendem Origin abgelehnt
  const r = await anfrage({ koerper: k, koepfe: { 'Content-Type': 'application/json', Host: `boese.example:${s.port}`, Origin: `http://boese.example:${s.port}` } });
  assert.equal(r.status, 403);
  assert.deepEqual(aufrufe, []);
});

test('falscher Inhaltstyp, kaputtes JSON, falsche Form: 400; Rumpf über 256 Byte: 413', async () => {
  aufrufe.length = 0;
  for (const typ of [undefined, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/jsonx', 'application/json5']) {
    const koepfe = { Origin: eigen() };
    if (typ) koepfe['Content-Type'] = typ;
    assert.equal((await anfrage({ koerper: '{"name":"Klingel","wert":1}', koepfe })).status, 400, String(typ));
  }
  for (const k of ['', '{', 'null', '[]', '"Klingel"', '{"name":"Klingel"}', '{"wert":1}', '{"name":"Klingel","wert":1,"instanz":102}',
    '{"name":"Klingel","wert":1,"thema":"W/x"}', '{"name":5,"wert":1}', '{"name":"Klingel","wert":{"a":1}}', '{"name":"Klingel","wert":[1]}', '{"name":"Klingel","wert":null}',
    '{"name":"Klingel","wert":true}', '{"__proto__":{"x":1},"name":"Klingel","wert":1}']) {
    assert.equal((await gut(k)).status, 400, k);
  }
  assert.deepEqual(aufrufe, []);
  const gross = JSON.stringify({ name: 'Klingel', wert: 1, x: 'y'.repeat(240) });
  assert.ok(Buffer.byteLength(gross) > 256);
  assert.equal((await gut(gross)).status, 413);
  assert.equal((await gut('x'.repeat(5000))).status, 413);
  const genau = JSON.stringify({ name: 'K'.repeat(256 - 20), wert: 1 });
  assert.equal(Buffer.byteLength(genau), 256);
  assert.equal((await gut(genau)).status, 200, '256 Byte gehen');
});

test('Antwort von schalte: 400/404/429/503 weitergereicht mit {"ok":false}; Wurf → 503', async () => {
  for (const st of [400, 404, 429, 503]) {
    antwort = { status: st };
    const r = await gut('{"name":"Klingel","wert":1}');
    assert.equal(r.status, st);
    assert.deepEqual(r.json, { ok: false });
  }
  antwort = 'wirft';
  assert.equal((await gut('{"name":"Klingel","wert":1}')).status, 503);
  antwort = { status: 'komisch' };
  assert.equal((await gut('{"name":"Klingel","wert":1}')).status, 503);
  antwort = { status: 200 };
});

test('ohne schalte (keine Schalter): POST /api/schalte → 404, GET → 405', async () => {
  const s2 = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({}), tick: () => Date.now(), seitenOrdner: TMP });
  try {
    const p = (m, koepfe) => new Promise((ok, nein) => {
      const req = http.request({ host: '127.0.0.1', port: s2.port, method: m, path: '/api/schalte', agent: false, headers: koepfe }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); });
      req.on('error', nein);
      if (m === 'POST') req.write('{"name":"Klingel","wert":1}');
      req.end();
    });
    assert.equal(await p('POST', { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${s2.port}` }), 404);
    assert.equal(await p('GET', {}), 405);
  } finally { await s2.stopp(); }
});

test('Wallbox über denselben Weg: {ladepunkt, modus} und {ladepunkt, ziel} gehen an wallbox; 200/403/502 weitergereicht; andere Formen 400', async () => {
  const an = [];
  let wb = { status: 200 };
  const s3 = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({}), tick: () => Date.now(), seitenOrdner: TMP,
    wallbox: async (b) => { an.push(b); await new Promise((r) => setTimeout(r, 20)); return wb; } });
  const p = (koerper, origin = `http://127.0.0.1:${s3.port}`) => new Promise((ok, nein) => {
    const req = http.request({ host: '127.0.0.1', port: s3.port, method: 'POST', path: '/api/schalte', agent: false, headers: { 'Content-Type': 'application/json', Origin: origin } },
      (res) => { const t = []; res.on('data', (d) => t.push(d)); res.on('end', () => ok({ status: res.statusCode, text: Buffer.concat(t).toString() })); });
    req.on('error', nein);
    req.end(koerper);
  });
  try {
    assert.deepEqual(await p('{"ladepunkt":"Garage","modus":"now"}'), { status: 200, text: '{"ok":true}' });
    assert.deepEqual(await p('{"ziel":80,"ladepunkt":"EV Charger"}'), { status: 200, text: '{"ok":true}' });
    assert.deepEqual(an, [{ ladepunkt: 'Garage', modus: 'now' }, { ladepunkt: 'EV Charger', ziel: 80 }]);
    for (const st of [400, 403, 404, 429, 502, 503]) { wb = { status: st }; assert.equal((await p('{"ladepunkt":"Garage","modus":"pv"}')).status, st); }
    wb = { status: 200 };
    assert.equal((await p('{"ladepunkt":"Garage","modus":"pv"}', 'http://boese.example')).status, 403, 'Herkunft');
    const n = an.length;
    for (const k of ['{"ladepunkt":"Garage"}', '{"ladepunkt":"Garage","modus":"now","ziel":80}', '{"ladepunkt":"Garage","modus":1}', '{"ladepunkt":"Garage","ziel":"80"}',
      '{"ladepunkt":"","modus":"now"}', `{"ladepunkt":"${'x'.repeat(61)}","modus":"now"}`, '{"ladepunkt":5,"modus":"now"}', '{"ladepunkt":"Garage","modus":"now","n":4}',
      '{"ladepunkt":"Garage","ziel":null}', '{"ladepunkt":"Garage","pfad":"/api/batterymode"}', '{"modus":"now"}']) {
      assert.equal((await p(k)).status, 400, k);
    }
    assert.equal(an.length, n);
    // Venus-Form ohne schalte: 404 (die Wallbox nimmt sie nicht)
    assert.equal((await p('{"name":"Klingel","wert":1}')).status, 404);
  } finally { await s3.stopp(); }
});

test('Geräte über denselben Weg: {geraet, an} und {geraet, helligkeit} gehen an geraet; 403/502/503 weitergereicht; andere Formen 400', async () => {
  const an = [];
  let gr = { status: 200 };
  const s4 = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({}), tick: () => Date.now(), seitenOrdner: TMP,
    geraet: async (b) => { an.push(b); return gr; } });
  const p = (koerper) => new Promise((ok, nein) => {
    const req = http.request({ host: '127.0.0.1', port: s4.port, method: 'POST', path: '/api/schalte', agent: false, headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${s4.port}` } },
      (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); });
    req.on('error', nein);
    req.end(koerper);
  });
  try {
    assert.equal(await p('{"geraet":"Sofa","an":true}'), 200);
    assert.equal(await p('{"helligkeit":40,"geraet":"LED-Streifen"}'), 200);
    assert.deepEqual(an, [{ geraet: 'Sofa', an: true }, { geraet: 'LED-Streifen', helligkeit: 40 }]);
    for (const st of [400, 403, 429, 502, 503]) { gr = { status: st }; assert.equal(await p('{"geraet":"Sofa","an":false}'), st); }
    gr = { status: 200 };
    const n = an.length;
    for (const k of ['{"geraet":"Sofa"}', '{"geraet":"Sofa","an":1}', '{"geraet":"Sofa","an":"true"}', '{"geraet":"Sofa","an":true,"helligkeit":5}', '{"geraet":"Sofa","an":true,"host":"192.0.2.1"}',
      '{"geraet":"","an":true}', '{"geraet":5,"an":true}', '{"geraet":"Sofa","helligkeit":"50"}', '{"geraet":"Sofa","helligkeit":null}', '{"geraet":"Sofa","pfad":"/reboot"}', '{"geraet":"Sofa","an":true,"kanal":3}']) {
      assert.equal(await p(k), 400, k);
    }
    assert.equal(an.length, n);
    assert.equal(await p('{"ladepunkt":"Garage","modus":"now"}'), 404, 'ohne wallbox');
  } finally { await s4.stopp(); }
});
