'use strict';
// Kleiner HTTP-Server: Seite, Stand, mitgelieferte Fahrzeugbilder und Anlagenbild der Wärmepumpe, Gesundheitsauskunft.
// Aus der Anfrage wird nie ein Dateipfad gebaut; Dateien kommen aus einer festen Liste
// oder (Schrift) aus einem streng geprüften Namen.
// Genau ein Weg nimmt POST: /api/schalte. Er verlangt Origin = eigener Host (Host als IPv4-Adresse oder localhost, damit
// eine fremde Seite auch über einen umgeleiteten Namen nicht schalten kann), JSON höchstens 256 Byte mit genau
//   {name, wert}            Schalter der Venus (schalte); Instanz und Thema kommen nie aus der Anfrage
//   {ladepunkt, modus}      Lademodus eines Ladepunkts der Wallbox (wallbox, per HTTP an evcc)
//   {ladepunkt, ziel}       Ladeziel in Prozent (wallbox)
//   {geraet, an}            Gerät im Hausnetz ein/aus (geraet, per HTTP direkt an das Gerät)
//   {geraet, helligkeit}    Helligkeit 1 bis 100 (geraet, nur dimmbare)
// Was daraus gesendet wird, entscheiden allein schalte(), wallbox() bzw. geraet() (src/schalten.js, src/evccsteuern.js,
// src/geraetesteuern.js).
// Mit klingel (nur wenn klingel in der Konfiguration steht): GET /api/klingel (Stand der Klingel, klein, für den 1-s-Abruf der Seite) und,
// mit klingel.durch, genau EIN WebSocket-Weg GET /klingel/ws, den src/klingeldurch.js fest mit go2rtc verbindet. Nur dann hört der Server
// auf „upgrade“; ohne klingel bleibt alles wie vorher (auch die CSP der Seite).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const KOEPFE = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'",
  'Referrer-Policy': 'no-referrer',
};
const TYPEN = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
};
const FESTE = new Set(['stil.css', 'modell.mjs', 'bewegung.mjs', 'stern.mjs', 'daten.mjs', 'detail.mjs', 'detailmodell.mjs', 'schaltmodell.mjs',
  'detailzusatz.mjs', 'raeumemodell.mjs', 'abfallmodell.mjs', 'abfallkopf.mjs', 'kalendermodell.mjs', 'ringtext.mjs', 'wallboxmodell.mjs', 'pvmodell.mjs', 'folge.mjs',
  'klingel.mjs', 'klingelmodell.mjs', 'wp3d.mjs', 'wp3dmodell.mjs', 'wb3d.mjs', 'wb3dmodell.mjs', 'netz3d.mjs', 'netz3dmodell.mjs', 'pv3d.mjs', 'pv3dmodell.mjs',
  'haus3d.mjs', 'haus3dmodell.mjs', 'speicher3d.mjs', 'speicher3dmodell.mjs', 'wetter3d.mjs',
  'wetter3dmodell.mjs', 'hausansicht.mjs', 'hausmodell.mjs', 'stern3d.mjs', 'stern3dmodell.mjs']);
const SCHRIFT = /^\/schrift\/([A-Za-z0-9_-]{1,60})\.woff2$/;
const BILD = /^\/bild\/([a-z0-9-]{1,40})\.png$/;
const BILDER = new Set(['model3', 'modely']); // mitgelieferte Bilder in seite/bild
// Anlagenbild der Ansicht „Wärmepumpe“: genau diese drei Dateien in seite/bild/wp, fester Weg je Datei
const WP_BILDER = new Map(['anlage', 'anlage_aus', 'luefter'].map((n) => [`/bild/wp/${n}.webp`, `${n}.webp`]));
const WP_MODELL = '/bild/wp/modell.bin'; // Anlage in 3D (seite/bild/wp/modell.bin), genau dieser eine Weg
const WB_MODELL = '/bild/wallbox/modell.bin'; // Wallbox in 3D (seite/bild/wallbox/modell.bin), genau dieser eine Weg
const NZ_MODELL = '/bild/netz/modell.bin'; // Netz in 3D (seite/bild/netz/modell.bin), genau dieser eine Weg
const PV_MODELL = '/bild/pv/modell.bin'; // PV in 3D (seite/bild/pv/modell.bin), genau dieser eine Weg
const HAUS_MODELL = '/bild/haus/modell.bin'; // Haus in 3D (seite/bild/haus/modell.bin), genau dieser eine Weg
const SPEICHER_MODELL = '/bild/speicher/modell.bin'; // Speicher in 3D (seite/bild/speicher/modell.bin), genau dieser eine Weg
// Gebackenes Licht der sechs 3D-Ansichten: je Ansicht genau ao.bin (Verdeckung je Ecke) und, außer bei der Wärmepumpe, schatten.png
// (Schattenbild von Boden bzw. Wand) in seite/bild/<ansicht>, fester Weg je Datei
const GEBACKEN = new Map([
  ...['wp', 'wallbox', 'netz', 'pv', 'haus', 'speicher'].map((n) => [`/bild/${n}/ao.bin`, { ordner: n, datei: 'ao.bin', typ: 'application/octet-stream' }]),
  ...['wallbox', 'netz', 'pv', 'haus', 'speicher'].map((n) => [`/bild/${n}/schatten.png`, { ordner: n, datei: 'schatten.png', typ: 'image/png' }]),
]);
// Wetter in 3D: genau die gebackenen Wolkenbilder und die Mondsichel in seite/bild/wetter, fester Weg je Datei
const WETTER_BILDER = new Map(['wolke0', 'wolke1', 'wolke2', 'wolke3', 'wolke4', 'wolke5', 'mond'].map((n) => [`/bild/wetter/${n}.webp`, `${n}.webp`]));
// Hausansicht der Übersicht: genau die beiden Grundbilder, die beiden Lüfterstreifen und die Lage der Teile in seite/bild/hausansicht,
// fester Weg je Datei
const HAUS_ANSICHT = new Map([
  ...['nacht', 'tag', 'luefter_nacht', 'luefter_tag'].map((n) => [`/bild/hausansicht/${n}.webp`, { datei: `${n}.webp`, typ: 'image/webp' }]),
  ['/bild/hausansicht/szene.json', { datei: 'szene.json', typ: 'application/json; charset=utf-8' }],
]);
const TON = /^\/ton\/([a-z0-9-]{1,40})\.mp3$/;
const TOENE = new Set(['muell']); // mitgelieferte Töne in seite/ton
const VORLAGE = /^\/vorlage\/([a-z0-9_]{1,40})\.json$/;
const TICK_MAX_MS = 30000;
const SCHALTE = '/api/schalte';
const RUMPF_MAX = 256;
const RUMPF_MS = 5000; // so lange darf das Lesen des Rumpfs dauern
const HOST = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}|localhost)(?::\d{1,5})?$/;
const JSON_TYP = /^application\/json\s*(;\s*charset=utf-8\s*)?$/i;
const ANTWORTEN = new Set([200, 400, 403, 404, 429, 502, 503]);
const TITEL_MAX = 60;
// CSP der Seite mit klingel: Video über MSE (blob:) und den WebSocket zum eigenen Host
const CSP_KLINGEL = "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; media-src 'self' blob:; connect-src 'self'";

// Herkunft prüfen: Origin genau http://<Host>, Host eine IPv4-Adresse oder localhost (mit Port)
function eigeneHerkunft(req) {
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (typeof host !== 'string' || typeof origin !== 'string' || !HOST.test(host)) return false;
  return origin === `http://${host}`;
}

// Rumpf in einer der Formen oben, mit genau diesen beiden Schlüsseln; sonst null.
// {"name": Text, "wert": 0 | 1 | "druck" | Zahl} → {art: 'venus', name, wert}
// {"ladepunkt": Text, "modus": Text} / {"ladepunkt": Text, "ziel": Zahl} → {art: 'wallbox', anfrage}
// {"geraet": Text, "an": true|false} / {"geraet": Text, "helligkeit": Zahl} → {art: 'geraet', anfrage}
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
function leseBefehl(text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  const k = Object.keys(o).sort().join(',');
  if (k === 'name,wert') {
    if (typeof o.name !== 'string') return null;
    const w = o.wert;
    if (!istZahl(w) && w !== 'druck') return null;
    return { art: 'venus', name: o.name, wert: w };
  }
  if (k === 'ladepunkt,modus' || k === 'ladepunkt,ziel') {
    if (typeof o.ladepunkt !== 'string' || o.ladepunkt === '' || o.ladepunkt.length > TITEL_MAX) return null;
    if (k === 'ladepunkt,modus') return typeof o.modus === 'string' ? { art: 'wallbox', anfrage: { ladepunkt: o.ladepunkt, modus: o.modus } } : null;
    return istZahl(o.ziel) ? { art: 'wallbox', anfrage: { ladepunkt: o.ladepunkt, ziel: o.ziel } } : null;
  }
  if (k === 'an,geraet' || k === 'geraet,helligkeit') {
    if (typeof o.geraet !== 'string' || o.geraet === '' || o.geraet.length > TITEL_MAX) return null;
    if (k === 'an,geraet') return typeof o.an === 'boolean' ? { art: 'geraet', anfrage: { geraet: o.geraet, an: o.an } } : null;
    return istZahl(o.helligkeit) ? { art: 'geraet', anfrage: { geraet: o.geraet, helligkeit: o.helligkeit } } : null;
  }
  return null;
}

function starte({ E, stand, tick, seitenOrdner, schalte, wallbox, geraet, klingel, vorlagenOrdner = path.join(__dirname, '..', 'test', 'vorlagen') }) {
  const mitKlingel = !!klingel && typeof klingel.stand === 'function';
  const durch = mitKlingel && klingel.durch && typeof klingel.durch.upgrade === 'function' ? klingel.durch : null;
  // Vorlagen für Standbilder nur, wenn die Umgebung beim Start VORLAGEN=1 setzt
  const vorlagenAn = process.env.VORLAGEN === '1';
  const sende = (req, res, status, typ, koerper, extra = {}) => {
    res.writeHead(status, { ...KOEPFE, 'Content-Type': typ, 'Content-Length': koerper.length, ...extra });
    res.end(req.method === 'HEAD' ? undefined : koerper);
  };
  const json = (req, res, status, obj, extra) =>
    sende(req, res, status, 'application/json; charset=utf-8', Buffer.from(JSON.stringify(obj)), extra);
  const nichtDa = (req, res) => sende(req, res, 404, 'text/plain; charset=utf-8', Buffer.from('nicht gefunden'));

  // Liest eine Datei und antwortet; fehlt sie oder ist nicht lesbar: 404.
  const datei = (req, res, pfad, typ, extra) => {
    fs.readFile(pfad, (fehler, inhalt) => {
      if (res.headersSent) return;
      if (fehler) return nichtDa(req, res);
      sende(req, res, 200, typ, inhalt, extra);
    });
  };

  // POST /api/schalte; Antwort {"ok":true}: Venus-Schalter abgesendet bzw. evcc hat angenommen (200)
  const schalteWeg = (req, res) => {
    const nein = (status) => { if (!res.headersSent) json(req, res, status, { ok: false }, { 'Cache-Control': 'no-store', Connection: 'close' }); };
    if (typeof schalte !== 'function' && typeof wallbox !== 'function' && typeof geraet !== 'function') { req.resume(); return nein(404); }
    if (!eigeneHerkunft(req)) { req.resume(); return nein(403); }
    if (!JSON_TYP.test(String(req.headers['content-type'] || ''))) { req.resume(); return nein(400); }
    const laenge = Number(req.headers['content-length']);
    if (Number.isFinite(laenge) && laenge > RUMPF_MAX) { nein(413); return req.destroy(); }
    const teile = [];
    let n = 0;
    let fertig = false;
    const frist = setTimeout(() => { if (!fertig) { fertig = true; nein(400); req.destroy(); } }, RUMPF_MS);
    req.on('data', (d) => {
      if (fertig) return;
      n += d.length;
      if (n > RUMPF_MAX) { fertig = true; clearTimeout(frist); nein(413); req.destroy(); return; }
      teile.push(d);
    });
    req.on('error', () => { fertig = true; clearTimeout(frist); });
    req.on('end', () => {
      if (fertig) return;
      fertig = true;
      clearTimeout(frist);
      const b = leseBefehl(Buffer.concat(teile).toString('utf8'));
      if (!b) return nein(400);
      const fertigMit = (r) => {
        const st = r && ANTWORTEN.has(r.status) ? r.status : 503;
        if (st !== 200) return nein(st);
        if (!res.headersSent) json(req, res, 200, { ok: true }, { 'Cache-Control': 'no-store' });
      };
      const fn = b.art === 'venus' ? schalte : b.art === 'wallbox' ? wallbox : geraet;
      if (typeof fn !== 'function') return nein(404);
      let r = null;
      try { r = b.art === 'venus' ? fn(b.name, b.wert) : fn(b.anfrage); } catch { r = null; }
      if (r && typeof r.then === 'function') r.then(fertigMit, () => fertigMit(null));
      else fertigMit(r);
    });
  };

  const behandle = (req, res) => {
    const url0 = req.url || '';
    const q0 = url0.indexOf('?');
    if ((q0 === -1 ? url0 : url0.slice(0, q0)) === SCHALTE) {
      if (req.method === 'POST') return schalteWeg(req, res);
      req.resume();
      return sende(req, res, 405, 'text/plain; charset=utf-8', Buffer.from('nicht erlaubt'), { Allow: 'POST' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      req.resume();
      return sende(req, res, 405, 'text/plain; charset=utf-8', Buffer.from('nicht erlaubt'), { Allow: 'GET, HEAD' });
    }
    const url = req.url || '';
    const q = url.indexOf('?');
    const weg = q === -1 ? url : url.slice(0, q);

    if (weg === '/') {
      // mit klingel: Video (blob:) und WebSocket zum eigenen Host erlauben; der Host steht nur in der Kopfzeile, wenn er die strenge Form hat
      const host = req.headers.host;
      const csp = mitKlingel ? { 'Content-Security-Policy': CSP_KLINGEL + (typeof host === 'string' && HOST.test(host) ? ` ws://${host}` : '') } : {};
      return datei(req, res, path.join(seitenOrdner, 'index.html'), TYPEN['.html'], { 'Cache-Control': 'no-cache', ...csp });
    }
    if (weg === '/api/klingel' && mitKlingel) {
      let k;
      try { k = klingel.stand(); } catch { return json(req, res, 500, { ok: false }); }
      return json(req, res, 200, k, { 'Cache-Control': 'no-store' });
    }
    if (weg === '/api/stand') {
      let s;
      try { s = stand(); } catch {
        console.log(`${new Date().toISOString()} Stand konnte nicht gebaut werden`);
        return json(req, res, 500, { ok: false });
      }
      return json(req, res, 200, s, { 'Cache-Control': 'no-store' });
    }
    if (weg === '/api/gesundheit') {
      let t = 0;
      try { t = Number(tick()); } catch { t = 0; }
      const ok = Number.isFinite(t) && Date.now() - t <= TICK_MAX_MS;
      return json(req, res, ok ? 200 : 503, { ok }, { 'Cache-Control': 'no-store' });
    }
    if (weg.startsWith('/') && FESTE.has(weg.slice(1))) {
      const name = weg.slice(1);
      return datei(req, res, path.join(seitenOrdner, name), TYPEN[path.extname(name)], { 'Cache-Control': 'no-cache' });
    }
    const sm = SCHRIFT.exec(weg);
    if (sm) return datei(req, res, path.join(seitenOrdner, 'schrift', `${sm[1]}.woff2`), TYPEN['.woff2'], { 'Cache-Control': 'no-cache' });
    // festes Musterbild der Klingel für Standbilder (nur mit VORLAGEN=1; neutral, selbst gezeichnet)
    if (vorlagenAn && weg === '/vorlage/klingel_muster.svg') return datei(req, res, path.join(vorlagenOrdner, 'klingel_muster.svg'), 'image/svg+xml', { 'Cache-Control': 'no-store' });
    const vm = vorlagenAn ? VORLAGE.exec(weg) : null;
    if (vm) return datei(req, res, path.join(vorlagenOrdner, `${vm[1]}.json`), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
    const bm = BILD.exec(weg);
    if (bm && BILDER.has(bm[1])) {
      return datei(req, res, path.join(seitenOrdner, 'bild', `${bm[1]}.png`), 'image/png', { 'Cache-Control': 'no-cache' });
    }
    if (WP_BILDER.has(weg)) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'wp', WP_BILDER.get(weg)), 'image/webp', { 'Cache-Control': 'no-cache' });
    }
    if (weg === WP_MODELL) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'wp', 'modell.bin'), 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    }
    if (weg === WB_MODELL) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'wallbox', 'modell.bin'), 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    }
    if (weg === NZ_MODELL) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'netz', 'modell.bin'), 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    }
    if (weg === PV_MODELL) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'pv', 'modell.bin'), 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    }
    if (weg === HAUS_MODELL) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'haus', 'modell.bin'), 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    }
    if (weg === SPEICHER_MODELL) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'speicher', 'modell.bin'), 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    }
    if (GEBACKEN.has(weg)) {
      const g = GEBACKEN.get(weg);
      return datei(req, res, path.join(seitenOrdner, 'bild', g.ordner, g.datei), g.typ, { 'Cache-Control': 'no-cache' });
    }
    if (WETTER_BILDER.has(weg)) {
      return datei(req, res, path.join(seitenOrdner, 'bild', 'wetter', WETTER_BILDER.get(weg)), 'image/webp', { 'Cache-Control': 'no-cache' });
    }
    if (HAUS_ANSICHT.has(weg)) {
      const d = HAUS_ANSICHT.get(weg);
      return datei(req, res, path.join(seitenOrdner, 'bild', 'hausansicht', d.datei), d.typ, { 'Cache-Control': 'no-cache' });
    }
    if (weg === '/bild/eis.webp') { // Eisblock hinter einem eingefrorenen Raum der Übersicht
      return datei(req, res, path.join(seitenOrdner, 'bild', 'eis.webp'), 'image/webp', { 'Cache-Control': 'no-cache' });
    }
    const tm = TON.exec(weg);
    if (tm && TOENE.has(tm[1])) {
      return datei(req, res, path.join(seitenOrdner, 'ton', `${tm[1]}.mp3`), 'audio/mpeg', { 'Cache-Control': 'no-cache' });
    }
    return nichtDa(req, res);
  };

  const srv = http.createServer((req, res) => {
    try { behandle(req, res); } catch {
      try { if (!res.headersSent) json(req, res, 500, { ok: false }); else res.end(); } catch { /* ignorieren */ }
    }
  });

  // Nur mit Durchreichen: Upgrade-Anfragen gehen an src/klingeldurch.js (dort genau ein Weg, sonst Absage)
  if (durch) {
    srv.on('upgrade', (req, socket, head) => {
      try { durch.upgrade(req, socket, head, eigeneHerkunft(req)); } catch { try { socket.destroy(); } catch { /* ignorieren */ } }
    });
  }

  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(E.port, E.adresse, () => {
      srv.removeListener('error', reject);
      srv.on('error', () => { /* Verbindungsfehler ignorieren */ });
      resolve({
        port: srv.address().port,
        stopp: () => new Promise((r) => { if (durch && typeof durch.stopp === 'function') { try { durch.stopp(); } catch { /* ignorieren */ } } srv.close(() => r()); srv.closeAllConnections(); }),
      });
    });
  });
}

module.exports = { starte };
