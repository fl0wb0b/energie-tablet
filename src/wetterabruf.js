'use strict';
// Abruf des Wetterdienstes (Open-Meteo): eine von genau zwei Adressen im Internet (die andere ist der Abfallkalender, src/quellen/abfall.js).
// Nur mit gültiger Adresse aus der Umgebung (WETTER_ADRESSE; nur https://api.open-meteo.com/…). Beim Start und danach
// stündlich, nach einem Fehlschlag in 10 Minuten wieder; Zeitgrenze 15 s, höchstens 256 kB, nur Status 200 (keine
// Weiterleitung). Die letzte gute Auswertung liegt in <ordner>/wetterdienst.json (Nebendatei, dann umbenennen) und wird
// beim Start gelesen. Die Adresse (Koordinaten des Hauses) steht nie im Protokoll, in der Datei oder im Stand.
// Wirft nie; der übrige Dienst hängt nie daran.
const fs = require('node:fs');
const path = require('node:path');
const wetterdienst = require('./quellen/wetterdienst.js');

const TAKT_MS = 3600000;
const NOCHMAL_MS = 600000;
const ZEITGRENZE_MS = 15000;
const MAX_BYTE = 256 * 1024;
const DATEI = 'wetterdienst.json';

function liesDatei(datei) {
  try {
    if (fs.statSync(datei).size > MAX_BYTE) return null;
    const o = JSON.parse(fs.readFileSync(datei, 'utf8'));
    if (!o || typeof o !== 'object' || typeof o.t !== 'number' || !Number.isFinite(o.t)) return null;
    const daten = wetterdienst.pruefe(o.daten);
    return daten ? { t: o.t, daten } : null;
  } catch { return null; }
}

// adresse: Text aus der Umgebung (oder undefined); lokal: nur mit VORLAGEN=1 (Nachbildung auf 127.0.0.1)
function erstelle({ adresse, hole, ordner, log, lokal = false }) {
  const melde = (t) => { try { if (log) log(t); } catch { /* Protokoll darf nie stören */ } };
  const datei = typeof ordner === 'string' && ordner !== '' ? path.join(ordner, DATEI) : null;
  let letzte = datei ? liesDatei(datei) : null;
  let gut; // undefined = noch unbekannt
  let timer = null;
  let gestoppt = false;

  const url = wetterdienst.adresse(adresse, { lokal });
  if (!url) {
    if (typeof adresse === 'string' && adresse !== '') melde('Wetterdienst: Adresse nicht erlaubt');
    return { stand: () => letzte, stopp() { gestoppt = true; } };
  }

  function schreibe() {
    if (!datei) return;
    const neu = `${datei}.neu`;
    try {
      fs.writeFileSync(neu, JSON.stringify(letzte));
      fs.renameSync(neu, datei);
    } catch {
      try { fs.unlinkSync(neu); } catch { /* nichts liegt dort */ }
    }
  }

  function wechsel(istGut) {
    const vorher = gut;
    gut = istGut;
    if (vorher === istGut) return;
    if (!istGut) melde('Wetterdienst: Abruf ohne Ergebnis');
    else if (vorher === false) melde('Wetterdienst: antwortet wieder');
  }

  async function lauf() {
    let a = null;
    try { a = await hole(url, ZEITGRENZE_MS, MAX_BYTE); } catch { a = null; }
    if (gestoppt) return;
    let daten = null;
    try { daten = a && a.status === 200 ? wetterdienst.lese(a.json, Date.now()) : null; } catch { daten = null; }
    if (daten) {
      letzte = { t: Date.now(), daten };
      schreibe();
    }
    wechsel(!!daten);
    timer = setTimeout(lauf, daten ? TAKT_MS : NOCHMAL_MS);
  }
  lauf();

  return {
    stand: () => letzte,
    stopp() { gestoppt = true; clearTimeout(timer); },
  };
}

module.exports = { erstelle, TAKT_MS, NOCHMAL_MS };
