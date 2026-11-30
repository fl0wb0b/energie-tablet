'use strict';
// Geräte schalten (src/geraetesteuern.js) und lesen (src/quellen/geraete.js): erlaubt mit vielen Gegenbeispielen, Befehle,
// nur_lesen nie schaltbar, Senden nur gegen einen Server auf 127.0.0.1, Lesen je Art an erdachten (auch kaputten) Antworten.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const S = require('../src/geraetesteuern.js');
const G = require('../src/quellen/geraete.js');

// erdachte Adressen aus dem Dokumentationsbereich (kein Netz)
const LISTE = [
  { name: 'Sofa', art: 'homekit', host: '10.99.2.11', kanal: 1, symbol: 'licht', gruppe: 'Licht' },
  { name: 'Esstisch', art: 'homekit', host: '10.99.2.12', kanal: 2, symbol: 'licht', gruppe: 'Licht' },
  { name: 'LED-Streifen', art: 'rgbw2', host: '10.99.2.13', kanal: 0, symbol: 'licht', gruppe: 'Licht', dimmbar: true },
  { name: 'Flur', art: 'rgbw2', host: '10.99.2.14', kanal: 0, symbol: 'licht', gruppe: 'Licht' },
  { name: 'Keller', art: 'homekit', host: '10.99.2.15', kanal: 0, nur_lesen: true },
  { name: 'Gefrierschrank', art: 'tasmota', host: '10.99.2.16', nur_lesen: true, symbol: 'kaelte', gruppe: 'Haus', warnen: { aus: true, ohne_antwort_min: 15 } },
];
const AN = (k) => `{"id":${k},"type":0,"state":{"state":true}}`;
const AUS = (k) => `{"id":${k},"type":0,"state":{"state":false}}`;

test('erlaubt: genau die Befehle aus schaltbaren Einträgen', () => {
  const ja = [
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', AN(1)], ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', AUS(1)],
    ['10.99.2.12', 'POST', '/rpc/Shelly.SetState', AN(2)],
    ['10.99.2.13', 'GET', '/color/0?turn=on', ''], ['10.99.2.13', 'GET', '/color/0?turn=off', undefined],
    ['10.99.2.13', 'GET', '/color/0?turn=on&gain=1', null], ['10.99.2.13', 'GET', '/color/0?turn=on&gain=55', ''], ['10.99.2.13', 'GET', '/color/0?turn=on&gain=100', ''],
    ['10.99.2.14', 'GET', '/color/0?turn=on', ''], ['10.99.2.14', 'GET', '/color/0?turn=off', ''],
  ];
  for (const [h, m, p, r] of ja) assert.equal(S.erlaubt(LISTE, h, m, p, r), true, `${h} ${m} ${p} ${r}`);
});

test('erlaubt: Gegenbeispiele (fremder Rechner, anderer Kanal, type, Zusatzfelder, andere Wege, gain, Farbe, Kodierung)', () => {
  const nein = [
    ['10.99.2.99', 'POST', '/rpc/Shelly.SetState', AN(1)], // fremder Rechner
    ['10.99.2.12', 'POST', '/rpc/Shelly.SetState', AN(1)], // Kanal eines anderen Eintrags
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', AN(2)], // anderer Kanal
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id":1,"type":1,"state":{"state":true}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id":1,"type":3,"state":{"state":true}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id":1,"type":0,"state":{"state":true},"x":1}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id":1,"type":0,"state":{"state":true,"name":"x"}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"type":0,"id":1,"state":{"state":true}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id": 1, "type": 0, "state": {"state": true}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id":1,"type":0,"state":{"state":1}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', '{"id":1,"type":0,"state":{"state":"true"}}'],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', ''],
    ['10.99.2.11', 'GET', '/rpc/Shelly.SetState', AN(1)],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetState?x=1', AN(1)],
    ['10.99.2.11', 'POST', '/rpc/Shelly.Reboot', '{}'], ['10.99.2.11', 'POST', '/rpc/Shelly.Reboot', AN(1)],
    ['10.99.2.11', 'POST', '/rpc/Shelly.SetConfig', AN(1)], ['10.99.2.11', 'POST', '/rpc/Shelly.Update', AN(1)],
    ['10.99.2.11', 'GET', '/settings', ''], ['10.99.2.11', 'GET', '/reboot', ''], ['10.99.2.11', 'GET', '/ota?url=x', ''],
    ['10.99.2.11', 'POST', '/rpc/shelly.setstate', AN(1)], ['10.99.2.11', 'POST', '/rpc/Shelly%2ESetState', AN(1)],
    ['10.99.2.13', 'GET', '/color/0?turn=on&gain=0', ''], ['10.99.2.13', 'GET', '/color/0?turn=on&gain=101', ''],
    ['10.99.2.13', 'GET', '/color/0?turn=on&gain=5.5', ''], ['10.99.2.13', 'GET', '/color/0?turn=on&gain=05', ''],
    ['10.99.2.13', 'GET', '/color/0?turn=on&gain=-5', ''], ['10.99.2.13', 'GET', '/color/0?turn=off&gain=50', ''],
    ['10.99.2.13', 'GET', '/color/0?turn=on&gain=50&red=255', ''], ['10.99.2.13', 'GET', '/color/0?turn=on&red=255', ''],
    ['10.99.2.13', 'GET', '/color/0?red=255&green=0&blue=0', ''], ['10.99.2.13', 'GET', '/color/0?gain=50', ''],
    ['10.99.2.13', 'GET', '/color/0?turn=toggle', ''], ['10.99.2.13', 'GET', '/color/0?turn=on&transition=0', ''],
    ['10.99.2.13', 'GET', '/color/1?turn=on', ''], ['10.99.2.13', 'GET', '/color/0', ''], ['10.99.2.13', 'GET', '/color/0?turn=on&', ''],
    ['10.99.2.13', 'GET', '/color/0?turn=%6Fn', ''], ['10.99.2.13', 'GET', '/color/0?turn=ON', ''], ['10.99.2.13', 'GET', '/color/0/?turn=on', ''],
    ['10.99.2.13', 'GET', '/color/0?turn=on#x', ''], ['10.99.2.13', 'GET', '/color/0?turn=on\r\nX: 1', ''], ['10.99.2.13', 'GET', '/light/0?turn=on', ''],
    ['10.99.2.13', 'GET', '/white/0?turn=on', ''], ['10.99.2.13', 'GET', '/settings/color/0?effect=1', ''], ['10.99.2.13', 'GET', '/../color/0?turn=on', ''],
    ['10.99.2.13', 'POST', '/color/0?turn=on', ''], ['10.99.2.13', 'GET', '/color/0?turn=on', 'x'],
    ['10.99.2.14', 'GET', '/color/0?turn=on&gain=50', ''], // nicht dimmbar
    ['10.99.2.15', 'POST', '/rpc/Shelly.SetState', AN(0)], // nur_lesen
    ['10.99.2.16', 'GET', '/cm?cmnd=Power%20On', ''], ['10.99.2.16', 'GET', '/cm?cmnd=Power%20Off', ''], ['10.99.2.16', 'GET', '/cm?cmnd=Power', ''], // tasmota nie
    ['10.99.2.16', 'GET', '/cm?cmnd=Status%208', ''],
    ['', 'GET', '/color/0?turn=on', ''], ['10.99.2.13:80', 'GET', '/color/0?turn=on', ''], ['http://10.99.2.13', 'GET', '/color/0?turn=on', ''],
  ];
  for (const [h, m, p, r] of nein) assert.equal(S.erlaubt(LISTE, h, m, p, r), false, `${h} ${m} ${p} ${r}`);
  for (const l of [null, undefined, [], 'x', [null]]) assert.equal(S.erlaubt(l, '10.99.2.13', 'GET', '/color/0?turn=on', ''), false);
  // tasmota mit nur_lesen false (in der Konfiguration verboten) bleibt trotzdem nur lesend
  assert.equal(S.erlaubt([{ name: 'T', art: 'tasmota', host: '10.99.2.20', kanal: 0, nur_lesen: false }], '10.99.2.20', 'GET', '/cm?cmnd=Power%20On', ''), false);
});

test('befehl: aus Name und Wunsch genau ein Befehl; nur_lesen 403; falsche Form 400', () => {
  assert.deepEqual(S.befehl({ geraet: 'Sofa', an: true }, LISTE), { status: 200, cfg: LISTE[0], methode: 'POST', pfad: '/rpc/Shelly.SetState', rumpf: AN(1), text: 'an' });
  assert.equal(S.befehl({ geraet: 'Esstisch', an: false }, LISTE).rumpf, AUS(2));
  assert.equal(S.befehl({ geraet: 'LED-Streifen', an: false }, LISTE).pfad, '/color/0?turn=off');
  assert.deepEqual(S.befehl({ geraet: 'LED-Streifen', helligkeit: 40 }, LISTE).pfad, '/color/0?turn=on&gain=40');
  assert.equal(S.befehl({ geraet: 'LED-Streifen', helligkeit: 40 }, LISTE).text, '40 %');
  for (const n of ['Gefrierschrank', 'Keller']) assert.equal(S.befehl({ geraet: n, an: true }, LISTE).status, 403, n);
  for (const x of [{ geraet: 'Flur', helligkeit: 50 }, { geraet: 'Sofa', helligkeit: 50 }, { geraet: 'LED-Streifen', helligkeit: 0 }, { geraet: 'LED-Streifen', helligkeit: 101 },
    { geraet: 'LED-Streifen', helligkeit: 5.5 }, { geraet: 'LED-Streifen', helligkeit: '50' }, { geraet: 'Sofa', an: 1 }, { geraet: 'Sofa', an: 'true' }, { geraet: 'Garten', an: true },
    { geraet: 5, an: true }, null, { geraet: 'Sofa' }]) {
    assert.equal(S.befehl(x, LISTE).status, 400, JSON.stringify(x));
  }
});

function empfaenger(antwort) {
  const da = [];
  const srv = http.createServer((req, res) => {
    let rumpf = '';
    req.on('data', (d) => { rumpf += d; });
    req.on('end', () => { da.push({ methode: req.method, pfad: req.url, rumpf }); antwort(req, res); });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, da, port: srv.address().port })));
}

test('sende: nur erlaubte Befehle an den Rechner des Eintrags; Status des Geräts; Zeitgrenze 3 s; fremder Port nur auf 127.0.0.1', async (t) => {
  let art = 'gut';
  const e = await empfaenger((req, res) => {
    if (art === 'gut') { res.writeHead(200); res.end('{"ison":true}'); }
    else if (art === 'weiter') { res.writeHead(301, { Location: '/reboot' }); res.end(); }
    else if (art === 'gross') { res.writeHead(200); res.end('x'.repeat(50_000)); }
    // still: antwortet nie
  });
  const L = [{ name: 'A', art: 'homekit', host: '127.0.0.1', kanal: 1 }, { name: 'B', art: 'rgbw2', host: '127.0.0.1', kanal: 0, dimmbar: true }];
  try {
    assert.equal(await S.sende(L, '127.0.0.1', 'POST', '/rpc/Shelly.SetState', AN(1), e.port), 200);
    assert.deepEqual(e.da.at(-1), { methode: 'POST', pfad: '/rpc/Shelly.SetState', rumpf: AN(1) });
    assert.equal(await S.sende(L, '127.0.0.1', 'GET', '/color/0?turn=on&gain=30', '', e.port), 200);
    assert.deepEqual(e.da.at(-1), { methode: 'GET', pfad: '/color/0?turn=on&gain=30', rumpf: '' });
    art = 'weiter';
    assert.equal(await S.sende(L, '127.0.0.1', 'GET', '/color/0?turn=off', '', e.port), 301);
    art = 'gross';
    assert.equal(await S.sende(L, '127.0.0.1', 'GET', '/color/0?turn=off', '', e.port), 200);
    const n = e.da.length;
    for (const [m, p, r] of [['POST', '/rpc/Shelly.Reboot', '{}'], ['GET', '/settings', ''], ['GET', '/color/0?turn=on&red=255', ''], ['POST', '/rpc/Shelly.SetState', AN(2)]]) {
      assert.equal(await S.sende(L, '127.0.0.1', m, p, r, e.port), 0, p);
    }
    assert.equal(e.da.length, n, 'nichts davon kam an');
    // anderer Port als 80 nur auf 127.0.0.1
    assert.equal(await S.sende([{ name: 'C', art: 'rgbw2', host: '10.99.2.13', kanal: 0 }], '10.99.2.13', 'GET', '/color/0?turn=on', '', e.port), 0);
    art = 'still';
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const p = S.sende(L, '127.0.0.1', 'GET', '/color/0?turn=on', '', e.port);
    await new Promise((r) => setImmediate(r));
    t.mock.timers.tick(3000);
    assert.equal(await p, 0);
  } finally { t.mock.timers.reset(); e.srv.closeAllConnections(); e.srv.close(); }
});

test('Hülle: 503 bei alt oder unbekanntem Zustand, 200 nur bei 200, sonst 502; Bremse je Gerät 500 ms; Protokoll ohne Adresse', async () => {
  let jetzt = 1_000_000;
  const gesendet = [];
  let st = 200;
  const log = [];
  const zustand = { Sofa: { alt: false, an: false }, Esstisch: { alt: true, an: true }, 'LED-Streifen': { alt: false, an: null }, Flur: { alt: false, an: true } };
  const h = S.erstelle({ geraete: LISTE, log: (x) => log.push(x), uhr: () => jetzt, senden: async (...a) => { gesendet.push(a.slice(1, 5)); return st; } });
  const z = (n) => zustand[n];
  assert.deepEqual(await h.steuere({ geraet: 'Sofa', an: true }, z), { status: 200, name: 'Sofa' });
  assert.deepEqual(gesendet.at(-1), ['10.99.2.11', 'POST', '/rpc/Shelly.SetState', AN(1)]);
  assert.equal(log.at(-1), 'Gerät: Sofa → an');
  assert.equal((await h.steuere({ geraet: 'Sofa', an: false }, z)).status, 429);
  assert.equal((await h.steuere({ geraet: 'Esstisch', an: false }, z)).status, 503, 'alt');
  assert.equal((await h.steuere({ geraet: 'LED-Streifen', helligkeit: 30 }, z)).status, 503, 'Zustand unbekannt');
  assert.equal((await h.steuere({ geraet: 'Gefrierschrank', an: false }, z)).status, 403);
  st = 500;
  assert.equal((await h.steuere({ geraet: 'Flur', an: false }, z)).status, 502);
  assert.equal(log.at(-1), 'Gerät: Flur → aus nicht angenommen (Status 500)');
  assert.ok(log.every((x) => !/192\.0\.2|FEHLER/.test(x)));
  assert.equal(gesendet.length, 2);
  jetzt += 500;
  st = 200;
  zustand['LED-Streifen'].an = false;
  assert.equal((await h.steuere({ geraet: 'LED-Streifen', helligkeit: 30 }, z)).status, 200);
  assert.equal(log.at(-1), 'Gerät: LED-Streifen → 30 %');
});

test('Lesen je Art an erdachten Antworten (auch kaputten); nie werfen', () => {
  const hk = { components: [{ id: 0, type: 3, name: 'Eingang', state: true }, { id: 1, type: 0, name: 'Sofa', state: true }, { id: 2, type: 0, name: 'Esstisch', state: false }] };
  assert.deepEqual(G.lese(hk, LISTE[0]), { an: true, helligkeit: null, leistung_w: null, heute_kwh: null });
  assert.equal(G.lese(hk, LISTE[1]).an, false);
  assert.equal(G.lese(hk, { art: 'homekit', kanal: 0 }).an, null, 'type 3 ist ein Taster-Eingang');
  assert.deepEqual(G.lese({ lights: [{ ison: true, gain: 42, red: 255 }] }, LISTE[2]), { an: true, helligkeit: 42, leistung_w: null, heute_kwh: null });
  assert.deepEqual(G.lese({ lights: [{ ison: false, gain: 140 }] }, LISTE[2]), { an: false, helligkeit: null, leistung_w: null, heute_kwh: null });
  const ta = { sns: { StatusSNS: { Time: 'x', ENERGY: { Power: 112, Today: 0.58, Total: 812.3 } } }, power: { POWER: 'ON' } };
  assert.deepEqual(G.lese(ta, LISTE[5]), { an: true, helligkeit: null, leistung_w: 112, heute_kwh: 0.58 });
  assert.deepEqual(G.lese({ sns: ta.sns, power: { POWER: 'OFF' } }, LISTE[5]).an, false);
  assert.deepEqual(G.lese({ sns: null, power: { POWER: 'ON' } }, LISTE[5]), { an: true, helligkeit: null, leistung_w: null, heute_kwh: null });
  for (const kaputt of [null, undefined, 'x', 5, [], { components: 'x' }, { components: [null, 5, { id: '1', type: 0, state: true }] }, { lights: {} }, { lights: [null] },
    { lights: [{ ison: 'ja', gain: 'viel' }] }, { sns: { StatusSNS: { ENERGY: { Power: -5, Today: 'x' } } }, power: { POWER: 'on' } }, { sns: 'x', power: 7 }]) {
    for (const cfg of LISTE) {
      const w = G.lese(kaputt, cfg);
      assert.deepEqual(w, { an: null, helligkeit: null, leistung_w: null, heute_kwh: null }, `${cfg.art} ${JSON.stringify(kaputt)}`);
      assert.equal(G.gut(w), false);
    }
  }
  const boese = { get components() { throw new Error('x'); } };
  assert.doesNotThrow(() => G.lese(boese, LISTE[0]));
  assert.deepEqual(G.lese({}, { art: 'zigbee' }), { an: null, helligkeit: null, leistung_w: null, heute_kwh: null });
  assert.equal(G.gut({ an: false, leistung_w: null }), true);
  assert.equal(G.gut({ an: null, leistung_w: 0 }), true, '0 W ist eine gültige Antwort (Verdichter in der Pause)');
});

test('Konfiguration geraete: höchstens 16, Namen eindeutig (auch gegen schalter), IPv4 ohne Port, Art, Kanal, tasmota nur lesen, dimmbar nur rgbw2', () => {
  const p = (geraete, mehr = {}) => G.pruefe({ geraete, ...mehr });
  assert.deepEqual(p(LISTE), []);
  assert.deepEqual(p([]), []);
  assert.deepEqual(G.pruefe({}), []);
  assert.match(p('x').join('\n'), /^geraete: muss eine Liste sein$/m);
  assert.match(p(Array.from({ length: 17 }, (_, i) => ({ name: `L${i}`, art: 'rgbw2', host: '10.99.2.1', kanal: 0 }))).join('\n'), /^geraete: höchstens 16 Einträge$/m);
  assert.deepEqual(p(Array.from({ length: 16 }, (_, i) => ({ name: `L${i}`, art: 'rgbw2', host: '10.99.2.1', kanal: 0 }))), []);
  const e = (x) => p([{ ...LISTE[2], ...x }]).join('\n');
  assert.match(p([LISTE[0], { ...LISTE[1], name: 'Sofa' }]).join('\n'), /^geraete: Name doppelt \(geraete\[1\]\)$/m);
  assert.match(p([LISTE[0]], { schalter: [{ name: 'Sofa', instanz: 1, art: 'schalter' }] }).join('\n'), /^geraete: Name wie ein Eintrag in schalter \(geraete\[0\]\)$/m);
  for (const h of ['10.99.2.13:80', 'http://10.99.2.13', '10.99.2.13/x', 'shelly.local', '256.1.1.1', '', 5, undefined, '10.99.2.13 ']) {
    const m = e({ host: h });
    assert.match(m, /^geraete\[0\]\.host: muss eine IPv4-Adresse ohne Port und Pfad sein$/m, String(h));
    assert.ok(!String(h).trim() || !m.includes(String(h).trim()) || /^\d+$/.test(String(h)), 'Meldung ohne Wert');
  }
  for (const a of ['shelly', 'Tasmota', '', undefined]) assert.match(e({ art: a }), /^geraete\[0\]\.art: muss homekit, rgbw2 oder tasmota sein$/m);
  for (const k of [-1, 9, 1.5, '0']) assert.match(e({ kanal: k }), /^geraete\[0\]\.kanal: muss eine ganze Zahl von 0 bis 8 sein$/m);
  assert.match(e({ kanal: undefined }), /^geraete\[0\]\.kanal: fehlt$/m);
  assert.match(p([{ ...LISTE[5], nur_lesen: false }]).join('\n'), /^geraete\[0\]\.nur_lesen: tasmota ist immer nur lesend$/m);
  assert.deepEqual(p([{ ...LISTE[5], nur_lesen: undefined }]), [], 'tasmota ohne nur_lesen: gilt als nur lesend');
  assert.match(p([{ ...LISTE[0], dimmbar: true }]).join('\n'), /^geraete\[0\]\.dimmbar: nur bei art rgbw2/m);
  assert.match(e({ farbe: 'rot' }), /^geraete\[0\]\.farbe: unbekannter Schlüssel$/m);
  assert.match(e({ symbol: 'Licht' }), /^geraete\[0\]\.symbol: /m);
  assert.match(e({ gruppe: '' }), /^geraete\[0\]\.gruppe: /m);
  assert.match(e({ warnen: { aus: 'ja' } }), /^geraete\[0\]\.warnen\.aus: /m);
  assert.match(e({ warnen: { ohne_antwort_min: 0 } }), /^geraete\[0\]\.warnen\.ohne_antwort_min: /m);
  assert.match(e({ warnen: { laut: true } }), /^geraete\[0\]\.warnen\.laut: unbekannter Schlüssel$/m);
});

test('Konfiguration geraete: nur Adressen im Hausnetz (nicht 127.x), nicht derselbe Rechner wie eine Quelle; Ausnahme nur mit VORLAGEN=1', () => {
  const g = (host) => [{ name: 'L', art: 'rgbw2', host, kanal: 0 }];
  for (const h of ['10.0.0.1', '10.255.255.254', '172.16.0.5', '172.31.255.1', ['192', '168', '0', '1'].join('.'), ['192', '168', '255', '9'].join('.')]) assert.deepEqual(G.pruefe({ geraete: g(h) }, {}), [], h);
  for (const h of ['127.0.0.1', '127.1.2.3', '8.8.8.8', '172.15.255.1', '172.32.0.1', '192.0.2.1', '192.169.0.1', '11.0.0.1', '169.254.1.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '100.64.0.1']) {
    const m = G.pruefe({ geraete: g(h) }, {}).join('\n');
    assert.match(m, /^geraete\[0\]\.host: muss im Hausnetz liegen \(10\.x, 172\.16 bis 172\.31, 192\.168\.x\)$/m, h);
    assert.ok(!m.includes(h), 'Meldung ohne Wert');
  }
  // Ausnahme für Proben: nur 127.0.0.1 und nur mit VORLAGEN=1
  assert.deepEqual(G.pruefe({ geraete: g('127.0.0.1') }, { VORLAGEN: '1' }), []);
  assert.match(G.pruefe({ geraete: g('127.0.0.1') }, { VORLAGEN: '0' }).join('\n'), /Hausnetz/);
  assert.match(G.pruefe({ geraete: g('127.0.0.2') }, { VORLAGEN: '1' }).join('\n'), /Hausnetz/);
  assert.match(G.pruefe({ geraete: g('8.8.8.8') }, { VORLAGEN: '1' }).join('\n'), /Hausnetz/);
  // derselbe Rechner wie quellen.*, mqtt.host oder venus.host
  const mit = (mehr) => G.pruefe({ geraete: g('10.99.1.10'), ...mehr }, {}).join('\n');
  assert.deepEqual(G.pruefe({ geraete: g('10.99.1.10'), quellen: { evcc: 'http://10.99.1.11:7070' }, mqtt: { host: '10.99.1.12' }, venus: { host: '10.99.1.13' } }, {}), []);
  assert.match(mit({ quellen: { evcc: 'http://10.99.1.10:7070' } }), /^geraete\[0\]\.host: ist derselbe Rechner wie quellen\.evcc$/m);
  assert.match(mit({ quellen: { wpapp: 'http://10.99.1.10:8090/' } }), /^geraete\[0\]\.host: ist derselbe Rechner wie quellen\.wpapp$/m);
  assert.match(mit({ quellen: { teslable: 'http://10.99.1.10:8080' } }), /^geraete\[0\]\.host: ist derselbe Rechner wie quellen\.teslable$/m);
  assert.match(mit({ mqtt: { host: '10.99.1.10' } }), /^geraete\[0\]\.host: ist derselbe Rechner wie mqtt\.host$/m);
  assert.match(mit({ venus: { host: '10.99.1.10' } }), /^geraete\[0\]\.host: ist derselbe Rechner wie venus\.host$/m);
  assert.ok(!mit({ venus: { host: '10.99.1.10' } }).includes('10.99.1.10'), 'Meldung ohne Adresse');
  // unlesbare Quellen stören die Prüfung der Geräte nicht
  assert.deepEqual(G.pruefe({ geraete: g('10.99.1.10'), quellen: { evcc: 5, wpapp: 'x' }, mqtt: 'y', venus: null }, {}), []);
});
