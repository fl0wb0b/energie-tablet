'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const bilder = require('../src/bilder.js');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('daten')]);
const TMP = path.join(__dirname, 'tmp');
const E = { autos: [{ name: 'Model 3', bild: 'model3' }, { name: 'Model Y', bild: 'modely-2025-base' }, { name: 'Zweit', bild: 'model3' }, { name: 'Böse', bild: '../x' }] };
const leeren = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

function neuerOrdner(t) {
  fs.mkdirSync(TMP, { recursive: true });
  const o = fs.mkdtempSync(path.join(TMP, 'bilder-'));
  t.after(() => fs.rmSync(o, { recursive: true, force: true }));
  return o;
}
function werkstatt() {
  const antwort = {};
  const versuche = []; // [Name, Zeit in ms, Zeitgrenze]
  const hole = async (url, grenze) => {
    const m = /^https:\/\/raw\.githubusercontent\.com\/teslamotors\/custom-wraps\/master\/([a-z0-9-]+)\/vehicle_image\.png$/.exec(url);
    assert.ok(m, `unerwartete Adresse ${url}`);
    versuche.push([m[1], Date.now(), grenze]);
    return antwort[m[1]] || { status: 404, json: null, roh: Buffer.from('nein') };
  };
  const log = []; 
  return { antwort, versuche, hole, log, logFn: (z) => log.push(z) };
}

test('Bilder: holt einmal, legt Datei an, ungültige Namen werden übergangen', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 0 });
  const o = neuerOrdner(t);
  const w = werkstatt();
  w.antwort.model3 = { status: 200, json: null, roh: PNG };
  w.antwort['modely-2025-base'] = { status: 200, json: null, roh: PNG };
  const b = bilder.starte({ E, hole: w.hole, ordner: o, log: w.logFn });
  t.after(() => b.stopp());
  assert.equal(b.pfad('model3'), null);
  await leeren();
  assert.match(b.pfad('model3'), /bilder[\\/]model3\.png$/);
  assert.deepEqual(fs.readFileSync(b.pfad('model3')), PNG);
  assert.ok(b.pfad('modely-2025-base'));
  assert.equal(w.versuche.filter((v) => v[0] === 'model3').length, 1);
  assert.equal(w.versuche.length, 2);
  assert.ok(w.versuche.every((v) => v[2] === 15000));
  assert.equal(b.pfad('../x'), null);
  assert.equal(b.pfad('gibtsnicht'), null);
  assert.deepEqual(fs.readdirSync(path.join(o, 'bilder')).sort(), ['model3.png', 'modely-2025-base.png']); // keine Nebendatei
  assert.ok(w.log.includes('Fahrzeugbild model3: geholt'));
});

test('Bilder: vorhandene Datei wird nicht neu geholt', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 0 });
  const o = neuerOrdner(t);
  fs.mkdirSync(path.join(o, 'bilder'));
  fs.writeFileSync(path.join(o, 'bilder', 'model3.png'), PNG);
  const w = werkstatt();
  w.antwort['modely-2025-base'] = { status: 200, json: null, roh: PNG };
  const b = bilder.starte({ E, hole: w.hole, ordner: o, log: w.logFn });
  t.after(() => b.stopp());
  await leeren();
  assert.deepEqual(w.versuche.map((v) => v[0]), ['modely-2025-base']);
  assert.ok(b.pfad('model3'));
});

test('Bilder: Fehlschläge werden nach 60, 600, 21600, 21600 s wiederholt; HTML, falscher Status und zu große Datei zählen nicht', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 0 });
  const o = neuerOrdner(t);
  const w = werkstatt();
  w.antwort['modely-2025-base'] = { status: 200, json: null, roh: Buffer.from('<html>') };
  w.antwort.model3 = { status: 200, json: null, roh: Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]) };
  const b = bilder.starte({ E, hole: w.hole, ordner: o, log: w.logFn });
  t.after(() => b.stopp());
  await leeren();
  for (const s of [60, 600, 21600, 21600]) { t.mock.timers.tick(s * 1000); await leeren(); }
  const zeiten = w.versuche.filter((v) => v[0] === 'modely-2025-base').map((v) => v[1] / 1000);
  assert.deepEqual(zeiten.slice(1).map((z, i) => z - zeiten[i]), [60, 600, 21600, 21600]);
  assert.equal(b.pfad('modely-2025-base'), null);
  assert.equal(b.pfad('model3'), null);
  assert.equal(fs.existsSync(path.join(o, 'bilder')) ? fs.readdirSync(path.join(o, 'bilder')).length : 0, 0);
  assert.equal(w.log.filter((z) => z === 'Fahrzeugbild modely-2025-base: noch nicht da').length, 1);
  // später gelingt es doch
  w.antwort['modely-2025-base'] = { status: 200, json: null, roh: PNG };
  t.mock.timers.tick(21600 * 1000); await leeren();
  assert.ok(b.pfad('modely-2025-base'));
  assert.ok(w.log.includes('Fahrzeugbild modely-2025-base: geholt'));
});

test('Bilder: Status 404 mit PNG-Inhalt zählt nicht; stopp beendet die Versuche', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 0 });
  const o = neuerOrdner(t);
  const w = werkstatt();
  w.antwort.model3 = { status: 404, json: null, roh: PNG };
  const b = bilder.starte({ E: { autos: [{ name: 'a', bild: 'model3' }] }, hole: w.hole, ordner: o, log: w.logFn });
  await leeren();
  assert.equal(b.pfad('model3'), null);
  b.stopp();
  t.mock.timers.tick(100_000_000); await leeren();
  assert.equal(w.versuche.length, 1);
});

test('Bilder: bilder_holen false holt nichts, liefert vorhandene Dateien', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 0 });
  const o = neuerOrdner(t);
  fs.mkdirSync(path.join(o, 'bilder'), { recursive: true });
  fs.writeFileSync(path.join(o, 'bilder', 'model3.png'), PNG);
  const w = werkstatt();
  const b = bilder.starte({ E: { ...E, bilder_holen: false }, hole: w.hole, ordner: o, log: w.logFn });
  t.after(() => b.stopp());
  await leeren();
  t.mock.timers.tick(30 * 3600 * 1000);
  await leeren();
  assert.equal(w.versuche.length, 0);
  assert.equal(b.pfad('model3'), path.join(o, 'bilder', 'model3.png'));
  assert.equal(b.pfad('modely-2025-base'), null);
});
