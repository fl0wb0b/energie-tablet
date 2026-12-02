'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const server = require('../src/server.js');

const TMP = path.join(__dirname, 'tmp', 'server-test');
const SEITE = path.join(TMP, 'seite');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const STAND = { t: 1234567, ringe: [] };
const WEBP = ['anlage', 'anlage_aus', 'luefter'];
const GEBACKEN = ['wp', 'wallbox', 'netz', 'pv', 'haus', 'speicher'];
const WETTER = ['wolke0', 'wolke1', 'wolke2', 'wolke3', 'wolke4', 'wolke5', 'mond'];

let s;
let tickWert;
let standFn;

function anfrage(methode, weg) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: s.port, method: methode, path: weg, agent: false }, (res) => {
      const teile = [];
      res.on('data', (d) => teile.push(d));
      res.on('end', () => {
        const roh = Buffer.concat(teile);
        let json = null;
        try { json = JSON.parse(roh.toString('utf8')); } catch { /* kein JSON */ }
        resolve({ status: res.statusCode, kopf: res.headers, roh, text: roh.toString('utf8'), json });
      });
    });
    req.on('error', reject);
    req.end();
  });
}
const get = (weg) => anfrage('GET', weg);

test.before(async () => {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(path.join(SEITE, 'schrift'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'index.html'), '<!doctype html><title>x</title><p>Hallo</p>');
  fs.writeFileSync(path.join(SEITE, 'stil.css'), 'body{margin:0}');
  fs.writeFileSync(path.join(SEITE, 'modell.mjs'), 'export const a = 1;');
  fs.writeFileSync(path.join(SEITE, 'schrift', 'x.woff2'), Buffer.from([1, 2, 3, 4]));
  fs.writeFileSync(path.join(SEITE, 'geheim.txt'), 'nein');
  fs.writeFileSync(path.join(SEITE, 'detail.mjs'), 'export const d = 1;');
  fs.writeFileSync(path.join(SEITE, 'detailmodell.mjs'), 'export const m = 1;');
  fs.writeFileSync(path.join(SEITE, 'schaltmodell.mjs'), 'export const k = 1;');
  fs.writeFileSync(path.join(SEITE, 'beispiel.mjs'), 'export const b = 1;');
  fs.mkdirSync(path.join(SEITE, 'bild'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'model3.png'), PNG);
  fs.writeFileSync(path.join(SEITE, 'bild', 'modely.png'), Buffer.concat([PNG, Buffer.from([9])]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'fremd.png'), PNG);
  // Anlagenbild der Wärmepumpe: drei feste Dateien, dazu Fremdes im selben Ordner und daneben
  fs.mkdirSync(path.join(SEITE, 'bild', 'wp'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'eis.webp'), Buffer.from([0x52, 0x49, 0x46, 0x46, 9]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'eis.png'), Buffer.from([1]));
  WEBP.forEach((n, i) => fs.writeFileSync(path.join(SEITE, 'bild', 'wp', `${n}.webp`), Buffer.from([0x52, 0x49, 0x46, 0x46, i])));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wp', 'fremd.webp'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wp', 'anlage.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'anlage.webp'), Buffer.from([2]));
  // Anlage in 3D: ein festes Modell, dazu Fremdes daneben
  fs.writeFileSync(path.join(SEITE, 'bild', 'wp', 'modell.bin'), Buffer.from([7, 0, 255, 3]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wp', 'modell.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'wp', 'fremd.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'modell.bin'), Buffer.from([2]));
  fs.writeFileSync(path.join(SEITE, 'wp3d.mjs'), 'export const w = 1;');
  fs.writeFileSync(path.join(SEITE, 'wp3dmodell.mjs'), 'export const r = 1;');
  fs.writeFileSync(path.join(SEITE, 'wp3dprobe.mjs'), 'export const p = 1;');
  // Wallbox in 3D: ein festes Modell, dazu Fremdes daneben
  fs.mkdirSync(path.join(SEITE, 'bild', 'wallbox'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'wallbox', 'modell.bin'), Buffer.from([5, 4, 0, 9]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wallbox', 'modell.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'wallbox', 'fremd.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wallbox', 'anlage.webp'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'wb3d.mjs'), 'export const b = 1;');
  fs.writeFileSync(path.join(SEITE, 'wb3dmodell.mjs'), 'export const c = 1;');
  fs.writeFileSync(path.join(SEITE, 'wb3dprobe.mjs'), 'export const p = 1;');
  // Netz in 3D: ein festes Modell, dazu Fremdes daneben
  fs.mkdirSync(path.join(SEITE, 'bild', 'netz'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'netz', 'modell.bin'), Buffer.from([3, 1, 4, 1, 5]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'netz', 'modell.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'netz', 'fremd.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'netz3d.mjs'), 'export const n = 1;');
  fs.writeFileSync(path.join(SEITE, 'netz3dmodell.mjs'), 'export const m = 1;');
  fs.writeFileSync(path.join(SEITE, 'netz3dprobe.mjs'), 'export const p = 1;');
  // PV in 3D: ein festes Modell, dazu Fremdes daneben
  fs.mkdirSync(path.join(SEITE, 'bild', 'pv'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'pv', 'modell.bin'), Buffer.from([2, 7, 1, 8]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'pv', 'modell.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'pv', 'fremd.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'pv3d.mjs'), 'export const v = 1;');
  fs.writeFileSync(path.join(SEITE, 'pv3dmodell.mjs'), 'export const w = 1;');
  fs.writeFileSync(path.join(SEITE, 'pv3dprobe.mjs'), 'export const p = 1;');
  // Haus in 3D: ein festes Modell, dazu Fremdes daneben
  fs.mkdirSync(path.join(SEITE, 'bild', 'haus'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'haus', 'modell.bin'), Buffer.from([3, 1, 4, 1, 5]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'haus', 'modell.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'haus', 'fremd.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'haus3d.mjs'), 'export const h = 1;');
  fs.writeFileSync(path.join(SEITE, 'haus3dmodell.mjs'), 'export const hm = 1;');
  fs.writeFileSync(path.join(SEITE, 'haus3dprobe.mjs'), 'export const p = 1;');
  // Speicher in 3D: ein festes Modell, dazu Fremdes daneben
  fs.mkdirSync(path.join(SEITE, 'bild', 'speicher'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'bild', 'speicher', 'modell.bin'), Buffer.from([2, 7, 1, 8, 2]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'speicher', 'modell.json'), '{}');
  fs.writeFileSync(path.join(SEITE, 'bild', 'speicher', 'fremd.bin'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'speicher3d.mjs'), 'export const s = 1;');
  fs.writeFileSync(path.join(SEITE, 'speicher3dmodell.mjs'), 'export const sm = 1;');
  fs.writeFileSync(path.join(SEITE, 'speicher3dprobe.mjs'), 'export const p = 1;');
  // Gebackenes Licht: je Ansicht ao.bin, außer wp schatten.png, dazu Fremdes daneben (auch ein schatten.png bei wp)
  GEBACKEN.forEach((n, i) => {
    fs.writeFileSync(path.join(SEITE, 'bild', n, 'ao.bin'), Buffer.from([i, 255, 0, 128]));
    fs.writeFileSync(path.join(SEITE, 'bild', n, 'schatten.png'), Buffer.concat([PNG, Buffer.from([i])]));
    fs.writeFileSync(path.join(SEITE, 'bild', n, 'ao.json'), '{}');
    fs.writeFileSync(path.join(SEITE, 'bild', n, 'schatten.webp'), Buffer.from([1]));
  });
  fs.writeFileSync(path.join(SEITE, 'bild', 'ao.bin'), Buffer.from([9]));
  // Wetter in 3D: sechs Wolkenbilder und die Mondsichel, dazu Fremdes im selben Ordner und daneben, und die beiden Module
  fs.mkdirSync(path.join(SEITE, 'bild', 'wetter'), { recursive: true });
  WETTER.forEach((n, i) => fs.writeFileSync(path.join(SEITE, 'bild', 'wetter', `${n}.webp`), Buffer.from([0x52, 0x49, 0x46, 0x46, 40 + i])));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wetter', 'wolke6.webp'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wetter', 'wolke0.png'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wetter', 'sonne.webp'), Buffer.from([1]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'wolke0.webp'), Buffer.from([2]));
  fs.writeFileSync(path.join(SEITE, 'bild', 'mond.webp'), Buffer.from([2]));
  fs.writeFileSync(path.join(SEITE, 'wetter3d.mjs'), 'export const we = 1;');
  fs.writeFileSync(path.join(SEITE, 'wetter3dmodell.mjs'), 'export const wm = 1;');
  fs.writeFileSync(path.join(SEITE, 'wetter3dprobe.mjs'), 'export const p = 1;');
  fs.mkdirSync(path.join(SEITE, 'ton'), { recursive: true });
  fs.writeFileSync(path.join(SEITE, 'ton', 'muell.mp3'), Buffer.from([0xff, 0xfb, 1, 2]));
  fs.writeFileSync(path.join(SEITE, 'ton', 'fremd.mp3'), Buffer.from([0xff, 0xfb, 3]));
  tickWert = Date.now();
  standFn = () => STAND;
  s = await server.starte({
    E: { adresse: '127.0.0.1', port: 0 },
    stand: () => standFn(),
    tick: () => tickWert,
    seitenOrdner: SEITE,
  });
});
test.after(async () => {
  await s.stopp();
  fs.rmSync(TMP, { recursive: true, force: true });
});

test('Stand als JSON ohne Zwischenspeicher', async () => {
  const r = await get('/api/stand');
  assert.equal(r.status, 200);
  assert.equal(r.json.t, STAND.t);
  assert.equal(r.kopf['content-type'], 'application/json; charset=utf-8');
  assert.equal(r.kopf['cache-control'], 'no-store');
});

test('Seite und Köpfe', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'text/html; charset=utf-8');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['content-security-policy'], "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'");
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.equal(r.kopf['referrer-policy'], 'no-referrer');
  assert.match(r.text, /Hallo/);
});

test('statische Dateien mit Inhaltstyp, Abfrageteil wird abgeschnitten', async () => {
  const c = await get('/stil.css?x=1');
  assert.equal(c.status, 200);
  assert.equal(c.kopf['content-type'], 'text/css; charset=utf-8');
  assert.equal(c.text, 'body{margin:0}');
  const m = await get('/modell.mjs');
  assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
  const f = await get('/schrift/x.woff2');
  assert.equal(f.status, 200);
  assert.equal(f.kopf['content-type'], 'font/woff2');
  assert.deepEqual([...f.roh], [1, 2, 3, 4]);
});

test('Detailansichten: detail.mjs und detailmodell.mjs werden geliefert, beispiel.mjs (Entwurf) nicht', async () => {
  for (const p of ['/detail.mjs', '/detailmodell.mjs', '/schaltmodell.mjs']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.kopf['content-type'], 'text/javascript; charset=utf-8');
  }
  assert.equal((await get('/beispiel.mjs')).status, 404);
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'seite', 'beispiel.mjs')), 'beispiel.mjs liegt nicht im Repo');
});

test('fehlende feste Datei und fehlende Schrift: 404 mit Köpfen', async () => {
  for (const p of ['/bewegung.mjs', '/schrift/fehlt.woff2']) {
    const r = await get(p);
    assert.equal(r.status, 404, p);
    assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  }
});

test('Pfadtricks und fremde Wege: 404', async () => {
  for (const p of ['/../package.json', '/%2e%2e/src/main.js', '/src/main.js', '/bild/../../x.png', '/bild/MODEL3.png',
    '/api/stand/x', '/geheim.txt', '/schrift/../x.woff2', '/schrift/%2e%2e.woff2', '/schrift/a.b.woff2', '/index.html', '/bild/model3.png/x']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('andere Methoden: 405 mit Köpfen', async () => {
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const r = await anfrage(m, '/api/stand');
    assert.equal(r.status, 405, m);
    assert.equal(r.kopf['x-content-type-options'], 'nosniff');
    assert.equal(r.kopf['referrer-policy'], 'no-referrer');
    assert.ok(r.kopf['content-security-policy']);
  }
});

test('HEAD wie GET, aber ohne Körper', async () => {
  const g = await get('/stil.css');
  const h = await anfrage('HEAD', '/stil.css');
  assert.equal(h.status, 200);
  assert.equal(h.kopf['content-type'], g.kopf['content-type']);
  assert.equal(h.roh.length, 0);
  const a = await anfrage('HEAD', '/api/stand');
  assert.equal(a.status, 200);
  assert.equal(a.roh.length, 0);
});

test('Bild: model3 und modely aus der festen Liste unter seite/bild', async () => {
  const r = await get('/bild/model3.png');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'image/png');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.deepEqual([...r.roh], [...PNG]);
  assert.equal((await get('/bild/modely.png')).roh.length, PNG.length + 1);
});

test('Bild: Name nicht in der Liste: 404, auch wenn die Datei da ist', async () => {
  assert.equal((await get('/bild/unbekannt.png')).status, 404);
  assert.equal((await get('/bild/fremd.png')).status, 404);
  assert.equal((await get('/bild/model3-2024-base.png')).status, 404);
});

test('Bild: Anlagenbild der Wärmepumpe – genau drei WebP-Dateien unter festen Wegen, image/webp, sonst nichts aus dem Ordner', async () => {
  for (const [i, n] of WEBP.entries()) {
    const r = await get(`/bild/wp/${n}.webp`);
    assert.equal(r.status, 200, n);
    assert.equal(r.kopf['content-type'], 'image/webp');
    assert.equal(r.kopf['cache-control'], 'no-cache');
    assert.equal(r.kopf['x-content-type-options'], 'nosniff');
    assert.deepEqual([...r.roh], [0x52, 0x49, 0x46, 0x46, i]);
    const k = await anfrage('HEAD', `/bild/wp/${n}.webp`);
    assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  }
  for (const p of ['/bild/wp/fremd.webp', '/bild/wp/anlage.json', '/bild/anlage.webp', '/bild/wp/anlage.png', '/bild/wp/ANLAGE.webp', '/bild/wp/anlage.webp/x',
    '/bild/wp/../model3.png', '/bild/wp/%2e%2e/model3.png', '/bild/wp/', '/bild/wp', '/bild/wp/anlage', '/bild/wp//anlage.webp', '/bild/wp/anlage.webp%00']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('Wallbox in 3D: genau ein Modell unter /bild/wallbox/modell.bin (application/octet-stream) und die beiden Module, sonst nichts', async () => {
  const r = await get('/bild/wallbox/modell.bin');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'application/octet-stream');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [5, 4, 0, 9]);
  const k = await anfrage('HEAD', '/bild/wallbox/modell.bin');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/wallbox/modell.json', '/bild/wallbox/fremd.bin', '/bild/wallbox/anlage.webp', '/bild/wallbox/MODELL.bin', '/bild/wallbox/modell.bin/x',
    '/bild/wallbox//modell.bin', '/bild/wallbox/modell.bin%00', '/bild/wallbox/../wallbox/modell.bin', '/bild/wallbox/%2e%2e/modell.bin', '/bild/wallbox/modell',
    '/bild/wallbox/', '/bild/wallbox', '/bild/wp/../wallbox/modell.bin', '/wb3dprobe.mjs', '/bild/wallbox/wb3d.mjs', '/wallbox/modell.bin']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/wb3d.mjs', 'export const b = 1;'], ['/wb3dmodell.mjs', 'export const c = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('Netz in 3D: genau ein Modell unter /bild/netz/modell.bin (application/octet-stream) und die beiden Module, sonst nichts', async () => {
  const r = await get('/bild/netz/modell.bin');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'application/octet-stream');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [3, 1, 4, 1, 5]);
  const k = await anfrage('HEAD', '/bild/netz/modell.bin');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/netz/modell.json', '/bild/netz/fremd.bin', '/bild/netz/MODELL.bin', '/bild/netz/modell.bin/x', '/bild/netz//modell.bin',
    '/bild/netz/modell.bin%00', '/bild/netz/../netz/modell.bin', '/bild/netz/%2e%2e/modell.bin', '/bild/netz/modell', '/bild/netz/', '/bild/netz',
    '/bild/wp/../netz/modell.bin', '/bild/wallbox/../netz/modell.bin', '/netz3dprobe.mjs', '/bild/netz/netz3d.mjs', '/netz/modell.bin', '/NETZ3D.mjs']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/netz3d.mjs', 'export const n = 1;'], ['/netz3dmodell.mjs', 'export const m = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('PV in 3D: genau ein Modell unter /bild/pv/modell.bin (application/octet-stream) und die beiden Module, sonst nichts', async () => {
  const r = await get('/bild/pv/modell.bin');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'application/octet-stream');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [2, 7, 1, 8]);
  const k = await anfrage('HEAD', '/bild/pv/modell.bin');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/pv/modell.json', '/bild/pv/fremd.bin', '/bild/pv/MODELL.bin', '/bild/pv/modell.bin/x', '/bild/pv//modell.bin',
    '/bild/pv/modell.bin%00', '/bild/pv/../pv/modell.bin', '/bild/pv/%2e%2e/modell.bin', '/bild/pv/modell', '/bild/pv/', '/bild/pv',
    '/bild/netz/../pv/modell.bin', '/bild/wp/../pv/modell.bin', '/pv3dprobe.mjs', '/bild/pv/pv3d.mjs', '/pv/modell.bin', '/PV3D.mjs', '/bild/pv.png']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/pv3d.mjs', 'export const v = 1;'], ['/pv3dmodell.mjs', 'export const w = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('Haus in 3D: genau ein Modell unter /bild/haus/modell.bin (application/octet-stream) und die beiden Module, sonst nichts', async () => {
  const r = await get('/bild/haus/modell.bin');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'application/octet-stream');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [3, 1, 4, 1, 5]);
  const k = await anfrage('HEAD', '/bild/haus/modell.bin');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/haus/modell.json', '/bild/haus/fremd.bin', '/bild/haus/MODELL.bin', '/bild/haus/modell.bin/x', '/bild/haus//modell.bin',
    '/bild/haus/modell.bin%00', '/bild/haus/../haus/modell.bin', '/bild/haus/%2e%2e/modell.bin', '/bild/haus/modell', '/bild/haus/', '/bild/haus',
    '/bild/pv/../haus/modell.bin', '/bild/wp/../haus/modell.bin', '/haus3dprobe.mjs', '/bild/haus/haus3d.mjs', '/haus/modell.bin', '/HAUS3D.mjs', '/bild/haus.png']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/haus3d.mjs', 'export const h = 1;'], ['/haus3dmodell.mjs', 'export const hm = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('Speicher in 3D: genau ein Modell unter /bild/speicher/modell.bin (application/octet-stream) und die beiden Module, sonst nichts', async () => {
  const r = await get('/bild/speicher/modell.bin');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'application/octet-stream');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [2, 7, 1, 8, 2]);
  const k = await anfrage('HEAD', '/bild/speicher/modell.bin');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/speicher/modell.json', '/bild/speicher/fremd.bin', '/bild/speicher/MODELL.bin', '/bild/speicher/modell.bin/x', '/bild/speicher//modell.bin',
    '/bild/speicher/modell.bin%00', '/bild/speicher/../speicher/modell.bin', '/bild/speicher/%2e%2e/modell.bin', '/bild/speicher/modell', '/bild/speicher/', '/bild/speicher',
    '/bild/haus/../speicher/modell.bin', '/bild/akku/modell.bin', '/speicher3dprobe.mjs', '/bild/speicher/speicher3d.mjs', '/speicher/modell.bin', '/SPEICHER3D.mjs',
    '/akku3d.mjs', '/bild/speicher.png']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/speicher3d.mjs', 'export const s = 1;'], ['/speicher3dmodell.mjs', 'export const sm = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('Anlage in 3D: genau ein Modell unter /bild/wp/modell.bin (application/octet-stream) und die beiden Module, sonst nichts', async () => {
  const r = await get('/bild/wp/modell.bin');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'application/octet-stream');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [7, 0, 255, 3]);
  const k = await anfrage('HEAD', '/bild/wp/modell.bin');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/wp/modell.json', '/bild/wp/fremd.bin', '/bild/modell.bin', '/bild/wp/MODELL.bin', '/bild/wp/modell.bin/x', '/bild/wp//modell.bin',
    '/bild/wp/modell.bin%00', '/bild/wp/../wp/modell.bin', '/bild/wp/%2e%2e/modell.bin', '/bild/wp/modell', '/modell.bin', '/wp3dprobe.mjs', '/bild/wp/wp3d.mjs']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/wp3d.mjs', 'export const w = 1;'], ['/wp3dmodell.mjs', 'export const r = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('Gebackenes Licht der 3D-Ansichten: genau ao.bin je Ansicht (application/octet-stream) und schatten.png außer bei wp (image/png), sonst nichts', async () => {
  for (const [i, n] of GEBACKEN.entries()) {
    const a = await get(`/bild/${n}/ao.bin`);
    assert.equal(a.status, 200, n);
    assert.equal(a.kopf['content-type'], 'application/octet-stream');
    assert.equal(a.kopf['cache-control'], 'no-cache');
    assert.equal(a.kopf['x-content-type-options'], 'nosniff');
    assert.deepEqual([...a.roh], [i, 255, 0, 128]);
    const k = await anfrage('HEAD', `/bild/${n}/ao.bin`);
    assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
    const s = await get(`/bild/${n}/schatten.png`);
    if (n === 'wp') { assert.equal(s.status, 404, 'die Wärmepumpe hat kein Schattenbild'); continue; }
    assert.equal(s.status, 200, n);
    assert.equal(s.kopf['content-type'], 'image/png');
    assert.equal(s.kopf['cache-control'], 'no-cache');
    assert.deepEqual([...s.roh], [...PNG, i]);
  }
  for (const p of ['/bild/netz/ao.json', '/bild/netz/AO.bin', '/bild/netz/ao.bin/x', '/bild/netz//ao.bin', '/bild/netz/ao.bin%00', '/bild/netz/../netz/ao.bin',
    '/bild/netz/%2e%2e/ao.bin', '/bild/netz/ao', '/bild/ao.bin', '/ao.bin', '/bild/stern/ao.bin', '/bild/akku/ao.bin', '/bild/netz/schatten.webp',
    '/bild/netz/SCHATTEN.png', '/bild/netz/schatten.png/x', '/bild/netz//schatten.png', '/bild/wp/schatten.png', '/bild/schatten.png', '/schatten.png',
    '/bild/netz/../pv/schatten.png', '/bild/pv/%2e%2e/netz/schatten.png', '/bild/wallbox/ao.bin?x/../../modell.bin']) {
    const r = await get(p);
    if (p.includes('?')) { assert.deepEqual([...r.roh], [GEBACKEN.indexOf('wallbox'), 255, 0, 128], 'Anfrageteil wird nicht Teil des Wegs'); continue; }
    assert.equal(r.status, 404, p);
  }
});

test('Bild: Eisblock der Raumzeile – genau ein fester Weg /bild/eis.webp, image/webp, sonst nichts', async () => {
  const r = await get('/bild/eis.webp');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'image/webp');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [0x52, 0x49, 0x46, 0x46, 9]);
  const k = await anfrage('HEAD', '/bild/eis.webp');
  assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  for (const p of ['/bild/eis.png', '/bild/EIS.webp', '/bild/eis.webp/x', '/bild/eis', '/bild/eis.webp%00', '/bild//eis.webp', '/bild/wp/eis.webp', '/bild/../eis.webp', '/bild/%2e%2e/bild/eis.webp']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('Wetter in 3D: genau die sechs Wolkenbilder und die Mondsichel unter /bild/wetter/ (image/webp) und die beiden Module, sonst nichts', async () => {
  for (const [i, n] of WETTER.entries()) {
    const r = await get(`/bild/wetter/${n}.webp`);
    assert.equal(r.status, 200, n);
    assert.equal(r.kopf['content-type'], 'image/webp');
    assert.equal(r.kopf['cache-control'], 'no-cache');
    assert.equal(r.kopf['x-content-type-options'], 'nosniff');
    assert.deepEqual([...r.roh], [0x52, 0x49, 0x46, 0x46, 40 + i]);
    const k = await anfrage('HEAD', `/bild/wetter/${n}.webp`);
    assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
  }
  for (const p of ['/bild/wetter/wolke6.webp', '/bild/wetter/wolke0.png', '/bild/wetter/sonne.webp', '/bild/wolke0.webp', '/bild/mond.webp', '/bild/wetter/WOLKE0.webp',
    '/bild/wetter/wolke0.webp/x', '/bild/wetter//wolke0.webp', '/bild/wetter/wolke0.webp%00', '/bild/wetter/../wetter/mond.webp', '/bild/wetter/%2e%2e/wetter/mond.webp',
    '/bild/wetter/wolke0', '/bild/wetter/', '/bild/wetter', '/bild/wp/wolke0.webp', '/bild/wetter/../wp/anlage.webp', '/wetter/mond.webp', '/wetter3dprobe.mjs',
    '/bild/wetter/wetter3d.mjs', '/WETTER3D.mjs']) {
    assert.equal((await get(p)).status, 404, p);
  }
  for (const [p, t] of [['/wetter3d.mjs', 'export const we = 1;'], ['/wetter3dmodell.mjs', 'export const wm = 1;']]) {
    const m = await get(p);
    assert.equal(m.status, 200, p);
    assert.equal(m.kopf['content-type'], 'text/javascript; charset=utf-8');
    assert.equal(m.text, t);
  }
});

test('Ton: nur muell.mp3 aus der festen Liste, mit Typ; alles andere unter /ton/ 404', async () => {
  const r = await get('/ton/muell.mp3');
  assert.equal(r.status, 200);
  assert.equal(r.kopf['content-type'], 'audio/mpeg');
  assert.equal(r.kopf['cache-control'], 'no-cache');
  assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  assert.deepEqual([...r.roh], [0xff, 0xfb, 1, 2]);
  for (const p of ['/ton/fremd.mp3', '/ton/../index.html', '/ton/..%2findex.html', '/ton/%2e%2e/index.html', '/ton/muell.wav', '/ton/muell.mp3/x', '/ton/MUELL.mp3', '/ton/', '/ton', '/ton/muell']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('Bild: mitgelieferte Dateien sind PNG mit durchsichtigem Grund', () => {
  for (const [name, b, h] of [['model3', 842, 510], ['modely', 868, 543]]) {
    const d = fs.readFileSync(path.join(__dirname, '..', 'seite', 'bild', `${name}.png`));
    assert.ok(d.subarray(0, 8).equals(PNG.subarray(0, 8)), name);
    assert.equal(d.readUInt32BE(16), b);
    assert.equal(d.readUInt32BE(20), h);
    assert.equal(d[25], 6, `${name}: RGBA`);
  }
});

test('Gesundheit: 200 bei frischem Tick, 503 bei altem', async () => {
  tickWert = Date.now() - 1000;
  const a = await get('/api/gesundheit');
  assert.equal(a.status, 200);
  assert.deepEqual(a.json, { ok: true });
  tickWert = Date.now() - 31000;
  const b = await get('/api/gesundheit');
  assert.equal(b.status, 503);
  assert.deepEqual(b.json, { ok: false });
  tickWert = 0;
  assert.equal((await get('/api/gesundheit')).status, 503);
  tickWert = Date.now();
});

test('stand() wirft: 500, Server läuft weiter', async () => {
  standFn = () => { throw new Error('geheim 192.0.2.10'); };
  const orig = console.log;
  const zeilen = [];
  console.log = (...a) => zeilen.push(a.join(' '));
  try {
    const r = await get('/api/stand');
    assert.equal(r.status, 500);
    assert.deepEqual(r.json, { ok: false });
    assert.equal(r.kopf['x-content-type-options'], 'nosniff');
  } finally { console.log = orig; standFn = () => STAND; }
  assert.equal(zeilen.join('\n').includes('192.0.2.10'), false);
  assert.equal((await get('/api/stand')).status, 200);
});

// Vorlagen für Standbilder: nur mit VORLAGEN=1 beim Start
async function mitVorlagen(wert, fn) {
  const alt = process.env.VORLAGEN;
  if (wert === undefined) delete process.env.VORLAGEN; else process.env.VORLAGEN = wert;
  const srv = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => STAND, tick: () => Date.now(), seitenOrdner: SEITE });
  const vorher = s;
  s = srv;
  try { await fn(); } finally {
    s = vorher;
    await srv.stopp();
    if (alt === undefined) delete process.env.VORLAGEN; else process.env.VORLAGEN = alt;
  }
}

test('Vorlage ohne VORLAGEN=1: 404', async () => {
  await mitVorlagen(undefined, async () => {
    assert.equal((await get('/vorlage/stand_tag.json')).status, 404);
  });
  await mitVorlagen('0', async () => {
    assert.equal((await get('/vorlage/stand_tag.json')).status, 404);
  });
});

test('Vorlage mit VORLAGEN=1: stand_tag 200, Tricks und Unbekanntes 404', async () => {
  await mitVorlagen('1', async () => {
    const r = await get('/vorlage/stand_tag.json');
    assert.equal(r.status, 200);
    assert.equal(r.kopf['content-type'], 'application/json; charset=utf-8');
    assert.equal(r.kopf['x-content-type-options'], 'nosniff');
    assert.equal(r.json.autos[0].name, 'Model 3');
    for (const p of ['/vorlage/../x.json', '/vorlage/%2e%2e/x.json', '/vorlage/../../package.json', '/vorlage/Stand_tag.json',
      '/vorlage/nicht_da.json', '/vorlage/stand-tag.json', '/vorlage/stand_tag.json/x', '/vorlage/zeit.json.json', '/vorlage/.json']) {
      assert.equal((await get(p)).status, 404, p);
    }
  });
});
