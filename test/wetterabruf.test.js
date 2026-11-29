'use strict';
// Abruf des Wetterdienstes: beim Start und stündlich, nach Fehlschlag in 10 Minuten; Zeitgrenze 15 s, höchstens 256 kB;
// letzte gute Auswertung in <ordner>/wetterdienst.json (Nebendatei, dann umbenennen), beim Start gelesen.
// Die Adresse steht nie im Protokoll.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wetterabruf = require('../src/wetterabruf.js');

const antwort = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'openmeteo.json'), 'utf8'));
const JETZT = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'zeit.json'), 'utf8')).evcc_abend_ms;
const ADRESSE = 'https://api.open-meteo.com/v1/forecast?latitude=12.3456&longitude=65.4321&models=dwd_icon_seamless';
const ORDNER = path.join(__dirname, 'tmp', 'wetterabruf');
const leeren = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };

function neuerOrdner() {
  fs.mkdirSync(ORDNER, { recursive: true });
  for (const n of fs.readdirSync(ORDNER)) fs.unlinkSync(path.join(ORDNER, n));
}
test.after(() => { try { for (const n of fs.readdirSync(ORDNER)) fs.unlinkSync(path.join(ORDNER, n)); fs.rmdirSync(ORDNER); } catch { /* schon weg */ } });

function werkstatt(antworten) {
  const aufrufe = [];
  const hole = (url, grenze, max) => {
    aufrufe.push({ url, grenze, max });
    const a = antworten.length > 1 ? antworten.shift() : antworten[0];
    if (a === 'wirft') throw new Error('kaputt');
    return Promise.resolve(a);
  };
  const zeilen = [];
  return { hole, aufrufe, zeilen, log: (t) => zeilen.push(t) };
}

test('Abruf beim Start, dann stündlich; Zeitgrenze 15 s, höchstens 256 kB; Ergebnis mit Zeit', async (t) => {
  neuerOrdner();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: JETZT });
  const w = werkstatt([{ status: 200, json: antwort }]);
  const a = wetterabruf.erstelle({ adresse: ADRESSE, hole: w.hole, ordner: ORDNER, log: w.log });
  t.after(() => a.stopp());
  await leeren();
  assert.equal(w.aufrufe.length, 1);
  assert.deepEqual([w.aufrufe[0].grenze, w.aufrufe[0].max], [15000, 262144]);
  const s = a.stand();
  assert.equal(s.t, JETZT);
  assert.equal(s.daten.tage.length, 7);
  t.mock.timers.tick(3599000); await leeren();
  assert.equal(w.aufrufe.length, 1);
  t.mock.timers.tick(1000); await leeren();
  assert.equal(w.aufrufe.length, 2, 'nach einer Stunde wieder');
  assert.deepEqual(w.zeilen, []);
  // Datei: nur die Auswertung, keine Koordinaten, keine Adresse
  const datei = fs.readFileSync(path.join(ORDNER, 'wetterdienst.json'), 'utf8');
  assert.ok(!datei.includes('12.3456') && !datei.includes('latitude') && !datei.includes('open-meteo'));
  assert.ok(!fs.existsSync(path.join(ORDNER, 'wetterdienst.json.neu')));
});

test('Fehlschlag: eine Protokollzeile je Wechsel, ohne Adresse; nach 10 Minuten wieder; letzte gute Auswertung bleibt', async (t) => {
  neuerOrdner();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: JETZT });
  const w = werkstatt([{ status: 200, json: antwort }, { status: 500, json: null }, { status: 301, json: antwort }, 'wirft', { status: 200, json: { x: 1 } }, { status: 200, json: antwort }]);
  const a = wetterabruf.erstelle({ adresse: ADRESSE, hole: w.hole, ordner: ORDNER, log: w.log });
  t.after(() => a.stopp());
  await leeren();
  t.mock.timers.tick(3600000); await leeren();
  assert.equal(w.aufrufe.length, 2);
  assert.deepEqual(w.zeilen, ['Wetterdienst: Abruf ohne Ergebnis']);
  assert.equal(a.stand().t, JETZT, 'die letzte gute bleibt');
  for (let i = 0; i < 3; i++) { t.mock.timers.tick(600000); await leeren(); }
  assert.equal(w.aufrufe.length, 5, 'je 10 Minuten (Weiterleitung, Wurf, unlesbar zählen als Fehlschlag)');
  assert.deepEqual(w.zeilen, ['Wetterdienst: Abruf ohne Ergebnis']);
  t.mock.timers.tick(600000); await leeren();
  assert.equal(w.aufrufe.length, 6);
  assert.deepEqual(w.zeilen, ['Wetterdienst: Abruf ohne Ergebnis', 'Wetterdienst: antwortet wieder']);
  assert.equal(a.stand().t, JETZT + 3600000 + 4 * 600000);
  for (const z of w.zeilen) assert.ok(!z.includes('open-meteo') && !z.includes('12.3456') && !/FEHLER/.test(z));
});

test('Neustart: liest wetterdienst.json; kaputte oder zu große Datei wird nicht verwendet', async (t) => {
  neuerOrdner();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: JETZT });
  const w = werkstatt([{ status: 200, json: antwort }]);
  const a = wetterabruf.erstelle({ adresse: ADRESSE, hole: w.hole, ordner: ORDNER, log: w.log });
  await leeren();
  a.stopp();
  const w2 = werkstatt([new Promise(() => {})]);
  const b = wetterabruf.erstelle({ adresse: ADRESSE, hole: w2.hole, ordner: ORDNER, log: w2.log });
  t.after(() => b.stopp());
  assert.equal(b.stand().t, JETZT);
  assert.equal(b.stand().daten.stunden.length, 168);
  // kaputt
  fs.writeFileSync(path.join(ORDNER, 'wetterdienst.json'), '{kaputt');
  const c = wetterabruf.erstelle({ adresse: ADRESSE, hole: w2.hole, ordner: ORDNER, log: w2.log });
  assert.equal(c.stand(), null);
  c.stopp();
  fs.writeFileSync(path.join(ORDNER, 'wetterdienst.json'), JSON.stringify({ t: JETZT, daten: { x: 'y'.repeat(300000) } }));
  const d = wetterabruf.erstelle({ adresse: ADRESSE, hole: w2.hole, ordner: ORDNER, log: w2.log });
  assert.equal(d.stand(), null);
  d.stopp();
});

test('Fremder Rechner: kein Abruf, eine Protokollzeile ohne Adresse; ohne Adresse gar nichts', async (t) => {
  neuerOrdner();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: JETZT });
  for (const fremd of ['https://boese.example/v1/forecast?latitude=12.3456', 'http://api.open-meteo.com/v1/forecast?latitude=12.3456', 'http://127.0.0.1:9/v1']) {
    const w = werkstatt([{ status: 200, json: antwort }]);
    const a = wetterabruf.erstelle({ adresse: fremd, hole: w.hole, ordner: ORDNER, log: w.log });
    await leeren();
    t.mock.timers.tick(7200000); await leeren();
    assert.equal(w.aufrufe.length, 0, fremd);
    assert.deepEqual(w.zeilen, ['Wetterdienst: Adresse nicht erlaubt']);
    assert.equal(a.stand(), null);
    a.stopp();
  }
  // lokal (VORLAGEN=1): 127.0.0.1 erlaubt
  const w = werkstatt([{ status: 200, json: antwort }]);
  const a = wetterabruf.erstelle({ adresse: 'http://127.0.0.1:9/v1/forecast', hole: w.hole, ordner: ORDNER, log: w.log, lokal: true });
  await leeren();
  assert.equal(w.aufrufe.length, 1);
  a.stopp();
  neuerOrdner();
  const leer = werkstatt([{ status: 200, json: antwort }]);
  const b = wetterabruf.erstelle({ adresse: undefined, hole: leer.hole, ordner: ORDNER, log: leer.log });
  await leeren();
  assert.deepEqual([leer.aufrufe.length, leer.zeilen.length, b.stand()], [0, 0, null]);
  b.stopp();
});
