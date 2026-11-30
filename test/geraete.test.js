'use strict';
// Geräte im Hausnetz im Sammler und im Stand: gestaffelte Abfrage, hängendes Gerät bremst nichts, alt nach 60 s,
// Warnung Gefrierschrank, ganzer Weg über POST /api/schalte gegen die Nachbildung der drei Arten auf 127.0.0.1.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { starteGeraete } = require('../werkzeuge/quellen_nachbildung.js');
const sammler = require('../src/sammler.js');
const server = require('../src/server.js');
const stand = require('../src/stand.js');
const G = require('../src/quellen/geraete.js');
const { hole } = require('../src/abruf.js');

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function bis(f, ms = 4000) { const e = Date.now() + ms; while (!f()) { if (Date.now() > e) throw new Error('nicht erreicht'); await warte(10); } }
const ruhig = () => new Promise(() => {}); // Abruf, der nie antwortet (für Quellen, die hier keine Rolle spielen)

const GERAETE = (host) => [
  { name: 'Sofa', art: 'homekit', host, kanal: 1, symbol: 'licht', gruppe: 'Licht' },
  { name: 'Esstisch', art: 'homekit', host, kanal: 2, symbol: 'licht', gruppe: 'Licht' },
  { name: 'LED-Streifen', art: 'rgbw2', host, kanal: 0, symbol: 'licht', gruppe: 'Licht', dimmbar: true },
  { name: 'Gefrierschrank', art: 'tasmota', host, nur_lesen: true, symbol: 'kaelte', gruppe: 'Haus', warnen: { aus: true, ohne_antwort_min: 15 } },
];
const E = (geraete) => ({ port: 0, adresse: '127.0.0.1', quellen: { wpapp: 'http://127.0.0.1:1', teslable: 'http://127.0.0.1:1' },
  ladepunkte: { wp: 'WP', wallbox: ['EV Charger'] }, autos: [], raeume: {}, bewegung: 'aus', daten: { ordner: '/nirgends' }, geraete });

function post(port, koerper) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/schalte', agent: false,
      headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end(koerper);
  });
}

test('Nachbildung der drei Arten auf 127.0.0.1: lesen, schalten, dimmen; nur lesen nie; Stand ohne host und kanal', async () => {
  const ger = await starteGeraete(0);
  const e = E(GERAETE('127.0.0.1'));
  const log = [];
  const s = sammler.starte({ E: e, hole: (u, z, m) => (u.startsWith('http://127.0.0.1:1/') ? ruhig() : hole(u, z, m)), log: (t) => log.push(t), umgebung: { VORLAGEN: '1', GERAETE_PORT: String(ger.address().port) } });
  const srv = await server.starte({ E: e, stand: () => ({}), tick: () => Date.now(), seitenOrdner: __dirname, geraet: s.steuereGeraet });
  const st = () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E: e });
  const g = (n) => st().geraete.find((x) => x.name === n);
  try {
    await bis(() => st().geraete.every((x) => !x.alt), 9000); // gestaffelt: das vierte Gerät kommt nach 7,5 s
    assert.deepEqual(st().geraete, [
      { name: 'Sofa', art: 'homekit', symbol: 'licht', gruppe: 'Licht', an: true, helligkeit: null, leistung_w: null, heute_kwh: null, nur_lesen: false, dimmbar: false, alt: false },
      { name: 'Esstisch', art: 'homekit', symbol: 'licht', gruppe: 'Licht', an: false, helligkeit: null, leistung_w: null, heute_kwh: null, nur_lesen: false, dimmbar: false, alt: false },
      { name: 'LED-Streifen', art: 'rgbw2', symbol: 'licht', gruppe: 'Licht', an: true, helligkeit: 40, leistung_w: null, heute_kwh: null, nur_lesen: false, dimmbar: true, alt: false },
      { name: 'Gefrierschrank', art: 'tasmota', symbol: 'kaelte', gruppe: 'Haus', an: true, helligkeit: null, leistung_w: 112, heute_kwh: 0.58, nur_lesen: true, dimmbar: false, alt: false },
    ]);
    assert.ok(!/127\.0\.0\.1|kanal|host/.test(JSON.stringify(st().geraete)));
    assert.equal(await post(srv.port, '{"geraet":"Sofa","an":false}'), 200);
    await bis(() => g('Sofa').an === false, 1500); // sofort neu abgefragt, nicht erst nach 10 s
    assert.equal(await post(srv.port, '{"geraet":"LED-Streifen","helligkeit":70}'), 200);
    await bis(() => g('LED-Streifen').helligkeit === 70, 1500);
    assert.equal(await post(srv.port, '{"geraet":"Esstisch","an":true}'), 200);
    assert.equal(await post(srv.port, '{"geraet":"Esstisch","an":false}'), 429, 'je Gerät 500 ms');
    assert.equal(await post(srv.port, '{"geraet":"Gefrierschrank","an":false}'), 403);
    assert.equal(await post(srv.port, '{"geraet":"Esstisch","helligkeit":50}'), 400, 'nicht dimmbar');
    assert.equal(await post(srv.port, '{"geraet":"Garten","an":true}'), 400);
    assert.deepEqual(ger.befehle(), [
      'POST /rpc/Shelly.SetState {"id":1,"type":0,"state":{"state":false}}',
      'GET /color/0?turn=on&gain=70',
      'POST /rpc/Shelly.SetState {"id":2,"type":0,"state":{"state":true}}',
    ]);
    assert.deepEqual(log.filter((x) => x.startsWith('Gerät:')), ['Gerät: Sofa → aus', 'Gerät: LED-Streifen → 70 %', 'Gerät: Esstisch → an']);
    assert.ok(log.every((x) => !/127\.0\.0\.1|FEHLER/.test(x)));
  } finally { s.stopp(); await srv.stopp(); ger.close(); }
});

test('ohne VORLAGEN=1 kein fremder Port: Geräte immer an Port 80', async () => {
  const urls = [];
  const s = sammler.starte({ E: E(GERAETE('127.0.0.1').slice(0, 1)), hole: (u) => { urls.push(u); return ruhig(); }, log: () => {}, umgebung: { GERAETE_PORT: '1234' } });
  try {
    await bis(() => urls.some((u) => u.includes('Shelly')));
    assert.ok(urls.includes('http://127.0.0.1/rpc/Shelly.GetInfoExt'), urls.join());
  } finally { s.stopp(); }
  const urls2 = [];
  const s2 = sammler.starte({ E: E([{ name: 'X', art: 'rgbw2', host: '192.0.2.13', kanal: 0 }]), hole: (u) => { urls2.push(u); return ruhig(); }, log: () => {}, umgebung: { VORLAGEN: '1', GERAETE_PORT: '1234' } });
  try {
    await bis(() => urls2.some((u) => u.includes('192.0.2.13')));
    assert.ok(urls2.includes('http://192.0.2.13/status'), 'fremder Port nur für 127.0.0.1');
  } finally { s2.stopp(); }
});

test('gestaffelt alle 10 s, je Gerät höchstens eine Abfrage; ein hängendes Gerät bremst die anderen und den Dienst nie; alt nach 60 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const abrufe = [];
  const hk = { components: [{ id: 1, type: 0, state: true }, { id: 2, type: 0, state: false }] };
  // Gerät 192.0.2.11 hängt (antwortet nie), die übrigen sofort
  const fake = (u, zeit) => {
    abrufe.push([Date.now(), u, zeit]);
    if (u.startsWith('http://192.0.2.11/')) return ruhig();
    if (u.includes('/rpc/')) return Promise.resolve({ status: 200, json: hk });
    if (u.includes('/status')) return Promise.resolve({ status: 200, json: { lights: [{ ison: true, gain: 30 }] } });
    if (u.includes('Status%208')) return Promise.resolve({ status: 200, json: { StatusSNS: { ENERGY: { Power: 0, Today: 0.2 } } } });
    if (u.includes('cmnd=Power')) return Promise.resolve({ status: 200, json: { POWER: 'ON' } });
    return ruhig();
  };
  const liste = [
    { name: 'Hängt', art: 'homekit', host: '192.0.2.11', kanal: 1 },
    { name: 'Sofa', art: 'homekit', host: '192.0.2.12', kanal: 1 },
    { name: 'LED', art: 'rgbw2', host: '192.0.2.13', kanal: 0 },
    { name: 'Gefrierschrank', art: 'tasmota', host: '192.0.2.14', warnen: { aus: true, ohne_antwort_min: 15 } },
  ];
  const e = E(liste);
  const s = sammler.starte({ E: e, hole: fake, log: () => {}, umgebung: {} });
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  try {
    await flush();
    const erste = (host) => abrufe.find((a) => a[1].includes(host));
    for (let ms = 0; ms <= 7500; ms += 2500) { t.mock.timers.tick(ms === 0 ? 0 : 2500); await flush(); }
    assert.deepEqual(['192.0.2.11', '192.0.2.12', '192.0.2.13', '192.0.2.14'].map((h) => erste(h)[0] - 1_000_000), [0, 2500, 5000, 7500], 'gestaffelt');
    assert.ok(abrufe.filter((a) => a[1].includes('192.0.2.1')).every((a) => a[2] === 2000), 'Zeitgrenze 2 s');
    for (let i = 0; i < 12; i++) { t.mock.timers.tick(10_000); await flush(); }
    const zahl = (h) => abrufe.filter((a) => a[1].includes(h)).length;
    assert.equal(zahl('192.0.2.11'), 1, 'das hängende Gerät: nur eine laufende Abfrage');
    assert.ok(zahl('192.0.2.12') >= 12, 'die anderen weiter im Takt');
    assert.ok(zahl('192.0.2.14') >= 24, 'Tasmota: zwei Abrufe je Runde');
    const jetzt = Date.now();
    const st = stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt, E: e });
    assert.deepEqual(st.geraete.map((x) => [x.name, x.alt]), [['Hängt', true], ['Sofa', false], ['LED', false], ['Gefrierschrank', false]]);
    assert.deepEqual(st.geraete[0], { name: 'Hängt', art: 'homekit', symbol: 'schalter', gruppe: 'Geräte', an: null, helligkeit: null, leistung_w: null, heute_kwh: null, nur_lesen: false, dimmbar: false, alt: true });
    assert.equal(st.geraete[3].leistung_w, 0);
    assert.ok(!st.meldungen.some((m) => m.startsWith('Gefrierschrank')), '0 W allein: keine Warnung');
    assert.equal((await s.steuereGeraet({ geraet: 'Hängt', an: false })).status, 503, 'alt: nicht schalten');
  } finally { s.stopp(); t.mock.timers.reset(); }
});

test('Warnung Gefrierschrank: ausgeschaltet, antwortet nicht seit HH:MM (nach ohne_antwort_min), 0 W allein nicht; Vorrang in der Fußzeile', async () => {
  const cfg = [{ name: 'Gefrierschrank', art: 'tasmota', host: '192.0.2.16', warnen: { aus: true, ohne_antwort_min: 15 } },
    { name: 'Truhe', art: 'tasmota', host: '192.0.2.17', warnen: { ohne_antwort_min: 30 } }, { name: 'Licht', art: 'rgbw2', host: '192.0.2.18', kanal: 0 }];
  const j = new Date(2026, 10, 30, 14, 0, 0).getTime();
  const lage = (werte, zeit, start = j - 3600_000) => ({ start, liste: [{ name: 'Gefrierschrank', werte, zeit }, { name: 'Truhe', werte: { an: true, leistung_w: 0 }, zeit: j }, { name: 'Licht', werte: { an: false }, zeit: j }] });
  const an0 = { an: true, helligkeit: null, leistung_w: 0, heute_kwh: 0.5 };
  assert.deepEqual(G.warnungen(cfg, lage(an0, j), j), [], '0 W allein');
  assert.deepEqual(G.warnungen(cfg, lage({ ...an0, an: false }, j), j), ['Gefrierschrank ist ausgeschaltet']);
  assert.deepEqual(G.warnungen(cfg, lage(an0, j - 14 * 60000), j), [], 'erst nach 15 min');
  const z = new Date(2026, 10, 30, 13, 41, 0).getTime();
  assert.deepEqual(G.warnungen(cfg, lage(an0, z), j), ['Gefrierschrank antwortet nicht seit 13:41']);
  assert.deepEqual(G.warnungen(cfg, lage({ ...an0, an: false }, z), j), ['Gefrierschrank antwortet nicht seit 13:41'], 'ohne Antwort hat Vorrang vor dem alten „aus“');
  // nie geantwortet: seit dem Start
  const start = new Date(2026, 10, 29, 22, 5, 0).getTime();
  assert.deepEqual(G.warnungen(cfg, lage(null, null, start), j), ['Gefrierschrank antwortet nicht seit So 22:05']);
  assert.deepEqual(G.warnungen(cfg, lage(null, null, j - 60000), j), [], 'gerade gestartet');
  // im Stand vor allen anderen Meldungen, Fußzeile der Übersicht zeigt sie statt „Autarkie heute“
  const s = stand.baue({ roh: { geraete: lage({ ...an0, an: false }, j), verlauf: { heute: { verbraucht: 10, erzeugt: 5, autarkie: 0.5 } } }, zeiten: {}, jetzt: j, E: { ...E(cfg), autos: [] } });
  assert.equal(s.meldungen[0], 'Gefrierschrank ist ausgeschaltet');
  assert.ok(s.meldungen.length > 1, 'die übrigen Meldungen folgen');
  assert.deepEqual(s.warnungen, ['Gefrierschrank ist ausgeschaltet'], 'der Stand kennzeichnet die Warnungen in einer eigenen Liste');
  assert.ok(s.meldungen.slice(1).every((m) => !s.warnungen.includes(m)), 'die übrigen Meldungen sind keine Warnungen');
  const ruhig2 = stand.baue({ roh: { geraete: lage(an0, j) }, zeiten: {}, jetzt: j, E: { ...E(cfg), autos: [] } });
  assert.deepEqual(ruhig2.warnungen, []);
  assert.deepEqual(stand.baue({ roh: {}, zeiten: {}, jetzt: j, E: { ...E([]), autos: [] } }).warnungen, [], 'auch ohne Geräte');
  const { baue } = await import('../seite/modell.mjs');
  assert.equal(baue({ ...s, meldungen: [s.meldungen[0]] }).fusszeile, 'Gefrierschrank ist ausgeschaltet');
});

test('nach einem Gerätebefehl: sofort und nach 1,5 s noch einmal abfragen (Gerät meldet den neuen Zustand erst kurz danach)', async () => {
  let an = false;
  const abrufe = [];
  const dev = http.createServer((req, res) => {
    req.resume();
    if (req.method === 'POST') {
      setTimeout(() => { an = true; }, 1200); // das Gerät meldet den neuen Zustand erst nach 1,2 s
      res.writeHead(200); return res.end('{}');
    }
    abrufe.push(Date.now());
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ components: [{ id: 1, type: 0, state: an }] }));
  });
  await new Promise((r) => dev.listen(0, '127.0.0.1', r));
  const e = E([{ name: 'Sofa', art: 'homekit', host: '127.0.0.1', kanal: 1 }]);
  const s = sammler.starte({ E: e, hole: (u, z, m) => (u.startsWith('http://127.0.0.1:1/') ? ruhig() : hole(u, z, m)), log: () => {}, umgebung: { VORLAGEN: '1', GERAETE_PORT: String(dev.address().port) } });
  const st = () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E: e });
  try {
    await bis(() => st().geraete[0] && st().geraete[0].an === false, 3000);
    const vorher = abrufe.length;
    const t0 = Date.now();
    assert.equal((await s.steuereGeraet({ geraet: 'Sofa', an: true })).status, 200);
    await warte(1000);
    assert.equal(st().geraete[0].an, false, 'nach 1 s meldet das Gerät noch den alten Zustand');
    await bis(() => st().geraete[0].an === true, 2000);
    assert.ok(Date.now() - t0 >= 1400, 'erst die zweite Nachabfrage sieht den neuen Zustand');
    assert.ok(abrufe.length - vorher >= 2, 'sofort und nach 1,5 s');
    // nach dem Stoppen kommt keine Nachabfrage mehr
    const w = abrufe.length;
    await s.steuereGeraet({ geraet: 'Sofa', an: false }).catch(() => {});
    s.stopp();
    await warte(1700);
    assert.ok(abrufe.length <= w + 1, 'nach stopp keine weitere Nachabfrage');
  } finally { s.stopp(); dev.closeAllConnections(); dev.close(); }
});
