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
    [['Außen', '0,7', false], ['Wohnen', '24,0', false], ['Schlafen', '20,5', false], ['Kind oben', '23,4', true], ['Kind unten', '21,0', false]]);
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
