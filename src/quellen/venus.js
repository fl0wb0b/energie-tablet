'use strict';
// Quelle Zellspannungen über MQTT am Broker der Victron-Anlage (Venus OS). Nur lesend: abonniert werden genau drei
// Themen des Akkus <akku> (Instanz), die Kennung der Anlage steht als + im Abo und wird nie gespeichert.
// Nutzlast ist JSON der Form {"value": 3.312}. Die Werte kommen nur bei Änderung und sind nicht gespeichert (kein
// „retained“). Dieses Modul sendet nichts; den Wachhalte-Befehl schickt nur der Sammler, wenn schalter eingerichtet ist
// (src/schalten.js), sonst kommen die Werte nur, solange jemand anders die Anlage wach hält.

const ENDEN = { 'System/MinCellVoltage': 'zelle_min_v', 'System/MaxCellVoltage': 'zelle_max_v', 'Dc/0/Voltage': 'spannung_v' };
// erlaubter Bereich je Wert (V), außerhalb null
const BEREICH = { zelle_min_v: [0, 5], zelle_max_v: [0, 5], spannung_v: [0, 100] };
const KENNUNG = /^[^/#+\s]+$/;

const leer = () => ({ zelle_min_v: null, zelle_max_v: null, spannung_v: null });

function alsWert(text, name) {
  let o;
  try { o = JSON.parse(String(text)); } catch { return null; }
  const v = o !== null && typeof o === 'object' && !Array.isArray(o) ? o.value : undefined;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const [von, bis] = BEREICH[name];
  return v < von || v > bis ? null : v;
}

// erstelle({akku}) → {themen, nachricht(thema, text, retain, jetztMs), werte(), zeit(), leere()}
function erstelle({ akku }) {
  const vorne = ['N', '+', 'battery', String(akku)];
  let werte = leer();
  let zeit = null; // Empfang der letzten Nachricht eines der drei Themen

  function nachricht(thema, text, retain, jetztMs) {
    if (typeof thema !== 'string') return;
    const t = thema.split('/');
    // N/<Kennung>/battery/<akku>/<Ende>, Ende aus zwei (System/…) oder drei Teilen (Dc/0/Voltage)
    if (t.length < 6 || t.length > 7 || t[0] !== 'N' || !KENNUNG.test(t[1]) || t[2] !== 'battery' || t[3] !== vorne[3]) return;
    const ende = t.slice(4).join('/');
    if (!Object.prototype.hasOwnProperty.call(ENDEN, ende)) return;
    const name = ENDEN[ende];
    werte[name] = alsWert(text, name);
    if (!retain) zeit = jetztMs;
  }

  return {
    themen: Object.keys(ENDEN).map((e) => [...vorne, e].join('/')),
    nachricht,
    werte: () => ({ ...werte }),
    zeit: () => zeit,
    // Verbindung weg: nichts Altes stehen lassen
    leere() { werte = leer(); zeit = null; },
  };
}

// Alt (grau): Werte da, aber seit mehr als 120 s keine Nachricht eines der drei Themen
const ALT_MS = 120000;
function istAlt(werte, zeit, jetztMs) {
  const da = !!werte && Object.keys(ENDEN).some((e) => typeof werte[ENDEN[e]] === 'number');
  if (!da) return false;
  return !(typeof zeit === 'number' && Number.isFinite(zeit)) || jetztMs - zeit > ALT_MS;
}

module.exports = { erstelle, istAlt, ALT_MS };
