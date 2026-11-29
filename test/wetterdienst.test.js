'use strict';
// Wetterdienst (Open-Meteo): Lesen mit Grenzen, kaputte Einträge, Adresse nur api.open-meteo.com über https.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const wd = require('../src/quellen/wetterdienst.js');

const vorlage = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'openmeteo.json'), 'utf8'));
const JETZT = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'zeit.json'), 'utf8')).evcc_abend_ms;

test('Lesen: Ortszeit in ms, nur die genannten Größen, Koordinaten verworfen', () => {
  const r = wd.lese(vorlage(), JETZT);
  assert.equal(r.stunden.length, 168);
  assert.equal(r.tage.length, 7);
  const mitternacht = new Date(JETZT); mitternacht.setHours(0, 0, 0, 0);
  assert.equal(r.stunden[0].t, mitternacht.getTime(), '00:00 Ortszeit');
  assert.equal(r.stunden[1].t - r.stunden[0].t, 3600000);
  assert.equal(r.tage[0].t, mitternacht.getTime());
  assert.deepEqual(Object.keys(r.stunden[0]).sort(), ['code', 'mm', 'p', 'schnee', 't', 'temp', 'wind', 'wolken']);
  assert.deepEqual(Object.keys(r.tage[0]).sort(), ['auf', 'boeen', 'code', 'max', 'min', 'mm', 'p', 'schnee', 't', 'unter']);
  assert.deepEqual(Object.keys(r.jetzt).sort(), ['boeen', 'code', 'mm', 'rh', 't', 'tag', 'temp', 'wind', 'wolken']);
  assert.equal(r.jetzt.tag, false);
  assert.equal(r.tage[0].mm, 4.2);
  const text = JSON.stringify(r);
  for (const w of ['latitude', 'longitude', 'elevation', 'timezone']) assert.ok(!text.includes(w), w);
  // Sonnenauf- und -untergang als ms am selben Tag
  assert.ok(r.tage[0].auf > r.tage[0].t && r.tage[0].unter > r.tage[0].auf && r.tage[0].unter < r.tage[0].t + 86400000);
});

test('Zeitumstellung: Ortszeit um die Umstellung im März wird richtig umgerechnet', () => {
  assert.equal(wd.ortszeit('2027-03-28T01:00'), Date.UTC(2027, 2, 28, 0));
  assert.equal(wd.ortszeit('2027-03-28T03:00'), Date.UTC(2027, 2, 28, 1));
  assert.equal(wd.ortszeit('2026-11-29'), Date.UTC(2026, 10, 28, 23));
  for (const x of ['2026-02-31', '2026-13-01T00:00', '2026-11-29T24:00', '29.11.2026', '', null, 5, '2026-11-29T10:00Z']) assert.equal(wd.ortszeit(x), null, String(x));
});

test('Grenzen: Temperatur −60…60, Niederschlag 0…500, Wahrscheinlichkeit 0…100, Code 0…99 ganzzahlig', () => {
  const v = vorlage();
  const h = v.hourly;
  h.temperature_2m[0] = 61; h.temperature_2m[1] = -60.5; h.temperature_2m[2] = 'kalt';
  h.precipitation[3] = -0.1; h.precipitation[4] = 500.5; h.precipitation[5] = 500;
  h.precipitation_probability[6] = 101; h.precipitation_probability[7] = -1;
  h.weather_code[8] = 61.5; h.weather_code[9] = 100; h.weather_code[10] = -1; h.weather_code[11] = 99;
  h.snowfall[12] = NaN;
  v.daily.temperature_2m_min[1] = 10; v.daily.temperature_2m_max[1] = 5; // tiefste über höchster: beide weg
  const r = wd.lese(v, JETZT);
  assert.deepEqual(r.stunden.slice(0, 3).map((s) => s.temp), [null, null, null]);
  assert.deepEqual(r.stunden.slice(3, 6).map((s) => s.mm), [null, null, 500]);
  assert.deepEqual(r.stunden.slice(6, 8).map((s) => s.p), [null, null]);
  assert.deepEqual(r.stunden.slice(8, 12).map((s) => s.code), [null, null, null, 99]);
  assert.equal(r.stunden[12].schnee, null);
  assert.deepEqual([r.tage[1].min, r.tage[1].max], [null, null]);
});

test('Kaputte Einträge werden übersprungen, nie geworfen; höchstens 240 Stunden und 10 Tage', () => {
  const v = vorlage();
  v.hourly.time[5] = 'kaputt';
  v.hourly.time[6] = null;
  const r = wd.lese(v, JETZT);
  assert.equal(r.stunden.length, 166);
  for (const kaputt of [null, undefined, 5, 'x', [], { hourly: 5 }, { hourly: { time: 'x' } }, { current: { time: 'nie' } }, { daily: { time: [1, 2] } }]) {
    assert.equal(wd.lese(kaputt, JETZT), null, JSON.stringify(kaputt));
  }
  // Listen ungleich lang: fehlende Werte sind null
  const kurz = vorlage();
  kurz.hourly.temperature_2m = [1, 2];
  assert.equal(wd.lese(kurz, JETZT).stunden[2].temp, null);
  // sehr lange Liste: höchstens 240 Stunden, 10 Tage
  const lang = vorlage();
  const t0 = wd.ortszeit(lang.hourly.time[0]);
  lang.hourly.time = []; lang.hourly.temperature_2m = [];
  const zwei = (n) => String(n).padStart(2, '0');
  for (let i = 0; i < 100000; i++) {
    const d = new Date(t0 + i * 600000);
    lang.hourly.time.push(`${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}T${zwei(d.getHours())}:${zwei(d.getMinutes())}`);
    lang.hourly.temperature_2m.push(1);
  }
  lang.daily.time = Array.from({ length: 50 }, (_, i) => { const d = new Date(t0 + i * 86400000); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; });
  const rl = wd.lese(lang, JETZT);
  assert.equal(rl.stunden.length, 240);
  assert.ok(rl.tage.length <= 10);
  // weit in der Zukunft oder länger als einen Tag vorbei: entfällt
  const alt = vorlage();
  assert.equal(wd.lese(alt, JETZT + 20 * 86400000), null);
});

test('Gespeicherte Auswertung wird erneut geprüft (Neustart mit wetterdienst.json)', () => {
  const r = wd.lese(vorlage(), JETZT);
  assert.deepEqual(wd.pruefe(JSON.parse(JSON.stringify(r))), r);
  const kaputt = JSON.parse(JSON.stringify(r));
  kaputt.stunden[0].temp = 99; kaputt.stunden[1] = 'x'; kaputt.tage[0].code = 3.5; kaputt.jetzt.tag = 'ja';
  const p = wd.pruefe(kaputt);
  assert.equal(p.stunden[0].temp, null);
  assert.equal(p.stunden.length, 167);
  assert.equal(p.tage[0].code, null);
  assert.equal(p.jetzt.tag, null);
  for (const x of [null, 5, 'x', {}, { stunden: 'x' }]) assert.equal(wd.pruefe(x), null);
});

test('Adresse: nur https://api.open-meteo.com/…; lokal (VORLAGEN=1) zusätzlich http://127.0.0.1', () => {
  const gut = 'https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&models=dwd_icon_seamless';
  assert.equal(wd.adresse(gut), gut);
  for (const x of ['http://api.open-meteo.com/v1/forecast', 'https://api.open-meteo.com.boese.example/v1', 'https://boese.example/?x=api.open-meteo.com',
    'https://nutzer:pw@api.open-meteo.com/v1', 'https://api.open-meteo.com:8443/v1', 'https://api.open-meteo.com/v1#x', 'https://API.open-meteo.com.example/',
    'http://127.0.0.1:9/v1/forecast', 'ftp://api.open-meteo.com/', ' https://api.open-meteo.com/v1', '', null, 5]) {
    assert.equal(wd.adresse(x), null, String(x));
  }
  assert.equal(wd.adresse('http://127.0.0.1:9/v1/forecast', { lokal: true }), 'http://127.0.0.1:9/v1/forecast');
  assert.equal(wd.adresse('http://192.0.2.1:9/v1/forecast', { lokal: true }), null);
});
