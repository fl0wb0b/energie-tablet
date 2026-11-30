'use strict';
// Wallbox steuern: zweiter, eng begrenzter Schreibweg der App, per HTTP an evcc (Rechner aus quellen.evcc), nur für
// Ladepunkte der Wallbox. Nicht über MQTT: auf dem Broker der NAS hört die Wärmepumpe, diese Verbindung sendet nie.
// Teil 1 ist eine reine Prüfung (erlaubt): erlaubt sind genau
//   POST /api/loadpoints/<n>/mode/<modus>      mit <n> 1 bis 20 und <modus> aus off, pv, minpv, now, smart
//   POST /api/loadpoints/<n>/limitsoc/<prozent> mit <prozent> 20 bis 100 in Fünferschritten
// ohne Query, ohne Rumpf, genau so geschrieben (keine kodierten Zeichen, keine Großbuchstaben, kein „..“).
// Teil 2 (befehl) bestimmt <n> bei jedem Befehl über den Titel aus einem Zustand, den die Hülle (erstelle) unmittelbar vorher
// frisch per GET /api/state von evcc geholt hat (nie aus einem älteren Zustand oder dem MQTT-Baum): nur Titel aus
// ladepunkte.wallbox, nie einer aus ladepunkte.wp oder ladepunkte.warmwasser, nie ein Ladepunkt, den evcc als Heizgerät
// kennzeichnet (chargerFeatureHeating, chargerFeatureIntegratedDevice). Titel doppelt, fehlt, beide Kennzeichen fehlen ganz oder evcc nicht lesbar: nichts (503).
// Teil 3 (sende) ist das einzige HTTP-Senden an evcc: nur Pfade, die erlaubt() bestehen, nur an quellen.evcc (http://),
// Zeitgrenze 4 s, keine Weiterleitung, Antwort höchstens 4 kB gelesen und verworfen; ausgewertet wird nur der Status.
const http = require('node:http');
const bremseModul = require('./bremse.js');

const MODI = Object.freeze(['off', 'pv', 'minpv', 'now', 'smart']);
const WORT = Object.freeze({ off: 'Aus', pv: 'Sonne', minpv: 'Min + Sonne', now: 'Schnell', smart: 'Smart' });
const ZIEL_MIN = 20;
const ZIEL_MAX = 100;
const ZIEL_SCHRITT = 5;
const N_MAX = 20;
const ALT_MS = 30000; // wie die Grenze von evcc im Stand (src/stand.js)
const ZEITGRENZE_MS = 4000;
const ABRUF_MS = 3000; // frischer Zustand von evcc vor jedem Befehl
const ANTWORT_MAX = 4096;

const MODUS_WEG = /^\/api\/loadpoints\/([1-9][0-9]?)\/mode\/([a-z]{2,5})$/;
const ZIEL_WEG = /^\/api\/loadpoints\/([1-9][0-9]?)\/limitsoc\/([1-9][0-9]{1,2})$/;

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const titelVon = (x) => (typeof x === 'string' ? x.trim() : '');
const zielGut = (p) => Number.isInteger(p) && p >= ZIEL_MIN && p <= ZIEL_MAX && p % ZIEL_SCHRITT === 0;

// Gültige Modi aus der Konfiguration (wallbox_modi), nur Teilmengen der festen Liste; ohne Angabe alle fünf
function modiAus(E) {
  const l = E && Array.isArray(E.wallbox_modi) ? E.wallbox_modi : null;
  return l ? MODI.filter((m) => l.includes(m)) : [...MODI];
}

// erlaubt(methode, pfad[, modi]) → boolean; modi (optional) engt die feste Liste weiter ein
function erlaubt(methode, pfad, modi = MODI) {
  if (methode !== 'POST' || typeof pfad !== 'string') return false;
  const m = MODUS_WEG.exec(pfad);
  if (m) {
    const n = Number(m[1]);
    return n >= 1 && n <= N_MAX && MODI.includes(m[2]) && Array.isArray(modi) && modi.includes(m[2]);
  }
  const z = ZIEL_WEG.exec(pfad);
  if (z) {
    const n = Number(z[1]);
    return n >= 1 && n <= N_MAX && zielGut(Number(z[2])) && String(Number(z[2])) === z[2];
  }
  return false;
}

// Ladepunkte aus dem Zustand von evcc (HTTP /api/state mit oder ohne result, oder der Baum aus MQTT)
function ladepunkteAus(zustand) {
  let a = zustand;
  if (istObjekt(a) && istObjekt(a.result)) a = a.result;
  return istObjekt(a) && Array.isArray(a.loadpoints) ? a.loadpoints : null;
}

const istBool = (x) => x === true || x === false;
// unbekannt gilt nicht als „kein Heizgerät“: wenigstens eines der beiden Kennzeichen muss vorhanden sein
const kennzeichenDa = (lp) => istBool(lp.chargerFeatureHeating) || istBool(lp.chargerFeatureIntegratedDevice);
const istHeizung = (lp) => lp.chargerFeatureHeating === true || lp.chargerFeatureIntegratedDevice === true;
function istWp(titel, E) {
  const c = (E && E.ladepunkte) || {};
  return titel !== '' && (titel === titelVon(c.wp) || titel === titelVon(c.warmwasser));
}
const wallboxTitel = (E) => (E && E.ladepunkte && Array.isArray(E.ladepunkte.wallbox) ? E.ladepunkte.wallbox.map(titelVon).filter((t) => t !== '') : []);

// Lage eines Ladepunkts der Wallbox für Befehl und Anzeige: {status, n, lp}
//   400 Titel nicht unter ladepunkte.wallbox · 403 Wärmepumpe/Warmwasser oder in evcc als Heizgerät gekennzeichnet
//   404 ohne quellen.evcc · 503 evcc alt, Titel fehlt oder steht doppelt, Nummer über 20
// streng (nur beim Befehl): fehlen beim Ladepunkt beide Kennzeichen ganz, 503
function lage(titel, zustand, zeitMs, jetztMs, E, streng = false) {
  const t = titelVon(titel);
  if (typeof titel !== 'string' || t === '' || !wallboxTitel(E).includes(t)) return { status: 400 };
  if (istWp(t, E)) return { status: 403 };
  if (!E || !E.quellen || typeof E.quellen.evcc !== 'string' || E.quellen.evcc === '') return { status: 404 };
  if (typeof zeitMs !== 'number' || !Number.isFinite(zeitMs) || jetztMs - zeitMs > ALT_MS) return { status: 503 };
  const lps = ladepunkteAus(zustand);
  if (!lps) return { status: 503 };
  const treffer = [];
  lps.forEach((lp, i) => { if (istObjekt(lp) && titelVon(lp.title) === t) treffer.push(i); });
  if (treffer.length !== 1) return { status: 503 };
  const lp = lps[treffer[0]];
  if (istHeizung(lp)) return { status: 403 };
  if (streng && !kennzeichenDa(lp)) return { status: 503 };
  const n = treffer[0] + 1;
  if (n > N_MAX) return { status: 503 };
  return { status: 200, n, lp };
}

// Befehl aus der Anfrage {ladepunkt, modus} oder {ladepunkt, ziel}: {status, pfad, titel, text}
function befehl(b, zustand, zeitMs, jetztMs, E) {
  const nein = (status) => ({ status });
  if (!istObjekt(b) || typeof b.ladepunkt !== 'string') return nein(400);
  const modi = modiAus(E);
  const mitModus = Object.prototype.hasOwnProperty.call(b, 'modus');
  if (mitModus ? !(typeof b.modus === 'string' && modi.includes(b.modus)) : !zielGut(b.ziel)) return nein(400);
  const l = lage(b.ladepunkt, zustand, zeitMs, jetztMs, E, true);
  if (l.status !== 200) return nein(l.status);
  // Ladeziel nur mit angestecktem Auto, das einen Ladestand meldet
  if (!mitModus && !(l.lp.connected === true && typeof l.lp.vehicleSoc === 'number' && Number.isFinite(l.lp.vehicleSoc))) return nein(503);
  const pfad = mitModus ? `/api/loadpoints/${l.n}/mode/${b.modus}` : `/api/loadpoints/${l.n}/limitsoc/${b.ziel}`;
  if (!erlaubt('POST', pfad, modi)) return nein(400);
  const titel = titelVon(b.ladepunkt);
  return { status: 200, pfad, titel, text: mitModus ? WORT[b.modus] : `Ziel ${b.ziel} %` };
}

// Das einzige HTTP-Senden an evcc: Status der Antwort (0 = keine Antwort, abgelehnt vor dem Senden oder Zeitgrenze)
function sende(basis, pfad, modi = MODI) {
  return new Promise((resolve) => {
    if (!erlaubt('POST', pfad, modi)) return resolve(0);
    let u;
    try { u = new URL(basis); } catch { return resolve(0); }
    if (u.protocol !== 'http:' || u.username || u.password || u.pathname !== '/' || u.search || u.hash || !u.hostname) return resolve(0);
    let fertig = false;
    let req = null;
    const ende = (st) => { if (fertig) return; fertig = true; clearTimeout(timer); if (req) req.destroy(); resolve(st); };
    const timer = setTimeout(() => ende(0), ZEITGRENZE_MS);
    try {
      req = http.request({ host: u.hostname, port: u.port === '' ? 80 : Number(u.port), method: 'POST', path: pfad, agent: false, headers: { 'Content-Length': '0' } }, (res) => {
        const st = res.statusCode; // Weiterleitungen (3xx) werden nicht verfolgt: kein 200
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

// Hülle für den Sammler: steuere(anfrage) → Promise<{status}> (200 evcc nahm an, 502 evcc lehnte ab oder antwortete nicht,
// sonst die Prüfung). Unmittelbar vor jedem Befehl holt sie den Zustand frisch per GET /api/state (hole = src/abruf.js,
// Zeitgrenze 3 s); scheitert das oder ist die Antwort nicht lesbar: nichts senden (503). Nach dem Abruf folgt bis zum
// Senden kein Wartepunkt mehr. Bremse gemeinsam mit den übrigen Schreibwegen; gebucht wird unmittelbar vor dem Senden.
function erstelle({ E, bremse, log, senden = sende, uhr = Date.now, hole }) {
  const br = bremse && typeof bremse.frei === 'function' ? bremse : bremseModul.erstelle();
  const melde = (t) => { try { if (typeof log === 'function') log(t); } catch { /* Protokoll darf nie stören */ } };
  const modi = modiAus(E);
  async function frischerZustand() {
    try {
      const basis = E && E.quellen && E.quellen.evcc;
      if (typeof hole !== 'function' || typeof basis !== 'string') return null;
      const a = await hole(`${basis.replace(/\/+$/, '')}/api/state`, ABRUF_MS);
      return a && a.status === 200 && ladepunkteAus(a.json) ? a.json : null;
    } catch { return null; }
  }
  async function steuere(anfrage) {
    // Vorprüfung ohne Zustand (Form, Titel, Sperren): ungültige Anfragen kosten keinen Abruf
    const vor = befehl(anfrage, { loadpoints: [] }, uhr(), uhr(), E);
    if (vor.status === 400 || vor.status === 403 || vor.status === 404) return { status: vor.status };
    const titel = titelVon(anfrage.ladepunkt);
    const schluessel = `wallbox:${titel}`;
    if (!br.frei(schluessel, uhr())) return { status: 429 };
    const z = await frischerZustand();
    if (z === null) return { status: 503 };
    // ab hier bis zum Senden kein Warten mehr
    const jetzt = uhr();
    const b = befehl(anfrage, z, jetzt, jetzt, E);
    if (b.status !== 200) return { status: b.status };
    if (!br.frei(schluessel, jetzt)) return { status: 429 };
    br.buche(schluessel, jetzt);
    let st = 0;
    try { st = await senden(E.quellen.evcc, b.pfad, modi); } catch { st = 0; }
    melde(st === 200 ? `Wallbox: ${b.titel} → ${b.text}` : `Wallbox: ${b.titel} → ${b.text} nicht angenommen (Status ${Number.isInteger(st) ? st : 0})`);
    return { status: st === 200 ? 200 : 502 };
  }
  return { steuere, modi };
}

module.exports = { erlaubt, befehl, lage, sende, erstelle, modiAus, MODI, WORT, ALT_MS, ZIEL_MIN, ZIEL_MAX, ZIEL_SCHRITT };
