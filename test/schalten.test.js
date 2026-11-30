'use strict';
// Schalten: reine Prüfung (erlaubt) mit vielen Gegenbeispielen, gelernte Kennung, Befehle mit Bremse, Liste für den Stand.
// Die Kennung in diesen Tests ist erdacht.
const test = require('node:test');
const assert = require('node:assert/strict');
const schalten = require('../src/schalten.js');

const K = 'c0ffee000000';
const SCHALTER = [
  { name: 'Klingel', instanz: 103, art: 'schalter', symbol: 'klingel' },
  { name: 'Kindersicherung', instanz: 104, art: 'schalter', symbol: 'schloss' },
  { name: 'Kinderzimmer Boost', instanz: 101, art: 'taster', symbol: 'boost' },
  { name: 'Kinderzimmer', instanz: 100, art: 'temperatur', min: 20, max: 24, schritt: 0.5, symbol: 'temperatur' },
];
const GRENZEN = { 100: { min: 18, max: 30 } };
const kontext = (ueber = {}) => ({ kennung: K, schalter: SCHALTER, grenzen: (i) => GRENZEN[i] || null, ...ueber });
const W = (i, ende = 'State', k = K) => `W/${k}/switch/${i}/SwitchableOutput/output_1/${ende}`;
const N = (i, ende, k = K) => `N/${k}/switch/${i}/SwitchableOutput/output_1/${ende}`;
const js = (v) => JSON.stringify({ value: v });
// Zustand aller Schalter melden (sonst gilt er als unbekannt und es wird nicht geschaltet)
const zustaende = (s, t = 0) => {
  s.nachricht(N(103, 'State'), js(0), false, t);
  s.nachricht(N(104, 'State'), js(0), false, t);
  s.nachricht(N(100, 'Dimming'), js(21), false, t);
};

test('erlaubt: genau keepalive (leer oder suppress-republish), State 0/1 für schalter und taster, Dimming im Raster für temperatur', () => {
  const ok = [
    [`R/${K}/keepalive`, ''],
    [`R/${K}/keepalive`, '{"keepalive-options":["suppress-republish"]}'],
    [W(103), '{"value":0}'], [W(103), '{"value":1}'],
    [W(104), '{"value":1}'], [W(101), '{"value":1}'], [W(101), '{"value":0}'],
    [W(100, 'Dimming'), '{"value":20}'], [W(100, 'Dimming'), '{"value":23.5}'], [W(100, 'Dimming'), '{"value":24}'], [W(100, 'Dimming'), '{"value":21.5}'],
  ];
  for (const [t, s] of ok) assert.equal(schalten.erlaubt(t, s, kontext()), true, `${t} ${s}`);
  assert.equal(schalten.KEEPALIVE_RUHIG, '{"keepalive-options":["suppress-republish"]}');
});

test('erlaubt: unter solar/ (OpenDTU, nimmt dort Befehle an) ist nie etwas erlaubt, mit keiner Nutzlast', () => {
  const sn = '100000000001'; // erdacht
  const themen = [`solar/${sn}/cmd/limit_persistent_relative`, `solar/${sn}/cmd/limit_persistent_absolute`, `solar/${sn}/cmd/limit_nonpersistent_relative`,
    `solar/${sn}/cmd/power`, `solar/${sn}/cmd/restart`, `solar/${sn}/0/power`, `solar/${sn}/status/reachable`, 'solar/dtu/cmd/power', 'solar/+/cmd/power', 'solar/#', 'solar/', 'solar',
    `solar/${K}/keepalive`, `solar/W/${K}/switch/103/SwitchableOutput/output_1/State`];
  for (const t of themen) {
    for (const x of ['', '0', '1', '50', '{"value":1}', '{"value":0}', '{"keepalive-options":["suppress-republish"]}']) {
      assert.equal(schalten.erlaubt(t, x, kontext()), false, `${t} ${x}`);
    }
  }
  // auch über darfSenden der Verbindung (gelernte Kennung, alle Schalter bekannt)
  const s = schalten.erstelle({ schalter: SCHALTER });
  s.nachricht(`N/${K}/system/0/Serial`, `{"value":"${K}"}`, true, 0);
  assert.equal(s.darfSenden(`R/${K}/keepalive`, ''), true, 'Kennung gelernt: keepalive ginge');
  for (const t of themen) assert.equal(s.darfSenden(t, '1'), false, t);
});

test('erlaubt: Gegenbeispiele werden abgelehnt', () => {
  const nein = [
    // anderer Dienst, andere Instanz, anderer Ausgang, Zusatzteile, Platzhalter
    [`W/${K}/battery/103/SwitchableOutput/output_1/State`, '{"value":1}'],
    [`W/${K}/settings/0/Settings/Relay/Function`, '{"value":1}'],
    [`W/${K}/vebus/276/Mode`, '{"value":4}'],
    [W(102), '{"value":1}'], [W(105), '{"value":1}'], [W(1030), '{"value":1}'], [W('0103'), '{"value":1}'], [W('103 '), '{"value":1}'],
    [`W/${K}/switch/103/SwitchableOutput/output_2/State`, '{"value":1}'],
    [`${W(103)}/x`, '{"value":1}'], [`${W(103)}/`, '{"value":1}'], [`/${W(103)}`, '{"value":1}'],
    [`W/${K}/switch/103/SwitchableOutput/output_1/Settings/Type`, '{"value":1}'],
    [`W/${K}/switch/103/SwitchableOutput/output_1/Settings/CustomName`, '{"value":"x"}'],
    [`W/${K}/switch/103/SwitchableOutput/output_1`, '{"value":1}'],
    [W('+'), '{"value":1}'], [W('#'), '{"value":1}'], [`W/+/switch/103/SwitchableOutput/output_1/State`, '{"value":1}'], [`W/#`, '{"value":1}'],
    [`N/${K}/switch/103/SwitchableOutput/output_1/State`, '{"value":1}'],
    [`R/${K}/switch/103/SwitchableOutput/output_1/State`, ''],
    [`w/${K}/switch/103/SwitchableOutput/output_1/State`, '{"value":1}'],
    // andere Nutzlast
    [W(103), '{"value":2}'], [W(103), '{"value":-1}'], [W(103), '{"value":true}'], [W(103), '{"value":"1"}'], [W(103), '1'], [W(103), ''],
    [W(103), '{"value": 1}'], [W(103), '{"value":1.0}'], [W(103), '{"value":1,"x":2}'], [W(103), '{"wert":1}'], [W(103), '{"value":1}\n'],
    [W(101), '{"value":"druck"}'],
    // State für temperatur, Dimming für schalter/taster
    [W(100), '{"value":1}'], [W(103, 'Dimming'), '{"value":21}'], [W(101, 'Dimming'), '{"value":21}'],
    // Text statt Zahl, außerhalb der Grenzen, nicht im Raster, nicht kanonisch
    [W(100, 'Dimming'), '{"value":"21"}'], [W(100, 'Dimming'), '{"value":null}'], [W(100, 'Dimming'), '{"value":19.5}'], [W(100, 'Dimming'), '{"value":24.5}'],
    [W(100, 'Dimming'), '{"value":21.3}'], [W(100, 'Dimming'), '{"value":21.50}'], [W(100, 'Dimming'), '{"value":2.15e1}'], [W(100, 'Dimming'), '{"value":1e999}'],
    [W(100, 'Dimming'), '{"value":-0}'], [W(100, 'Dimming'), '{"value":NaN}'],
    // Raster ohne Toleranz: kleinste Abweichung vom Raster oder von der Grenze genügt zur Ablehnung
    [W(100, 'Dimming'), '{"value":24.0000001}'], [W(100, 'Dimming'), '{"value":20.0000001}'], [W(100, 'Dimming'), '{"value":21.4999999}'],
    [W(100, 'Dimming'), '{"value":23.9999999}'], [W(100, 'Dimming'), '{"value":21.5001}'], [W(100, 'Dimming'), '{"value":19.9999999}'],
    // keepalive mit anderer Nutzlast oder Zusatz
    [`R/${K}/keepalive`, '{}'], [`R/${K}/keepalive`, '{"keepalive-options":[]}'], [`R/${K}/keepalive/x`, ''], [`R/${K}/system/0/Serial`, ''],
    // andere oder ungültige Kennung
    [W(103, 'State', 'abc123'), '{"value":1}'], [`R/abc123/keepalive`, ''], [`W/${K}/x/switch/103/SwitchableOutput/output_1/State`, '{"value":1}'],
  ];
  for (const [t, s] of nein) assert.equal(schalten.erlaubt(t, s, kontext()), false, `${t} ${s}`);
  // ohne gelernte Kennung, mit Kennung mit / oder Platzhalter: nichts
  for (const kennung of [null, '', 'c0f/fee', 'c0f+fee', '#', 'c0 ffee', 'c0ffée', undefined]) {
    const k = kontext({ kennung });
    assert.equal(schalten.erlaubt(`R/${kennung}/keepalive`, '', k), false, String(kennung));
    assert.equal(schalten.erlaubt(W(103, 'State', kennung), '{"value":1}', k), false, String(kennung));
  }
  // kein Text, kein Thema
  assert.equal(schalten.erlaubt(null, '', kontext()), false);
  assert.equal(schalten.erlaubt(`R/${K}/keepalive`, null, kontext()), false);
  // Grenzen der Venus fehlen oder sind enger als die Konfiguration
  assert.equal(schalten.erlaubt(W(100, 'Dimming'), '{"value":21}', kontext({ grenzen: () => null })), false);
  const eng = kontext({ grenzen: () => ({ min: 21, max: 23 }) });
  assert.equal(schalten.erlaubt(W(100, 'Dimming'), '{"value":20.5}', eng), false);
  assert.equal(schalten.erlaubt(W(100, 'Dimming'), '{"value":23.5}', eng), false);
  assert.equal(schalten.erlaubt(W(100, 'Dimming'), '{"value":22}', eng), true);
  // ohne Schalter in der Konfiguration: nur noch nichts
  assert.equal(schalten.erlaubt(W(103), '{"value":1}', kontext({ schalter: [] })), false);
});

test('erstelle: Themen mit + an der Stelle der Kennung; Kennung nur aus system/0/Serial, nur Buchstaben und Ziffern', () => {
  const s = schalten.erstelle({ schalter: SCHALTER });
  assert.deepEqual(s.themen, [
    'N/+/system/0/Serial',
    'N/+/switch/103/SwitchableOutput/output_1/State',
    'N/+/switch/104/SwitchableOutput/output_1/State',
    'N/+/switch/101/SwitchableOutput/output_1/State',
    'N/+/switch/100/SwitchableOutput/output_1/State',
    'N/+/switch/100/SwitchableOutput/output_1/Dimming',
    'N/+/switch/100/SwitchableOutput/output_1/Settings/DimmingMin',
    'N/+/switch/100/SwitchableOutput/output_1/Settings/DimmingMax',
  ]);
  assert.equal(s.bereit(), false);
  assert.equal(s.keepalive(true), null, 'ohne Kennung kein keepalive');
  s.nachricht('N/c0f+fee/system/0/Serial', js('x'), true, 1);
  s.nachricht('N/c0ffee#/system/0/Serial', js('x'), true, 1);
  assert.equal(s.bereit(), false);
  s.nachricht(`N/${K}/system/0/Serial`, js(K), true, 1);
  assert.equal(s.bereit(), true);
  assert.deepEqual(s.keepalive(true), [`R/${K}/keepalive`, '']);
  assert.deepEqual(s.keepalive(false), [`R/${K}/keepalive`, '{"keepalive-options":["suppress-republish"]}']);
  // die Kennung erscheint nirgends in der Lage
  s.nachricht(N(103, 'State'), js(1), false, 1000);
  assert.ok(!JSON.stringify(s.lage()).includes(K));
  assert.ok(s.darfSenden(W(103), '{"value":0}'));
  assert.ok(!s.darfSenden(W(102), '{"value":0}'));
  s.leere();
  assert.equal(s.bereit(), false);
  assert.ok(!s.darfSenden(W(103), '{"value":0}'), 'nach Verbindungsverlust vergessen');
});

test('nachricht: Zustand, Sollwert, Grenzen der Venus; andere Kennung, Instanz, Unsinn verworfen; Zeit nur nicht gespeichert', () => {
  const s = schalten.erstelle({ schalter: SCHALTER });
  s.nachricht(N(103, 'State'), js(1), false, 500); // vor der Kennung: verworfen
  assert.deepEqual(s.lage(), { werte: {}, zeit: null });
  s.nachricht(`N/${K}/system/0/Serial`, js(K), true, 900);
  assert.equal(s.lage().zeit, null, 'gespeichertes Serial zählt nicht als Lebenszeichen');
  s.nachricht(N(103, 'State'), js(1), false, 1000);
  s.nachricht(N(104, 'State'), js(0), false, 1001);
  s.nachricht(N(100, 'Dimming'), js(21.5), false, 1002);
  s.nachricht(N(100, 'Settings/DimmingMin'), js(18), false, 1003);
  s.nachricht(N(100, 'Settings/DimmingMax'), js(30), false, 1004);
  s.nachricht(N(102, 'State'), js(1), false, 1005);
  s.nachricht(N(103, 'State', 'abc123'), js(0), false, 1006);
  s.nachricht(N(104, 'State'), js(7), false, 1007);
  s.nachricht(N(104, 'State'), 'kaputt', false, 1008);
  assert.equal(s.lage().werte[100].wert, 21.5);
  s.nachricht(N(100, 'Dimming'), js('22'), false, 1009);
  assert.deepEqual(s.lage().werte, {
    103: { an: true, wert: null, min: null, max: null },
    104: { an: null, wert: null, min: null, max: null },
    100: { an: null, wert: null, min: 18, max: 30 }, // Unsinn: null wie bei den Zellspannungen
  });
  assert.equal(s.lage().zeit, 1009, 'jede Nachricht mit der gelernten Kennung ist ein Lebenszeichen');
  // auch eine Nachricht der Zellspannungen über dieselbe Verbindung zählt
  s.nachricht(`N/${K}/battery/512/Dc/0/Voltage`, js(53.1), false, 5000);
  assert.equal(s.lage().zeit, 5000);
  s.nachricht(`N/abc123/battery/512/Dc/0/Voltage`, js(53.1), false, 6000);
  assert.equal(s.lage().zeit, 5000, 'andere Kennung: kein Lebenszeichen');
});

test('liste: Reihenfolge der Konfiguration, ohne Instanz und Kennung; alt nach 120 s oder ohne Verbindung; Grenzen geschnitten', () => {
  const s = schalten.erstelle({ schalter: SCHALTER });
  s.nachricht(`N/${K}/system/0/Serial`, js(K), true, 0);
  s.nachricht(N(103, 'State'), js(1), false, 10_000);
  s.nachricht(N(104, 'State'), js(0), false, 10_000);
  s.nachricht(N(100, 'Dimming'), js(21.5), false, 10_000);
  s.nachricht(N(100, 'Settings/DimmingMin'), js(21), false, 10_000);
  s.nachricht(N(100, 'Settings/DimmingMax'), js(30), false, 10_000);
  const l = schalten.liste(SCHALTER, s.lage(), true, 130_000);
  assert.deepEqual(l, [
    { name: 'Klingel', art: 'schalter', symbol: 'klingel', an: true, wert: null, min: null, max: null, schritt: null, alt: false },
    { name: 'Kindersicherung', art: 'schalter', symbol: 'schloss', an: false, wert: null, min: null, max: null, schritt: null, alt: false },
    { name: 'Kinderzimmer Boost', art: 'taster', symbol: 'boost', an: null, wert: null, min: null, max: null, schritt: null, alt: false },
    { name: 'Kinderzimmer', art: 'temperatur', symbol: 'temperatur', an: null, wert: 21.5, min: 21, max: 24, schritt: 0.5, alt: false },
  ]);
  assert.ok(!JSON.stringify(l).includes(K) && !JSON.stringify(l).includes('103') && !JSON.stringify(l).includes('instanz'));
  assert.ok(schalten.liste(SCHALTER, s.lage(), true, 130_001).every((x) => x.alt === true), 'nach 120 s alt');
  assert.ok(schalten.liste(SCHALTER, s.lage(), false, 10_000).every((x) => x.alt === true), 'ohne Verbindung alt');
  assert.ok(schalten.liste(SCHALTER, { werte: {}, zeit: null }, true, 10_000).every((x) => x.alt === true && x.an === null));
  // unbekanntes Symbol: allgemein
  assert.equal(schalten.liste([{ name: 'X', instanz: 1, art: 'schalter', symbol: 'rakete' }], s.lage(), true, 0)[0].symbol, 'schalter');
  assert.equal(schalten.liste([{ name: 'X', instanz: 1, art: 'schalter' }], s.lage(), true, 0)[0].symbol, 'schalter');
  // ohne Grenzen der Venus: die der Konfiguration
  const t = schalten.liste([SCHALTER[3]], { werte: { 100: { an: null, wert: 22, min: null, max: null } }, zeit: 0 }, true, 0)[0];
  assert.deepEqual([t.min, t.max], [20, 24]);
  assert.deepEqual(schalten.liste(null, s.lage(), true, 0), []);
});

test('befehl: Name genau aus der Konfiguration, Wert passend zur Art, gerastert, nicht gekappt; Instanz nie aus der Anfrage', () => {
  const s = schalten.erstelle({ schalter: SCHALTER });
  s.nachricht(`N/${K}/system/0/Serial`, js(K), true, 0);
  s.nachricht(N(100, 'Settings/DimmingMin'), js(18), false, 0);
  s.nachricht(N(100, 'Settings/DimmingMax'), js(30), false, 0);
  zustaende(s);
  let t = 1_000_000;
  const b = (name, wert) => { t += 1000; return s.befehl(name, wert, t); };
  assert.deepEqual(b('Klingel', 1), { status: 200, name: 'Klingel', wert: 1, sofort: [[W(103), '{"value":1}']], spaeter: [] });
  assert.deepEqual(b('Klingel', 0).sofort, [[W(103), '{"value":0}']]);
  assert.deepEqual(b('Kinderzimmer Boost', 'druck'), { status: 200, name: 'Kinderzimmer Boost', wert: 'druck', sofort: [[W(101), '{"value":1}']], spaeter: [[W(101), '{"value":0}']] });
  assert.equal(schalten.TASTER_MS, 500);
  assert.deepEqual(b('Kinderzimmer', 23.5).sofort, [[W(100, 'Dimming'), '{"value":23.5}']]);
  assert.deepEqual(b('Kinderzimmer', 21.26).sofort, [[W(100, 'Dimming'), '{"value":21.5}']], 'gerastert');
  assert.equal(b('Kinderzimmer', 21.26).wert, 21.5);
  for (const [name, wert] of [
    ['Klingel', 2], ['Klingel', '1'], ['Klingel', true], ['Klingel', 'druck'], ['Klingel', null], ['Klingel', 0.5],
    ['klingel', 1], ['Klingel ', 1], ['Kinderzimmer Oben Tempset', 21], ['', 1], [null, 1], [103, 1], ['constructor', 1], ['__proto__', 1],
    ['Kinderzimmer Boost', 1], ['Kinderzimmer Boost', 0],
    ['Kinderzimmer', '21'], ['Kinderzimmer', 19.5], ['Kinderzimmer', 24.5], ['Kinderzimmer', 19.74], ['Kinderzimmer', NaN], ['Kinderzimmer', Infinity], ['Kinderzimmer', 'druck'],
  ]) assert.equal(b(name, wert).status, 400, `${name} ${wert}`);
  // Grenzen der Venus enger: außerhalb → 400, nicht gekappt
  s.nachricht(N(100, 'Settings/DimmingMax'), js(22), false, 0);
  assert.equal(b('Kinderzimmer', 22.5).status, 400);
  assert.equal(b('Kinderzimmer', 22).status, 200);
});

test('befehl: ohne Kennung, ohne Grenzen der Venus oder ohne gemeldeten Zustand 503; Bremse je Schalter 500 ms und 30 in 60 s → 429, Platz erst durch buche', () => {
  const s = schalten.erstelle({ schalter: SCHALTER });
  assert.equal(s.befehl('Klingel', 1, 0).status, 503);
  s.nachricht(`N/${K}/system/0/Serial`, js(K), true, 0);
  assert.equal(s.befehl('Klingel', 1, 0).status, 503, 'Zustand der Klingel noch nicht gemeldet');
  zustaende(s);
  assert.equal(s.befehl('Kinderzimmer', 21, 0).status, 503, 'Grenzen der Venus noch unbekannt');
  s.nachricht(N(100, 'Settings/DimmingMin'), js(18), false, 0);
  s.nachricht(N(100, 'Settings/DimmingMax'), js(30), false, 0);
  assert.equal(s.befehl('Kinderzimmer', 21, 0).status, 200);
  s.nachricht(N(104, 'State'), '{"value":null}', false, 0);
  assert.equal(s.befehl('Kindersicherung', 1, 0).status, 503, 'Zustand wieder unbekannt');
  s.nachricht(N(104, 'State'), js(0), false, 0);
  s.nachricht(N(100, 'Dimming'), js('x'), false, 0);
  assert.equal(s.befehl('Kinderzimmer', 21, 0).status, 503, 'Sollwert unbekannt');
  assert.equal(s.befehl('Kinderzimmer Boost', 'druck', 0).status, 200, 'Taster braucht keinen Zustand');
  zustaende(s);
  // Platz wird erst durch buche verbraucht (nach dem wirklichen Senden)
  assert.equal(s.befehl('Klingel', 1, 10_000).status, 200);
  assert.equal(s.befehl('Klingel', 1, 10_001).status, 200, 'nicht gebucht: kein Platz verbraucht');
  s.buche('Klingel', 10_000);
  assert.equal(s.befehl('Klingel', 0, 10_499).status, 429, 'gleicher Schalter binnen 500 ms');
  assert.equal(s.befehl('Kindersicherung', 0, 10_499).status, 200, 'anderer Schalter geht');
  s.buche('Kindersicherung', 10_499);
  assert.equal(s.befehl('Klingel', 0, 10_500).status, 200);
  s.buche('Klingel', 10_500);
  assert.equal(s.befehl('Klingel', 7, 10_600).status, 400, 'abgelehnte Anfragen zählen nicht');
  // insgesamt: 30 in 60 s
  let t = 20_000;
  let ok = 3; // drei schon oben (10 000 … 10 500)
  while (ok < 30) { const n = ok % 2 ? 'Klingel' : 'Kindersicherung'; assert.equal(s.befehl(n, 1, t).status, 200, `Nr. ${ok}`); s.buche(n, t); ok++; t += 600; }
  assert.equal(s.befehl('Klingel', 1, t + 600).status, 429, 'Nr. 31 binnen 60 s');
  assert.equal(s.befehl('Klingel', 1, 70_001).status, 200, 'nach 60 s ab den ersten wieder frei');
  // Namen wie Objekteigenschaften stören die Merkliste nicht
  s.buche('__proto__', 150_000);
  s.buche('constructor', 150_000);
  assert.equal(s.befehl('Klingel', 1, 150_001).status, 200);
  // keine Bremse ohne gültigen Befehl
  s.leere();
  assert.equal(s.befehl('Klingel', 1, 200_000).status, 503);
});

test('erstelle: Kennung gilt je Verbindung nur einmal; abweichende spätere wird ignoriert und einmal gemeldet (ohne Kennung); nach leere() neu gelernt', () => {
  const zeilen = [];
  const s = schalten.erstelle({ schalter: SCHALTER, log: (z) => zeilen.push(z) });
  const serial = (k) => s.nachricht(`N/${k}/system/0/Serial`, js(k), true, 1);
  serial(K);
  serial(K);
  assert.deepEqual(zeilen, [], 'gleiche Kennung nochmal: nichts');
  serial('abc123');
  serial('def456');
  assert.deepEqual(zeilen, ['Venus: zweite Kennung ignoriert'], 'nur einmal, ohne Kennung');
  assert.ok(s.darfSenden(W(103), '{"value":0}'), 'erste Kennung gilt weiter');
  assert.ok(!s.darfSenden(W(103, 'State', 'abc123'), '{"value":0}'));
  assert.deepEqual(s.keepalive(true), [`R/${K}/keepalive`, '']);
  s.leere();
  serial('abc123');
  assert.deepEqual(s.keepalive(true), ['R/abc123/keepalive', ''], 'nach Verbindungsabbruch neu gelernt');
  serial(K);
  assert.deepEqual(zeilen, ['Venus: zweite Kennung ignoriert', 'Venus: zweite Kennung ignoriert'], 'je Verbindung einmal');
  assert.ok(!zeilen.join().includes(K) && !zeilen.join().includes('abc123'));
});

test('loslassen: Befehl zum Loslassen eines Tasters mit der gelernten Kennung; ohne Kennung oder für Nicht-Taster null', () => {
  const s = schalten.erstelle({ schalter: SCHALTER });
  assert.equal(s.loslassen('Kinderzimmer Boost'), null, 'ohne Kennung');
  s.nachricht(`N/${K}/system/0/Serial`, js(K), true, 0);
  assert.deepEqual(s.loslassen('Kinderzimmer Boost'), [[W(101), '{"value":0}']]);
  assert.equal(s.loslassen('Klingel'), null);
  assert.equal(s.loslassen('gibtsnicht'), null);
  assert.ok(s.darfSenden(...s.loslassen('Kinderzimmer Boost')[0]));
});

test('erlaubt: unter shellies/ (Shelly der ersten Generation nimmt dort Befehle an) ist nie etwas erlaubt', () => {
  const themen = ['shellies/shelly-ht-wohnzimmer/relay/0/command', 'shellies/shelly-ht-wohnzimmer/command', 'shellies/command', 'shellies/announce',
    'shellies/shelly-ht-wohnzimmer/sensor/humidity', 'shellies/+/relay/0/command', 'shellies/#', 'shellies/', 'shellies', `shellies/${K}/keepalive`,
    `shellies/W/${K}/switch/103/SwitchableOutput/output_1/State`];
  for (const t of themen) {
    for (const x of ['', '0', '1', 'on', 'off', 'toggle', '{"value":1}', '{"value":0}', '{"keepalive-options":["suppress-republish"]}']) {
      assert.equal(schalten.erlaubt(t, x, kontext()), false, `${t} ${x}`);
    }
  }
  const s = schalten.erstelle({ schalter: SCHALTER });
  s.nachricht(`N/${K}/system/0/Serial`, `{"value":"${K}"}`, true, 0);
  assert.equal(s.darfSenden(`R/${K}/keepalive`, ''), true, 'Kennung gelernt: keepalive ginge');
  for (const t of themen) assert.equal(s.darfSenden(t, 'on'), false, t);
});
