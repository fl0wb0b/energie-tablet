'use strict';
// Abfallkalender: Lesen des iCal-Textes (reine Funktion), Sorten, Stand, Abruf mit Wiederholung, abfall.json, Geheimhaltung
// der Adresse, Verdrahtung im Sammler und Grenze des Abrufs (Größe, keine Weiterleitung)
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const abfall = require('../src/quellen/abfall.js');
const sammler = require('../src/sammler.js');
const stand = require('../src/stand.js');
const { hole } = require('../src/abruf.js');

const H = 3600000;
const TAG = 24 * H;
const BEISPIEL = fs.readFileSync(path.join(__dirname, 'vorlagen', 'abfall_beispiel.ics'), 'utf8');
const ms = (s) => new Date(s).getTime(); // Ortszeit (Europe/Berlin)
const JETZT = ms('2026-11-30T09:00:00');
const TMP = path.join(__dirname, 'tmp', 'abfall');
const ordner = (n) => { const d = path.join(TMP, n); fs.mkdirSync(d, { recursive: true }); return d; };
test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* nichts */ } });
const GEHEIM = 'https://entsorger.example.invalid/ical/abc123-kunde-4711.ics';

const kal = (...ereignisse) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...ereignisse.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
const ev = (start, summary, ...mehr) => [`DTSTART${start}`, `SUMMARY:${summary}`, ...mehr];

test('Beispieldatei: Datum und Bezeichnung, sortiert, ohne Anschrift, Beschreibung oder UID', () => {
  const l = abfall.lese(BEISPIEL, JETZT);
  assert.deepEqual(l, [
    { art: 'Restabfall', tag: '2026-12-01' }, { art: 'Bioabfall', tag: '2026-12-03' }, { art: 'Gelbe Tonne', tag: '2026-12-08' },
    { art: 'Papier', tag: '2026-12-10' }, { art: 'Bioabfall', tag: '2026-12-17' },
  ]);
  assert.ok(!/Muster|beispiel-|Beschreibung|example/.test(JSON.stringify(l)));
});

test('Entfalten (CRLF + Leerzeichen/Tab) und Entwerten von \\, \\; \\n \\\\; Steuerzeichen raus, höchstens 40 Zeichen', () => {
  const t = kal(
    ['DTSTART;VALUE=DATE:20261201', 'SUMMARY:Rest\r\n abfall\\, gr\r\n\too\\;ß'],
    ['DTSTART;VALUE=DATE:20261202', 'SUMMARY:Bio\\nabfall \\\\ Küche'],
    ['DTSTART;VALUE=DATE:20261203', `SUMMARY:${'Sehr lange Bezeichnung '.repeat(4)}`],
    ['DTSTART;VALUE=DATE:20261204', 'SUMMARY:Papier\u0007\u001b[31m'],
    ['DTSTART;VALUE=DATE:20261205', 'SUMMARY;LANGUAGE=de:Gelbe Tonne'],
  );
  const l = abfall.lese(t, JETZT);
  assert.deepEqual(l.map((x) => x.art), ['Restabfall, groo;ß', 'Bio abfall \\ Küche', 'Sehr lange Bezeichnung Sehr lange Bezeic', 'Papier [31m', 'Gelbe Tonne']);
  assert.ok(l.every((x) => x.art.length <= 40 && !/[\u0000-\u001f\u007f]/.test(x.art)));
  // nur LF statt CRLF geht auch
  assert.equal(abfall.lese(t.replace(/\r\n/g, '\n'), JETZT).length, 5);
});

test('Reihenfolge nach Tag, höchstens 20 Einträge; vergangene Termine fallen weg, heute bleibt', () => {
  const viele = [];
  for (let i = 25; i >= 0; i--) viele.push(ev(`;VALUE=DATE:2026${i < 2 ? '11' : '12'}${String(i < 2 ? 29 + i : i).padStart(2, '0')}`, `Art ${i}`));
  const l = abfall.lese(kal(...viele), JETZT);
  assert.equal(l.length, 20);
  assert.equal(l[0].tag, '2026-11-30', 'heute bleibt, gestern fällt weg');
  assert.ok(l.every((x, i) => i === 0 || x.tag >= l[i - 1].tag));
  assert.equal(l[19].tag, '2026-12-20');
});

test('Mehrere Arten an einem Tag bleiben alle (in der Reihenfolge der Datei), doppelte Einträge nur einmal', () => {
  const l = abfall.lese(kal(ev(';VALUE=DATE:20261203', 'Bioabfall'), ev(';VALUE=DATE:20261203', 'Gelbe Tonne'), ev(';VALUE=DATE:20261203', 'Bioabfall'),
    ev(';VALUE=DATE:20261201', 'Restabfall')), JETZT);
  assert.deepEqual(l, [{ art: 'Restabfall', tag: '2026-12-01' }, { art: 'Bioabfall', tag: '2026-12-03' }, { art: 'Gelbe Tonne', tag: '2026-12-03' }]);
});

test('Kaputte Termine werden übersprungen; zu große Datei oder ohne BEGIN:VCALENDAR: leer; nie werfen', () => {
  const t = kal(ev(';VALUE=DATE:20261301', 'Monat 13'), ev(';VALUE=DATE:20260231', 'Kein Tag'), ev(':gestern', 'Unsinn'), ['SUMMARY:ohne Datum'],
    ['DTSTART;VALUE=DATE:20261202'], ev(';VALUE=DATE:20261202', '   '), ev(';VALUE=DATE:20261205', 'Papier'));
  assert.deepEqual(abfall.lese(t, JETZT), [{ art: 'Papier', tag: '2026-12-05' }]);
  // Termin ohne END:VEVENT am Ende zählt nicht
  assert.deepEqual(abfall.lese('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261205\r\nSUMMARY:Papier\r\n', JETZT), []);
  assert.deepEqual(abfall.lese(BEISPIEL + ' '.repeat(512 * 1024), JETZT), []);
  assert.deepEqual(abfall.lese(BEISPIEL.replace('BEGIN:VCALENDAR', 'BEGIN:NICHTS'), JETZT), []);
  for (const x of [null, undefined, 42, {}, '']) assert.deepEqual(abfall.lese(x, JETZT), []);
  assert.deepEqual(abfall.lese(BEISPIEL, NaN), []);
});

test('Zeitzonen: DTSTART mit Z zählt in Ortszeit (23:30 UTC = nächster Tag), mit TZID der angegebene Tag', () => {
  const t = kal(ev(':20261204T233000Z', 'Restabfall'), ev(';TZID=Europe/Berlin:20261207T060000', 'Papier'), ev(';TZID="W. Europe: Standard":20261209T000000', 'Bio'),
    ev(':20261210T120000Z', 'Gelb'));
  assert.deepEqual(abfall.lese(t, JETZT), [
    { art: 'Restabfall', tag: '2026-12-05' }, { art: 'Papier', tag: '2026-12-07' }, { art: 'Bio', tag: '2026-12-09' }, { art: 'Gelb', tag: '2026-12-10' },
  ]);
});

test('SUMMARY nur aus dem Termin selbst, nicht aus einem eingeschachtelten VALARM; Beschreibung der Erinnerung zählt nicht', () => {
  const text = kal(['DTSTART;VALUE=DATE:20261203', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'SUMMARY:Erinnerung', 'END:VALARM', 'SUMMARY:Restabfall']);
  assert.deepEqual(abfall.lese(text, JETZT), [{ art: 'Restabfall', tag: '2026-12-03' }]);
  // SUMMARY nur im VALARM: kein Termin
  const nur = kal(['DTSTART;VALUE=DATE:20261203', 'BEGIN:VALARM', 'SUMMARY:Erinnerung', 'END:VALARM']);
  assert.deepEqual(abfall.lese(nur, JETZT), []);
  // DTSTART im VALARM zählt ebenfalls nicht
  const zeit = kal(['BEGIN:VALARM', 'DTSTART;VALUE=DATE:20261201', 'END:VALARM', 'DTSTART;VALUE=DATE:20261203', 'SUMMARY:Bio']);
  assert.deepEqual(abfall.lese(zeit, JETZT), [{ art: 'Bio', tag: '2026-12-03' }]);
});

test('Termine mit STATUS:CANCELLED werden übersprungen, andere Stati nicht', () => {
  const text = kal(
    ev(';VALUE=DATE:20261203', 'Restabfall', 'STATUS:CANCELLED'),
    ev(';VALUE=DATE:20261204', 'Bio', 'STATUS:CONFIRMED'),
    ev(';VALUE=DATE:20261205', 'Papier', 'status;x=y:cancelled'),
    ev(';VALUE=DATE:20261206', 'Gelber Sack'),
  );
  assert.deepEqual(abfall.lese(text, JETZT), [{ art: 'Bio', tag: '2026-12-04' }, { art: 'Gelber Sack', tag: '2026-12-06' }]);
});

test('Sorten aus der Bezeichnung (Groß/Klein egal)', () => {
  const s = abfall.sorte;
  assert.deepEqual(['Restabfall', 'RESTMÜLL', 'Bioabfall', 'Biotonne', 'Gelbe Tonne', 'Gelber Sack', 'Wertstofftonne', 'Papier', 'Pappe/Kartonage', 'Sperrmüll', ''].map(s),
    ['rest', 'rest', 'bio', 'bio', 'gelb', 'gelb', 'gelb', 'papier', 'papier', 'sonst', 'sonst']);
});

test('Stand: in_tagen (0 = heute), Sorte; um Mitternacht wird aus „morgen“ „heute“; alt nach 3 Tagen; ohne Daten null', () => {
  const daten = { t: JETZT, termine: [{ art: 'Papier', tag: '2026-11-30' }, { art: 'Restabfall', tag: '2026-12-01' }, { art: 'Bioabfall', tag: '2026-12-04' }] };
  assert.deepEqual(abfall.stand(daten, JETZT), { termine: [
    { art: 'Papier', tag: '2026-11-30', in_tagen: 0, sorte: 'papier' }, { art: 'Restabfall', tag: '2026-12-01', in_tagen: 1, sorte: 'rest' },
    { art: 'Bioabfall', tag: '2026-12-04', in_tagen: 4, sorte: 'bio' }], alt: false });
  const kurzVor = abfall.stand(daten, ms('2026-11-30T23:59:59'));
  assert.deepEqual(kurzVor.termine.map((x) => x.in_tagen), [0, 1, 4]);
  const nach = abfall.stand(daten, ms('2026-12-01T00:00:01'));
  assert.deepEqual(nach.termine.map((x) => [x.art, x.in_tagen]), [['Restabfall', 0], ['Bioabfall', 3]]);
  // Sommerzeit-Wechsel ändert die Tageszahl nicht
  assert.equal(abfall.stand({ t: ms('2027-03-27T12:00:00'), termine: [{ art: 'Papier', tag: '2027-03-29' }] }, ms('2027-03-27T12:00:00')).termine[0].in_tagen, 2);
  assert.equal(abfall.stand(daten, JETZT + 3 * TAG).alt, false);
  assert.equal(abfall.stand(daten, JETZT + 3 * TAG + 1).alt, true);
  assert.deepEqual(abfall.stand({ t: JETZT, termine: [] }, JETZT), { termine: [], alt: false });
  assert.equal(abfall.stand(null, JETZT), null);
});

test('Adresse: nur https://, http://127.0.0.1 nur mit VORLAGEN=1', () => {
  const a = abfall.adresse;
  assert.equal(a({ ABFALL_ADRESSE: GEHEIM }), GEHEIM);
  assert.equal(a({}), null);
  assert.equal(a({ ABFALL_ADRESSE: '' }), null);
  assert.equal(a({ ABFALL_ADRESSE: 'http://entsorger.example.invalid/a.ics' }), null);
  assert.equal(a({ ABFALL_ADRESSE: 'ftp://x/a.ics' }), null);
  assert.equal(a({ ABFALL_ADRESSE: 'https://' }), null);
  assert.equal(a({ ABFALL_ADRESSE: 'http://127.0.0.1:8000/abfall.ics' }), null);
  assert.equal(a({ ABFALL_ADRESSE: 'http://127.0.0.1:8000/abfall.ics', VORLAGEN: '1' }), 'http://127.0.0.1:8000/abfall.ics');
  assert.equal(a({ ABFALL_ADRESSE: 'http://127.0.0.1.example.invalid/abfall.ics', VORLAGEN: '1' }), null);
});

// Nachgebildeter Abruf: Antworten der Reihe nach (letzte bleibt), zählt Aufrufe und Argumente
function abrufer(antworten) {
  const a = { n: 0, args: [] };
  a.hole = (url, grenze, max) => {
    a.args.push([url, grenze, max]);
    const x = antworten[Math.min(a.n++, antworten.length - 1)];
    if (x === 'wirft') throw new Error(`kaputt bei ${url}`);
    if (x === 'verwirft') return Promise.reject(new Error(`ENOTFOUND ${url}`));
    return Promise.resolve(x);
  };
  return a;
}
const gut = (text) => ({ status: 200, json: null, kopf: {}, roh: Buffer.from(text, 'utf8') });
const leeren = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };

test('Abruf: beim Start, dann alle 12 h; Fehlschlag nach 30 min wieder; eine Protokollzeile je Wechsel ohne Adresse; abfall.json', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: JETZT });
  const o = ordner('abruf');
  const log = [];
  const a = abrufer([gut(BEISPIEL), { status: 500, json: null, roh: Buffer.from('x') }, 'wirft', 'verwirft', { status: 301, kopf: { location: 'https://anders.example.invalid/' }, roh: Buffer.alloc(0) },
    gut('<html>keine Kalenderdatei</html>'), gut(BEISPIEL)]);
  const q = abfall.starte({ adresse: GEHEIM, ordner: o, hole: a.hole, log: (z) => log.push(z) });
  await leeren();
  assert.equal(a.n, 1);
  assert.deepEqual(a.args[0], [GEHEIM, 15000, 512 * 1024], 'Zeitgrenze 15 s, höchstens 512 kB');
  assert.equal(q.daten().termine.length, 5);
  assert.equal(q.daten().t, JETZT);
  const datei = JSON.parse(fs.readFileSync(path.join(o, 'abfall.json'), 'utf8'));
  assert.deepEqual(datei.termine[0], { art: 'Restabfall', tag: '2026-12-01' });
  assert.ok(!fs.existsSync(path.join(o, 'abfall.json.neu')));
  assert.ok(!/VCALENDAR|Muster/.test(fs.readFileSync(path.join(o, 'abfall.json'), 'utf8')), 'Liste, nicht der Rohtext');
  t.mock.timers.tick(12 * H - 1); await leeren();
  assert.equal(a.n, 1);
  t.mock.timers.tick(1); await leeren();
  assert.equal(a.n, 2, 'nach 12 h');
  assert.deepEqual(log, ['Abfallkalender: Abruf ohne Ergebnis']);
  for (let i = 3; i <= 6; i++) { t.mock.timers.tick(30 * 60000); await leeren(); assert.equal(a.n, i, `Wiederholung ${i} nach 30 min`); }
  assert.equal(log.length, 1, 'höchstens einmal je Zustandwechsel');
  assert.equal(q.daten().termine.length, 5, 'die letzte gute Liste bleibt');
  assert.equal(q.daten().t, JETZT);
  t.mock.timers.tick(30 * 60000); await leeren();
  assert.equal(a.n, 7);
  assert.equal(q.daten().t, JETZT + 12 * H + 5 * 30 * 60000);
  t.mock.timers.tick(30 * 60000); await leeren();
  assert.equal(a.n, 7, 'nach dem Erfolg wieder 12 h');
  const alles = log.join('\n');
  assert.ok(!/entsorger|abc123|4711|https|ENOTFOUND|kaputt|FEHLER|500|301/.test(alles), alles);
  q.stopp();
  t.mock.timers.tick(48 * H); await leeren();
  assert.equal(a.n, 7, 'nach stopp kein Abruf mehr');
});

test('Neustart ohne Internet: die Liste aus abfall.json steht sofort; kaputte oder zu große Datei = keine Daten', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: JETZT });
  const o = ordner('neustart');
  const erst = abfall.starte({ adresse: GEHEIM, ordner: o, hole: abrufer([gut(BEISPIEL)]).hole, log: () => {} });
  await leeren(); erst.stopp();
  const log = [];
  const zweit = abfall.starte({ adresse: GEHEIM, ordner: o, hole: abrufer(['verwirft']).hole, log: (z) => log.push(z) });
  assert.equal(zweit.daten().termine.length, 5, 'vor dem ersten Abruf schon da');
  await leeren();
  assert.equal(zweit.daten().t, JETZT);
  assert.deepEqual(log, ['Abfallkalender: Abruf ohne Ergebnis']);
  zweit.stopp();
  const datei = path.join(o, 'abfall.json');
  for (const inhalt of ['{kaputt', '[]', JSON.stringify({ t: 'x', termine: [] }), JSON.stringify({ t: 1, termine: [{ art: 'A', tag: '1.12.' }] }),
    JSON.stringify({ t: 1, termine: [{ art: 'x'.repeat(41), tag: '2026-12-01' }] }), JSON.stringify({ t: 1, termine: [], x: 'a'.repeat(20000) })]) {
    fs.writeFileSync(datei, inhalt);
    const q = abfall.starte({ adresse: GEHEIM, ordner: o, hole: () => new Promise(() => {}), log: () => {} });
    assert.equal(q.daten(), null, inhalt.slice(0, 40));
    q.stopp();
  }
});

test('Sammler und Stand: Abruf nur mit gültiger ABFALL_ADRESSE; die Adresse steht nie im Stand oder Protokoll; der Dienst hängt nicht daran', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: JETZT });
  const E = { quellen: { evcc: 'http://192.0.2.1:7070', wpapp: 'http://192.0.2.2:8090', teslable: 'http://192.0.2.3:8080' }, daten: { ordner: ordner('sammler') }, raeume: {} };
  const urls = [];
  const log = [];
  const holeX = (url) => { urls.push(url); return url === GEHEIM ? new Promise(() => {}) : Promise.resolve({ status: 0, json: null }); };
  const ohne = sammler.starte({ E, hole: holeX, log: () => {}, umgebung: { ABFALL_ADRESSE: 'http://entsorger.example.invalid/a.ics' } });
  assert.ok(!urls.some((u) => /entsorger/.test(u)), 'http:// wird nie abgerufen');
  assert.equal(ohne.roh().abfall, null);
  ohne.stopp();
  // hängender Kalenderabruf: die übrigen Quellen laufen weiter
  const s = sammler.starte({ E, hole: holeX, log: (z) => log.push(z), umgebung: { ABFALL_ADRESSE: GEHEIM } });
  t.after(() => s.stopp());
  assert.equal(urls.filter((u) => u === GEHEIM).length, 1);
  await leeren();
  const vorher = urls.length;
  t.mock.timers.tick(5000); await leeren();
  assert.ok(urls.length > vorher, 'evcc wird weiter abgefragt');
  const st = stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E });
  assert.equal(st.abfall, null, 'nie Daten: null');
  const text = JSON.stringify(st) + log.join('\n');
  assert.ok(!/entsorger|abc123|4711/.test(text));
  // mit Daten: im Stand nur Art, Tag, in_tagen, Sorte und alt
  const s2 = stand.baue({ roh: { abfall: { t: JETZT, termine: [{ art: 'Papier', tag: '2026-12-01' }] } }, zeiten: {}, jetzt: JETZT, E });
  assert.deepEqual(s2.abfall, { termine: [{ art: 'Papier', tag: '2026-12-01', in_tagen: 1, sorte: 'papier' }], alt: false });
});

test('Abruf (src/abruf.js): höchstens die angegebene Größe, keine Weiterleitung', async (t) => {
  const srv = http.createServer((req, res) => {
    if (req.url === '/gross') { res.writeHead(200); res.end(Buffer.alloc(600 * 1024, 65)); return; }
    if (req.url === '/weiter') { res.writeHead(302, { Location: 'http://127.0.0.1:1/x' }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/calendar' }); res.end(BEISPIEL);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => srv.close());
  const basis = `http://127.0.0.1:${srv.address().port}`;
  const g = await hole(`${basis}/gross`, 4000, 512 * 1024);
  assert.equal(g.status, 0);
  const g5 = await hole(`${basis}/gross`, 4000);
  assert.equal(g5.status, 200, 'ohne Angabe wie bisher bis 5 MB');
  const w = await hole(`${basis}/weiter`, 4000, 512 * 1024);
  assert.equal(w.status, 302, 'der Weiterleitung wird nicht gefolgt');
  const k = await hole(`${basis}/abfall.ics`, 4000, 512 * 1024);
  assert.equal(k.status, 200);
  assert.equal(abfall.lese(k.roh.toString('utf8'), JETZT).length, 5);
});
