'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { hole } = require('../src/abruf.js');

let server;
let basis;
let letzteMethode = null;

test.before(async () => {
  server = http.createServer((req, res) => {
    letzteMethode = req.method;
    if (req.url === '/json') {
      res.setHeader('Content-Type', 'text/plain'); // Content-Type zählt nicht
      res.setHeader('X-Gross-Klein', 'ja');
      res.end('{"a":1}');
    } else if (req.url === '/html') {
      res.setHeader('Content-Type', 'text/html');
      res.end('<p>hallo</p>');
    } else if (req.url === '/haengt') {
      // antwortet nie
    } else if (req.url === '/riesig') {
      res.write(Buffer.alloc(1024 * 1024, 65));
      const t = setInterval(() => {
        if (res.destroyed) return clearInterval(t);
        res.write(Buffer.alloc(1024 * 1024, 65));
      }, 1);
      res.on('close', () => clearInterval(t));
    } else if (req.url === '/weiter') {
      res.statusCode = 302;
      res.setHeader('Location', '/json');
      res.end();
    } else if (req.url === '/fehler') {
      res.statusCode = 500;
      res.end('{"fehler":true}');
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  basis = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  server.closeAllConnections();
  server.close();
});

test('JSON wird gelesen, Kopf-Namen klein, nur GET', async () => {
  const r = await hole(basis + '/json', 500);
  assert.equal(r.status, 200);
  assert.equal(r.json.a, 1);
  assert.equal(r.kopf['x-gross-klein'], 'ja');
  assert.equal(r.roh.toString(), '{"a":1}');
  assert.equal(letzteMethode, 'GET');
});

test('Körper kein JSON: json ist null', async () => {
  const r = await hole(basis + '/html', 500);
  assert.equal(r.status, 200);
  assert.equal(r.json, null);
});

test('Zeitlimit: status 0', async () => {
  const r = await hole(basis + '/haengt', 200);
  assert.equal(r.status, 0);
  assert.equal(r.json, null);
});

test('niemand hört: status 0', async () => {
  assert.equal((await hole('http://127.0.0.1:1/', 200)).status, 0);
});

test('Antwort über 5 MB: status 0', async () => {
  assert.equal((await hole(basis + '/riesig', 2000)).status, 0);
});

test('eigene Obergrenze (Wetterdienst, Verlauf von evcc: 256 kB): größer → status 0, kleiner → gelesen', async () => {
  const r = await hole(`${basis}/riesig`, 2000, 256 * 1024);
  assert.equal(r.status, 0);
  assert.equal((await hole(`${basis}/json`, 2000, 256 * 1024)).json.a, 1);
  assert.equal((await hole(`${basis}/json`, 2000, 4)).status, 0, '7 Byte über 4');
});

test('keine Weiterleitung', async () => {
  const r = await hole(basis + '/weiter', 500);
  assert.equal(r.status, 302);
  assert.equal(r.json, null);
});

test('Fehlerstatus wird durchgereicht', async () => {
  const r = await hole(basis + '/fehler', 500);
  assert.equal(r.status, 500);
  assert.equal(r.json.fehler, true);
});

test('ungültige Adresse wirft nicht', async () => {
  assert.equal((await hole('kein url', 200)).status, 0);
  assert.equal((await hole('ftp://127.0.0.1/', 200)).status, 0);
});
