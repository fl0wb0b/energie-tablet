'use strict';
// Startprogramm: verdrahtet Einstellungen, Sammler, Bilder und Server.
const path = require('node:path');
const einstellungen = require('./einstellungen.js');
const { hole } = require('./abruf.js');
const sammler = require('./sammler.js');
const bilder = require('./bilder.js');
const stand = require('./stand.js');
const server = require('./server.js');

const log = (t) => console.log(`${new Date().toISOString()} ${t}`);

async function main() {
  const pfad = process.env.EINSTELLUNGEN || '/config/einstellungen.json';
  let E;
  try {
    E = einstellungen.lade(pfad);
  } catch (e) {
    console.log(e.message);
    return 1;
  }
  const s = sammler.starte({ E, hole, log });
  const b = bilder.starte({ E, hole, ordner: E.daten.ordner, log });
  let srv;
  try {
    srv = await server.starte({
      E,
      stand: () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E }),
      bild: b.pfad,
      tick: s.tick,
      seitenOrdner: path.join(__dirname, '..', 'seite'),
    });
  } catch {
    s.stopp(); b.stopp();
    log('Server konnte nicht starten');
    return 1;
  }
  log(`energie-tablet läuft an Port ${srv.port}`);

  await new Promise((resolve) => {
    let aus = false;
    const ende = () => { if (!aus) { aus = true; resolve(); } };
    process.on('SIGTERM', ende);
    process.on('SIGINT', ende);
  });
  s.stopp();
  b.stopp();
  await srv.stopp();
  log('beendet');
  return 0;
}

main().then((c) => { process.exitCode = c; });
