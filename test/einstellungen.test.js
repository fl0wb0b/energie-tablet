'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pruefe, lade } = require('../src/einstellungen.js');

const beispiel = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const mit = (extra) => ({ ...beispiel, ...extra });
const quelle = (evcc) => mit({ quellen: { ...beispiel.quellen, evcc } });

test('Beispieldatei ist gültig', () => {
  assert.deepEqual(pruefe(beispiel), []);
});

test('Port: ganze Zahl 1 bis 65535', () => {
  for (const p of [70000, 0, -1, 1.5, '80', null]) assert.match(pruefe(mit({ port: p })).join(), /port/, String(p));
  assert.deepEqual(pruefe(mit({ port: 65535 })), []);
  assert.deepEqual(pruefe(mit({ port: 1 })), []);
});

test('adresse nicht leer', () => {
  assert.match(pruefe(mit({ adresse: '' })).join(), /adresse/);
  assert.match(pruefe(mit({ adresse: 5 })).join(), /adresse/);
});

test('Quellen: keine Zugangsdaten, kein Pfad, kein ? oder #', () => {
  for (const u of ['http://u:p@h:1', 'http://h:1/pfad', 'http://h:1/?a=b', 'http://h:1/#x', 'ftp://h', 'h:1', '', 7]) {
    assert.match(pruefe(quelle(u)).join(), /quellen\.evcc/, String(u));
  }
  for (const u of ['http://h:1', 'https://h/', 'http://192.0.2.10:7070']) assert.deepEqual(pruefe(quelle(u)), [], u);
});

test('Meldungen nennen nie den Wert einer Adresse', () => {
  const m = pruefe(quelle('http://geheim:pw@host.invalid:1/pfad')).join('\n');
  assert.doesNotMatch(m, /geheim|host\.invalid|pw/);
});

test('fehlende Quelle wird gemeldet; evcc nur ohne mqtt Pflicht', () => {
  const q = { ...beispiel.quellen };
  delete q.teslable;
  assert.match(pruefe(mit({ quellen: q })).join(), /quellen\.teslable/);
  const r = { ...beispiel.quellen };
  delete r.wpapp;
  assert.match(pruefe(mit({ quellen: r })).join(), /quellen\.wpapp/);
  assert.ok(!('evcc' in beispiel.quellen));
  assert.deepEqual(pruefe(beispiel), [], 'mit mqtt ist quellen.evcc nicht nötig');
  const ohneMqtt = mit({});
  delete ohneMqtt.mqtt;
  assert.match(pruefe(ohneMqtt).join(), /quellen\.evcc/);
  assert.deepEqual(pruefe({ ...ohneMqtt, quellen: { ...beispiel.quellen, evcc: 'http://192.0.2.10:7070' } }), []);
});

test('altes quellen.proxy zusätzlich ist kein Mangel und wird nicht verlangt', () => {
  assert.deepEqual(pruefe(mit({ quellen: { ...beispiel.quellen, proxy: 'http://192.0.2.10:5350' } })), []);
  assert.ok(!('proxy' in beispiel.quellen));
});

test('autos: modell ist genau ein Zeichen A-Z oder 0-9 und eindeutig', () => {
  const a = (modell) => ({ name: 'A', bild: 'a', ...(modell === undefined ? {} : { modell }) });
  assert.match(pruefe(mit({ autos: [a(undefined)] })).join(), /autos\[0\]\.modell/);
  for (const m of ['', '3Y', 'y', 'ä', ' ', '-', 3, null]) assert.match(pruefe(mit({ autos: [a(m)] })).join(), /autos\[0\]\.modell/, String(m));
  for (const m of ['3', 'Y', 'S', 'X', '0', 'Z']) assert.deepEqual(pruefe(mit({ autos: [a(m)] })), [], m);
  const doppelt = pruefe(mit({ autos: [{ name: 'A', bild: 'a', modell: '3' }, { name: 'B', bild: 'b', modell: '3' }] })).join();
  assert.match(doppelt, /autos: modell .*doppelt/);
});

test('ladepunkte', () => {
  assert.match(pruefe(mit({ ladepunkte: { wp: '', wallbox: [] } })).join(), /ladepunkte/);
  assert.match(pruefe(mit({ ladepunkte: { wp: 'x', wallbox: [''] } })).join(), /ladepunkte\.wallbox/);
  assert.match(pruefe(mit({ ladepunkte: { wp: 'x', wallbox: [] } })).join(), /ladepunkte\.wallbox/);
  assert.match(pruefe(mit({ ladepunkte: { wp: '', wallbox: ['a'] } })).join(), /ladepunkte\.wp/);
});

test('autos: bild nur ^[a-z0-9-]{1,40}$, leere Liste erlaubt', () => {
  assert.match(pruefe(mit({ autos: [{ name: 'A', bild: '../x' }] })).join(), /bild/);
  assert.match(pruefe(mit({ autos: [{ name: 'A', bild: 'A' }] })).join(), /bild/);
  assert.match(pruefe(mit({ autos: [{ name: 'A', bild: 'a'.repeat(41) }] })).join(), /bild/);
  assert.match(pruefe(mit({ autos: [{ name: '', bild: 'a' }] })).join(), /autos\[0\]\.name/);
  assert.match(pruefe(mit({ autos: 'x' })).join(), /autos/);
  assert.deepEqual(pruefe(mit({ autos: [] })), []);
});

test('raeume: Text auf nicht leeren Text', () => {
  assert.match(pruefe(mit({ raeume: { a: '' } })).join(), /raeume/);
  assert.match(pruefe(mit({ raeume: [] })).join(), /raeume/);
});

test('bilder_holen steht noch drin: kein Mangel, gleich welcher Wert', () => {
  for (const b of [true, false, 'nein', 0, null]) assert.deepEqual(pruefe(mit({ bilder_holen: b })), [], String(b));
  assert.ok(!('bilder_holen' in beispiel));
});

test('mqtt: optional; host IPv4 und port Pflicht, benutzer Text, evcc Themenwurzel', () => {
  const m = (x) => pruefe(mit({ mqtt: x })).join('\n');
  assert.deepEqual(pruefe(mit({ mqtt: { host: '192.0.2.128', port: 1883 } })), []);
  assert.deepEqual(pruefe(mit({ mqtt: { host: '192.0.2.10', port: 1, benutzer: 'tablet', evcc: 'haus/evcc' } })), []);
  for (const x of ['x', [], null, 5]) assert.match(m(x), /^mqtt: muss ein Objekt sein/, String(x));
  for (const h of [undefined, '', 'nas.local', '256.1.1.1', '10.0.0', '10.0.0.1.2', '010.0.0.1', ' 10.0.0.1', 10]) {
    assert.match(m({ host: h, port: 1883 }), /^mqtt\.host: /m, String(h));
  }
  for (const p of [undefined, 0, 65536, 1.5, '1883']) assert.match(m({ host: '10.0.0.1', port: p }), /^mqtt\.port: /m, String(p));
  for (const b of [5, null, []]) assert.match(m({ host: '10.0.0.1', port: 1883, benutzer: b }), /^mqtt\.benutzer: /m, String(b));
  for (const e of ['', '/evcc', 'evcc/', 'ev#cc', 'ev+cc', 'a//b', 7]) assert.match(m({ host: '10.0.0.1', port: 1883, evcc: e }), /^mqtt\.evcc: /m, String(e));
  assert.match(m({ host: '10.0.0.1', port: 1883, passwort: 'x' }), /^mqtt\.passwort: unbekannter Schlüssel/m);
});

test('mqtt.wp und mqtt.cop: optional, Themenwurzel bzw. Thema ohne Platzhalter', () => {
  const m = (x) => pruefe(mit({ mqtt: { host: '10.0.0.1', port: 1883, ...x } })).join('\n');
  assert.equal(m({ wp: 'panasonic_heat_pump', cop: 'panasonic/cop' }), '');
  assert.equal(m({ wp: 'haus/wp' }), '');
  for (const e of ['', '/wp', 'wp/', 'w#p', 'w+p', 'a//b', 'a b', 7, null]) {
    assert.match(m({ wp: e }), /^mqtt\.wp: /m, String(e));
    assert.match(m({ cop: e }), /^mqtt\.cop: /m, String(e));
  }
  const t = m({ wp: '#geheimwp', cop: '+geheimcop' });
  assert.doesNotMatch(t, /geheim/);
});

test('ladepunkte.warmwasser: optional, nicht leerer Text', () => {
  const l = (w) => pruefe(mit({ ladepunkte: { ...beispiel.ladepunkte, warmwasser: w } })).join('\n');
  assert.equal(l('BWWP'), '');
  for (const w of ['', ' ', 5, null, []]) assert.match(l(w), /^ladepunkte\.warmwasser: /m, String(w));
  assert.equal(beispiel.ladepunkte.warmwasser, 'BWWP');
  assert.equal(beispiel.mqtt.wp, 'panasonic_heat_pump');
  assert.equal(beispiel.mqtt.cop, 'panasonic/cop');
});

test('mqtt: Meldungen nennen nie den Wert', () => {
  const t = pruefe(mit({ mqtt: { host: 'geheim.invalid', port: 'p0rt', benutzer: 77, evcc: '#qxz' } })).join('\n');
  assert.doesNotMatch(t, /geheim|p0rt|77|qxz/);
});

test('venus: optional; host IPv4, port und akku (ganze Zahl) Pflicht, sonst nichts; Meldungen nur mit Schlüsselpfad', () => {
  const m = (x) => pruefe(mit({ venus: x })).join('\n');
  assert.deepEqual(pruefe(mit({ venus: { host: '192.0.2.11', port: 1883, akku: 512 } })), []);
  assert.deepEqual(pruefe(mit({ venus: { host: '192.0.2.11', port: 1, akku: 0 } })), []);
  assert.ok(beispiel.venus === undefined || pruefe(beispiel).length === 0);
  for (const x of ['x', [], null, 5]) assert.match(m(x), /^venus: muss ein Objekt sein/, String(x));
  for (const h of [undefined, '', 'venus.local', '256.1.1.1', '10.0.0', ' 10.0.0.1', 10]) {
    assert.match(m({ host: h, port: 1883, akku: 512 }), /^venus\.host: /m, String(h));
  }
  for (const p of [undefined, 0, 65536, 1.5, '1883']) assert.match(m({ host: '10.0.0.1', port: p, akku: 512 }), /^venus\.port: /m, String(p));
  for (const a of [undefined, -1, 1.5, '512', null, 1e7]) assert.match(m({ host: '10.0.0.1', port: 1883, akku: a }), /^venus\.akku: /m, String(a));
  assert.match(m({ host: '10.0.0.1', port: 1883, akku: 512, kennung: 'x' }), /^venus\.kennung: unbekannter Schlüssel/m);
  const t = pruefe(mit({ venus: { host: 'geheim.invalid', port: 'p0rt', akku: 'a77x' } })).join('\n');
  assert.doesNotMatch(t, /geheim|p0rt|a77x/);
});

test('bewegung: voll, ruhig oder aus', () => {
  assert.match(pruefe(mit({ bewegung: 'wild' })).join(), /bewegung/);
  for (const b of ['voll', 'ruhig', 'aus']) assert.deepEqual(pruefe(mit({ bewegung: b })), []);
});

test('daten.ordner nicht leer', () => {
  assert.match(pruefe(mit({ daten: { ordner: '' } })).join(), /daten\.ordner/);
});

test('zusätzlicher Schlüssel unter quellen ist kein Mangel', () => {
  assert.deepEqual(pruefe(mit({ quellen: { ...beispiel.quellen, mehr: 'x' } })), []);
});

test('unbekannter Schlüssel oben ist ein Mangel', () => {
  assert.match(pruefe(mit({ extra: 1 })).join(), /extra/);
});

test('kein Objekt', () => {
  assert.ok(pruefe(null).length > 0);
  assert.ok(pruefe([]).length > 0);
});

test('lade: liest Datei, wirft bei Mängeln und kaputtem JSON', () => {
  const tmp = path.join(__dirname, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmp, 'et-'));
  try {
    const ok = path.join(dir, 'ok.json');
    fs.writeFileSync(ok, JSON.stringify(beispiel));
    assert.deepEqual(lade(ok), beispiel);
    const schlecht = path.join(dir, 'schlecht.json');
    fs.writeFileSync(schlecht, JSON.stringify(mit({ port: 0, bewegung: 'x' })));
    assert.throws(() => lade(schlecht), /port[\s\S]*bewegung/);
    const kaputt = path.join(dir, 'kaputt.json');
    fs.writeFileSync(kaputt, '{');
    assert.throws(() => lade(kaputt), /JSON/);
    assert.throws(() => lade(path.join(dir, 'gibtsnicht.json')), /gelesen/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Nachbesserung 6: keine echte Adresse des Heimnetzes im Repo', () => {
  const wurzel = path.join(__dirname, '..');
  const dateien = [];
  const lauf = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['.git', 'node_modules', 'tmp', 'bild', 'schrift'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) lauf(p); else dateien.push(p);
    }
  };
  lauf(wurzel);
  for (const p of dateien) {
    const t = fs.readFileSync(p, 'utf8');
    assert.doesNotMatch(t, /\b10\.10\.10\.\d+|\b192\.168\.\d+\.\d+/, path.relative(wurzel, p));
  }
});
