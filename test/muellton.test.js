'use strict';
// Ton am Abholtag (seite/abfallmodell.mjs: tonFaellig, tonSchritt; seite/daten.mjs: spieleMuellton) und seine Auslieferung
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const M = () => import('../seite/abfallmodell.mjs');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const T = (art, tag, in_tagen, sorte) => ({ art, tag, in_tagen, sorte });
const heute = { termine: [T('Restabfall', '2026-12-03', 0, 'rest'), T('Papier', '2026-12-10', 7, 'papier')], alt: false };
const morgen = { termine: [T('Papier', '2026-12-04', 1, 'papier')], alt: false };
const spaeter = { termine: [T('Papier', '2026-12-07', 4, 'papier')], alt: false };
const zweiter = { termine: [T('Papier', '2026-12-04', 1, 'papier'), T('Restabfall', '2026-12-03', 0, 'rest')], alt: false };
const f = (x) => ({ abfall: x, klingelOffen: false, seitLetztemTonMs: null, stunde: 7, heuteGespielt: false, ...(x && x.__o) });

test('Ton: nur wenn heute ein Termin ist', async () => {
  const { tonFaellig } = await M();
  assert.equal(tonFaellig(f(heute)), true);
  assert.equal(tonFaellig(f(morgen)), false);
  assert.equal(tonFaellig(f(spaeter)), false);
  assert.equal(tonFaellig(f({ termine: [], alt: false })), false);
  assert.equal(tonFaellig(f(zweiter)), true, 'ein Termin von mehreren genügt');
});

test('Ton: alter oder kaputter Kalender: nie', async () => {
  const { tonFaellig } = await M();
  assert.equal(tonFaellig(f({ ...heute, alt: true })), false);
  for (const k of [undefined, null, 5, 'x', [], {}, { termine: 'x' }, { termine: [null, 3, {}] },
    { termine: [T('A', 'kein-Datum', 0, 'rest')] }, { termine: [T('', '2026-12-03', 0, 'rest')] },
    { termine: [T('A', '2026-12-03', 0.5, 'rest')] }, { termine: [T('A', '2026-12-03', -1, 'rest')] }, { termine: [T('A', '2026-12-03', '0', 'rest')] }]) {
    assert.equal(tonFaellig(f(k)), false, JSON.stringify(k));
  }
  assert.equal(tonFaellig(), false);
  assert.equal(tonFaellig(null), false);
  assert.equal(tonFaellig({}), false);
});

test('Ton: nicht bei offener Klingel-Überlagerung', async () => {
  const { tonFaellig } = await M();
  assert.equal(tonFaellig({ abfall: heute, klingelOffen: true, seitLetztemTonMs: null, stunde: 7 }), false);
  assert.equal(tonFaellig({ abfall: heute, klingelOffen: false, seitLetztemTonMs: null, stunde: 7 }), true);
});

test('Ton: 59 s nach dem letzten Ton nein, 60 s ja; ohne letzten Ton ja', async () => {
  const { tonFaellig } = await M();
  const a = (s) => tonFaellig({ abfall: heute, klingelOffen: false, seitLetztemTonMs: s, stunde: 7 });
  assert.equal(a(59000), false);
  assert.equal(a(59999), false);
  assert.equal(a(60000), true);
  assert.equal(a(0), false);
  assert.equal(a(null), true);
  assert.equal(a(undefined), true);
  assert.equal(a(Infinity), true);
});

test('Prüfmodus: nächster Termin gilt als heute; ohne Termin, bei alt und bei Klingel weiter nein', async () => {
  const { tonFaellig } = await M();
  assert.equal(tonFaellig({ ...f(spaeter), probe: true }), true);
  assert.equal(tonFaellig({ ...f(spaeter), probe: false }), false);
  assert.equal(tonFaellig({ ...f(spaeter) }), false);
  assert.equal(tonFaellig({ ...f(morgen), probe: true }), true);
  assert.equal(tonFaellig({ ...f({ termine: [], alt: false }), probe: true }), false);
  assert.equal(tonFaellig({ ...f(null), probe: true }), false);
  assert.equal(tonFaellig({ ...f({ ...spaeter, alt: true }), probe: true }), false);
  assert.equal(tonFaellig({ abfall: spaeter, klingelOffen: true, seitLetztemTonMs: null, probe: true }), false);
  assert.equal(tonFaellig({ abfall: spaeter, klingelOffen: false, seitLetztemTonMs: 30000, probe: true }), false);
});

test('Ablauf: Laden spielt nicht, Aufwachen + frischer Stand genau einmal', async () => {
  const { tonSchritt } = await M();
  // Laden: kein Ereignis „aufwachen“, nur Stände
  let z = { aus: false };
  let r = tonSchritt(z, 'stand');
  assert.equal(r.pruefen, false, 'Laden und Abrufe ohne Aufwachen: kein Ton');
  z = r.zustand;
  r = tonSchritt(z, 'stand');
  assert.equal(r.pruefen, false);
  // Aufwachen: der alte Stand (von gestern) zählt nicht, erst der frische
  z = tonSchritt(r.zustand, 'aufwachen').zustand;
  assert.equal(tonSchritt(z, 'aufwachen').pruefen, false, 'Aufwachen selbst prüft noch nicht');
  r = tonSchritt(z, 'stand');
  assert.equal(r.pruefen, true, 'erster Stand nach dem Aufwachen');
  r = tonSchritt(r.zustand, 'stand');
  assert.equal(r.pruefen, false, 'zweiter Stand nicht nochmal');
  assert.equal(tonSchritt(r.zustand, 'stand').pruefen, false);
  // nächstes Aufwachen: wieder einmal
  z = tonSchritt(r.zustand, 'aufwachen').zustand;
  assert.equal(tonSchritt(z, 'stand').pruefen, true);
});

test('Ablauf: Ruhen vor dem frischen Stand löscht die Vormerkung; kaputte Eingaben werfen nicht', async () => {
  const { tonSchritt } = await M();
  let z = tonSchritt({ aus: false }, 'aufwachen').zustand;
  z = tonSchritt(z, 'ruhen').zustand;
  assert.equal(tonSchritt(z, 'stand').pruefen, false);
  for (const [zu, e] of [[undefined, 'stand'], [null, 'aufwachen'], [{}, 'stand'], [{ aus: true }, 'unbekannt'], [{ aus: true }, undefined]]) {
    const r = tonSchritt(zu, e);
    assert.equal(typeof r.pruefen, 'boolean');
    assert.ok(r.zustand && typeof r.zustand.aus === 'boolean');
  }
  assert.deepEqual(tonSchritt({ aus: true }, 'unbekannt'), { zustand: { aus: true }, pruefen: false });
});

test('Seite: Ton nur über Fully, kein Audio-Element, Adresse und Aufruf wie vereinbart, kein neuer fetch/Zeitgeber', () => {
  const daten = lies('daten.mjs').split('\n').filter((z) => !/^\s*\/\//.test(z)).join('\n');
  assert.doesNotMatch(daten, /new Audio|createElement\(['"]audio|\.play\(\)/);
  assert.match(daten, /location\.origin \+ '\/ton\/muell\.mp3'/);
  assert.match(daten, /window\.fully\.playSound\(adresse, false, 3\)/);
  assert.match(daten, /window\.fully\.playSound\(adresse, false\)/);
  assert.match(daten, /parameter\.has\('diagnose'\) && parameter\.has\('abfallheute'\)|diagnose && parameter\.has\('abfallheute'\)/);
  assert.equal((daten.match(/setInterval\(/g) || []).length, 3);
  assert.equal((daten.match(/fetch\(/g) || []).length, 3, 'stand/klingel/schalte wie bisher');
  assert.doesNotMatch(daten, /tonSchritt\([^)]*\)[\s\S]{0,40}setTimeout/);
});

test('Ton: nur am Morgen, Grenzen 4/5/11/12 Uhr', async () => {
  const { tonFaellig, TON_AB_STUNDE, TON_BIS_STUNDE } = await M();
  assert.equal(TON_AB_STUNDE, 5);
  assert.equal(TON_BIS_STUNDE, 12);
  const a = (stunde) => tonFaellig({ ...f(heute), stunde });
  assert.equal(a(4), false);
  assert.equal(a(5), true);
  assert.equal(a(11), true);
  assert.equal(a(12), false);
  assert.equal(a(0), false);
  assert.equal(a(23), false);
});

test('Ton: ungültige Stunde → nicht fällig', async () => {
  const { tonFaellig } = await M();
  for (const stunde of [null, undefined, NaN, '7', 7.5, -1, 24, Infinity, {}, [7]]) {
    assert.equal(tonFaellig({ ...f(heute), stunde }), false, String(stunde));
  }
  const { stunde, ...ohne } = f(heute);
  assert.equal(tonFaellig(ohne), false, 'ohne Angabe');
});

test('Ton: heuteGespielt sperrt', async () => {
  const { tonFaellig } = await M();
  assert.equal(tonFaellig({ ...f(heute), heuteGespielt: true }), false);
  assert.equal(tonFaellig({ ...f(heute), heuteGespielt: false }), true);
  assert.equal(tonFaellig({ ...f(heute), heuteGespielt: undefined }), true);
});

test('Prüfmodus: Stunde und heuteGespielt gelten nicht, die 60-s-Pause weiter', async () => {
  const { tonFaellig } = await M();
  const p = (o) => tonFaellig({ ...f(spaeter), probe: true, ...o });
  assert.equal(p({ stunde: 3, heuteGespielt: true }), true);
  assert.equal(p({ stunde: 22, heuteGespielt: true }), true);
  assert.equal(p({ stunde: null }), true);
  assert.equal(p({ stunde: 22, seitLetztemTonMs: 59000 }), false);
  assert.equal(p({ stunde: 22, seitLetztemTonMs: 60000 }), true);
});

test('tonTag: Ortszeit als JJJJ-MM-TT, ungültig → null', async () => {
  const { tonTag } = await M();
  assert.equal(tonTag(new Date(2026, 11, 3, 7, 30).getTime()), '2026-12-03');
  assert.equal(tonTag(new Date(2026, 0, 5, 0, 0, 1).getTime()), '2026-01-05', 'einstellig mit führender Null');
  assert.equal(tonTag(new Date(2026, 5, 9, 23, 59, 59).getTime()), '2026-06-09');
  for (const x of [null, undefined, NaN, '2026-12-03', Infinity, 8.64e15 + 1, {}]) assert.equal(tonTag(x), null, String(x));
});
