'use strict';
// Luftfeuchte je Raum: Venus-Fühler und Shelly H&T, Grenzen, Alter 6 h / 24 h, Nebendatei feuchte.json, Konfiguration
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const feuchte = require('../src/quellen/feuchte.js');
const einstellungen = require('../src/einstellungen.js');

const H = 3600000;
const TMP = path.join(__dirname, 'tmp', 'feuchte');
const KONF = { ki_oben: { venus: 103 }, ki_unten: { venus: 104 }, schlaf: { venus: 106 }, wohn: { shelly: 'shellyhtg3-wohn' } };
const neuerOrdner = (n) => { const d = path.join(TMP, n); fs.mkdirSync(d, { recursive: true }); return d; };
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nichts */ } });

test('Themen: genau die eingetragenen Fühler, Venus mit + statt Kennung, Shelly mit Gerätenamen', () => {
  const f = feuchte.erstelle({ feuchte: KONF });
  assert.deepEqual(f.venusThemen, ['N/+/temperature/103/Humidity', 'N/+/temperature/104/Humidity', 'N/+/temperature/106/Humidity']);
  assert.deepEqual(f.shellyThemen, ['shellyhtg3-wohn/status/humidity:0']);
  const nur = feuchte.erstelle({ feuchte: { schlaf: { venus: 106 } } });
  assert.deepEqual(nur.shellyThemen, []);
  assert.deepEqual(nur.venusThemen, ['N/+/temperature/106/Humidity']);
  f.stopp(); nur.stopp();
});

test('Venus: {"value": n} je Instanz, Kennung nie gespeichert; fremde Themen, Instanzen und gespeicherte Werte zählen nicht', () => {
  const f = feuchte.erstelle({ feuchte: KONF });
  f.nachrichtVenus('N/c0ffee000000/temperature/103/Humidity', '{"value": 37.6}', false, 1000);
  f.nachrichtVenus('N/c0ffee000000/temperature/105/Humidity', '{"value": 50}', false, 1000); // nicht eingetragen
  f.nachrichtVenus('N/c0ffee000000/temperature/104/Temperature', '{"value": 21}', false, 1000); // anderes Ende
  f.nachrichtVenus('N/c0ffee000000/temperature/106/Humidity', '{"value": 44}', true, 1000); // gespeichert: Alter unbekannt
  f.nachrichtVenus('N/c0/ffee/temperature/104/Humidity', '{"value": 44}', false, 1000); // falsche Form
  f.nachrichtVenus('N/c0ffee000000/temperature/104/Humidity', 'kaputt', false, 1000);
  assert.deepEqual(f.werte(), { ki_oben: { rh: 37.6, t: 1000 } });
  assert.ok(!JSON.stringify(f.werte()).includes('c0ffee'));
  // Shelly-Thema über die Venus-Verbindung zählt nicht und umgekehrt
  f.nachrichtVenus('shellyhtg3-wohn/status/humidity:0', '{"id":0,"rh":45.2}', false, 1000);
  f.nachrichtShelly('N/c0ffee000000/temperature/104/Humidity', '{"value": 44}', false, 1000);
  assert.deepEqual(Object.keys(f.werte()), ['ki_oben']);
  f.stopp();
});

test('Shelly: {"id":0,"rh":n} am Statusthema des Geräts; andere Geräte, andere Komponenten, kaputte Nutzlast zählen nicht', () => {
  const f = feuchte.erstelle({ feuchte: KONF });
  f.nachrichtShelly('shellyhtg3-andere/status/humidity:0', '{"id":0,"rh":50}', false, 5);
  f.nachrichtShelly('shellyhtg3-wohn/status/humidity:1', '{"id":1,"rh":50}', false, 5);
  f.nachrichtShelly('shellyhtg3-wohn/status/temperature:0', '{"id":0,"tC":21.5}', false, 5);
  f.nachrichtShelly('shellyhtg3-wohn/status/humidity:0', '{"id":0}', false, 5);
  f.nachrichtShelly('shellyhtg3-wohn/status/humidity:0', '[45]', false, 5);
  assert.deepEqual(f.werte(), {});
  f.nachrichtShelly('shellyhtg3-wohn/status/humidity:0', '{"id":0,"rh":45.2}', false, 7);
  assert.deepEqual(f.werte(), { wohn: { rh: 45.2, t: 7 } });
  f.stopp();
});

test('Grenzen: außerhalb 0 bis 100 % ist null (mit Zeit), 0 und 100 gelten', () => {
  const f = feuchte.erstelle({ feuchte: KONF });
  f.nachrichtVenus('N/k/temperature/103/Humidity', '{"value": 0}', false, 1);
  f.nachrichtVenus('N/k/temperature/104/Humidity', '{"value": 100}', false, 1);
  f.nachrichtVenus('N/k/temperature/106/Humidity', '{"value": 100.1}', false, 1);
  f.nachrichtShelly('shellyhtg3-wohn/status/humidity:0', '{"id":0,"rh":-0.5}', false, 1);
  assert.deepEqual(f.werte(), { ki_oben: { rh: 0, t: 1 }, ki_unten: { rh: 100, t: 1 }, schlaf: { rh: null, t: 1 }, wohn: { rh: null, t: 1 } });
  f.nachrichtVenus('N/k/temperature/103/Humidity', '{"value": "37"}', false, 2); // kein Zahlwert: verworfen, alter Wert bleibt
  assert.deepEqual(f.werte().ki_oben, { rh: 0, t: 1 });
  f.stopp();
});

test('Alter: bis 6 h frisch, danach alt (grau), nach 24 h kein Wert; Zeit weit in der Zukunft gilt nicht', () => {
  const z = feuchte.zustand;
  assert.deepEqual(z({ rh: 45.24, t: 0 }, 6 * H), { feuchte: 45.2, feuchte_alt: false });
  assert.deepEqual(z({ rh: 45.2, t: 0 }, 6 * H + 1), { feuchte: 45.2, feuchte_alt: true });
  assert.deepEqual(z({ rh: 45.2, t: 0 }, 24 * H), { feuchte: 45.2, feuchte_alt: true });
  assert.deepEqual(z({ rh: 45.2, t: 0 }, 24 * H + 1), { feuchte: null, feuchte_alt: false });
  assert.deepEqual(z({ rh: null, t: 0 }, 1), { feuchte: null, feuchte_alt: false });
  assert.deepEqual(z(undefined, 1), { feuchte: null, feuchte_alt: false });
  assert.deepEqual(z({ rh: 40, t: 10 * H }, 9 * H), { feuchte: null, feuchte_alt: false });
});

test('feuchte.json: letzter Wert je Raum über einen Neustart (Nebendatei, dann umbenennen), höchstens einmal je Minute', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10 * H });
  const ordner = neuerOrdner('neustart');
  const datei = path.join(ordner, 'feuchte.json');
  const f = feuchte.erstelle({ feuchte: KONF, ordner });
  f.nachrichtShelly('shellyhtg3-wohn/status/humidity:0', '{"id":0,"rh":45.2}', false, Date.now());
  t.mock.timers.tick(1);
  assert.deepEqual(JSON.parse(fs.readFileSync(datei, 'utf8')).raeume, { wohn: { rh: 45.2, t: 10 * H } });
  f.nachrichtVenus('N/k/temperature/106/Humidity', '{"value": 51}', false, Date.now());
  t.mock.timers.tick(30000);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(datei, 'utf8')).raeume).length, 1, 'erst nach einer Minute wieder');
  t.mock.timers.tick(30000);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(datei, 'utf8')).raeume).sort(), ['schlaf', 'wohn']);
  assert.ok(!fs.existsSync(`${datei}.neu`));
  f.nachrichtVenus('N/k/temperature/103/Humidity', '{"value": 40}', false, Date.now());
  f.stopp(); // schreibt Ausstehendes sofort
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(datei, 'utf8')).raeume).length, 3);
  // Neustart: Werte samt Zeit wieder da; Räume, die nicht mehr eingetragen sind, fallen weg
  const g = feuchte.erstelle({ feuchte: { wohn: { shelly: 'shellyhtg3-wohn' }, schlaf: { venus: 106 } }, ordner });
  assert.deepEqual(g.werte(), { wohn: { rh: 45.2, t: 10 * H }, schlaf: { rh: 51, t: 10 * H + 1 } });
  g.stopp();
});

test('feuchte.json kaputt, zu groß oder unsinnig: leer, nie werfen', () => {
  const ordner = neuerOrdner('kaputt');
  const datei = path.join(ordner, 'feuchte.json');
  for (const inhalt of ['{kaputt', '[]', 'null', JSON.stringify({ raeume: { wohn: { rh: 'x', t: 1 } } }), JSON.stringify({ raeume: { wohn: { rh: 150, t: 1 } } }),
    JSON.stringify({ raeume: { wohn: { rh: 40, t: 'gestern' } } }), `{"raeume":{"wohn":{"rh":40,"t":1}},"x":"${'a'.repeat(5000)}"}`]) {
    fs.writeFileSync(datei, inhalt);
    const f = feuchte.erstelle({ feuchte: KONF, ordner });
    assert.deepEqual(f.werte(), {}, inhalt.slice(0, 40));
    f.stopp();
  }
  // Ordner, in den nicht geschrieben werden kann: kein Wurf
  const f = feuchte.erstelle({ feuchte: KONF, ordner: path.join(ordner, 'gibt', 'es', 'nicht') });
  f.nachrichtVenus('N/k/temperature/103/Humidity', '{"value": 40}', false, 1);
  assert.doesNotThrow(() => f.stopp());
});

test('Konfiguration: feuchte optional; Räume aus raeume, venus 0 bis 999 mit venus, shelly mit mqtt; Meldungen ohne Werte', () => {
  const basis = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
  const mitVenus = { ...basis, venus: { host: '192.0.2.11', port: 1883, akku: 512 } };
  assert.deepEqual(einstellungen.pruefe(mitVenus), []);
  assert.deepEqual(einstellungen.pruefe({ ...mitVenus, feuchte: KONF }), []);
  const m = (f, b = mitVenus) => einstellungen.pruefe({ ...b, feuchte: f });
  assert.deepEqual(m([]), ['feuchte: muss ein Objekt sein']);
  assert.deepEqual(m({ bad: { venus: 1 } }), ['feuchte.bad: kein Raum aus raeume']);
  assert.deepEqual(m({ wohn: 3 }), ['feuchte.wohn: muss ein Objekt sein']);
  assert.deepEqual(m({ wohn: {} }), ['feuchte.wohn: genau eine Quelle (venus, shelly oder shellies)']);
  assert.deepEqual(m({ wohn: { venus: 1, shelly: 'a' } }), ['feuchte.wohn: genau eine Quelle (venus, shelly oder shellies)']);
  assert.deepEqual(m({ wohn: { knx: 1 } }), ['feuchte.wohn: genau eine Quelle (venus, shelly oder shellies)']);
  for (const v of [-1, 1000, 1.5, '103']) assert.deepEqual(m({ wohn: { venus: v } }), ['feuchte.wohn.venus: muss eine ganze Zahl von 0 bis 999 sein'], String(v));
  assert.deepEqual(m({ wohn: { venus: 0 } }), []);
  assert.deepEqual(m({ wohn: { venus: 999 } }), []);
  for (const g of ['', 'a/b', 'a+b', 'a b', '#', 'x'.repeat(41), 5]) {
    assert.deepEqual(m({ wohn: { shelly: g } }), ['feuchte.wohn.shelly: nur Buchstaben, Ziffern, - und _, höchstens 40 Zeichen'], String(g));
  }
  assert.deepEqual(m({ wohn: { shelly: 'A-z_09'.padEnd(40, 'x') } }), []);
  const { venus, ...ohneVenus } = mitVenus; // eslint-disable-line no-unused-vars
  assert.deepEqual(m({ schlaf: { venus: 106 } }, ohneVenus), ['feuchte.schlaf.venus: braucht venus (Broker der Victron-Anlage)']);
  const { mqtt, ...ohneMqtt } = mitVenus; // eslint-disable-line no-unused-vars
  const ohneMqttMitEvcc = { ...ohneMqtt, quellen: { ...ohneMqtt.quellen, evcc: 'http://192.0.2.1:7070' } };
  assert.deepEqual(m({ wohn: { shelly: 'ht' } }, ohneMqttMitEvcc), ['feuchte.wohn.shelly: braucht mqtt (Broker der NAS)']);
});

// ---- Shelly H&T der ersten Generation am Broker der Venus: shellies/<Gerät>/sensor/humidity mit der nackten Zahl ----
const KONF1 = { ...KONF, wohn: { shellies: 'shellyht-AB12CD' } };
const T1 = 'shellies/shellyht-AB12CD/sensor/humidity';

test('Shellies (Generation 1): genau ein Thema, an der Venus-Verbindung, nicht an der NAS-Verbindung', () => {
  const f = feuchte.erstelle({ feuchte: KONF1 });
  assert.deepEqual(f.shelliesThemen, [T1]);
  assert.deepEqual(f.shellyThemen, [], 'nicht am Broker der NAS');
  assert.ok(!f.venusThemen.includes(T1), 'eigene Liste, die der Sammler zur Venus-Liste dazunimmt');
  const ohne = feuchte.erstelle({ feuchte: { schlaf: { venus: 106 } } });
  assert.deepEqual(ohne.shelliesThemen, []);
  f.stopp(); ohne.stopp();
});

test('Shellies: gute Zahl, Grenzen 0/100, 101, -1, NaN, Exponent, leer, lang, Text, gespeichert; fremde Themen zählen nicht', () => {
  const f = feuchte.erstelle({ feuchte: KONF1 });
  const sende = (x, retain = false, t = 1, thema = T1) => f.nachrichtShellies(thema, x, retain, t);
  sende('47.5', false, 1);
  assert.deepEqual(f.werte(), { wohn: { rh: 47.5, t: 1 } });
  for (const x of ['NaN', '', ' ', '1e2', '-1', '+5', '.', '5.5.5', 'abc', '47,5', '47.5 %', '123456789', '4 7', '47.5\n', 'Infinity', '{"value":47}']) {
    sende(x, false, 2);
    assert.deepEqual(f.werte().wohn, { rh: 47.5, t: 1 }, JSON.stringify(x));
  }
  sende('99', true, 3); // gespeichert: Alter unbekannt
  assert.deepEqual(f.werte().wohn, { rh: 47.5, t: 1 });
  sende('47.5', false, 4, 'shellies/shellyht-ANDERES/sensor/humidity');
  sende('47.5', false, 4, 'shellies/shellyht-AB12CD/sensor/temperature');
  sende('47.5', false, 4, 'shellies/shellyht-AB12CD/sensor/humidity/x');
  sende('47.5', false, 4, 'shellyht-AB12CD/sensor/humidity');
  assert.deepEqual(f.werte().wohn, { rh: 47.5, t: 1 });
  f.nachrichtShellies(T1, '47.5', false, NaN);
  f.nachrichtShellies(null, '47.5', false, 5);
  assert.deepEqual(f.werte().wohn, { rh: 47.5, t: 1 });
  sende('0', false, 5);
  assert.deepEqual(f.werte().wohn, { rh: 0, t: 5 });
  sende('100', false, 6);
  assert.deepEqual(f.werte().wohn, { rh: 100, t: 6 });
  sende('100.5', false, 7);
  assert.deepEqual(f.werte().wohn, { rh: null, t: 7 }, 'außerhalb 0 bis 100: null mit Zeit');
  sende('101', false, 8);
  assert.deepEqual(f.werte().wohn, { rh: null, t: 8 });
  sende('0047.50', false, 9);
  assert.deepEqual(f.werte().wohn, { rh: 47.5, t: 9 });
  // andere Verbindungen nehmen das Thema nicht an
  f.nachrichtVenus(T1, '60', false, 10);
  f.nachrichtShelly(T1, '60', false, 10);
  assert.deepEqual(f.werte().wohn, { rh: 47.5, t: 9 });
  f.stopp();
});

test('Shellies: Halten über Neustart, alt nach 6 h, weg nach 24 h, Stand ohne Gerätenamen', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10 * H });
  const ordner = neuerOrdner('shellies');
  const datei = path.join(ordner, 'feuchte.json');
  const f = feuchte.erstelle({ feuchte: KONF1, ordner });
  f.nachrichtShellies(T1, '47.5', false, Date.now());
  t.mock.timers.tick(1);
  const roh = fs.readFileSync(datei, 'utf8');
  assert.deepEqual(JSON.parse(roh).raeume, { wohn: { rh: 47.5, t: 10 * H } });
  for (const text of [roh, JSON.stringify(f.werte())]) {
    assert.ok(!text.includes('AB12CD') && !text.includes('shellies') && !text.includes('shellyht'), 'kein Gerätename im Stand oder in der Datei');
  }
  f.stopp();
  const g = feuchte.erstelle({ feuchte: KONF1, ordner });
  assert.deepEqual(g.werte(), { wohn: { rh: 47.5, t: 10 * H } });
  assert.deepEqual(feuchte.zustand(g.werte().wohn, 10 * H + 6 * H), { feuchte: 47.5, feuchte_alt: false });
  assert.deepEqual(feuchte.zustand(g.werte().wohn, 10 * H + 6 * H + 1), { feuchte: 47.5, feuchte_alt: true });
  assert.deepEqual(feuchte.zustand(g.werte().wohn, 10 * H + 24 * H + 1), { feuchte: null, feuchte_alt: false });
  g.stopp();
});

test('Konfiguration: shellies braucht venus, Gerätename geprüft, genau eine Quelle; Meldungen ohne Werte', () => {
  const basis = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
  const mitVenus = { ...basis, venus: { host: '192.0.2.11', port: 1883, akku: 512 } };
  const m = (f, b = mitVenus) => einstellungen.pruefe({ ...b, feuchte: f });
  assert.deepEqual(m({ wohn: { shellies: 'shelly-ht-wohnzimmer' } }), []);
  assert.deepEqual(m({ wohn: { shellies: 'A-z_09'.padEnd(40, 'x') } }), []);
  for (const g of ['', 'a/b', 'a+b', 'a b', '#', 'x'.repeat(41), 5, null]) {
    assert.deepEqual(m({ wohn: { shellies: g } }), ['feuchte.wohn.shellies: nur Buchstaben, Ziffern, - und _, höchstens 40 Zeichen'], String(g));
  }
  const { venus, ...ohneVenus } = mitVenus; // eslint-disable-line no-unused-vars
  assert.deepEqual(m({ wohn: { shellies: 'ht' } }, ohneVenus), ['feuchte.wohn.shellies: braucht venus (Broker der Victron-Anlage)']);
  assert.deepEqual(m({ wohn: { shellies: 'ht', shelly: 'ht' } }), ['feuchte.wohn: genau eine Quelle (venus, shelly oder shellies)']);
  assert.deepEqual(m({ wohn: { shellies: 'ht', venus: 103 } }), ['feuchte.wohn: genau eine Quelle (venus, shelly oder shellies)']);
  assert.deepEqual(m({ wohn: {} }), ['feuchte.wohn: genau eine Quelle (venus, shelly oder shellies)']);
});
