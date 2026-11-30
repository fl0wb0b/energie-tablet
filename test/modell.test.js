'use strict';
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const tag = vorlage('stand_tag.json');
const nacht = vorlage('stand_nacht.json');
const fehlt = vorlage('stand_fehlt.json');
const kopie = (o) => JSON.parse(JSON.stringify(o));

test('Tag: Zustände, Richtungen und Zeilen', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const m = baue(tag);
  assert.equal(m.ringe.pv.zustand, 'gibt'); assert.equal(m.ringe.pv.richtung, 1);
  // Akku lädt: grün, Pfeil nach oben (Wunsch des Nutzers); Punkte laufen weiter vom Knoten zum Akku
  assert.equal(m.ringe.akku.zustand, 'gibt'); assert.equal(m.ringe.akku.richtung, -1);
  assert.deepEqual(m.ringe.akku.zeilen, ['↑ 1,9 kW', '68 %']);
  assert.equal(m.ringe.netz.zustand, 'ruht'); assert.equal(m.ringe.netz.richtung, 0);
  assert.deepEqual(m.ringe.netz.zeilen, ['0,0 kW']);
  assert.deepEqual(m.ringe.pv.zeilen, ['6,2 kW']);
  assert.deepEqual(m.ringe.haus.zeilen, ['0,90 kW']);
  assert.deepEqual(m.ringe.wp.zeilen, ['1,10 kW']);
  assert.deepEqual(m.ringe.wall.zeilen, ['2,3 kW']);
  for (const id of ['wp', 'wall', 'haus']) { assert.equal(m.ringe[id].zustand, 'nimmt'); assert.equal(m.ringe[id].richtung, -1); }
  assert.equal(m.ringe.akku.pfeilFarbe, '#69c350');
  assert.equal(m.ringe.pv.pfeilFarbe, null);
});

test('Nacht: Netzbezug ist gekaufter Strom (nimmt, Richtung zum Knoten)', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const m = baue(nacht);
  assert.equal(m.ringe.netz.zustand, 'nimmt'); assert.equal(m.ringe.netz.richtung, 1);
  assert.deepEqual(m.ringe.netz.zeilen, ['↓ 7,4 kW']);
  assert.equal(m.ringe.netz.pfeilFarbe, '#f5a93b');
  assert.equal(m.ringe.pv.zustand, 'ruht');
  assert.equal(m.ringe.akku.soc, 22);
});

test('Schwelle 60 W, Einspeisung und Entladen', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const s = kopie(tag);
  s.ringe.pv.w = 60; s.ringe.netz.w = -3100; s.ringe.akku.w = 2000; s.ringe.haus.w = 61;
  const m = baue(s);
  assert.equal(m.ringe.pv.zustand, 'ruht');
  assert.equal(m.ringe.netz.zustand, 'gibt'); assert.equal(m.ringe.netz.richtung, -1);
  assert.deepEqual(m.ringe.netz.zeilen, ['↑ 3,1 kW']); assert.equal(m.ringe.netz.pfeilFarbe, '#69c350');
  // Akku entlädt: orange, Pfeil nach unten; Punkte laufen zum Knoten
  assert.equal(m.ringe.akku.zustand, 'nimmt'); assert.equal(m.ringe.akku.richtung, 1);
  assert.deepEqual(m.ringe.akku.zeilen, ['↓ 2,0 kW', '68 %']); assert.equal(m.ringe.akku.pfeilFarbe, '#f5a93b');
  assert.equal(m.ringe.haus.zustand, 'nimmt');
  s.ringe.akku.w = -60; s.ringe.netz.w = 60;
  const r = baue(s);
  assert.equal(r.ringe.akku.zustand, 'ruht'); assert.deepEqual(r.ringe.akku.zeilen, ['0,1 kW', '68 %']);
  assert.equal(r.ringe.akku.pfeilFarbe, null);
  assert.equal(r.ringe.netz.zustand, 'ruht');
});

test('Autos, Temperaturen, Preis, Meldung, Kopf', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const m = baue(tag);
  assert.equal(m.autos[0].soc, '52'); assert.equal(m.autos[0].km, '210 km'); assert.equal(m.autos[0].laedt, true);
  assert.equal(m.autos[0].fehlt, false); assert.equal(m.autos[0].socWert, 52);
  assert.equal(m.autos[1].soc, '71'); assert.equal(m.autos[1].km, '289 km'); assert.equal(m.autos[1].laedt, false);
  assert.equal(m.autos[1].bild, 'modely');
  assert.deepEqual(m.temperaturen.map((t) => [t.name, t.text, t.alt]),
    [['Wohnen', '24,0', false], ['Schlafen', '20,5', false], ['Kind oben', '23,4', true], ['Kind unten', '21,0', false]]);
  assert.equal(m.wetter.temp, '0,7°'); // die Außentemperatur steht oben im Kopf
  assert.equal(m.preis, '31,8 ct'); assert.equal(m.meldung, '');
  assert.equal(m.kopf, 'So. 29.11.2026 · 17:23');
  assert.ok(m.plan && m.plan.satz);
});

test('Ohne Werte: fehlt, Strich, erste Meldung', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const f = baue(fehlt);
  assert.equal(f.ringe.pv.zustand, 'fehlt'); assert.equal(f.ringe.pv.richtung, 0);
  assert.deepEqual(f.ringe.pv.zeilen, ['–']); assert.deepEqual(f.ringe.akku.zeilen, ['–', '–']);
  for (const id of ['pv', 'akku', 'netz', 'wp', 'wall', 'haus']) assert.equal(f.ringe[id].zustand, 'fehlt', id);
  assert.equal(f.autos[1].soc, '64'); assert.equal(f.autos[1].km, '283 km'); assert.equal(f.autos[1].fehlt, false);
  assert.equal(f.autos[1].alt, true); assert.equal(f.autos[1].stand, 'Stand Do 17:23');
  assert.equal(f.autos[0].soc, '34'); assert.equal(f.autos[0].fehlt, false);
  assert.match(f.meldung, /antwortet nicht/);
  assert.equal(f.plan, null); assert.equal(f.preis, '–');
  const s = kopie(tag); s.temperaturen[0].c = null;
  const t = baue(s).temperaturen[0]; assert.equal(t.text, '–'); assert.equal(t.alt, true);
  const g = kopie(tag); g.ringe.akku.w = -500; g.ringe.akku.soc = null;
  assert.deepEqual(baue(g).ringe.akku.zeilen, ['↑ 0,5 kW', '–']);
});

test('alter: nur aus Empfangszeiten', async () => {
  const { alter } = await import('../seite/modell.mjs');
  assert.equal(alter(tag, 1000, 21500), 20.5);
  assert.equal(alter(tag, null, 5000), Infinity);
});

test('keinVerbindungStand: alles fehlt, Meldung, Zeit bleibt', async () => {
  const { baue, ohneVerbindung } = await import('../seite/modell.mjs');
  const m = baue(ohneVerbindung(tag));
  for (const id of Object.keys(m.ringe)) assert.equal(m.ringe[id].zustand, 'fehlt', id);
  assert.equal(m.meldung, 'Anzeige ohne Verbindung');
  assert.equal(m.plan, null); assert.equal(m.preis, '–');
  assert.ok(m.autos.every((a) => a.fehlt));
  assert.ok(m.temperaturen.every((t) => t.text === '–' && t.alt));
  assert.equal(m.kopf, baue(tag).kopf);
  assert.equal(baue(ohneVerbindung(null)).meldung, 'Anzeige ohne Verbindung');
});

test('ausfall: wahr ab 20 s ohne Empfang', async () => {
  const { ausfall } = await import('../seite/modell.mjs');
  assert.equal(ausfall(1000, 1000 + 19900), false);
  assert.equal(ausfall(1000, 1000 + 20000), true);
  assert.equal(ausfall(1000, 1000), false);
  assert.equal(ausfall(null, 5000), true); // ohne Bezugszeit kein Vertrauen in die Anzeige
});

test('K1: wartend – alle Werte fehlen, Meldung „Werte werden geholt“, Zeit und Namen bleiben', async () => {
  const { baue, wartend } = await import('../seite/modell.mjs');
  const m = baue(wartend(tag));
  for (const id of Object.keys(m.ringe)) {
    assert.equal(m.ringe[id].zustand, 'fehlt', id);
    assert.equal(m.ringe[id].richtung, 0, id);
    assert.equal(m.ringe[id].w, null, id);
    assert.ok(m.ringe[id].zeilen.every((z) => z === '–'), id); // kein Ring in gibt/nimmt, alle Zeilen „–“
  }
  assert.ok(Object.values(m.ringe).every((r) => r.zustand !== 'gibt' && r.zustand !== 'nimmt'));
  assert.equal(m.autos.length, tag.autos.length);
  assert.ok(m.autos.every((a) => a.fehlt && a.soc === '–' && a.km === '–' && !a.laedt));
  assert.deepEqual(m.autos.map((a) => a.name), tag.autos.map((a) => a.name));
  assert.deepEqual(m.temperaturen.map((t) => t.name), tag.temperaturen.map((t) => t.name));
  assert.ok(m.temperaturen.every((t) => t.text === '–' && t.alt));
  assert.equal(m.plan, null); assert.equal(m.preis, '–');
  assert.equal(m.meldung, 'Werte werden geholt');
  assert.equal(m.kopf, baue(tag).kopf);
});

test('K1: wartend(null) und Unsinn werfen nicht', async () => {
  const { baue, wartend } = await import('../seite/modell.mjs');
  for (const x of [null, undefined, {}, { autos: 'x', temperaturen: 5 }]) assert.equal(baue(wartend(x)).meldung, 'Werte werden geholt');
});

test('K12: null-Einträge in autos und temperaturen werden übersprungen', async () => {
  const { baue, ohneVerbindung, wartend } = await import('../seite/modell.mjs');
  const s = kopie(tag);
  s.autos = [null, s.autos[0], undefined, 'x'];
  s.temperaturen = [s.temperaturen[0], null, 7];
  for (const f of [ohneVerbindung, wartend]) {
    const m = baue(f(s));
    assert.deepEqual(m.autos.map((a) => a.name), [tag.autos[0].name]);
    assert.deepEqual(m.temperaturen.map((t) => t.name), [tag.temperaturen[0].name]);
  }
});

test('Auto: stand-Text mit und ohne Wochentag, unbekannt, leer ohne alt', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const t = tag.t; // So 29.11.2026 17:23
  const mit = (a) => baue({ ...kopie(tag), autos: [{ name: 'A', bild: 'a', soc: 64, km: 283, laedt: false, ...a }] }).autos[0];
  const gleicherTag = new Date(2026, 10, 29, 6, 5).getTime();
  assert.equal(mit({ alt: true, stand_t: gleicherTag }).stand, 'Stand 06:05');
  assert.equal(mit({ alt: true, stand_t: gleicherTag }).alt, true);
  const donnerstag = new Date(2026, 10, 26, 22, 24).getTime();
  assert.equal(mit({ alt: true, stand_t: donnerstag }).stand, 'Stand Do 22:24');
  // Mitternachtsgrenze: 23:59 am Vortag hat den Wochentag, 00:00 heute nicht
  assert.equal(mit({ alt: true, stand_t: new Date(2026, 10, 28, 23, 59).getTime() }).stand, 'Stand Sa 23:59');
  assert.equal(mit({ alt: true, stand_t: new Date(2026, 10, 29, 0, 0).getTime() }).stand, 'Stand 00:00');
  assert.equal(mit({ alt: true, stand_t: null }).stand, 'Stand unbekannt');
  assert.equal(mit({ alt: true }).stand, 'Stand unbekannt');
  assert.equal(mit({ alt: false, stand_t: donnerstag }).stand, '');
  assert.equal(mit({ alt: false, stand_t: donnerstag }).alt, false);
  assert.equal(mit({}).stand, '');
  assert.equal(mit({ alt: 'ja', stand_t: donnerstag }).alt, false); // nur echtes true gilt
  assert.ok(Number.isFinite(t));
});

test('wartend und ohneVerbindung zeigen kein stand und nicht alt', async () => {
  const { baue, wartend, ohneVerbindung } = await import('../seite/modell.mjs');
  for (const f of [wartend, ohneVerbindung]) {
    const m = baue(f(fehlt)); // fehlt hat ein altes Auto
    assert.ok(m.autos.every((a) => a.stand === '' && a.alt === false && a.fehlt));
  }
});

test('Wetter: Wort aus der Bewölkung, Temperatur mit Komma, Tag/Nacht, alt', async () => {
  const { baue, wetter } = await import('../seite/modell.mjs');
  assert.deepEqual(baue(tag).wetter, { temp: '0,7°', art: 'wolkig', wort: 'wolkig', tag: true, alt: false });
  assert.deepEqual(baue(nacht).wetter, { temp: '0,7°', art: 'klar', wort: 'klar', tag: false, alt: false });
  const w = (x) => wetter({ temp: -3.25, wolken: 50, tag: true, alt: false, ...x });
  assert.equal(w({ wolken: 0 }).art, 'klar');
  assert.equal(w({ wolken: 19.9 }).art, 'klar');
  assert.equal(w({ wolken: 20 }).art, 'wolkig');
  assert.equal(w({ wolken: 70 }).art, 'wolkig');
  assert.equal(w({ wolken: 70.1 }).art, 'bedeckt');
  assert.equal(w({ wolken: 100 }).wort, 'bedeckt');
  assert.equal(w({}).temp, '-3,3°');
  assert.deepEqual(w({ wolken: null }), { temp: w({}).temp, art: null, wort: '', tag: true, alt: false });
  assert.deepEqual(w({ temp: null }).temp, '–');
  assert.equal(w({ alt: true }).alt, true);
  assert.equal(w({ tag: false }).tag, false);
  assert.equal(wetter({ temp: null, wolken: null, tag: true }), null);
  for (const x of [null, undefined, 'x', 5, []]) assert.equal(wetter(x), null);
  const ohne = kopie(tag); delete ohne.wetter;
  assert.equal(baue(ohne).wetter, null);
});

test('Wetter: wartend und ohne Verbindung ohne Wetter', async () => {
  const { baue, wartend, ohneVerbindung } = await import('../seite/modell.mjs');
  assert.equal(baue(wartend(tag)).wetter, null);
  assert.equal(baue(ohneVerbindung(tag)).wetter, null);
});

// ---------- Schalten (Zweig schalten)
test('schalter: Knopf nur mit nicht leerer Liste; ohne Verbindung und wartend bleiben die Namen, alles grau', async () => {
  const { baue, ohneVerbindung, wartend } = await import('../seite/modell.mjs');
  const s = vorlage('stand_schalten.json');
  assert.equal(baue(s).schalter, true);
  assert.equal(baue(tag).schalter, false);
  assert.equal(baue({ ...s, schalter: [] }).schalter, false);
  assert.equal(baue({ ...s, schalter: null }).schalter, false);
  for (const f of [ohneVerbindung, wartend]) {
    const o = f(s);
    assert.deepEqual(o.schalter.map((x) => [x.name, x.art, x.alt, x.an, x.wert]), [['Klingel', 'schalter', true, null, null], ['Kindersicherung', 'schalter', true, null, null],
      ['Kinderzimmer Boost', 'taster', true, null, null], ['Kinderzimmer', 'temperatur', true, null, null]]);
    assert.equal(baue(o).schalter, true, 'der Knopf bleibt');
    assert.equal(f(tag).schalter, null);
  }
});

// ---------- Wetterdienst: Wort und Symbol je WMO-Code, Farbe nach Temperatur
test('WMO-Code: Wort und Art des Symbols je Code; unbekannte Codes null', async () => {
  const { wmo } = await import('../seite/modell.mjs');
  const erwartet = {
    0: ['klar', 'klar'], 1: ['heiter', 'heiter'], 2: ['wolkig', 'wolkig'], 3: ['bedeckt', 'bedeckt'], 45: ['nebel', 'Nebel'], 48: ['nebel', 'Nebel'],
    51: ['niesel', 'Niesel'], 53: ['niesel', 'Niesel'], 55: ['niesel', 'Niesel'], 56: ['eisregen', 'gefrierender Regen'], 57: ['eisregen', 'gefrierender Regen'],
    61: ['regen', 'Regen'], 63: ['regen', 'Regen'], 65: ['regen', 'Regen'], 66: ['eisregen', 'gefrierender Regen'], 67: ['eisregen', 'gefrierender Regen'],
    71: ['schnee', 'Schnee'], 73: ['schnee', 'Schnee'], 75: ['schnee', 'Schnee'], 77: ['schnee', 'Schnee'],
    80: ['schauer', 'Schauer'], 81: ['schauer', 'Schauer'], 82: ['schauer', 'Schauer'], 85: ['schneeschauer', 'Schnee'], 86: ['schneeschauer', 'Schnee'],
    95: ['gewitter', 'Gewitter'], 96: ['gewitter', 'Gewitter'], 99: ['gewitter', 'Gewitter'],
  };
  for (const [c, [art, wort]] of Object.entries(erwartet)) assert.deepEqual(wmo(Number(c)), { art, wort }, c);
  for (const c of [4, 10, 44, 50, 60, 70, 90, 100, -1, 61.5, null, '61', NaN]) assert.equal(wmo(c), null, String(c));
});

test('Kopf mit Wetterdienst: Wort und Art aus dem WMO-Code, sonst wie bisher aus der Bewölkung', async () => {
  const { wetter } = await import('../seite/modell.mjs');
  assert.deepEqual(wetter({ temp: 4.21, wolken: 10, tag: false, alt: false, code: 61 }), { temp: '4,2°', art: 'regen', wort: 'Regen', tag: false, alt: false });
  assert.deepEqual(wetter({ temp: 4, wolken: 90, tag: true, alt: true, code: 1 }), { temp: '4,0°', art: 'heiter', wort: 'heiter', tag: true, alt: true });
  // unbekannter Code oder keiner: Bewölkung
  assert.equal(wetter({ temp: 4, wolken: 90, tag: true, code: 7 }).art, 'bedeckt');
  assert.equal(wetter({ temp: 4, wolken: 10, tag: true, code: null }).art, 'klar');
  // nur Code, ohne Temperatur und Bewölkung: Symbol bleibt
  assert.equal(wetter({ temp: null, wolken: null, tag: true, code: 45 }).art, 'nebel');
});

test('Farbe nach Temperatur: bis 0 °C Blau, um 10 °C Grün, ab 20 °C Orange, dazwischen weich', async () => {
  const { tempFarbe } = await import('../seite/modell.mjs');
  assert.equal(tempFarbe(-12), '#4a90d9');
  assert.equal(tempFarbe(0), '#4a90d9');
  assert.equal(tempFarbe(10), '#69c350');
  assert.equal(tempFarbe(20), '#f5a93b');
  assert.equal(tempFarbe(35), '#f5a93b');
  // Mitte zwischen Blau und Grün
  const hex = (f) => [1, 3, 5].map((i) => parseInt(f.slice(i, i + 2), 16));
  assert.deepEqual(hex(tempFarbe(5)), [0x4a, 0x90, 0xd9].map((a, i) => Math.round((a + [0x69, 0xc3, 0x50][i]) / 2)));
  // weich: benachbarte Werte liegen dicht beieinander
  for (let c = -2; c < 22; c += 0.5) {
    const a = hex(tempFarbe(c)); const b = hex(tempFarbe(c + 0.5));
    assert.ok(a.every((x, i) => Math.abs(x - b[i]) <= 12), `${c}`);
  }
  for (const x of [null, NaN, 'warm', undefined]) assert.equal(tempFarbe(x), '#8e8e8e');
});

test('Fußzeile: ohne Meldung klein „Autarkie heute 72 %“ (Meldungen haben Vorrang)', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const s = kopie(tag);
  s.meldungen = []; s.autarkie_heute = 0.7234;
  assert.equal(baue(s).fusszeile, 'Autarkie heute 72 %');
  s.meldungen = ['evcc antwortet nicht'];
  assert.equal(baue(s).fusszeile, 'evcc antwortet nicht');
  s.meldungen = []; s.autarkie_heute = null;
  assert.equal(baue(s).fusszeile, '');
  s.autarkie_heute = 1.7;
  assert.equal(baue(s).fusszeile, '');
});

test('Kopf: das Wetter-Wort entfällt, wenn es an „Strom“ heranreicht (Symbol und Temperatur bleiben)', async () => {
  const { wetterWortPasst, KOPF_LUECKE } = await import('../seite/modell.mjs');
  assert.equal(KOPF_LUECKE, 16);
  assert.equal(wetterWortPasst(1000, 1037), true);
  assert.equal(wetterWortPasst(1021, 1037), true, 'genau die Lücke');
  assert.equal(wetterWortPasst(1022, 1037), false);
  assert.equal(wetterWortPasst(1140, 1037), false, '„−12,5° gefrierender Regen“ neben „Strom“ mit Schalt-Knopf');
  for (const x of [[NaN, 1000], [1000, undefined], [null, null]]) assert.equal(wetterWortPasst(...x), true, 'ohne Messung bleibt das Wort');
  // Die Seite misst nach dem Setzen von Wort und Lage von „Strom“ und nutzt dafür diese Funktion
  const stern = fs.readFileSync(path.join(__dirname, '..', 'seite', 'stern.mjs'), 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.match(stern, /wetterWortPasst\(/);
  assert.ok(stern.indexOf("setze(S.preisText, 'x'") < stern.indexOf('zeichneWetter(m);'), 'erst die Lage von „Strom“, dann das Wetter');
});

test('Fußzeile: Warnungen (stand.warnungen) mit Warnzeichen, in mehreren kurzen Zeilen; andere Meldungen bleiben, wie sie sind', async () => {
  const { baue, umbruch } = await import('../seite/modell.mjs');
  const s = kopie(tag);
  s.meldungen = ['Gefrierschrank ist ausgeschaltet', 'evcc antwortet nicht']; s.warnungen = ['Gefrierschrank ist ausgeschaltet'];
  let m = baue(s);
  assert.equal(m.warnung, true);
  assert.deepEqual(m.warnzeilen, ['Gefrierschrank ist', 'ausgeschaltet']);
  assert.equal(m.fusszeile, 'Gefrierschrank ist ausgeschaltet', 'der Text der Fußzeile bleibt');
  assert.equal(m.meldung, 'Gefrierschrank ist ausgeschaltet');
  // keine Warnung: nichts davon
  for (const w of [[], undefined, null, 'x', [5]]) {
    m = baue({ ...s, warnungen: w });
    assert.equal(m.warnung, false, JSON.stringify(w));
    assert.deepEqual(m.warnzeilen, []);
  }
  // eine andere Meldung steht vorn: keine Warnung, wie bisher
  s.meldungen = ['evcc antwortet nicht']; s.warnungen = ['Gefrierschrank ist ausgeschaltet'];
  m = baue(s);
  assert.equal(m.warnung, false); assert.deepEqual(m.warnzeilen, []); assert.equal(m.fusszeile, 'evcc antwortet nicht');
  // Umbruch: höchstens 19 Zeichen je Zeile, höchstens drei Zeilen, Rest mit Auslassung
  assert.deepEqual(umbruch('Gefrierschrank antwortet nicht seit Do 14:05', 19, 3), ['Gefrierschrank', 'antwortet nicht', 'seit Do 14:05']);
  assert.deepEqual(umbruch('kurz', 19, 3), ['kurz']);
  assert.deepEqual(umbruch('', 19, 3), []);
  const lang = umbruch('eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn', 19, 3);
  assert.deepEqual(lang, ['eins zwei drei vier', 'fünf sechs sieben', 'acht neun zehn elf…']);
  assert.deepEqual(umbruch('Donaudampfschifffahrtsgesellschaft ok', 19, 3), ['Donaudampfschifffa…', 'ok'], 'ein zu langes Wort wird gekürzt');
  for (const z of umbruch('Gefrierschrank antwortet nicht seit Do 14:05 und noch viel mehr Text dahinter', 19, 3)) assert.ok(z.length <= 19, z);
});

test('Warnung in der Übersicht: Schrift wie die Bezeichnungen der Ringe, Farbe Orange wie die übrigen Hinweise', () => {
  const q = fs.readFileSync(path.join(__dirname, '..', 'seite', 'stern.mjs'), 'utf8');
  const ring = /k\.name = txt\([^)]*'font-size': (\d+)/.exec(q);
  const warn = /const WARN_SCHRIFT = (\d+);/.exec(q);
  assert.ok(ring && warn);
  assert.equal(warn[1], ring[1], 'dieselbe Schriftgröße wie die Bezeichnungen');
  assert.match(q, /const ORANGE = FARBE\.nimmt;/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'seite', 'modell.mjs'), 'utf8'), /nimmt: '#f5a93b'/);
  assert.match(q, /S\.warn[A-Za-z]* = el\('g'/);
});

test('ohneaussen: Zeile unten nur mit den vier Räumen, Kopf mit Außentemperatur unverändert', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const m = baue(tag);
  assert.deepEqual(m.temperaturen.map((t) => t.name), ['Wohnen', 'Schlafen', 'Kind oben', 'Kind unten']);
  assert.ok(!m.temperaturen.some((t) => t.name === 'Außen'));
  assert.equal(m.wetter.temp, '0,7°'); assert.equal(m.wetter.alt, false);
  const leer = kopie(tag); leer.temperaturen = [];
  assert.deepEqual(baue(leer).temperaturen, []); // ohne Räume keine Zeile, kein einzelnes „Außen“
  assert.equal(baue(leer).wetter.temp, '0,7°');
});

test('Vorlage stand_laden: Model 3 lädt mit 11 kW, Leistungen in Ring, Wallbox und Auto passen, Bilanz geht auf', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const s = vorlage('stand_laden.json');
  const r = s.ringe;
  assert.equal(r.wall.w, 11000);
  assert.equal(s.detail.wallbox[0].w, 11000);
  assert.equal(s.detail.autos['Model 3'].leistung_w, 11000);
  assert.equal(s.detail.haus.wallbox_w, 11000);
  assert.equal(s.autos[0].laedt, true);
  // Quellen (PV + Akku entladen + Netz Bezug) = Verbraucher (Haus + Wärmepumpe + Wallbox)
  assert.equal(r.pv.w + r.akku.w + r.netz.w, r.haus.w + r.wp.w + r.wall.w);
  const m = baue(s);
  assert.equal(m.ringe.wall.zustand, 'nimmt'); assert.equal(m.autos[0].laedt, true);
  assert.ok(m.temperaturen.length === 4 && !m.temperaturen.some((t) => t.name === 'Außen'));
});
