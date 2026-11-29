'use strict';
// Kleiner HTTP-Server: Seite, Stand, mitgelieferte Fahrzeugbilder, Gesundheitsauskunft.
// Aus der Anfrage wird nie ein Dateipfad gebaut; Dateien kommen aus einer festen Liste
// oder (Schrift) aus einem streng geprüften Namen.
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
const FESTE = new Set(['stil.css', 'modell.mjs', 'bewegung.mjs', 'stern.mjs', 'daten.mjs', 'detail.mjs', 'detailmodell.mjs']);
const SCHRIFT = /^\/schrift\/([A-Za-z0-9_-]{1,60})\.woff2$/;
const BILD = /^\/bild\/([a-z0-9-]{1,40})\.png$/;
const BILDER = new Set(['model3', 'modely']); // mitgelieferte Bilder in seite/bild
const VORLAGE = /^\/vorlage\/([a-z0-9_]{1,40})\.json$/;
const TICK_MAX_MS = 30000;

function starte({ E, stand, tick, seitenOrdner, vorlagenOrdner = path.join(__dirname, '..', 'test', 'vorlagen') }) {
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

  const behandle = (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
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
      return datei(req, res, path.join(seitenOrdner, 'bild', `${bm[1]}.png`), 'image/png', { 'Cache-Control': 'public, max-age=86400' });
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
