'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const evccmqtt = require('../src/quellen/evccmqtt.js');
const evcc = require('../src/quellen/evcc.js');
const plan = require('../src/plan.js');

const lies = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const mittag = lies('evcc_mittag.json');
const themen = lies('evcc_mqtt.json');
const JETZT = lies('zeit.json').evcc_abend_ms;
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));

const eingespielt = (wurzel) => {
  const m = evccmqtt.erstelle(wurzel === undefined ? {} : { wurzel });
  for (const t of themen) m.nachricht(t.topic, t.payload, t.retain, JETZT);
  return m;
};

test('evccmqtt: abonnierte Themen, Wurzel mit Vorgabe evcc', () => {
  assert.deepEqual(evccmqtt.erstelle().themen, ['evcc/updated', 'evcc/status', 'evcc/site/#', 'evcc/loadpoints/#', 'evcc/vehicles/#']);
  assert.deepEqual(evccmqtt.erstelle({ wurzel: 'haus/evcc' }).themen[2], 'haus/evcc/site/#');
});

test('evccmqtt: Vorlage ergibt wieder den Zustand in der Form von /api/state', () => {
  const z = eingespielt().zustand();
  assert.deepEqual(z, { ...mittag, interval: 10 });
  assert.deepEqual(evcc.lese(z, E), evcc.lese(mittag, E));
  assert.deepEqual(plan.baue(z, JETZT, ['Model 3']), plan.baue(mittag, JETZT, ['Model 3']));
});

test('evccmqtt: leer ergibt null; fremde Wurzel wird nicht gespeichert', () => {
  const m = evccmqtt.erstelle();
  assert.equal(m.zustand(), null);
  m.nachricht('andere/site/pvPower', '5', false, JETZT);
  m.nachricht('evccx/site/pvPower', '5', false, JETZT);
  m.nachricht('evcc', '5', false, JETZT);
  assert.equal(m.zustand(), null);
  assert.equal(m.zeit(), null);
});

test('evccmqtt: ausgeschlossene Themen unter site werden nie gespeichert', () => {
  const m = evccmqtt.erstelle();
  const weg = ['eebus', 'sponsor', 'mqtt', 'influx', 'messagingEvents', 'config', 'database', 'network', 'hems', 'ocpp',
    'ocppforwarder', 'remote', 'mcp', 'modbusproxy', 'ext', 'aux', 'circuitsConfig', 'system', 'experimental', 'deviceColors'];
  for (const k of weg) { m.nachricht(`evcc/site/${k}`, '{"geheim":1}', true, JETZT); m.nachricht(`evcc/site/${k}/x/y`, 'geheim', true, JETZT); }
  m.nachricht('evcc/site/pvPower', '100', false, JETZT);
  assert.deepEqual(m.zustand(), { pvPower: 100 });
  assert.ok(!JSON.stringify(m.zustand()).includes('geheim'));
});

test('evccmqtt: Werte aus Text: Zahl, true/false, null, JSON; Namen bleiben Text', () => {
  const m = evccmqtt.erstelle();
  const n = (t, s) => m.nachricht(`evcc/site/${t}`, s, true, JETZT);
  n('a', '-12.5'); n('b', '1e-3'); n('c', 'true'); n('d', 'false'); n('e', 'null'); n('f', '{"x":[1,2]}');
  n('g', '[kaputt'); n('h', 'Garage'); n('siteTitle', '42'); n('i', ''); n('j', '7'); n('j', '');
  m.nachricht('evcc/loadpoints/1/title', '3', true, JETZT);
  m.nachricht('evcc/loadpoints/1/vehicleTitle', '1e3', true, JETZT);
  m.nachricht('evcc/loadpoints/1/vehicleName', 'true', true, JETZT);
  const z = m.zustand();
  assert.deepEqual(z, { a: -12.5, b: 0.001, c: true, d: false, e: null, f: { x: [1, 2] }, g: '[kaputt', h: 'Garage', siteTitle: '42', i: null, j: null,
    loadpoints: [{ title: '3', vehicleTitle: '1e3', vehicleName: 'true' }] });
});

test('evccmqtt: Listen mit Anzahl am Elternthema; Lücken null; überzählige alte Einträge fallen weg', () => {
  const m = evccmqtt.erstelle();
  const n = (t, s) => m.nachricht(`evcc/${t}`, s, true, JETZT);
  n('loadpoints', '3');
  n('loadpoints/1/title', 'A'); n('loadpoints/3/title', 'C'); n('loadpoints/4/title', 'alt');
  n('site/grid/currents', '2'); n('site/grid/currents/1', '1.5'); n('site/grid/currents/2', '2.5');
  n('vehicles/db:49/title', 'Model Y'); n('vehicles/db:49/repeatingPlans', '1'); n('vehicles/db:49/repeatingPlans/1/soc', '80');
  const z = m.zustand();
  assert.deepEqual(z.loadpoints, [{ title: 'A' }, null, { title: 'C' }]);
  assert.deepEqual(z.grid, { currents: [1.5, 2.5] });
  assert.deepEqual(z.vehicles, { 'db:49': { title: 'Model Y', repeatingPlans: [{ soc: 80 }] } });
  n('loadpoints', '1');
  assert.deepEqual(m.zustand().loadpoints, [{ title: 'A' }]);
});

test('evccmqtt: gefährliche Namen im Thema werden nicht gespeichert', () => {
  const m = evccmqtt.erstelle();
  m.nachricht('evcc/site/__proto__/polluted', '1', true, JETZT);
  m.nachricht('evcc/site/a/constructor', '1', true, JETZT);
  m.nachricht('evcc/site//leer', '1', true, JETZT);
  m.nachricht('evcc/site/pvPower', '1', true, JETZT);
  assert.deepEqual(m.zustand(), { pvPower: 1 });
  assert.equal({}.polluted, undefined);
});

test('evccmqtt: Zustand wird zwischengespeichert und nach einer Nachricht neu gebaut', () => {
  const m = eingespielt();
  const a = m.zustand();
  assert.equal(m.zustand(), a);
  m.nachricht('evcc/site/pvPower', '1', false, JETZT);
  assert.notEqual(m.zustand(), a);
  assert.equal(m.zustand().pvPower, 1);
});

test('evccmqtt: Alter: gespeicherte Werte allein zählen nicht, updated nur wenn höchstens 30 s alt, Messwerte zählen', () => {
  const m = evccmqtt.erstelle();
  for (const t of themen.filter((x) => x.retain)) m.nachricht(t.topic, t.payload, true, JETZT);
  assert.equal(m.zeit(), null, 'nur gespeicherte Werte');
  assert.ok(m.zustand(), 'die gespeicherten Werte stehen trotzdem im Zustand');
  m.nachricht('evcc/updated', String(Math.floor((JETZT - 31000) / 1000)), true, JETZT);
  assert.equal(m.zeit(), null, 'updated älter als 30 s');
  m.nachricht('evcc/updated', String((JETZT - 30000) / 1000), true, JETZT);
  assert.equal(m.zeit(), JETZT - 30000, 'updated genau 30 s: Zeit ist updated selbst, nicht der Empfang');
  m.nachricht('evcc/updated', 'kaputt', false, JETZT + 5000);
  assert.equal(m.zeit(), JETZT - 30000);
  m.nachricht('evcc/site/pvPower', '10', false, JETZT + 7000);
  assert.equal(m.zeit(), JETZT + 7000, 'Messwert');
  m.nachricht('evcc/status', 'offline', true, JETZT + 9000);
  m.nachricht('evcc/site/config/x', '1', false, JETZT + 9500);
  assert.equal(m.zeit(), JETZT + 7000, 'status und ausgeschlossene Themen zählen nicht');
  assert.equal(m.status(), 'offline');
  assert.ok(!('updated' in m.zustand()) && !('status' in m.zustand()));
});

// ---------- Nachbesserung aus der Gegenlesung
test('Nachbesserung 1: sehr tiefes Thema wird verworfen, der Zustand bleibt baubar', () => {
  const m = eingespielt();
  const vorher = JSON.stringify(m.zustand());
  m.nachricht(`evcc/site/${'a/'.repeat(5000)}x`, '1', false, JETZT + 1000);
  m.nachricht('evcc/site/a/b/c/d/e/f/g/h/i', '1', false, JETZT + 1000); // 9 Teile unter site
  assert.equal(JSON.stringify(m.zustand()), vorher);
  assert.equal(m.zeit(), JETZT, 'verworfene Themen zählen nicht');
  m.nachricht('evcc/site/a/b/c/d/e/f/g/h', '1', false, JETZT + 2000); // genau 8 Teile: gilt
  assert.equal(m.zustand().a.b.c.d.e.f.g.h, 1);
});

test('Nachbesserung 2: Befehlsthemen (letzter Teil set) werden verworfen, mode bleibt Text, Zeit bleibt stehen', () => {
  const m = eingespielt();
  const mode = m.zustand().loadpoints[0].mode;
  m.nachricht('evcc/loadpoints/1/mode/set', 'now', false, JETZT + 5000);
  m.nachricht('evcc/site/batteryMode/set', 'hold', false, JETZT + 5000);
  m.nachricht('evcc/set', '1', false, JETZT + 5000);
  assert.equal(m.zustand().loadpoints[0].mode, mode);
  assert.equal(typeof m.zustand().loadpoints[0].mode, typeof mode);
  assert.ok(!('batteryMode' in m.zustand()) || typeof m.zustand().batteryMode !== 'object');
  assert.equal(m.zeit(), JETZT);
});

test('Nachbesserung 3: updated setzt die Zeit auf updated × 1000, höchstens jetzt', () => {
  const m = evccmqtt.erstelle();
  m.nachricht('evcc/updated', String((JETZT - 20000) / 1000), true, JETZT);
  assert.equal(m.zeit(), JETZT - 20000);
  m.nachricht('evcc/updated', String((JETZT + 20000) / 1000), false, JETZT + 1000);
  assert.equal(m.zeit(), JETZT + 1000, 'updated in der Zukunft: höchstens jetzt');
});
