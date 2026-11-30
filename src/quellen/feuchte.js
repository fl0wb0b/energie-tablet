'use strict';
// Luftfeuchte je Raum (optional, `feuchte` in den Einstellungen), nur lesend, je Raum genau eine Quelle:
// - venus: virtueller Fühler der Victron-Anlage, Thema N/<Kennung>/temperature/<Instanz>/Humidity mit {"value": 37.6}
//   (zweite Verbindung des Sammlers; die Kennung steht als + im Abo und wird nie gespeichert);
// - shelly: Shelly H&T am Broker der NAS, Thema <Gerät>/status/humidity:0 mit {"id":0,"rh":45.2} (der Shelly meldet nur
//   bei Änderung oder beim Aufwachen, selten und nicht gespeichert);
// - shellies: Shelly H&T der ersten Generation am Broker der VENUS, Thema shellies/<Gerät>/sensor/humidity mit der nackten
//   Zahl als Text (z. B. 47.5; derselbe Schlaf-Rhythmus, auch nicht gespeichert). Unter shellies/ wird nie gesendet
//   (ein Shelly der ersten Generation nimmt dort Befehle an; src/schalten.js lehnt jedes Thema dort ab).
// Abonniert werden genau die Themen der eingetragenen Fühler. Gespeicherte („retained“) Nachrichten zählen nicht (ihr Alter
// ist unbekannt). Werte außerhalb 0 bis 100 % sind null. Weil die Werte selten kommen, steht der letzte Wert je Raum samt
// Zeit in <ordner>/feuchte.json (höchstens einmal je Minute; Nebendatei, dann umbenennen; höchstens 4 kB lesen; kaputte
// Datei = leer). Alt (grau) nach 6 Stunden, nach 24 Stunden kein Wert mehr. Wirft nie. Gerätenamen und Instanzen kommen
// nie in den Stand (dort stehen nur Räume).
const fs = require('node:fs');
const path = require('node:path');

const ALT_MS = 6 * 3600000;
const WEG_MS = 24 * 3600000;
const ZUKUNFT_MS = 60000; // weiter in der Zukunft: Uhr stimmte nicht, der Wert gilt nicht
const SCHREIBEN_MS = 60000;
const MAX_BYTE = 4096;
const GERAET = /^[A-Za-z0-9_-]{1,40}$/;
const ZAHL = /^[0-9]+(\.[0-9]+)?$/; // nackte Zahl der ersten Generation: nur Ziffern, höchstens ein Punkt
const KENNUNG = /^[^/#+\s]+$/;

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const eigen = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const imBereich = (v) => (v >= 0 && v <= 100 ? v : null);

// Prüfung für src/einstellungen.js: Liste der Mängel (Pfad des Felds, nie der Wert)
function pruefe(obj) {
  if (!istObjekt(obj) || obj.feuchte === undefined) return [];
  const f = obj.feuchte;
  if (!istObjekt(f)) return ['feuchte: muss ein Objekt sein'];
  const raeume = istObjekt(obj.raeume) ? obj.raeume : {};
  const m = [];
  for (const [id, q] of Object.entries(f)) {
    const p = `feuchte.${id}`;
    if (!eigen(raeume, id)) { m.push(`${p}: kein Raum aus raeume`); continue; }
    if (!istObjekt(q)) { m.push(`${p}: muss ein Objekt sein`); continue; }
    const k = Object.keys(q);
    if (k.length !== 1 || !['venus', 'shelly', 'shellies'].includes(k[0])) { m.push(`${p}: genau eine Quelle (venus, shelly oder shellies)`); continue; }
    if (k[0] === 'venus') {
      if (!Number.isInteger(q.venus) || q.venus < 0 || q.venus > 999) m.push(`${p}.venus: muss eine ganze Zahl von 0 bis 999 sein`);
      else if (obj.venus === undefined) m.push(`${p}.venus: braucht venus (Broker der Victron-Anlage)`);
    } else if (k[0] === 'shellies') {
      if (typeof q.shellies !== 'string' || !GERAET.test(q.shellies)) m.push(`${p}.shellies: nur Buchstaben, Ziffern, - und _, höchstens 40 Zeichen`);
      else if (obj.venus === undefined) m.push(`${p}.shellies: braucht venus (Broker der Victron-Anlage)`);
    } else if (typeof q.shelly !== 'string' || !GERAET.test(q.shelly)) m.push(`${p}.shelly: nur Buchstaben, Ziffern, - und _, höchstens 40 Zeichen`);
    else if (obj.mqtt === undefined) m.push(`${p}.shelly: braucht mqtt (Broker der NAS)`);
  }
  return m;
}

// Wert aus der Nutzlast: Venus {"value": n}, Shelly {"id": 0, "rh": n}; undefined = keine lesbare Nachricht
function ausNutzlast(text, schluessel) {
  let o;
  try { o = JSON.parse(String(text)); } catch { return undefined; }
  if (!istObjekt(o) || !istZahl(o[schluessel])) return undefined;
  if (schluessel === 'rh' && o.id !== undefined && o.id !== 0) return undefined;
  return imBereich(o[schluessel]);
}

// Nackte Zahl als Text (Shelly der ersten Generation): streng gelesen; undefined = keine lesbare Nachricht
function ausZahlText(text) {
  if (typeof text !== 'string' || text.length > 8 || !ZAHL.test(text)) return undefined;
  return imBereich(Number(text));
}

function lies(datei, ids) {
  try {
    if (fs.statSync(datei).size > MAX_BYTE) return {}; // nie eine unerwartet große Datei lesen
    const o = JSON.parse(fs.readFileSync(datei, 'utf8'));
    if (!istObjekt(o) || !istObjekt(o.raeume)) return {};
    const aus = {};
    for (const id of ids) {
      const e = o.raeume[id];
      if (!istObjekt(e) || !istZahl(e.t) || !(e.rh === null || (istZahl(e.rh) && imBereich(e.rh) !== null))) continue;
      aus[id] = { rh: e.rh, t: e.t };
    }
    return aus;
  } catch { return {}; }
}

// erstelle({feuchte, ordner}) → {venusThemen, shellyThemen, shelliesThemen, nachrichtVenus, nachrichtShelly, nachrichtShellies, werte(), stopp()}
function erstelle({ feuchte, ordner } = {}) {
  const konf = istObjekt(feuchte) ? feuchte : {};
  const venus = []; // [id, Instanz als Text]
  const shelly = []; // [id, Thema]
  const shellies = []; // [id, Thema]
  for (const [id, q] of Object.entries(konf)) {
    if (!istObjekt(q)) continue;
    if (Number.isInteger(q.venus) && q.venus >= 0 && q.venus <= 999) venus.push([id, String(q.venus)]);
    else if (typeof q.shelly === 'string' && GERAET.test(q.shelly)) shelly.push([id, `${q.shelly}/status/humidity:0`]);
    else if (typeof q.shellies === 'string' && GERAET.test(q.shellies)) shellies.push([id, `shellies/${q.shellies}/sensor/humidity`]);
  }
  const datei = typeof ordner === 'string' && ordner !== '' ? path.join(ordner, 'feuchte.json') : null;
  const ids = [...venus, ...shelly, ...shellies].map(([id]) => id);
  let werte = datei ? lies(datei, ids) : {};
  let geschrieben = -Infinity;
  let timer = null;
  let offen = false; // ungeschriebene Änderung

  function schreibe() {
    timer = null;
    if (!offen || !datei) return;
    offen = false;
    geschrieben = Date.now();
    const neu = `${datei}.neu`;
    try {
      fs.writeFileSync(neu, JSON.stringify({ raeume: werte }));
      fs.renameSync(neu, datei);
    } catch {
      try { fs.unlinkSync(neu); } catch { /* nichts liegt dort */ }
    }
  }
  function plane() {
    offen = true;
    if (!datei || timer) return;
    timer = setTimeout(schreibe, Math.max(0, geschrieben + SCHREIBEN_MS - Date.now()));
    if (timer && typeof timer.unref === 'function') timer.unref();
  }
  function setze(id, rh, jetzt) {
    werte = { ...werte, [id]: { rh, t: jetzt } };
    plane();
  }

  function nachrichtVenus(thema, text, retain, jetzt) {
    try {
      if (retain || typeof thema !== 'string' || !istZahl(jetzt)) return;
      const t = thema.split('/');
      if (t.length !== 5 || t[0] !== 'N' || !KENNUNG.test(t[1]) || t[2] !== 'temperature' || t[4] !== 'Humidity') return;
      const treffer = venus.filter(([, i]) => i === t[3]);
      if (!treffer.length) return;
      const v = ausNutzlast(text, 'value');
      if (v === undefined) return;
      for (const [id] of treffer) setze(id, v, jetzt);
    } catch { /* nie stören */ }
  }

  function nachrichtShelly(thema, text, retain, jetzt) {
    try {
      if (retain || typeof thema !== 'string' || !istZahl(jetzt)) return;
      const treffer = shelly.filter(([, th]) => th === thema);
      if (!treffer.length) return;
      const v = ausNutzlast(text, 'rh');
      if (v === undefined) return;
      for (const [id] of treffer) setze(id, v, jetzt);
    } catch { /* nie stören */ }
  }

  function nachrichtShellies(thema, text, retain, jetzt) {
    try {
      if (retain || typeof thema !== 'string' || !istZahl(jetzt)) return;
      const treffer = shellies.filter(([, th]) => th === thema);
      if (!treffer.length) return;
      const v = ausZahlText(text);
      if (v === undefined) return;
      for (const [id] of treffer) setze(id, v, jetzt);
    } catch { /* nie stören */ }
  }

  return {
    venusThemen: venus.map(([, i]) => `N/+/temperature/${i}/Humidity`),
    shellyThemen: shelly.map(([, th]) => th),
    shelliesThemen: shellies.map(([, th]) => th), // an der Verbindung zur Venus, nicht an der zur NAS
    nachrichtVenus,
    nachrichtShelly,
    nachrichtShellies,
    werte: () => JSON.parse(JSON.stringify(werte)),
    // Beim Beenden: Ausstehendes sofort schreiben
    stopp() { clearTimeout(timer); timer = null; try { schreibe(); } catch { /* nie werfen */ } },
  };
}

// Anzeige je Raum aus dem gespeicherten Eintrag {rh, t}: bis 6 h frisch, bis 24 h alt (grau), danach kein Wert
function zustand(eintrag, jetzt) {
  const leer = { feuchte: null, feuchte_alt: false };
  if (!istObjekt(eintrag) || !istZahl(eintrag.t) || !istZahl(jetzt) || !istZahl(eintrag.rh)) return leer;
  const alter = jetzt - eintrag.t;
  if (alter > WEG_MS || alter < -ZUKUNFT_MS || imBereich(eintrag.rh) === null) return leer;
  return { feuchte: Math.round(eintrag.rh * 10) / 10, feuchte_alt: alter > ALT_MS };
}

module.exports = { pruefe, erstelle, zustand, ALT_MS, WEG_MS };
