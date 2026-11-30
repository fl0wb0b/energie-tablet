'use strict';
// Schreibwege am Quelltext: HTTP-Senden nur in src/evccsteuern.js und src/geraetesteuern.js, src/abruf.js nur GET,
// MQTT-Senden nur über darfSenden (src/schalten.js). Ergänzt die Prüfung im Einspiel-Skript.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const ohneKommentar = (c) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
function dateien(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? dateien(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
}
const alle = dateien(SRC).map((f) => ({ name: path.relative(SRC, f), text: ohneKommentar(fs.readFileSync(f, 'utf8')) }));
const mit = (re) => alle.filter((d) => re.test(d.text)).map((d) => d.name).sort();

test('HTTP: http/https nur in abruf, server, evccsteuern, geraetesteuern, bildschirm, quellen/klingel; .request( nur dort, POST fest nur an evcc und die Klingel', () => {
  assert.deepEqual(mit(/require\(\s*['"](node:)?https?['"]\s*\)/), ['abruf.js', 'bildschirm.js', 'evccsteuern.js', 'geraetesteuern.js', path.join('quellen', 'klingel.js'), 'server.js']);
  assert.deepEqual(mit(/\.request\(/), ['abruf.js', 'bildschirm.js', 'evccsteuern.js', 'geraetesteuern.js', path.join('quellen', 'klingel.js')]);
  assert.deepEqual(mit(/method:\s*['"]POST/), ['evccsteuern.js', path.join('quellen', 'klingel.js')]);
  assert.deepEqual(mit(/method:\s*['"]GET/), ['abruf.js', 'bildschirm.js']);
  assert.deepEqual(mit(/method:\s*methode\b/), ['geraetesteuern.js'], 'dort nur die von erlaubt() geprüfte Methode');
  const abruf = alle.find((d) => d.name === 'abruf.js').text;
  assert.doesNotMatch(abruf, /POST|PUT|DELETE|PATCH/);
  assert.match(abruf, /method: 'GET'/);
});

test('Wege zum Schreiben stehen nur in ihrem Modul', () => {
  assert.deepEqual(mit(/\/api\/loadpoints|limitsoc|\/mode\//), ['evccsteuern.js']);
  assert.deepEqual(mit(/Shelly\.SetState|\/color\/|turn=/), ['geraetesteuern.js']);
  assert.deepEqual(mit(/SwitchableOutput|\/keepalive/), ['schalten.js']);
});

test('Klingel: Befehle an die Klingel, screenOn an Fully und das WebSocket-Durchreichen stehen nur in ihrem Modul', () => {
  assert.deepEqual(mit(/cgi-bin|cmd=Login|GetEvents|Logout/), [path.join('quellen', 'klingel.js')]);
  assert.deepEqual(mit(/screenOn|cmd=/).filter((n) => n !== path.join('quellen', 'klingel.js')), ['bildschirm.js']);
  assert.deepEqual(mit(/\/api\/ws|Sec-WebSocket|Upgrade/), ['klingeldurch.js']);
  assert.deepEqual(mit(/require\(\s*['"](node:)?net['"]\s*\)/), ['klingeldurch.js', 'mqtt.js']);
  assert.deepEqual(mit(/on\(\s*['"]upgrade['"]/), ['server.js']);
  // Die Klingel bekommt nur die drei Befehle: die Liste ist fest
  assert.deepEqual(require('../src/quellen/klingel.js').BEFEHLE, ['Login', 'GetEvents', 'Logout']);
  assert.equal(require('../src/bildschirm.js').BEFEHL, '/?cmd=screenOn&type=json&password=');
});
