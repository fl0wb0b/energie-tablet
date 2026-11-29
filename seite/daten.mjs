// Holt den Stand, baut das Modell und zeichnet. Kein Abruf in den anderen Modulen.
import { baue, ausfall, ohneVerbindung } from './modell.mjs';
import { aufbau, zeichne } from './stern.mjs';

const TAKT_MS = 5000;
const ABRUF_MS = 4000;
const VORLAGE = /^[a-z0-9_]{1,40}$/;

const svg = document.getElementById('bild');
aufbau(svg);

let letzterStand = null;
let letzterEmpfang = null; // performance.now() des letzten gelungenen Empfangs
const start = performance.now();

const gemeldet = new Set();
function zeige(stand) {
  try { zeichne(baue(stand)); } catch (e) {
    // Bild bleibt stehen; jeder Fehlertext wird einmal gemeldet
    const t = String((e && e.message) || e);
    if (!gemeldet.has(t)) { gemeldet.add(t); console.error('Zeichnen fehlgeschlagen:', t); }
  }
}

async function hole(pfad) {
  const ctl = new AbortController();
  const frist = setTimeout(() => ctl.abort(), ABRUF_MS);
  try {
    const antwort = await fetch(pfad, { cache: 'no-store', signal: ctl.signal });
    if (!antwort.ok) throw new Error('Antwort nicht in Ordnung');
    return await antwort.json();
  } finally { clearTimeout(frist); }
}

let laeuft = false;
async function runde(pfad) {
  if (laeuft) return; // keine neue Runde, solange die vorige läuft
  laeuft = true;
  try {
    letzterStand = await hole(pfad);
    letzterEmpfang = performance.now();
    zeige(letzterStand);
  } catch { /* der Ausfall wird unabhängig vom Holen geprüft */ } finally { laeuft = false; }
}

let ausgefallen = false;
function pruefeAusfall() {
  const aus = ausfall(letzterEmpfang === null ? start : letzterEmpfang, performance.now());
  if (aus && !ausgefallen) zeige(ohneVerbindung(letzterStand));
  ausgefallen = aus;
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
  setInterval(pruefeAusfall, 1000);
}
