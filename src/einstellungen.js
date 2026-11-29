'use strict';
// Prüft und lädt die Einstellungen. Meldungen beginnen mit dem Pfad des Felds
// und nennen nie den Wert einer Adresse.
const fs = require('node:fs');

// bilder_holen gibt es nicht mehr; steht es noch in einer alten Datei, ist das kein Mangel
const BEKANNT = ['port', 'adresse', 'mqtt', 'quellen', 'ladepunkte', 'autos', 'raeume', 'bewegung', 'daten', 'venus', 'bilder_holen'];
const QUELLEN = ['evcc', 'wpapp', 'teslable']; // evcc nur ohne mqtt Pflicht
const MQTT = ['host', 'port', 'benutzer', 'evcc', 'wp', 'cop'];
const VENUS = ['host', 'port', 'akku']; // Broker der Victron-Anlage: nur abonnieren; die Kennung der Anlage steht nie hier
const OKTETT = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OKTETT}(\\.${OKTETT}){3}$`);
const WURZEL = /^[^/#+\s]+(\/[^/#+\s]+)*$/; // Themenwurzel ohne Platzhalter, ohne / am Rand
const BEWEGUNG = ['voll', 'ruhig', 'aus'];
const BILD = /^[a-z0-9-]{1,40}$/;
const MODELL = /^[A-Z0-9]$/; // 4. Stelle der Fahrgestellnummer (bei Tesla: 3, Y, S, X)

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const istText = (x) => typeof x === 'string' && x.trim() !== '';

function pruefeQuelle(wert) {
  if (typeof wert !== 'string' || wert === '') return 'muss eine Adresse mit http:// oder https:// sein';
  if (/[?#@]/.test(wert)) return 'darf keine Zugangsdaten, kein ? und kein # enthalten';
  let u;
  try { u = new URL(wert); } catch { return 'ist keine gültige Adresse'; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'muss mit http:// oder https:// beginnen';
  if (!u.hostname) return 'braucht einen Rechner';
  if (u.username || u.password) return 'darf keine Zugangsdaten enthalten';
  if (u.pathname !== '/' || u.search || u.hash) return 'darf keinen Pfad enthalten';
  // Der Wert muss genau Schema://Rechner[:Port][/] sein, nichts sonst.
  if (!/^https?:\/\/[^/\s]+\/?$/.test(wert)) return 'ist keine gültige Adresse';
  return null;
}

function pruefe(obj) {
  const m = [];
  if (!istObjekt(obj)) return ['Einstellungen: muss ein Objekt sein'];

  for (const k of Object.keys(obj)) {
    if (!BEKANNT.includes(k)) m.push(`${k}: unbekannter Schlüssel`);
  }

  if (!Number.isInteger(obj.port) || obj.port < 1 || obj.port > 65535) {
    m.push('port: muss eine ganze Zahl von 1 bis 65535 sein');
  }
  if (!istText(obj.adresse)) m.push('adresse: muss ein nicht leerer Text sein');

  const mitMqtt = obj.mqtt !== undefined;
  if (mitMqtt) {
    const mq = obj.mqtt;
    if (!istObjekt(mq)) m.push('mqtt: muss ein Objekt sein');
    else {
      for (const k of Object.keys(mq)) if (!MQTT.includes(k)) m.push(`mqtt.${k}: unbekannter Schlüssel`);
      if (typeof mq.host !== 'string' || !IPV4.test(mq.host)) m.push('mqtt.host: muss eine IPv4-Adresse sein');
      if (!Number.isInteger(mq.port) || mq.port < 1 || mq.port > 65535) m.push('mqtt.port: muss eine ganze Zahl von 1 bis 65535 sein');
      if (mq.benutzer !== undefined && typeof mq.benutzer !== 'string') m.push('mqtt.benutzer: muss ein Text sein');
      if (mq.evcc !== undefined && (typeof mq.evcc !== 'string' || !WURZEL.test(mq.evcc))) {
        m.push('mqtt.evcc: muss eine Themenwurzel ohne #, + und / am Rand sein');
      }
      // Wärmepumpe (HeishaMon): Themenwurzel; Arbeitszahl: ein einzelnes Thema; beide optional
      if (mq.wp !== undefined && (typeof mq.wp !== 'string' || !WURZEL.test(mq.wp))) {
        m.push('mqtt.wp: muss eine Themenwurzel ohne #, + und / am Rand sein');
      }
      if (mq.cop !== undefined && (typeof mq.cop !== 'string' || !WURZEL.test(mq.cop))) {
        m.push('mqtt.cop: muss ein Thema ohne #, + und / am Rand sein');
      }
    }
  }

  // Zellspannungen vom Broker der Victron-Anlage (optional); akku ist die Instanz des Akkus
  if (obj.venus !== undefined) {
    const v = obj.venus;
    if (!istObjekt(v)) m.push('venus: muss ein Objekt sein');
    else {
      for (const k of Object.keys(v)) if (!VENUS.includes(k)) m.push(`venus.${k}: unbekannter Schlüssel`);
      if (typeof v.host !== 'string' || !IPV4.test(v.host)) m.push('venus.host: muss eine IPv4-Adresse sein');
      if (!Number.isInteger(v.port) || v.port < 1 || v.port > 65535) m.push('venus.port: muss eine ganze Zahl von 1 bis 65535 sein');
      if (!Number.isInteger(v.akku) || v.akku < 0 || v.akku > 999999) m.push('venus.akku: muss eine ganze Zahl von 0 bis 999999 sein');
    }
  }

  if (!istObjekt(obj.quellen)) {
    m.push('quellen: muss ein Objekt sein');
  } else {
    for (const q of QUELLEN) {
      if (q === 'evcc' && mitMqtt && obj.quellen.evcc === undefined) continue;
      const fehler = pruefeQuelle(obj.quellen[q]);
      if (fehler) m.push(`quellen.${q}: ${fehler}`);
    }
  }

  if (!istObjekt(obj.ladepunkte)) {
    m.push('ladepunkte: muss ein Objekt sein');
  } else {
    if (!istText(obj.ladepunkte.wp)) m.push('ladepunkte.wp: muss ein nicht leerer Text sein');
    const w = obj.ladepunkte.wallbox;
    if (!Array.isArray(w) || w.length === 0 || !w.every(istText)) {
      m.push('ladepunkte.wallbox: muss eine nicht leere Liste nicht leerer Texte sein');
    }
    if (obj.ladepunkte.warmwasser !== undefined && !istText(obj.ladepunkte.warmwasser)) {
      m.push('ladepunkte.warmwasser: muss ein nicht leerer Text sein');
    }
  }

  if (!Array.isArray(obj.autos)) {
    m.push('autos: muss eine Liste sein');
  } else {
    const gesehen = new Set();
    obj.autos.forEach((a, i) => {
      if (!istObjekt(a)) { m.push(`autos[${i}]: muss ein Objekt sein`); return; }
      if (!istText(a.name)) m.push(`autos[${i}].name: muss ein nicht leerer Text sein`);
      if (typeof a.bild !== 'string' || !BILD.test(a.bild)) {
        m.push(`autos[${i}].bild: nur Kleinbuchstaben, Ziffern und Bindestrich, 1 bis 40 Zeichen`);
      }
      if (typeof a.modell !== 'string' || !MODELL.test(a.modell)) {
        m.push(`autos[${i}].modell: muss genau ein Zeichen aus A-Z oder 0-9 sein`);
      } else if (gesehen.has(a.modell)) {
        m.push(`autos: modell doppelt (autos[${i}])`);
      } else gesehen.add(a.modell);
    });
  }

  if (!istObjekt(obj.raeume)) {
    m.push('raeume: muss ein Objekt sein');
  } else {
    for (const [k, v] of Object.entries(obj.raeume)) {
      if (!istText(v)) m.push(`raeume.${k}: muss ein nicht leerer Text sein`);
    }
  }

  if (!BEWEGUNG.includes(obj.bewegung)) m.push('bewegung: muss voll, ruhig oder aus sein');

  if (!istObjekt(obj.daten)) {
    m.push('daten: muss ein Objekt sein');
  } else if (!istText(obj.daten.ordner)) {
    m.push('daten.ordner: muss ein nicht leerer Text sein');
  }

  return m;
}

function lade(pfad) {
  let text;
  try {
    text = fs.readFileSync(pfad, 'utf8');
  } catch {
    throw new Error('Einstellungen konnten nicht gelesen werden');
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('Einstellungen sind kein gültiges JSON');
  }
  const mangel = pruefe(obj);
  if (mangel.length) throw new Error('Einstellungen ungültig:\n' + mangel.join('\n'));
  return obj;
}

module.exports = { pruefe, lade };
