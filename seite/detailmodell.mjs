// Aufbereitung der Detailansichten: reine Funktionen ohne DOM. Stand (JSON des Dienstes) → Modell je Ansicht mit
// fertigen Texten. Was fehlt, ist „–“ in Grau; der Aufbau einer Ansicht bleibt dabei gleich.
// Farben: Grün gibt ab, Orange nimmt auf; beim Akku (Wunsch des Nutzers) lädt = Grün mit Pfeil nach oben,
// entlädt = Orange mit Pfeil nach unten.
import { FARBE, zahl, baue as baueUebersicht, wetter as wetterKopf, wmo, tempFarbe, wallboxZustand } from './modell.mjs';
import { ringWort } from './ringtext.mjs';
import { steuerung as wallboxSteuerung } from './wallboxmodell.mjs';

export const STRICH = '–';
export const ARTEN = ['auto', 'speicher', 'wp', 'pv', 'netz', 'wallbox', 'haus', 'wetter', 'optimizer'];
const SCHWELLE_W = 60;
const TAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TAG_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
// Seitenverhältnis der mitgelieferten Fahrzeugbilder (seite/bild, Breite / Höhe in Pixeln)
export const SEITEN = { model3: 842 / 510, modely: 868 / 543 };

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const zwei = (n) => String(n).padStart(2, '0');
const MONAT = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const tausend = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// Höchstzahl von Schritten je Achse und Markenschleife (Gegenlesung wetter): absurde Stände dürfen die Seite nie anhalten
export const MAX_SCHRITTE = 200;
const TEMP_GRENZE = 60;

// Uhrzeit, mit Wochentag, wenn nicht am Tag von bezug
export function uhr(ms, bezug) {
  if (!istZahl(ms)) return STRICH;
  const d = new Date(Math.round(ms / 60000) * 60000);
  const gleich = istZahl(bezug) && d.toDateString() === new Date(bezug).toDateString();
  return `${gleich ? '' : `${TAG[d.getDay()]} `}${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

// „heute“ oder „seit 14:05“, wenn der Tageszähler den Tag nicht von Mitternacht an gesehen hat
export const heuteWort = (seit, bezug) => (istZahl(seit) ? `seit ${uhr(seit, bezug)}` : 'heute');

// Ein Wertblock: Zahl, Einheit, Bezeichnung; grau, wenn es den Wert nicht gibt oder er alt ist
function wert(z, einheit, name, { grau = false, pfeil = '', pfeilFarbe = null, leicht = false } = {}) {
  const fehlt = z === null || z === STRICH;
  return { zahl: fehlt ? STRICH : z, einheit: fehlt ? '' : einheit, name, grau: fehlt || grau, pfeil: fehlt ? '' : pfeil, pfeilFarbe, leicht };
}
const kw = (w, stellen = 1) => (istZahl(w) ? zahl(Math.abs(w) / 1000, stellen) : null);
const kwh = (wh) => (istZahl(wh) ? zahl(wh / 1000, 1) : null);
const ganz = (x) => (istZahl(x) ? String(Math.round(x)) : null);
const grad = (x) => (istZahl(x) ? zahl(x, 1) : null);

// Ring der Übersicht (Zustand, Richtung, Farbe)
function ring(stand, id) {
  const r = baueUebersicht(stand).ringe[id];
  return { zustand: r.zustand, richtung: r.richtung, farbe: FARBE[r.zustand], w: r.w, soc: r.soc === undefined ? null : r.soc };
}

// ---------- Achsen und Verläufe
// Marken der Zeitachse: volle Stunden mit Stunde % 6 = 0 (Mitternacht als Wochentag), in Stunden ab jetzt
export function marken(t, hMax) {
  if (!istZahl(t)) return [];
  const aus = [];
  const d = new Date(t);
  d.setMinutes(0, 0, 0);
  for (let ms = d.getTime(), n = 0; (ms - t) / 3600e3 <= hMax && aus.length < MAX_SCHRITTE && n < 24 * MAX_SCHRITTE; ms += 3600e3, n++) {
    if (ms < t) continue;
    const z = new Date(ms);
    if (z.getMinutes() !== 0 || z.getHours() % 6 !== 0) continue;
    aus.push([Math.round(((ms - t) / 3600e3) * 1000) / 1000, z.getHours() === 0 ? TAG[z.getDay()] : String(z.getHours())]);
  }
  return aus;
}

// Obergrenze und Schritt einer Achse: Luft über dem höchsten Wert (× 1,35), Schritt aus 1-2-5, 3 bis 5 Linien
export function achse(hoch, { min = 0, schritte = [0.5, 1, 2, 5, 10, 20, 50, 100] } = {}) {
  const ziel = Math.max(min, (istZahl(hoch) ? hoch : 0) * 1.35);
  for (const s of schritte) {
    const oben = Math.ceil(ziel / s - 1e-9) * s;
    if (oben / s <= 5) return { ymax: Math.max(oben, s * 2), schritt: s };
  }
  const s = schritte[schritte.length - 1];
  return { ymax: Math.ceil(ziel / s) * s, schritt: s };
}

// Höchster Wert einer Liste (Schleife statt Math.max(...): kein RangeError bei sehr langen Listen); leer: -Infinity
export function hoechster(liste, wert = (x) => x) {
  let h = -Infinity;
  for (const x of liste) { const v = wert(x); if (v > h) h = v; }
  return h;
}

// Höchster und tiefster Punkt (erster bei Gleichstand)
function extreme(punkte) {
  let iH = 0;
  let iT = 0;
  punkte.forEach((p, i) => { if (p[1] > punkte[iH][1]) iH = i; if (p[1] < punkte[iT][1]) iT = i; });
  return { iH, iT };
}

// ---------- Ansichten
function speicher(stand, d) {
  const r = ring(stand, 'akku');
  const sp = (d && d.speicher) || {};
  const soc = istZahl(sp.soc) ? sp.soc : null;
  const w = istZahl(sp.w) ? sp.w : null;
  const laedt = w !== null && w < -SCHWELLE_W;
  const entlaedt = w !== null && w > SCHWELLE_W;
  const hw = heuteWort(sp.seit, stand.t);
  const verlauf = Array.isArray(sp.verlauf) && sp.verlauf.length > 1 ? sp.verlauf : null;
  let v = null;
  if (verlauf) {
    const hoch = hoechster(verlauf, (p) => p[1]);
    const ymax = Math.min(100, Math.max(40, Math.ceil((hoch * 1.35) / 20) * 20));
    const { iH, iT } = extreme(verlauf);
    const b = (i, art) => ({ i, zahl: String(Math.round(verlauf[i][1])), einheit: '%', name: `${art} · ${uhr(stand.t + verlauf[i][0] * 3600e3, stand.t)}` });
    v = {
      titel: 'Ladestand · nächste 30 Stunden', punkte: verlauf, hMax: 30, ymax, schritt: 20, achse: (x) => `${x} %`, stufen: false,
      marken: marken(stand.t, 30), beschriftungen: iH === iT ? [b(iH, 'höchster')] : [b(iH, 'höchster'), b(iT, 'tiefster')],
    };
  }
  // Zellspannungen (Broker der Victron-Anlage): nur, wenn sie eingerichtet sind (zellen_alt true/false)
  const zellen = typeof sp.zellen_alt === 'boolean';
  const zg = { grau: sp.zellen_alt === true };
  const zMin = istZahl(sp.zelle_min_v) ? sp.zelle_min_v : null;
  const zMax = istZahl(sp.zelle_max_v) ? sp.zelle_max_v : null;
  const zw = zellen ? {
    zelleMin: wert(zMin === null ? null : zahl(zMin, 3), 'V', 'Zelle min', zg),
    zelleMax: wert(zMax === null ? null : zahl(zMax, 3), 'V', 'Zelle max', zg),
    abstand: wert(zMin === null || zMax === null ? null : String(Math.round((zMax - zMin) * 1000)), 'mV', 'Abstand', zg),
    spannung: wert(istZahl(sp.spannung_v) ? zahl(sp.spannung_v, 1) : null, 'V', 'Spannung', zg),
  } : {};
  return {
    art: 'speicher', titel: 'Speicher', ring: r, zellen,
    // Bogen des Ladestands: lädt grün, entlädt orange, ruht weiß
    bogen: soc === null ? null : { anteil: Math.max(0, Math.min(1, soc / 100)), farbe: laedt ? FARBE.gibt : entlaedt ? FARBE.nimmt : '#fff' },
    werte: {
      haupt: wert(ganz(soc), '%', ''),
      inhalt: wert(istZahl(sp.inhalt_kwh) ? zahl(sp.inhalt_kwh, 1) : null, 'kWh', istZahl(sp.kap_kwh) ? `Inhalt von ${zahl(sp.kap_kwh, sp.kap_kwh % 1 ? 1 : 0)} kWh` : 'Inhalt'),
      leistung: wert(kw(w), 'kW', laedt ? 'lädt' : entlaedt ? 'entlädt' : w === null ? 'Leistung' : 'ruht',
        { pfeil: laedt ? '↑' : entlaedt ? '↓' : '', pfeilFarbe: laedt ? FARBE.gibt : FARBE.nimmt }),
      geladen: wert(kwh(sp.heute_geladen_wh), 'kWh', `${hw} geladen`, { pfeil: '↑', pfeilFarbe: FARBE.gibt }),
      entladen: wert(kwh(sp.heute_entladen_wh), 'kWh', `${hw} entladen`, { pfeil: '↓', pfeilFarbe: FARBE.nimmt }),
      ...zw,
    },
    verlauf: v,
    // 3D-Szene (seite/speicher3d.mjs): Ladestand 0–1, Fluss wie der Bogen, Stärke = Betrag der Leistung je 15 kW; gehört nicht zur Form
    szene: {
      stand: soc === null ? null : Math.max(0, Math.min(1, soc / 100)),
      fluss: laedt ? 'laedt' : entlaedt ? 'entlaedt' : w === null ? null : 'ruht',
      staerke: w === null ? null : Math.min(1, Math.abs(w) / SPEICHER_SPITZE_W),
    },
  };
}
// Bezug der Stärke in der 3D-Szene des Speichers (Lichtstücke auf den Kabeln): 15 kW wie bei der Ansicht „Haus“
export const SPEICHER_SPITZE_W = 15000;

// ---------- Wärmepumpe: Anlagenbild (Außengerät, Vorlauf, Rücklauf, Heizkörper) mit Zahlen daran
// Maße in Pixeln des Bildes (seite/bild/wp, aus anlage.json des Bildpakets; ein Test vergleicht); in der Ansicht liegt das Bild
// bei x 40, y 172 mit 1200 px Breite (Faktor 1200/1800). Im Vorlauf läuft das Wasser von „von“ (Gerät) nach „bis“ (Heizkörper).
export const WP_ANLAGE = Object.freeze({
  bild: { breite: 1800, hoehe: 620 },
  lage: { x: 40, y: 172, breite: 1200 },
  luefter: { x: 91, y: 177, breite: 276, hoehe: 244, bilder: 12 },
  vorlauf: { von: [513, 202], bis: [1335, 212], dicke: 16 },
  ruecklauf: { von: [517, 390.5], bis: [1332, 402.5], dicke: 16 },
  geraet: [88, 88, 410, 458], // x, y, Breite, Höhe
  heizkoerper: [1349, 170, 360, 358],
});
export const WP_BLAU = '#4a90d9'; // Rücklauf, Kühlen und Abtauen (wie Regen im Wetter)
const WP_GRAU = '#8e8e8e';
// Zustand → Wort (farbig), Bild, Bewegung; Wörter wie in der Übersicht der WP-App (MODUS_TEXT)
export const WP_ZUSTAENDE = Object.freeze({
  heizt: { wort: 'Heizt', farbe: FARBE.nimmt, bild: 'laeuft', bewegt: true, hz: true },
  kuehlt: { wort: 'Kühlt', farbe: WP_BLAU, bild: 'laeuft', bewegt: true, hz: true },
  warmwasser: { wort: 'Bereitet Warmwasser', farbe: FARBE.nimmt, bild: 'laeuft', bewegt: true, hz: false },
  abtauen: { wort: 'Taut ab', farbe: WP_BLAU, bild: 'laeuft', bewegt: false, hz: false },
  steht: { wort: 'Steht', farbe: '#fff', bild: 'steht', bewegt: false, hz: false },
  aus: { wort: 'Ausgeschaltet', farbe: WP_GRAU, bild: 'steht', bewegt: false, hz: false },
  unbekannt: { wort: STRICH, farbe: WP_GRAU, bild: 'steht', bewegt: false, hz: false },
});
const BETRIEBSART = { Heizen: 'heizt', 'Kühlen': 'kuehlt', Warmwasser: 'warmwasser', Abtauen: 'abtauen', Bereit: 'steht', Aus: 'aus' };
// Laufzeit in Minuten wie in der WP-App: unter 90 min in Minuten, sonst Stunden und Minuten
function dauer(min) {
  const m = Math.max(0, Math.round(min));
  if (m < 90) return `${m} min`;
  const h = Math.floor(m / 60); const r = m % 60;
  return `${h} h${r ? ` ${r} min` : ''}`;
}
const gradKurz = (x) => (istZahl(x) ? (Math.abs(x % 1) < 0.05 ? String(Math.round(x)) : zahl(x, 1)) : null);

function wp(stand, d) {
  const x = (d && d.wp) || {};
  const alt = x.alt === true;
  const o = { grau: alt };
  const zk = alt && x.betriebsart == null ? 'unbekannt' : (BETRIEBSART[x.betriebsart] || 'unbekannt');
  const Z = WP_ZUSTAENDE[zk];
  const hz = istZahl(x.verdichter_hz) ? x.verdichter_hz : null;
  const laeuft = hz !== null && hz > 0;
  const waerme = istZahl(x.waerme_w) ? x.waerme_w : null;
  // Satz oben: Zustandswort farbig, der Rest weiß; alte Werte ganz grau
  const satz = { wort: Z.wort, farbe: alt ? WP_GRAU : Z.farbe, rest: Z.hz && hz !== null ? ` mit ${Math.round(hz)} Hz` : '', restFarbe: alt ? WP_GRAU : '#fff' };
  const zeile = [];
  if (istZahl(x.aussen)) zeile.push(`außen ${Math.round(x.aussen)}°`);
  if (['heizt', 'kuehlt', 'warmwasser', 'abtauen'].includes(zk) && !alt && istZahl(x.lauf_min) && x.lauf_min > 0) zeile.push(`Lauf seit ${dauer(x.lauf_min)}`);
  if (istZahl(x.starts_heute)) zeile.push(`${Math.round(x.starts_heute)} ${x.starts_heute === 1 ? 'Start' : 'Starts'} heute`);
  // Pille nur mit Daten der WP-App: grün „alles in Ordnung“ oder orange mit der Störung
  const app = ['soll', 'durchfluss', 'leise', 'heizstab', 'stoerung', 'lauf_min', 'starts_heute', 'arbeitszahl_heute'].some((k) => x[k] !== null && x[k] !== undefined);
  const st = typeof x.stoerung === 'string' && x.stoerung !== '' ? x.stoerung : null;
  const pille = !app ? null : st ? { text: st, farbe: FARBE.nimmt, puls: false } : { text: 'alles in Ordnung', farbe: FARBE.gibt, puls: false };
  const leise = x.leise === true ? 'an' : x.leise === false ? 'aus' : null;
  const vl = istZahl(x.vorlauf) ? x.vorlauf : null;
  const rl = istZahl(x.ruecklauf) ? x.ruecklauf : null;
  const soll = gradKurz(x.soll);
  return {
    art: 'wp', titel: 'Wärmepumpe', alt, zustand: zk,
    bild: alt ? 'steht' : Z.bild,
    bewegt: !alt && Z.bewegt && laeuft,
    satz,
    zeile: zeile.join(' · '),
    pille,
    // Zeilen neben den Zahlen am Bild
    soll: soll === null ? `Soll ${STRICH}` : `Soll ${soll}°`,
    durchfluss: istZahl(x.durchfluss) ? `${zahl(x.durchfluss, 1)} l/min` : `${STRICH} l/min`,
    heizstab: { text: `Heizstab ${x.heizstab === true ? 'an' : x.heizstab === false ? 'aus' : STRICH}`, an: x.heizstab === true },
    // untere Reihe
    felder: ['arbeitszahlHeute', 'verdichter', 'spreizung', 'leise', 'abtauen'],
    werte: {
      vorlauf: wert(grad(vl), '°', 'Vorlauf', o),
      ruecklauf: wert(grad(rl), '°', 'Rücklauf', o),
      // Arbeitszahl jetzt nur bei laufendem Verdichter
      cop: wert(laeuft && istZahl(x.cop) ? zahl(x.cop, 1) : null, '', 'Arbeitszahl', o),
      waerme: wert(kw(waerme), 'kW', 'Wärme', o),
      strom: wert(kw(x.w, 2), 'kW', 'Strom'),
      arbeitszahlHeute: wert(istZahl(x.arbeitszahl_heute) ? zahl(x.arbeitszahl_heute, 1) : null, '', 'Arbeitszahl heute'),
      verdichter: wert(ganz(hz), 'Hz', 'Verdichter', o),
      spreizung: wert(vl !== null && rl !== null ? zahl(vl - rl, 1) : null, 'K', 'Spreizung', o),
      // „aus“ und „nein“ leicht gesetzt (grau, normale Stärke), „an“ und „ja“ kräftig
      leise: wert(leise, '', 'Leisebetrieb', { grau: leise === 'aus', leicht: leise === 'aus' }),
      abtauen: wert(x.abtauen === true ? 'ja' : x.abtauen === false ? 'nein' : null, '', 'Abtauen',
        { grau: alt || x.abtauen === false, leicht: x.abtauen === false }),
    },
  };
}

function pv(stand, d) {
  const r = ring(stand, 'pv');
  const p = (d && d.pv) || {};
  const hw = heuteWort(p.seit, stand.t);
  const punkte = Array.isArray(p.verlauf) && p.verlauf.length > 1 ? p.verlauf.map(([h, w]) => [h, w / 1000]) : null;
  let v = null;
  if (punkte) {
    const { ymax, schritt } = achse(hoechster(punkte, (q) => q[1]), { min: 1 });
    const { iH } = extreme(punkte);
    v = {
      titel: 'Erzeugung · nächste 30 Stunden', punkte, hMax: 30, ymax, schritt, achse: (x) => `${zahl(x, schritt < 1 ? 1 : 0)} kW`, stufen: false,
      marken: marken(stand.t, 30),
      beschriftungen: punkte[iH][1] > 0 ? [{ i: iH, zahl: zahl(punkte[iH][1], 1), einheit: 'kW', name: `höchste · ${uhr(stand.t + punkte[iH][0] * 3600e3, stand.t)}` }] : [],
    };
  }
  return {
    art: 'pv', titel: 'PV', ring: r,
    werte: {
      haupt: wert(kw(p.w), 'kW', ''),
      heute: wert(kwh(p.heute_wh), 'kWh', `${hw} erzeugt`),
      erwartetHeute: wert(kwh(p.erwartet_heute_wh), 'kWh', 'erwartet heute'),
      erwartetMorgen: wert(kwh(p.erwartet_morgen_wh), 'kWh', 'erwartet morgen'),
    },
    verlauf: v,
    // PV nach Modulfeldern (Seite „Felder“, seite/pvmodell.mjs); ohne pv_felder im Dienst null
    pvFelder: istObjekt(p.felder) ? p.felder : null,
    // 3D-Szene der Seite „Verlauf“ (seite/pv3d.mjs): Stärke der Sonne 0–1, ohne Wert null; gehört nicht zur Form der Ansicht
    szene: { staerke: pvStaerke(p) },
  };
}

// Stärke der Sonne für die 3D-Szene: Leistung jetzt je Spitzenleistung (kWp aller Felder, sonst der größte Wert der Vorhersage,
// mindestens 1 kW), begrenzt auf 0–1; bis zur Schwelle, ab der die Übersicht „gibt“ zeigt (60 W), 0; ohne Leistung null
export function pvStaerke(p) {
  const w = p && istZahl(p.w) ? p.w : null;
  if (w === null) return null;
  if (w <= SCHWELLE_W) return 0;
  const f = istObjekt(p.felder) ? p.felder : null;
  let spitze = f && istZahl(f.kwp) && f.kwp > 0 ? f.kwp * 1000 : 0;
  if (!spitze) {
    spitze = 1000;
    if (Array.isArray(p.verlauf)) for (const q of p.verlauf) if (Array.isArray(q) && istZahl(q[1]) && q[1] > spitze) spitze = q[1];
  }
  return Math.max(0, Math.min(1, w / spitze));
}

// Zeile „laufender Monat“ der Netz-Ansicht: Kosten, Bezug mit Schnittpreis, Einspeisung mit Erlös; der Monat steht im Zeitpunkt des Stands
function netzMonat(m, t) {
  const leerzeichen = (x) => tausend(x).replace(/\./g, ' ');
  const euro = (x) => (istZahl(x) ? (Math.round(x * 100) >= 100000 ? leerzeichen(x) : zahl(x, 2)) : null);
  const monat = istZahl(t) && !Number.isNaN(new Date(t).getTime()) ? MONAT[new Date(t).getMonth()] : null;
  return {
    monatKosten: wert(euro(m.kosten_eur), '€', monat ? `Kosten im ${monat}` : 'Kosten im Monat'),
    monatBezug: wert(istZahl(m.bezug_kwh) ? leerzeichen(m.bezug_kwh) : null, 'kWh',
      `im Monat bezogen${istZahl(m.schnitt_ct) ? ` · ${zahl(m.schnitt_ct, 1)} ct im Schnitt` : ''}`, { pfeil: '↓', pfeilFarbe: FARBE.nimmt }),
    monatEingespeist: wert(istZahl(m.eingespeist_kwh) ? zahl(m.eingespeist_kwh, 1) : null, 'kWh',
      `im Monat eingespeist${istZahl(m.erloes_eur) ? ` · ${zahl(m.erloes_eur, 2)} €` : ''}`, { pfeil: '↑', pfeilFarbe: FARBE.gibt }),
  };
}

// Preisstufe für die 3D-Szene der Netz-Ansicht: Lage des Preises jetzt zwischen dem kleinsten und größten Preis der nächsten
// 24 Stunden (Einträge [von, bis, ct]; der Preis jetzt zählt mit), 0 günstig … 1 teuer. Ohne Preis, ohne Preise oder bei weniger
// als 1 ct Spanne: 0,5.
export function netzPreisstufe(n) {
  const jetzt = n && istZahl(n.preis_ct) ? n.preis_ct : null;
  const liste = n && Array.isArray(n.preise) ? n.preise.filter((p) => Array.isArray(p) && istZahl(p[2])).map((p) => p[2]) : [];
  if (jetzt === null || !liste.length) return 0.5;
  let lo = jetzt; let hi = jetzt;
  for (const ct of liste) { if (ct < lo) lo = ct; if (ct > hi) hi = ct; }
  if (hi - lo < 1) return 0.5;
  return (jetzt - lo) / (hi - lo);
}

function netz(stand, d) {
  const r = ring(stand, 'netz');
  const n = (d && d.netz) || {};
  const w = istZahl(n.w) ? n.w : null;
  const bezug = w !== null && w > SCHWELLE_W;
  const einsp = w !== null && w < -SCHWELLE_W;
  const hw = heuteWort(n.seit, stand.t);
  const preise = Array.isArray(n.preise) && n.preise.length ? n.preise : null;
  let v = null;
  if (preise) {
    // Stufen: je Abschnitt ein waagrechtes Stück
    const punkte = [];
    for (const [von, bis, ct] of preise) punkte.push([von, ct], [bis, ct]);
    const { ymax, schritt } = achse(hoechster(preise, (p) => p[2]), { min: 10, schritte: [5, 10, 20, 50] });
    const b = [];
    const finde = (x) => (x ? punkte.findIndex((p) => p[0] === x.h && p[1] === x.ct) : -1);
    const iG = finde(n.guenstig);
    const iT = finde(n.teuer);
    if (iT >= 0) b.push({ i: iT, zahl: zahl(n.teuer.ct, 1), einheit: 'ct', name: `teuerste · ${uhr(stand.t + n.teuer.h * 3600e3, stand.t)}` });
    if (iG >= 0 && iG !== iT) b.push({ i: iG, zahl: zahl(n.guenstig.ct, 1), einheit: 'ct', name: `günstigste · ${uhr(stand.t + n.guenstig.h * 3600e3, stand.t)}` });
    v = { titel: 'Strompreis · nächste 24 Stunden', punkte, hMax: 24, ymax, schritt, achse: (x) => `${x} ct`, stufen: true, marken: marken(stand.t, 24), beschriftungen: b };
  }
  const str = Array.isArray(n.stroeme) ? n.stroeme : [];
  return {
    art: 'netz', titel: 'Netz', ring: r, wortRing: ringWort('netz', bezug ? 'Bezug' : einsp ? 'Einspeisung' : w === null ? '' : 'ruht'),
    werte: {
      haupt: wert(kw(w), 'kW', bezug ? 'Bezug' : einsp ? 'Einspeisung' : w === null ? '' : 'ruht',
        { pfeil: bezug ? '↓' : einsp ? '↑' : '', pfeilFarbe: bezug ? FARBE.nimmt : FARBE.gibt }),
      preis: wert(istZahl(n.preis_ct) ? zahl(n.preis_ct, 1) : null, 'ct', 'Preis jetzt'),
      bezug: wert(kwh(n.heute_bezug_wh), 'kWh', `${hw} bezogen`, { pfeil: '↓', pfeilFarbe: FARBE.nimmt }),
      eingespeist: wert(kwh(n.heute_eingespeist_wh), 'kWh', `${hw} eingespeist`, { pfeil: '↑', pfeilFarbe: FARBE.gibt }),
      ...(istObjekt(n.monat) ? netzMonat(n.monat, stand.t) : {}),
      l1: wert(istZahl(str[0]) ? zahl(str[0], 1) : null, 'A', 'L1'),
      l2: wert(istZahl(str[1]) ? zahl(str[1], 1) : null, 'A', 'L2'),
      l3: wert(istZahl(str[2]) ? zahl(str[2], 1) : null, 'A', 'L3'),
    },
    verlauf: v,
    // 3D-Szene (netz3d.mjs): Fluss wie das Wort unter der Zahl, Preisstufe aus dem Strompreis
    szene: { fluss: bezug ? 'bezug' : einsp ? 'einspeisung' : w === null ? null : 'ruht', preisstufe: netzPreisstufe(n) },
  };
}

const ZUSTAND_FARBE = { lädt: FARBE.gibt, angesteckt: '#fff', frei: '#8e8e8e', schläft: '#8e8e8e', wach: '#fff' };
const pille = (z) => (typeof z === 'string' && z !== '' ? { text: z, farbe: ZUSTAND_FARBE[z] || '#fff', puls: z === 'lädt' } : { text: STRICH, farbe: '#4a4a4a', puls: false });

function wallbox(stand, d) {
  // Leuchtring des Symbols im großen Ring (lädt | angesteckt | frei), wie in der Übersicht
  const r = { ...ring(stand, 'wall'), leuchtring: wallboxZustand(stand) };
  const liste = Array.isArray(d && d.wallbox) ? d.wallbox.filter(istObjekt) : [];
  const summe = liste.some((x) => istZahl(x.heute_wh)) ? liste.reduce((s, x) => s + (istZahl(x.heute_wh) ? x.heute_wh : 0), 0) : null;
  return {
    art: 'wallbox', titel: 'Wallbox', ring: r,
    werte: { haupt: wert(kw(r.w), 'kW', ''), heute: wert(kwh(summe), 'kWh', 'heute geladen') },
    punkte: liste.map((x) => ({
      name: String(x.name || ''),
      zustand: pille(x.zustand),
      werte: {
        leistung: wert(kw(x.w), 'kW', 'Leistung', { grau: x.zustand !== 'lädt' }),
        auto: wert(typeof x.auto === 'string' && x.auto !== '' ? x.auto : null, '', 'Auto'),
        modus: wert(typeof x.modus === 'string' && x.modus !== '' ? x.modus : null, '', 'Modus'),
        ladung: wert(kwh(x.ladung_wh), 'kWh', 'diese Ladung'),
        heute: wert(kwh(x.heute_wh), 'kWh', 'heute'),
      },
      // Lademodus und Ladeziel (nur mit quellen.evcc im Dienst): wallboxmodell.mjs
      steuerung: wallboxSteuerung(x),
      fuss: `diese Ladung ${kwh(x.ladung_wh) === null ? STRICH : `${kwh(x.ladung_wh)} kWh`} · heute ${kwh(x.heute_wh) === null ? STRICH : `${kwh(x.heute_wh)} kWh`}`,
    })),
  };
}

export const HAUS_FARBEN = { haus: '#fff', wp: FARBE.nimmt, warmwasser: '#a8742f', wallbox: '#7d7d7d' };
function haus(stand, d) {
  const r = ring(stand, 'haus');
  const h = (d && d.haus) || {};
  const ww = istZahl(h.warmwasser_w) ? h.warmwasser_w : null;
  const teile = [
    ['wp', 'Wärmepumpe', h.wp_w],
    ['warmwasser', 'Warmwasser', ww],
    ['wallbox', 'Wallbox', h.wallbox_w],
    ['haus', 'übriges Haus', h.uebrig_w],
  ].map(([id, name, w]) => ({ id, name, w: istZahl(w) ? Math.max(0, w) : null, farbe: HAUS_FARBEN[id] }));
  const bekannt = teile.filter((t) => t.w !== null);
  const gesamt = bekannt.length ? bekannt.reduce((s, t) => s + t.w, 0) : null;
  for (const t of teile) t.anteil = gesamt && t.w !== null ? t.w / gesamt : 0;
  const anteil = istZahl(h.sonne_anteil) ? h.sonne_anteil : null;
  return {
    art: 'haus', titel: 'Haus', ring: r,

    teile: teile.map((t) => ({ ...t, wert: wert(kw(t.w, 2), 'kW', t.name, { grau: t.w === null || t.w <= SCHWELLE_W }) })),
    sonne: anteil,
    werte: {
      haupt: wert(kw(h.w, 2), 'kW', ''),
      gesamt: wert(kw(gesamt, 2), 'kW', 'Verbrauch gesamt jetzt'),
      sonne: wert(anteil === null ? null : String(Math.round(anteil * 100)), '%', 'Eigenstrom'),
      heute: wert(kwh(h.heute_wh), 'kWh', `${heuteWort(h.seit, stand.t)} gesamt`),
    },
    // 3D-Szene (seite/haus3d.mjs): Stärke des Verbrauchs 0–1 und der Speicher wie sein Ring in der Übersicht; gehört nicht zur Form
    szene: { staerke: hausStaerke(h), speicher: HAUS_SPEICHER[ring(stand, 'akku').zustand] || null },
  };
}

// Stärke des Verbrauchs für die 3D-Szene: Verbrauch jetzt je 15 kW (drei MultiPlus-II zu 5 kVA), begrenzt auf 0–1; bis zur Schwelle,
// ab der die Übersicht „ruht“ zeigt (60 W), 0; ohne Wert null
export const HAUS_SPITZE_W = 15000;
export function hausStaerke(h) {
  const w = h && istZahl(h.w) ? h.w : null;
  if (w === null) return null;
  if (w <= SCHWELLE_W) return 0;
  return Math.max(0, Math.min(1, w / HAUS_SPITZE_W));
}
// Speicher-Ring der Übersicht → Zustand der Szene: „nimmt“ (orange) heißt entlädt, „gibt“ (grün) lädt; fehlt → null
export const HAUS_SPEICHER = Object.freeze({ nimmt: 'entlaedt', gibt: 'laedt', ruht: 'ruht' });

function auto(stand, d, name) {
  const autos = Array.isArray(stand.autos) ? stand.autos : [];
  const i = autos.findIndex((a) => a && a.name === name);
  if (i < 0) return null;
  const a = autos[i];
  const x = (d && d.autos && istObjekt(d.autos[name]) ? d.autos[name] : {});
  const soc = istZahl(a.soc) ? a.soc : null;
  const alt = a.alt === true && soc !== null;
  const laedt = !!a.laedt && soc !== null;
  let plan = null;
  if (istZahl(x.plan_start) && istZahl(x.plan_ende)) plan = `${uhr(x.plan_start, stand.t)} bis ${uhr(x.plan_ende, x.plan_start)}`;
  else if (istZahl(x.plan_ende)) plan = `bis ${uhr(x.plan_ende, stand.t)}`;
  else if (istZahl(x.plan_start)) plan = `ab ${uhr(x.plan_start, stand.t)}`;
  // ohne laufenden Plan am Ladepunkt: der nächste aktive Plan des Fahrzeugs aus evcc – erreicht oder mit Zeit und Ziel
  let planErreicht = false;
  if (!plan && istZahl(x.plan_bis) && istZahl(x.plan_ziel)) {
    planErreicht = soc !== null && soc >= x.plan_ziel;
    plan = planErreicht ? `${Math.round(x.plan_ziel)} % erreicht` : `bis ${uhr(x.plan_bis, stand.t)} · ${Math.round(x.plan_ziel)} %`;
  }
  const l = istObjekt(x.ladung) ? x.ladung : null;
  const angesteckt = x.angesteckt === true ? true : x.angesteckt === false ? false : null;
  return {
    art: 'auto', titel: name, nr: i, bild: String(a.bild || ''), seiten: SEITEN[a.bild] || 1.65,
    zustand: pille(x.zustand),
    alt, laedt, angesteckt,
    balken: { soc, ziel: istZahl(x.ziel) ? x.ziel : null, farbe: alt ? '#8e8e8e' : laedt ? FARBE.gibt : '#fff' },
    sonne: l && istZahl(l.sonne) ? Math.max(0, Math.min(1, l.sonne / 100)) : null,
    werte: {
      soc: wert(ganz(soc), '%', '', { grau: alt }),
      km: wert(ganz(a.km), 'km', 'Reichweite', { grau: alt }),
      leistung: wert(istZahl(x.leistung_w) ? zahl(x.leistung_w / 1000, 1) : null, 'kW', 'Ladeleistung', { grau: !laedt }),
      ziel: wert(ganz(x.ziel), '%', 'Ladeziel'),
      plan: wert(plan || (angesteckt === null ? null : 'kein Plan'), '', 'Ladeplan', { grau: !plan || planErreicht }),
      kmstand: wert(istZahl(x.km_stand) ? tausend(x.km_stand) : null, 'km', 'Kilometerstand'),
      stand: wert(uhr(x.stand_t, stand.t), '', 'letzter Stand', { grau: alt }),
      ladungWh: wert(l ? kwh(l.wh) : null, 'kWh', 'geladen'),
      ladungEur: wert(l && istZahl(l.eur) ? zahl(l.eur, 2) : null, '€', 'Kosten'),
      ladungSonne: wert(l ? ganz(l.sonne) : null, '%', 'Sonne'),
    },
    // Block „Diese Ladung“: angesteckt = Werte, nicht angesteckt = Hinweis, unbekannt = Striche
    ladungText: angesteckt === false ? 'nicht angesteckt' : null,
  };
}

// ---------- Überschrift und Marken eines Verlaufs
// Die Überschrift steht in einer eigenen Zeile (Oberkante y, Höhe h) über dem Zeichenfeld; darunter bleibt luft frei.
// Marken (höchster, tiefster Wert) beginnen frühestens bei oben und berühren die Überschrift deshalb nie.
export const VERLAUF_KOPF = Object.freeze({ y: 104, h: 24, luft: 10, oben: 138 });
// Fläche, in der Marken stehen dürfen (Bühnenmaße): seitlich knapp über das Zeichenfeld, oben genau unter der Überschrift
// (nicht mehr nach der Lage des Zeichenfelds: liegt es tiefer, bleibt oben trotzdem der Platz bis zur Überschrift)
export function markenRahmen({ X, Y, W, H, unten = 0 }) {
  return { x0: X - 4, x1: X + W + 18, y0: VERLAUF_KOPF.oben, y1: Y + H + unten + 44 };
}
// Platz für eine Marke der Größe w × hh am Punkt (px, py): über der Kurve (Liste von [x, y]), nicht auf belegten Kästen
// (Zeitmarken unten) und innerhalb des Rahmens; nimmt den Platz, der dem Punkt am nächsten liegt. Ohne Platz (selten, etwa zwei
// Marken dicht beisammen): ganz oben im Rahmen, also immer unter der Überschrift. Ergebnis {box, notfall}.
export function markenPlatz({ w, hh, px, py, kurve, belegt, rahmen }) {
  const RAND = 12;
  let wahl = null; let best = Infinity;
  for (let x0 = px - w - 160; x0 <= px + 160; x0 += 8) {
    const x1 = x0 + w;
    if (x0 < rahmen.x0 || x1 > rahmen.x1) continue;
    // höchster Punkt der Kurve unter dem Kasten (mit Rand)
    let oben = Infinity;
    for (const [x, y] of kurve) if (x >= x0 - RAND && x <= x1 + RAND && y < oben) oben = y;
    const y0 = Math.min(oben - RAND - hh, py - 18 - hh);
    if (y0 < rahmen.y0) continue;
    const box = { x0, x1, y0, y1: y0 + hh };
    if (belegt.some((q) => q.x0 < box.x1 && q.x1 > box.x0 && q.y0 < box.y1 && q.y1 > box.y0)) continue;
    const d = Math.hypot((x0 + x1) / 2 - px, box.y1 - py);
    if (d < best) { best = d; wahl = box; }
  }
  if (wahl) return { box: wahl, notfall: false };
  // kein Platz über der Kurve: oben im Rahmen (unter der Überschrift), möglichst nah am Punkt und nicht auf einer anderen Marke
  best = Infinity;
  for (let x0 = rahmen.x0; x0 + w <= rahmen.x1; x0 += 8) {
    const box = { x0, x1: x0 + w, y0: rahmen.y0, y1: rahmen.y0 + hh };
    if (belegt.some((q) => q.x0 < box.x1 && q.x1 > box.x0 && q.y0 < box.y1 && q.y1 > box.y0)) continue;
    const d = Math.abs((x0 + w / 2) - px);
    if (d < best) { best = d; wahl = box; }
  }
  if (!wahl) { const x0 = Math.max(rahmen.x0, Math.min(rahmen.x1 - w, px - w / 2)); wahl = { x0, x1: x0 + w, y0: rahmen.y0, y1: rahmen.y0 + hh }; }
  return { box: wahl, notfall: true };
}

// ---------- Wetter
// Achse der Temperatur: Schritt aus 1-2-5, höchstens fünf Abschnitte, unten bis unter den tiefsten Wert, oben Luft
// (45 % der Spanne) über dem höchsten, damit die Beschriftung über der Kurve Platz hat
export function achseTemp(tief, hoch) {
  const g = (x) => Math.max(-TEMP_GRENZE, Math.min(TEMP_GRENZE, x)); // außerhalb ±60 °C: an den Rand
  const t = istZahl(tief) ? g(tief) : 0;
  const o = istZahl(hoch) ? Math.max(g(hoch), t) : t;
  const spanne = Math.max(o - t, 2);
  for (const s of [1, 2, 5, 10, 20]) {
    const ymin = Math.floor(t / s - 1e-9) * s;
    const ymax = Math.ceil((o + 0.45 * spanne) / s + 1e-9) * s;
    if ((ymax - ymin) / s <= 5) return { ymin, ymax, schritt: s };
  }
  return { ymin: Math.floor(t / 20) * 20, ymax: Math.ceil((o + 0.45 * spanne) / 20) * 20, schritt: 20 };
}

// Marken der Tage: Mitternacht als Linie ohne Text, der Wochentag mittig im sichtbaren Teil des Tages (ab 4 Stunden)
export function tagMarken(t, hMax) {
  if (!istZahl(t) || !istZahl(hMax)) return [];
  const aus = [];
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const h = (ms) => Math.round(((ms - t) / 3600e3) * 1000) / 1000;
  for (let beginn = d.getTime(), n = 0; h(beginn) < hMax && n < MAX_SCHRITTE; n++) {
    const morgen = new Date(beginn);
    morgen.setDate(morgen.getDate() + 1);
    const ende = morgen.getTime();
    const von = Math.max(0, h(beginn));
    const bis = Math.min(hMax, h(ende));
    if (h(beginn) > 0) aus.push([h(beginn), '', true]);
    if (bis - von >= 4) aus.push([Math.round(((von + bis) / 2) * 1000) / 1000, TAG[new Date(beginn).getDay()], false]);
    beginn = ende;
  }
  return aus.sort((a, b) => a[0] - b[0]);
}

// Ganze Grad ohne „-0“
const ganzGrad = (x) => { if (!istZahl(x)) return null; const r = Math.round(x); return String(r === 0 ? 0 : r); };

export const WETTER = { blau: '#4a90d9', schnee: '#fff', sonne: '#e8c53a', ring: '#3a3a3a' };
export const REGEN_MIN_MM = 2; // Höhe der Balken: 0 bis mindestens 2 mm, sonst bis zum größten Wert
// Deckkraft eines Balkens nach der Wahrscheinlichkeit (ohne Angabe 0,6)
const deckkraft = (p) => (istZahl(p) ? 0.25 + 0.75 * Math.max(0, Math.min(100, p)) / 100 : 0.6);

// Niederschlag je Stunde als Balken: [von h, bis h, mm, %, Schnee] → {von, bis, mm, p, anteil, deckkraft, farbe}
function regenBalken(regen) {
  if (!Array.isArray(regen) || !regen.length) return null;
  const liste = [];
  let hoch = 0;
  for (const r of regen.slice(0, 10 * 24)) {
    if (!Array.isArray(r) || !istZahl(r[0]) || !istZahl(r[1]) || r[1] <= r[0]) continue;
    const mm = istZahl(r[2]) && r[2] > 0 ? r[2] : 0;
    if (mm > hoch) hoch = mm; // Schleife statt Math.max(...)
    liste.push({ von: r[0], bis: r[1], mm, p: istZahl(r[3]) ? r[3] : null, schnee: r[4] === true });
  }
  if (!liste.length) return null;
  const ymax = Math.max(REGEN_MIN_MM, hoch);
  for (const b of liste) {
    b.anteil = Math.round((b.mm / ymax) * 1000) / 1000;
    b.deckkraft = deckkraft(b.p);
    b.farbe = b.schnee ? WETTER.schnee : WETTER.blau;
  }
  return { liste, ymax, leer: hoch === 0, text: 'kein Niederschlag erwartet' };
}

function wetter(stand, d) {
  const x = (d && istObjekt(d.wetter) ? d.wetter : {});
  const alt = x.alt === true;
  const o = { grau: alt };
  const dienst = x.quelle === 'wetterdienst';
  const kopf = wetterKopf({ temp: x.temp, wolken: x.wolken, tag: x.tag, alt, code: x.code });
  const punkte = Array.isArray(x.verlauf) && x.verlauf.length > 1 ? x.verlauf : null;
  const farbig = !(dienst && x.vorhersage_alt === true);
  let v = null;
  if (punkte) {
    const { iH, iT } = extreme(punkte); // Schleife statt Math.min(...): kein RangeError bei langen Listen
    const { ymin, ymax, schritt } = achseTemp(punkte[iT][1], punkte[iH][1]);
    const hMax = punkte[punkte.length - 1][0];
    // höchste in der Farbe ihres Werts, tiefste blau (grau, wenn die Vorhersage alt ist)
    const b = (i, art, farbe) => ({ i, zahl: zahl(punkte[i][1], 1), einheit: '°', name: `${art} · ${uhr(stand.t + punkte[i][0] * 3600e3, stand.t)}`, farbe: farbig ? farbe : null });
    const balken = dienst ? regenBalken(x.regen) : null;
    const tage = Math.max(1, Math.round(hMax / 24));
    v = {
      titel: `${balken ? 'Temperatur und Niederschlag' : 'Temperatur'} · nächste ${tage} Tage`, punkte, hMax, ymin, ymax, schritt, achse: (y) => `${y}°`, stufen: false,
      marken: tagMarken(stand.t, hMax),
      beschriftungen: iH === iT ? [b(iH, 'höchste', tempFarbe(punkte[iH][1]))]
        : [b(iH, 'höchste', tempFarbe(punkte[iH][1])), b(iT, 'tiefste', WETTER.blau)],
      farbig, balken,
    };
  }
  // je Tag nur zusammen mit dem Verlauf (ohne Vorhersage: ruhige Fassung)
  const tage = v && Array.isArray(x.tage) ? x.tage.filter(istObjekt).slice(0, 7).map((t, i) => {
    const art = dienst ? wmo(t.code) : null;
    const mm = istZahl(t.mm) ? t.mm : null;
    const regen = !dienst ? null : mm === null ? { text: STRICH, farbe: '#8e8e8e' }
      : mm >= 0.05 ? { text: `${zahl(mm, 1)} mm${istZahl(t.p) ? ` · ${Math.round(t.p)} %` : ''}`, farbe: farbig ? WETTER.blau : '#8e8e8e' }
        : { text: 'trocken', farbe: '#8e8e8e' };
    return {
      name: istZahl(t.beginn) ? TAG_LANG[new Date(t.beginn).getDay()] : STRICH,
      zusatz: i === 0 ? 'heute' : i === 1 ? 'morgen' : '',
      art: art ? art.art : null,
      farbeMax: farbig && istZahl(t.max_c) ? tempFarbe(t.max_c) : '#fff',
      farbeMin: farbig && istZahl(t.min_c) ? WETTER.blau : '#8e8e8e',
      sonneFarbe: istZahl(t.sonne_wh) ? WETTER.sonne : '#8e8e8e',
      regen,
      werte: {
        max: wert(ganzGrad(t.max_c), '°', ''),
        min: wert(ganzGrad(t.min_c), '°', ''),
        sonne: wert(kwh(t.sonne_wh), 'kWh', ''),
      },
    };
  }) : [];
  const rh = istObjekt(x.regen_heute) ? x.regen_heute : null;
  // Tag oder Nacht wie im Kopf (gleiche Quelle), sonst aus detail.wetter
  const himmel = { art: kopf ? kopf.art : null, tag: istObjekt(stand.wetter) && typeof stand.wetter.tag === 'boolean' ? stand.wetter.tag : x.tag !== false };
  return {
    art: 'wetter', titel: 'Wetter', alt, dienst,
    // Wort im Ring: bei Bedarf zwei Zeilen oder kleiner (die Gruppe rückt dann hoch)
    wortRing: ringWort(v ? 'wetter' : 'wetterGross', kopf ? kopf.wort : ''),
    himmel,
    // Himmel in 3D (wetter3dmodell.mjs): Lage und Tag/Nacht wie das Symbol, dazu Bewölkung (%) und Wind (m/s) für Zahl der Wolken und
    // ihren Zug; nicht in der Form (neue Werte ändern nur die Szene, Lage und Tag/Nacht stehen schon über himmel darin)
    szene: { art: himmel.art, tag: himmel.tag, wolken: istZahl(x.wolken) ? x.wolken : null, wind: istZahl(x.wind) ? x.wind : null, alt },
    // Rand des Rings in der Farbe der aktuellen Temperatur (ohne Wert oder alt ruhiges Grau)
    ringFarbe: !alt && istZahl(x.temp) ? tempFarbe(x.temp) : WETTER.ring,
    werte: {
      haupt: wert(grad(x.temp), '°', kopf ? kopf.wort : '', o),
      rh: wert(ganz(x.rh), '%', 'Luftfeuchte', o),
      wind: wert(istZahl(x.wind) ? zahl(x.wind, 1) : null, 'm/s', 'Wind', o),
      taupunkt: wert(grad(x.taupunkt), '°', 'Taupunkt', o),
      wolken: wert(ganz(x.wolken), '%', 'Bewölkung', o),
      regen: wert(rh && istZahl(rh.mm) ? zahl(rh.mm, 1) : null, 'mm', rh && istZahl(rh.p) ? `Regen heute · ${Math.round(rh.p)} %` : 'Regen heute', { grau: x.vorhersage_alt === true }),
    },
    verlauf: v,
    tage,
  };
}

// ---------- Optimizer
export const AUTO_FARBEN = ['#9cc8ff', '#d9b8ff', '#ffd59a', '#b5f0d0'];
const GUENSTIG_ANTEIL = 0.2; // wie die Übersicht (src/plan.js): unteres Fünftel der Spanne, mindestens 2 ct unter dem teuersten
const GUENSTIG_ABSTAND_CT = 2;
const NACHT_W = 10;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;
// zusammenhängende Bereiche [von, bis] zusammenfassen
function fasse(liste) {
  const aus = [];
  for (const [v, b] of liste) { const l = aus[aus.length - 1]; if (l && v <= l[1] + 1e-6) l[1] = Math.max(l[1], b); else aus.push([v, b]); }
  return aus;
}
// Linie je Schritt: Mitte des Schritts, dazu Anfang und Ende der Achse (Wert des ersten bzw. letzten Schritts)
function mitten(h, d, werte, f = (x) => x) {
  const p = [];
  for (let i = 0; i < h.length; i++) if (istZahl(werte[i])) p.push([r3(h[i] + d[i] / 2), r2(f(werte[i]))]);
  if (!p.length) return [];
  return [[r3(h[0]), p[0][1]], ...p, [r3(h[h.length - 1] + d[d.length - 1]), p[p.length - 1][1]]];
}
// Stand je Schrittbeginn (Ladestand), dazu das Ende
function anfaenge(h, d, werte) {
  const p = [];
  for (let i = 0; i < h.length; i++) if (istZahl(werte[i])) p.push([r3(h[i]), werte[i]]);
  if (p.length) p.push([r3(h[h.length - 1] + d[d.length - 1]), p[p.length - 1][1]]);
  return p;
}
const einRund = (x) => { for (const s of [1, 2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50]) if (x <= s) return s; return Math.ceil(x / 50) * 50; };

function optimizer(stand, d) {
  const o = d && istObjekt(d.optimizer) ? d.optimizer : null;
  const r = o && istObjekt(o.reihen) ? o.reihen : null;
  const gueltig = !!o && o.gueltig === true && !!r && Array.isArray(r.h) && r.h.length > 0 && ['d', 'pv', 'verbrauch', 'bezug', 'einspeisung', 'preis_ct', 'akku_pct']
    .every((k) => Array.isArray(r[k]) && r[k].length === r.h.length);
  const m = { art: 'optimizer', titel: 'Optimizer', gueltig, grund: null, schaubild: null, naechstes: [], zeile: '', werte: {} };
  // Autarkie aus dem Verlauf von evcc (auch ohne Plan): heute groß mit Ringbogen, Monat, Jahr, erwartet laut Plan; Netz diesen Monat
  const au = o && istObjekt(o.autarkie) ? o.autarkie : {};
  const anteil = (x) => (istZahl(x) && x >= 0 && x <= 1 ? x : null);
  const pz = (x) => (anteil(x) === null ? null : String(Math.round(x * 100)));
  const nm = o && istObjekt(o.netz_monat) ? o.netz_monat : {};
  m.autarkie = {
    anteil: anteil(au.heute),
    netz: istZahl(nm.bezug_kwh) ? `Netz diesen Monat ${Math.round(nm.bezug_kwh)} kWh${istZahl(nm.kosten_eur) ? ` · ${zahl(nm.kosten_eur, 2)} €` : ''}` : null,
  };
  const autarkieWerte = {
    autarkieHeute: wert(pz(au.heute), '%', 'Autarkie heute'),
    autarkieMonat: wert(pz(au.monat), '%', 'Monat'),
    autarkieJahr: wert(pz(au.jahr), '%', 'Jahr'),
    autarkiePlan: wert(pz(au.plan), '%', 'erwartet laut Plan'),
  };
  m.werte = { ...autarkieWerte };
  if (!gueltig) {
    m.grund = o && typeof o.grund === 'string' && o.grund !== '' ? o.grund : 'evcc meldet kein Ergebnis';
    return m;
  }
  const { h, d: dd } = r;
  const n = h.length;
  const hMax = istZahl(o.ende_h) ? o.ende_h : r3(h[n - 1] + dd[n - 1]);
  const pv = mitten(h, dd, r.pv, (w) => w / 1000);
  const last = mitten(h, dd, r.verbrauch, (w) => w / 1000);
  const netzSchritte = h.map((x, i) => ({ von: r3(x), bis: r3(x + dd[i]), bezug: istZahl(r.bezug[i]) ? r2(r.bezug[i] / 1000) : 0, einspeisung: istZahl(r.einspeisung[i]) ? r2(r.einspeisung[i] / 1000) : 0 }));
  const preis = [];
  let pMin = Infinity; let pMax = -Infinity;
  h.forEach((x, i) => { const c = r.preis_ct[i]; if (!istZahl(c)) return; preis.push([r3(x), r3(x + dd[i]), c]); if (c < pMin) pMin = c; if (c > pMax) pMax = c; });
  let guenstig = [];
  if (preis.length && pMax - pMin >= GUENSTIG_ABSTAND_CT) {
    const grenze = pMin + GUENSTIG_ANTEIL * (pMax - pMin);
    guenstig = fasse(preis.filter((p) => p[2] <= grenze + 1e-9 && p[2] <= pMax - GUENSTIG_ABSTAND_CT + 1e-9).map((p) => [p[0], p[1]]));
  }
  const nacht = fasse(h.map((x, i) => (istZahl(r.pv[i]) && r.pv[i] <= NACHT_W ? [r3(x), r3(x + dd[i])] : null)).filter(Boolean));
  const autos = (Array.isArray(o.autos) ? o.autos : []).filter((a) => istObjekt(a) && Array.isArray(a.soc_pct)).slice(0, AUTO_FARBEN.length)
    .map((a, i) => ({ name: String(a.name || 'Auto'), farbe: AUTO_FARBEN[i], punkte: anfaenge(h, dd, a.soc_pct.slice(0, n)) }))
    .filter((a) => a.punkte.length > 1);
  m.schaubild = {
    hMax, pv, last, akku: anfaenge(h, dd, r.akku_pct), autos, netz: netzSchritte, preis, guenstig, nacht,
    kwMax: achse(Math.max(hoechster(pv, (p) => p[1]), hoechster(last, (p) => p[1]), 0), { min: 1, schritte: [1, 2, 5, 10, 20] }).ymax,
    netzMax: einRund(Math.max(1, hoechster(netzSchritte, (x) => Math.max(x.bezug, x.einspeisung)))),
    preisMin: preis.length ? pMin : null, preisMax: preis.length ? pMax : null,
    marken: marken(stand.t, hMax),
  };
  const k = istObjekt(o.kennzahlen) ? o.kennzahlen : {};
  const eur = (x) => (istZahl(x) ? ` · ${zahl(x, 2)} €` : '');
  const kwh1 = (x) => (istZahl(x) ? zahl(x, 1) : null);
  const tief = o.akku && istObjekt(o.akku.tief) && istZahl(o.akku.tief.pct) ? o.akku.tief : null;
  m.werte = {
    ...autarkieWerte,
    pv: wert(kwh1(k.pv_kwh), 'kWh', 'PV erwartet'),
    verbrauch: wert(kwh1(k.verbrauch_kwh), 'kWh', 'Verbrauch erwartet'),
    bezug: wert(kwh1(k.bezug_kwh), 'kWh', `Netzbezug${eur(k.kosten_eur)}`, { pfeil: '↓', pfeilFarbe: FARBE.nimmt }),
    einspeisung: wert(kwh1(k.einspeisung_kwh), 'kWh', `Einspeisung${eur(k.erloes_eur)}`, { pfeil: '↑', pfeilFarbe: FARBE.gibt }),
    akkuTief: wert(tief ? String(Math.round(tief.pct)) : null, '%', tief ? `Akku tiefster · ${uhr(stand.t + tief.h * 3600e3, stand.t)}` : 'Akku tiefster'),
  };
  m.naechstes = (Array.isArray(o.ereignisse) ? o.ereignisse : []).filter((e) => istObjekt(e) && typeof e.zeit === 'string' && typeof e.satz === 'string')
    .slice(0, 5).map((e) => ({ zeit: e.zeit, satz: e.satz }));
  const st = istObjekt(o.strategie) ? [o.strategie.laden, o.strategie.entladen].filter((x) => typeof x === 'string' && x !== '') : [];
  m.zeile = [istZahl(o.berechnet) ? `berechnet ${uhr(o.berechnet, stand.t)}` : null, ...st].filter(Boolean).join(' · ');
  return m;
}

// Tippfläche des Wetters im Kopf aus dessen Umriss (Bühnenmaß): so breit wie Symbol, Temperatur und Wort zusammen
// (mit Rand), so hoch wie der Kopf (84 px); ohne Wetter im Kopf null
export function tippflaeche(r) {
  if (!r || !istZahl(r.x) || !istZahl(r.width) || r.width <= 0) return null;
  return { x0: r.x - 12, x1: r.x + r.width + 12, y0: 0, y1: 84 };
}

// Modell einer Ansicht; null, wenn es sie nicht gibt (unbekanntes Auto, unbekannte Art)
export function baueDetail(stand, art, arg) {
  const s = stand || {};
  const d = istObjekt(s.detail) ? s.detail : null;
  let m = null;
  if (art === 'speicher') m = speicher(s, d);
  else if (art === 'wp') m = wp(s, d);
  else if (art === 'pv') m = pv(s, d);
  else if (art === 'netz') m = netz(s, d);
  else if (art === 'wallbox') m = wallbox(s, d);
  else if (art === 'haus') m = haus(s, d);
  else if (art === 'auto') m = auto(s, d, arg);
  else if (art === 'wetter') m = wetter(s, d);
  else if (art === 'optimizer') m = optimizer(s, d);
  if (!m) return null;
  const meldungen = Array.isArray(s.meldungen) ? s.meldungen : [];
  m.meldung = typeof meldungen[0] === 'string' ? meldungen[0] : '';
  return m;
}

// Form einer Ansicht: ändert sie sich, wird die Ansicht ohne Bewegung neu gebaut; sonst wechseln nur die Texte
export function form(m) {
  if (!m) return '';
  const v = m.verlauf ? { p: m.verlauf.punkte.map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]), y: m.verlauf.ymax, y0: m.verlauf.ymin || 0,
    b: m.verlauf.beschriftungen.map((b) => [b.i, b.name]) } : null;
  return JSON.stringify({
    a: m.art, r: m.ring ? [m.ring.zustand, m.ring.richtung] : null, b: m.bogen ? [Math.round(m.bogen.anteil * 100), m.bogen.farbe] : null, v,
    z: m.zustand ? m.zustand.text : null, ba: m.balken || null, s: m.sonne === undefined ? null : m.sonne === null ? null : Math.round(m.sonne * 100),
    p: m.punkte ? m.punkte.map((x) => [x.name, x.zustand.text, x.steuerung ? [x.steuerung.modi.join(), x.steuerung.gesperrt, x.steuerung.ziel !== null] : null]) : null, t: m.teile ? m.teile.map((x) => Math.round(x.anteil * 100)) : null,
    f: [m.felder ? m.felder.join() : null, m.art === 'netz' ? m.werte.monatKosten !== undefined : null, m.stromFliesst, m.waermeFliesst, m.betriebsart, m.ladungText, m.angesteckt, m.alt === true, m.dienst === true, m.ring ? m.ring.leuchtring : null],
    zl: m.zellen === true, wr: m.wortRing ? [m.wortRing.zeilen.length, m.wortRing.schriftPx, m.wortRing.hoch] : null, h: m.himmel ? [m.himmel.art, m.himmel.tag] : null, tg: m.tage ? m.tage.map((t) => [t.name, t.art, t.regen ? t.regen.text : null]) : null,
    og: m.art === 'optimizer' ? [m.gueltig, m.grund, m.autarkie.anteil === null ? null : Math.round(m.autarkie.anteil * 100), m.autarkie.netz !== null, m.schaubild ? [m.schaubild.hMax, m.schaubild.pv.length, m.schaubild.autos.map((a) => a.name), m.schaubild.guenstig, m.schaubild.nacht] : null, m.naechstes.map((x) => x.zeit + x.satz)] : null,
    wp: m.art === 'wp' ? [m.zustand, m.bild, m.bewegt, m.satz.wort, m.satz.farbe, m.pille ? [m.pille.text, m.pille.farbe] : null, m.heizstab.an] : null,
    vb: m.verlauf && m.verlauf.balken ? m.verlauf.balken.liste.map((b) => [b.von, b.mm, b.p, b.schnee]) : null, vf: m.verlauf ? m.verlauf.farbig === true : null,
  });
}

// ?zeige=<art>[,<art>…]: speicher | akku | wp | pv | pv:felder | pv:verlauf | netz | wallbox | wall | haus | wetter | optimizer | schalten | auto:<Name>
// Bühne 1280 × 800 in die sichtbare Fläche einpassen. Die Quellen (window.innerWidth, visualViewport, 100vw-Messlatte,
// clientWidth) können sich im WebView von Fully widersprechen (am Tablet meldete eine davon 1280 statt 768, die Seite war
// nur zu einem Teil zu sehen): es gilt je Richtung die kleinste brauchbare Angabe, ohne Angabe die Entwurfsgröße.
export function fenstermass(breiten, hoehen) {
  const klein = (l, vorgabe) => {
    const g = (Array.isArray(l) ? l : []).filter((x) => typeof x === 'number' && Number.isFinite(x) && x >= 1);
    return g.length ? Math.min(...g) : vorgabe;
  };
  const b = klein(breiten, 1280);
  const h = klein(hoehen, 800);
  const k = Math.min(b / 1280, h / 800);
  return { k, x: (b - 1280 * k) / 2, y: (h - 800 * k) / 2, b, h };
}

export function wunsch(text) {
  if (typeof text !== 'string' || text === '') return [];
  return text.split(',').map((z) => {
    const t = z.trim();
    if (t === 'akku') return { art: 'speicher' };
    if (t === 'wall') return { art: 'wallbox' };
    if (t === 'schalten') return { art: 'schalten' }; // neunte Ansicht (Modell in schaltmodell.mjs)
    if (t === 'raeume') return { art: t }; // Ansicht „Räume“ (raeumemodell.mjs)
    // Kalender (kalendermodell.mjs): aus der Datumsfläche; „:tonnen“ aus den Tonnen im Kopf, „:weiter“ gleich mit dem nächsten
    // Monat; „abfall“ (die frühere Ansicht) öffnet ihn aus den Tonnen
    if (t === 'kalender' || t === 'kalender:datum') return { art: 'kalender', arg: 'datum' };
    if (t === 'kalender:tonnen' || t === 'abfall') return { art: 'kalender', arg: 'tonnen' };
    if (t === 'kalender:weiter') return { art: 'kalender', arg: 'weiter' };
    if (t.startsWith('auto:') && t.length > 5) return { art: 'auto', arg: t.slice(5) };
    if (t === 'pv:felder' || t === 'pv:verlauf') return { art: 'pv', arg: t.slice(3) }; // Seite der Ansicht „PV“
    return ARTEN.includes(t) && t !== 'auto' ? { art: t } : null;
  }).filter(Boolean);
}
