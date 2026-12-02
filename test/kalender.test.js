'use strict';
// Kalender (seite/kalendermodell.mjs, Zeichnung in seite/detailzusatz.mjs, Öffnen und Wischen in seite/detail.mjs): Monatsblatt
// für Dezember 2026 und Januar 2027 (Wochentag des Ersten, Zahl der Zeilen, Abholtage mit ihren Arten), Gruppierung je Tag,
// „Termine bekannt bis“, Wischen, Öffnen über Datumsfläche und Tonnen, ohne Termine; Quelltext-Regeln wie bei den übrigen Ansichten.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const K = () => import('../seite/kalendermodell.mjs');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', n), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const T = (art, tag, in_tagen, sorte) => ({ art, tag, in_tagen, sorte });
const BIO = '#9a6a3a'; const GELB = '#e8c53a'; const PAPIER = '#4a90d9'; const REST = '#8e8e8e';
// wie die Probe: Mi 02.12.2026 16:50, Kalender des Entsorgers bis Do 17.12.
const JETZT = new Date(2026, 11, 2, 16, 50).getTime();
const PROBE = [T('Bioabfall', '2026-12-04', 2, 'bio'), T('Gelbe Tonne', '2026-12-04', 2, 'gelb'), T('Papier', '2026-12-05', 3, 'papier'),
  T('Bioabfall', '2026-12-17', 15, 'bio'), T('Restabfall', '2026-12-17', 15, 'rest')];
const stand = (termine = PROBE, alt = false, t = JETZT) => ({ t, abfall: { termine, alt }, meldungen: [] });

test('Monatsblatt Dezember 2026: beginnt Dienstag, fünf Zeilen, heute umrandet, 1.12. vergangen, Abholtage mit ihren Arten', async () => {
  const { modell } = await K();
  const m = modell(stand());
  const b = m.monate[0];
  assert.equal(b.titel, 'Dezember 2026');
  assert.equal(b.erster, 1, 'Di (0 = Mo)');
  assert.equal(b.zeilen, 5);
  assert.equal(b.zellen.length, 31);
  const z = (d) => b.zellen[d - 1];
  assert.deepEqual([z(1).spalte, z(1).zeile, z(1).x, z(1).y], [1, 0, 172, 194], 'Lage wie in der Probe');
  assert.deepEqual([z(31).spalte, z(31).zeile, z(31).x, z(31).y], [3, 4, 348, 490]);
  assert.deepEqual(b.zellen.filter((x) => x.heute).map((x) => x.d), [2]);
  assert.deepEqual(b.zellen.filter((x) => x.vergangen).map((x) => x.d), [1]);
  assert.deepEqual(b.zellen.filter((x) => x.abholung).map((x) => [x.d, x.farben]), [[4, [BIO, GELB]], [5, [PAPIER]], [17, [BIO, REST]]]);
  assert.deepEqual(b.zellen.filter((x) => x.wochenende).map((x) => x.d), [5, 6, 12, 13, 19, 20, 26, 27]);
  assert.equal(b.bekannt, 'Termine bekannt bis Do 17.12.', 'der Kalender des Entsorgers reicht nicht bis zum 31.');
  assert.equal(b.wisch, 'wischen: Januar ›');
  assert.equal(b.wischZiel, 1);
});

test('Monatsblatt Januar 2027: beginnt Freitag, fünf Zeilen, nichts vergangen, keine Abholtage (nichts erfunden), „Termine bekannt bis“', async () => {
  const { modell } = await K();
  const b = modell(stand()).monate[1];
  assert.equal(b.titel, 'Januar 2027');
  assert.equal(b.erster, 4, 'Fr');
  assert.equal(b.zeilen, 5);
  assert.equal(b.zellen.length, 31);
  assert.ok(b.zellen.every((x) => !x.heute && !x.vergangen && !x.abholung && x.farben.length === 0));
  assert.deepEqual([b.zellen[0].x, b.zellen[0].y], [436, 194]);
  assert.equal(b.bekannt, 'Termine bekannt bis Do 17.12.');
  assert.equal(b.wisch, '‹ Dezember');
  assert.equal(b.wischZiel, 0);
});

test('Monatsblatt: sechs Zeilen (November 2026), vier Zeilen (Februar 2027), Jahreswechsel, höchstens drei Tonnen je Tag', async () => {
  const { blatt, monat, heuteAus, BLATT } = await K();
  const nov = blatt(2026, 10, '2026-11-29', new Map(), null);
  assert.deepEqual([nov.erster, nov.zeilen, nov.zellen.length], [6, 6, 30]);
  assert.equal(nov.bekanntY, BLATT.zeile0 + 5 * BLATT.zeile + BLATT.zelleH + BLATT.bekanntDy);
  const feb = blatt(2027, 1, '2026-12-02', new Map(), null);
  assert.deepEqual([feb.erster, feb.zeilen, feb.zellen.length], [0, 4, 28]);
  assert.equal(feb.bekannt, null, 'ohne bekannte Termine kein Hinweis unter dem Blatt');
  assert.deepEqual(monat(heuteAus(JETZT), 1), { j: 2027, m: 0 });
  assert.deepEqual(monat({ j: 2026, m: 5 }, 1), { j: 2026, m: 6 });
  const viele = new Map([['2026-12-09', [GELB, BIO, PAPIER, REST, GELB].map((farbe, i) => ({ art: `A${i}`, farbe }))]]);
  assert.deepEqual(blatt(2026, 11, '2026-12-02', viele, '2026-12-31').zellen[8].farben, [GELB, BIO, PAPIER]);
  assert.equal(blatt(2026, 11, '2026-12-02', viele, '2026-12-31').bekannt, null, 'bekannt bis zum Monatsende: kein Hinweis');
  assert.equal(blatt(2026, 11, '2026-12-02', viele, '2027-01-05').bekannt, null);
});

test('Nächste Abholungen: je Tag eine Gruppe (Datum groß, Abstand rechts, je Art Tonne und Name), Lage wie in der Probe', async () => {
  const { modell } = await K();
  const m = modell(stand());
  assert.equal(m.ueberschrift, 'Nächste Abholungen');
  assert.deepEqual(m.liste.map((g) => [g.datum, g.wann, g.bald, g.arten.map((a) => [a.art, a.farbe])]), [
    ['Fr 04.12.', 'übermorgen', true, [['Bioabfall', BIO], ['Gelbe Tonne', GELB]]],
    ['Sa 05.12.', 'in 3 Tagen', false, [['Papier', PAPIER]]],
    ['Do 17.12.', 'in 15 Tagen', false, [['Bioabfall', BIO], ['Restabfall', REST]]],
  ]);
  // Striche bei 160, 284, 378; Grundlinie des Tages 40 darunter; Arten im Abstand 30 (kalender.html)
  assert.deepEqual(m.liste.map((g) => [g.strichY, g.kopfY, g.arten.map((a) => a.y)]), [[160, 200, [230, 260]], [284, 324, [354]], [378, 418, [448, 478]]]);
  const heute = modell(stand([T('Restabfall', '2026-12-02', 0, 'rest'), T('Papier', '2026-12-03', 1, 'papier')]));
  assert.deepEqual(heute.liste.map((g) => [g.wann, g.bald]), [['heute', true], ['morgen', true]]);
});

test('Nächste Abholungen: so viele Gruppen, wie bis zur unteren Kante passen; Gruppen nur ganz', async () => {
  const { modell, LISTE, listeLage } = await K();
  const tag = (i) => `2026-12-${String(3 + i).padStart(2, '0')}`;
  const zwanzig = Array.from({ length: 20 }, (_, i) => T(i % 2 ? 'Papier' : 'Bioabfall', tag(i), i + 1, i % 2 ? 'papier' : 'bio'));
  const m = modell(stand(zwanzig));
  assert.equal(m.liste.length, 6, '160 + 6 × 94 = 724 ≤ 752, die siebte reichte bis 818');
  const letzte = m.liste[m.liste.length - 1];
  assert.ok(letzte.arten[letzte.arten.length - 1].y + 10 < LISTE.unten);
  // eine Gruppe mit zwei Arten passt nicht mehr ganz: sie entfällt
  const g = (n) => ({ tag: 'x', datum: 'x', wann: 'x', bald: false, arten: Array.from({ length: n }, () => ({ art: 'A', farbe: BIO })) });
  const l = listeLage([g(1), g(1), g(1), g(1), g(1), g(1), g(2)]);
  assert.equal(l.gruppen.length, 6);
  // passt schon die erste nicht ganz: deren erste Arten
  const riesig = listeLage([g(30), g(1)]);
  assert.equal(riesig.gruppen.length, 1);
  assert.ok(riesig.gruppen[0].arten.length < 30 && riesig.endeY <= LISTE.unten);
});

test('Ohne Termine, ohne Abfallkalender, ohne Verbindung: Monatsblatt ohne Abholtage, rechts „keine Termine bekannt“; ohne Zeit kein Kalender', async () => {
  const { modell } = await K();
  const { ohneVerbindung } = await import('../seite/modell.mjs');
  for (const s of [stand([]), { t: JETZT, abfall: null }, { t: JETZT }, ohneVerbindung(stand())]) {
    const m = modell(s);
    assert.ok(m, JSON.stringify(s).slice(0, 60));
    assert.equal(m.leer, 'keine Termine bekannt');
    assert.deepEqual(m.liste, []);
    assert.equal(m.kopfTonnen, 0);
    assert.ok(m.monate.every((b) => b.bekannt === null && b.zellen.every((z) => !z.abholung)));
    assert.equal(m.monate[0].zellen.filter((z) => z.heute).length, 1);
  }
  for (const s of [null, {}, { t: 'x' }, { t: NaN }]) assert.equal(modell(s), null);
});

test('Alter Kalender: Hinweis in der Überschrift, Tonnen grau, Abstand grau; Form wechselt mit Tag, Terminen und alt, nicht mit der Uhrzeit', async () => {
  const { modell } = await K();
  const m = modell(stand(PROBE, true));
  assert.equal(m.ueberschrift, 'Nächste Abholungen · Kalender nicht aktuell');
  assert.ok(m.liste.every((g) => g.bald === false && g.arten.every((a) => a.farbe === REST)));
  assert.ok(m.monate[0].zellen.filter((z) => z.abholung).every((z) => z.farben.every((f) => f === REST)));
  const f = modell(stand()).form;
  assert.equal(modell(stand(PROBE, false, JETZT + 3 * 3600000)).form, f, 'gleicher Tag');
  assert.notEqual(modell(stand(PROBE, false, JETZT + 8 * 3600000)).form, f, 'nächster Tag');
  assert.notEqual(modell(stand(PROBE.slice(1))).form, f);
  assert.notEqual(m.form, f);
});

test('Wischen: nach links der nächste Monat, nach rechts zurück; mehr als zwei Monate gibt es nicht', async () => {
  const { nachbar, SEITEN } = await K();
  assert.equal(SEITEN, 2);
  assert.equal(nachbar(0, -120), 1);
  assert.equal(nachbar(1, -120), null);
  assert.equal(nachbar(1, 120), 0);
  assert.equal(nachbar(0, 120), null);
  assert.equal(nachbar(undefined, -80), 1);
});

test('Tippflächen: Datumsfläche (Datum und Uhrzeit) und Tonnen öffnen den Kalender; Wetter, Tonnen und Datum überlappen nicht', async () => {
  const { imDatum, TIPP_DATUM, modell } = await K();
  const { TIPP, imHinweis } = await import('../seite/abfallmodell.mjs');
  assert.ok(TIPP_DATUM.x0 <= 490 && TIPP_DATUM.x1 >= 790 && TIPP_DATUM.y0 <= 16 && TIPP_DATUM.y1 >= 68, 'ganze Datumsfläche');
  assert.ok(TIPP.x1 < TIPP_DATUM.x0, 'Tonnen und Datum getrennt');
  // Wetter im Kopf: Symbol bei x 842 (Maßstab 1,2, halbe Breite 13), Tippfläche 12 davor
  assert.ok(TIPP_DATUM.x1 < 842 - 13 * 1.2 - 12, 'das Wetter behält seine Tippfläche');
  assert.equal(imDatum({ x: 640, y: 42 }), true);
  assert.equal(imDatum({ x: 495, y: 20 }), true);
  assert.equal(imDatum({ x: 785, y: 66 }), true);
  assert.equal(imDatum({ x: 640, y: 100 }), false);
  assert.equal(imDatum({ x: 470, y: 42 }), false);
  assert.equal(imDatum(null), false);
  assert.equal(imHinweis({ x: 61, y: 41 }, stand()), true);
  assert.equal(modell(stand()).kopfTonnen, 2, 'Bio und Gelb am 04.12.: Ursprung zwischen beiden Tonnen');
});

test('?zeige=: kalender (aus der Datumsfläche), kalender:tonnen, kalender:weiter (Januar); „abfall“ öffnet ihn aus den Tonnen', async () => {
  const { wunsch } = await import('../seite/detailmodell.mjs');
  assert.deepEqual(wunsch('kalender'), [{ art: 'kalender', arg: 'datum' }]);
  assert.deepEqual(wunsch('kalender:tonnen'), [{ art: 'kalender', arg: 'tonnen' }]);
  assert.deepEqual(wunsch('kalender:weiter'), [{ art: 'kalender', arg: 'weiter' }]);
  assert.deepEqual(wunsch('abfall'), [{ art: 'kalender', arg: 'tonnen' }]);
  assert.deepEqual(wunsch('kalender:unsinn'), []);
});

test('Vorlagen stand_kal*: Zeit und Termine wie beschrieben, alles andere wie stand_abfall.json', () => {
  const basis = vorlage('stand_abfall.json');
  const ohne = (s) => { const x = { ...s }; delete x.t; delete x.abfall; return x; };
  for (const n of ['stand_kal', 'stand_kal_alt', 'stand_kal_leer', 'stand_kal_heute', 'stand_kal_drei', 'stand_kal_zwei', 'stand_kal_fuenf']) {
    assert.deepEqual(ohne(vorlage(`${n}.json`)), ohne(basis), n);
  }
  assert.equal(vorlage('stand_kal.json').t, JETZT);
  assert.deepEqual(vorlage('stand_kal.json').abfall, { alt: false, termine: PROBE });
  assert.equal(vorlage('stand_kal_alt.json').abfall.alt, true);
  assert.deepEqual(vorlage('stand_kal_leer.json').abfall.termine, []);
  assert.deepEqual(vorlage('stand_kal_heute.json').abfall.termine[0], T('Restabfall', '2026-11-29', 0, 'rest'));
  assert.deepEqual(vorlage('stand_kal_zwei.json').abfall.termine[0], T('Restabfall', '2026-12-01', 2, 'rest'));
  assert.deepEqual(vorlage('stand_kal_fuenf.json').abfall.termine[0], T('Papier', '2026-12-04', 5, 'papier'));
  assert.equal(vorlage('stand_kal_drei.json').abfall.termine.filter((x) => x.in_tagen === 0).length, 3);
});

// ---------- Zeichnung mit Wegwerf-DOM (Bausteine wie in detail.mjs, ohne Bewegung)
class El {
  constructor(name) { this.name = name; this.attr = {}; this.kinder = []; this.style = {}; this.dataset = {}; this.className = ''; this.textContent = ''; }
  appendChild(k) { this.kinder.push(k); return k; }
  setAttribute(n, v) { this.attr[n] = String(v); }
}
const alle = (e) => [e, ...e.kinder.flatMap(alle)];
async function zeichne(s, arg, kalSeite) {
  globalThis.document = { getElementById: () => null, createElementNS: (ns, n) => new El(n) };
  const Z = await import('../seite/detailzusatz.mjs');
  const ebene = new El('div');
  const h = (tag, cls, eltern, text) => { const e = new El(tag); e.className = cls || ''; if (text !== undefined && text !== null) e.textContent = text; if (eltern) eltern.appendChild(e); return e; };
  const sv = (tag, a, eltern) => { const e = new El(tag); for (const k in a) e.setAttribute(k, a[k]); if (eltern) eltern.appendChild(e); return e; };
  const lage = (e, x, y, w, hh) => { e.style.left = `${x}px`; e.style.top = `${y}px`; if (w !== undefined) e.style.width = `${w}px`; if (hh !== undefined) e.style.height = `${hh}px`; return e; };
  const o = { arg, kalSeite, anims: [], umkehr: [], aus: [], verbergen: [], ausKopf: [], zuletzt: [], reihe: [], spaeter: [], felder: {}, schleifen: [] };
  const H = { ebene, h, s: sv, lage, RAUS: 'x', anim: (oo, el, frames) => oo.anims.push({ el, frames }), umkehrbar: (oo, el, frames) => oo.umkehr.push({ el, frames }),
    auf: () => {}, blendeEin: () => {}, wert: () => new El('div') };
  const m = Z.modell(s, 'kalender');
  const bau = Z.baue(o, m, null, H);
  const texte = alle(ebene).filter((e) => e.className === 'd-kalt').map((e) => e.textContent);
  return { Z, o, m, bau, ebene, texte, blatt: o.kalBlatt };
}

test('Zeichnung Dezember: Titel, Wischhinweis, Wochentage, 31 Tage, heute umrandet, Abholtage dunkel mit Tonnen, Liste rechts', async () => {
  const { bau, o, texte, blatt, ebene } = await zeichne(stand(), 'datum');
  assert.deepEqual(bau.ursprung, { x: 640, y: 42 }, 'wächst aus der Datumsfläche');
  assert.ok(texte.includes('Dezember 2026') && texte.includes('wischen: Januar ›') && texte.includes('Termine bekannt bis Do 17.12.'));
  for (const w of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']) assert.ok(texte.includes(w), w);
  const tageText = alle(blatt).filter((e) => e.className === 'd-kalt' && e.style.fontSize === '22px');
  assert.equal(tageText.length, 31);
  assert.deepEqual(tageText.filter((e) => e.style.color === '#4a4a4a').map((e) => e.textContent), ['1'], 'vergangen grau');
  assert.deepEqual(tageText.filter((e) => e.style.fontWeight === '700').map((e) => e.textContent), ['2', '4', '5', '17'], 'heute und Abholtage fett');
  // Rahmen heute und dunkle Fläche der Abholtage als div (Lage im Kasten: Bühne minus 0 und 90; 1 px größer wegen der Strichmitte)
  const rechtecke = alle(blatt).filter((e) => e.name === 'div' && e.className === '' && e.style.borderRadius);
  assert.deepEqual(rechtecke.map((r) => [r.style.left, r.style.top, r.style.width, r.style.height, r.style.background || 'none', r.style.border || 'none']),
    [['219px', '103px', '82px', '68px', 'none', '2px solid #fff'], ['395px', '103px', '82px', '68px', '#1c1c1c', 'none'],
      ['483px', '103px', '82px', '68px', '#1c1c1c', 'none'], ['307px', '251px', '82px', '68px', '#1c1c1c', 'none']]);
  assert.ok(rechtecke.every((r) => r.style.borderRadius === '15px' && r.style.boxSizing === 'border-box'));
  // kleine Tonnen: je Tonne eine eigene SVG ohne Text, feste Größe, Mitte bei (x, y) des Auftrags (Kasten: y minus 90)
  const tonnen = alle(blatt).filter((e) => e.name === 'svg');
  const mitte = (v) => [+(parseFloat(v.style.left) + 16 * 0.62).toFixed(2), +(parseFloat(v.style.top) + 17 * 0.62).toFixed(2)];
  assert.deepEqual(tonnen.map(mitte), [[424, 154], [448, 154], [524, 154], [336, 302], [360, 302]]);
  assert.ok(tonnen.every((v) => v.attr.width === '19.84' && v.attr.height === '21.08' && v.attr.viewBox === '-16 -17 32 34'));
  assert.deepEqual(tonnen.map((v) => alle(v).find((e) => e.name === 'g').attr.stroke), [BIO, GELB, PAPIER, BIO, REST]);
  assert.ok(alle(blatt).filter((e) => e.name === 'svg').every((v) => alle(v).every((e) => e.name !== 'text')));
  // Liste: Überschrift und drei Gruppen erscheinen gestaffelt
  assert.equal(o.reihe.length, 4);
  // Überschrift als HTML-Text (als SVG-Text in eigener kleiner Fläche war sie am Fire-Tablet nur etwa 0,4-mal so groß, 02.12.2026)
  assert.equal(o.reihe[0].className, 'd-klein d-kalkopf inhalt');
  assert.equal(o.reihe[0].textContent, 'Nächste Abholungen');
  assert.deepEqual([o.reihe[0].style.left, o.reihe[0].style.top], ['760px', '113px']);
  assert.ok(!texte.includes('Nächste Abholungen'), 'kein SVG-Text');
  for (const t of ['Fr 04.12.', 'übermorgen', 'Gelbe Tonne', 'Sa 05.12.', 'in 3 Tagen', 'Do 17.12.', 'in 15 Tagen', 'Restabfall']) assert.ok(texte.includes(t), t);
  // jede Gruppe ein Element mit Strich, Datum (24 px, fett, weiß), Abstand rechtsbündig (21 px, hell wenn bald), Tonnen und Namen
  const gr = o.reihe[1];
  assert.equal(gr.className, 'inhalt');
  assert.deepEqual([gr.style.left, gr.style.top, gr.style.width, gr.style.height], ['740px', '158px', '470px', '126px']);
  const [strich, datum, wann, ...rest] = gr.kinder;
  assert.deepEqual([strich.style.left, strich.style.top, strich.style.width, strich.style.height, strich.style.background], ['20px', '1px', '430px', '2px', '#222']);
  assert.deepEqual([datum.textContent, datum.style.fontSize, datum.style.fontWeight, datum.style.color, datum.style.left, datum.style.top], ['Fr 04.12.', '24px', '700', '#fff', '20px', '21px']);
  assert.deepEqual([wann.textContent, wann.style.fontSize, wann.style.color, wann.style.textAlign, wann.style.left, wann.style.width], ['übermorgen', '21px', '#fff', 'right', '250px', '200px']);
  assert.deepEqual(rest.map((e) => e.name), ['svg', 'div', 'svg', 'div']);
  assert.deepEqual([rest[1].textContent, rest[1].style.fontSize, rest[1].style.color, rest[1].style.left], ['Bioabfall', '20px', '#cfcfcf', '54px']);
  assert.equal(o.reihe[2].kinder[2].style.color, '#8e8e8e', 'nicht bald: grau');
  assert.ok(o.reihe.slice(1).every((e) => alle(e).every((x) => x.name !== 'text')));
  assert.ok(alle(ebene).every((e) => e.name !== 'text'), 'in der Kalender-Ansicht kein SVG-Text');
  // nur das Blatt (Titel bis letzte Zeile) zählt als Inhalt, der größere Kasten des Blatts nimmt keine Berührung an
  assert.equal(blatt.style.pointerEvents, 'none');
  assert.doesNotMatch(blatt.className, /inhalt/);
  const flaechen = ebene.kinder.filter((e) => e.className === 'inhalt' && !e.dataset.tat && e.kinder.length === 0);
  assert.deepEqual(flaechen.map((e) => [e.style.left, e.style.top, e.style.width, e.style.height]), [['24px', '96px', '652px', '468px']], 'bis 564 = 490 + 66 + 8 (fünf Zeilen)');
  // Tipp auf den Wischhinweis blättert ebenso
  const tipp = alle(ebene).filter((e) => e.dataset.tat === 'monat');
  assert.deepEqual(tipp.map((e) => e.dataset.nr), ['1']);
  assert.match(tipp[0].className, /inhalt/);
  // Blatt wächst: nur transform und opacity
  assert.equal(o.umkehr.length, 1);
  assert.equal(o.umkehr[0].el, blatt);
  for (const f of o.umkehr[0].frames) for (const k of Object.keys(f)) assert.ok(['transform', 'opacity', 'offset'].includes(k), k);
  assert.match(o.umkehr[0].frames[0].transform, /^translate\(290\.0px, -358\.0px\) scale\(0\.08\)$/);
});

test('Zeichnung Januar (gewischt bzw. kalender:weiter): keine Abholtage, Hinweis „‹ Dezember“; aus den Tonnen: Ursprung zwischen den Tonnen', async () => {
  for (const [arg, seite] of [['datum', 1], ['weiter', undefined]]) {
    const { texte, blatt, ebene, o } = await zeichne(stand(), arg, seite);
    assert.equal(o.kalSeite, 1);
    assert.ok(texte.includes('Januar 2027') && texte.includes('‹ Dezember') && texte.includes('Termine bekannt bis Do 17.12.'));
    assert.equal(alle(blatt).filter((e) => e.style.borderRadius).length, 0);
    assert.equal(alle(blatt).filter((e) => e.name === 'svg').length, 0, 'keine Tonnen im Januar');
    assert.equal(alle(blatt).filter((e) => e.className === 'd-kalt' && e.style.fontSize === '22px').length, 31);
    assert.deepEqual(alle(ebene).filter((e) => e.dataset.tat === 'monat').map((e) => e.dataset.nr), ['0']);
  }
  const { bau } = await zeichne(stand(), 'tonnen');
  assert.deepEqual(bau.ursprung, { x: 61, y: 41 });
  const eine = await zeichne(stand([T('Papier', '2026-12-03', 1, 'papier')]), 'tonnen');
  assert.deepEqual(eine.bau.ursprung, { x: 44, y: 41 });
});

test('Zeichnung ohne Termine: Blatt mit heute, rechts „keine Termine bekannt“, keine Gruppen; Meldung wie in den übrigen Ansichten', async () => {
  const s = stand([]);
  s.meldungen = ['Anzeige ohne Verbindung'];
  const { texte, o, m, blatt } = await zeichne(s, 'datum');
  assert.deepEqual(o.reihe.map((e) => [e.className, e.textContent]),
    [['d-klein d-kalkopf inhalt', 'Nächste Abholungen'], ['d-klein inhalt', 'keine Termine bekannt']]);
  assert.ok(!texte.includes('keine Termine bekannt'), 'HTML statt SVG-Text');
  assert.equal(m.meldung, 'Anzeige ohne Verbindung');
  assert.deepEqual(alle(blatt).filter((e) => e.style.borderRadius).map((r) => r.style.border), ['2px solid #fff']);
  assert.ok(alle(blatt).every((e) => e.name !== 'text' && e.name !== 'svg'));
  assert.ok(!texte.some((t) => /bekannt bis/.test(t)));
});

test('Quelltext: Kalender bewegt nur transform und opacity, Text nur über textContent, keine Filter; eingebunden in detail.mjs', () => {
  const ERLAUBT = new Set(['transform', 'opacity', 'offset', 'duration', 'delay', 'easing', 'iterations', 'fill']);
  const js = ohneKommentare(lies('detailzusatz.mjs'));
  const teil = js.slice(js.indexOf('function kalender('));
  assert.ok(teil.length > 500, 'Abschnitt Kalender gefunden');
  const aufrufe = [...teil.matchAll(/\b(anim|schleife|umkehrbar)\(o, [^,]+, \[([\s\S]*?)\]\s*,/g)];
  assert.ok(aufrufe.length >= 1, `${aufrufe.length} Bewegungen`);
  for (const a of aufrufe) for (const [, k] of a[2].matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(ERLAUBT.has(k), `${k} in ${a[0].slice(0, 80)}`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(js, /['"]filter['"]|filter:|style\.filter|stroke-dashoffset|requestAnimationFrame|setInterval|setTimeout|\.animate\(/);
  assert.doesNotMatch(js, /function abfall\(|'abfall'/, 'die Ansicht „Abfall“ ist ersetzt');
  const km = ohneKommentare(lies('kalendermodell.mjs'));
  assert.doesNotMatch(km, /document|window|innerHTML|Date\.now\(\)/, 'rein, Zeit nur aus dem Stand');
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /if \(Z\.imAbfall\(p, stand\)\) \{ oeffne\('kalender', 'tonnen', false\); return; \}/);
  assert.match(det, /if \(Z\.imDatum\(p, stand\)\) \{ oeffne\('kalender', 'datum', false\); return; \}/);
  assert.match(det, /offen\.art === 'kalender' && offen\.bereit && !offen\.zu && Math\.abs\(dx\) >= 60 \* mass\.k/);
  assert.match(det, /const k = Z\.kalenderNachbar\(offen\.kalSeite, dx\);\s*if \(k !== null\) wechsleMonat\(k\);/);
  assert.match(det, /if \(tat && offen\.art === 'kalender'\) \{ if \(tat\.dataset\.tat === 'monat'\) wechsleMonat\(Number\(tat\.dataset\.nr\)\); return; \}/);
  // Blättern: Blatt gleitet nur über transform und opacity herein; Datumsfläche hell, solange offen, und wieder zurück
  const wm = det.slice(det.indexOf('function wechsleMonat('), det.indexOf('function netzLinks('));
  assert.match(wm, /o\.kalBlatt\.animate\(\[\{ opacity: 0, transform: `translateX\(\$\{40 \* richtung\}px\)` \}, \{ opacity: 1, transform: 'translateX\(0px\)' \}\]/);
  assert.match(det, /o\.datum = datumFlaeche\(\);\s*if \(o\.datum\) o\.datum\.setAttribute\('fill', DATUM_AN\);/);
  assert.equal((det.match(/if \(o\.datum\) o\.datum\.setAttribute\('fill', FL\);/g) || []).length, 2, 'beim Schließen und Aufräumen');
  // Leerlauf: wie bei den übrigen Ansichten (Wecker beim Öffnen und bei jeder Berührung)
  assert.match(det, /function wecker\(\) \{\s*clearTimeout\(wTimer\);\s*wTimer = setTimeout\(\(\) => schliesse\(false\), LEERLAUF_MS\);/);
  const srv = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  assert.match(srv, /'kalendermodell\.mjs'/);
});
