'use strict';
// PV nach Modulfeldern (src/quellen/pvfelder.js): Prüfung der Einstellungen mit Gegenbeispielen, Auswerten je Quellenart
// (auch kaputte Nutzlasten, fehlende Geräte, nur ein OpenDTU-Gerät von zweien), Stand ohne Seriennummern und Instanzen,
// Ertrag heute aus dem Gesamtzähler über den Tageszähler, ohne pv_felder alles wie bisher. Seriennummern und Kennung erdacht.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pvfelder = require('../src/quellen/pvfelder.js');
const einstellungen = require('../src/einstellungen.js');
const stand = require('../src/stand.js');
const tageszaehler = require('../src/tageszaehler.js');

const V = path.join(__dirname, 'vorlagen');
const KONF = JSON.parse(fs.readFileSync(path.join(V, 'pv_felder.json'), 'utf8'));
const E = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.beispiel.json'), 'utf8'));
const SN = ['100000000001', '100000000002', '100000000003', '100000000004', '100000000005'];
const K = 'c0ffee000000';
const kopie = (o) => JSON.parse(JSON.stringify(o));
const mitVenus = (pv = KONF) => ({ venus: { host: '192.0.2.11', port: 1883, akku: 512 }, pv_felder: pv });
const js = (v) => JSON.stringify({ value: v });
const T = (x) => new Date(x).getTime(); // Ortszeit (TZ oben gesetzt)
const lu = (ms) => String(Math.floor(ms / 1000)); // Nutzlast von status/last_update: Unix-Zeit in Sekunden als Text

// ---------- Prüfung
test('Prüfung: die Vorlage ist gültig; ganze Einstellungen mit pv_felder gültig, ohne venus nicht', () => {
  assert.deepEqual(pvfelder.pruefe(mitVenus()), []);
  assert.deepEqual(pvfelder.pruefe({}), [], 'ohne pv_felder nichts zu prüfen');
  const ganz = { ...E, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, pv_felder: KONF };
  assert.deepEqual(einstellungen.pruefe(ganz, {}), []);
  assert.deepEqual(einstellungen.pruefe({ ...E, pv_felder: KONF }, {}), ['pv_felder: braucht venus (Broker der Victron-Anlage)']);
});

test('Prüfung: Gegenbeispiele nennen nur Schlüsselpfade, nie Inhalte (keine Seriennummer, keine Zahl aus der Eingabe)', () => {
  const fall = (aendern, erwartet) => {
    const p = kopie(KONF);
    aendern(p);
    const m = pvfelder.pruefe(mitVenus(p));
    assert.ok(m.some((x) => x.startsWith(erwartet)), `${erwartet} fehlt in ${JSON.stringify(m)}`);
    for (const x of m) {
      assert.doesNotMatch(x, /1000000000|ABCDEF|zzz|<L|4711|31415/, x);
      assert.doesNotMatch(x, /FEHLER/);
    }
    return m;
  };
  fall((p) => { p.werte[5].quelle.seriennummern[0] = '1000000000'.slice(0, 8); }, 'pv_felder.werte[5].quelle.seriennummern'); // zu kurz
  fall((p) => { p.werte[5].quelle.seriennummern[0] = '1000000000000000000'; }, 'pv_felder.werte[5].quelle.seriennummern'); // zu lang
  fall((p) => { p.werte[5].quelle.seriennummern[0] = 'zzz000000000'; }, 'pv_felder.werte[5].quelle.seriennummern'); // kein Hex
  fall((p) => { p.werte[5].quelle.seriennummern = ['<L1a>', '<L1b>']; }, 'pv_felder.werte[5].quelle.seriennummern'); // Platzhalter der Paketvorlage
  fall((p) => { p.werte[5].quelle.seriennummern = SN.slice(0, 5).map((x) => x.replace(/1$/, '9').replace(/^1/, 'A')); }, 'pv_felder.werte[5].quelle.seriennummern'); // fünf
  fall((p) => { p.werte[7].quelle.seriennummern = [SN[0], SN[2]]; }, 'pv_felder.werte[7].quelle.seriennummern: Seriennummer doppelt');
  fall((p) => { p.werte[0].quelle.instanz = 31415; }, 'pv_felder.werte[0].quelle.instanz');
  fall((p) => { p.werte[0].quelle.instanz = 3.5; }, 'pv_felder.werte[0].quelle.instanz');
  fall((p) => { p.werte[0].quelle.instanz = '32'; }, 'pv_felder.werte[0].quelle.instanz');
  fall((p) => { p.werte[1].quelle.instanz = 1; }, 'pv_felder.werte[2].quelle: dieselbe Quelle');
  fall((p) => { p.werte[0].quelle.art = 'vebus'; }, 'pv_felder.werte[0].quelle.art');
  fall((p) => { p.werte[0].quelle.thema = 'W/x'; }, 'pv_felder.werte[0].quelle.thema: unbekannter Schlüssel');
  fall((p) => { p.werte[4].quelle.instanz = 4711; }, 'pv_felder.werte[4].quelle.instanz: unbekannter Schlüssel');
  fall((p) => { p.werte[0].kwp = 0; }, 'pv_felder.werte[0].kwp');
  fall((p) => { p.werte[0].name = ''; }, 'pv_felder.werte[0].name');
  fall((p) => { p.werte[0].name = 'x'.repeat(21); }, 'pv_felder.werte[0].name');
  fall((p) => { p.werte[0].felder = [5, 6]; }, 'pv_felder.werte[1].felder: Feld gehört schon');
  fall((p) => { p.werte[0].felder = []; }, 'pv_felder.werte[0].felder');
  fall((p) => { p.werte[0].felder = [5, 1.5]; }, 'pv_felder.werte[0].felder');
  fall((p) => { p.werte[0].felder = [5, 8, 10]; }, 'pv_felder.werte[0].felder: muss eine Liste von 1 bis 2'); // Marke und Klammer tragen höchstens zwei
  fall((p) => { p.werte = Array.from({ length: 17 }, (_, i) => ({ ...p.werte[1], felder: [i + 20], quelle: { art: 'solarcharger', instanz: 100 + i } })); }, 'pv_felder.werte: höchstens 16');
  fall((p) => { p.teile = Array.from({ length: 25 }, () => ({ ...p.teile[0] })); }, 'pv_felder.teile: höchstens 24');
  fall((p) => { p.teile[7].reihen = 40; p.teile[7].spalten = 12; }, 'pv_felder.teile: höchstens 400 Zellen');
  fall((p) => { p.teile[0].lage = 'schraeg'; }, 'pv_felder.teile[0].lage');
  fall((p) => { p.teile[0].feld = 42; }, 'pv_felder.teile[0].feld');
  fall((p) => { p.teile[0].mitte = [518.5, Infinity]; }, 'pv_felder.teile[0].mitte');
  fall((p) => { p.teile[0].mitte = [900, 95]; }, 'pv_felder.teile[0].mitte');
  fall((p) => { p.teile[0].mitte = [-80, 95]; }, 'pv_felder.teile[0].mitte');
  fall((p) => { p.teile[0].mitte = [780, 95]; }, 'pv_felder.teile[0]: liegt nicht innerhalb'); // Mitte gerade noch, Ecken nicht
  fall((p) => { p.teile[0].winkel = NaN; }, 'pv_felder.teile[0].winkel');
  fall((p) => { p.teile[0].reihen = 0; }, 'pv_felder.teile[0].reihen');
  fall((p) => { p.teile = p.teile.filter((t) => t.feld !== 2); }, 'pv_felder.werte[7].felder: jedes Feld braucht');
  fall((p) => { p.bild = { b: 50, h: 859 }; }, 'pv_felder.bild');
  fall((p) => { p.zelle = { b: 20, h: 29 }; }, 'pv_felder.zelle');
  fall((p) => { p.umrisse[0].art = 'wand'; }, 'pv_felder.umrisse[0].art');
  fall((p) => { p.umrisse[0].punkte = [[1, 2]]; }, 'pv_felder.umrisse[0].punkte');
  fall((p) => { p.umrisse[0].punkte[0] = [2000, 1]; }, 'pv_felder.umrisse[0].punkte');
  fall((p) => { p.marken[1].feld = 5; }, 'pv_felder.marken[1].feld: der Wert hat schon eine Marke');
  fall((p) => { p.marken[1].feld = 8; }, 'pv_felder.marken[1].feld: der Wert hat schon eine Marke'); // 8 gehört wie 5 zu SUN2000
  fall((p) => { p.marken[1].seite = 'oben'; }, 'pv_felder.marken[1].seite');
  fall((p) => { p.marken[1].an = [476]; }, 'pv_felder.marken[1].an');
  fall((p) => { delete p.marken[0].unten; }, 'pv_felder.marken[0].unten');
  fall((p) => { p.marken[0].x = 'rechts'; }, 'pv_felder.marken[0].x');
  fall((p) => { p.farbe = 'rot'; }, 'pv_felder.farbe: unbekannter Schlüssel');
  assert.deepEqual(pvfelder.pruefe(mitVenus([])), ['pv_felder: muss ein Objekt sein']);
});

test('Prüfung: die Paketvorlage (tablet_arbeit/pv/pv_felder_paket.json) hat dieselbe Form wie die Testvorlage, nur Platzhalter statt Seriennummern', () => {
  const datei = path.join(__dirname, '..', '..', 'tablet_arbeit', 'pv', 'pv_felder_paket.json');
  if (!fs.existsSync(datei)) return; // liegt außerhalb des Repos
  const p = JSON.parse(fs.readFileSync(datei, 'utf8'));
  const m = pvfelder.pruefe(mitVenus(p));
  assert.deepEqual(m, ['pv_felder.werte[4].quelle.seriennummern', 'pv_felder.werte[5].quelle.seriennummern', 'pv_felder.werte[7].quelle.seriennummern']
    .map((x) => `${x}: 1 bis 4 Seriennummern aus 9 bis 16 Ziffern oder Hex-Zeichen`));
  const ohneSn = (o) => JSON.stringify({ ...o, werte: o.werte.map((w) => ({ ...w, quelle: w.quelle.art === 'opendtu' ? { art: 'opendtu', n: w.quelle.seriennummern.length } : w.quelle })) });
  assert.equal(ohneSn(p), ohneSn(KONF));
});

// ---------- Auswerten
function quelle(wach = true) { return pvfelder.erstelle({ pv_felder: KONF, wach }); }
const roh = (q, verbunden = true) => ({ werte: q.werte(), verbunden, wach: q.wach });

test('Themen: genau die eingetragenen Instanzen und Seriennummern, Venus mit + statt Kennung, OpenDTU unter solar/', () => {
  const q = quelle();
  assert.deepEqual(q.themen, [
    'N/+/pvinverter/32/Ac/Power', 'N/+/pvinverter/32/Ac/Energy/Forward',
    'N/+/solarcharger/0/Yield/Power', 'N/+/solarcharger/0/History/Daily/0/Yield',
    'N/+/solarcharger/1/Yield/Power', 'N/+/solarcharger/1/History/Daily/0/Yield',
    'N/+/solarcharger/277/Yield/Power', 'N/+/solarcharger/277/History/Daily/0/Yield',
    ...[SN[4], SN[0], SN[1]].flatMap((s) => [`solar/${s}/0/power`, `solar/${s}/0/yieldday`, `solar/${s}/status/reachable`, `solar/${s}/status/last_update`]),
    'N/+/solarcharger/279/Yield/Power', 'N/+/solarcharger/279/History/Daily/0/Yield',
    ...[SN[2], SN[3]].flatMap((s) => [`solar/${s}/0/power`, `solar/${s}/0/yieldday`, `solar/${s}/status/reachable`, `solar/${s}/status/last_update`]),
  ]);
  assert.ok(q.themen.every((t) => !t.includes('#') && !t.startsWith('W/') && !t.startsWith('R/')));
});

test('Auswerten je Quellenart: PV-Wechselrichter, Laderegler, OpenDTU (Summe zweier Geräte)', () => {
  const q = quelle();
  const t = 1_000_000;
  q.nachricht(`N/${K}/pvinverter/32/Ac/Power`, js(3640.4), false, t);
  q.nachricht(`N/${K}/pvinverter/32/Ac/Energy/Forward`, js(18234.5), false, t);
  q.nachricht(`N/${K}/solarcharger/0/Yield/Power`, js(520), false, t);
  q.nachricht(`N/${K}/solarcharger/0/History/Daily/0/Yield`, js(1.3), false, t);
  q.nachricht(`solar/${SN[0]}/0/power`, '50.4', false, t);
  q.nachricht(`solar/${SN[0]}/0/yieldday`, '200', false, t);
  q.nachricht(`solar/${SN[0]}/status/reachable`, '1', false, t);
  q.nachricht(`solar/${SN[1]}/0/power`, '35', false, t);
  q.nachricht(`solar/${SN[1]}/0/yieldday`, '100', false, t);
  q.nachricht(`solar/${SN[0]}/status/last_update`, lu(t), false, t);
  q.nachricht(`solar/${SN[1]}/status/last_update`, lu(t), false, t);
  const s = pvfelder.stand(KONF, roh(q), { 'pvinverter/32': 7.8 }, t + 5000);
  const w = (n) => s.werte[n];
  assert.deepEqual([w(0).w, w(0).heute_kwh, w(0).anteil, w(0).alt], [3640, 7.8, 0.2376, false]);
  assert.deepEqual([w(1).w, w(1).heute_kwh, w(1).alt], [520, 1.3, false]);
  assert.deepEqual([w(5).w, w(5).heute_kwh, w(5).anteil, w(5).alt], [85, 0.3, 0.0251, false], 'Mikro L1: zwei Geräte zusammen');
  assert.deepEqual([w(2).w, w(2).alt], [null, true], 'Laderegler ohne Nachricht: alt');
  assert.deepEqual([w(4).w, w(4).alt], [null, true], 'OpenDTU ohne Nachricht: alt');
  assert.equal(s.summe_w, 3640 + 520 + 85);
  assert.equal(s.heute_kwh, 7.8 + 1.3 + 0.3);
  assert.equal(s.kwp, 37.92);
  assert.deepEqual(s.werte.map((x) => x.felder), [[5, 8], [6], [7], [4], [3], [9], [1], [2]]);
  assert.deepEqual(Object.keys(w(0)), ['name', 'gruppe', 'felder', 'kwp', 'w', 'heute_kwh', 'anteil', 'alt', 'teil']);
  // Zählerstand nur mit Verbindung
  assert.deepEqual(pvfelder.zaehlerstaende(KONF, roh(q)), { 'pvinverter/32': 18234.5 });
  assert.deepEqual(pvfelder.zaehlerstaende(KONF, roh(q, false)), { 'pvinverter/32': null });
});

test('OpenDTU: nur eins von zwei Geräten erreichbar → zählt, was da ist; nachts reachable 0 → 0 W, nicht alt; beide still → alt', () => {
  const q = quelle();
  const t = 2_000_000;
  // L2: Gerät a sendet frisch, Gerät b nur einmal vor 3 Minuten
  q.nachricht(`solar/${SN[3]}/0/power`, '620', false, t - 180000);
  q.nachricht(`solar/${SN[2]}/0/power`, '610', false, t);
  q.nachricht(`solar/${SN[2]}/0/yieldday`, '1400', false, t);
  q.nachricht(`solar/${SN[2]}/status/last_update`, lu(t), false, t);
  let s = pvfelder.stand(KONF, roh(q), {}, t + 1000);
  assert.deepEqual([s.werte[7].w, s.werte[7].heute_kwh, s.werte[7].alt], [610, 1.4, false]);
  // Nacht: beide melden reachable 0, die letzte Leistung zählt nicht mehr
  q.nachricht(`solar/${SN[2]}/status/reachable`, '0', false, t + 2000);
  q.nachricht(`solar/${SN[3]}/status/reachable`, '0', false, t + 2000);
  s = pvfelder.stand(KONF, roh(q), {}, t + 3000);
  assert.deepEqual([s.werte[7].w, s.werte[7].anteil, s.werte[7].alt], [0, 0, false]);
  // 121 s ohne Nachricht: alt
  s = pvfelder.stand(KONF, roh(q), {}, t + 2000 + 120001);
  assert.deepEqual([s.werte[7].w, s.werte[7].heute_kwh, s.werte[7].alt], [null, 1.4, true], 'der Tagesertrag bleibt, auch wenn die Leistung alt ist');
  // gespeicherte (retained) Leistung: Wert ja, Zeit nein (Alter unbekannt) → alt, auch wenn das Gerät als erreichbar gemeldet wird,
  // bis die erste frische Leistung kommt (eine gespeicherte Leistung von gestern darf nicht als jetzt gelten)
  const r = quelle();
  r.nachricht(`solar/${SN[4]}/0/power`, '470', true, t);
  assert.equal(pvfelder.stand(KONF, roh(r), {}, t).werte[4].alt, true);
  r.nachricht(`solar/${SN[4]}/status/reachable`, '1', false, t + 1);
  assert.deepEqual([pvfelder.stand(KONF, roh(r), {}, t + 2).werte[4].w, pvfelder.stand(KONF, roh(r), {}, t + 2).werte[4].alt], [null, true]);
  r.nachricht(`solar/${SN[4]}/0/power`, '480', false, t + 3);
  assert.deepEqual([pvfelder.stand(KONF, roh(r), {}, t + 4).werte[4].w, pvfelder.stand(KONF, roh(r), {}, t + 4).werte[4].alt], [480, false]);
});

test('Venus: ohne Verbindung alles alt; mit Wachhalten nicht alt ohne neue Nachricht, ohne Wachhalten nach 120 s', () => {
  const q = quelle(true);
  q.nachricht(`N/${K}/solarcharger/1/Yield/Power`, js(1690), false, 0);
  assert.equal(pvfelder.stand(KONF, roh(q), {}, 10 * 3600000).werte[2].w, 1690, 'wach: Werte kommen nur bei Änderung');
  assert.equal(pvfelder.stand(KONF, roh(q, false), {}, 1).werte[2].alt, true, 'ohne Verbindung');
  q.leere();
  assert.equal(pvfelder.stand(KONF, roh(q), {}, 1).werte[2].alt, true, 'nach dem Leeren');
  const o = quelle(false);
  o.nachricht(`N/${K}/solarcharger/1/Yield/Power`, js(1690), false, 0);
  assert.equal(pvfelder.stand(KONF, roh(o), {}, 120000).werte[2].alt, false);
  assert.equal(pvfelder.stand(KONF, roh(o), {}, 120001).werte[2].alt, true);
});

test('Kaputte Nutzlasten, fremde Themen und fehlende Geräte werfen nie und ändern nichts', () => {
  const q = quelle();
  const t = 5_000_000;
  q.nachricht(`N/${K}/solarcharger/0/Yield/Power`, js(520), false, t);
  q.nachricht(`solar/${SN[4]}/0/power`, '470', false, t);
  const vorher = JSON.stringify(q.werte());
  const kaputt = ['', 'nan', '{', 'null', '[]', '{"value":"520"}', '{"wert":1}', '{"value":Infinity}', '1e400', '12abc', '--1', ' ', '0x10', '\u0000', '{"value":{}}'];
  for (const x of kaputt) {
    for (const th of [`N/${K}/solarcharger/0/Yield/Power`, `solar/${SN[4]}/0/power`, `solar/${SN[4]}/0/yieldday`, `solar/${SN[4]}/status/reachable`, `solar/${SN[4]}/status/last_update`]) {
      assert.doesNotThrow(() => q.nachricht(th, x, false, t + 1));
    }
  }
  for (const [th, x] of [[`N/${K}/solarcharger/5/Yield/Power`, js(99)], ['solar/100000000099/0/power', '999'], [`N/+/solarcharger/0/Yield/Power`, js(1)],
    [`N/${K}/solarcharger/0/Yield/Power/x`, js(1)], ['solar', '1'], [`solar/${SN[4]}/1/power`, '5'], [`solar/${SN[4]}/0/power/x`, '5'], [null, '1'], [42, '1'],
    [`N/${K}/vebus/0/Yield/Power`, js(3)], [`W/${K}/solarcharger/0/Yield/Power`, js(4)]]) {
    assert.doesNotThrow(() => q.nachricht(th, x, false, t + 2));
  }
  assert.doesNotThrow(() => q.nachricht(`solar/${SN[4]}/0/power`, { toString() { throw new Error('x'); } }, false, t));
  assert.equal(JSON.stringify(q.werte()), vorher, 'nichts geändert');
  // Venus meldet null (Gerät weg): Wert null → alt
  q.nachricht(`N/${K}/solarcharger/0/Yield/Power`, '{"value":null}', false, t + 3);
  assert.equal(pvfelder.stand(KONF, roh(q), {}, t + 4).werte[1].alt, true);
  // Werte außerhalb des Bereichs: null
  q.nachricht(`solar/${SN[4]}/0/power`, '-5000000', false, t + 5);
  assert.equal(pvfelder.stand(KONF, roh(q), {}, t + 6).werte[4].alt, true);
  // stand mit Unsinn wirft nicht
  for (const r of [null, undefined, 1, 'x', [], { werte: 'x' }, { werte: [null, 1, 'a'], verbunden: true }]) assert.doesNotThrow(() => pvfelder.stand(KONF, r, null, t));
  assert.equal(pvfelder.stand(null, {}, {}, t), null);
  assert.doesNotThrow(() => pvfelder.zaehlerstaende(KONF, { werte: 5, verbunden: true }));
  assert.doesNotThrow(() => pvfelder.erstelle({ pv_felder: { werte: [null, { quelle: 5 }, { quelle: { art: 'opendtu', seriennummern: 'x' } }] } }));
});

// ---------- Stand
function standMit({ werte, zaehler, jetzt = 1_000_000, Ez = { ...E, venus: { host: '192.0.2.11', port: 1883, akku: 512 }, pv_felder: KONF } }) {
  return stand.baue({ roh: { pvfelder: { werte, verbunden: true, wach: true } }, zeiten: {}, jetzt, E: Ez, zaehler });
}

test('Stand: detail.pv.felder ohne Seriennummern, Instanzen und Quellen (Suche im ganzen JSON); keine neuen Schlüssel oben', () => {
  const q = quelle();
  const t = 1_000_000;
  for (const [i, sn] of SN.entries()) { q.nachricht(`solar/${sn}/0/power`, String(100 + i), false, t); q.nachricht(`solar/${sn}/0/yieldday`, '10', false, t); }
  q.nachricht(`N/${K}/pvinverter/32/Ac/Power`, js(3640), false, t);
  q.nachricht(`N/${K}/solarcharger/277/Yield/Power`, js(260), false, t);
  const s = standMit({ werte: q.werte(), jetzt: t });
  const f = s.detail.pv.felder;
  assert.ok(f && Array.isArray(f.werte) && f.werte.length === 8);
  const text = JSON.stringify(s);
  for (const sn of SN) assert.ok(!text.includes(sn), 'Seriennummer im Stand');
  assert.doesNotMatch(text, /instanz|seriennummern|"quelle":\{|pvinverter|solarcharger|opendtu|c0ffee/);
  assert.ok(!JSON.stringify(f).includes('277'), 'Instanz im Block');
  assert.deepEqual(Object.keys(f), ['summe_w', 'heute_kwh', 'kwp', 'werte', 'zeichnung']);
  assert.deepEqual(Object.keys(f.zeichnung), ['bild', 'zelle', 'teile', 'umrisse', 'marken']);
  assert.deepEqual(f.zeichnung.teile[0], { feld: 1, mitte: [518.5, 95.75], winkel: -3.8754, reihen: 1, spalten: 7, lage: 'hoch' });
  assert.ok(JSON.stringify(f).length < 6000, `Block klein halten (${JSON.stringify(f).length} Zeichen)`);
  assert.equal(Object.keys(s).length, 15, 'oben genau fünfzehn Schlüssel');
  assert.ok(pvfelder.stand(KONF, {}, {}, t).zeichnung === pvfelder.stand(KONF, {}, {}, t + 1).zeichnung, 'Zeichnung einmal berechnet');
});

test('Ohne pv_felder: detail.pv.felder null, sonst alles wie bisher (auch mit Werten im Rohstand)', () => {
  const ohne = stand.baue({ roh: {}, zeiten: {}, jetzt: 1_000_000, E });
  assert.equal(ohne.detail.pv.felder, null);
  const mitRoh = stand.baue({ roh: { pvfelder: { werte: [], verbunden: true } }, zeiten: {}, jetzt: 1_000_000, E });
  assert.deepEqual(mitRoh, ohne);
  assert.deepEqual(Object.keys(ohne.detail.pv), ['w', 'heute_wh', 'seit', 'erwartet_heute_wh', 'erwartet_morgen_wh', 'verlauf', 'felder']);
  // die Vorlage des bisherigen Stands bekommt nur felder: null dazu
  const alt = JSON.parse(fs.readFileSync(path.join(V, 'stand_detail.json'), 'utf8'));
  assert.equal(alt.detail.pv.felder, undefined);
});

test('Ertrag heute des PV-Wechselrichters aus dem Gesamtzähler: Stand zu Tagesbeginn über Mitternacht, vorher null', () => {
  const ordner = path.join(__dirname, 'tmp', 'pvfelder_zaehler');
  fs.mkdirSync(ordner, { recursive: true });
  try {
    const z = tageszaehler.erstelle({ ordner, jetzt: T('2026-11-29T22:00:00') });
    const q = quelle();
    const lauf = (ms, kwh) => {
      if (kwh !== undefined) q.nachricht(`N/${K}/pvinverter/32/Ac/Energy/Forward`, js(kwh), false, ms);
      q.nachricht(`N/${K}/pvinverter/32/Ac/Power`, js(kwh === undefined ? 0 : 100), false, ms);
      return standMit({ werte: q.werte(), zaehler: z, jetzt: ms }).detail.pv.felder.werte[0].heute_kwh;
    };
    // am ersten Tag (Start um 22 Uhr): kein Tagesbeginn bekannt
    assert.equal(lauf(T('2026-11-29T22:00:00'), 18000.25), null);
    let t = T('2026-11-29T23:59:00');
    for (; t < T('2026-11-30T00:01:00'); t += 10000) lauf(t);
    assert.equal(lauf(t), 0, 'nach Mitternacht: Tagesbeginn = letzter Stand vor Mitternacht');
    assert.equal(lauf(T('2026-11-30T00:01:10'), 18000.25), 0);
    for (t = T('2026-11-30T00:01:20'); t < T('2026-11-30T12:00:00'); t += 30000) lauf(t, 18000.25 + (t - T('2026-11-30T00:01:20')) / 3600000 * 0.5);
    assert.equal(lauf(T('2026-11-30T12:00:00'), 18007.75), 7.5);
    // Neustart am selben Tag: Tagesbeginn aus der Datei
    const z2 = tageszaehler.erstelle({ ordner, jetzt: T('2026-11-30T12:00:30') });
    z2.lauf({}, T('2026-11-30T12:00:30'), { 'pvinverter/32': 18007.75 });
    assert.equal(z2.heute(T('2026-11-30T12:00:30'))['pvinverter/32'], 7.5);
    // Zähler meldet am selben Tag weniger (Ausreißer, getauscht): der Stand wird verworfen, „heute“ bleibt
    assert.equal(lauf(T('2026-11-30T12:00:40'), 17000), 7.5);
    // Lücke über Mitternacht (Verbindung weg): am neuen Tag wieder null
    const z3 = tageszaehler.erstelle({ ordner: null, jetzt: T('2026-11-30T23:58:00') });
    z3.lauf({}, T('2026-11-30T23:58:00'), { 'pvinverter/32': 18010 });
    z3.lauf({}, T('2026-12-01T00:00:30'), { 'pvinverter/32': null });
    assert.deepEqual(z3.heute(T('2026-12-01T00:00:30')), { 'pvinverter/32': null });
    z3.lauf({}, T('2026-12-01T00:00:40'), { 'pvinverter/32': 18010 });
    assert.deepEqual(z3.heute(T('2026-12-01T00:00:40')), { 'pvinverter/32': null });
  } finally {
    for (const n of fs.readdirSync(ordner)) fs.unlinkSync(path.join(ordner, n));
    fs.rmdirSync(ordner);
  }
});

// ---------- Nachbesserung aus der Gegenlesung
test('Tagesertrag unabhängig von der Leistung: Leistung null oder alt ändert „heute“ nicht, ohne Verbindung null', () => {
  const q = quelle();
  const t = 7_000_000;
  q.nachricht(`N/${K}/solarcharger/0/History/Daily/0/Yield`, js(1.3), false, t);
  q.nachricht(`N/${K}/solarcharger/0/Yield/Power`, js(null), false, t); // Laderegler abends: Leistung ohne Wert
  q.nachricht(`N/${K}/pvinverter/32/Ac/Power`, js(null), false, t);
  let s = pvfelder.stand(KONF, roh(q), { 'pvinverter/32': 7.8 }, t + 1000);
  assert.deepEqual([s.werte[1].w, s.werte[1].alt, s.werte[1].heute_kwh], [null, true, 1.3]);
  assert.deepEqual([s.werte[0].w, s.werte[0].alt, s.werte[0].heute_kwh], [null, true, 7.8]);
  assert.equal(s.heute_kwh, 9.1, 'auch in „heute erzeugt“');
  // Leistung nie gemeldet und ohne Wachhalten längst alt: der Tagesertrag bleibt
  const o = quelle(false);
  o.nachricht(`N/${K}/solarcharger/0/History/Daily/0/Yield`, js(1.3), false, t);
  o.nachricht(`N/${K}/solarcharger/0/Yield/Power`, js(50), false, t);
  s = pvfelder.stand(KONF, roh(o), {}, t + 200000);
  assert.deepEqual([s.werte[1].w, s.werte[1].alt, s.werte[1].heute_kwh], [null, true, 1.3]);
  // ohne Verbindung nichts
  s = pvfelder.stand(KONF, roh(q, false), { 'pvinverter/32': 7.8 }, t + 1000);
  assert.deepEqual([s.werte[1].heute_kwh, s.werte[0].heute_kwh], [null, null]);
});

test('OpenDTU: yieldday zählt nur mit last_update von heute (Ortszeit); Vortag 0, ohne last_update und bei Unsinn null', () => {
  const nachts = T('2026-11-30T00:05:00');
  const q = quelle();
  // Vortag: das Gerät hat gestern zuletzt gesendet, yieldday steht noch auf dem Vortagswert
  q.nachricht(`solar/${SN[4]}/0/yieldday`, '1400', false, nachts);
  q.nachricht(`solar/${SN[4]}/status/last_update`, lu(T('2026-11-29T16:40:00')), false, nachts);
  q.nachricht(`solar/${SN[4]}/status/reachable`, '0', false, nachts);
  let w = pvfelder.stand(KONF, roh(q), {}, nachts + 1000).werte[4];
  assert.deepEqual([w.heute_kwh, w.w, w.alt], [0, 0, false], 'Vortag zählt als 0 kWh');
  // morgens wacht es auf: last_update von heute, der Wert zählt
  const morgens = T('2026-11-30T07:50:00');
  q.nachricht(`solar/${SN[4]}/0/yieldday`, '20', false, morgens);
  q.nachricht(`solar/${SN[4]}/status/last_update`, lu(morgens), false, morgens);
  assert.equal(pvfelder.stand(KONF, roh(q), {}, morgens + 1000).werte[4].heute_kwh, 0.02);
  // Mitternacht knapp: 23:59:59 gestern ist gestern, 00:00:00 heute ist heute
  const m = quelle();
  m.nachricht(`solar/${SN[4]}/0/yieldday`, '500', false, nachts);
  m.nachricht(`solar/${SN[4]}/status/last_update`, lu(T('2026-11-29T23:59:59')), false, nachts);
  assert.equal(pvfelder.stand(KONF, roh(m), {}, nachts).werte[4].heute_kwh, 0);
  m.nachricht(`solar/${SN[4]}/status/last_update`, lu(T('2026-11-30T00:00:00')), false, nachts);
  assert.equal(pvfelder.stand(KONF, roh(m), {}, nachts).werte[4].heute_kwh, 0.5);
  // Neustart am Abend: nur gespeicherte (retained) Nachrichten, keine Leistung → Wert bleibt, Leistung alt
  const abend = T('2026-11-30T20:00:00');
  const r = quelle();
  r.nachricht(`solar/${SN[4]}/0/yieldday`, '1400', true, abend);
  r.nachricht(`solar/${SN[4]}/status/last_update`, lu(T('2026-11-30T16:10:00')), true, abend);
  w = pvfelder.stand(KONF, roh(r), {}, abend).werte[4];
  assert.deepEqual([w.heute_kwh, w.w, w.alt], [1.4, null, true]);
  // fehlt last_update ganz: yieldday nicht zählen
  const f = quelle();
  f.nachricht(`solar/${SN[4]}/0/yieldday`, '1400', false, abend);
  f.nachricht(`solar/${SN[4]}/0/power`, '10', false, abend);
  assert.equal(pvfelder.stand(KONF, roh(f), {}, abend).werte[4].heute_kwh, null);
  // Unsinn in last_update: null, wirft nie, ändert nichts
  const u = quelle();
  u.nachricht(`solar/${SN[4]}/0/yieldday`, '1400', false, abend);
  for (const x of ['', 'nan', 'morgen', '-5', '0', '1e400', '1e3', '99999999999999999999', '12abc', ' ', '1.5.5', '\u0000', '9999999999', '1700000000.5x']) {
    assert.doesNotThrow(() => u.nachricht(`solar/${SN[4]}/status/last_update`, x, false, abend));
  }
  assert.doesNotThrow(() => u.nachricht(`solar/${SN[4]}/status/last_update`, { toString() { throw new Error('x'); } }, false, abend));
  assert.equal(pvfelder.stand(KONF, roh(u), {}, abend).werte[4].heute_kwh, null);
  // zwei Geräte: eines mit gestrigem, eines mit heutigem Wert → nur das heutige zählt
  const z = quelle();
  z.nachricht(`solar/${SN[0]}/0/yieldday`, '300', false, abend);
  z.nachricht(`solar/${SN[0]}/status/last_update`, lu(T('2026-11-29T15:00:00')), false, abend);
  z.nachricht(`solar/${SN[1]}/0/yieldday`, '200', false, abend);
  z.nachricht(`solar/${SN[1]}/status/last_update`, lu(T('2026-11-30T15:00:00')), false, abend);
  assert.equal(pvfelder.stand(KONF, roh(z), {}, abend).werte[5].heute_kwh, 0.2);
});

test('Tagesertrag des PV-Wechselrichters über kwp × 15 kWh ist unglaubwürdig: null; darunter bleibt er', () => {
  const q = quelle();
  const t = 8_000_000;
  q.nachricht(`N/${K}/pvinverter/32/Ac/Power`, js(100), false, t);
  const kwp = KONF.werte[0].kwp;
  assert.equal(pvfelder.stand(KONF, roh(q), { 'pvinverter/32': 2510 }, t).werte[0].heute_kwh, null);
  assert.equal(pvfelder.stand(KONF, roh(q), { 'pvinverter/32': kwp * 15 + 0.01 }, t).werte[0].heute_kwh, null);
  assert.equal(pvfelder.stand(KONF, roh(q), { 'pvinverter/32': 100 }, t).werte[0].heute_kwh, 100);
  assert.equal(pvfelder.stand(KONF, roh(q), { 'pvinverter/32': 2510 }, t).heute_kwh, null, 'auch nicht in der Summe');
});

test('OpenDTU: erreichbar, aber Leistung seit über 120 s nicht mehr gekommen → ohne Leistung; teil nur bei mehreren Geräten mit einem fehlenden', () => {
  const t = 9_000_000;
  const q = quelle();
  // Mikro L2: Gerät a erreichbar mit frischer Leistung, Gerät b erreichbar gemeldet, Leistung zuletzt vor 130 s
  q.nachricht(`solar/${SN[3]}/0/power`, '300', false, t - 130000);
  q.nachricht(`solar/${SN[3]}/status/reachable`, '1', false, t);
  q.nachricht(`solar/${SN[2]}/0/power`, '610', false, t);
  q.nachricht(`solar/${SN[2]}/status/reachable`, '1', false, t);
  let w = pvfelder.stand(KONF, roh(q), {}, t + 1000).werte[7];
  assert.deepEqual([w.w, w.alt, w.teil], [610, false, false], 'b zählt nicht mit; es hat eine erreichbar-Meldung, fehlt also nicht');
  // Gerät b ganz still (weder erreichbar-Meldung noch Leistung frisch): teil
  const r = quelle();
  r.nachricht(`solar/${SN[3]}/0/power`, '300', false, t - 130000);
  r.nachricht(`solar/${SN[2]}/0/power`, '610', false, t);
  w = pvfelder.stand(KONF, roh(r), {}, t + 1000).werte[7];
  assert.deepEqual([w.w, w.alt, w.teil], [610, false, true]);
  // beide frisch: kein teil
  r.nachricht(`solar/${SN[3]}/0/power`, '300', false, t + 2000);
  w = pvfelder.stand(KONF, roh(r), {}, t + 3000).werte[7];
  assert.deepEqual([w.w, w.teil], [910, false]);
  // nachts: beide erreichbar 0 → 0 W, nicht teil
  r.nachricht(`solar/${SN[2]}/status/reachable`, '0', false, t + 4000);
  r.nachricht(`solar/${SN[3]}/status/reachable`, '0', false, t + 4000);
  w = pvfelder.stand(KONF, roh(r), {}, t + 5000).werte[7];
  assert.deepEqual([w.w, w.alt, w.teil], [0, false, false]);
  // ein Gerät pro Wert, Venus-Werte und alt: nie teil
  const e = quelle();
  e.nachricht(`N/${K}/solarcharger/0/Yield/Power`, js(520), false, t);
  const s = pvfelder.stand(KONF, roh(e), {}, t);
  assert.ok(s.werte.every((x) => x.teil === false), 'ohne mehrere Geräte nie teil');
  // alle Geräte still: alt, nicht teil
  assert.deepEqual([s.werte[7].alt, s.werte[7].teil], [true, false]);
});

test('Seriennummern: Vergleich mit dem Thema ohne Groß-/Kleinschreibung, Themen zum Abonnieren wie geschrieben', () => {
  const konf = kopie(KONF);
  konf.werte[4].quelle.seriennummern = ['ABCDEF000001'];
  assert.deepEqual(pvfelder.pruefe(mitVenus(konf)), []);
  const q = pvfelder.erstelle({ pv_felder: konf, wach: true });
  assert.ok(q.themen.includes('solar/ABCDEF000001/0/power') && q.themen.includes('solar/ABCDEF000001/status/last_update'));
  assert.ok(!q.themen.some((x) => x.includes('abcdef000001')));
  const t = 3_000_000;
  q.nachricht('solar/abcdef000001/0/power', '470', false, t);
  q.nachricht('solar/abcdef000001/0/yieldday', '1000', false, t);
  q.nachricht('solar/abcdef000001/status/last_update', lu(t), false, t);
  let w = pvfelder.stand(konf, roh(q), {}, t + 1000).werte[4];
  assert.deepEqual([w.w, w.heute_kwh, w.alt], [470, 1, false]);
  q.nachricht('solar/ABCDEF000001/0/power', '480', false, t + 2000);
  w = pvfelder.stand(konf, roh(q), {}, t + 3000).werte[4];
  assert.equal(w.w, 480);
  // fremde Nummer bleibt fremd
  q.nachricht('solar/abcdef000002/0/power', '999', false, t + 2000);
  assert.equal(pvfelder.stand(konf, roh(q), {}, t + 3000).werte[4].w, 480);
});
