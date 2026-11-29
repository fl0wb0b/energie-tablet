'use strict';
// Stand für die Seite: fügt die letzten guten Antworten der drei Quellen zusammen.
// Reine Funktion, kein Abruf. Veraltete Quellen liefern keine Werte (null) und eine Meldung.

const evcc = require('./quellen/evcc.js');
const plan = require('./plan.js');
const teslable = require('./quellen/teslable.js');
const wpapp = require('./quellen/wpapp.js');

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

function baue({ roh, zeiten, jetzt, E }) {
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

  // Temperaturen: immer die volle Liste, ohne Werte mit c null und alt true
  let temperaturen = wpLesen ? wpLesen.temperaturen : null;
  if (!temperaturen) {
    temperaturen = [{ name: 'Außen', c: null, alt: true }];
    for (const id of Object.keys((E && E.raeume) || {})) temperaturen.push({ name: E.raeume[id], c: null, alt: true });
  }

  // Autos: Rangfolge TeslaBtle (frisch), evcc (angesteckt), TeslaBtle (alt), nichts
  const autos = autosE.map((a) => {
    const name = norm(a.name);
    const lpAuto = ev ? ev.ladepunkte.find((l) => l.auto && norm(l.fahrzeug) === name && name !== '') : null;
    const laedt = !!(lpAuto && lpAuto.laedt);
    const eintrag = (soc, km, alt, standT) => ({ name: a.name, bild: a.bild, soc: rund(soc), km: rund(km), laedt, alt, stand_t: standT });
    const b = tb && tb[a.name] && tb[a.name].soc !== null && tb[a.name].soc !== undefined ? tb[a.name] : null;
    // 1. frischer Stand von TeslaBtle
    if (b && typeof b.t === 'number' && jetzt - b.t <= FRISCH_AUTO_MS && b.t - jetzt <= ZUKUNFT_AUTO_MS) return eintrag(b.soc, b.km, false, null);
    // 2. evcc, wenn das Auto angesteckt ist
    if (lpAuto && lpAuto.verbunden && lpAuto.soc !== null && !(lpAuto.soc === 0 && lpAuto.km === 0)) {
      return eintrag(lpAuto.soc, lpAuto.km, false, null);
    }
    // 3. alter Stand von TeslaBtle, als alt gekennzeichnet
    if (b) return eintrag(b.soc, b.km, true, typeof b.t === 'number' ? b.t : null);
    // 4. nichts
    meldungen.push(`${a.name}: keine Werte`);
    return eintrag(null, null, false, null);
  });

  // Wetter im Kopf: nur mit Werten der WP-App; Tag aus der Prognose von evcc, wenn evcc frisch ist
  const wl = wpLesen && wpLesen.wetter;
  const wetter = wl ? {
    temp: wl.temp === null ? null : Math.round(wl.temp * 10) / 10,
    wolken: rund(wl.wolken),
    tag: istTag(ev ? r.evcc : null, jetzt),
    alt: wl.alt,
  } : null;

  const w = (x) => (ev ? rund(x) : null);
  return {
    t: jetzt,
    ringe: {
      pv: { w: w(ev && ev.pv) },
      akku: { w: w(ev && ev.akku.w), soc: ev ? rund(ev.akku.soc) : null },
      netz: { w: w(ev && ev.netz) },
      wp: { w: w(ev && ev.wp) },
      wall: { w: w(ev && ev.wall) },
      haus: { w: w(ev && ev.haus) },
    },
    autos,
    plan: ev ? plan.baue(r.evcc, jetzt, autosE.map((a) => a.name)) : null,
    temperaturen,
    wetter,
    preis_ct: ev ? ev.preis_ct : null,
    bewegung: E ? E.bewegung : null,
    meldungen,
  };
}

module.exports = { baue };
