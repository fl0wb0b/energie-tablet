'use strict';
// Geräte im Hausnetz (Lichter, Steckdosen, Gefrierschrank): Prüfung der Konfiguration (geraete), die Lesewege je Art und
// reine Funktionen lese(antwort, cfg) → {an, helligkeit, leistung_w, heute_kwh} (was die Art hergibt, sonst null). Kein Abruf,
// wirft nie. Gelesen wird mit GET über src/abruf.js (Sammler); geschaltet nur über src/geraetesteuern.js.
//   homekit (shelly-homekit 2.14 bis 2.16): GET /rpc/Shelly.GetInfoExt → components[] {id, type (0 Schalter), state}
//   rgbw2 (Shelly RGBW2, Gen 1, Betriebsart color): GET /status → lights[<kanal>].ison, .gain (0 bis 100)
//   tasmota (nur lesen): GET /cm?cmnd=Status%208 → StatusSNS.ENERGY.Power (W), .Today (kWh); GET /cm?cmnd=Power → {"POWER":"ON"|"OFF"}

const ARTEN = Object.freeze(['homekit', 'rgbw2', 'tasmota']);
const SCHLUESSEL = ['name', 'art', 'host', 'kanal', 'symbol', 'gruppe', 'dimmbar', 'nur_lesen', 'warnen'];
const MAX = 16;
const OKTETT = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`^${OKTETT}(\\.${OKTETT}){3}$`);
// Hausnetz: 10/8, 172.16/12, 192.168/16 (nicht 127.x, nichts anderes); Ausnahme für Proben nur mit VORLAGEN=1: 127.0.0.1
function imHausnetz(h) {
  const t = h.split('.').map(Number);
  return t[0] === 10 || (t[0] === 172 && t[1] >= 16 && t[1] <= 31) || (t[0] === 192 && t[1] === 168);
}
// Rechnername aus einer Adresse der Konfiguration (URL oder nur Rechner), sonst null
function rechnerAus(x) {
  if (typeof x !== 'string' || x === '') return null;
  try { return new URL(/^[a-z]+:\/\//i.test(x) ? x : `http://${x}`).hostname.toLowerCase() || null; } catch { return null; }
}
const SYMBOL = /^[a-z]{1,20}$/;
const WEGE = Object.freeze({
  homekit: ['/rpc/Shelly.GetInfoExt'],
  rgbw2: ['/status'],
  tasmota: ['/cm?cmnd=Status%208', '/cm?cmnd=Power'],
});

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const istText = (x) => typeof x === 'string' && x.trim() !== '';
const zahl = (x, min, max) => (typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : null);
const LEER = () => ({ an: null, helligkeit: null, leistung_w: null, heute_kwh: null });
const kanalVon = (cfg) => (cfg && Number.isInteger(cfg.kanal) ? cfg.kanal : 0);
// tasmota ist immer nur lesend, die übrigen nur mit nur_lesen: true
const nurLesen = (cfg) => !!cfg && (cfg.art === 'tasmota' || cfg.nur_lesen === true);

// Prüfung der Einstellungen (Meldungen nennen nur Schlüsselpfade, nie Werte)
function pruefe(obj, umgebung = process.env) {
  const m = [];
  if (!istObjekt(obj) || obj.geraete === undefined) return m;
  const l = obj.geraete;
  if (!Array.isArray(l)) return ['geraete: muss eine Liste sein'];
  if (l.length > MAX) m.push(`geraete: höchstens ${MAX} Einträge`);
  const schalterNamen = new Set(Array.isArray(obj.schalter) ? obj.schalter.filter(istObjekt).map((s) => s.name) : []);
  const namen = new Set();
  const probe = !!umgebung && umgebung.VORLAGEN === '1';
  // Rechner der übrigen Quellen: ein Gerät darf nicht derselbe Rechner sein (evcc, WP-App, Broker, Venus)
  const andere = [];
  if (istObjekt(obj.quellen)) for (const k of Object.keys(obj.quellen)) andere.push([`quellen.${k}`, rechnerAus(obj.quellen[k])]);
  if (istObjekt(obj.mqtt)) andere.push(['mqtt.host', rechnerAus(obj.mqtt.host)]);
  if (istObjekt(obj.venus)) andere.push(['venus.host', rechnerAus(obj.venus.host)]);
  l.forEach((g, i) => {
    const p = `geraete[${i}]`;
    if (!istObjekt(g)) { m.push(`${p}: muss ein Objekt sein`); return; }
    for (const k of Object.keys(g)) if (!SCHLUESSEL.includes(k)) m.push(`${p}.${k}: unbekannter Schlüssel`);
    if (!istText(g.name) || g.name.length > 30) m.push(`${p}.name: muss ein nicht leerer Text mit höchstens 30 Zeichen sein`);
    else if (namen.has(g.name)) m.push(`geraete: Name doppelt (${p})`);
    else if (schalterNamen.has(g.name)) m.push(`geraete: Name wie ein Eintrag in schalter (${p})`);
    else namen.add(g.name);
    if (!ARTEN.includes(g.art)) m.push(`${p}.art: muss homekit, rgbw2 oder tasmota sein`);
    if (typeof g.host !== 'string' || !IPV4.test(g.host)) m.push(`${p}.host: muss eine IPv4-Adresse ohne Port und Pfad sein`);
    else if (!(probe && g.host === '127.0.0.1')) {
      if (!imHausnetz(g.host)) m.push(`${p}.host: muss im Hausnetz liegen (10.x, 172.16 bis 172.31, 192.168.x)`);
      else for (const [name, r] of andere) if (r !== null && r === g.host) m.push(`${p}.host: ist derselbe Rechner wie ${name}`);
    }
    if (g.kanal !== undefined && (!Number.isInteger(g.kanal) || g.kanal < 0 || g.kanal > 8)) m.push(`${p}.kanal: muss eine ganze Zahl von 0 bis 8 sein`);
    if ((g.art === 'homekit' || g.art === 'rgbw2') && g.kanal === undefined) m.push(`${p}.kanal: fehlt`);
    if (g.symbol !== undefined && (typeof g.symbol !== 'string' || !SYMBOL.test(g.symbol))) m.push(`${p}.symbol: nur Kleinbuchstaben, 1 bis 20 Zeichen`);
    if (g.gruppe !== undefined && (!istText(g.gruppe) || g.gruppe.length > 20)) m.push(`${p}.gruppe: muss ein nicht leerer Text mit höchstens 20 Zeichen sein`);
    if (g.nur_lesen !== undefined && typeof g.nur_lesen !== 'boolean') m.push(`${p}.nur_lesen: muss true oder false sein`);
    if (g.art === 'tasmota' && g.nur_lesen === false) m.push(`${p}.nur_lesen: tasmota ist immer nur lesend`);
    if (g.dimmbar !== undefined && (typeof g.dimmbar !== 'boolean' || (g.dimmbar && g.art !== 'rgbw2'))) m.push(`${p}.dimmbar: nur bei art rgbw2 (true oder false)`);
    if (g.warnen !== undefined) {
      const w = g.warnen;
      if (!istObjekt(w)) m.push(`${p}.warnen: muss ein Objekt sein`);
      else {
        for (const k of Object.keys(w)) if (!['aus', 'ohne_antwort_min'].includes(k)) m.push(`${p}.warnen.${k}: unbekannter Schlüssel`);
        if (w.aus !== undefined && typeof w.aus !== 'boolean') m.push(`${p}.warnen.aus: muss true oder false sein`);
        if (w.ohne_antwort_min !== undefined && (!Number.isInteger(w.ohne_antwort_min) || w.ohne_antwort_min < 1 || w.ohne_antwort_min > 1440)) {
          m.push(`${p}.warnen.ohne_antwort_min: muss eine ganze Zahl von 1 bis 1440 sein`);
        }
      }
    }
  });
  return m;
}

// ---------- Lesen je Art (antwort = JSON der GET-Abrufe; tasmota: {sns, power})
function leseHomekit(antwort, cfg) {
  const o = LEER();
  try {
    const l = istObjekt(antwort) && Array.isArray(antwort.components) ? antwort.components : [];
    const c = l.find((x) => istObjekt(x) && x.id === kanalVon(cfg) && x.type === 0);
    if (c && typeof c.state === 'boolean') o.an = c.state;
  } catch { /* nie werfen */ }
  return o;
}

function leseRgbw2(antwort, cfg) {
  const o = LEER();
  try {
    const l = istObjekt(antwort) && Array.isArray(antwort.lights) ? antwort.lights : [];
    const x = l[kanalVon(cfg)];
    if (istObjekt(x)) {
      if (typeof x.ison === 'boolean') o.an = x.ison;
      const g = zahl(x.gain, 0, 100);
      if (g !== null) o.helligkeit = Math.round(g);
    }
  } catch { /* nie werfen */ }
  return o;
}

function leseTasmota(antwort) {
  const o = LEER();
  try {
    const a = istObjekt(antwort) ? antwort : {};
    const e = istObjekt(a.sns) && istObjekt(a.sns.StatusSNS) && istObjekt(a.sns.StatusSNS.ENERGY) ? a.sns.StatusSNS.ENERGY : null;
    if (e) {
      o.leistung_w = zahl(e.Power, 0, 100000);
      o.heute_kwh = zahl(e.Today, 0, 100000);
    }
    const p = istObjekt(a.power) ? a.power.POWER : undefined;
    if (p === 'ON') o.an = true;
    else if (p === 'OFF') o.an = false;
  } catch { /* nie werfen */ }
  return o;
}

const LESER = Object.freeze({ homekit: leseHomekit, rgbw2: leseRgbw2, tasmota: leseTasmota });

// lese(antwort, cfg) nach der Art des Eintrags; unbekannte Art: alles null
function lese(antwort, cfg) {
  const f = cfg && Object.prototype.hasOwnProperty.call(LESER, cfg.art) ? LESER[cfg.art] : null;
  return f ? f(antwort, cfg) : LEER();
}

// Gilt eine Antwort als gut (gelesen)? Mindestens Zustand oder Leistung
const gut = (w) => !!w && (typeof w.an === 'boolean' || w.leistung_w !== null);

// ---------- Stand und Warnung (reine Funktionen; lage = roh().geraete aus dem Sammler: {start, liste: [{name, werte, zeit}]})
const ALT_MS = 60000; // so lange ohne gute Antwort: alt
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const zwei = (n) => String(n).padStart(2, '0');
function uhrzeit(ms, jetzt) {
  const d = new Date(ms);
  const h = new Date(jetzt);
  const gleich = d.getFullYear() === h.getFullYear() && d.getMonth() === h.getMonth() && d.getDate() === h.getDate();
  return `${gleich ? '' : `${WOCHENTAGE[d.getDay()]} `}${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}
const eintragAus = (lage, name) => (istObjekt(lage) && Array.isArray(lage.liste) ? lage.liste.find((x) => istObjekt(x) && x.name === name) : null) || null;
const istZeit = (x) => typeof x === 'number' && Number.isFinite(x);

// Liste für /api/stand in der Reihenfolge der Konfiguration, ohne host und kanal; alt: alle Werte null
function liste(geraete, lage, jetzt) {
  if (!Array.isArray(geraete) || !geraete.length) return null;
  return geraete.filter(istObjekt).map((g) => {
    const x = eintragAus(lage, g.name);
    const alt = !x || !istZeit(x.zeit) || jetzt - x.zeit > ALT_MS;
    const w = !alt && istObjekt(x.werte) ? x.werte : LEER();
    return {
      name: g.name,
      art: g.art,
      symbol: typeof g.symbol === 'string' ? g.symbol : 'schalter',
      gruppe: typeof g.gruppe === 'string' && g.gruppe.trim() !== '' ? g.gruppe : 'Geräte',
      an: typeof w.an === 'boolean' ? w.an : null,
      helligkeit: zahl(w.helligkeit, 0, 100),
      leistung_w: zahl(w.leistung_w, 0, 100000),
      heute_kwh: zahl(w.heute_kwh, 0, 100000),
      nur_lesen: nurLesen(g),
      dimmbar: g.art === 'rgbw2' && g.dimmbar === true,
      alt,
    };
  });
}

// Warnungen für die Fußzeile (Gefrierschrank): „<Name> ist ausgeschaltet“ (an = false) bzw. „<Name> antwortet nicht seit HH:MM“
// (nach ohne_antwort_min Minuten ohne gute Antwort; seit = letzte gute Antwort, sonst Start). Nie allein wegen 0 W.
function warnungen(geraete, lage, jetzt) {
  const aus = [];
  if (!Array.isArray(geraete)) return aus;
  for (const g of geraete) {
    if (!istObjekt(g) || !istObjekt(g.warnen)) continue;
    const x = eintragAus(lage, g.name);
    const zeit = x && istZeit(x.zeit) ? x.zeit : null;
    const seit = zeit !== null ? zeit : (istObjekt(lage) && istZeit(lage.start) ? lage.start : null);
    const min = g.warnen.ohne_antwort_min;
    if (Number.isInteger(min) && seit !== null && jetzt - seit >= min * 60000) aus.push(`${g.name} antwortet nicht seit ${uhrzeit(seit, jetzt)}`);
    else if (g.warnen.aus === true && zeit !== null && jetzt - zeit <= ALT_MS && istObjekt(x.werte) && x.werte.an === false) aus.push(`${g.name} ist ausgeschaltet`);
  }
  return aus;
}

module.exports = { pruefe, lese, leseHomekit, leseRgbw2, leseTasmota, gut, nurLesen, liste, warnungen, WEGE, ARTEN, MAX, ALT_MS };
