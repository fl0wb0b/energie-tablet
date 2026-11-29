'use strict';
// Fahrzeugbilder: holt jedes Bild einmal nach <ordner>/bilder/<name>.png und hält es bereit.
const fs = require('node:fs');
const path = require('node:path');

const NAME_OK = /^[a-z0-9-]{1,40}$/;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_BYTES = 5 * 1024 * 1024;
const ZEITGRENZE_MS = 15000;
const PAUSEN_S = [60, 600, 21600];
const QUELLE = 'https://raw.githubusercontent.com/teslamotors/custom-wraps/master/';

function starte({ E, hole, ordner, log }) {
  const dir = path.join(ordner, 'bilder');
  const melde = (t) => { try { if (log) log(t); } catch { /* ignorieren */ } };
  const datei = (name) => path.join(dir, `${name}.png`);
  const da = (name) => { try { return fs.statSync(datei(name)).isFile(); } catch { return false; } };
  let gestoppt = false;
  const timer = new Set();

  const namen = [...new Set((Array.isArray(E && E.autos) ? E.autos : [])
    .map((a) => a && a.bild).filter((b) => typeof b === 'string' && NAME_OK.test(b)))];

  function annehmbar(a) {
    return !!a && a.status === 200 && Buffer.isBuffer(a.roh) && a.roh.length <= MAX_BYTES
      && a.roh.length >= PNG.length && a.roh.subarray(0, PNG.length).equals(PNG);
  }

  async function versuch(name, nr) {
    if (gestoppt || da(name)) return;
    let ok = false;
    try {
      const a = await hole(`${QUELLE}${name}/vehicle_image.png`, ZEITGRENZE_MS);
      if (gestoppt) return;
      if (annehmbar(a)) {
        fs.mkdirSync(dir, { recursive: true });
        const tmp = path.join(dir, `.${name}.png.neu`);
        fs.writeFileSync(tmp, a.roh);
        fs.renameSync(tmp, datei(name));
        ok = true;
      }
    } catch { ok = false; }
    if (ok) { melde(`Fahrzeugbild ${name}: geholt`); return; }
    if (nr === 0) melde(`Fahrzeugbild ${name}: noch nicht da`);
    if (gestoppt) return;
    const t = setTimeout(() => { timer.delete(t); versuch(name, nr + 1); }, PAUSEN_S[Math.min(nr, PAUSEN_S.length - 1)] * 1000);
    timer.add(t);
  }

  if (!(E && E.bilder_holen === false)) for (const name of namen) if (!da(name)) versuch(name, 0);

  return {
    pfad: (name) => (typeof name === 'string' && NAME_OK.test(name) && da(name) ? datei(name) : null),
    stopp() { gestoppt = true; for (const t of timer) clearTimeout(t); timer.clear(); },
  };
}

module.exports = { starte };
