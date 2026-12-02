'use strict';
// Ansicht „Wetter“ mit Himmel in 3D: Rechnung (Wetterlage → Szene: Teile, Zahl und Farbe der Wolken, Niederschlag, Wind und Schräge,
// Tag/Nacht, Umlauf, Blitz, Sterne, Kamera, Grenzfälle ohne Werte), Modell der Ansicht, Rückfall ohne WebGL und bei Ladefehler,
// Bildschleife nur in „voll“, Regeln im Quelltext, Lage von Szene und Zahlen, Vorlagen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { glAttrappe, warte } = require('./hilfen_3d.js');

const R = () => import('../seite/wetter3dmodell.mjs');
const lagen = async () => (await import('../seite/stern.mjs')).WETTER_LAGE;
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
const ARTEN = ['klar', 'heiter', 'wolkig', 'bedeckt', 'nebel', 'niesel', 'regen', 'eisregen', 'schnee', 'schauer', 'schneeschauer', 'gewitter'];

test('Wetterlage → Teile: dieselbe Einteilung wie das Symbol im Kopf (WETTER_LAGE); Tag Sonne, Nacht Mond und Sterne, nur mit freiem Himmel', async () => {
  const { zustand, ART, FALL } = await R();
  const L = await lagen();
  assert.deepEqual(Object.keys(ART).sort(), Object.keys(L).sort(), 'jede Art des Symbols hat eine Szene');
  assert.deepEqual(Object.keys(L).sort(), [...ARTEN].sort());
  for (const art of ARTEN) {
    for (const tag of [true, false]) {
      const Z = zustand({ art, tag, wolken: 50, wind: 3 }, L);
      assert.equal(Z.leer, false); assert.equal(Z.art, art); assert.equal(Z.tag, tag);
      const frei = !!L[art].himmel;
      assert.equal(!!Z.himmel, frei, `${art}: Sonne/Mond nur mit Himmel im Symbol`);
      if (frei) assert.equal(Z.himmel.art, tag ? 'sonne' : 'mond');
      assert.equal(Z.sterne.length > 0, frei && !tag, `${art}: Sterne nur nachts mit freiem Himmel`);
      assert.equal(!!Z.fall, !!L[art].fall, `${art}: Niederschlag wie im Symbol`);
      if (Z.fall) { assert.equal(Z.fall.art, L[art].fall); assert.ok(FALL[L[art].fall]); }
      assert.equal(Z.blitz, L[art].blitz === true, `${art}: Blitz nur bei Gewitter`);
      assert.equal(Z.nebel.length > 0, !!L[art].nebel, `${art}: Nebelschleier nur bei Nebel`);
    }
  }
  // Sonne am Tag genau bei klar, heiter, wolkig, Schauer und Schneeschauer (wie das Symbol)
  const sonne = ARTEN.filter((art) => zustand({ art, tag: true }, L).himmel);
  assert.deepEqual(sonne, ['klar', 'heiter', 'wolkig', 'schauer', 'schneeschauer']);
  // je weiter das Symbol die Sonne nach links oben schiebt, desto weiter links oben und kleiner steht sie
  const H = ['klar', 'heiter', 'wolkig', 'schauer'].map((art) => zustand({ art, tag: true }, L).himmel);
  for (let i = 1; i < H.length; i++) { assert.ok(H[i].u < H[i - 1].u && H[i].v > H[i - 1].v && H[i].r < H[i - 1].r, `Sonne ${i}`); }
  // Regen nach Lage: Niesel wenig, Regen und Schauer viel, Gewitter am meisten; Schnee als Flocken, gefrierender Regen mit Körnern
  assert.ok(FALL.niesel.je[0] * 2 < FALL.regen.je[0]);
  assert.equal(zustand({ art: 'schauer' }, L).fall.je, FALL.regen.je);
  assert.ok(FALL.gewitter.je[0] >= FALL.regen.je[0] && FALL.gewitter.tempo > FALL.regen.tempo);
  assert.equal(FALL.schnee.form, 'flocke'); assert.ok(FALL.schnee.tempo < FALL.regen.tempo / 4, 'Schnee fällt langsam');
  assert.ok(FALL.eis.koerner && FALL.eis.koerner.je[0] > 0);
});

test('Wolken: Zahl aus der Bewölkung (in den Grenzen der Lage), vorn größer, heller, deckender als hinten; Farbe je Lage, nachts dunkler', async () => {
  const { zustand, anzahl, WOLKEN_PLAETZE, WOLKEN_BREITE, WOLKEN_DECK, WOLKEN_HELL, ART, NACHT, bedeckungVon } = await R();
  const L = await lagen();
  // mehr Bewölkung, mehr Wolken (je Ebene nie weniger), höchstens die Plätze je Ebene
  let vorher = -1;
  for (let p = 0; p <= 100; p += 5) {
    const n = zustand({ art: 'wolkig', wolken: p }, L).wolken.length;
    assert.ok(n >= vorher, `${p} %`); vorher = n;
  }
  for (let c = 0; c <= 1.0001; c += 0.05) for (let e = 0; e < 3; e++) assert.ok(anzahl(c, e) >= 0 && anzahl(c, e) <= WOLKEN_PLAETZE[e]);
  assert.deepEqual([0, 1, 2].map((e) => anzahl(1, e)), WOLKEN_PLAETZE);
  // klar ohne Wolken, auch wenn die Bewölkung etwas anderes sagt; bedeckt und Regen immer dicht (mindestens vier vorn)
  assert.equal(zustand({ art: 'klar', wolken: 80 }, L).wolken.length, 0);
  for (const art of ['bedeckt', 'regen', 'gewitter', 'schnee', 'niesel', 'eisregen']) {
    const Z = zustand({ art, wolken: 10 }, L);
    assert.ok(Z.wolken.filter((w) => w.ebene === 0).length >= 4, art);
  }
  assert.equal(bedeckungVon('heiter', null), ART.heiter.bedeckung[2], 'ohne Wert: Vorgabe der Lage');
  assert.equal(bedeckungVon('heiter', 90), ART.heiter.bedeckung[1]);
  // Tiefe: vorn größer, deckender, heller
  for (let e = 1; e < 3; e++) assert.ok(WOLKEN_BREITE[e] < WOLKEN_BREITE[e - 1] && WOLKEN_DECK[e] < WOLKEN_DECK[e - 1] && WOLKEN_HELL[e] < WOLKEN_HELL[e - 1]);
  // Farbe: heiter fast weiß, bedeckt hellgrau, Regen mittelgrau, Gewitter dunkelgrau
  const hell = (art) => { const f = zustand({ art, tag: true }, L).farbe; return (f[0] + f[1] + f[2]) / 3; };
  assert.ok(hell('heiter') > 0.95 && hell('klar') > 0.95 && hell('wolkig') > 0.95);
  assert.ok(hell('bedeckt') > 0.75 && hell('bedeckt') < 0.9);
  assert.ok(hell('regen') > 0.45 && hell('regen') < 0.6);
  assert.ok(hell('gewitter') < 0.4);
  assert.ok(hell('heiter') > hell('bedeckt') && hell('bedeckt') > hell('niesel') && hell('niesel') > hell('regen') && hell('regen') > hell('gewitter'));
  const nacht = zustand({ art: 'bedeckt', tag: false }, L).farbe;
  ART.bedeckt.farbe.forEach((x, i) => nah(nacht[i], x * NACHT[i], 1e-12, `Nacht ${i}`));
  assert.ok(NACHT.every((x) => x < 0.7));
});

test('Wind: Zug der Wolken (0 m/s fast still, ab 10 m/s zügig), ferne Ebenen langsamer; Regen und Schnee umso schräger', async () => {
  const { tempoVon, schraegVon, zustand, wolkenLage, niederschlag, ZUG, HALB, FLAECHE, WIND_VORGABE, windVon } = await R();
  const L = await lagen();
  const pxJeS = (w) => tempoVon(w) * FLAECHE.mit.h;
  assert.ok(pxJeS(0) > 0 && pxJeS(0) < 2, `still: ${pxJeS(0)} px/s`);
  assert.ok(2 * HALB / tempoVon(10) < 10, 'ab 10 m/s in unter 10 s über die Breite');
  for (let w = 0; w < 20; w++) assert.ok(tempoVon(w + 1) >= tempoVon(w) && schraegVon(w + 1) >= schraegVon(w));
  assert.equal(schraegVon(0), 0, 'ohne Wind senkrecht');
  nah(Math.atan(schraegVon(3.2)) * 180 / Math.PI, 10, 1, 'leichter Wind');
  nah(Math.atan(schraegVon(20)) * 180 / Math.PI, 35.6, 1, 'Sturm (Grenze)');
  // ohne Wert, negativ oder kaputt: Vorgabe
  for (const x of [null, undefined, -3, NaN, Infinity, '5']) assert.equal(tempoVon(windVon(x)), tempoVon(WIND_VORGABE), String(x));
  // gleicher Wind: vorn schneller als mitte, mitte schneller als hinten (Maßstab der Tiefe)
  assert.ok(ZUG[0] === 1 && ZUG[1] < 1 && ZUG[2] < ZUG[1]);
  const Z = zustand({ art: 'wolkig', wolken: 70, wind: 5 }, L);
  const a = wolkenLage(Z, 0, 0); const b = wolkenLage(Z, 0.05, 0);
  for (const w of a) { const x = b.find((q) => q.nr === w.nr); nah(x.u - w.u, 0.05 * ZUG[w.ebene], 1e-9, `Wolke ${w.nr}`); }
  // Striche zeigen in Fallrichtung, mit dem Wind schräg nach rechts unten
  for (const wind of [0, 3.2, 12]) {
    const R2 = zustand({ art: 'regen', wind, wolken: 90 }, L);
    const t = niederschlag(R2, wolkenLage(R2, 0, 0), 1.3);
    assert.ok(t.length > 50);
    for (const x of t) { nah(Math.hypot(x.du, x.dv), 1, 1e-9, 'Richtung'); assert.ok(x.dv < 0); nah(-x.du / x.dv, schraegVon(wind), 1e-9, 'Schräge'); }
  }
});

test('Umlauf: Wolken, die rechts hinausziehen, kommen links wieder herein – nur außerhalb des Bildes (mit Regen samt seiner Schleppe)', async () => {
  const { zustand, wolkenLage, HALB, niederschlag, basis, UNTEN } = await R();
  const L = await lagen();
  for (const art of ['wolkig', 'regen', 'schauer', 'gewitter']) {
    const Z = zustand({ art, wolken: 80, wind: 12 }, L);
    let vor = wolkenLage(Z, 0, 0);
    let spruenge = 0;
    for (let k = 1; k <= 800; k++) {
      const jetzt = wolkenLage(Z, k * 0.01, 0);
      for (const w of jetzt) {
        const v = vor.find((q) => q.nr === w.nr);
        if (w.u < v.u) {
          spruenge++;
          const halb = Z.wolken[w.nr].huelle / 2;
          assert.ok(halb >= (Z.wolken[w.nr].breite * 1.035) / 2, 'Hülle umfasst die gequollene Tafel');
          assert.ok(v.u - halb > HALB, `${art}: vorher ganz rechts draußen`);
          assert.ok(w.u + halb + Z.wolken[w.nr].schleppe < -HALB, `${art}: nachher ganz links draußen, auch der schräge Regen`);
        }
      }
      vor = jetzt;
    }
    assert.ok(spruenge > 3, `${art}: ${spruenge} Umläufe`);
  }
  // Regen fällt unter der Wolke: von ihrer Unterkante bis unter den Rand, waagrecht im Vorhang (Breite der Wolke + Schräge)
  const Z = zustand({ art: 'regen', wolken: 95, wind: 6 }, L);
  const wl = wolkenLage(Z, 0.3, 2);
  for (const t of niederschlag(Z, wl, 2)) {
    const oben = Math.max(...wl.filter((q) => q.ebene === t.ebene).map(basis));
    assert.ok(t.v <= oben + 1e-9 && t.v >= UNTEN - 0.013, `v ${t.v}`); // die Wolke schwankt um höchstens 0,012
  }
  // nur die vordere und die mittlere Ebene regnen
  assert.ok(niederschlag(Z, wl, 2).every((t) => t.ebene < 2));
});

test('Niederschlag: Tropfen fallen nach unten und laufen um; Menge je Lage; Schnee als Flocken, gefrierender Regen mit Körnern', async () => {
  const { zustand, wolkenLage, niederschlag, FALL } = await R();
  const L = await lagen();
  const zahlen = (art) => {
    const Z = zustand({ art, wolken: 95, wind: 3 }, L);
    const wl = wolkenLage(Z, 0, 0);
    const erwartet = wl.filter((w) => w.ebene < 2).reduce((s, w) => s + Z.fall.je[w.ebene] + (Z.fall.koerner ? Z.fall.koerner.je[w.ebene] : 0), 0);
    const n = niederschlag(Z, wl, 1);
    assert.equal(n.length, erwartet, art);
    return n;
  };
  assert.ok(zahlen('niesel').length * 2 < zahlen('regen').length);
  assert.ok(zahlen('schnee').every((t) => t.form === 'punkt'));
  const eis = zahlen('eisregen');
  assert.ok(eis.some((t) => t.form === 'punkt') && eis.some((t) => t.form === 'strich'));
  // Fallhöhe fest je Wolke: das leichte Auf und Ab der Wolke ändert das Tempo der Tropfen nicht (sonst sprängen sie nach langer Zeit)
  const fern = zustand({ art: 'regen', wolken: 95, wind: 3 }, L);
  const t1 = niederschlag(fern, wolkenLage(fern, 0, 600), 600); const t2 = niederschlag(fern, wolkenLage(fern, 0, 600.01), 600.01);
  const dv = t1.map((t, i) => t.v - t2[i].v).filter((x) => x > 0 && x < 0.1);
  assert.ok(dv.length > 0.9 * t1.length && Math.max(...dv) < 0.03, `nach 10 min noch gleichmäßig (${Math.max(...dv)})`);
  // in kurzer Zeit fällt fast jeder Tropfen ein Stück nach unten (die übrigen beginnen oben neu)
  const Z = zustand({ art: 'regen', wolken: 95, wind: 3 }, L);
  const wl = wolkenLage(Z, 0, 0);
  const a = niederschlag(Z, wl, 1); const b = niederschlag(Z, wl, 1.02);
  const unten = a.filter((t, i) => b[i].v < t.v).length;
  assert.ok(unten > 0.9 * a.length, `${unten} von ${a.length}`);
  assert.ok(FALL.regen.tempo * 0.02 > 0.02, 'zügig');
  // Grenzfälle: ohne Niederschlag, ohne Zustand
  assert.deepEqual(niederschlag(zustand({ art: 'heiter' }, L), [], 1), []);
  assert.deepEqual(niederschlag(null, [], 1), []);
});

test('Blitz: selten (das erste Mal 1,6 s nach dem Öffnen, dann alle 4 bis 8 s), kurz, gezackter Strahl aus einer vorderen Wolke', async () => {
  const { zustand, wolkenLage, blitz, blitzZeiten, blitzStaerke, BLITZ_ERSTER, BLITZ_DAUER, basis, HALB } = await R();
  const L = await lagen();
  const t = blitzZeiten(200);
  assert.equal(t[0], BLITZ_ERSTER);
  for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 4 && t[i] - t[i - 1] <= 8, `Abstand ${t[i] - t[i - 1]}`);
  assert.ok(BLITZ_DAUER <= 0.5 && blitzStaerke(0.03) > 0.95 && blitzStaerke(BLITZ_DAUER + 0.01) === 0 && blitzStaerke(-0.1) === 0);
  const Z = zustand({ art: 'gewitter', wind: 5 }, L);
  for (const tt of [0, 1, 1.59, 3, 5.5]) assert.equal(blitz(Z, wolkenLage(Z, 0, tt), tt), null, `ruhig bei ${tt}`);
  for (const t0 of t.slice(0, 6)) {
    const wl = wolkenLage(Z, Z.tempo * (t0 + 0.03), t0 + 0.03);
    const b = blitz(Z, wl, t0 + 0.03);
    assert.ok(b && b.staerke > 0.9, `Blitz bei ${t0}`);
    assert.ok(b.strahl.length >= 5);
    const w = wl.filter((q) => q.ebene === 0).sort((p, q) => Math.abs(p.u - b.strahl[0][0]) - Math.abs(q.u - b.strahl[0][0]))[0];
    nah(b.strahl[0][1], basis(w) + 0.04, 1e-9, 'beginnt in der Wolke');
    assert.ok(Math.abs(b.strahl[0][0]) < HALB, 'im Bild');
    for (let i = 1; i < b.strahl.length; i++) assert.ok(b.strahl[i][1] < b.strahl[i - 1][1], 'nach unten');
    const dx = b.strahl.slice(1).map((p, i) => Math.sign(p[0] - b.strahl[i][0]));
    assert.ok(dx.some((s) => s > 0) && dx.some((s) => s < 0), 'gezackt');
  }
  assert.equal(blitz(zustand({ art: 'regen' }, L), [], t[1] + 0.03), null, 'nur bei Gewitter');
});

test('Sterne funkeln leise; Sonne atmet; Kamera: Bildlage und Tiefe passen zusammen; Zeichenfläche höchstens Faktor 2; gleiche Seitenverhältnisse', async () => {
  const { zustand, sterne, atem, ATEM_S, kamera, welt, bild, massstab, TIEFE, pufferMass, FLAECHE, ASPEKT, HALB, STERNE_MAX } = await R();
  const L = await lagen();
  const Z = zustand({ art: 'klar', tag: false }, L);
  assert.ok(Z.sterne.length > 0.8 * STERNE_MAX && Z.sterne.length <= STERNE_MAX);
  for (const s of Z.sterne) {
    assert.ok(Math.abs(s.u) < HALB && Math.abs(s.v) < 0.5);
    assert.ok(Math.hypot(s.u - Z.himmel.u, s.v - Z.himmel.v) >= Z.himmel.groesse * 0.62, 'nicht vor dem Mond');
  }
  const hell = Z.sterne.map((s) => s.hell);
  for (let T = 0; T < 10; T += 0.37) sterne(Z, T).forEach((s, i) => assert.ok(s.deck >= 0.55 * hell[i] - 1e-12 && s.deck <= hell[i] + 1e-12));
  assert.ok(zustand({ art: 'klar', tag: false, wolken: 100 }, L).sterne.length <= Z.sterne.length);
  assert.ok(Math.abs(atem(0) - 0.5) < 1e-12 && Math.abs(atem(ATEM_S / 4) - 1) < 1e-12 && ATEM_S >= 5);
  const K = kamera();
  for (const y of Object.values(TIEFE)) {
    for (const [u, v] of [[0, 0], [HALB, 0.5], [-HALB, -0.5], [0.3, -0.2]]) {
      const b = bild(K.vp, welt(u, v, y));
      nah(b[0], u, 1e-5, `u in ${y}`); nah(b[1], v, 1e-5, `v in ${y}`);
    }
    nah(massstab(y), 4 / (4 + y), 1e-12, 'Maßstab');
  }
  assert.ok(massstab(TIEFE.hinten) < massstab(TIEFE.mitte) && massstab(TIEFE.mitte) < massstab(TIEFE.vorn));
  nah(FLAECHE.mit.b / FLAECHE.mit.h, ASPEKT, 1e-9, 'mit');
  nah(FLAECHE.ohne.b / FLAECHE.ohne.h, ASPEKT, 0.002, 'ohne');
  assert.deepEqual(pufferMass(1, 1, FLAECHE.mit), { b: 336, h: 178, f: 1 });
  assert.deepEqual(pufferMass(1, 3, FLAECHE.mit), { b: 672, h: 356, f: 2 });
  assert.deepEqual(pufferMass(0.6, 2.5, FLAECHE.ohne), { b: 720, h: 382, f: 1.2 });
  assert.deepEqual(pufferMass(undefined, undefined, FLAECHE.mit), { b: 336, h: 178, f: 1 });
});

test('Grenzfälle ohne Werte: ohne Lage leer (dann der Ring); ohne Bewölkung, Wind, Tag die Vorgaben; gleiche Eingabe, gleiche Szene', async () => {
  const { zustand, LEER, wolkenLage, sterne, nebelLage, tempoVon, WIND_VORGABE, ART } = await R();
  const L = await lagen();
  for (const s of [null, undefined, {}, { art: null }, { art: 'hagel' }, { art: 'toString' }, { art: 5 }, 'regen']) assert.equal(zustand(s, L), LEER, JSON.stringify(s));
  assert.equal(zustand({ art: 'regen' }, null), LEER, 'ohne Tabelle');
  assert.equal(LEER.laeuft, false);
  assert.deepEqual(wolkenLage(LEER, 1, 1), []); assert.deepEqual(sterne(LEER, 1), []); assert.deepEqual(nebelLage(LEER, 1), []);
  const Z = zustand({ art: 'wolkig' }, L);
  assert.equal(Z.tag, true, 'ohne Angabe Tag');
  assert.equal(Z.bedeckung, ART.wolkig.bedeckung[2]);
  assert.equal(Z.tempo, tempoVon(WIND_VORGABE));
  assert.equal(Z.alt, false); assert.equal(zustand({ art: 'wolkig', alt: true }, L).alt, true);
  assert.deepEqual(zustand({ art: 'gewitter', wolken: 90, wind: 4, tag: false }, L), zustand({ art: 'gewitter', wolken: 90, wind: 4, tag: false }, L));
});

test('Modell der Ansicht (detailmodell.mjs): Szene mit Lage und Tag/Nacht wie das Symbol, Bewölkung und Wind; nicht in der Form', async () => {
  const { baueDetail, form } = await import('../seite/detailmodell.mjs');
  const s = vorlage('stand_wd');
  const m = baueDetail(s, 'wetter');
  assert.deepEqual(m.szene, { art: m.himmel.art, tag: m.himmel.tag, wolken: s.detail.wetter.wolken, wind: s.detail.wetter.wind, alt: false });
  assert.equal(m.szene.art, 'regen'); assert.equal(m.szene.tag, false);
  const d = vorlage('stand_detail');
  const md = baueDetail(d, 'wetter');
  assert.equal(md.szene.art, 'wolkig'); assert.equal(md.szene.tag, true, 'Tag aus dem Kopf (stand.wetter.tag)');
  const anders = JSON.parse(JSON.stringify(s)); anders.detail.wetter.wind = 14; anders.detail.wetter.wolken = 20;
  const ma = baueDetail(anders, 'wetter');
  assert.equal(form(ma), form(m), 'neuer Wind, neue Bewölkung: gleicher Aufbau (nur die Szene läuft mit)');
  assert.deepEqual([ma.szene.wind, ma.szene.wolken], [14, 20]);
  const leer = baueDetail({ t: s.t, detail: null, meldungen: [] }, 'wetter');
  assert.deepEqual(leer.szene, { art: null, tag: true, wolken: null, wind: null, alt: false });
  const kaputt = JSON.parse(JSON.stringify(s)); kaputt.detail.wetter.wind = 'viel'; kaputt.detail.wetter.wolken = NaN;
  assert.deepEqual([baueDetail(kaputt, 'wetter').szene.wind, baueDetail(kaputt, 'wetter').szene.wolken], [null, null]);
});

// ---------- Seite: Attrappen (WebGL ohne Zeichnen, Bilder mit festen Maßen, Bildschleife von Hand)
function seite({ gl = glAttrappe().gl, bilder = 'ok', stufe = 'voll', standbild = false } = {}) {
  const rafs = []; let zuege = 0;
  const gz = gl ? new Proxy(gl, { get: (t, n) => (n === 'drawArrays' ? () => { zuege++; } : t[n]) }) : null;
  const knoten = () => ({ kinder: [], style: {}, firstChild: null, parentNode: null, hoerer: {},
    addEventListener(t, f) { this.hoerer[t] = f; }, removeEventListener() {},
    insertBefore(k) { this.kinder.unshift(k); this.firstChild = this.kinder[0]; k.parentNode = this; return k; },
    appendChild(k) { this.kinder.push(k); this.firstChild = this.kinder[0]; k.parentNode = this; if (k.weg && k.laden) k.laden(); return k; },
    removeChild(k) { this.kinder = this.kinder.filter((x) => x !== k); this.firstChild = this.kinder[0] || null; k.parentNode = null; return k; } });
  const masse = (w) => (/mond/.test(w) ? [256, 256] : bilder === 'klein' ? [256, 192] : [512, 384]);
  const cv = { getContext: (t) => (t === '2d' ? { drawImage() {} } : gz), addEventListener() {}, removeEventListener() {}, parentNode: null, width: 300, height: 150, style: {}, className: '' };
  class Bild {
    constructor() { this.naturalWidth = 0; this.naturalHeight = 0; this.onload = null; this.onerror = null; }
    set src(w) {
      this.weg = w;
      setImmediate(() => {
        if (bilder === 'fehlt' && /wolke3/.test(w)) { if (this.onerror) this.onerror(); return; }
        [this.naturalWidth, this.naturalHeight] = masse(w);
        if (this.onload) this.onload();
      });
    }
  }
  const box = knoten();
  const img = () => {
    const k = knoten();
    Object.defineProperty(k, 'src', { set(w) { k.weg = w; k.laden = () => setImmediate(() => { [k.naturalWidth, k.naturalHeight] = masse(w); (k.hoerer.load || (() => {}))(); }); } });
    return k;
  };
  const doc = { hidden: false, createElement: (t) => (t === 'canvas' ? cv : t === 'img' ? img() : knoten()) };
  const win = { requestAnimationFrame(f) { rafs.push(f); return rafs.length; }, cancelAnimationFrame() {}, devicePixelRatio: 1, Image: Bild };
  const bild = () => { const f = rafs.splice(0).pop(); if (f) f(16 * (++bild.n)); return !!f; };
  bild.n = 0;
  return { doc, win, box, cv, bild, rafs, zuege: () => zuege, st: { stufe } };
}
const auftrag = (s, z, extra = {}) => ({ doc: s.doc, win: s.win, box: s.box, flaeche: null, szene: { art: 'regen', tag: true, wolken: 90, wind: 5 },
  stufe: () => s.st.stufe, massstab: () => 1, standbild: false, rueckfall: () => { z.rueckfall++; }, rueckfallWeg: () => { z.weg++; }, ...extra });

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, detail.mjs zeigt dann den Ring mit Symbol und Temperatur genau wie bisher', async () => {
  const W = await import('../seite/wetter3d.mjs');
  for (const getContext of [undefined, () => null, () => { throw new Error('nein'); }]) {
    const s = seite();
    s.cv.getContext = getContext;
    const z = { rueckfall: 0, weg: 0 };
    assert.equal(W.erzeuge(auftrag(s, z)), null);
    assert.deepEqual(z, { rueckfall: 0, weg: 0 }, 'den Rückfall baut der Aufrufer');
    assert.equal(s.rafs.length, 0, 'keine Bildschleife');
  }
  const s = seite(); s.doc.createElement = () => null;
  assert.equal(W.erzeuge(auftrag(s, { rueckfall: 0, weg: 0 })), null);
  const det = ohneKommentare(lies('detail.mjs'));
  const teil = det.slice(det.indexOf('function wetterSzene('), det.indexOf('BAU.wetter = '));
  assert.match(teil, /o\.we3d = w;\s*if \(!w\) rueckfall\(\);/);
  assert.match(teil, /catch \(e\) \{ console\.error\('Wetter 3D:', e\); w = null; \}/);
  assert.match(teil, /const leer = !m\.szene \|\| !WETTER_LAGE\[m\.szene\.art\];/, 'ohne bekannte Lage: gleich der Ring');
  // der Ring wie bisher: gleicher Held, Temperatur mit denselben Werten wie vor der Szene
  assert.match(teil, /ring = heldWetter\(o, m, L\.cx, L\.cy, L\.R, kw, hoch\)\.box;/);
  assert.match(teil, /if \(imRing\) \{\s*wert\(o, hk, L\.cx, L\.cy \+ RL\.top - hoch, m\.werte\.haupt, \{ gr: RL\.gr, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 204 \* L\.R \/ 150, wortRing: m\.wortRing \}\);/);
  assert.match(teil, /ebene\.insertBefore\(ring, box\);/);
  assert.match(teil, /box\.style\.visibility = 'hidden';\s*haupt\(true\);/);
  // heldWetter und die Werte darunter unverändert
  assert.match(det, /function heldWetter\(o, m, cx, cy, R, kw, hoch = 0\) \{/);
  assert.match(det, /n\.push\(wert\(o, ebene, 40 \+ \(i % 3\) \* 124, 364 \+ Math\.floor\(i \/ 3\) \* 76, m\.werte\[k\], \{ gr: 32, schluessel: k \}\)\);/);
  assert.match(det, /n\.push\(wert\(o, ebene, 640 \+ \(i - \(JETZT\.length - 1\) \/ 2\) \* \(JETZT\.length > 4 \? 230 : 250\), 560, m\.werte\[k\], \{ ausr: 'mitte', breite: 220, schluessel: k \}\)\);/);
});

test('Rückfall bei Ladefehler oder falschen Maßen der Bilder: der Ring bleibt, kein Fehlerdialog, Kontext frei; geladen: Ring weg, 3D läuft', async () => {
  for (const bilder of ['fehlt', 'klein']) {
    const W = await import(`../seite/wetter3d.mjs?fall=${bilder}`);
    const { gl, z: g } = glAttrappe();
    const s = seite({ gl, bilder });
    const z = { rueckfall: 0, weg: 0 };
    const w = W.erzeuge(auftrag(s, z));
    assert.ok(w, 'WebGL da: erst der Ring, bis die Bilder da sind');
    assert.equal(z.rueckfall, 1);
    await warte();
    assert.deepEqual(z, { rueckfall: 1, weg: 0 }, `${bilder}: der Ring bleibt`);
    assert.equal(w.aktiv, false);
    assert.equal(g.frei, 1, 'Kontext freigegeben');
    assert.equal(s.cv.width, 1);
    w.ende();
  }
  const W = await import('../seite/wetter3d.mjs?fall=gut');
  const { gl, z: g } = glAttrappe();
  const s = seite({ gl });
  const z = { rueckfall: 0, weg: 0 };
  const w = W.erzeuge(auftrag(s, z));
  await warte();
  assert.deepEqual(z, { rueckfall: 1, weg: 1 }, 'Ring nur, bis die Bilder da sind');
  assert.equal(w.aktiv, true);
  assert.equal(g.tex.length, 7, 'sechs Wolken und der Mond als Textur');
  assert.deepEqual(g.texParameter, { TEXTURE_MIN_FILTER: 'LINEAR', TEXTURE_MAG_FILTER: 'LINEAR', TEXTURE_WRAP_S: 'CLAMP_TO_EDGE', TEXTURE_WRAP_T: 'CLAMP_TO_EDGE' });
  assert.equal(g.pixelStore.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true, 'vorab multipliziert');
  assert.equal(g.mipmaps, 0);
  assert.equal(s.box.kinder[0], s.cv, 'Fläche im Kasten');
  assert.equal(s.cv.style.pointerEvents, 'none');
  // ein zweites Öffnen braucht die Bilder nicht neu (einmal je Seite behalten): sofort 3D, kein Ring
  const s2 = seite();
  const z2 = { rueckfall: 0, weg: 0 };
  const w2 = W.erzeuge(auftrag(s2, z2));
  assert.equal(w2.aktiv, true); assert.deepEqual(z2, { rueckfall: 0, weg: 0 });
  w.ende(); w2.ende();
  assert.equal(g.frei, 1);
});

test('Bildschleife: läuft nur in Stufe „voll“; „ruhig“ und „aus“ ein ruhiges Bild; verborgen, geschlossen oder Kontext verloren: nichts mehr', async () => {
  const W = await import('../seite/wetter3d.mjs?fall=schleife');
  const s = seite({ stufe: 'voll' });
  const z = { rueckfall: 0, weg: 0 };
  const w = W.erzeuge(auftrag(s, z));
  await warte();
  assert.equal(w.aktiv, true);
  for (let i = 0; i < 5; i++) assert.ok(s.bild(), `voll: Bild ${i}`);
  assert.ok(s.zuege() > 10, 'gezeichnet');
  s.st.stufe = 'ruhig';
  s.bild(); // dieses Bild noch, danach keins mehr
  assert.equal(s.rafs.length, 0, 'ruhig: steht');
  w.stufe(); assert.equal(s.rafs.length, 1, 'Wechsel der Stufe: ein Bild');
  s.bild(); assert.equal(s.rafs.length, 0);
  w.setze({ art: 'schnee', tag: false, wolken: 80, wind: 2 }); assert.equal(s.rafs.length, 1, 'neue Werte: ein Bild');
  assert.equal(w.zustand.art, 'schnee');
  s.bild(); assert.equal(s.rafs.length, 0);
  s.st.stufe = 'voll'; w.stufe(); s.bild(); assert.equal(s.rafs.length, 1, 'wieder voll: läuft');
  s.doc.hidden = true; s.bild(); assert.equal(s.rafs.length, 0, 'verborgen: steht');
  w.stufe(); assert.equal(s.rafs.length, 0, 'verborgen: auch kein einzelnes Bild');
  s.doc.hidden = false; w.stufe(); assert.equal(s.rafs.length, 1);
  w.ende(); s.bild();
  assert.equal(s.rafs.length, 0, 'geschlossen: keine Schleife');
  assert.equal(w.aktiv, false);
  // Kontext verloren: Ring, keine Schleife
  const { gl } = glAttrappe();
  let verloren = false;
  const gv = new Proxy(gl, { get: (t, n) => (n === 'isContextLost' ? () => verloren : t[n]) });
  const s2 = seite({ gl: gv });
  const z2 = { rueckfall: 0, weg: 0 };
  const w2 = W.erzeuge(auftrag(s2, z2));
  await warte();
  verloren = true; s2.bild();
  assert.deepEqual(z2, { rueckfall: 1, weg: 0 }, 'Ring wieder da');
  assert.equal(w2.aktiv, false); assert.equal(s2.rafs.length, 0);
});

test('Standbild: Bilder als <img> im Kasten (halten das Ladeereignis auf), ein Bild zur Zeit t auf einer 2D-Fläche, danach Kontext frei', async () => {
  const W = await import('../seite/wetter3d.mjs?fall=standbild');
  const { gl, z: g } = glAttrappe();
  const s = seite({ gl });
  const z = { rueckfall: 0, weg: 0 };
  const w = W.erzeuge(auftrag(s, z, { standbild: true }));
  assert.equal(z.rueckfall, 0, 'kein Ring im Standbild');
  assert.equal(s.box.kinder.filter((k) => k.weg).length, 7, 'sieben unsichtbare Bilder im Kasten');
  w.stelle(4); // noch unterwegs: gemerkt
  await warte();
  assert.equal(s.box.kinder.filter((k) => k.weg).length, 0, 'Bilder wieder heraus');
  assert.equal(w.aktiv, false, 'nach dem Bild ist das 3D zu');
  assert.equal(g.frei, 1);
  assert.equal(s.rafs.length, 0, 'keine Bildschleife im Standbild');
});

test('Quelltext: WebGL von Hand; Bildschleife nur in wetter3d.mjs, laufend nur in „voll“; kein Ziehen; Shader highp ohne Rauschen aus sin(); Ansicht räumt 3D auf', () => {
  const w = ohneKommentare(lies('wetter3d.mjs'));
  const r = ohneKommentare(lies('wetter3dmodell.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wetter3dmodell.mjs', './wp3d.mjs', './stern.mjs']);
  assert.deepEqual([...r.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wp3dmodell.mjs']);
  assert.match(r, /import \{ mal, blick, kegel \} from '\.\/wp3dmodell\.mjs';/, 'Matrizen aus wp3dmodell.mjs');
  assert.match(w, /import \{ programm \} from '\.\/wp3d\.mjs';/);
  assert.doesNotMatch(r, /\b(document|window|requestAnimationFrame|setTimeout|setInterval|fetch|Image|location)\b/);
  for (const verboten of [/innerHTML/, /setInterval/, /setTimeout/, /eval\(/, /new Function/, /['"]filter['"]|style\.filter/, /toDataURL|data:/, /pointerdown|pointermove|setPointerCapture/]) assert.doesNotMatch(w, verboten);
  assert.match(w, /requestAnimationFrame\(bild\)/);
  assert.doesNotMatch(ohneKommentare(lies('detail.mjs')), /requestAnimationFrame/);
  assert.match(w, /const laeuftSelbst = \(\) => !a\.standbild && a\.stufe\(\) === 'voll' && Z\.laeuft;/);
  assert.match(w, /if \(laeuftSelbst\(\)\) \{ uhr\.T \+= dt; uhr\.weg \+= dt \* Z\.tempo; \}/);
  assert.match(w, /if \(tot \|\| !aktiv \|\| a\.standbild \|\| raf \|\| doc\.hidden\) return;/);
  assert.match(w, /const dt = letztes \? Math\.min\(0\.1, Math\.max\(0, \(ms - letztes\) \/ 1000\)\) : 0;/);
  assert.match(w, /preserveDrawingBuffer: !!a\.standbild/);
  assert.equal((w.match(/getContext\('2d'\)/g) || []).length, 1);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  assert.match(w, /pointerEvents: 'none'/);
  assert.match(w, /const ext = gl\.getExtension\('WEBGL_lose_context'\);\s*if \(ext\) ext\.loseContext\(\);/);
  assert.doesNotMatch(w, /generateMipmap/);
  // Shader: highp, kein mediump; kein Rauschen aus sin() (fract(sin …)); vorab multipliziertes Alpha, Farbe nie über Alpha
  assert.doesNotMatch(w, /mediump/);
  assert.equal((w.match(/precision highp float;/g) || []).length, 3);
  assert.doesNotMatch(w, /fract\(\s*sin/);
  assert.match(w, /c = min\(grau\(c\), vec3\(t\.a\)\);\s*gl_FragColor = vec4\(c \* m, t\.a \* m\);/);
  assert.match(w, /gl_FragColor = vec4\(grau\(pow\(vF\.rgb, vec3\(1\.0 \/ 2\.2\)\)\) \* a, a\);/);
  // Standbild: ein Bild zur Zeit t, Zug = Tempo × t
  const stelle = w.slice(w.indexOf('stelle(t) {'), w.indexOf('ende() { ende(); }'));
  assert.match(stelle, /if \(!bereit\) \{ spaeter = t; return; \}/);
  assert.match(stelle, /zeichne\(\{ T, weg: Z\.tempo \* T \}\);/);
  // detail.mjs: Schließen, Ruhen und Neubau beenden das 3D, Stufe, neue Werte und Standbild gehen weiter; kein Blickwinkel
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /function aufraeumen\(\) \{[\s\S]*?if \(o\.we3d\) \{ o\.we3d\.ende\(\); o\.we3d = null; \}/);
  assert.match(det, /function baueAnsicht\(o, m, T\) \{[\s\S]*?if \(o\.we3d\) \{ o\.we3d\.ende\(\); o\.we3d = null; \}/);
  assert.match(det, /if \(offen\.we3d\) offen\.we3d\.stufe\(\);/);
  assert.match(det, /if \(o\.we3d\) o\.we3d\.stelle\(lokal - auf\);/);
  assert.match(det, /if \(o\.art === 'wetter' && o\.we3d\) o\.we3d\.setze\(m\.szene\);/);
  assert.match(det, /standbild: !!o\.gefroren,/);
  // wächst aus dem Wettersymbol im Kopf; das Kopf-Wetter blendet beim Schließen wieder ein
  const teil = det.slice(det.indexOf('function wetterSzene('), det.indexOf('BAU.wetter = '));
  assert.match(teil, /const tx = WETTER_SYMBOL\.x - F\.x - \(F\.b \* s0\) \/ 2; const ty = WETTER_SYMBOL\.y - F\.y - \(F\.h \* s0\) \/ 2;/);
  assert.match(teil, /o\.zuletzt\.push\(\{ el: box, frames: \[\{ opacity: 1 \}, \{ opacity: 0 \}\] \}\);/);
  assert.match(teil, /if \(kw && !o\.ausKopf\.includes\(kw\.g\)\) o\.ausKopf\.push\(kw\.g\);/);
  assert.match(teil, /o\.felder\.haupt\.ohneRing = true;/, 'beim Auffrischen kein Wort nach der Ringform');
});

test('Lage: Szene, Temperatur und Werte überdecken sich nicht; die Szene bleibt links der Achsen des Verlaufs; ohne Verlauf mittig', async () => {
  const { FLAECHE } = await R();
  const det = ohneKommentare(lies('detail.mjs'));
  const json = (text) => JSON.parse(text.replace(/(\w+):/g, '"$1":'));
  const ZA = json(/const WE_ZAHL = (\{[^\n]*\});/.exec(det)[1]);
  const WV = json(/const WV = (\{[^}]*\});/.exec(det)[1]);
  const M = FLAECHE.mit; const O = FLAECHE.ohne;
  // mit Verlauf: Szene unter dem Kopf (84) und links der Achsenbeschriftung (X − 84 = 356), Temperatur darunter, Werte ab 364
  assert.ok(M.y >= 86 && M.x >= 0 && M.x + M.b <= WV.X - 84, 'links der Achsen');
  assert.ok(ZA.mit.y >= M.y + M.h + 6, 'Temperatur unter der Szene');
  assert.ok(ZA.mit.y + ZA.mit.gr <= 364 - 20, 'über der ersten Reihe der Werte');
  nah(ZA.mit.cx - ZA.mit.breite / 2, M.x + 4, 4, 'links bündig mit der Szene');
  assert.ok(ZA.mit.cx + ZA.mit.breite / 2 <= WV.X - 84, 'Wort bricht vor den Achsen um');
  // ohne Verlauf: Szene mittig über der Temperatur, beide über der Zeile der Werte (560)
  nah(O.x + O.b / 2, 640, 0.5, 'mittig');
  assert.ok(O.y >= 86 && ZA.ohne.y >= O.y + O.h + 6 && ZA.ohne.y + ZA.ohne.gr <= 560 - 30);
  assert.equal(ZA.ohne.cx, 640);
  // die Szene ersetzt den Ring: mit Verlauf etwa x 20–360, y 96–340
  assert.ok(M.x <= 30 && M.x + M.b >= 340 && M.y <= 100 && M.y + M.h <= 300);
});

test('Vorlagen stand_we_*: nur das Wetter von stand_wd abgewandelt, in LIESMICH.md eingetragen', () => {
  const basis = vorlage('stand_wd');
  const liesmich = fs.readFileSync(path.join(__dirname, 'vorlagen', 'LIESMICH.md'), 'utf8');
  const namen = fs.readdirSync(path.join(__dirname, 'vorlagen')).filter((n) => /^stand_we_[a-z_]+\.json$/.test(n)).map((n) => n.slice(0, -5));
  assert.ok(namen.length >= 15);
  for (const n of namen) {
    const s = vorlage(n);
    assert.ok(liesmich.includes(n) || liesmich.includes('stand_we_*'), `${n} in LIESMICH.md`);
    const ohne = (x) => { const k = JSON.parse(JSON.stringify(x)); delete k.wetter; delete k.detail.wetter; return k; };
    assert.deepEqual(ohne(s), ohne(basis), `${n}: außer dem Wetter wie stand_wd`);
    const erlaubt = ['code', 'tag', 'wolken', 'wind', 'temp', 'verlauf', 'tage'];
    for (const k of Object.keys(s.detail.wetter)) if (!erlaubt.includes(k)) assert.deepEqual(s.detail.wetter[k], basis.detail.wetter[k], `${n}: detail.wetter.${k}`);
    for (const k of Object.keys(s.wetter)) if (!['code', 'tag', 'wolken', 'temp'].includes(k)) assert.deepEqual(s.wetter[k], basis.wetter[k], `${n}: wetter.${k}`);
    assert.equal(s.wetter.code, s.detail.wetter.code); assert.equal(s.wetter.tag, s.detail.wetter.tag);
  }
});
