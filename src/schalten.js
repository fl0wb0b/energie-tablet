'use strict';
// Schalten der virtuellen Schalter der Victron-Anlage (Venus OS) über deren MQTT-Broker: einziger Schreibweg der App.
// Teil 1 ist eine reine Prüfung (erlaubt): sie entscheidet für jede Nachricht, ob sie an die Venus gehen darf. Erlaubt
// sind genau
//   1. R/<K>/keepalive mit leerer Nutzlast oder mit {"keepalive-options":["suppress-republish"]};
//   2. W/<K>/switch/<i>/SwitchableOutput/output_1/State mit genau {"value":0} oder {"value":1}, wenn <i> in der
//      Konfiguration unter schalter mit Art schalter oder taster steht;
//   3. W/<K>/switch/<i>/SwitchableOutput/output_1/Dimming mit {"value":n}, wenn <i> mit Art temperatur dort steht und
//      n im Raster des Schritts innerhalb der Grenzen der Konfiguration UND der von der Venus gemeldeten Grenzen liegt.
// <K> ist die gelernte Kennung der Anlage (nur Buchstaben und Ziffern); alles andere wird abgelehnt.
// Teil 2 ist eine dünne Hülle (erstelle): lernt die Kennung aus N/<K>/system/0/Serial (nur im Arbeitsspeicher, nie im
// Stand, im Protokoll oder in Meldungen), hält Zustand, Sollwert und Grenzen je Schalter und baut Befehle samt Bremse.
// Gesendet wird nicht hier, sondern über sende() der Verbindung zur Venus, die jede Nachricht erlaubt() vorlegt.

const KENNUNG = /^[A-Za-z0-9]+$/;
const INSTANZ = /^(0|[1-9][0-9]{0,2})$/;
const ZAHL = /^\{"value":(-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?)\}$/;
const KEEPALIVE_RUHIG = '{"keepalive-options":["suppress-republish"]}';
const AUS = '{"value":0}';
const AN = '{"value":1}';
const ARTEN = Object.freeze(['schalter', 'taster', 'temperatur']);
const SYMBOLE = Object.freeze(['klingel', 'schloss', 'boost', 'temperatur']);
const VORNE = ['switch', null, 'SwitchableOutput', 'output_1'];
const TASTER_MS = 500; // Taster: gedrückt (1), nach so vielen ms losgelassen (0)
const ALT_MS = 120000; // so lange ohne Nachricht von der Venus: alt
const BREMSE_EINZELN_MS = 500; // je Schalter höchstens ein Befehl in dieser Zeit
const BREMSE_ANZAHL = 30; // insgesamt höchstens so viele Befehle …
const BREMSE_FENSTER_MS = 60000; // … in dieser Zeit

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const eintrag = (schalter, i) => (Array.isArray(schalter) ? schalter.find((s) => s && s.instanz === i) : undefined);
// Temperaturen werden in ganzen Tausendsteln (ganze Zahlen) verglichen: keine Toleranz, keine Gleitkommareste
const tsd = (x) => Math.round(x * 1000);
// auf den Schritt rastern, ohne Gleitkommareste (21.26 → 21.5 bei 0,5)
const rastere = (n, schritt) => Number((Math.round(n / schritt) * schritt).toFixed(3));
// Wert auf drei Nachkommastellen gerundet genau auf dem Raster (Vielfache des Schritts) und innerhalb [min, max]?
function passt(n, schritt, min, max) {
  if (!istZahl(n) || !istZahl(schritt) || !istZahl(min) || !istZahl(max)) return false;
  const k = tsd(n);
  const st = tsd(schritt);
  return st > 0 && k % st === 0 && k >= tsd(min) && k <= tsd(max);
}

// Wirksame Grenzen einer Solltemperatur: Schnitt aus Konfiguration und Venus; ohne Grenzen der Venus null
function grenzenBeide(cfg, venus) {
  if (!venus || !istZahl(venus.min) || !istZahl(venus.max)) return null;
  const min = Math.max(cfg.min, venus.min);
  const max = Math.min(cfg.max, venus.max);
  return min <= max ? { min, max } : null;
}

// erlaubt(thema, text, {kennung, schalter, grenzen(instanz) → {min, max} | null}) → boolean
function erlaubt(thema, text, { kennung, schalter, grenzen } = {}) {
  if (typeof thema !== 'string' || typeof text !== 'string') return false;
  if (typeof kennung !== 'string' || !KENNUNG.test(kennung)) return false;
  const t = thema.split('/');
  if (t.length === 3 && t[0] === 'R' && t[1] === kennung && t[2] === 'keepalive') return text === '' || text === KEEPALIVE_RUHIG;
  if (t.length !== 7 || t[0] !== 'W' || t[1] !== kennung) return false;
  if (t[2] !== VORNE[0] || t[4] !== VORNE[2] || t[5] !== VORNE[3] || !INSTANZ.test(t[3])) return false;
  const cfg = eintrag(schalter, Number(t[3]));
  if (!cfg) return false;
  if (t[6] === 'State') return (cfg.art === 'schalter' || cfg.art === 'taster') && (text === AUS || text === AN);
  if (t[6] !== 'Dimming' || cfg.art !== 'temperatur') return false;
  const m = ZAHL.exec(text);
  if (!m) return false;
  const n = Number(m[1]);
  if (!istZahl(n) || JSON.stringify({ value: n }) !== text) return false;
  const g = grenzenBeide(cfg, typeof grenzen === 'function' ? grenzen(cfg.instanz) : null);
  if (!g || n !== Number(n.toFixed(3))) return false; // 24,0000001 ist kein Wert auf dem Raster
  return passt(n, cfg.schritt, g.min, g.max);
}

// Nutzlast {"value": …} lesen; sonst undefined
function wertAus(text) {
  let o;
  try { o = JSON.parse(String(text)); } catch { return undefined; }
  return o !== null && typeof o === 'object' && !Array.isArray(o) ? o.value : undefined;
}

// erstelle({schalter, log}) → {themen, nachricht, leere, bereit, lage, keepalive, darfSenden, befehl, buche, loslassen}
function erstelle({ schalter, log }) {
  const liste = Array.isArray(schalter) ? schalter : [];
  const ende = (i, rest) => `N/+/switch/${i}/SwitchableOutput/output_1/${rest}`;
  const themen = ['N/+/system/0/Serial'];
  for (const s of liste) {
    themen.push(ende(s.instanz, 'State'));
    if (s.art === 'temperatur') themen.push(ende(s.instanz, 'Dimming'), ende(s.instanz, 'Settings/DimmingMin'), ende(s.instanz, 'Settings/DimmingMax'));
  }
  let kennung = null;
  let werte = {};
  let zeit = null;
  let zuletzt = new Map(); // je Name: Zeit des letzten gesendeten Befehls
  let zweite = false; // „zweite Kennung“ in dieser Verbindung schon gemeldet
  let befehle = []; // Zeiten der Befehle im Fenster

  const leerWert = () => ({ an: null, wert: null, min: null, max: null });
  const grenzen = (i) => { const w = werte[i]; return w ? { min: w.min, max: w.max } : null; };

  function nachricht(thema, text, retain, jetztMs) {
    if (typeof thema !== 'string') return;
    const t = thema.split('/');
    if (t.length === 5 && t[0] === 'N' && t[2] === 'system' && t[3] === '0' && t[4] === 'Serial') {
      // je Verbindung gilt die erste Kennung; eine abweichende spätere wird ignoriert und einmal gemeldet (ohne Kennung)
      if (!KENNUNG.test(t[1])) return;
      if (kennung === null) kennung = t[1];
      else if (kennung !== t[1] && !zweite) {
        zweite = true;
        if (typeof log === 'function') { try { log('Venus: zweite Kennung ignoriert'); } catch { /* Protokoll darf nie stören */ } }
      }
      return;
    }
    if (kennung === null || t[0] !== 'N' || t[1] !== kennung) return;
    if (!retain) zeit = jetztMs; // jede frische Nachricht der Anlage (auch Zellspannungen) ist ein Lebenszeichen
    if (t[2] !== 'switch' || !INSTANZ.test(t[3] || '') || t[4] !== 'SwitchableOutput' || t[5] !== 'output_1') return;
    const cfg = eintrag(liste, Number(t[3]));
    if (!cfg) return;
    const rest = t.slice(6).join('/');
    const v = wertAus(text);
    const w = werte[cfg.instanz] || leerWert();
    if (rest === 'State') w.an = v === 1 ? true : v === 0 ? false : null;
    else if (cfg.art === 'temperatur' && rest === 'Dimming') w.wert = istZahl(v) && v >= -60 && v <= 60 ? v : null;
    else if (cfg.art === 'temperatur' && rest === 'Settings/DimmingMin') w.min = istZahl(v) ? v : null;
    else if (cfg.art === 'temperatur' && rest === 'Settings/DimmingMax') w.max = istZahl(v) ? v : null;
    else return;
    werte[cfg.instanz] = w;
  }

  const darfSenden = (thema, text) => erlaubt(thema, text, { kennung, schalter: liste, grenzen });

  // name und wert aus der Anfrage; Instanz und Thema kommen nur aus der Konfiguration
  function befehl(name, wert, jetztMs) {
    const nein = (status) => ({ status });
    if (typeof name !== 'string') return nein(400);
    const cfg = liste.find((s) => s.name === name);
    if (!cfg) return nein(400);
    const vorne = `W/${kennung}/switch/${cfg.instanz}/SwitchableOutput/output_1`;
    let w;
    let sofort;
    let spaeter = [];
    let g = null;
    if (cfg.art === 'schalter') {
      if (wert !== 0 && wert !== 1) return nein(400);
      w = wert;
    } else if (cfg.art === 'taster') {
      if (wert !== 'druck') return nein(400);
      w = 'druck';
    } else {
      if (!istZahl(wert)) return nein(400);
      w = rastere(wert, cfg.schritt);
      if (!passt(w, cfg.schritt, cfg.min, cfg.max)) return nein(400);
    }
    if (kennung === null) return nein(503);
    const x = werte[cfg.instanz] || leerWert();
    if (cfg.art === 'schalter' && typeof x.an !== 'boolean') return nein(503); // Zustand unbekannt: nicht blind schalten
    if (cfg.art === 'temperatur') {
      if (!istZahl(x.wert)) return nein(503);
      g = grenzenBeide(cfg, grenzen(cfg.instanz));
      if (!g) return nein(503);
      if (!passt(w, cfg.schritt, g.min, g.max)) return nein(400);
      sofort = [[`${vorne}/Dimming`, JSON.stringify({ value: w })]];
    } else if (cfg.art === 'taster') {
      sofort = [[`${vorne}/State`, AN]];
      spaeter = [[`${vorne}/State`, AUS]];
    } else sofort = [[`${vorne}/State`, w === 1 ? AN : AUS]];
    // Bremse prüfen; der Platz wird erst mit buche() verbraucht, wenn wirklich gesendet wurde
    befehle = befehle.filter((z) => jetztMs - z < BREMSE_FENSTER_MS);
    const z = zuletzt.get(name);
    if (istZahl(z) && jetztMs - z < BREMSE_EINZELN_MS) return nein(429);
    if (befehle.length >= BREMSE_ANZAHL) return nein(429);
    return { status: 200, name: cfg.name, wert: w, sofort, spaeter };
  }

  // Der Befehl ist wirklich hinausgegangen: Bremse verbuchen
  function buche(name, jetztMs) {
    zuletzt.set(name, jetztMs);
    befehle.push(jetztMs);
  }

  // Befehl zum Loslassen eines Tasters mit der gelernten Kennung (sonst null)
  function loslassen(name) {
    const cfg = liste.find((s) => s.name === name);
    if (!cfg || cfg.art !== 'taster' || kennung === null) return null;
    return [[`W/${kennung}/switch/${cfg.instanz}/SwitchableOutput/output_1/State`, AUS]];
  }

  return {
    themen,
    nachricht,
    darfSenden,
    befehl,
    buche,
    loslassen,
    bereit: () => kennung !== null,
    // erst = true: nach dem Verbinden (alle Werte einmal); sonst nur wach halten
    keepalive: (erst) => (kennung === null ? null : [`R/${kennung}/keepalive`, erst ? '' : KEEPALIVE_RUHIG]),
    lage: () => ({ werte: JSON.parse(JSON.stringify(werte)), zeit }),
    // Verbindung weg: Kennung und Werte vergessen (kommen nach dem Verbinden wieder)
    leere() { kennung = null; werte = {}; zeit = null; zweite = false; },
  };
}

// Liste für /api/stand in der Reihenfolge der Konfiguration, ohne Instanz und Kennung
function liste(schalter, lage, verbunden, jetztMs) {
  if (!Array.isArray(schalter)) return [];
  const l = lage || {};
  const w = l.werte || {};
  const alt = !verbunden || !istZahl(l.zeit) || jetztMs - l.zeit > ALT_MS;
  return schalter.map((s) => {
    const x = w[s.instanz] || { an: null, wert: null, min: null, max: null };
    const temp = s.art === 'temperatur';
    const g = temp ? (grenzenBeide(s, x) || { min: s.min, max: s.max }) : null;
    return {
      name: s.name,
      art: s.art,
      symbol: SYMBOLE.includes(s.symbol) ? s.symbol : 'schalter',
      an: s.art === 'schalter' && typeof x.an === 'boolean' ? x.an : null,
      wert: temp && istZahl(x.wert) ? x.wert : null,
      min: temp ? g.min : null,
      max: temp ? g.max : null,
      schritt: temp ? s.schritt : null,
      alt,
    };
  });
}

module.exports = { erlaubt, erstelle, liste, rastere, ARTEN, SYMBOLE, KEEPALIVE_RUHIG, TASTER_MS, ALT_MS };
