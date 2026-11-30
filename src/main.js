'use strict';
// Startprogramm: verdrahtet Einstellungen, Sammler und Server.
const path = require('node:path');
const einstellungen = require('./einstellungen.js');
const { hole } = require('./abruf.js');
const sammler = require('./sammler.js');
const stand = require('./stand.js');
const tageszaehler = require('./tageszaehler.js');
const server = require('./server.js');

const log = (t) => console.log(`${new Date().toISOString()} ${t}`);

async function main() {
  const pfad = process.env.EINSTELLUNGEN || '/config/config.json';
  let E;
  try {
    E = einstellungen.lade(pfad);
  } catch (e) {
    console.log(e.message);
    return 1;
  }
  const s = sammler.starte({ E, hole, log });
  const zaehler = tageszaehler.erstelle({ ordner: E.daten.ordner });
  const baueStand = () => stand.baue({ roh: s.roh(), zeiten: s.zeiten(), jetzt: Date.now(), E, zaehler });
  // Der Tageszähler zählt bei jedem Lauf von stand.baue; damit er auch ohne Anfragen (Tablet aus) weiterzählt,
  // läuft der Stand zusätzlich alle 10 s (unter der Lückengrenze von 60 s)
  const zaehlTakt = setInterval(() => { try { baueStand(); } catch { /* nächster Takt */ } }, 10000);
  let srv;
  try {
    srv = await server.starte({
      E,
      stand: baueStand,
      tick: s.tick,
      // POST /api/schalte: Schalter der Venus (ohne schalter 404), Wallbox per HTTP an evcc (ohne quellen.evcc 404),
      // Geräte per HTTP direkt an das Gerät (ohne geraete 404)
      schalte: s.schalte,
      wallbox: s.steuereWallbox,
      geraet: s.steuereGeraet,
      seitenOrdner: path.join(__dirname, '..', 'seite'),
    });
  } catch {
    clearInterval(zaehlTakt);
    s.stopp();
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
  clearInterval(zaehlTakt);
  s.stopp();
  await srv.stopp();
  log('beendet');
  return 0;
}

main().then((c) => { process.exitCode = c; });
