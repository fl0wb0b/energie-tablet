'use strict';
// Türklingel (Reolink Video Doorbell PoE): Prüfung des Schlüssels klingel in der Konfiguration und die Erkennung des Klingelns.
// Rein lesend: An genau den Rechner aus klingel.geraet gehen genau drei Aufrufe mit festen Rümpfen, alle per POST an /cgi-bin/api.cgi:
//   Login      ?cmd=Login                     [{"cmd":"Login","param":{"User":{"Version":"0","userName":<Benutzer>,"password":<Passwort>}}}]
//   GetEvents  ?cmd=GetEvents&token=<Token>   [{"cmd":"GetEvents","action":0,"param":{"channel":0}}]
//   Logout     ?cmd=Logout&token=<Token>      [{"cmd":"Logout","param":{}}]
// Das Senden steht NUR hier (sende, node:http, Zeitgrenze 3 s, Antwort höchstens 16 kB, keine Weiterleitung). Benutzer und Passwort kommen
// nur aus der Umgebung (KLINGEL_BENUTZER, KLINGEL_PASSWORT), nie aus config.json; sie, das Token und die Adresse erscheinen nie im Stand, im
// Protokoll oder in einer Meldung. Im Protokoll stehen nur „Klingel: nicht erreichbar“, „Klingel: Anmeldung abgelehnt“, „Klingel: Zugang fehlt“,
// „Klingel: verbunden“ und „Klingel: es klingelt“ (jeweils beim Wechsel).
// Ablauf: anmelden, Token halten und eine Minute vor Ablauf erneuern (vorher abmelden), GetEvents im 1-s-Takt; visitor.alarm_state 0 → 1 ist
// ein Klingeln (höchstens eins je 10 s; der erste Wert nach dem Start gilt nur als Ausgangslage). Fehler: nie werfen, ruhig zurückfallen
// (2, 4, 8 … höchstens 60 s), Token verwerfen. Das Konto schonen: ist ein Token ungültig, wird es abgemeldet und einmal neu angemeldet; ist
// die Abfrage direkt nach der frischen Anmeldung wieder abgelehnt, gilt das als Fehler (Rückfall). Nach drei abgelehnten Anmeldungen in
// Folge ruht die Abfrage (RUHE_MS), bis eine Anmeldung gelingt. Läuft stopp() während einer Anmeldung, wird die frische Sitzung abgemeldet.
const http = require('node:http');

const SCHLUESSEL = ['geraet', 'video', 'strom', 'dauer_s', 'tablet'];
const TAKT_MS = 1000;
const ENTPRELL_MS = 10000;
const WARTE_START_MS = 2000;
const WARTE_MAX_MS = 60000;
const RUHE_MS = 30 * 60 * 1000; // nach drei abgelehnten Anmeldungen in Folge: so lange ruht die Abfrage
const ABGELEHNT_MAX = 3;
const ZEITGRENZE_MS = 3000;
const ANTWORT_MAX = 16384;
const ERNEUERN_VOR_S = 60; // Token so lange vor Ablauf erneuern
const LEASE_STANDARD_S = 3600;
const DAUER_STANDARD_S = 60;
const NACHLAUF_MS = 30000; // Video-Verbindungen enden spätestens dauer_s + 30 s nach dem Klingeln
const PFAD = '/cgi-bin/api.cgi';
const BEFEHLE = Object.freeze(['Login', 'GetEvents', 'Logout']);
const TOKEN = /^[A-Za-z0-9_-]{1,128}$/;
const STROM = /^[A-Za-z0-9_-]{1,40}$/;
const OKTETT = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const ADRESSE = new RegExp(`^http://(${OKTETT}(?:\\.${OKTETT}){3})(?::([1-9][0-9]{0,4}))?/?$`);

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
function imHausnetz(h) {
  const t = h.split('.').map(Number);
  return t[0] === 10 || (t[0] === 172 && t[1] >= 16 && t[1] <= 31) || (t[0] === 192 && t[1] === 168);
}

// "http://a.b.c.d[:port][/]" → {host, port} (Port ohne Angabe: standard), sonst null. Nur IPv4, kein Pfad, kein Zugang.
function adresse(text, standard = 80) {
  if (typeof text !== 'string') return null;
  const m = ADRESSE.exec(text);
  if (!m) return null;
  const host = text.slice(7).split(/[:/]/)[0];
  const port = m[m.length - 1] === undefined ? standard : Number(m[m.length - 1]);
  if (!(port >= 1 && port <= 65535)) return null;
  return { host, port };
}

// Prüfung der Einstellungen (Meldungen nennen nur Schlüsselpfade, nie Werte). Rechner im Hausnetz; 127.0.0.1 nur mit VORLAGEN=1 (Proben).
function pruefe(obj, umgebung = process.env) {
  const m = [];
  if (!istObjekt(obj) || obj.klingel === undefined) return m;
  const k = obj.klingel;
  if (!istObjekt(k)) return ['klingel: muss ein Objekt sein'];
  for (const x of Object.keys(k)) if (!SCHLUESSEL.includes(x)) m.push(`klingel.${x}: unbekannter Schlüssel`);
  const probe = !!umgebung && umgebung.VORLAGEN === '1';
  const rechner = (feld, pflicht, standard) => {
    if (k[feld] === undefined) { if (pflicht) m.push(`klingel.${feld}: fehlt`); return; }
    const a = adresse(k[feld], standard);
    if (!a) { m.push(`klingel.${feld}: muss http://<IPv4-Adresse>[:Port] ohne Pfad und ohne Zugang sein`); return; }
    if (!(probe && a.host === '127.0.0.1') && !imHausnetz(a.host)) m.push(`klingel.${feld}: muss im Hausnetz liegen (10.x, 172.16 bis 172.31, 192.168.x)`);
  };
  rechner('geraet', true, 80);
  rechner('video', false, 1984);
  rechner('tablet', false, 2323);
  if (k.strom !== undefined && (typeof k.strom !== 'string' || !STROM.test(k.strom))) m.push('klingel.strom: nur Buchstaben, Ziffern, _ und -, 1 bis 40 Zeichen');
  if (k.dauer_s !== undefined && (!Number.isInteger(k.dauer_s) || k.dauer_s < 10 || k.dauer_s > 300)) m.push('klingel.dauer_s: muss eine ganze Zahl von 10 bis 300 sein');
  return m;
}

// Fester Rumpf je Befehl; Zugang nur für Login
function rumpf(befehl, zugang) {
  if (befehl === 'Login') {
    return JSON.stringify([{ cmd: 'Login', param: { User: { Version: '0', userName: String(zugang.benutzer), password: String(zugang.passwort) } } }]);
  }
  if (befehl === 'GetEvents') return '[{"cmd":"GetEvents","action":0,"param":{"channel":0}}]';
  if (befehl === 'Logout') return '[{"cmd":"Logout","param":{}}]';
  return null;
}
function pfad(befehl, token) {
  if (befehl === 'Login') return `${PFAD}?cmd=Login`;
  return `${PFAD}?cmd=${befehl}&token=${token}`;
}

// Das einzige HTTP-Senden an die Klingel: POST an ziel {host, port}, nur die drei Befehle mit festem Rumpf.
// → Promise<{status, json}> (status 0: keine Antwort, Zeitgrenze, zu groß oder vor dem Senden abgelehnt); wirft nie.
function sende(ziel, befehl, token, zugang) {
  return new Promise((resolve) => {
    const nichts = { status: 0, json: null };
    if (!ziel || typeof ziel.host !== 'string' || !Number.isInteger(ziel.port) || !BEFEHLE.includes(befehl)) return resolve(nichts);
    if (befehl === 'Login' && !(zugang && typeof zugang.benutzer === 'string' && zugang.benutzer !== '' && typeof zugang.passwort === 'string' && zugang.passwort !== '')) return resolve(nichts);
    if (befehl !== 'Login' && !(typeof token === 'string' && TOKEN.test(token))) return resolve(nichts);
    const koerper = Buffer.from(rumpf(befehl, zugang), 'utf8');
    let fertig = false;
    let req = null;
    const ende = (x) => { if (fertig) return; fertig = true; clearTimeout(timer); if (req) req.destroy(); resolve(x); };
    const timer = setTimeout(() => ende(nichts), ZEITGRENZE_MS);
    try {
      req = http.request({
        host: ziel.host, port: ziel.port, method: 'POST', path: pfad(befehl, token), agent: false,
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(koerper.length) },
      }, (res) => {
        const st = res.statusCode; // Weiterleitungen (3xx) werden nicht verfolgt
        const teile = [];
        let n = 0;
        res.on('data', (d) => { n += d.length; if (n > ANTWORT_MAX) { ende(nichts); return; } teile.push(d); });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(Buffer.concat(teile).toString('utf8')); } catch { json = null; }
          ende({ status: st, json });
        });
        res.on('error', () => ende(nichts));
        res.on('aborted', () => ende(nichts));
      });
      req.on('error', () => ende(nichts));
      req.end(koerper);
    } catch { ende(nichts); }
  });
}

// Antwort lesen. Login → {token, lease_s} | {abgelehnt: true} | null (keine brauchbare Antwort)
// GetEvents → {alarm: 0|1} | {anmelden: true} (Token ungültig) | null
function lies(befehl, a) {
  if (!a || a.status !== 200 || !Array.isArray(a.json) || !istObjekt(a.json[0])) return a && a.status === 401 && befehl === 'Login' ? { abgelehnt: true } : null;
  const e = a.json[0];
  if (befehl === 'Login') {
    const t = e.code === 0 && istObjekt(e.value) && istObjekt(e.value.Token) ? e.value.Token : null;
    if (t && typeof t.name === 'string' && TOKEN.test(t.name)) {
      const l = Number.isInteger(t.leaseTime) && t.leaseTime > 0 ? t.leaseTime : LEASE_STANDARD_S;
      return { token: t.name, lease_s: l };
    }
    return istObjekt(e.error) || e.code !== 0 ? { abgelehnt: true } : null;
  }
  if (befehl === 'GetEvents') {
    if (e.code !== 0) return istObjekt(e.error) ? { anmelden: true } : null;
    const v = istObjekt(e.value) && istObjekt(e.value.visitor) ? e.value.visitor.alarm_state : undefined;
    return v === 0 || v === 1 ? { alarm: v } : null;
  }
  return null;
}

// erstelle({klingel (Konfiguration), umgebung, log, senden, uhr, beiKlingeln}) → {starte, stopp, schritt, roh, stand, fenster}
function erstelle({ klingel, umgebung = process.env, log, senden = sende, uhr = Date.now, beiKlingeln }) {
  const ziel = adresse(klingel && klingel.geraet, 80);
  const dauerMs = (klingel && Number.isInteger(klingel.dauer_s) ? klingel.dauer_s : DAUER_STANDARD_S) * 1000;
  const mitVideo = !!(klingel && adresse(klingel.video, 1984));
  const benutzer = umgebung && typeof umgebung.KLINGEL_BENUTZER === 'string' ? umgebung.KLINGEL_BENUTZER : '';
  const passwort = umgebung && typeof umgebung.KLINGEL_PASSWORT === 'string' ? umgebung.KLINGEL_PASSWORT : '';
  const mitZugang = benutzer !== '' && passwort !== '';
  const melde = (t) => { try { if (typeof log === 'function') log(t); } catch { /* Protokoll darf nie stören */ } };

  let token = null;
  let tokenBis = 0;
  let vorher = null; // letzter alarm_state (null: noch keiner seit dem Start/der Anmeldung)
  let seit = null; // Zeit des letzten Klingelns
  let abfrage = null; // Zeit der letzten gelungenen Abfrage
  let warte = 0; // aktuelle Wartezeit nach Fehlern (0: kein Fehler)
  let lage; // zuletzt gemeldet: 'verbunden' | 'nicht erreichbar' | 'Anmeldung abgelehnt' | 'Anmeldung abgelehnt, Abfrage ruht' | 'Abfrage abgelehnt'
  let abgelehnt = 0; // abgelehnte Anmeldungen in Folge (nur eine gelungene Anmeldung setzt zurück)
  let neu = false; // nach „Token ungültig“ neu angemeldet, noch keine gelungene Abfrage seither
  let timer = null;
  let gestoppt = false;

  const meldeLage = (l) => { if (l === lage) return; const alt = lage; lage = l; if (l !== 'verbunden' || alt !== undefined) melde(`Klingel: ${l}`); };
  const fehler = (l) => {
    token = null;
    vorher = null;
    warte = warte ? Math.min(WARTE_MAX_MS, warte * 2) : WARTE_START_MS;
    meldeLage(l);
    return warte;
  };
  const sicher = async (befehl, tk, zg) => { try { return await senden(ziel, befehl, tk, zg); } catch { return { status: 0, json: null }; } };

  // Ein Durchlauf: (neu) anmelden falls nötig, einmal GetEvents. → Wartezeit bis zum nächsten Durchlauf in ms
  async function schritt() {
    if (!ziel || !mitZugang) return null;
    const jetzt0 = uhr();
    if (token && jetzt0 >= tokenBis) { // Token läuft bald ab: abmelden, dann neu anmelden
      const alt = token;
      token = null;
      await sicher('Logout', alt);
    }
    if (!token) {
      const a = lies('Login', await sicher('Login', null, { benutzer, passwort }));
      if (gestoppt) { if (a && a.token) await sicher('Logout', a.token); return null; }
      if (!a) return fehler('nicht erreichbar');
      if (a.abgelehnt) {
        abgelehnt += 1;
        if (abgelehnt < ABGELEHNT_MAX) return fehler('Anmeldung abgelehnt');
        token = null;
        vorher = null;
        warte = WARTE_MAX_MS;
        meldeLage('Anmeldung abgelehnt, Abfrage ruht');
        return RUHE_MS;
      }
      abgelehnt = 0;
      token = a.token;
      tokenBis = uhr() + Math.max(30, a.lease_s - ERNEUERN_VOR_S) * 1000;
    }
    const e = lies('GetEvents', await sicher('GetEvents', token));
    if (gestoppt) return null;
    if (!e) return fehler('nicht erreichbar');
    if (e.anmelden) { // Token nicht mehr gültig: abmelden, einmal im nächsten Takt neu anmelden; direkt danach wieder abgelehnt: Fehler
      const alt = token;
      token = null;
      await sicher('Logout', alt);
      if (gestoppt) return null;
      if (neu) return fehler('Abfrage abgelehnt');
      neu = true;
      return TAKT_MS;
    }
    neu = false;
    warte = 0;
    abfrage = uhr();
    meldeLage('verbunden');
    if (vorher === 0 && e.alarm === 1 && (seit === null || abfrage - seit >= ENTPRELL_MS)) {
      seit = abfrage;
      melde('Klingel: es klingelt');
      try { if (typeof beiKlingeln === 'function') beiKlingeln(seit); } catch { /* ignorieren */ }
    }
    vorher = e.alarm;
    return TAKT_MS;
  }

  async function lauf() {
    timer = null;
    if (gestoppt) return;
    let w = null;
    try { w = await schritt(); } catch { w = WARTE_MAX_MS; }
    if (!gestoppt && w !== null) timer = setTimeout(lauf, w);
  }

  return {
    starte() {
      if (!ziel) return;
      if (!mitZugang) { melde('Klingel: Zugang fehlt'); return; }
      lauf();
    },
    async stopp() {
      gestoppt = true;
      clearTimeout(timer);
      const alt = token;
      token = null;
      if (alt) await sicher('Logout', alt);
    },
    schritt,
    // für den Stand: Zeiten, nie Zugang, Token oder Adresse
    roh: () => ({ seit, dauer_ms: dauerMs, video: mitVideo, abfrage, lage: lage === undefined ? null : lage }),
    // Fenster für das Durchreichen des Videos: offen von seit bis seit + dauer_s; Verbindungen enden spätestens seit + dauer_s + 30 s
    fenster: (jetzt) => (seit === null ? { offen: false, ende: 0 } : { offen: jetzt >= seit && jetzt < seit + dauerMs, ende: seit + dauerMs + NACHLAUF_MS }),
  };
}

// Stand der Klingel aus roh(): {seit, bis, video}; video nur bei offenem Fenster und eingetragenem Video
function stand(r, jetzt) {
  if (!r) return null;
  const seit = typeof r.seit === 'number' ? r.seit : null;
  const bis = seit === null ? null : seit + r.dauer_ms;
  return { seit, bis, video: !!r.video && seit !== null && jetzt >= seit && jetzt < bis };
}

module.exports = { pruefe, adresse, rumpf, pfad, sende, lies, erstelle, stand, BEFEHLE, TAKT_MS, ENTPRELL_MS, WARTE_MAX_MS, RUHE_MS };
