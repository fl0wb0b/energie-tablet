'use strict';
// Geräte schalten: dritter, eng begrenzter Schreibweg der App, per HTTP direkt an einzelne Geräte aus geraete in der
// Konfiguration (nie tasmota, nie Einträge mit nur_lesen).
// Teil 1 ist eine reine Prüfung erlaubt(cfgListe, host, methode, pfad, rumpf): erlaubt ist genau, was sich aus einem
// schaltbaren Eintrag mit genau diesem host ergibt:
//   homekit: POST /rpc/Shelly.SetState mit genau {"id":<kanal>,"type":0,"state":{"state":true}} oder …false…
//   rgbw2:   GET /color/<kanal>?turn=on, GET /color/<kanal>?turn=off, bei dimmbar GET /color/<kanal>?turn=on&gain=<n> (n 1 bis 100)
// Nichts anderes, kein anderer Rechner, keine Farbe, kein anderer Weg.
// Teil 2 (befehl) baut aus Name und Wunsch den einen Befehl; Teil 3 (sende) ist das einzige HTTP-Senden an Geräte:
// legt jeden Befehl erlaubt() vor, Zeitgrenze 3 s, keine Weiterleitung, Antwort höchstens 4 kB gelesen und verworfen.
const http = require('node:http');
const bremseModul = require('./bremse.js');
const { nurLesen } = require('./quellen/geraete.js');

const ZEITGRENZE_MS = 3000;
const ANTWORT_MAX = 4096;
const PORT = 80;
const SET_STATE = '/rpc/Shelly.SetState';
const FARBE = /^\/color\/([0-8])\?turn=(on|off)(?:&gain=([1-9][0-9]?|100))?$/;

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const setState = (kanal, an) => `{"id":${kanal},"type":0,"state":{"state":${an ? 'true' : 'false'}}}`;

// erlaubt(cfgListe, host, methode, pfad, rumpf) → boolean
function erlaubt(cfgListe, host, methode, pfad, rumpf) {
  if (!Array.isArray(cfgListe) || typeof host !== 'string' || host === '' || typeof pfad !== 'string') return false;
  const leer = rumpf === undefined || rumpf === null || rumpf === '';
  return cfgListe.some((g) => {
    if (!istObjekt(g) || g.host !== host || nurLesen(g) || !Number.isInteger(g.kanal)) return false;
    if (g.art === 'homekit') {
      return methode === 'POST' && pfad === SET_STATE && typeof rumpf === 'string' && (rumpf === setState(g.kanal, true) || rumpf === setState(g.kanal, false));
    }
    if (g.art === 'rgbw2') {
      const m = FARBE.exec(pfad);
      if (methode !== 'GET' || !leer || !m || Number(m[1]) !== g.kanal) return false;
      if (m[3] === undefined) return true;
      return g.dimmbar === true && m[2] === 'on';
    }
    return false;
  });
}

// Befehl aus der Anfrage {geraet, an} oder {geraet, helligkeit}: {status, cfg, methode, pfad, rumpf, text}
//   400 unbekannt/falsche Form · 403 nur lesen · sonst 200 (ob der Zustand bekannt ist, prüft der Sammler)
function befehl(anfrage, cfgListe) {
  const nein = (status) => ({ status });
  if (!istObjekt(anfrage) || typeof anfrage.geraet !== 'string') return nein(400);
  const cfg = (Array.isArray(cfgListe) ? cfgListe : []).find((g) => istObjekt(g) && g.name === anfrage.geraet);
  if (!cfg) return nein(400);
  if (nurLesen(cfg)) return nein(403);
  const mitAn = Object.prototype.hasOwnProperty.call(anfrage, 'an');
  let r;
  if (mitAn) {
    if (typeof anfrage.an !== 'boolean') return nein(400);
    r = cfg.art === 'homekit'
      ? { methode: 'POST', pfad: SET_STATE, rumpf: setState(cfg.kanal, anfrage.an) }
      : { methode: 'GET', pfad: `/color/${cfg.kanal}?turn=${anfrage.an ? 'on' : 'off'}`, rumpf: '' };
    r.text = anfrage.an ? 'an' : 'aus';
  } else {
    const n = anfrage.helligkeit;
    if (!(cfg.art === 'rgbw2' && cfg.dimmbar === true) || !Number.isInteger(n) || n < 1 || n > 100) return nein(400);
    r = { methode: 'GET', pfad: `/color/${cfg.kanal}?turn=on&gain=${n}`, rumpf: '', text: `${n} %` };
  }
  if (!erlaubt(cfgListe, cfg.host, r.methode, r.pfad, r.rumpf)) return nein(400);
  return { status: 200, cfg, ...r };
}

// Das einzige HTTP-Senden an Geräte: Status der Antwort (0 = keine Antwort, Zeitgrenze oder vor dem Senden abgelehnt).
// port nur für Proben auf 127.0.0.1 (sonst immer 80)
function sende(cfgListe, host, methode, pfad, rumpf, port = PORT) {
  return new Promise((resolve) => {
    if (!erlaubt(cfgListe, host, methode, pfad, rumpf)) return resolve(0);
    if (port !== PORT && host !== '127.0.0.1') return resolve(0);
    const koerper = methode === 'POST' ? Buffer.from(rumpf, 'utf8') : null;
    let fertig = false;
    let req = null;
    const ende = (st) => { if (fertig) return; fertig = true; clearTimeout(timer); if (req) req.destroy(); resolve(st); };
    const timer = setTimeout(() => ende(0), ZEITGRENZE_MS);
    try {
      const koepfe = koerper ? { 'Content-Type': 'application/json', 'Content-Length': String(koerper.length) } : {};
      req = http.request({ host, port, method: methode, path: pfad, agent: false, headers: koepfe }, (res) => {
        const st = res.statusCode; // Weiterleitungen (3xx) werden nicht verfolgt
        let n = 0;
        res.on('data', (d) => { n += d.length; if (n > ANTWORT_MAX) ende(st); });
        res.on('end', () => ende(st));
        res.on('error', () => ende(0));
        res.on('aborted', () => ende(0));
      });
      req.on('error', () => ende(0));
      req.end(koerper || undefined);
    } catch { ende(0); }
  });
}

// Hülle für den Sammler: steuere(anfrage, zustand(name) → {alt, an}) → Promise<{status, name}>; 200 nur bei 200 vom Gerät,
// sonst 502; Bremse gemeinsam mit den übrigen Schreibwegen (je Gerät 500 ms), gebucht vor dem Senden.
function erstelle({ geraete, bremse, log, port = () => PORT, senden = sende, uhr = Date.now }) {
  const liste = Array.isArray(geraete) ? geraete : [];
  const br = bremse && typeof bremse.frei === 'function' ? bremse : bremseModul.erstelle();
  const melde = (t) => { try { if (typeof log === 'function') log(t); } catch { /* Protokoll darf nie stören */ } };
  async function steuere(anfrage, zustand) {
    const b = befehl(anfrage, liste);
    if (b.status !== 200) return { status: b.status };
    const z = typeof zustand === 'function' ? zustand(b.cfg.name) : null;
    if (!z || z.alt || typeof z.an !== 'boolean') return { status: 503 }; // Gerät alt oder Zustand unbekannt: nicht blind schalten
    const jetzt = uhr();
    const schl = `geraet:${b.cfg.name}`;
    if (!br.frei(schl, jetzt)) return { status: 429 };
    br.buche(schl, jetzt);
    let st = 0;
    try { st = await senden(liste, b.cfg.host, b.methode, b.pfad, b.rumpf, port(b.cfg.host)); } catch { st = 0; }
    melde(st === 200 ? `Gerät: ${b.cfg.name} → ${b.text}` : `Gerät: ${b.cfg.name} → ${b.text} nicht angenommen (Status ${Number.isInteger(st) ? st : 0})`);
    return { status: st === 200 ? 200 : 502, name: b.cfg.name };
  }
  return { steuere };
}

module.exports = { erlaubt, befehl, sende, erstelle, PORT };
