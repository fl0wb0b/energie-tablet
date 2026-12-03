'use strict';
// detail.raeume im Stand (Reihenfolge der Konfiguration, gemessene Temperatur vor ema, alt, Luftfeuchte) und die
// Verdrahtung der Luftfeuchte im Sammler (genau die Themen der Fühler, nur abonniert)
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stand = require('../src/stand.js');
const raeume = require('../src/raeume.js');
const sammler = require('../src/sammler.js');

const H = 3600000;
const JETZT = 1_795_969_381_906;
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const WP = {
  daten: {
    wetter: { temp: { wert: 3.2, t: JETZT - 60000 } },
    raeume: [
      { id: 'ki_oben', name: 'Kinderzimmer oben', ist: { wert: 21.46, t: JETZT - 60000 }, ema: 21.3, trend: 0.31, min: 20.5, max: 22, aktiv: true, frisch: false },
      { id: 'ki_unten', name: 'Kinderzimmer unten', ist: { wert: null, t: null }, ema: 21.04, trend: -0.04, min: 20, max: 21.5, aktiv: true, frisch: true },
      { id: 'schlaf', name: 'Schlafzimmer', ema: 18.2, trend: -0.25, min: 18.5, max: 19.5, aktiv: true, frisch: true },
      { id: 'wohn', name: 'Wohnzimmer', ist: { wert: 22.1, t: JETZT }, ema: 22, trend: 0, min: 21, max: 22.5, aktiv: true, frisch: true },
      { id: 'bad', name: 'Bad', ist: { wert: 24, t: JETZT }, ema: 24, frisch: true },
    ],
  },
};
const FEUCHTE = { ki_oben: { rh: 37.64, t: JETZT - 60000 }, schlaf: { rh: 52, t: JETZT - 7 * H }, ki_unten: { rh: 49, t: JETZT - 25 * H } };

test('raeume.baue: Reihenfolge der Konfiguration, temp = gemessen sonst ema, alt ohne frisch, Feuchte mit Alter', () => {
  const r = raeume.baue({ wpapp: WP, wpFrisch: true, feuchte: FEUCHTE, E, jetzt: JETZT });
  assert.deepEqual(r.map((x) => x.id), ['wohn', 'schlaf', 'ki_oben', 'ki_unten']);
  assert.deepEqual(r[0], { id: 'wohn', name: 'Wohnen', temp: 22.1, trend: 0, min: 21, max: 22.5, feuchte: null, feuchte_alt: false, alt: false });
  assert.deepEqual(r[1], { id: 'schlaf', name: 'Schlafen', temp: 18.2, trend: -0.25, min: 18.5, max: 19.5, feuchte: 52, feuchte_alt: true, alt: false });
  assert.deepEqual(r[2], { id: 'ki_oben', name: 'Kind oben', temp: 21.5, trend: 0.31, min: 20.5, max: 22, feuchte: 37.6, feuchte_alt: false, alt: true });
  assert.deepEqual(r[3], { id: 'ki_unten', name: 'Kind unten', temp: 21, trend: -0.04, min: 20, max: 21.5, feuchte: null, feuchte_alt: false, alt: false });
});

test('raeume.baue: WP-App veraltet oder unlesbar: Temperaturen null und alt, die Luftfeuchte bleibt; ohne Räume leer', () => {
  const r = raeume.baue({ wpapp: WP, wpFrisch: false, feuchte: FEUCHTE, E, jetzt: JETZT });
  assert.deepEqual(r[2], { id: 'ki_oben', name: 'Kind oben', temp: null, trend: null, min: null, max: null, feuchte: 37.6, feuchte_alt: false, alt: true });
  const kaputt = raeume.baue({ wpapp: { daten: { raeume: [{ id: 'wohn', ema: 'warm', min: 23, max: 21 }] } }, wpFrisch: true, feuchte: null, E, jetzt: JETZT });
  assert.deepEqual(kaputt[0], { id: 'wohn', name: 'Wohnen', temp: null, trend: null, min: null, max: null, feuchte: null, feuchte_alt: false, alt: true });
  assert.deepEqual(raeume.baue({ wpapp: null, wpFrisch: true, feuchte: null, E: { ...E, raeume: {} }, jetzt: JETZT }), []);
});

test('Stand: detail.raeume ohne Gerätenamen und Instanzen; ein Fehler darin stört /api/stand nicht', () => {
  const EF = { ...E, feuchte: { ki_oben: { venus: 103 }, wohn: { shelly: 'shellyhtg3-geheim' } } };
  const s = stand.baue({ roh: { wpapp: WP, feuchte: FEUCHTE }, zeiten: { wpapp: JETZT }, jetzt: JETZT, E: EF });
  assert.equal(s.detail.raeume.length, 4);
  assert.equal(s.detail.raeume[2].feuchte, 37.6);
  const text = JSON.stringify(s);
  assert.ok(!/shellyhtg3|"103"|venus|Humidity/.test(text), 'kein Gerätename, keine Instanz');
  // Temperaturzeile der Übersicht wie die Ansicht „Räume“: gemessen (ist.wert), nur ohne Messung ema (03.12.2026)
  assert.deepEqual(s.temperaturen.map((t) => t.c), [22.1, 18.2, 21.5, 21]);
  assert.deepEqual(s.temperaturen.map((t) => t.c), s.detail.raeume.map((r) => r.temp));
  const s2 = stand.baue({ roh: { wpapp: WP, feuchte: { wohn: 'kaputt' } }, zeiten: { wpapp: JETZT }, jetzt: JETZT, E: EF });
  assert.equal(s2.detail.raeume[0].feuchte, null);
  const ohne = stand.baue({ roh: {}, zeiten: {}, jetzt: JETZT, E });
  assert.deepEqual(ohne.detail.raeume.map((r) => [r.name, r.temp, r.alt]), [['Wohnen', null, true], ['Schlafen', null, true], ['Kind oben', null, true], ['Kind unten', null, true]]);
});

const EM = { mqtt: { host: '192.0.2.9', port: 1883 }, quellen: { wpapp: 'http://192.0.2.2:8090', teslable: 'http://192.0.2.3:8080' } };
const hole = () => Promise.resolve({ status: 0, json: null });

test('Sammler: Venus-Fühler an der Venus, Shelly am Broker der NAS, je genau die eingetragenen Themen, nichts gesendet', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 5_000_000 });
  const f = { aufrufe: [] };
  const verbinde = (o) => { f.aufrufe.push(o); return { ende: () => {} }; };
  const EF = { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, raeume: E.raeume, feuchte: { ki_oben: { venus: 103 }, schlaf: { venus: 106 }, wohn: { shelly: 'ht-wohn' } } };
  const s = sammler.starte({ E: EF, hole, log: () => {}, verbinde, umgebung: {} });
  t.after(() => s.stopp());
  const [nas, ve] = f.aufrufe;
  assert.deepEqual(ve.themen.slice(3), ['N/+/temperature/103/Humidity', 'N/+/temperature/106/Humidity']);
  assert.deepEqual(nas.themen.filter((x) => x.startsWith('ht-wohn')), ['ht-wohn/status/humidity:0']);
  assert.ok(!nas.themen.some((x) => /Humidity/.test(x)) && !ve.themen.some((x) => /ht-wohn/.test(x)));
  assert.ok(!('darfSenden' in nas) && !('darfSenden' in ve), 'ohne schalter darf keine Verbindung senden');
  ve.beiNachricht('N/c0ffee000000/temperature/103/Humidity', '{"value": 41.2}', false);
  nas.beiNachricht('ht-wohn/status/humidity:0', '{"id":0,"rh":47}', false);
  assert.deepEqual(s.roh().feuchte, { ki_oben: { rh: 41.2, t: 5_000_000 }, wohn: { rh: 47, t: 5_000_000 } });
  // Verbindung zur Venus weg: die Luftfeuchte bleibt (sie altert nach 6 h / 24 h)
  ve.beiZustand(true); ve.beiZustand(false);
  assert.equal(s.roh().feuchte.ki_oben.rh, 41.2);
  assert.ok(!JSON.stringify(s.roh()).includes('c0ffee'));
});

test('Sammler ohne feuchte: keine zusätzlichen Themen, roh().feuchte ist null', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 5_000_000 });
  const f = { aufrufe: [] };
  const verbinde = (o) => { f.aufrufe.push(o); return { ende: () => {} }; };
  const s = sammler.starte({ E: { ...EM, venus: { host: '192.0.2.11', port: 1883, akku: 512 } }, hole, log: () => {}, verbinde, umgebung: {} });
  t.after(() => s.stopp());
  assert.equal(f.aufrufe[1].themen.length, 3);
  assert.ok(!f.aufrufe[0].themen.some((x) => /humidity/i.test(x)));
  assert.equal(s.roh().feuchte, null);
});
