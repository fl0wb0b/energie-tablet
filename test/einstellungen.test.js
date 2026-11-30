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
  for (const u of ['http://h:1', 'https://h/', 'http://10.99.2.10:7070']) assert.deepEqual(pruefe(quelle(u)), [], u);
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
  assert.deepEqual(pruefe({ ...ohneMqtt, quellen: { ...beispiel.quellen, evcc: 'http://10.99.2.10:7070' } }), []);
});

test('altes quellen.proxy zusätzlich ist kein Mangel und wird nicht verlangt', () => {
  assert.deepEqual(pruefe(mit({ quellen: { ...beispiel.quellen, proxy: 'http://10.99.2.10:5350' } })), []);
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
  assert.deepEqual(pruefe(mit({ mqtt: { host: '10.99.2.128', port: 1883 } })), []);
  assert.deepEqual(pruefe(mit({ mqtt: { host: '10.99.2.10', port: 1, benutzer: 'tablet', evcc: 'haus/evcc' } })), []);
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
  assert.deepEqual(pruefe(mit({ venus: { host: '10.99.2.11', port: 1883, akku: 512 } })), []);
  assert.deepEqual(pruefe(mit({ venus: { host: '10.99.2.11', port: 1, akku: 0 } })), []);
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

// ---------- schalter (Zweig schalten)
const VENUS = { host: '10.99.2.11', port: 1883, akku: 512 };
const SCHALTER = [
  { name: 'Klingel', instanz: 103, art: 'schalter', symbol: 'klingel' },
  { name: 'Kindersicherung', instanz: 104, art: 'schalter', symbol: 'schloss' },
  { name: 'Kinderzimmer Boost', instanz: 101, art: 'taster', symbol: 'boost' },
  { name: 'Kinderzimmer', instanz: 100, art: 'temperatur', min: 20, max: 24, schritt: 0.5, symbol: 'temperatur' },
];
test('schalter: optional, braucht venus; die vier aus dem Auftrag sind gültig', () => {
  assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: SCHALTER })), []);
  assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: [] })), [], 'leer: gültig, dann wird nichts gesendet');
  assert.match(pruefe(mit({ schalter: SCHALTER })).join('\n'), /^schalter: braucht venus/m);
  for (const x of ['x', {}, null, 5]) assert.match(pruefe(mit({ venus: VENUS, schalter: x })).join('\n'), /^schalter: muss eine Liste sein/m, String(x));
});

test('schalter: höchstens 8, Namen eindeutig, instanz 0 bis 999 eindeutig, art aus drei, Grenzen bei temperatur, symbol', () => {
  const m = (s) => pruefe(mit({ venus: VENUS, schalter: s })).join('\n');
  const e = (ueber, i = 0) => { const l = SCHALTER.map((x) => ({ ...x })); l[i] = { ...l[i], ...ueber }; for (const k of Object.keys(ueber)) if (ueber[k] === undefined) delete l[i][k]; return l; };
  assert.match(m(Array.from({ length: 9 }, (_, i) => ({ name: `S${i}`, instanz: i, art: 'schalter' }))), /^schalter: höchstens 8 Einträge/m);
  assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, instanz: i, art: 'schalter' })) })), []);
  assert.match(m(e({ name: 'Kindersicherung' })), /^schalter: Name doppelt \(schalter\[1\]\)/m);
  assert.match(m(e({ instanz: 104 })), /^schalter: instanz doppelt \(schalter\[1\]\)/m);
  for (const n of ['', '  ', 5, null, undefined, 'x'.repeat(31)]) assert.match(m(e({ name: n })), /^schalter\[0\]\.name: /m, String(n));
  for (const i of [-1, 1000, 1.5, '103', null, undefined]) assert.match(m(e({ instanz: i })), /^schalter\[0\]\.instanz: muss eine ganze Zahl von 0 bis 999 sein/m, String(i));
  for (const a of ['Schalter', 'dimmer', '', undefined]) assert.match(m(e({ art: a })), /^schalter\[0\]\.art: muss schalter, taster oder temperatur sein/m, String(a));
  for (const s of [5, '', 'Klingel', 'a b', 'x'.repeat(21)]) assert.match(m(e({ symbol: s })), /^schalter\[0\]\.symbol: /m, String(s));
  assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: e({ symbol: undefined }) })), [], 'symbol optional');
  assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: e({ symbol: 'lampe' }) })), [], 'unbekanntes Symbol: allgemeines Schaltersymbol');
  assert.match(m(e({ instanz: 103, foo: 1 })), /^schalter\[0\]\.foo: unbekannter Schlüssel/m);
  assert.match(m(e({ min: 20 })), /^schalter\[0\]\.min: nur bei art temperatur/m);
  // temperatur
  const t = (ueber) => m(e(ueber, 3));
  for (const k of ['min', 'max', 'schritt']) assert.match(t({ [k]: undefined }), new RegExp(`^schalter\\[3\\]\\.${k}: `, 'm'), k);
  assert.match(t({ min: 24, max: 24 }), /^schalter\[3\]: min muss kleiner als max sein/m);
  assert.match(t({ min: 25, max: 24 }), /^schalter\[3\]: min muss kleiner als max sein/m);
  assert.match(t({ min: 5, max: 20.5 }), /^schalter\[3\]: Spanne höchstens 15 K/m);
  assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: e({ min: 5, max: 20 }, 3) })), [], '15 K genau');
  for (const s of [0.05, 1.5, 0, -0.5, '0.5']) assert.match(t({ schritt: s }), /^schalter\[3\]\.schritt: muss eine Zahl von 0,1 bis 1 sein/m, String(s));
  for (const s of [0.1, 1]) assert.deepEqual(pruefe(mit({ venus: VENUS, schalter: e({ schritt: s }, 3) })), [], String(s));
  for (const x of ['20', NaN, null, 1e9, -1e9]) assert.match(t({ min: x }), /^schalter\[3\]\.min: /m, String(x));
  assert.match(m([5]), /^schalter\[0\]: muss ein Objekt sein/m);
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

// ---------- wallbox_modi (Zweig paket_b)
test('wallbox_modi: optional, nicht leere Teilmenge der fünf Modi ohne Doppelte; Meldung nennt nur den Pfad', () => {
  assert.deepEqual(pruefe(mit({ wallbox_modi: ['off', 'pv', 'minpv', 'now', 'smart'] })), []);
  assert.deepEqual(pruefe(mit({ wallbox_modi: ['pv', 'now'] })), []);
  for (const x of [[], ['fast'], ['pv', 'pv'], 'pv', null, [1], ['PV'], ['pv', 'off', 'x']]) {
    const m = pruefe(mit({ wallbox_modi: x })).join('\n');
    assert.match(m, /^wallbox_modi: muss eine nicht leere Liste ohne Doppelte aus off, pv, minpv, now, smart sein$/m, JSON.stringify(x));
  }
});

test('geraete: über src/quellen/geraete.js geprüft; die vier aus dem Auftrag sind gültig', () => {
  const G = [
    { name: 'Sofa', art: 'homekit', host: '10.99.2.11', kanal: 1, symbol: 'licht', gruppe: 'Licht' },
    { name: 'Esstisch', art: 'homekit', host: '10.99.2.11', kanal: 2, symbol: 'licht', gruppe: 'Licht' },
    { name: 'LED-Streifen', art: 'rgbw2', host: '10.99.2.12', kanal: 0, symbol: 'licht', gruppe: 'Licht', dimmbar: true },
    { name: 'Gefrierschrank', art: 'tasmota', host: '10.99.2.13', nur_lesen: true, symbol: 'kaelte', gruppe: 'Haus', warnen: { aus: true, ohne_antwort_min: 15 } },
  ];
  assert.deepEqual(pruefe(mit({ geraete: G })), []);
  assert.match(pruefe(mit({ geraete: [{ ...G[0], host: '10.99.2.11:8080' }] })).join('\n'), /^geraete\[0\]\.host: /m);
  assert.ok(!pruefe(mit({ geraete: [{ ...G[0], host: '10.99.2.11:8080' }] })).join('\n').includes('10.99.2.11'), 'ohne Wert');
});

test('quellen.evcc (hier gehen POST hin): Pfad, Query, Zugangsdaten, Rückstrich schon beim Prüfen abgelehnt, mit und ohne mqtt; Meldung ohne Wert', () => {
  const ohneMqtt = { ...beispiel, mqtt: undefined };
  for (const u of ['http://h:7070/api', 'http://h:7070/api/', 'http://h:7070//', 'http://u:p@h:7070', 'http://u@h:7070', 'http://h:7070?x=1', 'http://h:7070/?x=1', 'http://h:7070#a',
    'http://h:7070/x/..', 'http://h:7070/%2e', 'http://h:7070\\', 'http://h:7070/\\api', 'http://h:7070/ ', ' http://h:7070']) {
    for (const E of [quelle(u), { ...ohneMqtt, quellen: { ...beispiel.quellen, evcc: u } }]) {
      const m = pruefe(E).filter((x) => /^quellen\.evcc/.test(x));
      assert.equal(m.length, 1, `abgelehnt: ${JSON.stringify(u)}`);
      assert.ok(!m[0].includes('h:7070') && !m[0].includes('api'), 'Meldung ohne Wert');
    }
  }
  for (const u of ['http://h:7070', 'http://h:7070/']) assert.deepEqual(pruefe(quelle(u)), [], u);
});
