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

// Wärmepumpe mit Werten der WP-App (wie im Probebild)
const wpStand = (ueber = {}) => {
  const a = kopie(st);
  Object.assign(a.detail.wp, { w: 710, waerme_w: 2485, cop: 3.5, vorlauf: 32.5, ruecklauf: 30.2, aussen: 3.4, verdichter_hz: 24, abtauen: false, betriebsart: 'Heizen', alt: false,
    soll: 32, durchfluss: 15.94, leise: false, heizstab: false, stoerung: null, lauf_min: 127, starts_heute: 22, arbeitszahl_heute: 2.91 }, ueber);
  return a;
};

test('Wärmepumpe: Satz, Zeile, Pille und Zahlen wie im Probebild', async () => {
  const { baueDetail } = await M();
  const m = baueDetail(wpStand(), 'wp');
  assert.deepEqual([m.titel, m.zustand, m.bild, m.bewegt], ['Wärmepumpe', 'heizt', 'laeuft', true]);
  assert.deepEqual(m.satz, { wort: 'Heizt', farbe: ORANGE, rest: ' mit 24 Hz', restFarbe: '#fff' });
  assert.equal(m.zeile, 'außen 3° · Lauf seit 2 h 7 min · 22 Starts heute');
  assert.deepEqual(m.pille, { text: 'alles in Ordnung', farbe: GRUEN, puls: false });
  assert.deepEqual([m.werte.vorlauf.zahl, m.werte.vorlauf.einheit, m.soll], ['32,5', '°', 'Soll 32°']);
  assert.deepEqual([m.werte.cop.zahl, m.werte.waerme.zahl, m.werte.waerme.einheit], ['3,5', '2,5', 'kW']);
  assert.deepEqual([m.werte.ruecklauf.zahl, m.durchfluss], ['30,2', '15,9 l/min']);
  assert.deepEqual([m.werte.strom.zahl, m.werte.strom.einheit], ['0,71', 'kW']);
  assert.deepEqual(m.heizstab, { text: 'Heizstab aus', an: false });
  assert.deepEqual(m.felder, ['arbeitszahlHeute', 'verdichter', 'spreizung', 'leise', 'abtauen']);
  assert.deepEqual(m.felder.map((k) => m.werte[k].zahl), ['2,9', '24', '2,3', 'aus', 'nein']);
  assert.deepEqual(m.felder.map((k) => m.werte[k].name), ['Arbeitszahl heute', 'Verdichter', 'Spreizung', 'Leisebetrieb', 'Abtauen']);
  // „aus“ und „nein“ leicht und grau wie heute „Abtauen nein“; „an“ und „ja“ kräftig
  for (const k of ['leise', 'abtauen']) assert.deepEqual([m.werte[k].grau, m.werte[k].leicht], [true, true], k);
  const an = baueDetail(wpStand({ leise: true, heizstab: true, soll: 32.5, lauf_min: 45, starts_heute: 1 }), 'wp');
  assert.deepEqual([an.werte.leise.zahl, an.werte.leise.leicht, an.werte.leise.grau], ['an', false, false]);
  assert.deepEqual(an.heizstab, { text: 'Heizstab an', an: true });
  assert.equal(an.soll, 'Soll 32,5°');
  assert.equal(an.zeile, 'außen 3° · Lauf seit 45 min · 1 Start heute');
});

test('Wärmepumpe: Zustand → Satz, Bild und Bewegung', async () => {
  const { baueDetail, WP_BLAU } = await M();
  const fall = (ueber) => { const m = baueDetail(wpStand(ueber), 'wp'); return [m.zustand, m.satz.wort + m.satz.rest, m.satz.farbe, m.bild, m.bewegt]; };
  assert.deepEqual(fall({}), ['heizt', 'Heizt mit 24 Hz', ORANGE, 'laeuft', true]);
  assert.deepEqual(fall({ betriebsart: 'Kühlen', verdichter_hz: 31 }), ['kuehlt', 'Kühlt mit 31 Hz', WP_BLAU, 'laeuft', true]);
  assert.deepEqual(fall({ betriebsart: 'Warmwasser', verdichter_hz: 45 }), ['warmwasser', 'Bereitet Warmwasser', ORANGE, 'laeuft', true]);
  assert.deepEqual(fall({ betriebsart: 'Abtauen', abtauen: true }), ['abtauen', 'Taut ab', WP_BLAU, 'laeuft', false]);
  assert.deepEqual(fall({ betriebsart: 'Bereit', verdichter_hz: 0 }), ['steht', 'Steht', '#fff', 'steht', false]);
  assert.deepEqual(fall({ betriebsart: 'Aus', verdichter_hz: 0 }), ['aus', 'Ausgeschaltet', '#8e8e8e', 'steht', false]);
  assert.deepEqual(fall({ betriebsart: null, verdichter_hz: null }), ['unbekannt', '–', '#8e8e8e', 'steht', false]);
  // Heizen ohne Frequenz: nur das Wort, keine Bewegung
  assert.deepEqual(fall({ verdichter_hz: null }), ['heizt', 'Heizt', ORANGE, 'laeuft', false]);
  // alte Werte: Satz ganz grau, stehendes Bild, keine Bewegung, Werte grau; Strom kommt von evcc und bleibt weiß
  const a = baueDetail(wpStand({ alt: true }), 'wp');
  assert.deepEqual([a.satz.farbe, a.satz.restFarbe, a.bild, a.bewegt], ['#8e8e8e', '#8e8e8e', 'steht', false]);
  assert.equal(a.werte.vorlauf.grau, true); assert.equal(a.werte.verdichter.grau, true);
  assert.equal(a.werte.strom.grau, false);
  assert.ok(!a.zeile.includes('Lauf seit'), 'alt: keine Laufzeit');
  // Steht: Arbeitszahl jetzt „–“, Laufzeit entfällt
  const b = baueDetail(wpStand({ betriebsart: 'Bereit', verdichter_hz: 0, waerme_w: null }), 'wp');
  assert.equal(b.werte.cop.zahl, '–'); assert.equal(b.werte.waerme.zahl, '–');
  assert.equal(b.zeile, 'außen 3° · 22 Starts heute');
});

test('Wärmepumpe: Pille nur mit Daten der WP-App; Störung orange mit ihrem Text', async () => {
  const { baueDetail } = await M();
  const ohne = baueDetail(st, 'wp'); // Vorlage ohne Felder der WP-App
  assert.equal(ohne.pille, null);
  const nullen = baueDetail(wpStand({ soll: null, durchfluss: null, leise: null, heizstab: null, stoerung: null, lauf_min: null, starts_heute: null, arbeitszahl_heute: null }), 'wp');
  assert.equal(nullen.pille, null);
  assert.deepEqual([nullen.soll, nullen.durchfluss, nullen.heizstab.text], ['Soll –', '– l/min', 'Heizstab –']);
  assert.equal(nullen.werte.arbeitszahlHeute.zahl, '–');
  assert.equal(nullen.zeile, 'außen 3°');
  const s = baueDetail(wpStand({ stoerung: 'Störung H23' }), 'wp');
  assert.deepEqual(s.pille, { text: 'Störung H23', farbe: ORANGE, puls: false });
  assert.equal(s.zustand, 'heizt', 'der Rest der Ansicht bleibt');
});

test('Wärmepumpe: fehlende Werte „–“ in Grau, der Aufbau bleibt gleich', async () => {
  const { baueDetail, form } = await M();
  const leer = baueDetail({ t: st.t, detail: null, ringe: {}, meldungen: [] }, 'wp');
  assert.deepEqual(leer.felder, ['arbeitszahlHeute', 'verdichter', 'spreizung', 'leise', 'abtauen']);
  for (const k of ['vorlauf', 'ruecklauf', 'cop', 'waerme', 'strom', ...leer.felder]) {
    assert.deepEqual([leer.werte[k].zahl, leer.werte[k].grau, leer.werte[k].einheit], ['–', true, ''], k);
  }
  assert.deepEqual([leer.satz.wort, leer.zeile, leer.pille, leer.bild, leer.bewegt], ['–', '', null, 'steht', false]);
  // form: Zahlen ändern sie nicht, Zustand, Pille, Heizstab und Bewegung schon
  const f0 = form(baueDetail(wpStand(), 'wp'));
  assert.equal(form(baueDetail(wpStand({ vorlauf: 40, verdichter_hz: 50, soll: 35, starts_heute: 30 }), 'wp')), f0);
  for (const u of [{ betriebsart: 'Abtauen' }, { stoerung: 'Störung H23' }, { heizstab: true }, { verdichter_hz: 0 }, { alt: true }, { soll: null, durchfluss: null, leise: null, heizstab: null, lauf_min: null, starts_heute: null, arbeitszahl_heute: null }]) {
    assert.notEqual(form(baueDetail(wpStand(u), 'wp')), f0, JSON.stringify(u));
  }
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

test('Haus: der Anteil heißt „Eigenstrom“', async () => {
  const { baueDetail } = await M();
  assert.equal(baueDetail(st, 'haus').werte.sonne.name, 'Eigenstrom');
});

// ---------- Zellspannungen im Speicher
test('Speicher mit Zellspannungen: min/max mit drei Stellen in V, Abstand in mV, gesamt mit einer Stelle; alt grau', async () => {
  const { baueDetail, form } = await M();
  const a = kopie(st);
  Object.assign(a.detail.speicher, { zelle_min_v: 3.312, zelle_max_v: 3.341, spannung_v: 53.14, zellen_alt: false });
  const m = baueDetail(a, 'speicher');
  assert.equal(m.zellen, true);
  const w = m.werte;
  assert.deepEqual([w.zelleMin.zahl, w.zelleMin.einheit, w.zelleMin.name], ['3,312', 'V', 'Zelle min']);
  assert.deepEqual([w.zelleMax.zahl, w.zelleMax.einheit, w.zelleMax.name], ['3,341', 'V', 'Zelle max']);
  assert.deepEqual([w.abstand.zahl, w.abstand.einheit, w.abstand.name], ['29', 'mV', 'Abstand']);
  assert.deepEqual([w.spannung.zahl, w.spannung.einheit, w.spannung.name], ['53,1', 'V', 'Spannung']);
  assert.ok(['zelleMin', 'zelleMax', 'abstand', 'spannung'].every((k) => w[k].grau === false));
  // alt: grau, Zahlen bleiben
  a.detail.speicher.zellen_alt = true;
  const g = baueDetail(a, 'speicher');
  assert.ok(['zelleMin', 'zelleMax', 'abstand', 'spannung'].every((k) => g.werte[k].grau === true));
  assert.equal(g.werte.zelleMin.zahl, '3,312');
  assert.equal(form(g), form(m), 'alt ändert nur die Farbe, nicht den Aufbau');
  // ein Wert fehlt: Strich, Abstand fehlt mit
  a.detail.speicher.zellen_alt = false; a.detail.speicher.zelle_max_v = null;
  const f = baueDetail(a, 'speicher');
  assert.equal(f.werte.zelleMax.zahl, '–'); assert.equal(f.werte.abstand.zahl, '–'); assert.equal(f.werte.zelleMin.zahl, '3,312');
  assert.equal(f.zellen, true, 'konfiguriert, aber ohne Wert: Aufbau mit Zellen bleibt');
  // ohne venus (zellen_alt null): Ansicht wie bisher
  const ohne = kopie(st);
  Object.assign(ohne.detail.speicher, { zelle_min_v: null, zelle_max_v: null, spannung_v: null, zellen_alt: null });
  const o = baueDetail(ohne, 'speicher');
  assert.equal(o.zellen, false);
  assert.ok(!('zelleMin' in o.werte));
  assert.notEqual(form(o), form(m), 'mit und ohne Zellen ist ein anderer Aufbau');
});

// ---------- Wetter
const STD = 3600e3;
function mitWetter(ueber = {}) {
  const a = kopie(st);
  const verlauf = [];
  for (let h = 0; h <= 96; h += 0.25) verlauf.push([h, Math.round((2 + 5 * Math.sin(((h - 6) / 24) * 2 * Math.PI)) * 10) / 10]);
  const iH = verlauf.reduce((b, p, i) => (p[1] > verlauf[b][1] ? i : b), 0);
  const iT = verlauf.reduce((b, p, i) => (p[1] < verlauf[b][1] ? i : b), 0);
  const tag = (n) => { const d = new Date(a.t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
  a.detail.wetter = {
    temp: 0.7, wolken: 55, rh: 81, wind: 3.4, taupunkt: -2.3, alt: false, tag: true,
    verlauf, hoch: { h: verlauf[iH][0], c: verlauf[iH][1] }, tief: { h: verlauf[iT][0], c: verlauf[iT][1] },
    tage: [0, 1, 2, 3].map((n) => ({ beginn: tag(n), min_c: -3.4 + n, max_c: 6.6 + n, sonne_wh: n < 3 ? [18400, 9200, 4100][n] : null })),
    ...ueber,
  };
  return a;
}

test('Wetter jetzt: Temperatur groß mit Wort und Symbol wie im Kopf, Luftfeuchte, Wind, Taupunkt, Bewölkung; alt grau', async () => {
  const { baueDetail, ARTEN } = await M();
  assert.ok(ARTEN.includes('wetter'));
  assert.equal(ARTEN.length, 9, 'mit optimizer');
  const m = baueDetail(mitWetter(), 'wetter');
  assert.equal(m.art, 'wetter'); assert.equal(m.titel, 'Wetter');
  assert.deepEqual(m.himmel, { art: 'wolkig', tag: true });
  const w = m.werte;
  assert.deepEqual([w.haupt.zahl, w.haupt.einheit, w.haupt.name], ['0,7', '°', 'wolkig']);
  assert.deepEqual([w.rh.zahl, w.rh.einheit, w.rh.name], ['81', '%', 'Luftfeuchte']);
  assert.deepEqual([w.wind.zahl, w.wind.einheit, w.wind.name], ['3,4', 'm/s', 'Wind']);
  assert.deepEqual([w.taupunkt.zahl, w.taupunkt.einheit, w.taupunkt.name], ['-2,3', '°', 'Taupunkt']);
  assert.deepEqual([w.wolken.zahl, w.wolken.einheit, w.wolken.name], ['55', '%', 'Bewölkung']);
  assert.ok(['haupt', 'rh', 'wind', 'taupunkt', 'wolken'].every((k) => w[k].grau === false));
  const gs = mitWetter({ alt: true, tag: false, wolken: 90 }); delete gs.wetter;
  const g = baueDetail(gs, 'wetter');
  // Tag/Nacht wie im Kopf: stand.wetter.tag geht vor
  const kopfNacht = mitWetter({ tag: true }); kopfNacht.wetter = { ...kopfNacht.wetter, tag: false };
  assert.equal(baueDetail(kopfNacht, 'wetter').himmel.tag, false);
  assert.ok(['haupt', 'rh', 'wind', 'taupunkt', 'wolken'].every((k) => g.werte[k].grau === true));
  assert.deepEqual(g.himmel, { art: 'bedeckt', tag: false });
  assert.equal(g.alt, true);
  const k = baueDetail(mitWetter({ wolken: 5 }), 'wetter');
  assert.equal(k.werte.haupt.name, 'klar');
  // ohne Bewölkung kein Wort, Symbol unbekannt
  const n = baueDetail(mitWetter({ wolken: null }), 'wetter');
  assert.equal(n.himmel.art, null); assert.equal(n.werte.haupt.name, ''); assert.equal(n.werte.wolken.zahl, '–');
});

test('Wetter Verlauf: von jetzt bis zum Ende, Achse mit Luft über dem höchsten Wert, Tage auf der Achse, höchste/tiefste', async () => {
  const { baueDetail } = await M();
  const a = mitWetter();
  const m = baueDetail(a, 'wetter');
  const v = m.verlauf;
  assert.ok(v);
  assert.equal(v.hMax, 96);
  assert.equal(v.titel, 'Temperatur · nächste 4 Tage');
  assert.ok(v.ymin <= -3 && v.ymax >= 7);
  assert.ok((v.ymax - 7) / (v.ymax - v.ymin) >= 0.25, 'Platz für die Beschriftung über dem höchsten Wert');
  assert.equal(v.achse(-5), '-5°');
  // Mitternacht als Linie ohne Text, Wochentag mittig im Tag ohne Linie
  const linien = v.marken.filter((x) => x[2] !== false);
  const texte = v.marken.filter((x) => x[1] !== '');
  assert.ok(linien.every((x) => x[1] === ''));
  for (const [h] of linien) assert.equal(new Date(Math.round((a.t + h * STD) / 60000) * 60000).getHours(), 0);
  assert.ok(texte.every((x) => x[2] === false && /^(So|Mo|Di|Mi|Do|Fr|Sa)$/.test(x[1])));
  assert.ok(texte.length >= 4);
  assert.deepEqual(v.beschriftungen.map((b) => b.name.split(' · ')[0]), ['höchste', 'tiefste']);
  assert.equal(v.beschriftungen[0].einheit, '°');
  assert.match(v.beschriftungen[0].name, /^höchste · (So|Mo|Di|Mi|Do|Fr|Sa)? ?\d\d:\d\d$/);
});

test('Wetter je Tag: Wochentag, tiefste und höchste ganz, Sonnenertrag in kWh; ohne Wert Strich', async () => {
  const { baueDetail } = await M();
  const a = mitWetter();
  const m = baueDetail(a, 'wetter');
  assert.equal(m.tage.length, 4);
  const NAMEN = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  m.tage.forEach((t, i) => assert.equal(t.name, NAMEN[new Date(a.detail.wetter.tage[i].beginn).getDay()]));
  assert.deepEqual(m.tage.map((t) => t.zusatz), ['heute', 'morgen', '', '']);
  assert.deepEqual(m.tage.map((t) => [t.werte.max.zahl, t.werte.min.zahl]), [['7', '-3'], ['8', '-2'], ['9', '-1'], ['10', '0']]);
  assert.deepEqual(m.tage.map((t) => t.werte.sonne.zahl), ['18,4', '9,2', '4,1', '–']);
  assert.equal(m.tage[0].werte.sonne.einheit, 'kWh');
  assert.equal(m.tage[3].werte.sonne.grau, true);
  // −0,4 wird 0, nicht „-0“
  const b = baueDetail(mitWetter({ tage: [{ beginn: a.t, min_c: -0.4, max_c: null, sonne_wh: null }] }), 'wetter');
  assert.equal(b.tage[0].werte.min.zahl, '0'); assert.equal(b.tage[0].werte.max.zahl, '–');
});

test('Wetter ohne evcc: kein Verlauf, keine Tage (ruhige Fassung); ohne detail nichts wirft', async () => {
  const { baueDetail, form } = await M();
  const o = baueDetail(mitWetter({ verlauf: null, hoch: null, tief: null, tage: [] }), 'wetter');
  assert.equal(o.verlauf, null);
  assert.deepEqual(o.tage, []);
  assert.equal(o.werte.haupt.zahl, '0,7');
  const m = baueDetail(mitWetter(), 'wetter');
  assert.notEqual(form(o), form(m));
  assert.equal(form(baueDetail(mitWetter({ temp: 3 }), 'wetter')), form(m), 'andere Zahl: gleicher Aufbau');
  const leer = baueDetail({ t: st.t, detail: null, meldungen: [] }, 'wetter');
  assert.equal(leer.verlauf, null); assert.equal(leer.werte.haupt.zahl, '–'); assert.deepEqual(leer.tage, []);
});

test('achseTemp: 1-2-5-Schritte, höchstens fünf Abschnitte, Luft über dem höchsten Wert, auch bei Frost und flachem Verlauf', async () => {
  const { achseTemp } = await M();
  for (const [tief, hoch] of [[-3, 5], [-15.2, -8.1], [0, 0.4], [12, 31], [-0.5, 0.5], [3.3, 3.3]]) {
    const a = achseTemp(tief, hoch);
    assert.ok([1, 2, 5, 10].includes(a.schritt), JSON.stringify(a));
    assert.ok(a.ymin <= tief && a.ymax >= hoch, JSON.stringify([tief, hoch, a]));
    assert.ok((a.ymax - a.ymin) / a.schritt <= 5 + 1e-9, JSON.stringify(a));
    assert.ok(Math.abs(a.ymin / a.schritt - Math.round(a.ymin / a.schritt)) < 1e-9);
    assert.ok((a.ymax - hoch) / (a.ymax - a.ymin) >= 0.25, `Luft oben ${JSON.stringify([tief, hoch, a])}`);
  }
});

// ---------- Nachbesserung aus der Gegenlesung des Zweigs wetter: Achse und Marken nach fester Höchstzahl von Schritten
test('achseTemp, tagMarken, marken: absurde Werte laufen nach einer festen Höchstzahl von Schritten aus', async () => {
  const { achseTemp, tagMarken, marken, MAX_SCHRITTE } = await M();
  assert.equal(MAX_SCHRITTE, 200);
  for (const [tief, hoch] of [[-1e12, 1e12], [0, 1e300], [-Infinity, Infinity], [NaN, 5]]) {
    const a = achseTemp(tief, hoch);
    assert.ok(Number.isFinite(a.ymin) && Number.isFinite(a.ymax) && a.schritt > 0, JSON.stringify(a));
    assert.ok((a.ymax - a.ymin) / a.schritt <= MAX_SCHRITTE, JSON.stringify([tief, hoch, a]));
  }
  const t0 = Date.now();
  const tm = tagMarken(st.t, 1e9);
  const m = marken(st.t, 1e9);
  assert.ok(Date.now() - t0 < 1000, 'schnell');
  assert.ok(tm.length <= 2 * MAX_SCHRITTE && m.length <= MAX_SCHRITTE, `${tm.length} / ${m.length}`);
});

test('Wetter-Ansicht mit absurdem Verlauf (sehr lang, weites Ende, riesige Werte): Modell bleibt begrenzt, kein RangeError', async () => {
  const { baueDetail, MAX_SCHRITTE } = await M();
  const s = kopie(st);
  const lang = [];
  for (let i = 0; i < 200000; i++) lang.push([i * 0.01, i % 2 ? 1e9 : -1e9]);
  lang.push([1e12, 3]);
  s.detail.wetter.verlauf = lang;
  const m = baueDetail(s, 'wetter');
  assert.ok(m && m.verlauf);
  assert.ok((m.verlauf.ymax - m.verlauf.ymin) / m.verlauf.schritt <= MAX_SCHRITTE);
  assert.ok(m.verlauf.marken.length <= 2 * MAX_SCHRITTE);
});

test('Seite: das Gitter des Verlaufs bricht nach MAX_SCHRITTE ab', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'seite', 'detail.mjs'), 'utf8');
  assert.match(js, /for \(let x = y0, n = 0; x <= v\.ymax \+ 1e-9 && n < MAX_SCHRITTE; x \+= v\.schritt, n\+\+\)/);
});

test('wunsch kennt wetter; Tippfläche des Wetters im Kopf: mindestens 80 px hoch, so breit wie Symbol, Temperatur und Wort', async () => {
  const { wunsch, tippflaeche } = await M();
  assert.deepEqual(wunsch('wetter'), [{ art: 'wetter' }]);
  const f = tippflaeche({ x: 826, y: 24, width: 170, height: 36 });
  assert.ok(f.y1 - f.y0 >= 80);
  assert.ok(f.x0 <= 826 && f.x1 >= 996);
  assert.ok(f.y0 >= 0 && f.y1 <= 86, 'nur im Kopf');
  assert.equal(tippflaeche(null), null);
  assert.equal(tippflaeche({ x: 0, y: 0, width: 0, height: 0 }), null, 'kein Wetter im Kopf: keine Fläche');
});

// ---------- Wetterdienst: Farbe und Niederschlag
const BLAU = '#4a90d9';
function mitDienst(ueber = {}, regenJeStunde = (h) => (h >= 20 && h < 26 ? [0.8, 60] : [0, 5])) {
  const a = mitWetter();
  const w = a.detail.wetter;
  const tag = (n) => { const d = new Date(a.t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
  w.verlauf = [];
  for (let h = 0; h <= 160; h++) w.verlauf.push([h, Math.round((4 + 8 * Math.sin(h / 12)) * 10) / 10]);
  w.regen = [];
  for (let h = 0; h < 160; h++) { const [mm, p] = regenJeStunde(h); w.regen.push([h, h + 1, mm, p, false]); }
  w.tage = [0, 1, 2, 3, 4, 5, 6].map((n) => ({ beginn: tag(n), min_c: -2 + n, max_c: 4 + 3 * n, sonne_wh: n < 3 ? [18400, 9200, 4100][n] : null,
    code: [61, 1, 80, 3, 45, 71, 95][n], mm: [3.34, 0, 7.8, 0, 0, 2, 1][n], p: [49, 5, 55, 10, 0, 80, 40][n], schnee_cm: n === 5 ? 3 : 0, auf: null, unter: null }));
  Object.assign(w, { quelle: 'wetterdienst', code: 61, regen_heute: { mm: 3.34, p: 49 }, vorhersage_alt: false }, ueber);
  a.wetter = { ...a.wetter, code: 61 };
  return a;
}

test('Wetterdienst: Wort und Symbol nach WMO-Code, Ring in der Farbe der Temperatur, „Regen heute“', async () => {
  const { baueDetail } = await M();
  const m = baueDetail(mitDienst(), 'wetter');
  assert.deepEqual(m.himmel.art, 'regen');
  assert.equal(m.werte.haupt.name, 'Regen');
  const { tempFarbe } = await import('../seite/modell.mjs');
  assert.equal(m.ringFarbe, tempFarbe(0.7));
  assert.deepEqual([m.werte.regen.zahl, m.werte.regen.einheit, m.werte.regen.name], ['3,3', 'mm', 'Regen heute · 49 %']);
  // alt: Ring grau, ohne Dienst kein Regen-Wert
  assert.equal(baueDetail(mitDienst({ alt: true }), 'wetter').ringFarbe, '#3a3a3a');
  const ohne = baueDetail(mitWetter(), 'wetter');
  assert.equal(ohne.werte.regen.zahl, '–');
  assert.equal(ohne.ringFarbe, tempFarbe(0.7));
});

test('Wetterdienst: Kurve farbig nach Wert, tiefste Beschriftung blau, höchste in ihrer Farbe; Niederschlag als Balken', async () => {
  const { baueDetail } = await M();
  const { tempFarbe } = await import('../seite/modell.mjs');
  const m = baueDetail(mitDienst(), 'wetter');
  const v = m.verlauf;
  assert.equal(v.farbig, true);
  const [hoch, tief] = v.beschriftungen;
  assert.equal(tief.farbe, BLAU);
  assert.equal(hoch.farbe, tempFarbe(Number(hoch.zahl.replace(',', '.'))));
  assert.equal(v.titel, 'Temperatur und Niederschlag · nächste 7 Tage');
  // Balken: Höhe nach mm (mindestens bis 2 mm), Deckkraft nach Wahrscheinlichkeit, Blau, Schnee weiß
  const b = v.balken;
  assert.equal(b.ymax, 2);
  assert.equal(b.leer, false);
  const nass = b.liste.find((x) => x.mm > 0);
  assert.deepEqual([nass.von, nass.bis, nass.anteil, nass.farbe], [20, 21, 0.4, BLAU]);
  assert.ok(Math.abs(nass.deckkraft - (0.25 + 0.75 * 0.6)) < 1e-9);
  // größter Wert über 2 mm bestimmt die Höhe
  const viel = baueDetail(mitDienst({}, (h) => (h === 3 ? [5.5, 90] : [0, 0])), 'wetter').verlauf.balken;
  assert.equal(viel.ymax, 5.5);
  assert.equal(viel.liste.filter((x) => x.mm > 0).length, 1);
  // Schnee weiß
  const s = mitDienst();
  s.detail.wetter.regen[20][4] = true;
  assert.equal(baueDetail(s, 'wetter').verlauf.balken.liste.find((x) => x.von === 20).farbe, '#fff');
  // trocken: „kein Niederschlag erwartet“
  const trocken = baueDetail(mitDienst({}, () => [0, 3]), 'wetter').verlauf.balken;
  assert.equal(trocken.leer, true);
  assert.equal(trocken.text, 'kein Niederschlag erwartet');
  // ohne Dienst: farbige Kurve, keine Balken
  const ohne = baueDetail(mitWetter(), 'wetter').verlauf;
  assert.equal(ohne.farbig, true);
  assert.equal(ohne.balken, null);
  // Vorhersage alt: Kurve grau
  assert.equal(baueDetail(mitDienst({ vorhersage_alt: true }), 'wetter').verlauf.farbig, false);
});

test('Wetterdienst je Tag: sieben Spalten mit Symbol, höchste in ihrer Farbe, tiefste blau, Niederschlag oder „trocken“, Sonne gelb', async () => {
  const { baueDetail } = await M();
  const { tempFarbe } = await import('../seite/modell.mjs');
  const m = baueDetail(mitDienst(), 'wetter');
  assert.equal(m.tage.length, 7);
  assert.deepEqual(m.tage.map((t) => t.art), ['regen', 'heiter', 'schauer', 'bedeckt', 'nebel', 'schnee', 'gewitter']);
  assert.deepEqual(m.tage.map((t) => t.zusatz), ['heute', 'morgen', '', '', '', '', '']);
  const t0 = m.tage[0];
  assert.equal(t0.farbeMax, tempFarbe(4));
  assert.equal(t0.farbeMin, BLAU);
  assert.deepEqual([t0.regen.text, t0.regen.farbe], ['3,3 mm · 49 %', BLAU]);
  assert.deepEqual([m.tage[1].regen.text, m.tage[1].regen.farbe], ['trocken', '#8e8e8e']);
  assert.deepEqual([t0.werte.sonne.zahl, t0.sonneFarbe], ['18,4', '#e8c53a']);
  assert.equal(m.tage[4].werte.sonne.zahl, '–');
  // ohne Dienst: kein Symbol, kein Niederschlag
  const ohne = baueDetail(mitWetter(), 'wetter');
  assert.ok(ohne.tage.every((t) => t.art === null && t.regen === null));
  // Aufbau ändert sich mit der Zahl der Tage und den Symbolen
  const { form } = await M();
  const anders = mitDienst(); anders.detail.wetter.tage[3].code = 0;
  assert.notEqual(form(baueDetail(anders, 'wetter')), form(m));
});

test('Speicher, PV, Netz: sehr lange Verläufe (200 000 Punkte) ohne Math.max(...) – werfen nicht', async () => {
  const { baueDetail, hoechster } = await M();
  assert.equal(hoechster([3, 9, 1]), 9);
  assert.equal(hoechster([], (x) => x), -Infinity);
  const a = kopie(st);
  const lang = Array.from({ length: 200000 }, (_, i) => [i * 0.0001, i % 100]);
  a.detail.speicher.verlauf = lang;
  a.detail.pv.verlauf = lang.map(([h, w]) => [h, w * 50]);
  a.detail.netz.preise = Array.from({ length: 200000 }, (_, i) => [i * 0.0001, i * 0.0001 + 0.0001, 20 + (i % 7)]);
  assert.equal(baueDetail(a, 'speicher').verlauf.ymax, 100);
  assert.ok(baueDetail(a, 'pv').verlauf.ymax >= 4.95);
  assert.ok(baueDetail(a, 'netz').verlauf.ymax >= 26);
});

// ---------- Optimizer
const { JETZT: OJ, H: OH, plan: oPlan, abend: oAbend } = require('./hilfen_optimizer.js');
function mitOptimizer(o) {
  const a = kopie(st);
  a.t = OJ;
  a.detail.optimizer = o === undefined ? require('../src/optimizer.js').baue(oPlan(oAbend(), { updated: OJ - 4 * 60000 }), OJ, ['Model 3']) : o;
  return a;
}

test('Optimizer: Kennzahlen mit Kosten und Erlös, Akku tiefster mit Zeit, „Als Nächstes“, Zeile mit Zeit und Strategie', async () => {
  const { baueDetail, ARTEN, wunsch } = await M();
  assert.ok(ARTEN.includes('optimizer'));
  assert.deepEqual(wunsch('optimizer'), [{ art: 'optimizer' }]);
  const m = baueDetail(mitOptimizer(), 'optimizer');
  assert.equal(m.titel, 'Optimizer');
  assert.equal(m.gueltig, true);
  const w = m.werte;
  assert.deepEqual([w.pv.zahl, w.pv.einheit, w.pv.name], ['10,0', 'kWh', 'PV erwartet']);
  assert.deepEqual([w.verbrauch.zahl, w.verbrauch.name], ['12,8', 'Verbrauch erwartet']);
  assert.deepEqual([w.bezug.zahl, w.bezug.name, w.bezug.pfeil, w.bezug.pfeilFarbe], ['21,0', 'Netzbezug · 4,19 €', '↓', ORANGE]);
  assert.deepEqual([w.einspeisung.zahl, w.einspeisung.name, w.einspeisung.pfeil, w.einspeisung.pfeilFarbe], ['4,0', 'Einspeisung · 0,32 €', '↑', GRUEN]);
  assert.deepEqual([w.akkuTief.zahl, w.akkuTief.einheit, w.akkuTief.name], ['20', '%', 'Akku tiefster · 22:00']);
  assert.deepEqual(m.naechstes.map((x) => x.zeit), ['22:00', 'Mo 01:00', 'Mo 02:00', 'Mo 10:00', 'Mo 11:00']);
  assert.equal(m.naechstes[1].satz, 'Model 3 lädt bis 02:00');
  assert.equal(m.zeile, 'berechnet 18:56 · erst laden, dann einspeisen · erst entladen, dann beziehen');
});

test('Optimizer Schaubild: PV und Verbrauch in kW, Akku und Auto in %, Netz je Schritt, Preis als Stufen, günstige Zeiten, Nacht', async () => {
  const { baueDetail } = await M();
  const v = baueDetail(mitOptimizer(), 'optimizer').schaubild;
  assert.equal(v.hMax, 18);
  assert.equal(v.pv[0][0], 0);
  assert.equal(v.pv[v.pv.length - 1][0], 18);
  assert.ok(v.pv.some((p) => p[1] === 4));
  assert.ok(v.last.every((p) => p[1] >= 0.6 && p[1] <= 0.8));
  assert.deepEqual(v.akku[0], [0, 80]);
  assert.equal(v.autos.length, 1);
  assert.equal(v.autos[0].name, 'Model 3');
  assert.match(v.autos[0].farbe, /^#[0-9a-f]{6}$/);
  assert.deepEqual(v.autos[0].punkte[0], [0, 50]);
  assert.deepEqual(v.netz[6], { von: 6, bis: 7, bezug: 11.8, einspeisung: 0 });
  assert.deepEqual(v.preis[0], [0, 1, 30]);
  assert.ok(v.kwMax >= 4 && v.netzMax >= 11.8);
  assert.deepEqual([v.preisMin, v.preisMax], [18, 30]);
  // günstig: Preise im unteren Fünftel der Spanne (18 bis 20,4 ct)
  assert.ok(v.guenstig.length >= 1);
  assert.equal(v.guenstig[0][0], 6);
  // Nacht: ohne PV von jetzt bis 09:00
  assert.deepEqual(v.nacht[0], [0, 14]);
  assert.ok(v.marken.some((x) => x[1] === 'Mo'));
});

test('Optimizer ohne Plan: ruhige Fassung mit Grund; Aufbau ändert sich nicht mit den Zahlen', async () => {
  const { baueDetail, form } = await M();
  const o = require('../src/optimizer.js');
  const k = baueDetail(mitOptimizer(o.leer('Berechnung älter als eine Stunde')), 'optimizer');
  assert.deepEqual([k.gueltig, k.grund, k.schaubild, k.naechstes], [false, 'Berechnung älter als eine Stunde', null, []]);
  const n = baueDetail(mitOptimizer(null), 'optimizer');
  assert.deepEqual([n.gueltig, n.grund], [false, 'evcc meldet kein Ergebnis']);
  const m = baueDetail(mitOptimizer(), 'optimizer');
  assert.notEqual(form(k), form(m));
  const anders = mitOptimizer(); anders.detail.optimizer.kennzahlen.pv_kwh = 3;
  assert.equal(form(baueDetail(anders, 'optimizer')), form(m), 'andere Zahl: gleicher Aufbau');
  // kaputte Reihen: kein Schaubild, kein Wurf
  const kaputt = mitOptimizer(); kaputt.detail.optimizer.reihen.h = 'x';
  assert.equal(baueDetail(kaputt, 'optimizer').gueltig, false);
});

// ---------- Autarkie in der Optimizer-Ansicht
test('Autarkie: heute groß mit Ringbogen, Monat und Jahr, erwartet laut Plan; Netz diesen Monat; auch ohne Plan', async () => {
  const { baueDetail, form } = await M();
  const a = mitOptimizer();
  Object.assign(a.detail.optimizer, { autarkie: { heute: 0.7234, monat: 0.25, jahr: 0.75, plan: 0.812 }, netz_monat: { bezug_kwh: 312.4, kosten_eur: 98.4 } });
  const m = baueDetail(a, 'optimizer');
  assert.equal(m.autarkie.anteil, 0.7234);
  const w = m.werte;
  assert.deepEqual([w.autarkieHeute.zahl, w.autarkieHeute.einheit, w.autarkieHeute.name], ['72', '%', 'Autarkie heute']);
  assert.deepEqual([w.autarkieMonat.zahl, w.autarkieMonat.name], ['25', 'Monat']);
  assert.deepEqual([w.autarkieJahr.zahl, w.autarkieJahr.name], ['75', 'Jahr']);
  assert.deepEqual([w.autarkiePlan.zahl, w.autarkiePlan.name], ['81', 'erwartet laut Plan']);
  assert.equal(m.autarkie.netz, 'Netz diesen Monat 312 kWh · 98,40 €');
  // ohne Plan: Autarkie bleibt
  const o = require('../src/optimizer.js').leer('evcc meldet kein Ergebnis');
  Object.assign(o, { autarkie: { heute: 0.5, monat: null, jahr: null, plan: null }, netz_monat: { bezug_kwh: null, kosten_eur: null } });
  const k = baueDetail(mitOptimizer(o), 'optimizer');
  assert.equal(k.gueltig, false);
  assert.equal(k.werte.autarkieHeute.zahl, '50');
  assert.equal(k.werte.autarkieMonat.zahl, '–');
  assert.equal(k.autarkie.netz, null);
  // andere Prozentzahl, gleicher Bogen: gleicher Aufbau; anderer Bogen: neu bauen
  const b = kopie(a); b.detail.optimizer.autarkie.monat = 0.3;
  assert.equal(form(baueDetail(b, 'optimizer')), form(m));
  const c = kopie(a); c.detail.optimizer.autarkie.heute = 0.4;
  assert.notEqual(form(baueDetail(c, 'optimizer')), form(m));
  // unsinnige Werte: Strich
  const d = kopie(a); d.detail.optimizer.autarkie = { heute: 3, monat: -1, jahr: 'x', plan: null };
  const md = baueDetail(d, 'optimizer');
  assert.deepEqual([md.werte.autarkieHeute.zahl, md.werte.autarkieMonat.zahl, md.werte.autarkieJahr.zahl, md.autarkie.anteil], ['–', '–', '–', null]);
});

// ---------- Wort im Ring (seite/ringtext.mjs)
test('Wetter: „gefrierender Regen“ im kleinen Ring in zwei Zeilen, Gruppe rückt hoch; kurze Wörter bleiben unverändert', async () => {
  const { baueDetail } = await M();
  const mit = (code) => { const s = kopie(vorlage('stand_wd.json')); s.wetter.code = code; s.detail.wetter.code = code; return baueDetail(s, 'wetter'); };
  const eis = mit(56);
  assert.equal(eis.werte.haupt.name, 'gefrierender Regen');
  assert.deepEqual(eis.wortRing.zeilen, ['gefrierender', 'Regen']);
  assert.ok(eis.wortRing.hoch > 0 && eis.wortRing.schriftPx >= 14);
  const regen = mit(61);
  assert.deepEqual(regen.wortRing.zeilen, ['Regen']);
  assert.equal(regen.wortRing.hoch, 0);
  assert.equal(regen.wortRing.schriftPx, 20);
});

test('Wetter ohne Verlauf (großer Ring): „gefrierender Regen“ passt einzeilig', async () => {
  const { baueDetail } = await M();
  const s = kopie(vorlage('stand_wd.json')); s.wetter.code = 56; s.detail.wetter.code = 56;
  delete s.detail.wetter.verlauf;
  const m = baueDetail(s, 'wetter');
  assert.equal(m.verlauf, null);
  assert.equal(m.wortRing.zeilen.length, 1);
  assert.equal(m.wortRing.hoch, 0);
});

test('Form ändert sich, wenn sich Zeilen oder Größe des Worts im Ring ändern (dann baut die Ansicht neu)', async () => {
  const { baueDetail, form } = await M();
  const f = (code) => { const s = kopie(vorlage('stand_wd.json')); s.wetter.code = code; s.detail.wetter.code = code; return form(baueDetail(s, 'wetter')); };
  assert.notEqual(f(56), f(61));
  assert.equal(f(61), f(63), 'gleiches Wort, gleiche Form');
});

test('Netz: Wort im Ring mit Zeilen (Bezug, Einspeisung, ruht) innerhalb des Rings', async () => {
  const { baueDetail } = await M();
  for (const w of [3000, -3000, 0]) {
    const s = kopie(st); s.detail.netz.w = w; s.ringe.netz.w = w;
    const m = baueDetail(s, 'netz');
    assert.equal(m.wortRing.zeilen.length, 1);
    assert.equal(m.wortRing.zeilen[0], m.werte.haupt.name);
  }
});

// ---------- Überschrift und Marken des Verlaufs (Zweig klein2): die Marke des höchsten Werts darf die Überschrift nie berühren
test('Verlauf: Überschrift in eigener Zeile, Marken beginnen darunter; Rahmen der Marken', async () => {
  const { VERLAUF_KOPF, markenRahmen } = await M();
  assert.equal(VERLAUF_KOPF.oben, VERLAUF_KOPF.y + VERLAUF_KOPF.h + VERLAUF_KOPF.luft);
  assert.ok(VERLAUF_KOPF.luft >= 8, 'sichtbare Luft zwischen Überschrift und Marke');
  // Speicher/Sonne/Strompreis (Y = 160) und Wetter: nie höher als unter der Überschrift
  for (const Y of [146, 160, 190, 260]) assert.equal(markenRahmen({ X: 440, Y, W: 782, H: 186 }).y0, VERLAUF_KOPF.oben, `Y ${Y}: genau unter der Überschrift, nie darin (Y − 38 läge bei Y < 176 in ihr)`);
});

test('Wetter-Verlauf: höchste und tiefste Marke berühren die Überschrift nie, gleich wo der höchste Wert liegt (links, Mitte, rechts, beide dicht beisammen)', async () => {
  const { VERLAUF_KOPF, markenRahmen, markenPlatz, achseTemp } = await M();
  const quelle = fs.readFileSync(path.join(__dirname, '..', 'seite', 'detail.mjs'), 'utf8');
  const m = quelle.match(/const WV = \{ X: (\d+), Y: (\d+), W: (\d+), H: (\d+), unten: (\d+) \};/);
  assert.ok(m, 'WV in detail.mjs');
  const [X, Y, W, H, unten] = m.slice(1).map(Number);
  const titel = { x0: X - 72, x1: X + W, y0: VERLAUF_KOPF.y, y1: VERLAUF_KOPF.y + VERLAUF_KOPF.h }; // ganze Zeile, gleich wie lang der Text ist
  const rahmen = markenRahmen({ X, Y, W, H, unten });
  const belegt0 = [{ x0: X, x1: X + W, y0: Y + H + 14, y1: Y + H + unten + 40 }]; // Tageszeile unter dem Verlauf
  const hMax = 149.6; const N = 151;
  const schneidet = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  let faelle = 0; let notfaelle = 0;
  for (const spanne of [2, 5, 10, 18, 30]) {
    for (const ph of [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
      for (const tiefRel of [1, 0, 0.5, ph + 0.04, ph - 0.04]) { // tiefster Wert: rechts, links, Mitte, dicht neben dem höchsten
        const t = (i) => (i / (N - 1));
        const tief = Math.max(0, Math.min(1, tiefRel));
        // Verlauf: höchster Wert bei ph, tiefster bei tief (zwei Spitzen, dazwischen sanft)
        const werte = Array.from({ length: N }, (_, i) => {
          const hoch = Math.exp(-(((t(i) - ph) / 0.12) ** 2));
          const tf = Math.exp(-(((t(i) - tief) / 0.12) ** 2));
          return -3 + spanne * (0.5 + 0.5 * (hoch - tf) / (hoch + tf + 1e-9) * Math.max(hoch, tf)) + 0.4 * Math.sin(i / 3);
        });
        const punkte = werte.map((y, i) => [(i / (N - 1)) * hMax, Math.round(y * 10) / 10]);
        let iH = 0; let iT = 0;
        punkte.forEach((q, i) => { if (q[1] > punkte[iH][1]) iH = i; if (q[1] < punkte[iT][1]) iT = i; });
        const { ymin, ymax } = achseTemp(punkte[iT][1], punkte[iH][1]);
        const xz = (h) => X + (h / hMax) * W;
        const yz = (v) => Y + H - ((v - ymin) / (ymax - ymin)) * H;
        const pb = punkte.map((q) => [xz(q[0]), yz(q[1])]);
        const kurve = [];
        for (let i = 1; i < pb.length; i++) {
          const [ax, ay] = pb[i - 1]; const [bx, by] = pb[i];
          const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
          for (let k = 0; k <= n; k++) kurve.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
        }
        const belegt = belegt0.slice();
        const lagen = iH === iT ? [iH] : [iH, iT];
        for (const i of lagen) {
          const r = markenPlatz({ w: 176, hh: 76, px: pb[i][0], py: pb[i][1], kurve, belegt, rahmen });
          const wo = `Spanne ${spanne}, höchster bei ${ph}, tiefster bei ${tiefRel}, Marke ${i === iH ? 'höchste' : 'tiefste'}`;
          if (r.notfall) notfaelle++;
          assert.ok(!schneidet(r.box, titel), `Marke berührt die Überschrift: ${wo} ${JSON.stringify(r.box)}`);
          assert.ok(r.box.y0 >= VERLAUF_KOPF.oben, `unter der Überschriftszeile: ${wo}`);
          assert.ok(r.box.x0 >= rahmen.x0 && r.box.x1 <= rahmen.x1, `im Rahmen: ${wo}`);
          if (!r.notfall) assert.ok(!kurve.some(([x, y]) => x > r.box.x0 && x < r.box.x1 && y > r.box.y0 && y < r.box.y1), `Kurve läuft nicht durch die Marke: ${wo}`);
          assert.ok(!belegt.some((q) => schneidet(q, r.box)), `Marken überdecken sich nicht: ${wo}`);
          belegt.push(r.box);
          faelle++;
        }
      }
    }
  }
  assert.ok(faelle > 300);
  assert.ok(notfaelle < faelle / 10, `Notplatz bleibt die Ausnahme (${notfaelle} von ${faelle})`);
  // Notfall (kein Platz): ganz oben im Rahmen, also ebenfalls unter der Überschrift
  const n = markenPlatz({ w: 200, hh: 76, px: 640, py: 200, kurve: [[640, 140]], belegt: [{ x0: 0, x1: 2000, y0: 0, y1: 2000 }], rahmen });
  assert.equal(n.notfall, true);
  assert.ok(n.box.y0 >= VERLAUF_KOPF.oben && !schneidet(n.box, titel));
});

// ---------- Netz: Zeile für den laufenden Monat
test('Netz: Monatszeile mit Kosten, Bezug mit Schnitt, Einspeisung mit Erlös; Monatsname aus dem Zeitpunkt des Stands', async () => {
  const { baueDetail } = await M();
  const a = kopie(st);
  a.t = new Date(2026, 10, 30, 17, 23).getTime();
  a.detail.netz.monat = { kosten_eur: 152.1, bezug_kwh: 660.5, schnitt_ct: 23.0, eingespeist_kwh: 15, erloes_eur: 1.05 };
  const w = baueDetail(a, 'netz').werte;
  assert.deepEqual([w.monatKosten.zahl, w.monatKosten.einheit, w.monatKosten.name], ['152,10', '€', 'Kosten im November']);
  assert.deepEqual([w.monatBezug.pfeil, w.monatBezug.pfeilFarbe, w.monatBezug.zahl, w.monatBezug.einheit, w.monatBezug.name], ['↓', ORANGE, '661', 'kWh', 'im Monat bezogen · 23,0 ct im Schnitt']);
  assert.deepEqual([w.monatEingespeist.pfeil, w.monatEingespeist.pfeilFarbe, w.monatEingespeist.zahl, w.monatEingespeist.einheit, w.monatEingespeist.name], ['↑', GRUEN, '15,0', 'kWh', 'im Monat eingespeist · 1,05 €']);
  // ohne Schnitt und ohne Erlös nur die Bezeichnung
  a.detail.netz.monat = { kosten_eur: 0, bezug_kwh: 0, schnitt_ct: null, eingespeist_kwh: 0, erloes_eur: null };
  const n = baueDetail(a, 'netz').werte;
  assert.deepEqual([n.monatKosten.zahl, n.monatBezug.name, n.monatEingespeist.name], ['0,00', 'im Monat bezogen', 'im Monat eingespeist']);
  assert.deepEqual([n.monatBezug.zahl, n.monatEingespeist.zahl], ['0', '0,0']);
  // ab 1000 € ohne Nachkommastellen
  a.detail.netz.monat.kosten_eur = 1234.4;
  assert.equal(baueDetail(a, 'netz').werte.monatKosten.zahl, '1 234');
  assert.equal(baueDetail(a, 'netz').werte.monatKosten.einheit, '€');
});

test('Netz: Monatsname über den Jahreswechsel und Form mit und ohne Monat', async () => {
  const { baueDetail, form } = await M();
  const a = kopie(st);
  a.detail.netz.monat = { kosten_eur: 10, bezug_kwh: 40, schnitt_ct: 25, eingespeist_kwh: 0, erloes_eur: null };
  const monat = (y, m, t) => { a.t = new Date(y, m, t, 12).getTime(); return baueDetail(a, 'netz').werte.monatKosten.name; };
  assert.equal(monat(2026, 11, 31), 'Kosten im Dezember');
  assert.equal(monat(2027, 0, 1), 'Kosten im Januar');
  assert.equal(monat(2027, 2, 15), 'Kosten im März');
  // ohne monat: keine Werte der Zeile, andere Form (Ansicht wird neu gebaut)
  const o = kopie(st); delete o.detail.netz.monat;
  assert.equal(baueDetail(o, 'netz').werte.monatKosten, undefined);
  o.detail.netz.monat = null;
  assert.equal(baueDetail(o, 'netz').werte.monatKosten, undefined);
  assert.notEqual(form(baueDetail(o, 'netz')), form(baueDetail(a, 'netz')));
  // Zeitpunkt fehlt: Bezeichnung ohne Monatsnamen
  a.t = null;
  assert.equal(baueDetail(a, 'netz').werte.monatKosten.name, 'Kosten im Monat');
});

test('Auto: ohne laufenden Plan am Ladepunkt zeigt die Ansicht den nächsten Plan des Fahrzeugs oder „erreicht“', async () => {
  const { baueDetail } = await M();
  const s = JSON.parse(JSON.stringify(st));
  const bis = Date.parse('2026-12-03T07:00:00+01:00');
  // nicht angesteckt, Ladestand unter dem Ziel: Zeit und Ziel
  Object.assign(s.detail.autos['Model Y'], { plan_start: null, plan_ende: null, plan_bis: bis, plan_ziel: 90 });
  let y = baueDetail(s, 'auto', 'Model Y');
  assert.match(y.werte.plan.zahl, /^bis .*07:00 · 90 %$/);
  assert.equal(y.werte.plan.grau, false);
  // Ziel erreicht (Ladestand ≥ Ziel): „erreicht“, zurückgenommen
  s.detail.autos['Model Y'].plan_ziel = 20;
  y = baueDetail(s, 'auto', 'Model Y');
  assert.equal(y.werte.plan.zahl, '20 % erreicht');
  assert.equal(y.werte.plan.grau, true);
  // ein laufender Plan am Ladepunkt hat Vorrang
  Object.assign(s.detail.autos['Model 3'], { plan_bis: bis, plan_ziel: 45 });
  assert.equal(baueDetail(s, 'auto', 'Model 3').werte.plan.zahl, 'Mo 04:15 bis 04:30');
  // ohne beides bleibt „kein Plan“
  Object.assign(s.detail.autos['Model Y'], { plan_bis: null, plan_ziel: null });
  assert.equal(baueDetail(s, 'auto', 'Model Y').werte.plan.zahl, 'kein Plan');
});
