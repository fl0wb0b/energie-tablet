'use strict';
// Bildschirm des Tablets einschalten: vierter, eng begrenzter Schreibweg der App. Beim Klingeln genau
//   GET <tablet>/?cmd=screenOn&type=json&password=<FULLY_PASSWORT, mit encodeURIComponent>
//   GET <tablet>/?cmd=stopScreensaver&type=json&password=<…>   (screenOn allein beendet den Schoner nicht)
// an Fully Kiosk, nur an den Rechner aus klingel.tablet, nur diese zwei Befehle, je Zeitgrenze 3 s, keine Weiterleitung, Antwort höchstens
// 4 kB gelesen und verworfen, höchstens einmal je 10 s. Das Passwort kommt nur aus der Umgebung (FULLY_PASSWORT) und erscheint nie im
// Protokoll, im Stand oder in einer Meldung. Ohne tablet oder ohne FULLY_PASSWORT entfällt das still.
const http = require('node:http');

const BEFEHL = '/?cmd=screenOn&type=json&password=';
const SCHONER_AUS = '/?cmd=stopScreensaver&type=json&password=';
const BEFEHLE = [BEFEHL, SCHONER_AUS];
const ZEITGRENZE_MS = 3000;
const ANTWORT_MAX = 4096;
const SPERRE_MS = 10000;

// erlaubt(ziel, host, port, pfad, passwort) → boolean: genau einer der zwei Befehle an genau diesen Rechner
function erlaubt(ziel, host, port, pfad, passwort) {
  if (!ziel || typeof passwort !== 'string' || passwort === '') return false;
  return host === ziel.host && port === ziel.port && BEFEHLE.some((b) => pfad === b + encodeURIComponent(passwort));
}

// Das einzige HTTP-Senden an das Tablet → Promise<Status> (0: keine Antwort oder abgelehnt); wirft nie
function sende(ziel, passwort, befehl = BEFEHL) {
  return new Promise((resolve) => {
    const pfad = (BEFEHLE.includes(befehl) ? befehl : BEFEHL) + encodeURIComponent(String(passwort));
    if (!ziel || !erlaubt(ziel, ziel.host, ziel.port, pfad, passwort)) return resolve(0);
    let fertig = false;
    let req = null;
    const ende = (st) => { if (fertig) return; fertig = true; clearTimeout(timer); if (req) req.destroy(); resolve(st); };
    const timer = setTimeout(() => ende(0), ZEITGRENZE_MS);
    try {
      req = http.request({ host: ziel.host, port: ziel.port, method: 'GET', path: pfad, agent: false }, (res) => {
        const st = res.statusCode;
        let n = 0;
        res.on('data', (d) => { n += d.length; if (n > ANTWORT_MAX) ende(st); });
        res.on('end', () => ende(st));
        res.on('error', () => ende(0));
        res.on('aborted', () => ende(0));
      });
      req.on('error', () => ende(0));
      req.end();
    } catch { ende(0); }
  });
}

// erstelle({tablet: {host, port} | null, umgebung, log, senden, uhr}) → {an() → Promise<boolean|null>} (null: entfällt oder gesperrt)
function erstelle({ tablet, umgebung = process.env, log, senden = sende, uhr = Date.now }) {
  const passwort = umgebung && typeof umgebung.FULLY_PASSWORT === 'string' ? umgebung.FULLY_PASSWORT : '';
  const melde = (t) => { try { if (typeof log === 'function') log(t); } catch { /* Protokoll darf nie stören */ } };
  let zuletzt = -Infinity;
  async function an() {
    if (!tablet || passwort === '') return null;
    const jetzt = uhr();
    if (jetzt - zuletzt < SPERRE_MS) return null;
    zuletzt = jetzt;
    let st = 0;
    try { st = await senden(tablet, passwort, BEFEHL); } catch { st = 0; }
    try { await senden(tablet, passwort, SCHONER_AUS); } catch { /* Schoner bleibt; Bildschirm ist trotzdem an */ }
    melde(st === 200 ? 'Tablet: Bildschirm an' : 'Tablet: Bildschirm an nicht angenommen');
    return st === 200;
  }
  return { an };
}

module.exports = { erlaubt, sende, erstelle, BEFEHL, SCHONER_AUS, BEFEHLE };
