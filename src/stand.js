'use strict';
// Stand für die Seite: fügt die letzten guten Antworten der drei Quellen zusammen.
// Reine Funktion, kein Abruf. Veraltete Quellen liefern keine Werte (null) und eine Meldung.

const evcc = require('./quellen/evcc.js');
const plan = require('./plan.js');
const teslable = require('./quellen/teslable.js');
const wpapp = require('./quellen/wpapp.js');
const wetterdienst = require('./quellen/wetterdienst.js');
const detail = require('./detail.js');
const klingelQuelle = require('./quellen/klingel.js');
const schalten = require('./schalten.js');
const raeume = require('./raeume.js');
const abfall = require('./quellen/abfall.js');
const geraeteQuelle = require('./quellen/geraete.js');
const pvfelder = require('./quellen/pvfelder.js');

const GRENZE_MS = { evcc: 30000, wpapp: 120000, teslable: 300000 };
const NAMEN = { evcc: 'evcc', wpapp: 'WP-App', teslable: 'TeslaBtle' };
const FRISCH_AUTO_MS = 1800000; // so alt darf der Stand eines Autos höchstens sein, um als aktuell zu gelten
const ZUKUNFT_AUTO_MS = 60000; // weiter in der Zukunft: Uhr stimmt nicht, der Stand gilt als alt
const TAG_VON_H = 7; // ohne Solarprognose gilt 7 bis 18 Uhr (Ortszeit) als Tag
const TAG_BIS_H = 18;

const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const rund = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x) : null);
const zwei = (n) => String(n).padStart(2, '0');

function istFrisch(zeit, jetzt, grenze) {
  return typeof zeit === 'number' && Number.isFinite(zeit) && jetzt - zeit <= grenze;
}

function meldungQuelle(quelle, zeit, jetzt) {
  if (typeof zeit !== 'number' || !Number.isFinite(zeit)) return `${NAMEN[quelle]} antwortet nicht`;
  const d = new Date(zeit);
  const h = new Date(jetzt);
  const gleicherTag = d.getFullYear() === h.getFullYear() && d.getMonth() === h.getMonth() && d.getDate() === h.getDate();
  return `${NAMEN[quelle]} antwortet nicht seit ${gleicherTag ? '' : WOCHENTAGE[d.getDay()] + ' '}${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

// Tag oder Nacht: Solarprognose von evcc im laufenden Zeitfenster über 0 W; ohne Prognose für jetzt die Uhr
function istTag(antwortEvcc, jetzt) {
  const a = antwortEvcc && typeof antwortEvcc === 'object' ? (antwortEvcc.result || antwortEvcc) : null;
  const reihe = a && a.forecast && a.forecast.solar && Array.isArray(a.forecast.solar.timeseries) ? a.forecast.solar.timeseries : [];
  const punkte = reihe.filter((p) => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
    .map((p) => [Number(p[0]) * 1000, Number(p[1])]).sort((x, y) => x[0] - y[0]);
  for (let i = 0; i < punkte.length; i++) {
    const von = punkte[i][0];
    const bis = i + 1 < punkte.length ? punkte[i + 1][0] : (i > 0 ? von + (von - punkte[i - 1][0]) : von);
    if (von <= jetzt && jetzt < bis) return punkte[i][1] > 0;
  }
  const h = new Date(jetzt).getHours();
  return h >= TAG_VON_H && h < TAG_BIS_H;
}

// zaehler (optional): Tageszähler; jeder Lauf zählt Leistung × Zeit und liefert die Werte für „heute“ in detail
// Ein Fehler in den Detailwerten darf /api/stand nie stören: dann ein Block gleicher Form mit lauter null
function baueDetail(eingabe) {
  try { return detail.baue(eingabe); } catch { return detail.leer({ autos: eingabe.autos, E: eingabe.E }); }
}

// Werte eines Zeitraums aus dem Verlauf von evcc (Form von quellen/evccverlauf.lese); sonst null
const ZAHLEN_VERLAUF = ['erzeugt', 'verbraucht', 'bezug', 'eingespeist', 'akku_geladen', 'akku_entladen', 'eigenverbrauch', 'autarkie', 'netzkosten', 'erloes'];
function verlaufWerte(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = {};
  for (const k of ZAHLEN_VERLAUF) o[k] = typeof x[k] === 'number' && Number.isFinite(x[k]) && x[k] >= 0 ? x[k] : null;
  if (o.autarkie !== null && o.autarkie > 1) o.autarkie = null;
  return o.verbraucht === null && o.erzeugt === null ? null : o;
}

// Ansicht „Räume“ (detail.raeume): eigener Teil, ein Fehler darin lässt den übrigen Stand unberührt
function mitRaeume(d, eingabe) {
  let liste;
  try { liste = raeume.baue(eingabe); } catch { liste = []; }
  return { ...d, raeume: liste };
}

// PV nach Modulfeldern (detail.pv.felder): eigener Teil wie „Räume“; ohne pv_felder null, ein Fehler darin lässt den übrigen Stand unberührt
function mitPvFelder(d, { E, roh, heute, jetzt }) {
  let felder = null;
  try { felder = E && E.pv_felder ? pvfelder.stand(E.pv_felder, roh, heute, jetzt) : null; } catch { felder = null; }
  return { ...d, pv: { ...d.pv, felder } };
}

// Türklingel (detail.klingel): nur mit klingel in der Konfiguration {seit, bis, video}; nie Zugang, Token oder Adresse
function mitKlingel(d, { E, roh, jetzt }) {
  if (!E || !E.klingel) return d;
  let k = null;
  try { k = klingelQuelle.stand(roh, jetzt); } catch { k = null; }
  return { ...d, klingel: k || { seit: null, bis: null, video: false } };
}

function verbrauch(ringe) {
  const t = [ringe.haus.w, ringe.wp.w, ringe.wall.w].filter((x) => typeof x === 'number');
  return t.length ? t.reduce((s, x) => s + Math.max(0, x), 0) : null;
}

function baue({ roh, zeiten, jetzt, E, zaehler }) {
  const r = roh || {};
  const z = zeiten || {};
  const meldungen = [];

  const frischEvcc = istFrisch(z.evcc, jetzt, GRENZE_MS.evcc);
  const frischWp = istFrisch(z.wpapp, jetzt, GRENZE_MS.wpapp);
  const frischTb = istFrisch(z.teslable, jetzt, GRENZE_MS.teslable);
  const ev = frischEvcc ? evcc.lese(r.evcc, E) : null;
  const wpLesen = frischWp ? wpapp.lese(r.wpapp, E, jetzt) : null;
  const tb = frischTb ? teslable.lese(r.teslable, E) : null;
  const quellen = [['evcc', frischEvcc, ev], ['wpapp', frischWp, wpLesen], ['teslable', frischTb, tb]];
  for (const [q, frisch, gelesen] of quellen) {
    if (!frisch) meldungen.push(meldungQuelle(q, z[q], jetzt));
    else if (!gelesen) meldungen.push(`${NAMEN[q]} liefert keine lesbaren Werte`);
  }
  if (ev) meldungen.push(...ev.meldungen);

  const autosE = Array.isArray(E && E.autos) ? E.autos : [];

  // Temperaturen: nur die Räume (die Außentemperatur steht im Wetter), immer die volle Liste, ohne Werte mit c null und alt true
  let temperaturen = wpLesen ? wpLesen.temperaturen : null;
  if (!temperaturen) {
    temperaturen = [];
    for (const id of Object.keys((E && E.raeume) || {})) temperaturen.push({ name: E.raeume[id], c: null, alt: true, eis: false });
  }

  // Autos: Rangfolge TeslaBtle (frisch), evcc (angesteckt), TeslaBtle (alt), nichts.
  // autoZeiten: Zeitpunkt des gezeigten Standes je Auto (für die Detailansicht)
  const autoZeiten = [];
  const autos = autosE.map((a) => {
    const name = norm(a.name);
    const lpAuto = ev ? ev.ladepunkte.find((l) => l.auto && norm(l.fahrzeug) === name && name !== '') : null;
    const laedt = !!(lpAuto && lpAuto.laedt);
    const eintrag = (soc, km, alt, standT) => ({ name: a.name, bild: a.bild, soc: rund(soc), km: rund(km), laedt, alt, stand_t: standT });
    const b = tb && tb[a.name] && tb[a.name].soc !== null && tb[a.name].soc !== undefined ? tb[a.name] : null;
    // 1. frischer Stand von TeslaBtle
    if (b && typeof b.t === 'number' && jetzt - b.t <= FRISCH_AUTO_MS && b.t - jetzt <= ZUKUNFT_AUTO_MS) {
      autoZeiten.push(b.t);
      return eintrag(b.soc, b.km, false, null);
    }
    // 2. evcc, wenn das Auto angesteckt ist
    if (lpAuto && lpAuto.verbunden && lpAuto.soc !== null && !(lpAuto.soc === 0 && lpAuto.km === 0)) {
      autoZeiten.push(z.evcc);
      return eintrag(lpAuto.soc, lpAuto.km, false, null);
    }
    // 3. alter Stand von TeslaBtle, als alt gekennzeichnet
    if (b) {
      autoZeiten.push(typeof b.t === 'number' ? b.t : null);
      return eintrag(b.soc, b.km, true, typeof b.t === 'number' ? b.t : null);
    }
    // 4. nichts
    autoZeiten.push(null);
    meldungen.push(`${a.name}: keine Werte`);
    return eintrag(null, null, false, null);
  });

  // Wetter im Kopf. Rangfolge: Temperatur und Bewölkung von der WP-App, solange sie frisch ist (am Haus gemessen), sonst vom
  // Wetterdienst; Symbol und Wort (WMO-Code) und Tag/Nacht (is_day) vom Wetterdienst, ohne ihn Tag aus der Prognose von evcc.
  // Wetterdienst älter als 3 h: grau, älter als 24 h: nicht mehr verwendet. Ohne Wetterdienst wie bisher (nur WP-App).
  const dienst = wetterdienst.auswahl(r.wetterdienst, jetzt);
  const dj = dienst ? wetterdienst.jetztWerte(dienst.daten, jetzt) : null;
  const wl = wpLesen && wpLesen.wetter;
  let wetter = null;
  if (wl || dj) {
    const wpFrisch = !!wl && wl.temp !== null && !wl.alt;
    const vonWp = !!wl && (wpFrisch || !dj);
    const temp = vonWp ? wl.temp : dj.temp;
    const wolken = vonWp && wl.wolken !== null ? wl.wolken : dj ? dj.wolken : null;
    wetter = {
      temp: temp === null ? null : Math.round(temp * 10) / 10,
      wolken: rund(wolken),
      tag: dj && typeof dj.tag === 'boolean' ? dj.tag : istTag(ev ? r.evcc : null, jetzt),
      alt: vonWp ? wl.alt : dienst.alt,
      code: dj ? dj.code : null,
    };
  }

  const w = (x) => (ev ? rund(x) : null);
  const ringe = {
    pv: { w: w(ev && ev.pv) },
    akku: { w: w(ev && ev.akku.w), soc: ev ? rund(ev.akku.soc) : null },
    netz: { w: w(ev && ev.netz) },
    wp: { w: w(ev && ev.wp) },
    wall: { w: w(ev && ev.wall) },
    haus: { w: w(ev && ev.haus) },
  };
  const derPlan = ev ? plan.baue(r.evcc, jetzt, autosE.map((a) => a.name)) : null;

  // Tageszähler: Gesamtverbrauch = Haus + Wärmepumpe + Wallbox (unbekannte Teile zählen 0; sind alle unbekannt: null)
  // dazu die Gesamtzähler der PV-Wechselrichter der Venus (pv_felder), für deren Ertrag heute
  if (zaehler) {
    let staende;
    try { staende = E && E.pv_felder ? pvfelder.zaehlerstaende(E.pv_felder, r.pvfelder) : undefined; } catch { staende = undefined; }
    try { zaehler.lauf({ pv: ringe.pv.w, verbrauch: verbrauch(ringe), akku: ringe.akku.w, netz: ringe.netz.w }, jetzt, staende); } catch { /* nie stören */ }
  }
  let pvHeute = {};
  if (zaehler && typeof zaehler.heute === 'function') { try { pvHeute = zaehler.heute(jetzt); } catch { pvHeute = {}; } }
  let tag = null;
  if (zaehler) { try { tag = zaehler.stand(jetzt); } catch { tag = null; } }
  // Verlauf von evcc (heute, Monat, Jahr; schon nach 2 h ohne guten Abruf null): „heute“ der Ansichten kommt dann von dort
  // (immer ab Mitternacht, daher ohne „seit“); ohne ihn bleibt der eigene Tageszähler
  const vl = r.verlauf && typeof r.verlauf === 'object' ? r.verlauf : {};
  const [vHeute, vMonat, vJahr] = ['heute', 'monat', 'jahr'].map((k) => verlaufWerte(vl[k]));
  if (vHeute) {
    const wh = (x) => (typeof x === 'number' ? Math.round(x * 10000) / 10 : null);
    tag = { pv_wh: wh(vHeute.erzeugt), verbrauch_wh: wh(vHeute.verbraucht), akku_geladen_wh: wh(vHeute.akku_geladen), akku_entladen_wh: wh(vHeute.akku_entladen),
      netz_bezug_wh: wh(vHeute.bezug), netz_eingespeist_wh: wh(vHeute.eingespeist), seit: null };
  }
  const evRoh = r.evcc && typeof r.evcc === 'object' ? (r.evcc.result || r.evcc) : null;
  // Geräte im Hausnetz: Warnungen (Gefrierschrank aus oder ohne Antwort) stehen vor allen anderen Meldungen (Fußzeile)
  const geraeteE = E && Array.isArray(E.geraete) ? E.geraete : null;
  let warnungen = [];
  try { warnungen = geraeteQuelle.warnungen(geraeteE, r.geraete, jetzt); } catch { warnungen = []; }
  meldungen.unshift(...warnungen);

  return {
    t: jetzt,
    ringe,
    autos,
    plan: derPlan,
    temperaturen,
    wetter,
    preis_ct: ev ? ev.preis_ct : null,
    // Autarkie heute aus dem Verlauf von evcc (0 bis 1) für die Fußzeile der Übersicht
    autarkie_heute: vHeute ? vHeute.autarkie : null,
    abfall: abfall.stand(r.abfall, jetzt), // Abfallkalender: {termine, alt} oder null (nie Daten); nie die Adresse
    bewegung: E ? E.bewegung : null,
    meldungen,
    // welche der Meldungen Warnungen sind (Geräte: Gefrierschrank aus / ohne Antwort); die Übersicht hebt sie hervor
    warnungen,
    // Schalter der Venus nur mit venus und nicht leerer Liste; ohne Instanz, Kennung, Adresse
    schalter: E && E.venus && Array.isArray(E.schalter) && E.schalter.length > 0
      ? schalten.liste(E.schalter, r.schalter, !!(r.schalter && r.schalter.verbunden), jetzt) : null,
    // Geräte (Lichter, Steckdosen, Gefrierschrank) nur mit geraete; ohne host und kanal
    geraete: geraeteQuelle.liste(geraeteE, r.geraete, jetzt),
    detail: mitKlingel(mitPvFelder(mitRaeume(baueDetail({
      a: evRoh, ev, tb, autos, autoZeiten, ringe, plan: derPlan, wp: r.wp, wpZeit: z.wp, wpapp: r.wpapp, wpappFrisch: frischWp, wptage: r.wptage, wptageZeit: z.wptage, tag, E, jetzt,
      venus: r.venus, venusZeit: z.venus, wetterJetzt: wpLesen ? wpLesen.jetzt : null, tagHell: wetter ? wetter.tag : istTag(ev ? r.evcc : null, jetzt),
      dienst: dienst ? { ...dienst, jetzt: dj } : null,
      verlauf: { heute: vHeute, monat: vMonat, jahr: vJahr },
    }), { wpapp: r.wpapp, wpFrisch: frischWp, feuchte: r.feuchte, E, jetzt }), { E, roh: r.pvfelder, heute: pvHeute, jetzt }), { E, roh: r.klingel, jetzt }),
  };
}

module.exports = { baue };
