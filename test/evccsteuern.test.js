'use strict';
// Wallbox steuern (src/evccsteuern.js): Prüfung erlaubt mit vielen Gegenbeispielen, Zuordnung über den Titel (auch bei
// vertauschter Reihenfolge), Wärmepumpen nie schaltbar, evcc alt → 503, Senden nur gegen einen Server auf 127.0.0.1.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const S = require('../src/evccsteuern.js');

const E = (mehr = {}) => ({
  quellen: { evcc: 'http://127.0.0.1:1' },
  ladepunkte: { wp: 'Panasonic Leisha', wallbox: ['EV Charger', 'Garage'], warmwasser: 'BWWP' },
  ...mehr,
});
const LP = {
  ev: { title: 'EV Charger', mode: 'pv', connected: true, vehicleSoc: 52, effectiveLimitSoc: 80, chargerFeatureHeating: false, chargerFeatureIntegratedDevice: false },
  bwwp: { title: 'BWWP', mode: 'pv', connected: true, vehicleSoc: 37, chargerFeatureHeating: true },
  leisha: { title: 'Panasonic Leisha', mode: 'pv', connected: true, vehicleSoc: 34, chargerFeatureHeating: true, chargerFeatureIntegratedDevice: true },
  garage: { title: 'Garage', mode: 'off', connected: false, vehicleSoc: 0, chargerFeatureHeating: false, chargerFeatureIntegratedDevice: false },
};
const zustand = (...l) => ({ loadpoints: l });
const JETZT = 1_000_000;

test('erlaubt: genau die zwei Formen mit POST', () => {
  for (const m of S.MODI) for (const n of [1, 2, 9, 10, 19, 20]) assert.equal(S.erlaubt('POST', `/api/loadpoints/${n}/mode/${m}`), true, `${n} ${m}`);
  for (let p = 20; p <= 100; p += 5) assert.equal(S.erlaubt('POST', `/api/loadpoints/4/limitsoc/${p}`), true, String(p));
});

test('erlaubt: Gegenbeispiele (andere Wege von evcc, Nummern, Ziele, Schreibweisen)', () => {
  const nein = [
    '/api/loadpoints/1/mincurrent/6', '/api/loadpoints/1/maxcurrent/16', '/api/loadpoints/1/phases/1', '/api/loadpoints/1/enable/threshold/0',
    '/api/loadpoints/1/plan/soc/80/2026-12-01T06:00:00Z', '/api/loadpoints/1/vehicle/x', '/api/loadpoints/1/smartcostlimit/0.2', '/api/loadpoints/1/limitenergy/10',
    '/api/batterymode', '/api/batterydischargecontrol/true', '/api/buffersoc/50', '/api/prioritysoc/50', '/api/residualpower/100', '/api/smartcostlimit/0.1',
    '/api/settings/telemetry/true', '/api/config/loadpoints/1', '/api/auth/login', '/api/system/shutdown', '/api/state', '/',
    '/api/loadpoints/0/mode/pv', '/api/loadpoints/21/mode/pv', '/api/loadpoints/01/mode/pv', '/api/loadpoints/-1/mode/pv', '/api/loadpoints/1.0/mode/pv', '/api/loadpoints/100/mode/pv',
    '/api/loadpoints/1/mode/fast', '/api/loadpoints/1/mode/', '/api/loadpoints/1/mode', '/api/loadpoints/1/mode/PV', '/api/loadpoints/1/Mode/pv', '/API/loadpoints/1/mode/pv',
    '/api/loadpoints/1/limitsoc/19', '/api/loadpoints/1/limitsoc/101', '/api/loadpoints/1/limitsoc/82', '/api/loadpoints/1/limitsoc/15', '/api/loadpoints/1/limitsoc/0',
    '/api/loadpoints/1/limitsoc/080', '/api/loadpoints/1/limitsoc/80.0', '/api/loadpoints/1/limitsoc/105', '/api/loadpoints/1/limitsoc/1000', '/api/loadpoints/1/limitsoc/-80',
    '/api/loadpoints/1/mode/pv?x=1', '/api/loadpoints/1/mode/pv?', '/api/loadpoints/1/mode/pv#a', '/api/loadpoints/1/mode/pv/', '//api/loadpoints/1/mode/pv',
    '/api/loadpoints/1/mode/pv/../../batterymode', '/api/loadpoints/1/../2/mode/pv', '/api/loadpoints/./1/mode/pv', '/api/loadpoints/%31/mode/pv', '/api/loadpoints/1/mode/%70v',
    '/api/loadpoints/1/mode/p%76', '/api/loadpoints/1%2fmode/pv', '/api/loadpoints/1/mode/pv%00', '/api/loadpoints/1/mode/pv ', ' /api/loadpoints/1/mode/pv',
    'http://127.0.0.1/api/loadpoints/1/mode/pv', 'api/loadpoints/1/mode/pv', '/api/loadpoints/1/mode/pv\n', '/api/loadpoints/1/mode/now\r\nX: 1', '/api/loadpoints/ 1/mode/pv',
    '/api/loadpoints/1/limitsoc/80?', '/api/loadpoints/1\\mode\\pv',
  ];
  for (const p of nein) assert.equal(S.erlaubt('POST', p), false, p);
  for (const m of ['GET', 'PUT', 'DELETE', 'post', 'PATCH', '', undefined]) assert.equal(S.erlaubt(m, '/api/loadpoints/1/mode/pv'), false, String(m));
  for (const p of [undefined, null, 1, {}, ['/api/loadpoints/1/mode/pv']]) assert.equal(S.erlaubt('POST', p), false, String(p));
  // engere Liste aus wallbox_modi
  assert.equal(S.erlaubt('POST', '/api/loadpoints/1/mode/now', ['pv', 'off']), false);
  assert.equal(S.erlaubt('POST', '/api/loadpoints/1/mode/pv', ['pv', 'off']), true);
  assert.equal(S.erlaubt('POST', '/api/loadpoints/1/mode/turbo', ['turbo']), false, 'nur Teilmengen der festen Liste');
});

test('befehl: Nummer frisch über den Titel, auch bei vertauschter Reihenfolge', () => {
  const a = S.befehl({ ladepunkt: 'Garage', modus: 'now' }, zustand(LP.ev, LP.bwwp, LP.leisha, LP.garage), JETZT, JETZT, E());
  assert.equal(a.pfad, '/api/loadpoints/4/mode/now');
  const b = S.befehl({ ladepunkt: 'Garage', modus: 'now' }, zustand(LP.garage, LP.leisha, LP.ev, LP.bwwp), JETZT, JETZT, E());
  assert.equal(b.pfad, '/api/loadpoints/1/mode/now');
  const c = S.befehl({ ladepunkt: 'EV Charger', ziel: 80 }, zustand(LP.leisha, LP.bwwp, LP.ev), JETZT, JETZT, E());
  assert.equal(c.pfad, '/api/loadpoints/3/limitsoc/80');
  assert.equal(c.text, 'Ziel 80 %');
  // aus der Antwort von /api/state mit result und aus dem MQTT-Baum (Lücken als null)
  assert.equal(S.befehl({ ladepunkt: 'EV Charger', modus: 'smart' }, { result: zustand(LP.bwwp, LP.ev) }, JETZT, JETZT, E()).pfad, '/api/loadpoints/2/mode/smart');
  assert.equal(S.befehl({ ladepunkt: 'EV Charger', modus: 'off' }, zustand(null, LP.leisha, LP.ev), JETZT, JETZT, E()).pfad, '/api/loadpoints/3/mode/off');
});

test('befehl: Wärmepumpen-Ladepunkte nie schaltbar, auch wenn sie unter wallbox stehen', () => {
  const z = zustand(LP.leisha, LP.bwwp, LP.ev, LP.garage);
  for (const t of ['Panasonic Leisha', 'BWWP']) {
    assert.equal(S.befehl({ ladepunkt: t, modus: 'now' }, z, JETZT, JETZT, E()).status, 400, `${t} nicht unter wallbox`);
    const falsch = E({ ladepunkte: { wp: 'Panasonic Leisha', wallbox: ['EV Charger', 'Garage', t], warmwasser: 'BWWP' } });
    assert.equal(S.befehl({ ladepunkt: t, modus: 'now' }, z, JETZT, JETZT, falsch).status, 403, `${t} versehentlich unter wallbox`);
  }
  // in evcc als Heizgerät gekennzeichnet, Titel aber weder wp noch warmwasser
  const heiz = { title: 'Heizstab', chargerFeatureHeating: true, connected: true, vehicleSoc: 40 };
  const integ = { title: 'Speicher', chargerFeatureIntegratedDevice: true };
  const e2 = E({ ladepunkte: { wp: 'Panasonic Leisha', wallbox: ['EV Charger', 'Heizstab', 'Speicher'] } });
  assert.equal(S.befehl({ ladepunkt: 'Heizstab', modus: 'now' }, zustand(LP.ev, heiz), JETZT, JETZT, e2).status, 403);
  assert.equal(S.befehl({ ladepunkt: 'Heizstab', ziel: 80 }, zustand(heiz, LP.ev), JETZT, JETZT, e2).status, 403);
  assert.equal(S.befehl({ ladepunkt: 'Speicher', modus: 'off' }, zustand(integ, LP.ev), JETZT, JETZT, e2).status, 403);
  // ein Wallbox-Titel, dessen Ladepunkt in evcc plötzlich als Heizgerät erscheint
  assert.equal(S.befehl({ ladepunkt: 'Garage', modus: 'now' }, zustand({ ...LP.garage, chargerFeatureHeating: true }), JETZT, JETZT, E()).status, 403);
});

test('befehl: evcc alt, Titel fehlt oder doppelt → 503; ohne quellen.evcc 404; falsche Werte 400', () => {
  const z = zustand(LP.ev, LP.bwwp, LP.leisha, LP.garage);
  const b = { ladepunkt: 'Garage', modus: 'pv' };
  assert.equal(S.befehl(b, z, JETZT - 30_001, JETZT, E()).status, 503, 'alt');
  assert.equal(S.befehl(b, z, JETZT - 30_000, JETZT, E()).status, 200, 'gerade noch frisch');
  assert.equal(S.befehl(b, z, null, JETZT, E()).status, 503, 'nie gemeldet');
  assert.equal(S.befehl(b, null, JETZT, JETZT, E()).status, 503, 'kein Zustand');
  assert.equal(S.befehl(b, zustand(LP.ev, LP.bwwp), JETZT, JETZT, E()).status, 503, 'fehlt');
  assert.equal(S.befehl(b, zustand(LP.garage, LP.ev, { ...LP.garage }), JETZT, JETZT, E()).status, 503, 'doppelt');
  assert.equal(S.befehl(b, zustand(...new Array(20).fill(LP.ev), LP.garage), JETZT, JETZT, E()).status, 503, 'Nummer 21');
  assert.equal(S.befehl(b, z, JETZT, JETZT, E({ quellen: {} })).status, 404);
  for (const x of [{ ladepunkt: 'Garage', modus: 'fast' }, { ladepunkt: 'Garage', modus: 'NOW' }, { ladepunkt: 'Garage', ziel: 82 }, { ladepunkt: 'Garage', ziel: 19 },
    { ladepunkt: 'Garage', ziel: 101 }, { ladepunkt: 'Garage', ziel: '80' }, { ladepunkt: 'Garage', ziel: 80.5 }, { ladepunkt: 'Garage' }, { ladepunkt: 'Garten', modus: 'pv' },
    { ladepunkt: 1, modus: 'pv' }, null]) {
    assert.equal(S.befehl(x, z, JETZT, JETZT, E()).status, 400, JSON.stringify(x));
  }
  // wallbox_modi engt ein
  assert.equal(S.befehl({ ladepunkt: 'Garage', modus: 'now' }, z, JETZT, JETZT, E({ wallbox_modi: ['off', 'pv'] })).status, 400);
  // Ladeziel nur mit angestecktem Auto, das einen Ladestand meldet
  assert.equal(S.befehl({ ladepunkt: 'Garage', ziel: 80 }, z, JETZT, JETZT, E()).status, 503);
  assert.equal(S.befehl({ ladepunkt: 'EV Charger', ziel: 80 }, z, JETZT, JETZT, E()).status, 200);
});

// Kleiner Server auf 127.0.0.1: zeichnet auf, was ankommt
function empfaenger(antwort) {
  const da = [];
  const srv = http.createServer((req, res) => {
    let rumpf = '';
    req.on('data', (d) => { rumpf += d; });
    req.on('end', () => { da.push({ methode: req.method, pfad: req.url, rumpf, laenge: req.headers['content-length'] }); antwort(req, res); });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, da, basis: `http://127.0.0.1:${srv.address().port}` })));
}

test('sende: nur erlaubte Pfade, Status von evcc; Weiterleitung nicht verfolgt; große Antwort abgeschnitten', async () => {
  let art = 'gut';
  const e = await empfaenger((req, res) => {
    if (art === 'gut') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"result":"now"}'); }
    else if (art === 'weiter') { res.writeHead(302, { Location: '/api/batterymode' }); res.end(); }
    else if (art === 'gross') { res.writeHead(200); res.end('x'.repeat(100_000)); }
    else { res.writeHead(400); res.end('{"error":"x"}'); }
  });
  try {
    assert.equal(await S.sende(e.basis, '/api/loadpoints/2/mode/now'), 200);
    assert.deepEqual(e.da.at(-1), { methode: 'POST', pfad: '/api/loadpoints/2/mode/now', rumpf: '', laenge: '0' });
    assert.equal(await S.sende(`${e.basis}/`, '/api/loadpoints/2/limitsoc/80'), 200);
    art = 'weiter';
    assert.equal(await S.sende(e.basis, '/api/loadpoints/2/mode/pv'), 302);
    assert.equal(e.da.length, 3, 'der Weiterleitung nicht gefolgt');
    art = 'gross';
    assert.equal(await S.sende(e.basis, '/api/loadpoints/2/mode/pv'), 200);
    art = 'nein';
    assert.equal(await S.sende(e.basis, '/api/loadpoints/2/mode/pv'), 400);
    const vorher = e.da.length;
    for (const p of ['/api/batterymode', '/api/loadpoints/2/mincurrent/6', '/api/loadpoints/2/mode/pv?x', '/api/loadpoints/2/limitsoc/82']) assert.equal(await S.sende(e.basis, p), 0, p);
    assert.equal(await S.sende(e.basis, '/api/loadpoints/2/mode/now', ['pv']), 0, 'nicht in wallbox_modi');
    for (const b of [`${e.basis}/api`, `${e.basis}?a=1`, e.basis.replace('http', 'https'), 'x', `http://a:b@127.0.0.1:${e.srv.address().port}`]) assert.equal(await S.sende(b, '/api/loadpoints/2/mode/pv'), 0, b);
    assert.equal(e.da.length, vorher, 'nichts davon kam an');
  } finally { e.srv.close(); }
});

test('sende: Zeitgrenze 4 s, wenn evcc nicht antwortet → 0', async (t) => {
  const e = await empfaenger(() => { /* antwortet nie */ });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const p = S.sende(e.basis, '/api/loadpoints/1/mode/pv');
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(3999);
    let fertig = false;
    p.then(() => { fertig = true; });
    await new Promise((r) => setImmediate(r));
    assert.equal(fertig, false);
    t.mock.timers.tick(1);
    assert.equal(await p, 0);
  } finally { t.mock.timers.reset(); e.srv.closeAllConnections(); e.srv.close(); }
});

// Frischer Zustand von evcc: Ersatz für src/abruf.js (hole(url, grenze) → {status, json}); merkt sich Aufrufe
function frisch(z, { status = 200 } = {}) {
  const f = { aufrufe: [], zustand: z, status };
  f.hole = async (url, grenze) => { f.aufrufe.push([url, grenze]); return f.status === 0 ? { status: 0, json: null } : { status: f.status, json: f.zustand }; };
  return f;
}
const aufbau = (z, mehr = {}) => {
  const f = frisch(z);
  const gesendet = [];
  const log = [];
  const st = { wert: 200 };
  const o = { E: E(), log: (x) => log.push(x), uhr: () => o.jetzt, hole: f.hole, senden: async (basis, pfad) => { gesendet.push([basis, pfad]); return st.wert; }, jetzt: JETZT, ...mehr };
  return { f, gesendet, log, st, o, h: S.erstelle(o) };
};

test('Hülle: 200 nur bei 200 von evcc, sonst 502; Bremse vor dem Senden gebucht; Protokoll ohne Adresse', async () => {
  const z = zustand(LP.bwwp, LP.ev, LP.leisha, LP.garage);
  const { gesendet, log, st, o, h } = aufbau(z);
  assert.deepEqual(await h.steuere({ ladepunkt: 'Garage', modus: 'now' }), { status: 200 });
  assert.deepEqual(gesendet.at(-1), ['http://127.0.0.1:1', '/api/loadpoints/4/mode/now']);
  assert.equal(log.at(-1), 'Wallbox: Garage → Schnell');
  assert.equal((await h.steuere({ ladepunkt: 'Garage', modus: 'pv' })).status, 429, 'binnen 500 ms');
  o.jetzt += 500;
  st.wert = 400;
  assert.equal((await h.steuere({ ladepunkt: 'Garage', modus: 'pv' })).status, 502);
  assert.equal(log.at(-1), 'Wallbox: Garage → Sonne nicht angenommen (Status 400)');
  o.jetzt += 500;
  st.wert = 0;
  assert.equal((await h.steuere({ ladepunkt: 'EV Charger', ziel: 85 })).status, 502);
  assert.equal(log.at(-1), 'Wallbox: EV Charger → Ziel 85 % nicht angenommen (Status 0)');
  assert.ok(log.every((x) => !/127\.0\.0\.1|FEHLER/.test(x)));
  // nicht gesendet bei Prüfungsfehlern
  const n = gesendet.length;
  assert.equal((await h.steuere({ ladepunkt: 'BWWP', modus: 'off' })).status, 400);
  assert.equal(gesendet.length, n);
});

test('Hülle: insgesamt höchstens 30 Befehle je 60 s, gemeinsam mit einer übergebenen Bremse', async () => {
  const bremse = require('../src/bremse.js').erstelle();
  const { o, h } = aufbau(zustand(LP.ev, LP.garage), { bremse });
  for (let i = 0; i < 29; i++) bremse.buche(`schalter:x${i}`, o.jetzt);
  assert.equal((await h.steuere({ ladepunkt: 'Garage', modus: 'pv' })).status, 200, 'Nr. 30');
  o.jetzt += 600;
  assert.equal((await h.steuere({ ladepunkt: 'EV Charger', modus: 'pv' })).status, 429, 'Nr. 31');
  o.jetzt += 60_000;
  assert.equal((await h.steuere({ ladepunkt: 'EV Charger', modus: 'pv' })).status, 200, 'Fenster vorbei');
});

test('Hülle: vor jedem Befehl frisch von evcc (GET /api/state, 3 s), Nummer nur aus dieser Antwort', async () => {
  const { f, gesendet, h, o } = aufbau(zustand(LP.garage, LP.ev, LP.leisha, LP.bwwp));
  assert.equal((await h.steuere({ ladepunkt: 'Garage', modus: 'now' })).status, 200);
  assert.deepEqual(f.aufrufe, [['http://127.0.0.1:1/api/state', 3000]]);
  assert.equal(gesendet.at(-1)[1], '/api/loadpoints/1/mode/now');
  // evcc hat die Reihenfolge geändert: beim nächsten Befehl zählt die neue (ein Abruf je Befehl)
  f.zustand = zustand(LP.bwwp, LP.leisha, LP.ev, LP.garage);
  o.jetzt += 600;
  assert.equal((await h.steuere({ ladepunkt: 'Garage', modus: 'pv' })).status, 200);
  assert.equal(gesendet.at(-1)[1], '/api/loadpoints/4/mode/pv');
  assert.equal(f.aufrufe.length, 2);
  // in result verpackt
  f.zustand = { result: zustand(LP.ev, LP.garage) };
  o.jetzt += 600;
  assert.equal((await h.steuere({ ladepunkt: 'EV Charger', ziel: 85 })).status, 200);
  assert.equal(gesendet.at(-1)[1], '/api/loadpoints/1/limitsoc/85');
});

test('Hülle: Wärmepumpe an der Stelle, die ein alter Zustand der Wallbox zuwies, wird nicht getroffen', async () => {
  // früher stand Garage an Nummer 2; jetzt steht dort die Wärmepumpe und Garage an Nummer 3
  const { gesendet, h } = aufbau(zustand(LP.ev, LP.leisha, LP.garage));
  assert.equal((await h.steuere({ ladepunkt: 'Garage', modus: 'now' })).status, 200);
  assert.deepEqual(gesendet.map((x) => x[1]), ['/api/loadpoints/3/mode/now']);
  // Titel der Garage jetzt nur noch bei einem Heizgerät: nichts
  const { gesendet: g2, h: h2 } = aufbau(zustand(LP.ev, { ...LP.garage, chargerFeatureHeating: true }));
  assert.equal((await h2.steuere({ ladepunkt: 'Garage', modus: 'now' })).status, 403);
  assert.equal(g2.length, 0);
});

test('Hülle: Abruf scheitert oder Antwort unlesbar → 503 und nichts gesendet; Kennzeichen fehlen ganz → 503', async () => {
  const b = { ladepunkt: 'Garage', modus: 'now' };
  const ohneKennzeichen = { title: 'Garage', mode: 'off', connected: false };
  const nur1 = { title: 'Garage', mode: 'off', chargerFeatureHeating: false };
  const nur2 = { title: 'Garage', mode: 'off', chargerFeatureIntegratedDevice: false };
  const faelle = [
    ['keine Antwort', frisch(null, { status: 0 })],
    ['Status 500', frisch(zustand(LP.garage), { status: 500 })],
    ['kein JSON', frisch(null)],
    ['keine Ladepunkte', frisch({ nichts: 1 })],
    ['Titel fehlt', frisch(zustand(LP.ev))],
    ['Kennzeichen fehlen ganz', frisch(zustand(LP.ev, ohneKennzeichen))],
    ['Kennzeichen fehlen ganz (in result)', frisch({ result: zustand(LP.ev, ohneKennzeichen) })],
  ];
  for (const [name, f] of faelle) {
    const a = aufbau(null, { hole: f.hole });
    assert.equal((await a.h.steuere(b)).status, 503, name);
    assert.equal(a.gesendet.length, 0, name);
  }
  // wirft der Abruf: ebenso
  const w = aufbau(null, { hole: async () => { throw new Error('x'); } });
  assert.equal((await w.h.steuere(b)).status, 503);
  assert.equal(w.gesendet.length, 0);
  // ein Kennzeichen genügt (false)
  for (const lp of [nur1, nur2]) {
    const a = aufbau(zustand(LP.ev, lp));
    assert.equal((await a.h.steuere(b)).status, 200);
    assert.equal(a.gesendet.length, 1);
  }
  // auch für Ladeziele
  const z = aufbau(zustand({ ...LP.ev, chargerFeatureHeating: undefined, chargerFeatureIntegratedDevice: undefined }));
  assert.equal((await z.h.steuere({ ladepunkt: 'EV Charger', ziel: 80 })).status, 503);
});

test('Hülle: zwischen Abruf und Senden liegt kein Wartepunkt; zwei gleichzeitige Befehle an denselben Ladepunkt senden nur einmal', async () => {
  const ereignisse = [];
  let freigabe;
  const tor = new Promise((r) => { freigabe = r; });
  const z = zustand(LP.ev, LP.garage);
  const a = aufbau(null, {
    hole: async () => { ereignisse.push('abruf'); await tor; ereignisse.push('antwort'); return { status: 200, json: z }; },
    senden: async (basis, pfad) => { ereignisse.push(`senden ${pfad}`); return 200; },
  });
  const p1 = a.h.steuere({ ladepunkt: 'Garage', modus: 'now' });
  const p2 = a.h.steuere({ ladepunkt: 'Garage', modus: 'pv' });
  await new Promise((r) => setImmediate(r));
  freigabe();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 429]);
  // „senden“ folgt der Antwort des ersten Befehls unmittelbar (kein weiterer Abruf dazwischen); der zweite sendet nichts
  const i = ereignisse.indexOf('antwort');
  assert.ok(ereignisse[i + 1] === 'antwort' && ereignisse[i + 2].startsWith('senden '), ereignisse.join(' | '));
  assert.equal(ereignisse.filter((x) => x.startsWith('senden')).length, 1);
});
