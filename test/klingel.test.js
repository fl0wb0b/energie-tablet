'use strict';
// Türklingel (src/quellen/klingel.js) und Bildschirm an (src/bildschirm.js) gegen Nachbildungen auf 127.0.0.1. Zugangsdaten sind erdacht.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const klingel = require('../src/quellen/klingel.js');
const bildschirm = require('../src/bildschirm.js');
const einstellungen = require('../src/einstellungen.js');

const ZUGANG = { KLINGEL_BENUTZER: 'ansehen', KLINGEL_PASSWORT: 'p#ss/w?rd@1' };

// ---------- Nachbildung der Klingel: zeichnet Weg und Rumpf auf; alarm steuert visitor.alarm_state
function klingelNachbildung() {
  const n = { anfragen: [], alarm: 0, lease: 3600, ablehnen: false, tokenNr: 0, gueltig: new Set(), antwortGross: false, still: false, eventsFehler: false, loginWarteMs: 0 };
  n.srv = http.createServer((req, res) => {
    let t = '';
    req.on('data', (d) => { t += d; });
    req.on('end', () => {
      n.anfragen.push({ methode: req.method, weg: req.url, rumpf: t, typ: req.headers['content-type'] });
      if (n.still) return; // antwortet nie
      const u = new URL(req.url, 'http://x');
      const cmd = u.searchParams.get('cmd');
      const j = (o) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (n.antwortGross) { res.writeHead(200); res.end('['.padEnd(20000, ' ')); return; }
      if (u.pathname !== '/cgi-bin/api.cgi') { res.writeHead(404); res.end(); return; }
      if (cmd === 'Login' && n.loginWarteMs) { setTimeout(() => { n.loginWarteMs = 0; const tk = `tok${++n.tokenNr}`; n.gueltig.add(tk); j([{ cmd: 'Login', code: 0, value: { Token: { leaseTime: n.lease, name: tk } } }]); }, n.loginWarteMs); return; }
      if (cmd === 'Login') {
        if (n.ablehnen) return j([{ cmd: 'Login', code: 1, error: { detail: 'login failed', rspCode: -7 } }]);
        const tk = `tok${++n.tokenNr}`;
        n.gueltig.add(tk);
        return j([{ cmd: 'Login', code: 0, value: { Token: { leaseTime: n.lease, name: tk } } }]);
      }
      const tk = u.searchParams.get('token');
      if (!n.gueltig.has(tk)) return j([{ cmd, code: 1, error: { detail: 'please login first', rspCode: -6 } }]);
      if (cmd === 'GetEvents' && n.eventsFehler) return j([{ cmd, code: 1, error: { detail: 'not permitted', rspCode: -26 } }]);
      if (cmd === 'GetEvents') return j([{ cmd: 'GetEvents', code: 0, value: { channel: 0, md: { alarm_state: 0, support: 1 }, visitor: { alarm_state: n.alarm, support: 1 } } }]);
      if (cmd === 'Logout') { n.gueltig.delete(tk); return j([{ cmd: 'Logout', code: 0, value: { rspCode: 200 } }]); }
      res.writeHead(400); res.end();
    });
  });
  return new Promise((r) => n.srv.listen(0, '127.0.0.1', () => { n.port = n.srv.address().port; r(n); }));
}

test('Einstellungen: klingel optional; Adressen nur http://IPv4 im Hausnetz; Meldungen ohne Werte', () => {
  const basis = JSON.parse(JSON.stringify(require('../config.beispiel.json')));
  assert.deepEqual(einstellungen.pruefe(basis, {}), [], 'Beispiel ohne klingel gültig');
  const gut = { ...basis, klingel: { geraet: 'http://10.20.30.40', video: 'http://172.17.0.1:1984', strom: 'klingel', dauer_s: 60, tablet: 'http://10.20.30.50:2323' } };
  assert.deepEqual(einstellungen.pruefe(gut, {}), []);
  for (const [k, re] of [
    [{ geraet: 'http://10.20.30.40', passwort: 'x' }, /klingel\.passwort: unbekannter Schlüssel/],
    [{ video: 'http://172.17.0.1:1984' }, /klingel\.geraet: fehlt/],
    [{ geraet: 'http://user:pw@10.20.30.40' }, /klingel\.geraet: muss http/],
    [{ geraet: 'https://10.20.30.40' }, /klingel\.geraet: muss http/],
    [{ geraet: 'http://10.20.30.40/cgi-bin' }, /klingel\.geraet: muss http/],
    [{ geraet: 'http://klingel.local' }, /klingel\.geraet: muss http/],
    [{ geraet: 'http://8.8.8.8' }, /klingel\.geraet: muss im Hausnetz/],
    [{ geraet: 'http://127.0.0.1:8080' }, /klingel\.geraet: muss im Hausnetz/],
    [{ geraet: 'http://10.20.30.40', video: 'http://172.17.0.1:1984/api/streams' }, /klingel\.video: muss http/],
    [{ geraet: 'http://10.20.30.40', strom: 'klingel&src=x' }, /klingel\.strom/],
    [{ geraet: 'http://10.20.30.40', dauer_s: 5 }, /klingel\.dauer_s/],
    [{ geraet: 'http://10.20.30.40', tablet: 'http://10.20.30.50:2323/?cmd=x' }, /klingel\.tablet: muss http/],
  ]) {
    const m = einstellungen.pruefe({ ...basis, klingel: k }, {});
    assert.ok(m.some((x) => re.test(x)), `${JSON.stringify(k)} → ${m.join(' | ')}`);
    for (const x of m) assert.doesNotMatch(x, /10\.20\.30|8\.8\.8\.8|172\.17|user|pw@/, 'keine Werte in Meldungen');
  }
  assert.deepEqual(einstellungen.pruefe({ ...basis, klingel: { geraet: 'http://127.0.0.1:8080', video: 'http://127.0.0.1:9', tablet: 'http://127.0.0.1:7' } }, { VORLAGEN: '1' }), [], '127.0.0.1 nur für Proben');
});

test('sende: genau die drei Befehle per POST mit festem Rumpf an den einen Rechner; Zugang nur im Rumpf von Login', async () => {
  const n = await klingelNachbildung();
  const ziel = { host: '127.0.0.1', port: n.port };
  try {
    const zg = { benutzer: ZUGANG.KLINGEL_BENUTZER, passwort: ZUGANG.KLINGEL_PASSWORT };
    const a = await klingel.sende(ziel, 'Login', null, zg);
    assert.equal(a.status, 200);
    assert.deepEqual(klingel.lies('Login', a), { token: 'tok1', lease_s: 3600 });
    const e = await klingel.sende(ziel, 'GetEvents', 'tok1');
    assert.deepEqual(klingel.lies('GetEvents', e), { alarm: 0 });
    await klingel.sende(ziel, 'Logout', 'tok1');
    assert.deepEqual(n.anfragen.map((x) => [x.methode, x.weg]), [
      ['POST', '/cgi-bin/api.cgi?cmd=Login'], ['POST', '/cgi-bin/api.cgi?cmd=GetEvents&token=tok1'], ['POST', '/cgi-bin/api.cgi?cmd=Logout&token=tok1']]);
    assert.deepEqual(JSON.parse(n.anfragen[0].rumpf), [{ cmd: 'Login', param: { User: { Version: '0', userName: 'ansehen', password: 'p#ss/w?rd@1' } } }]);
    assert.equal(n.anfragen[1].rumpf, '[{"cmd":"GetEvents","action":0,"param":{"channel":0}}]');
    assert.equal(n.anfragen[2].rumpf, '[{"cmd":"Logout","param":{}}]');
    assert.ok(n.anfragen.every((x) => x.typ === 'application/json'));
    assert.ok(!n.anfragen.slice(1).some((x) => x.rumpf.includes('p#ss') || x.weg.includes('p#ss')), 'Passwort nur im Login-Rumpf');
    // Gegenbeispiele: andere Befehle, Token mit fremden Zeichen, Login ohne Zugang → nichts gesendet
    const vorher = n.anfragen.length;
    for (const [b, tk, z] of [['Snap', 'tok1'], ['SetAlarm', 'tok1'], ['GetEvents', 'tok1&cmd=Reboot'], ['GetEvents', '../x'], ['GetEvents', ''], ['Logout', null], ['Login', null, null], ['Login', null, { benutzer: '', passwort: 'x' }]]) {
      assert.deepEqual(await klingel.sende(ziel, b, tk, z), { status: 0, json: null }, `${b} ${tk}`);
    }
    assert.equal(n.anfragen.length, vorher, 'kein Gegenbeispiel hat die Klingel erreicht');
    // Antwort über 16 kB: verworfen
    n.antwortGross = true;
    assert.deepEqual(await klingel.sende(ziel, 'GetEvents', 'tok1'), { status: 0, json: null });
    n.antwortGross = false;
  } finally { n.srv.close(); }
});

test('sende: Zeitgrenze 3 s, wirft nie', async () => {
  const n = await klingelNachbildung();
  n.still = true;
  try {
    const t0 = Date.now();
    assert.deepEqual(await klingel.sende({ host: '127.0.0.1', port: n.port }, 'GetEvents', 'tok1'), { status: 0, json: null });
    const d = Date.now() - t0;
    assert.ok(d >= 2900 && d < 4000, `${d} ms`);
    assert.deepEqual(await klingel.sende({ host: '127.0.0.1', port: 1 }, 'GetEvents', 'tok1'), { status: 0, json: null });
  } finally { n.srv.closeAllConnections(); n.srv.close(); }
});

test('Erkennung: 0 → 1 ist ein Klingeln, entprellt 10 s; erster Wert nur Ausgangslage; Stand und Fenster', async () => {
  const n = await klingelNachbildung();
  let jetzt = 1_000_000;
  const log = [];
  const geklingelt = [];
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}`, video: 'http://127.0.0.1:9', dauer_s: 60 }, umgebung: ZUGANG, log: (t) => log.push(t), uhr: () => jetzt, beiKlingeln: (s) => geklingelt.push(s) });
  try {
    n.alarm = 1; // Klingel steht beim Start schon auf 1: kein Klingeln
    assert.equal(await k.schritt(), 1000);
    assert.deepEqual(geklingelt, []);
    n.alarm = 0; jetzt += 1000; await k.schritt();
    n.alarm = 1; jetzt += 1000; await k.schritt();
    assert.deepEqual(geklingelt, [1_002_000]);
    assert.deepEqual(klingel.stand(k.roh(), jetzt), { seit: 1_002_000, bis: 1_062_000, video: true });
    assert.deepEqual(k.fenster(jetzt), { offen: true, ende: 1_092_000 });
    n.alarm = 0; jetzt += 1000; await k.schritt();
    n.alarm = 1; jetzt += 1000; await k.schritt(); // 2 s nach dem ersten: entprellt
    assert.deepEqual(geklingelt, [1_002_000]);
    n.alarm = 0; jetzt += 9000; await k.schritt();
    n.alarm = 1; jetzt += 1000; await k.schritt(); // 12 s danach: neues Klingeln
    assert.deepEqual(geklingelt, [1_002_000, 1_014_000]);
    jetzt += 60000;
    assert.deepEqual(klingel.stand(k.roh(), jetzt), { seit: 1_014_000, bis: 1_074_000, video: false });
    assert.equal(k.fenster(jetzt).offen, false);
    assert.equal(n.anfragen.filter((x) => x.weg.includes('Login')).length, 1, 'Token wird gehalten');
    assert.deepEqual(log, ['Klingel: es klingelt', 'Klingel: es klingelt']);
    await k.stopp();
    assert.match(n.anfragen.at(-1).weg, /cmd=Logout&token=tok1$/, 'beim Stopp abgemeldet');
  } finally { n.srv.close(); }
});

test('Token: eine Minute vor Ablauf abmelden und neu anmelden; ungültiges Token → neu anmelden', async () => {
  const n = await klingelNachbildung();
  n.lease = 120;
  let jetzt = 0;
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}` }, umgebung: ZUGANG, uhr: () => jetzt });
  try {
    await k.schritt();
    jetzt += 59000; await k.schritt();
    assert.equal(n.anfragen.filter((x) => /cmd=Login/.test(x.weg)).length, 1);
    jetzt += 2000; await k.schritt(); // 61 s: Lease 120 − 60
    assert.deepEqual(n.anfragen.slice(-3).map((x) => x.weg.replace(/.*cmd=/, '')), ['Logout&token=tok1', 'Login', 'GetEvents&token=tok2']);
    n.gueltig.clear(); // Klingel hat das Token vergessen
    jetzt += 1000;
    assert.equal(await k.schritt(), 1000);
    jetzt += 1000; await k.schritt();
    assert.deepEqual(n.anfragen.slice(-2).map((x) => x.weg.replace(/.*cmd=/, '')), ['Login', 'GetEvents&token=tok3']);
  } finally { await k.stopp(); n.srv.close(); }
});

const kurz = (n) => n.anfragen.map((x) => x.weg.replace(/.*cmd=/, '').replace(/&token=.*/, ''));

test('Fehler: nicht erreichbar fällt ruhig zurück bis 60 s; nur feste Meldungen im Protokoll, nie Zugang/Token/Adresse', async () => {
  const n = await klingelNachbildung();
  const log = [];
  let jetzt = 0;
  const k = klingel.erstelle({ klingel: { geraet: 'http://127.0.0.1:1' }, umgebung: ZUGANG, log: (t) => log.push(t), uhr: () => jetzt });
  try {
    const w = [];
    for (let i = 0; i < 7; i++) { w.push(await k.schritt()); jetzt += 1000; }
    assert.deepEqual(w, [2000, 4000, 8000, 16000, 32000, 60000, 60000]);
    assert.deepEqual(log, ['Klingel: nicht erreichbar']);
    assert.equal(k.roh().lage, 'nicht erreichbar');
  } finally { n.srv.close(); }
  const n2 = await klingelNachbildung();
  const log2 = [];
  const k2 = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n2.port}` }, umgebung: ZUGANG, log: (t) => log2.push(t), uhr: () => jetzt });
  try {
    n2.ablehnen = true;
    assert.equal(await k2.schritt(), 2000);
    n2.ablehnen = false;
    assert.equal(await k2.schritt(), 1000);
    n2.srv.close();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(await k2.schritt(), 2000);
    assert.deepEqual(log2, ['Klingel: Anmeldung abgelehnt', 'Klingel: verbunden', 'Klingel: nicht erreichbar']);
    for (const t of log2) assert.doesNotMatch(t, /ansehen|p#ss|tok|127\.0\.0\.1|\d{4,}/);
  } finally { n2.srv.close(); }
});

test('GetEvents mit Fehler: abmelden, einmal neu anmelden, dann Rückfall 2 s, 4 s … ohne Login-Dauerschleife', async () => {
  const n = await klingelNachbildung();
  const log = [];
  let jetzt = 0;
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}` }, umgebung: ZUGANG, log: (t) => log.push(t), uhr: () => jetzt });
  try {
    n.eventsFehler = true;
    assert.equal(await k.schritt(), 1000);
    assert.deepEqual(kurz(n), ['Login', 'GetEvents', 'Logout']);
    assert.equal(await k.schritt(), 2000, 'zweiter Fehler direkt nach frischer Anmeldung: Rückfall');
    assert.deepEqual(kurz(n), ['Login', 'GetEvents', 'Logout', 'Login', 'GetEvents', 'Logout']);
    assert.equal(k.roh().lage, 'Abfrage abgelehnt');
    const w = [];
    for (let i = 0; i < 6; i++) w.push(await k.schritt());
    assert.deepEqual(w, [4000, 8000, 16000, 32000, 60000, 60000]);
    let logins = 0; let logouts = 0;
    for (const c of kurz(n)) { if (c === 'Login') logins++; if (c === 'Logout') logouts++; assert.ok(logins <= logouts + 1); }
    assert.equal(logins, logouts, 'jede Sitzung wird abgemeldet');
    assert.equal(n.gueltig.size, 0);
    assert.deepEqual(log, ['Klingel: Abfrage abgelehnt']);
    // eine gelungene Abfrage setzt zurück
    n.eventsFehler = false;
    assert.equal(await k.schritt(), 1000);
    assert.equal(k.roh().lage, 'verbunden');
    n.eventsFehler = true;
    n.gueltig.clear();
    assert.equal(await k.schritt(), 1000, 'nach Erfolg wieder ein Neuanmelden vor dem Rückfall');
  } finally { await k.stopp(); n.srv.close(); }
});

test('Abgelehnte Anmeldungen: drei im Rückfall, dann Ruhe 30 min, Meldung einmal; nicht erreichbar zählt nicht; Erfolg setzt zurück', async () => {
  assert.equal(klingel.RUHE_MS, 30 * 60 * 1000);
  const n = await klingelNachbildung();
  const log = [];
  let jetzt = 0;
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}` }, umgebung: ZUGANG, log: (t) => log.push(t), uhr: () => jetzt });
  try {
    n.ablehnen = true;
    assert.equal(await k.schritt(), 2000);
    assert.equal(await k.schritt(), 4000);
    assert.equal(await k.schritt(), klingel.RUHE_MS);
    assert.equal(k.roh().lage, 'Anmeldung abgelehnt, Abfrage ruht');
    assert.equal(await k.schritt(), klingel.RUHE_MS);
    assert.equal(await k.schritt(), klingel.RUHE_MS);
    assert.deepEqual(log, ['Klingel: Anmeldung abgelehnt', 'Klingel: Anmeldung abgelehnt, Abfrage ruht']);
    n.ablehnen = false;
    assert.equal(await k.schritt(), 1000, 'nach der Ruhe gelungen');
    assert.equal(k.roh().lage, 'verbunden');
    // Zähler ist zurückgesetzt: die nächsten Ablehnungen beginnen wieder im normalen Rückfall
    n.ablehnen = true;
    n.gueltig.clear();
    assert.equal(await k.schritt(), 1000, 'GetEvents → neu anmelden');
    assert.equal(await k.schritt(), 2000);
    assert.equal(await k.schritt(), 4000);
    assert.equal(await k.schritt(), klingel.RUHE_MS);
  } finally { await k.stopp(); n.srv.close(); }

  // „nicht erreichbar“ dazwischen zählt nicht und setzt nicht zurück
  const n2 = await klingelNachbildung();
  const k2 = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n2.port}` }, umgebung: ZUGANG, uhr: () => jetzt });
  try {
    n2.ablehnen = true;
    assert.equal(await k2.schritt(), 2000);
    assert.equal(await k2.schritt(), 4000);
    const port = n2.port;
    n2.srv.close();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(await k2.schritt(), 8000, 'nicht erreichbar: normaler Rückfall, keine Ruhe');
    assert.equal(k2.roh().lage, 'nicht erreichbar');
    await new Promise((r) => n2.srv.listen(port, '127.0.0.1', r));
    assert.equal(await k2.schritt(), klingel.RUHE_MS, 'dritte Ablehnung insgesamt');
  } finally { await k2.stopp(); n2.srv.close(); }
});

test('stopp() während der Anmeldung: das frische Token wird abgemeldet', async () => {
  const n = await klingelNachbildung();
  n.loginWarteMs = 200;
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}` }, umgebung: ZUGANG });
  try {
    const lauf = k.schritt();
    await new Promise((r) => setTimeout(r, 50));
    await k.stopp();
    assert.equal(await lauf, null);
    assert.deepEqual(kurz(n), ['Login', 'Logout']);
    assert.match(n.anfragen.at(-1).weg, /cmd=Logout&token=tok1$/);
    assert.equal(n.gueltig.size, 0);
  } finally { n.srv.close(); }
});

test('roh() enthält lage (feste Texte oder null), Stand und /api/stand zeigen sie nie', async () => {
  const stand = require('../src/stand.js');
  const n = await klingelNachbildung();
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}`, video: 'http://127.0.0.1:9' }, umgebung: ZUGANG });
  try {
    assert.equal(k.roh().lage, null);
    await k.schritt();
    const r = k.roh();
    assert.equal(r.lage, 'verbunden');
    assert.deepEqual(Object.keys(klingel.stand(r, Date.now())).sort(), ['bis', 'seit', 'video']);
    const E = JSON.parse(JSON.stringify(require('../config.beispiel.json')));
    const mit = stand.baue({ roh: { klingel: r }, zeiten: {}, jetzt: Date.now(), E: { ...E, klingel: { geraet: 'http://10.20.30.40', video: 'http://172.17.0.1:1984' } } });
    assert.deepEqual(Object.keys(mit.detail.klingel).sort(), ['bis', 'seit', 'video']);
    assert.doesNotMatch(JSON.stringify(mit), /verbunden|lage/);
  } finally { await k.stopp(); n.srv.close(); }
});

test('ohne Zugang in der Umgebung: keine Anfrage, einmal „Klingel: Zugang fehlt“; Stand ohne Klingeln', async () => {
  const n = await klingelNachbildung();
  const log = [];
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${n.port}` }, umgebung: { KLINGEL_BENUTZER: 'x' }, log: (t) => log.push(t) });
  try {
    k.starte();
    assert.equal(await k.schritt(), null);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(n.anfragen.length, 0);
    assert.deepEqual(log, ['Klingel: Zugang fehlt']);
    assert.deepEqual(klingel.stand(k.roh(), Date.now()), { seit: null, bis: null, video: false });
    assert.deepEqual(k.fenster(Date.now()), { offen: false, ende: 0 });
  } finally { await k.stopp(); n.srv.close(); }
});

// ---------- Bildschirm an (Fully)
function fullyNachbildung() {
  const n = { anfragen: [] };
  n.srv = http.createServer((req, res) => { n.anfragen.push([req.method, req.url]); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"status":"OK","statustext":"Switching the screen on"}'); });
  return new Promise((r) => n.srv.listen(0, '127.0.0.1', () => { n.port = n.srv.address().port; r(n); }));
}

test('Bildschirm an: GET screenOn, dann stopScreensaver, mit kodiertem Passwort, höchstens einmal je 10 s; Protokoll ohne Passwort', async () => {
  const n = await fullyNachbildung();
  const log = [];
  let jetzt = 0;
  const b = bildschirm.erstelle({ tablet: { host: '127.0.0.1', port: n.port }, umgebung: { FULLY_PASSWORT: 'a&b c/#?' }, log: (t) => log.push(t), uhr: () => jetzt });
  try {
    assert.equal(await b.an(), true);
    jetzt += 9000;
    assert.equal(await b.an(), null);
    jetzt += 1000;
    assert.equal(await b.an(), true);
    const an = ['GET', '/?cmd=screenOn&type=json&password=a%26b%20c%2F%23%3F'];
    const schoner = ['GET', '/?cmd=stopScreensaver&type=json&password=a%26b%20c%2F%23%3F'];
    assert.deepEqual(n.anfragen, [an, schoner, an, schoner]);
    assert.deepEqual(log, ['Tablet: Bildschirm an', 'Tablet: Bildschirm an']);
    // erlaubt: nichts anderes
    const z = { host: '127.0.0.1', port: n.port };
    assert.equal(bildschirm.erlaubt(z, '127.0.0.1', n.port, '/?cmd=screenOff&type=json&password=x', 'x'), false);
    assert.equal(bildschirm.erlaubt(z, '127.0.0.2', n.port, '/?cmd=screenOn&type=json&password=x', 'x'), false);
    assert.equal(bildschirm.erlaubt(z, '127.0.0.1', n.port, '/?cmd=screenOn&type=json&password=x&cmd=loadURL', 'x'), false);
    assert.equal(bildschirm.erlaubt(z, '127.0.0.1', n.port, '/?cmd=screenOn&type=json&password=', ''), false);
    assert.equal(bildschirm.erlaubt(z, '127.0.0.1', n.port, '/?cmd=stopScreensaver&type=json&password=x', 'x'), true);
    assert.equal(bildschirm.erlaubt(z, '127.0.0.1', n.port, '/?cmd=startScreensaver&type=json&password=x', 'x'), false);
  } finally { n.srv.close(); }
});

test('Bildschirm an: ohne FULLY_PASSWORT oder ohne tablet still nichts', async () => {
  const n = await fullyNachbildung();
  const log = [];
  try {
    assert.equal(await bildschirm.erstelle({ tablet: { host: '127.0.0.1', port: n.port }, umgebung: {}, log: (t) => log.push(t) }).an(), null);
    assert.equal(await bildschirm.erstelle({ tablet: null, umgebung: { FULLY_PASSWORT: 'x' }, log: (t) => log.push(t) }).an(), null);
    assert.equal(n.anfragen.length, 0);
    assert.deepEqual(log, []);
    // nicht erreichbar: false, Meldung ohne Einzelheiten
    const b = bildschirm.erstelle({ tablet: { host: '127.0.0.1', port: 1 }, umgebung: { FULLY_PASSWORT: 'geheim' }, log: (t) => log.push(t) });
    assert.equal(await b.an(), false);
    assert.deepEqual(log, ['Tablet: Bildschirm an nicht angenommen']);
  } finally { n.srv.close(); }
});

test('Stand: detail.klingel nur mit klingel {seit, bis, video}; oben weiter dieselben Schlüssel; nie Zugang oder Adresse', () => {
  const stand = require('../src/stand.js');
  const E = JSON.parse(JSON.stringify(require('../config.beispiel.json')));
  const jetzt = 1_800_000_000_000;
  const ohne = stand.baue({ roh: {}, zeiten: {}, jetzt, E });
  assert.equal('klingel' in ohne.detail, false, 'ohne klingel kein Eintrag');
  const Ek = { ...E, klingel: { geraet: 'http://10.20.30.40', video: 'http://172.17.0.1:1984', dauer_s: 60 } };
  const leer = stand.baue({ roh: {}, zeiten: {}, jetzt, E: Ek });
  assert.deepEqual(leer.detail.klingel, { seit: null, bis: null, video: false });
  const mit = stand.baue({ roh: { klingel: { seit: jetzt - 12000, dauer_ms: 60000, video: true, abfrage: jetzt } }, zeiten: {}, jetzt, E: Ek });
  assert.deepEqual(mit.detail.klingel, { seit: jetzt - 12000, bis: jetzt + 48000, video: true });
  assert.deepEqual(Object.keys(mit).sort(), Object.keys(ohne).sort(), 'kein neuer Schlüssel oben');
  assert.doesNotMatch(JSON.stringify(mit), /10\.20\.30\.40|172\.17\.0\.1/);
});

test('Nachbildung: Klingeln an der Klingel → Bildschirm an bei Fully, Fenster offen, Video über /klingel/ws von der go2rtc-Attrappe', async () => {
  const net = require('node:net');
  const fs = require('node:fs');
  const path = require('node:path');
  const { starteKlingel, starteGo2rtc, starteFully } = require('../werkzeuge/quellen_nachbildung.js');
  const server = require('../src/server.js');
  const klingeldurch = require('../src/klingeldurch.js');
  const tmp = path.join(__dirname, 'tmp', 'klingel-nachbildung');
  fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'index.html'), '<!doctype html>');
  const kn = await starteKlingel(0, { klingelnAlleMs: 0 });
  const go = await starteGo2rtc(0);
  const fu = await starteFully(0);
  const bs = bildschirm.erstelle({ tablet: { host: '127.0.0.1', port: fu.address().port }, umgebung: { FULLY_PASSWORT: 'probe' } });
  const k = klingel.erstelle({ klingel: { geraet: `http://127.0.0.1:${kn.address().port}`, video: `http://127.0.0.1:${go.address().port}` }, umgebung: ZUGANG, beiKlingeln: () => bs.an() });
  const durch = klingeldurch.erstelle({ video: { host: '127.0.0.1', port: go.address().port }, strom: 'klingel', fenster: k.fenster });
  const s = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({}), tick: () => Date.now(), seitenOrdner: tmp, klingel: { stand: () => klingel.stand(k.roh(), Date.now()), durch } });
  try {
    await k.schritt();
    assert.equal(k.fenster(Date.now()).offen, false);
    kn.klingle();
    await k.schritt();
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(fu.befehle(), ['screenOn', 'stopScreensaver']);
    assert.equal(k.fenster(Date.now()).offen, true);
    assert.equal(klingel.stand(k.roh(), Date.now()).video, true);
    const empfangen = await new Promise((resolve) => {
      const c = net.connect(s.port, '127.0.0.1');
      let b = Buffer.alloc(0);
      const t = setTimeout(() => { c.destroy(); resolve(b); }, 1500);
      c.on('data', (d) => { b = Buffer.concat([b, d]); if (b.includes('TESTDATEN')) { clearTimeout(t); c.destroy(); resolve(b); } });
      c.on('connect', () => {
        c.write(`GET /klingel/ws HTTP/1.1\r\nHost: 127.0.0.1:${s.port}\r\nOrigin: http://127.0.0.1:${s.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`);
        const n = Buffer.from('{"type":"mse","value":"avc1.640029"}');
        const m = Buffer.from([9, 8, 7, 6]);
        c.write(Buffer.concat([Buffer.from([0x81, 0x80 | n.length]), m, Buffer.from(n.map((x, i) => x ^ m[i % 4]))]));
      });
    });
    const t = empfangen.toString('latin1');
    assert.match(t, /^HTTP\/1\.1 101/);
    assert.match(t, /"type":"mse","value":"video\/mp4; codecs=\\"avc1\.640029\\""/);
    assert.ok(t.includes('TESTDATEN'));
    assert.deepEqual(go.anfragen(), ['GET /api/ws?src=klingel (WebSocket)']);
    assert.deepEqual(kn.anfragen().filter((x, i, a) => a.indexOf(x) === i), ['Login', 'GetEvents']);
  } finally {
    await s.stopp(); durch.stopp(); await k.stopp();
    kn.close(); go.close(); fu.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
