'use strict';
// Wallbox steuern über den ganzen Weg: POST /api/schalte → Sammler → src/evccsteuern.js → Nachbildung von evcc auf
// 127.0.0.1, die den Befehl annimmt und im Zustand spiegelt; Stand mit modus_roh, ziel und steuerung.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { starteHttp } = require('../werkzeuge/quellen_nachbildung.js');
const sammler = require('../src/sammler.js');
const server = require('../src/server.js');
const stand = require('../src/stand.js');
const { hole } = require('../src/abruf.js');

const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function bis(f, ms = 3000) { const e = Date.now() + ms; while (!f()) { if (Date.now() > e) throw new Error('nicht erreicht'); await warte(10); } }

const E = (basis, mehr = {}) => ({
  port: 0,
  adresse: '127.0.0.1',
  quellen: { evcc: basis, wpapp: basis, teslable: basis },
  ladepunkte: { wp: 'Panasonic Leisha', wallbox: ['EV Charger', 'Garage'], warmwasser: 'BWWP' },
  autos: [{ name: 'Model 3', bild: 'model3', modell: '3' }],
  raeume: {},
  bewegung: 'aus',
  daten: { ordner: '/nirgends' },
  ...mehr,
});

function post(port, koerper) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/schalte', agent: false,
      headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}` } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end(koerper);
  });
}

test('Nachbildung von evcc: erdachte Modi, nimmt erlaubte POST an und spiegelt sie im Zustand; alles andere 404', async () => {
  const web = await starteHttp(0, { evcc: true });
  const b = `http://127.0.0.1:${web.address().port}`;
  try {
    let z = await hole(`${b}/api/state`, 2000);
    const lp = (t) => (z.json.result || z.json).loadpoints.find((x) => x.title === t);
    assert.equal(lp('EV Charger').mode, 'smart');
    assert.equal(lp('Garage').mode, 'off');
    assert.equal(lp('BWWP').chargerFeatureHeating, true);
    const roh = (methode, pfad) => new Promise((r) => { const q = http.request({ host: '127.0.0.1', port: web.address().port, method: methode, path: pfad, agent: false }, (res) => { res.resume(); r(res.statusCode); }); q.end(); });
    assert.equal(await roh('POST', '/api/loadpoints/4/mode/now'), 200);
    assert.equal(await roh('POST', '/api/loadpoints/1/limitsoc/90'), 200);
    for (const p of ['/api/loadpoints/4/mincurrent/6', '/api/batterymode', '/api/loadpoints/9/mode/pv', '/api/loadpoints/4/mode/fast']) assert.equal(await roh('POST', p), 404, p);
    z = await hole(`${b}/api/state`, 2000);
    assert.equal(lp('Garage').mode, 'now');
    assert.equal(lp('EV Charger').effectiveLimitSoc, 90);
    assert.deepEqual(web.befehle(), ['/api/loadpoints/4/mode/now', '/api/loadpoints/1/limitsoc/90']);
    // ohne evcc: true (wie in den übrigen Tests) nimmt sie nichts an
    const alt = await starteHttp(0);
    try {
      const r = await new Promise((ok) => { const q = http.request({ host: '127.0.0.1', port: alt.address().port, method: 'POST', path: '/api/loadpoints/4/mode/now', agent: false }, (res) => { res.resume(); ok(res.statusCode); }); q.end(); });
      assert.equal(r, 404);
    } finally { alt.close(); }
  } finally { web.close(); }
});

test('ganzer Weg: POST /api/schalte → evcc (Nachbildung) → Stand; Wärmepumpe nie; Bremse; Protokoll ohne Adresse', async () => {
  const web = await starteHttp(0, { evcc: true });
  const basis = `http://127.0.0.1:${web.address().port}`;
  const log = [];
  const e = E(basis);
  const s = sammler.starte({ E: e, hole, log: (t) => log.push(t), umgebung: {} });
  const srv = await server.starte({ E: e, stand: () => ({}), tick: () => Date.now(), seitenOrdner: __dirname, schalte: s.schalte, wallbox: s.steuereWallbox });
  const st = () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E: e });
  try {
    await bis(() => s.zeiten().evcc);
    let w = st().detail.wallbox;
    assert.deepEqual(w.map((x) => [x.name, x.modus_roh, x.ziel]), [['EV Charger', 'smart', 80], ['Garage', 'off', null]]);
    assert.deepEqual(w[0].steuerung, { modi: ['off', 'pv', 'minpv', 'now', 'smart'], gesperrt: false });
    assert.equal(await post(srv.port, '{"ladepunkt":"Garage","modus":"now"}'), 200);
    assert.deepEqual(web.befehle(), ['/api/loadpoints/4/mode/now']);
    await bis(() => st().detail.wallbox[1].modus_roh === 'now');
    assert.equal(await post(srv.port, '{"ladepunkt":"Garage","modus":"pv"}'), 429, 'binnen 500 ms');
    assert.equal(await post(srv.port, '{"ladepunkt":"EV Charger","ziel":85}'), 200);
    await bis(() => st().detail.wallbox[0].ziel === 85);
    await warte(520);
    assert.equal(await post(srv.port, '{"ladepunkt":"Garage","ziel":80}'), 503, 'ohne angestecktes Auto kein Ladeziel');
    for (const k of ['{"ladepunkt":"BWWP","modus":"off"}', '{"ladepunkt":"Panasonic Leisha","modus":"now"}', '{"ladepunkt":"Garage","modus":"now","n":2}',
      '{"ladepunkt":"Garage","modus":"now","ziel":80}', '{"ladepunkt":"Garage","ziel":"80"}', '{"ladepunkt":"Garage","ziel":82}', '{"ladepunkt":"Garage"}',
      '{"ladepunkt":"Garage","pfad":"/api/batterymode"}', '{"name":"Garage","modus":"now"}', '{"ladepunkt":"Garage","modus":"/api/batterymode"}']) {
      assert.equal(await post(srv.port, k), 400, k);
    }
    assert.deepEqual(web.befehle(), ['/api/loadpoints/4/mode/now', '/api/loadpoints/1/limitsoc/85']);
    assert.ok(log.includes('Wallbox: Garage → Schnell'));
    assert.ok(log.includes('Wallbox: EV Charger → Ziel 85 %'));
    assert.ok(log.every((x) => !/127\.0\.0\.1|FEHLER/.test(x)), log.join('\n'));
    // Wärmepumpe versehentlich unter wallbox: weiter nie
    const e2 = E(basis, { ladepunkte: { wp: 'Panasonic Leisha', wallbox: ['EV Charger', 'Garage', 'BWWP', 'Panasonic Leisha'], warmwasser: 'BWWP' } });
    const s2 = sammler.starte({ E: e2, hole, log: () => {}, umgebung: {} });
    try {
      await bis(() => s2.zeiten().evcc);
      for (const t of ['BWWP', 'Panasonic Leisha']) assert.equal((await s2.steuereWallbox({ ladepunkt: t, modus: 'now' })).status, 403, t);
      const d = stand.baue({ roh: s2.roh(), zeiten: s2.zeiten(), jetzt: Date.now(), E: e2 }).detail.wallbox;
      assert.deepEqual(d.map((x) => x.steuerung.gesperrt), [false, false, true, true]);
    } finally { s2.stopp(); }
    assert.equal(web.befehle().length, 2);
  } finally { s.stopp(); await srv.stopp(); web.close(); }
});

test('evcc lehnt ab oder antwortet nicht → 502; evcc alt → 503 und Flächen gesperrt; ohne quellen.evcc keine Steuerung', async () => {
  let art = 'nein';
  const zustand = JSON.stringify({ loadpoints: [{ title: 'EV Charger', mode: 'pv', connected: false, chargerFeatureHeating: false }, { title: 'Garage', mode: 'off', chargerFeatureHeating: false }] });
  const evcc = http.createServer((req, res) => {
    req.resume();
    if (req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(zustand); }
    if (art === 'nein') { res.writeHead(500); return res.end('{"error":"x"}'); }
    // art 'still': antwortet nie (Zeitgrenze 4 s)
  });
  await new Promise((r) => evcc.listen(0, '127.0.0.1', r));
  const basis = `http://127.0.0.1:${evcc.address().port}`;
  const e = E(basis);
  const s = sammler.starte({ E: e, hole, log: () => {}, umgebung: {} });
  try {
    await bis(() => s.zeiten().evcc);
    assert.equal((await s.steuereWallbox({ ladepunkt: 'Garage', modus: 'now' })).status, 502);
    art = 'still';
    await warte(520);
    const t0 = Date.now();
    assert.equal((await s.steuereWallbox({ ladepunkt: 'Garage', modus: 'pv' })).status, 502);
    assert.ok(Date.now() - t0 >= 3900, 'Zeitgrenze 4 s');
  } finally { s.stopp(); evcc.closeAllConnections(); evcc.close(); }
  // alt: Zustand älter als 30 s
  const roh = { evcc: JSON.parse(zustand) };
  const jetzt = 10_000_000;
  const d = stand.baue({ roh, zeiten: { evcc: jetzt - 31_000 }, jetzt, E: e }).detail.wallbox;
  assert.ok(d.every((x) => x.steuerung && x.steuerung.gesperrt === true));
  const frisch = stand.baue({ roh, zeiten: { evcc: jetzt - 1000 }, jetzt, E: e }).detail.wallbox;
  assert.deepEqual(frisch.map((x) => x.steuerung.gesperrt), [false, false]);
  const ohne = stand.baue({ roh, zeiten: { evcc: jetzt - 1000 }, jetzt, E: { ...e, quellen: { wpapp: basis, teslable: basis } } }).detail.wallbox;
  assert.ok(ohne.every((x) => x.steuerung === null));
  const ohneS = sammler.starte({ E: { ...e, quellen: { wpapp: basis, teslable: basis }, mqtt: undefined }, hole: () => new Promise(() => {}), log: () => {}, umgebung: {} });
  try { assert.equal((await ohneS.steuereWallbox({ ladepunkt: 'Garage', modus: 'now' })).status, 404); } finally { ohneS.stopp(); }
  // nur die Modi aus wallbox_modi
  const eng = stand.baue({ roh, zeiten: { evcc: jetzt - 1000 }, jetzt, E: { ...e, wallbox_modi: ['off', 'pv', 'now'] } }).detail.wallbox;
  assert.deepEqual(eng[0].steuerung.modi, ['off', 'pv', 'now']);
});

test('evcc über MQTT: die Nummer kommt nie aus dem Themenbaum, sondern frisch per HTTP von evcc', async () => {
  const web = await starteHttp(0, { evcc: true });
  const basis = `http://127.0.0.1:${web.address().port}`;
  let nachricht = null;
  let zustand = null;
  const verbinde = (o) => { if (!nachricht) { nachricht = o.beiNachricht; zustand = o.beiZustand; } return { ende() {} }; };
  const e = E(basis, { mqtt: { host: '127.0.0.1', port: 1 } });
  const s = sammler.starte({ E: e, hole, verbinde, log: () => {}, umgebung: {} });
  try {
    zustand(true);
    // alter Baum: Garage als 1, Wärmepumpe (BWWP) als 4 – in evcc (Nachbildung) ist es umgekehrt: Garage 4, BWWP 3, Nr. 1 EV Charger
    for (const [t, x] of [['evcc/loadpoints/1/title', 'Garage'], ['evcc/loadpoints/2/title', 'EV Charger'], ['evcc/loadpoints/4/title', 'BWWP'], ['evcc/site/pvPower', '100']]) nachricht(t, x, false);
    assert.equal((await s.steuereWallbox({ ladepunkt: 'Garage', modus: 'now' })).status, 200);
    assert.deepEqual(web.befehle(), ['/api/loadpoints/4/mode/now'], 'Nummer aus der frischen Antwort, nicht aus dem Baum');
  } finally { s.stopp(); web.close(); }
  // evcc nicht erreichbar: nichts senden, 503 – auch wenn der Baum vollständig und frisch ist
  const tot = http.createServer(() => {});
  await new Promise((r) => tot.listen(0, '127.0.0.1', r));
  const port = tot.address().port;
  tot.close();
  const web2 = await starteHttp(0, { evcc: true });
  const e2 = E(`http://127.0.0.1:${port}`, { mqtt: { host: '127.0.0.1', port: 1 } });
  let nach2 = null;
  let zust2 = null;
  const s2 = sammler.starte({ E: e2, hole, verbinde: (o) => { if (!nach2) { nach2 = o.beiNachricht; zust2 = o.beiZustand; } return { ende() {} }; }, log: () => {}, umgebung: {} });
  try {
    zust2(true);
    for (const [t, x] of [['evcc/loadpoints/1/title', 'Garage'], ['evcc/loadpoints/2/title', 'EV Charger'], ['evcc/site/pvPower', '100']]) nach2(t, x, false);
    assert.equal((await s2.steuereWallbox({ ladepunkt: 'Garage', modus: 'now' })).status, 503);
    assert.deepEqual(web2.befehle(), []);
  } finally { s2.stopp(); web2.close(); }
});
