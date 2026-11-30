'use strict';
// Bremse für alle Schreibwege der App (Venus-Schalter, Wallbox an evcc, Geräte im Hausnetz), gemeinsam für alle:
// je Schlüssel höchstens ein Befehl in EINZELN_MS und insgesamt höchstens ANZAHL Befehle in FENSTER_MS.
// frei() prüft nur; erst buche() verbraucht den Platz (die Venus-Schalter buchen nach dem Senden, HTTP vor dem Senden).
// Reine Datenhaltung, keine Uhr: die Zeit kommt vom Aufrufer.

const EINZELN_MS = 500;
const ANZAHL = 30;
const FENSTER_MS = 60000;

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);

function erstelle() {
  const zuletzt = new Map(); // je Schlüssel: Zeit des letzten Befehls
  let befehle = []; // Zeiten der Befehle im Fenster

  function frei(schluessel, jetztMs) {
    befehle = befehle.filter((z) => jetztMs - z < FENSTER_MS);
    const z = zuletzt.get(schluessel);
    if (istZahl(z) && jetztMs - z < EINZELN_MS) return false;
    return befehle.length < ANZAHL;
  }

  function buche(schluessel, jetztMs) {
    zuletzt.set(schluessel, jetztMs);
    befehle.push(jetztMs);
  }

  return { frei, buche };
}

module.exports = { erstelle, EINZELN_MS, ANZAHL, FENSTER_MS };
