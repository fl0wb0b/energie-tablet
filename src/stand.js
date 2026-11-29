'use strict';
// Stand für die Seite: fügt die letzten guten Antworten der drei Quellen zusammen.
// Reine Funktion, kein Abruf. Veraltete Quellen liefern keine Werte (null) und eine Meldung.

const evcc = require('./quellen/evcc.js');
const plan = require('./plan.js');
const wpapp = require('./quellen/wpapp.js');

const GRENZE_MS = { evcc: 30000, wpapp: 120000, proxy: 900000 };
const NAMEN = { evcc: 'evcc', wpapp: 'WP-App', proxy: 'EV-Proxy' };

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

function baue({ roh, zeiten, jetzt, E }) {
  const r = roh || {};
  const z = zeiten || {};
  const meldungen = [];

  const frischEvcc = istFrisch(z.evcc, jetzt, GRENZE_MS.evcc);
  const frischWp = istFrisch(z.wpapp, jetzt, GRENZE_MS.wpapp);
  const frischProxy = istFrisch(z.proxy, jetzt, GRENZE_MS.proxy);
  const ev = frischEvcc ? evcc.lese(r.evcc, E) : null;
  const tempLesen = frischWp ? wpapp.lese(r.wpapp, E, jetzt) : null;
  const quellen = [['evcc', frischEvcc, ev], ['wpapp', frischWp, tempLesen], ['proxy', frischProxy, true]];
  for (const [q, frisch, gelesen] of quellen) {
    if (!frisch) meldungen.push(meldungQuelle(q, z[q], jetzt));
    else if (!gelesen) meldungen.push(`${NAMEN[q]} liefert keine lesbaren Werte`);
  }
  if (ev) meldungen.push(...ev.meldungen);

  const autosE = Array.isArray(E && E.autos) ? E.autos : [];

  // Temperaturen: immer die volle Liste, ohne Werte mit c null und alt true
  let temperaturen = tempLesen;
  if (!temperaturen) {
    temperaturen = [{ name: 'Außen', c: null, alt: true }];
    for (const id of Object.keys((E && E.raeume) || {})) temperaturen.push({ name: E.raeume[id], c: null, alt: true });
  }

  // Autos
  const proxyAutos = frischProxy && r.proxyAutos ? Object.values(r.proxyAutos) : [];
  const autos = autosE.map((a) => {
    const name = norm(a.name);
    const lpAuto = ev ? ev.ladepunkte.find((l) => l.auto && norm(l.fahrzeug) === name && name !== '') : null;
    const laedt = !!(lpAuto && lpAuto.laedt);
    const p = proxyAutos.find((x) => x && norm(x.name) === name && x.soc !== null && x.soc !== undefined);
    if (p) return { name: a.name, bild: a.bild, soc: rund(p.soc), km: rund(p.km), laedt };
    if (lpAuto && lpAuto.verbunden && lpAuto.soc !== null && !(lpAuto.soc === 0 && lpAuto.km === 0)) {
      return { name: a.name, bild: a.bild, soc: rund(lpAuto.soc), km: rund(lpAuto.km), laedt };
    }
    meldungen.push(`${a.name}: keine Werte`);
    return { name: a.name, bild: a.bild, soc: null, km: null, laedt };
  });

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
    preis_ct: ev ? ev.preis_ct : null,
    bewegung: E ? E.bewegung : null,
    meldungen,
  };
}

module.exports = { baue };
