'use strict';
// Kleiner HTTP-Server: Seite, Stand, mitgelieferte Fahrzeugbilder, Gesundheitsauskunft.
// Aus der Anfrage wird nie ein Dateipfad gebaut; Dateien kommen aus einer festen Liste
// oder (Schrift) aus einem streng geprüften Namen.
// Genau ein Weg nimmt POST: /api/schalte (Schalter der Venus). Er verlangt Origin = eigener Host (Host als IPv4-Adresse
// oder localhost, damit eine fremde Seite auch über einen umgeleiteten Namen nicht schalten kann), JSON mit genau
// {name, wert}, höchstens 256 Byte; Instanz und Thema kommen nie aus der Anfrage (das entscheidet schalte()).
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
  'detailzusatz.mjs', 'raeumemodell.mjs', 'abfallmodell.mjs', 'abfallkopf.mjs', 'ringtext.mjs']);
const SCHRIFT = /^\/schrift\/([A-Za-z0-9_-]{1,60})\.woff2$/;
const BILD = /^\/bild\/([a-z0-9-]{1,40})\.png$/;
const BILDER = new Set(['model3', 'modely']); // mitgelieferte Bilder in seite/bild
const VORLAGE = /^\/vorlage\/([a-z0-9_]{1,40})\.json$/;
const TICK_MAX_MS = 30000;
const SCHALTE = '/api/schalte';
const RUMPF_MAX = 256;
const RUMPF_MS = 5000; // so lange darf das Lesen des Rumpfs dauern
const HOST = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}|localhost)(?::\d{1,5})?$/;
const JSON_TYP = /^application\/json\s*(;\s*charset=utf-8\s*)?$/i;
const ANTWORTEN = new Set([200, 400, 404, 429, 503]);

// Herkunft prüfen: Origin genau http://<Host>, Host eine IPv4-Adresse oder localhost (mit Port)
function eigeneHerkunft(req) {
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (typeof host !== 'string' || typeof origin !== 'string' || !HOST.test(host)) return false;
  return origin === `http://${host}`;
}

// Rumpf {"name": Text, "wert": 0 | 1 | "druck" | Zahl} mit genau diesen beiden Schlüsseln; sonst null
function leseBefehl(text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  const k = Object.keys(o).sort();
  if (k.length !== 2 || k[0] !== 'name' || k[1] !== 'wert') return null;
  if (typeof o.name !== 'string') return null;
  const w = o.wert;
  if (!(typeof w === 'number' && Number.isFinite(w)) && w !== 'druck') return null;
  return { name: o.name, wert: w };
}

function starte({ E, stand, tick, seitenOrdner, schalte, vorlagenOrdner = path.join(__dirname, '..', 'test', 'vorlagen') }) {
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

  // POST /api/schalte; Antwort {"ok":true} bestätigt nur das Absenden
  const schalteWeg = (req, res) => {
    const nein = (status) => { if (!res.headersSent) json(req, res, status, { ok: false }, { 'Cache-Control': 'no-store', Connection: 'close' }); };
    if (typeof schalte !== 'function') { req.resume(); return nein(404); }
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
      let r = null;
      try { r = schalte(b.name, b.wert); } catch { r = null; }
      const st = r && ANTWORTEN.has(r.status) ? r.status : 503;
      if (st !== 200) return nein(st);
      json(req, res, 200, { ok: true }, { 'Cache-Control': 'no-store' });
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

    if (weg === '/') return datei(req, res, path.join(seitenOrdner, 'index.html'), TYPEN['.html'], { 'Cache-Control': 'no-cache' });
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
    const vm = vorlagenAn ? VORLAGE.exec(weg) : null;
    if (vm) return datei(req, res, path.join(vorlagenOrdner, `${vm[1]}.json`), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
    const bm = BILD.exec(weg);
    if (bm && BILDER.has(bm[1])) {
      return datei(req, res, path.join(seitenOrdner, 'bild', `${bm[1]}.png`), 'image/png', { 'Cache-Control': 'no-cache' });
    }
    return nichtDa(req, res);
  };

  const srv = http.createServer((req, res) => {
    try { behandle(req, res); } catch {
      try { if (!res.headersSent) json(req, res, 500, { ok: false }); else res.end(); } catch { /* ignorieren */ }
    }
  });

  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(E.port, E.adresse, () => {
      srv.removeListener('error', reject);
      srv.on('error', () => { /* Verbindungsfehler ignorieren */ });
      resolve({
        port: srv.address().port,
        stopp: () => new Promise((r) => { srv.close(() => r()); srv.closeAllConnections(); }),
      });
    });
  });
}

module.exports = { starte };
