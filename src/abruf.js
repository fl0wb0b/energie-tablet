'use strict';
// Das einzige Modul für ausgehende Abrufe: nur GET, keine Weiterleitungen,
// wirft nie. Bei Zeitlimit, Verbindungsfehler oder Antwort über maxBytes (optional, Vorgabe und Obergrenze 5 MB) ist status 0.
const http = require('node:http');
const https = require('node:https');

const MAX_BYTES = 5 * 1024 * 1024;

function hole(url, zeitgrenzeMs, maxBytes = MAX_BYTES) {
  const grenze = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.min(maxBytes, MAX_BYTES) : MAX_BYTES;
  return new Promise((resolve) => {
    let fertig = false;
    let req = null;
    let timer = null;
    const ende = (ergebnis) => {
      if (fertig) return;
      fertig = true;
      clearTimeout(timer);
      resolve(ergebnis);
    };
    const fehlschlag = () => {
      if (req) req.destroy();
      ende({ status: 0, json: null, kopf: {}, roh: Buffer.alloc(0) });
    };

    let u;
    try { u = new URL(url); } catch { return fehlschlag(); }
    const modul = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!modul) return fehlschlag();

    timer = setTimeout(fehlschlag, zeitgrenzeMs);
    try {
      req = modul.request(u, { method: 'GET', agent: false }, (res) => {
        const teile = [];
        let summe = 0;
        res.on('data', (d) => {
          summe += d.length;
          if (summe > grenze) { res.destroy(); return fehlschlag(); }
          teile.push(d);
        });
        res.on('end', () => {
          const roh = Buffer.concat(teile);
          let json = null;
          try { json = JSON.parse(roh.toString('utf8')); } catch { json = null; }
          const kopf = {};
          for (const [k, v] of Object.entries(res.headers)) kopf[k.toLowerCase()] = v;
          ende({ status: res.statusCode, json, kopf, roh });
        });
        res.on('error', fehlschlag);
        res.on('aborted', fehlschlag);
      });
      req.on('error', fehlschlag);
      req.end();
    } catch {
      fehlschlag();
    }
  });
}

module.exports = { hole };
