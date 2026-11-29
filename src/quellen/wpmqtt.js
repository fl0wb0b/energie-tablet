'use strict';
// Quelle Wärmepumpe über MQTT (HeishaMon unter <wurzel>/main/…, Arbeitszahl an einem eigenen Thema).
// Nur lesend: abonniert werden genau die neun Werte und das Thema der Arbeitszahl, gespeichert wird nichts sonst.
// Ein Thema muss genau einem dieser Namen entsprechen; tiefere Themen oder Befehlsthemen (…/set) fallen damit von selbst weg.

const MAIN = ['Main_Outlet_Temp', 'Main_Inlet_Temp', 'Outside_Temp', 'Compressor_Freq', 'DHW_Temp', 'Defrosting_State',
  'ThreeWay_Valve_State', 'Heatpump_State', 'Operating_Mode_State'];
// Temperaturen der Wärmepumpe: HeishaMon meldet einen fehlenden Fühler mit −128; ab −100 abwärts gilt das als „kein Wert“
const TEMPERATUREN = new Set(['Main_Outlet_Temp', 'Main_Inlet_Temp', 'Outside_Temp', 'DHW_Temp']);
const KEIN_FUEHLER = -100;
const ZAHL = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

const alsZahl = (text) => {
  const s = String(text).trim();
  if (!ZAHL.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

function erstelle({ wurzel = 'panasonic_heat_pump', cop = 'panasonic/cop' } = {}) {
  const vorne = `${wurzel}/main/`;
  const werte = Object.fromEntries([...MAIN, 'cop'].map((n) => [n, null]));
  const name = new Map(MAIN.map((n) => [`${vorne}${n}`, n]));
  let zeit = null; // Empfang der letzten Nachricht unter <wurzel>/main/

  function nachricht(thema, text, retain, jetztMs) {
    if (typeof thema !== 'string') return;
    if (thema === cop) { werte.cop = alsZahl(text); return; }
    const n = name.get(thema);
    if (!n) return;
    const z = alsZahl(text);
    werte[n] = z !== null && TEMPERATUREN.has(n) && z <= KEIN_FUEHLER ? null : z;
    if (!retain) zeit = jetztMs; // Gespeichertes sagt nichts über das Alter der Werte
  }

  return {
    themen: [...name.keys(), cop],
    nachricht,
    werte: () => ({ ...werte }),
    zeit: () => zeit,
  };
}

module.exports = { erstelle, MAIN };
