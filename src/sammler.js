'use strict';
// Sammler: fragt die drei Quellen in festen Abständen ab und hält je Quelle
// die letzte gute Antwort samt Zeit. Wirft nie, nutzt setInterval/Date.now direkt
// (die Tests stellen die Uhr mit mock.timers).
const proxy = require('./quellen/proxy.js');

const ZEITGRENZE_MS = 4000;
const TAKT = { evcc: 5000, wpapp: 30000, proxy: 60000 };
const NAMEN = { evcc: 'evcc', wpapp: 'WP-App', proxy: 'EV-Proxy' };

const gut = (a) => !!a && a.status === 200 && a.json !== null && a.json !== undefined;
const verbinde = (basis, pfad) => String(basis).replace(/\/+$/, '') + pfad;

function starte({ E, hole, log }) {
  const q = (E && E.quellen) || {};
  let evccRoh = null;
  let wpRoh = null;
  let proxyAutos = {};
  const zeit = { evcc: null, wpapp: null, proxy: null };
  const zustand = { evcc: undefined, wpapp: undefined, proxy: undefined }; // undefined = noch unbekannt
  const laeuft = { evcc: false, wpapp: false, proxy: false };
  let letzterTakt = Date.now();
  let gestoppt = false;

  const melde = (text) => { try { if (log) log(text); } catch { /* Protokoll darf nie stören */ } };

  // Protokoll nur beim Wechsel; status nur bei Fehlschlag
  function wechsel(quelle, istGut, status) {
    const vorher = zustand[quelle];
    zustand[quelle] = istGut;
    if (vorher === istGut) return;
    if (istGut) { if (vorher === false) melde(`${NAMEN[quelle]}: antwortet wieder`); }
    else melde(`${NAMEN[quelle]}: Abruf ohne Ergebnis (Status ${Number.isFinite(status) ? status : 0})`);
  }

  async function holeSicher(url) {
    try { return await hole(url, ZEITGRENZE_MS); } catch { return { status: 0, json: null }; }
  }

  async function abrufEvcc() {
    const a = await holeSicher(verbinde(q.evcc, '/api/state'));
    if (gestoppt) return;
    if (gut(a)) { evccRoh = a.json; zeit.evcc = Date.now(); }
    wechsel('evcc', gut(a), a && a.status);
  }

  async function abrufWpapp() {
    const a = await holeSicher(verbinde(q.wpapp, '/api/v1/zustand'));
    if (gestoppt) return;
    if (gut(a)) { wpRoh = a.json; zeit.wpapp = Date.now(); }
    wechsel('wpapp', gut(a), a && a.status);
  }

  async function abrufProxy() {
    const liste = await holeSicher(verbinde(q.proxy, '/api/full_charge'));
    if (gestoppt) return;
    if (!gut(liste)) { wechsel('proxy', false, liste && liste.status); return; }
    const neu = {};
    for (const { vin, name } of proxy.nummern(liste.json)) {
      const a = await holeSicher(verbinde(q.proxy, `/api/1/vehicles/${encodeURIComponent(vin)}/vehicle_data`));
      if (gestoppt) return;
      neu[name] = proxy.auto(name, a);
    }
    proxyAutos = neu;
    zeit.proxy = Date.now();
    wechsel('proxy', true, 200);
  }

  const funktionen = { evcc: abrufEvcc, wpapp: abrufWpapp, proxy: abrufProxy };

  // Je Quelle höchstens ein Abruf zugleich; ein Takt bei laufendem Abruf entfällt.
  function lauf(quelle) {
    if (gestoppt || laeuft[quelle]) return;
    laeuft[quelle] = true;
    let p;
    try { p = Promise.resolve(funktionen[quelle]()); } catch (e) { p = Promise.reject(e); }
    p.catch(() => {
      // Lesefehler: gilt als nicht gut, Sammler läuft weiter
      try { wechsel(quelle, false, 0); } catch { /* ignorieren */ }
    }).finally(() => { laeuft[quelle] = false; });
  }

  const takte = [];
  function takt(quelle) {
    if (quelle === 'evcc') letzterTakt = Date.now();
    lauf(quelle);
  }
  for (const quelle of Object.keys(TAKT)) {
    takt(quelle);
    takte.push(setInterval(() => takt(quelle), TAKT[quelle]));
  }

  return {
    roh: () => ({ evcc: evccRoh, wpapp: wpRoh, proxyAutos }),
    zeiten: () => ({ ...zeit }),
    tick: () => letzterTakt,
    stopp() { gestoppt = true; for (const t of takte) clearInterval(t); },
  };
}

module.exports = { starte };
