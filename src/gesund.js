'use strict';
// Healthcheck: fragt den eigenen Dienst; Rückgabe 0 bei Status 200, sonst 1; ohne Ausgabe.
const { hole } = require('./abruf.js');
const einstellungen = require('./einstellungen.js');

async function pruefe(pfad) {
  try {
    const E = einstellungen.lade(pfad);
    const a = await hole(`http://127.0.0.1:${E.port}/api/gesundheit`, 5000);
    return a.status === 200 ? 0 : 1;
  } catch {
    return 1;
  }
}

if (require.main === module) {
  pruefe(process.env.EINSTELLUNGEN || '/config/einstellungen.json').then((c) => { process.exitCode = c; });
}

module.exports = { pruefe };
