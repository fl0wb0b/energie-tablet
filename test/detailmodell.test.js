'use strict';
// Aufbereitung der Detailansichten (seite/detailmodell.mjs): reine Funktionen, Texte und Farben je Ansicht.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const st = vorlage('stand_detail.json');
const kopie = (o) => JSON.parse(JSON.stringify(o));
const M = () => import('../seite/detailmodell.mjs');
const GRUEN = '#69c350';
const ORANGE = '#f5a93b';

test('Speicher: lädt = grüner Bogen, Pfeil nach oben; heute geladen grün ↑, entladen orange ↓', async () => {
  const { baueDetail } = await M();
  const m = baueDetail(st, 'speicher');
  assert.equal(m.titel, 'Speicher');
  assert.equal(m.ring.farbe, GRUEN, 'Ring beim Laden grün');
  assert.equal(m.bogen.farbe, GRUEN);
  assert.equal(m.werte.haupt.zahl, '68');
  assert.deepEqual([m.werte.leistung.pfeil, m.werte.leistung.pfeilFarbe, m.werte.leistung.zahl, m.werte.leistung.name], ['↑', GRUEN, '1,9', 'lädt']);
  assert.equal(m.werte.inhalt.zahl, '30,6');
  assert.equal(m.werte.inhalt.name, 'Inhalt von 45 kWh');
  assert.deepEqual([m.werte.geladen.pfeil, m.werte.geladen.pfeilFarbe, m.werte.geladen.zahl, m.werte.geladen.name], ['↑', GRUEN, '12,4', 'heute geladen']);
  assert.deepEqual([m.werte.entladen.pfeil, m.werte.entladen.pfeilFarbe, m.werte.entladen.name], ['↓', ORANGE, 'heute entladen']);
  assert.ok(m.verlauf && m.verlauf.punkte.length > 10);
  assert.deepEqual(m.verlauf.beschriftungen.map((b) => b.name.split(' · ')[0]), ['höchster', 'tiefster']);
  // entlädt: orange, Pfeil nach unten
  const e = kopie(st); e.ringe.akku.w = 2500; e.detail.speicher.w = 2500;
  const n = baueDetail(e, 'speicher');
  assert.equal(n.ring.farbe, ORANGE); assert.equal(n.bogen.farbe, ORANGE);
  assert.deepEqual([n.werte.leistung.pfeil, n.werte.leistung.pfeilFarbe, n.werte.leistung.name], ['↓', ORANGE, 'entlädt']);
});

test('Speicher ohne Plan: kein Verlauf; seit statt heute', async () => {
  const { baueDetail } = await M();
  const o = vorlage('stand_detail_ohne_plan.json');
  o.detail.speicher.seit = new Date(o.t).setHours(14, 5, 0, 0);
  const m = baueDetail(o, 'speicher');
  assert.equal(m.verlauf, null);
  assert.equal(m.werte.geladen.name, 'seit 14:05 geladen');
});

test('Fehlende Werte: „–“ in Grau, ohne Einheit und Pfeil; Aufbau bleibt', async () => {
  const { baueDetail, ARTEN } = await M();
  const leer = { t: st.t, autos: st.autos, detail: null, ringe: {}, meldungen: ['Anzeige ohne Verbindung'] };
  for (const art of ARTEN) {
    const m = baueDetail(leer, art, 'Model 3');
    assert.ok(m, art);
    assert.equal(m.meldung, 'Anzeige ohne Verbindung');
    for (const w of Object.values(m.werte)) {
      if (w.zahl !== '–') continue;
      assert.equal(w.grau, true); assert.equal(w.einheit, ''); assert.equal(w.pfeil, '');
    }
  }
  const s = baueDetail(leer, 'speicher');
  assert.equal(s.werte.haupt.zahl, '–'); assert.equal(s.bogen, null); assert.equal(s.verlauf, null);
  assert.equal(baueDetail(leer, 'wallbox').punkte.length, 0);
});

test('Wärmepumpe: Texte, „nein“ bei Abtauen leicht und grau, alt grau', async () => {
  const { baueDetail } = await M();
  const m = baueDetail(st, 'wp');
  assert.equal(m.werte.cop.zahl, '3,8');
  assert.equal(m.werte.strom.zahl, '1,10');
  assert.equal(m.werte.waerme.zahl, '4,2');
  assert.equal(m.werte.vorlauf.zahl, '34,5'); assert.equal(m.werte.vorlauf.einheit, '°');
  assert.equal(m.werte.verdichter.zahl, '38'); assert.equal(m.werte.verdichter.einheit, 'Hz');
  assert.deepEqual([m.werte.abtauen.zahl, m.werte.abtauen.grau, m.werte.abtauen.leicht], ['nein', true, true]);
  assert.equal(m.betriebsart, 'Heizen');
  assert.ok(m.stromFliesst && m.waermeFliesst);
  const a = kopie(st); a.detail.wp.abtauen = true; a.detail.wp.alt = true;
  const n = baueDetail(a, 'wp');
  assert.deepEqual([n.werte.abtauen.zahl, n.werte.abtauen.leicht], ['ja', false]);
  assert.equal(n.werte.vorlauf.grau, true, 'alte Werte grau');
  assert.equal(n.werte.strom.grau, false, 'Strom kommt von evcc, nicht alt');
});

test('PV und Netz: Verläufe mit Achse, Beschriftungen; Netz Bezug orange ↓, Einspeisung grün ↑', async () => {
  const { baueDetail } = await M();
  const p = baueDetail(st, 'pv');
  assert.equal(p.werte.haupt.zahl, '6,2');
  assert.equal(p.werte.erwartetHeute.zahl, '18,4');
  assert.equal(p.werte.heute.name, 'heute erzeugt');
  assert.ok(p.verlauf.ymax >= Math.max(...p.verlauf.punkte.map((q) => q[1])));
  const n = baueDetail(st, 'netz');
  assert.equal(n.verlauf.stufen, true);
  assert.equal(n.verlauf.hMax, 24);
  assert.deepEqual(n.verlauf.beschriftungen.map((b) => b.name.split(' · ')[0]), ['teuerste', 'günstigste']);
  assert.deepEqual([n.werte.l1.zahl, n.werte.l1.einheit, n.werte.l3.name], ['4,1', 'A', 'L3']);
  assert.equal(n.werte.preis.zahl, '31,8');
  const b = kopie(st); b.ringe.netz.w = 2000; b.detail.netz.w = 2000;
  assert.deepEqual([baueDetail(b, 'netz').werte.haupt.pfeil, baueDetail(b, 'netz').werte.haupt.pfeilFarbe, baueDetail(b, 'netz').werte.haupt.name], ['↓', ORANGE, 'Bezug']);
  b.ringe.netz.w = -2000; b.detail.netz.w = -2000;
  assert.deepEqual([baueDetail(b, 'netz').werte.haupt.pfeil, baueDetail(b, 'netz').werte.haupt.pfeilFarbe, baueDetail(b, 'netz').werte.haupt.name], ['↑', GRUEN, 'Einspeisung']);
});

test('Wallbox und Haus', async () => {
  const { baueDetail } = await M();
  const w = baueDetail(st, 'wallbox');
  assert.deepEqual(w.punkte.map((x) => [x.name, x.zustand.text, x.zustand.puls]), [['EV Charger', 'lädt', true], ['Garage', 'frei', false]]);
  assert.equal(w.punkte[0].werte.modus.zahl, 'Sonne');
  assert.equal(w.punkte[1].werte.auto.zahl, '–');
  const h = baueDetail(st, 'haus');
  assert.equal(h.werte.haupt.zahl, '0,90');
  assert.deepEqual(h.teile.map((t) => [t.name, t.wert.zahl]), [['Wärmepumpe', '1,10'], ['Warmwasser', '0,30'], ['Wallbox', '2,30'], ['übriges Haus', '0,60']]);
  assert.equal(h.werte.gesamt.zahl, '4,30');
  assert.ok(Math.abs(h.teile.reduce((s, t) => s + t.anteil, 0) - 1) < 1e-9);
  assert.equal(h.werte.sonne.zahl, '73');
  assert.equal(h.werte.heute.name, 'heute gesamt');
});

test('Auto: angesteckt und lädt; nicht angesteckt mit altem Stand', async () => {
  const { baueDetail } = await M();
  const a = baueDetail(st, 'auto', 'Model 3');
  assert.deepEqual([a.zustand.text, a.zustand.farbe, a.zustand.puls], ['lädt', GRUEN, true]);
  assert.equal(a.werte.soc.zahl, '52');
  assert.equal(a.werte.plan.zahl, 'Mo 04:15 bis 04:30');
  assert.equal(a.werte.kmstand.zahl, '48.213');
  assert.equal(a.werte.ladungEur.zahl, '0,58');
  assert.equal(a.sonne, 0.86);
  assert.equal(a.ladungText, null);
  assert.equal(a.balken.farbe, GRUEN);
  const y = baueDetail(st, 'auto', 'Model Y');
  assert.deepEqual([y.zustand.text, y.zustand.puls], ['schläft', false]);
  assert.equal(y.ladungText, 'nicht angesteckt');
  assert.equal(y.werte.soc.grau, true, 'alter Stand grau');
  assert.equal(y.werte.ziel.zahl, '90');
  assert.equal(y.werte.plan.zahl, 'kein Plan');
  assert.equal(y.werte.stand.zahl, 'Do 22:24');
  assert.equal(y.balken.farbe, '#8e8e8e');
  assert.equal(baueDetail(st, 'auto', 'Model S'), null);
});

test('form ändert sich nur mit dem Aufbau, nicht mit den Zahlen; wunsch liest ?zeige=', async () => {
  const { baueDetail, form, wunsch } = await M();
  const a = kopie(st); a.detail.wp.vorlauf = 40;
  assert.equal(form(baueDetail(a, 'wp')), form(baueDetail(st, 'wp')));
  a.detail.wp.betriebsart = 'Abtauen';
  assert.notEqual(form(baueDetail(a, 'wp')), form(baueDetail(st, 'wp')));
  assert.deepEqual(wunsch('speicher,auto:Model 3,wall,akku,unsinn,auto:'), [{ art: 'speicher' }, { art: 'auto', arg: 'Model 3' }, { art: 'wallbox' }, { art: 'speicher' }]);
  assert.deepEqual(wunsch(null), []);
});

test('achse und marken', async () => {
  const { achse, marken } = await M();
  assert.deepEqual(achse(5.4, { min: 1 }), { ymax: 8, schritt: 2 }); // 5,4 × 1,35 = 7,3
  assert.deepEqual(achse(0, { min: 1 }), { ymax: 1, schritt: 0.5 });
  const t = new Date('2026-11-29T17:20:00').getTime();
  assert.deepEqual(marken(t, 24).map((m) => m[1]), ['18', 'Mo', '6', '12']);
});

test('Wärmepumpe: alt wechselt die Form (Pille und Fluss werden neu gebaut), Wärme bei alten Werten null', async () => {
  const { baueDetail, form } = await M();
  const a = kopie(st); a.detail.wp.alt = true;
  assert.notEqual(form(baueDetail(a, 'wp')), form(baueDetail(st, 'wp')));
});

test('Wallbox ohne Verbindung: Ladepunkte bleiben stehen (Namen vom letzten Stand), Werte „–“', async () => {
  const { baueDetail } = await M();
  const { ohneVerbindung, wartend } = await import('../seite/modell.mjs');
  for (const f of [ohneVerbindung, wartend]) {
    const w = baueDetail(f(st), 'wallbox');
    assert.deepEqual(w.punkte.map((x) => x.name), ['EV Charger', 'Garage']);
    for (const p of w.punkte) {
      assert.equal(p.zustand.text, '–');
      for (const k of ['leistung', 'auto', 'modus', 'ladung', 'heute']) assert.equal(p.werte[k].zahl, '–', k);
    }
    assert.equal(w.werte.haupt.zahl, '–');
  }
  // ohne letzten Stand mit Ladepunkten gibt es nichts zu zeigen, aber nichts wirft
  assert.deepEqual(baueDetail(ohneVerbindung(null), 'wallbox').punkte, []);
});

test('fenstermass: kleinste brauchbare Angabe je Richtung, unbrauchbare zählen nicht', async () => {
  const { fenstermass } = await M();
  // Fall am Tablet: eine Quelle meldet 1280 × 800, sichtbar sind 768 × 480
  const t = fenstermass([1280, 768, 1280, 768], [800, 480, 800, 480]);
  assert.equal(t.k, 0.6); assert.equal(t.x, 0); assert.equal(t.y, 0);
  // am PC sind alle gleich
  assert.deepEqual(fenstermass([1280, 1280], [800, 800]), { k: 1, x: 0, y: 0, b: 1280, h: 800 });
  // breiteres Fenster: mittig
  const w = fenstermass([1600], [800]);
  assert.equal(w.k, 1); assert.equal(w.x, 160); assert.equal(w.y, 0);
  // 0, NaN, null, undefined, Text und negative Werte zählen nicht; ohne Angabe die Entwurfsgröße
  const u = fenstermass([0, NaN, null, undefined, '768', -5, 640], [undefined, 400]);
  assert.equal(u.k, 0.5);
  assert.deepEqual(fenstermass([], null), { k: 1, x: 0, y: 0, b: 1280, h: 800 });
  assert.deepEqual(fenstermass([0, NaN], [0]), { k: 1, x: 0, y: 0, b: 1280, h: 800 });
});

test('Wärmepumpe ohne Warmwasser-Fühler (null): Feld entfällt, die übrigen verteilen sich; andere null zeigen „–“', async () => {
  const { baueDetail, form } = await M();
  const m = baueDetail(st, 'wp');
  assert.deepEqual(m.felder, ['vorlauf', 'ruecklauf', 'aussen', 'verdichter', 'warmwasser', 'abtauen']);
  const a = kopie(st); a.detail.wp.warmwasser = null; a.detail.wp.aussen = null;
  const n = baueDetail(a, 'wp');
  assert.deepEqual(n.felder, ['vorlauf', 'ruecklauf', 'aussen', 'verdichter', 'abtauen']);
  assert.equal(n.werte.aussen.zahl, '–');
  assert.notEqual(form(n), form(m), 'der Aufbau ändert sich, die Ansicht wird neu gebaut');
});

test('Haus: der Anteil heißt „Eigenstrom“', async () => {
  const { baueDetail } = await M();
  assert.equal(baueDetail(st, 'haus').werte.sonne.name, 'Eigenstrom');
});
