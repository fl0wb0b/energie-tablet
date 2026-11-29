'use strict';
// Tageszähler: Leistung × Zeit je Lauf, Lücken über 60 s zählen nicht, Mitternacht beginnt bei 0, Stand in einer Datei.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tz = require('../src/tageszaehler.js');

const ORDNER = path.join(__dirname, 'tmp', 'tageszaehler');
const DATEI = path.join(ORDNER, 'tageszaehler.json');
const T = (s) => new Date(s).getTime(); // Ortszeit
const leeren = () => { if (fs.existsSync(ORDNER)) for (const f of fs.readdirSync(ORDNER)) fs.unlinkSync(path.join(ORDNER, f)); };
test.beforeEach(() => { fs.mkdirSync(ORDNER, { recursive: true }); leeren(); });
test.after(() => { leeren(); try { fs.rmdirSync(ORDNER); } catch { /* bleibt */ } });

const L = (pv, verbrauch, akku, netz) => ({ pv, verbrauch, akku, netz });

test('summiert Leistung × Zeit; Akku und Netz nach Richtung getrennt', () => {
  const z = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T10:00:00') });
  z.lauf(L(3600, 1800, -1800, 900), T('2026-11-29T10:00:00'));
  z.lauf(L(3600, 1800, -1800, 900), T('2026-11-29T10:00:30'));
  z.lauf(L(3600, 1800, 3600, -1800), T('2026-11-29T10:01:00'));
  const s = z.stand(T('2026-11-29T10:01:00'));
  assert.equal(s.pv_wh, 60); // 3600 W × 60 s
  assert.equal(s.verbrauch_wh, 30);
  assert.equal(s.akku_geladen_wh, 15);
  assert.equal(s.akku_entladen_wh, 30);
  assert.equal(s.netz_bezug_wh, 7.5);
  assert.equal(s.netz_eingespeist_wh, 15);
  assert.equal(s.seit, T('2026-11-29T10:00:00'), 'Tag nicht von Mitternacht an gesehen');
});

test('Lücke über 60 s zählt nicht, genau 60 s zählt; fehlende Werte zählen nicht', () => {
  const z = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T10:00:00') });
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:00:00'));
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:01:00')); // 60 s: zählt
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:02:00.001')); // Lücke: zählt nicht
  z.lauf(L(null, null, null, null), T('2026-11-29T10:02:10'));
  assert.equal(z.stand(T('2026-11-29T10:02:10')).pv_wh, 60);
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:02:30')); // 30 s nach dem letzten Wert
  assert.equal(z.stand(T('2026-11-29T10:02:30')).pv_wh, 90);
});

test('Mitternacht Ortszeit: beginnt bei 0, der Teil nach Mitternacht zählt, seit entfällt', () => {
  const z = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T23:59:00') });
  z.lauf(L(3600, 3600, 0, 0), T('2026-11-29T23:59:00'));
  z.lauf(L(3600, 3600, 0, 0), T('2026-11-29T23:59:40'));
  assert.equal(z.stand(T('2026-11-29T23:59:40')).verbrauch_wh, 40);
  z.lauf(L(3600, 3600, 0, 0), T('2026-11-30T00:00:20'));
  const s = z.stand(T('2026-11-30T00:00:20'));
  assert.equal(s.verbrauch_wh, 20, 'nur die 20 s nach Mitternacht');
  assert.equal(s.seit, null, 'den Tag von Mitternacht an gesehen');
  // Mitternacht während einer Lücke: neuer Tag ab dem ersten Lauf
  const z2 = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-30T23:58:00') });
  z2.lauf(L(1, 1, 0, 0), T('2026-11-30T23:58:00'));
  z2.lauf(L(1, 1, 0, 0), T('2026-12-01T00:05:00'));
  assert.equal(z2.stand(T('2026-12-01T00:05:00')).seit, T('2026-12-01T00:05:00'));
  assert.equal(z2.stand(T('2026-12-01T00:05:00')).verbrauch_wh, 0);
});

test('Datei: jede Minute, über eine Nebendatei; Neustart am selben Tag liest weiter, anderer Tag beginnt bei 0', () => {
  const z = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T10:00:00') });
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:00:00'));
  assert.ok(fs.existsSync(DATEI), 'erster Lauf schreibt');
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:00:30'));
  assert.equal(JSON.parse(fs.readFileSync(DATEI, 'utf8')).wh.pv, 0, 'vor Ablauf der Minute nicht neu geschrieben');
  z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:01:00'));
  assert.equal(JSON.parse(fs.readFileSync(DATEI, 'utf8')).wh.pv, 60);
  assert.deepEqual(fs.readdirSync(ORDNER), ['tageszaehler.json'], 'keine Nebendatei bleibt liegen');

  const neu = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T10:01:20') });
  neu.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:01:20'));
  const s = neu.stand(T('2026-11-29T10:01:20'));
  assert.equal(s.pv_wh, 80, 'weiter ab dem Stand der Datei (20 s Lücke zählt)');
  assert.equal(s.seit, T('2026-11-29T10:00:00'), 'seit aus der Datei');

  const morgen = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-30T09:00:00') });
  morgen.lauf(L(3600, 0, 0, 0), T('2026-11-30T09:00:00'));
  assert.equal(morgen.stand(T('2026-11-30T09:00:00')).pv_wh, 0);
  assert.equal(morgen.stand(T('2026-11-30T09:00:00')).seit, T('2026-11-30T09:00:00'));
});

test('kaputte oder fremde Datei: bei 0 anfangen, nie abstürzen; nicht schreibbarer Ordner wirft nicht', () => {
  for (const inhalt of ['{kaputt', '[]', 'null', '{"tag":"2026-11-29","wh":{"pv":"viel"}}', '{"tag":"2026-11-29","wh":{"pv":-5}}']) {
    fs.writeFileSync(DATEI, inhalt);
    const z = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T10:00:00') });
    z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:00:00'));
    z.lauf(L(3600, 0, 0, 0), T('2026-11-29T10:00:10'));
    assert.equal(z.stand(T('2026-11-29T10:00:10')).pv_wh, 10, inhalt);
  }
  const z = tz.erstelle({ ordner: path.join(ORDNER, 'gibt-es-nicht', 'x'), jetzt: T('2026-11-29T10:00:00') });
  assert.doesNotThrow(() => z.lauf(L(1, 1, 1, 1), T('2026-11-29T10:00:00')));
  assert.doesNotThrow(() => tz.erstelle({ ordner: undefined }).lauf(L(1, 1, 1, 1), Date.now()));
});

test('stand vor dem ersten Lauf: alles null', () => {
  const z = tz.erstelle({ ordner: ORDNER, jetzt: T('2026-11-29T10:00:00') });
  const s = z.stand(T('2026-11-29T10:00:00'));
  assert.ok(Object.values(s).every((v) => v === null));
});

test('zu große Datei (über 4096 Byte) wird verworfen, der Tag beginnt bei 0', () => {
  const jetzt = T('2026-11-29T10:00:00');
  const gut = { tag: '2026-11-29', wh: { pv: 5, verbrauch: 5, akku_geladen: 0, akku_entladen: 0, netz_bezug: 0, netz_eingespeist: 0 }, seit: jetzt, letzte: {}, fuell: '' };
  fs.writeFileSync(DATEI, JSON.stringify(gut));
  assert.equal(tz.erstelle({ ordner: ORDNER, jetzt }).stand(jetzt).pv_wh, 5, 'kleine Datei wird gelesen');
  gut.fuell = 'x'.repeat(4100);
  fs.writeFileSync(DATEI, JSON.stringify(gut));
  assert.ok(fs.statSync(DATEI).size > 4096);
  assert.equal(tz.erstelle({ ordner: ORDNER, jetzt }).stand(jetzt).pv_wh, null, 'große Datei: bei 0 anfangen');
});
