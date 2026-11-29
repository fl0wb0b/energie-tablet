'use strict';
// Nachbildung der drei Quellen für Probeläufe: node quellen_nachbildung.js <port>
// Hört nur auf 127.0.0.1 und liefert die Vorlagen aus test/vorlagen.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const V = path.join(__dirname, '..', 'test', 'vorlagen');
const WEGE = {
  '/api/state': 'evcc_mittag.json',
  '/api/v1/zustand': 'wpapp.json',
  '/api/full_charge': 'proxy_full_charge.json',
  '/api/1/vehicles/TESTVIN0000000001/vehicle_data': 'proxy_fahrzeug_a.json',
  '/api/1/vehicles/TESTVIN0000000002/vehicle_data': 'proxy_fahrzeug_b.json',
};

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.log('Aufruf: node quellen_nachbildung.js <port>');
  process.exit(1);
}
http.createServer((req, res) => {
  const weg = (req.url || '').split('?')[0];
  const name = Object.prototype.hasOwnProperty.call(WEGE, weg) ? WEGE[weg] : null;
  if (!name) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(fs.readFileSync(path.join(V, name)));
}).listen(port, '127.0.0.1');
