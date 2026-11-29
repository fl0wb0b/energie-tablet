// Holt den Stand, baut das Modell und zeichnet. Kein Abruf in den anderen Modulen.
import { baue, alter, ohneVerbindung } from './modell.mjs';
import { aufbau, zeichne } from './stern.mjs';

const TAKT_MS = 5000;
const AUSFALL_S = 20;
const VORLAGE = /^[a-z0-9_]{1,40}$/;

const svg = document.getElementById('bild');
aufbau(svg);

let letzterStand = null;
let letzterEmpfang = null; // performance.now() des letzten gelungenen Empfangs
const start = performance.now();

function zeige(stand) {
  try { zeichne(baue(stand)); } catch { /* Bild bleibt stehen */ }
}

async function hole(pfad) {
  const antwort = await fetch(pfad, { cache: 'no-store' });
  if (!antwort.ok) throw new Error('Antwort nicht in Ordnung');
  return antwort.json();
}

async function runde(pfad) {
  try {
    letzterStand = await hole(pfad);
    letzterEmpfang = performance.now();
    zeige(letzterStand);
  } catch {
    // Das letzte Bild bleibt; erst nach 20 s ohne Empfang zeigt die Seite „ohne Verbindung“
    const s = alter(letzterStand, letzterEmpfang === null ? start : letzterEmpfang, performance.now());
    if (s >= AUSFALL_S) zeige(ohneVerbindung(letzterStand));
  }
}

const vorlage = new URLSearchParams(location.search).get('vorlage');
if (vorlage !== null) {
  // Standbilder: einmal die Vorlage laden, kein Takt. Synchron, damit das Bild schon beim
  // Ladeereignis fertig gezeichnet ist (Firefox ohne Fenster nimmt es dann auf).
  if (VORLAGE.test(vorlage)) {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', `/vorlage/${vorlage}.json`, false);
      x.send();
      if (x.status === 200) { letzterStand = JSON.parse(x.responseText); letzterEmpfang = performance.now(); zeige(letzterStand); }
    } catch { /* Seite bleibt leer */ }
  }
} else {
  runde('/api/stand');
  setInterval(() => runde('/api/stand'), TAKT_MS);
}
