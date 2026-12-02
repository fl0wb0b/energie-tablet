// Anzeigemodell: reine Funktionen ohne DOM. Stand (JSON des Dienstes) -> Modell für die Zeichnung.
// Vorzeichen wie im Stand: Netz positiv = Bezug, Akku positiv = Entladen.
import { hinweis as abfallHinweis } from './abfallmodell.mjs';

export const FARBE = { gibt: '#69c350', nimmt: '#f5a93b', ruht: '#4a4a4a', fehlt: '#4a4a4a' };
const SCHWELLE_W = 60;
const STRICH = '–';
const WOCHENTAGE = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
export const KEINE_VERBINDUNG = 'Anzeige ohne Verbindung';

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const zwei = (n) => String(n).padStart(2, '0');

// Deutsche Zahl mit Komma
export const zahl = (x, stellen) => x.toFixed(stellen).replace('.', ',');
// Leistung in kW (Betrag), Watt rein
export const kw = (w, stellen = 1) => `${zahl(Math.abs(w) / 1000, stellen)} kW`;

// Zustand und Richtung eines Rings aus Leistung (null = fehlt). Richtung +1: zum Knoten, -1: vom Knoten.
function zustand(id, w) {
  if (!istZahl(w)) return { zustand: 'fehlt', richtung: 0 };
  if (id === 'pv') return w > SCHWELLE_W ? { zustand: 'gibt', richtung: 1 } : { zustand: 'ruht', richtung: 0 };
  if (id === 'akku') {
    // Wunsch des Nutzers: lädt = grün (Pfeil nach oben), entlädt = orange (Pfeil nach unten); die Punkte fließen
    // weiter in Richtung der Energie (Laden: vom Knoten zum Akku)
    if (w > SCHWELLE_W) return { zustand: 'nimmt', richtung: 1 };
    if (w < -SCHWELLE_W) return { zustand: 'gibt', richtung: -1 };
    return { zustand: 'ruht', richtung: 0 };
  }
  if (id === 'netz') {
    // Bezug ist gekaufter Strom (orange), fließt aber zum Knoten; Einspeisung ist grün und fließt weg
    if (w > SCHWELLE_W) return { zustand: 'nimmt', richtung: 1 };
    if (w < -SCHWELLE_W) return { zustand: 'gibt', richtung: -1 };
    return { zustand: 'ruht', richtung: 0 };
  }
  return w > SCHWELLE_W ? { zustand: 'nimmt', richtung: -1 } : { zustand: 'ruht', richtung: 0 };
}

const STELLEN = { pv: 1, akku: 1, netz: 1, wall: 1, wp: 2, haus: 2 };

function baueRing(id, r) {
  const w = r && istZahl(r.w) ? r.w : null;
  const z = zustand(id, w);
  const ring = { ...z, w, zeilen: [], pfeilFarbe: null };
  if (w === null) ring.zeilen.push(STRICH);
  else {
    let text = kw(w, STELLEN[id]);
    if ((id === 'akku' || id === 'netz') && Math.abs(w) > SCHWELLE_W) {
      // Pfeil: Akku ↑ beim Laden (grün), ↓ beim Entladen (orange); Netz ↓ bei Bezug (orange), ↑ bei Einspeisung (grün)
      const auf = w < 0;
      text = `${auf ? '↑' : '↓'} ${text}`;
      ring.pfeilFarbe = auf ? FARBE.gibt : FARBE.nimmt;
    }
    ring.zeilen.push(text);
  }
  if (id === 'akku') {
    const soc = r && istZahl(r.soc) ? r.soc : null;
    ring.soc = soc;
    ring.zeilen.push(soc === null ? STRICH : `${Math.round(soc)} %`);
  }
  return ring;
}

const TAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const gleicherTag = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// Hinweis „Stand HH:MM“ (mit Wochentag, wenn nicht am Tag von jetzt) für Autos mit altem Stand; sonst leer
function standText(alt, standT, jetzt) {
  if (!alt) return '';
  if (!istZahl(standT)) return 'Stand unbekannt';
  const d = new Date(standT);
  const tag = istZahl(jetzt) && gleicherTag(d, new Date(jetzt)) ? '' : `${TAG_KURZ[d.getDay()]} `;
  return `Stand ${tag}${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

function baueAuto(a, jetzt) {
  const soc = a && istZahl(a.soc) ? a.soc : null;
  const km = a && istZahl(a.km) ? a.km : null;
  const alt = !!a && a.alt === true && soc !== null;
  return {
    name: String((a && a.name) || ''),
    bild: String((a && a.bild) || ''),
    soc: soc === null ? STRICH : String(Math.round(soc)),
    socWert: soc,
    km: km === null ? STRICH : `${Math.round(km)} km`,
    laedt: !!(a && a.laedt) && soc !== null,
    fehlt: soc === null,
    alt,
    stand: standText(alt, a && a.stand_t, jetzt),
  };
}

// „So. 29.11.2026 · 17:08“ in der Ortszeit des Tablets
export function kopf(t) {
  if (!istZahl(t)) return '';
  const d = new Date(t);
  return `${WOCHENTAGE[d.getDay()]} ${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()} · ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

// Wetter nach WMO-Code (Wetterdienst): Art des Symbols und Wort; unbekannte Codes null
const WMO = [
  [[0], 'klar', 'klar'], [[1], 'heiter', 'heiter'], [[2], 'wolkig', 'wolkig'], [[3], 'bedeckt', 'bedeckt'], [[45, 48], 'nebel', 'Nebel'],
  [[51, 53, 55], 'niesel', 'Niesel'], [[56, 57, 66, 67], 'eisregen', 'gefrierender Regen'], [[61, 63, 65], 'regen', 'Regen'],
  [[71, 73, 75, 77], 'schnee', 'Schnee'], [[80, 81, 82], 'schauer', 'Schauer'], [[85, 86], 'schneeschauer', 'Schnee'], [[95, 96, 99], 'gewitter', 'Gewitter'],
];
export function wmo(code) {
  if (!Number.isInteger(code)) return null;
  const e = WMO.find(([liste]) => liste.includes(code));
  return e ? { art: e[1], wort: e[2] } : null;
}

// Kopf: Wetter (rechts neben dem Datum) und „Strom“ (mit Schalt-Knopf weiter links) dürfen sich nie überdecken. Reicht das Wort
// des Wetters (rechter Rand in px) näher als KOPF_LUECKE an den linken Rand von „Strom“, entfällt das Wort. Ohne Messung bleibt es.
export const KOPF_LUECKE = 16;
export function wetterWortPasst(wetterRechts, preisLinks) {
  if (!Number.isFinite(wetterRechts) || !Number.isFinite(preisLinks)) return true;
  return wetterRechts <= preisLinks - KOPF_LUECKE;
}

// Farbe nach Temperatur: bis 0 °C kühles Blau, um 10 °C Grün, ab 20 °C Orange, dazwischen weich; ohne Wert Grau
export const TEMP_FARBEN = [[0, '#4a90d9'], [10, '#69c350'], [20, '#f5a93b']];
const rgb = (f) => [1, 3, 5].map((i) => parseInt(f.slice(i, i + 2), 16));
export function tempFarbe(c) {
  if (!istZahl(c)) return '#8e8e8e';
  const T = TEMP_FARBEN;
  if (c <= T[0][0]) return T[0][1];
  if (c >= T[T.length - 1][0]) return T[T.length - 1][1];
  let i = 0;
  while (c > T[i + 1][0]) i++;
  const f = (c - T[i][0]) / (T[i + 1][0] - T[i][0]);
  const a = rgb(T[i][1]); const b = rgb(T[i + 1][1]);
  return `#${a.map((x, k) => Math.round(x + (b[k] - x) * f).toString(16).padStart(2, '0')).join('')}`;
}

// Wetter im Kopf: Art und Wort aus dem WMO-Code (Wetterdienst), sonst aus der Bewölkung (unter 20 % klar, 20 bis 70 % wolkig,
// darüber bedeckt); ohne Werte null
export const WOLKEN_KLAR = 20;
export const WOLKEN_BEDECKT = 70;
export function wetter(w) {
  if (!w || typeof w !== 'object' || Array.isArray(w)) return null;
  const temp = istZahl(w.temp) ? w.temp : null;
  const wolken = istZahl(w.wolken) ? w.wolken : null;
  const code = wmo(w.code);
  if (temp === null && wolken === null && !code) return null;
  const art = code ? code.art : wolken === null ? null : wolken < WOLKEN_KLAR ? 'klar' : wolken <= WOLKEN_BEDECKT ? 'wolkig' : 'bedeckt';
  return { temp: temp === null ? STRICH : `${zahl(temp, 1)}°`, art, wort: code ? code.wort : art || '', tag: w.tag !== false, alt: w.alt === true };
}

// Text in höchstens maxZeilen Zeilen zu je höchstens breite Zeichen umbrechen (an Leerzeichen); zu lange Wörter und überzähliger
// Rest werden mit „…“ gekürzt
export function umbruch(text, breite, maxZeilen) {
  const z = [];
  let akt = '';
  for (let w of String(text === null || text === undefined ? '' : text).split(/\s+/).filter(Boolean)) {
    if (w.length > breite) w = `${w.slice(0, breite - 1)}…`;
    if (akt === '') akt = w;
    else if (akt.length + 1 + w.length <= breite) akt += ` ${w}`;
    else { z.push(akt); akt = w; }
  }
  if (akt !== '') z.push(akt);
  if (z.length > maxZeilen) {
    z.length = maxZeilen;
    const l = z[maxZeilen - 1];
    z[maxZeilen - 1] = `${l.length >= breite ? l.slice(0, breite - 1) : l}…`;
  }
  return z;
}
const WARN_ZEICHEN = 19; // je Zeile der Warnung in der Fußzeile (bei 23 px bleibt sie links von der Wärmepumpe)
const WARN_ZEILEN = 3;

// „Klingel aus“: der Schalter mit Symbol „klingel“ steht auf aus und sein Wert ist nicht veraltet (Symbol in der Kopfleiste)
export function klingelAus(schalter) {
  if (!Array.isArray(schalter)) return false;
  return schalter.some((x) => x !== null && typeof x === 'object' && x.symbol === 'klingel' && x.an === false && x.alt === false);
}

export function baue(stand) {
  const s = stand || {};
  const ringe = {};
  for (const id of ['pv', 'akku', 'netz', 'wp', 'wall', 'haus']) ringe[id] = baueRing(id, s.ringe && s.ringe[id]);
  const meldungen = Array.isArray(s.meldungen) ? s.meldungen : [];
  // Die Meldung in der Fußzeile ist eine Warnung, wenn der Stand sie so kennzeichnet (stand.warnungen)
  const warnung = typeof meldungen[0] === 'string' && meldungen[0] !== '' && Array.isArray(s.warnungen) && s.warnungen.includes(meldungen[0]);
  return {
    kopf: kopf(s.t),
    ringe,
    leuchtring: wallboxZustand(s), // Leuchtring im Symbol „Wallbox“: 'lädt' | 'angesteckt' | 'frei'
    autos: (Array.isArray(s.autos) ? s.autos : []).map((a) => baueAuto(a, s.t)),
    temperaturen: (Array.isArray(s.temperaturen) ? s.temperaturen : []).map((t) => {
      const c = t && istZahl(t.c) ? t.c : null;
      return { name: String((t && t.name) || ''), text: c === null ? STRICH : zahl(c, 1), alt: c === null || !!(t && t.alt), eis: !!(t && t.eis === true) };
    }),
    wetter: wetter(s.wetter),
    abfall: abfallHinweis(s.abfall), // nächster Abholtermin im Kopf links oder null
    plan: s.plan || null,
    preis: istZahl(s.preis_ct) ? `${zahl(s.preis_ct, 1)} ct` : STRICH,
    // Knopf „Schalten“ oben rechts nur mit Schaltern im Stand
    schalter: Array.isArray(s.schalter) && s.schalter.some((x) => x !== null && typeof x === 'object' && typeof x.name === 'string'),
    klingelAus: klingelAus(s.schalter),
    meldung: typeof meldungen[0] === 'string' ? meldungen[0] : '',
    warnung,
    warnzeilen: warnung ? umbruch(meldungen[0], WARN_ZEICHEN, WARN_ZEILEN) : [],
    // Fußzeile links: die Meldung, ohne Meldung klein „Autarkie heute 72 %“ (aus dem Verlauf von evcc)
    fusszeile: typeof meldungen[0] === 'string' && meldungen[0] !== '' ? meldungen[0]
      : istZahl(s.autarkie_heute) && s.autarkie_heute >= 0 && s.autarkie_heute <= 1 ? `Autarkie heute ${Math.round(s.autarkie_heute * 100)} %` : '',
  };
}

// Sekunden seit dem letzten Empfang; nur aus Empfangszeiten (performance.now), nie aus stand.t gegen die Uhr des Tablets
export function alter(stand, letzterEmpfangMs, jetztMs) {
  if (!istZahl(letzterEmpfangMs) || !istZahl(jetztMs)) return Infinity;
  return (jetztMs - letzterEmpfangMs) / 1000;
}

// Stand, in dem alle Werte fehlen; Zeit und Namen bleiben vom letzten Stand. Einträge, die keine Objekte sind, entfallen.
const istObjekt = (x) => x !== null && typeof x === 'object';
function namenWallbox(s) {
  const liste = istObjekt(s.detail) && Array.isArray(s.detail.wallbox) ? s.detail.wallbox : [];
  return liste.filter((x) => istObjekt(x) && typeof x.name === 'string').map((x) => x.name);
}

// Leuchtring um die Steckdose im Symbol „Wallbox“, über alle Ladepunkte aus detail.wallbox[].zustand: 'lädt', wenn einer lädt;
// sonst 'angesteckt', wenn einer angesteckt ist; sonst (auch ohne Ladepunkte oder Zustand) 'frei'
export function wallboxZustand(stand) {
  const s = istObjekt(stand) ? stand : {};
  const liste = istObjekt(s.detail) && Array.isArray(s.detail.wallbox) ? s.detail.wallbox.filter(istObjekt) : [];
  if (liste.some((x) => x.zustand === 'lädt')) return 'lädt';
  if (liste.some((x) => x.zustand === 'angesteckt')) return 'angesteckt';
  return 'frei';
}
// Farbe und Deckkraft des Leuchtrings je Zustand; beim Laden läuft darüber ein heller Bogen um (LEUCHT_BOGEN)
export const LEUCHTRING = Object.freeze({
  frei: Object.freeze({ farbe: '#5a5a5a', deckkraft: 1 }),
  angesteckt: Object.freeze({ farbe: FARBE.gibt, deckkraft: 0.6 }),
  lädt: Object.freeze({ farbe: FARBE.gibt, deckkraft: 1 }),
});
export const LEUCHT_BOGEN = '#e9ffe2';

function namenRaeume(s) {
  const liste = istObjekt(s.detail) && Array.isArray(s.detail.raeume) ? s.detail.raeume : [];
  return liste.filter((x) => istObjekt(x) && typeof x.name === 'string').map((x) => x.name);
}

function ohneWerte(stand, meldung) {
  const s = stand || {};
  const ringe = {};
  for (const id of ['pv', 'akku', 'netz', 'wp', 'wall', 'haus']) ringe[id] = id === 'akku' ? { w: null, soc: null } : { w: null };
  return {
    t: istZahl(s.t) ? s.t : null,
    ringe,
    autos: (Array.isArray(s.autos) ? s.autos : []).filter(istObjekt).map((a) => ({ name: a.name, bild: a.bild, soc: null, km: null, laedt: false })),
    plan: null,
    temperaturen: (Array.isArray(s.temperaturen) ? s.temperaturen : []).filter(istObjekt).map((t) => ({ name: t.name, c: null, alt: true, eis: false })),
    wetter: null,
    preis_ct: null,
    bewegung: s.bewegung || null,
    meldungen: [meldung],
    // Die Schalter behalten Namen und Art (der Knopf bleibt), ohne Zustand und grau: nicht bedienbar
    schalter: Array.isArray(s.schalter) ? s.schalter.filter((x) => istObjekt(x) && typeof x.name === 'string')
      .map((x) => ({ name: x.name, art: x.art, symbol: x.symbol, an: null, wert: null, min: x.min, max: x.max, schritt: x.schritt, alt: true })) : null,
    // Die Wallbox-Ansicht behält ihre Ladepunkte (Namen vom letzten Stand), die Werte fehlen
    detail: { wallbox: namenWallbox(s).map((name) => ({ name, zustand: null, auto: null, w: null, modus: null, ladung_wh: null, heute_wh: null })),
      // Die Ansicht „Räume“ behält ihre Räume (Namen vom letzten Stand), die Werte fehlen
      raeume: namenRaeume(s).map((name) => ({ name, temp: null, trend: null, min: null, max: null, feuchte: null, feuchte_alt: false, alt: true })) },
  };
}

// Dienst nicht erreichbar
export const ohneVerbindung = (stand) => ohneWerte(stand, KEINE_VERBINDUNG);

// Nach dem Laden oder Aufwachen, bis der erste frische Stand da ist: nie alte Werte als frisch zeigen
export const WARTEND = 'Werte werden geholt';
export const wartend = (stand) => ohneWerte(stand, WARTEND);

// Ausfall ja/nein: wahr ab 20 s ohne Empfang. Vor dem ersten Empfang gilt der Ladezeitpunkt der Seite als Bezug.
export const AUSFALL_S = 20;
export function ausfall(letzterEmpfangMs, jetztMs) {
  return alter(null, letzterEmpfangMs, jetztMs) >= AUSFALL_S;
}
