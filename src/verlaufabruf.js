'use strict';
// Abruf des Verlaufs von evcc für Autarkie und Tageswerte: GET <quellen.evcc>/api/history/flow?from=…&to=… (kein anderer Weg).
// Drei Zeiträume (Ortszeit, als UTC gesendet): heute beim Start, bei jeder Änderung von historyUpdated (über MQTT; höchstens
// alle 5 Minuten) und sonst alle 15 Minuten; Monat und Jahr beim Start und stündlich. Zeitgrenze 8 s, höchstens 256 kB.
// Fehlschlag: keine Meldung in der Fußzeile, eine Protokollzeile je Wechsel; Werte nach 2 Stunden ohne guten Abruf null.
// Wirft nie. Die Adresse steht nie im Protokoll.
const evccverlauf = require('./quellen/evccverlauf.js');

const HEUTE_MS = 15 * 60000;
const MIN_ABSTAND_MS = 5 * 60000;
const LANG_MS = 3600000;
const ALT_MS = 2 * 3600000;
const ZEITGRENZE_MS = 8000;
const MAX_BYTE = 256 * 1024;
const ZEITRAEUME = ['heute', 'monat', 'jahr'];

function erstelle({ basis, hole, log }) {
  const melde = (t) => { try { if (log) log(t); } catch { /* Protokoll darf nie stören */ } };
  const letzte = { heute: null, monat: null, jahr: null }; // {werte, t}
  const laeuft = { heute: false, monat: false, jahr: false };
  let gut; // undefined = noch unbekannt
  let gestoppt = false;
  let zuletztHeute = -Infinity; // Beginn des letzten Abrufs von „heute“
  let wartet = null; // Zeitgeber für einen aufgeschobenen Abruf nach historyUpdated
  let historie; // letzter Wert von historyUpdated
  const takte = [];
  const ohne = typeof basis !== 'string' || basis === '';
  const stand = (jetzt) => Object.fromEntries(ZEITRAEUME.map((z) => [z, letzte[z] && jetzt - letzte[z].t <= ALT_MS ? letzte[z].werte : null]));
  if (ohne) return { stand, aktualisiert() {}, stopp() {} };
  const wurzel = basis.replace(/\/+$/, '');

  function wechsel(istGut) {
    const vorher = gut;
    gut = istGut;
    if (vorher === istGut) return;
    if (!istGut) melde('Verlauf (evcc): Abruf ohne Ergebnis');
    else if (vorher === false) melde('Verlauf (evcc): antwortet wieder');
  }

  async function lauf(z) {
    if (gestoppt || laeuft[z]) return;
    laeuft[z] = true;
    if (z === 'heute') zuletztHeute = Date.now();
    const g = evccverlauf.zeitraeume(Date.now())[z];
    const url = `${wurzel}/api/history/flow?from=${encodeURIComponent(g.from)}&to=${encodeURIComponent(g.to)}`;
    let a = null;
    try { a = await hole(url, ZEITGRENZE_MS, MAX_BYTE); } catch { a = null; }
    laeuft[z] = false;
    if (gestoppt) return;
    const werte = a && a.status === 200 ? evccverlauf.lese(a.json) : null;
    if (werte) letzte[z] = { werte, t: Date.now() };
    wechsel(!!werte);
  }

  for (const z of ZEITRAEUME) lauf(z);
  takte.push(setInterval(() => lauf('heute'), HEUTE_MS));
  takte.push(setInterval(() => { lauf('monat'); lauf('jahr'); }, LANG_MS));

  // historyUpdated (Unix-Sekunden als Text): bei Änderung „heute“ neu holen, frühestens 5 Minuten nach dem letzten Abruf
  function aktualisiert(wert) {
    const w = String(wert);
    if (gestoppt || w === historie) return;
    historie = w;
    if (wartet) return;
    const rest = zuletztHeute + MIN_ABSTAND_MS - Date.now();
    if (rest <= 0) { lauf('heute'); return; }
    wartet = setTimeout(() => { wartet = null; lauf('heute'); }, rest);
  }

  return {
    stand,
    aktualisiert,
    stopp() { gestoppt = true; for (const t of takte) clearInterval(t); clearTimeout(wartet); },
  };
}

module.exports = { erstelle };
