'use strict';
// Optimizer von evcc für die Ansicht „Optimizer“ (detail.optimizer): Zeitachse ab jetzt mit PV, Verbrauch, Netzbezug,
// Einspeisung, Preis, Ladestand des Hausakkus und der Autos; Kennzahlen bis zum Ende des Plans; die nächsten Ereignisse.
// Reine Funktion, kein Abruf, wirft nie. Quelle: evopt im Zustand von evcc (über MQTT oder /api/state).
// Gültigkeit wie beim Plan der Übersicht (src/plan.js): nur Status „Optimal“, erster Schritt höchstens 60 min alt, Ende nach jetzt.
// Einheiten: Leistung W, Ladestand Wh (→ %), Preise p_N/p_E in €/Wh (am Mitschnitt geprüft: p_N = tariffGrid / 1000);
// sollte evcc einmal €/kWh liefern (Median über 0,01), wird das erkannt. Summen: Leistung × Schrittlänge (× Preis).

const H_MS = 3600000;
const MAX_SCHRITTE = 400;
const MAX_ALTER_MS = 3600000;
const MAX_W = 1e6;
const PREIS_MIN = -2; // €/kWh
const PREIS_MAX = 10;
const LADE_MIN_W = 200; // Auto lädt (wie src/plan.js)
const NETZ_MIN_W = 50; // Schwelle für Netzbezug, Laden über dem PV-Überschuss und Einspeisung
const EINSPEISUNG_MIN_W = 100;
const TIEF_MIN_PUNKTE = 5; // „Akku bei …“ nur, wenn er mindestens so weit unter dem Stand von jetzt liegt
const MAX_EREIGNISSE = 5;
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const VIN = /[A-Z0-9]{11,}/i; // lange Zeichenfolge ohne Leerzeichen: könnte eine Fahrgestellnummer sein, dann „Auto“
const STRATEGIE = { charge_before_export: 'erst laden, dann einspeisen', discharge_before_import: 'erst entladen, dann beziehen' };
const KEIN_ERGEBNIS = 'evcc meldet kein Ergebnis';
const ZU_ALT = 'Berechnung älter als eine Stunde';

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const zahl = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const runde = (x, n) => (x === null ? null : Math.round(x * 10 ** n) / 10 ** n);
const zwei = (n) => String(n).padStart(2, '0');
const wert = (reihe, i) => (Array.isArray(reihe) ? zahl(reihe[i]) : null);
const leistung = (reihe, i) => { const w = wert(reihe, i); return w !== null && w >= 0 && w <= MAX_W ? w : null; };

// Uhrzeit, mit Wochentag, wenn nicht am Tag von bezug
function uhr(ms, bezug) {
  const d = new Date(Math.round(ms / 60000) * 60000);
  return `${d.toDateString() === new Date(bezug).toDateString() ? '' : `${WOCHENTAGE[d.getDay()]} `}${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
}

// Zusammenhängende Schritte (Indizes, aufsteigend) als [von h, bis h]
function fenster(indizes, h, d) {
  const aus = [];
  for (const i of indizes) {
    const von = h[i]; const bis = runde(h[i] + d[i], 3);
    const letzt = aus[aus.length - 1];
    if (letzt && Math.abs(letzt[1] - von) < 1e-6) letzt[1] = bis; else aus.push([von, bis]);
  }
  return aus;
}

function leer(grund) {
  return { gueltig: false, grund, berechnet: null, strategie: null, ende_h: null, reihen: null, autos: [], kennzahlen: null, akku: null, ereignisse: [] };
}

// Median der Beträge (Schleife, ohne Spread)
function median(liste) {
  const b = liste.filter((x) => x !== null).map(Math.abs).sort((a, c) => a - c);
  return b.length ? b[Math.floor(b.length / 2)] : null;
}

function baue(antwortEvcc, jetztMs, autoNamen) {
  try {
    const a = istObjekt(antwortEvcc) ? (istObjekt(antwortEvcc.result) ? antwortEvcc.result : antwortEvcc) : null;
    const ev = a && istObjekt(a.evopt) ? a.evopt : null;
    const details = ev && istObjekt(ev.details) ? ev.details : null;
    const zeiten = details && Array.isArray(details.timestamp) ? details.timestamp : null;
    if (!zeiten || !zeiten.length || !Number.isFinite(jetztMs)) return leer(KEIN_ERGEBNIS);
    const res = istObjekt(ev.res) ? ev.res : {};
    if (res.status !== 'Optimal') return leer(KEIN_ERGEBNIS);
    const req = istObjekt(ev.req) ? ev.req : {};
    const ts = istObjekt(req.time_series) ? req.time_series : {};

    // Schritte: Beginn aus timestamp, Länge aus dt (1 s bis 1 Tag), sonst Abstand zum nächsten Beginn
    const ms = [];
    for (let i = 0; i < zeiten.length && ms.length < zeiten.length; i++) {
      const t = typeof zeiten[i] === 'string' ? Date.parse(zeiten[i]) : NaN;
      if (!Number.isFinite(t)) return leer(KEIN_ERGEBNIS);
      if (ms.length && t <= ms[ms.length - 1]) return leer(KEIN_ERGEBNIS);
      ms.push(t);
      // nur so viele lesen, wie gebraucht werden (höchstens 400 ab jetzt, dazu die vergangenen)
      if (t > jetztMs && ms.length > MAX_SCHRITTE + 1 && ms[ms.length - MAX_SCHRITTE - 1] > jetztMs) break;
    }
    const dauer = (i) => {
      const dt = wert(ts.dt, i);
      if (dt !== null && dt >= 1 && dt <= 86400) return dt * 1000;
      if (i + 1 < ms.length) return ms[i + 1] - ms[i];
      return i > 0 ? ms[i] - ms[i - 1] : 900000;
    };
    if (jetztMs - ms[0] > MAX_ALTER_MS) return leer(ZU_ALT);
    const n = ms.length;
    if (!(ms[n - 1] + dauer(n - 1) > jetztMs)) return leer(ZU_ALT);

    // Preise: €/Wh (Median bis 0,01) oder €/kWh; Ergebnis €/kWh
    const faktor = (reihe) => { const m = median(Array.from({ length: Math.min(n, MAX_SCHRITTE * 2) }, (_, i) => wert(reihe, i))); return m !== null && m > 0.01 ? 1 : 1000; };
    const fN = faktor(ts.p_N);
    const fE = faktor(ts.p_E);
    const preis = (reihe, i, f) => { const p = wert(reihe, i); if (p === null) return null; const k = p * f; return k >= PREIS_MIN && k <= PREIS_MAX ? k : null; };

    const infos = Array.isArray(details.batteryDetails) ? details.batteryDetails : [];
    const reihenB = Array.isArray(res.batteries) ? res.batteries : [];
    const pct = (b, info, i) => {
      const kap = istObjekt(info) ? zahl(info.capacity) : null;
      const wh = istObjekt(b) ? wert(b.state_of_charge, i) : null;
      if (!(kap > 0) || wh === null) return null;
      const p = (wh / (kap * 1000)) * 100;
      return p >= -0.5 && p <= 100.5 ? runde(Math.max(0, Math.min(100, p)), 1) : null;
    };
    const iAkku = infos.findIndex((b) => istObjekt(b) && b.type === 'battery');

    const r = { h: [], d: [], pv: [], verbrauch: [], bezug: [], einspeisung: [], preis_ct: [], akku_pct: [] };
    const idx = []; // Index im Plan je Schritt der Reihen
    const anteil = [];
    for (let i = 0; i < n && r.h.length < MAX_SCHRITTE; i++) {
      const von = ms[i]; const bis = von + dauer(i);
      if (bis <= jetztMs) continue;
      const ab = Math.max(von, jetztMs);
      idx.push(i);
      anteil.push((bis - ab) / (bis - von));
      r.h.push(runde((ab - jetztMs) / H_MS, 3));
      r.d.push(runde((bis - ab) / H_MS, 3));
      r.pv.push(leistung(ts.ft, i));
      r.verbrauch.push(leistung(ts.gt, i));
      r.bezug.push(leistung(res.grid_import, i));
      r.einspeisung.push(leistung(res.grid_export, i));
      const p = preis(ts.p_N, i, fN);
      r.preis_ct.push(p === null ? null : runde(p * 100, 1));
      r.akku_pct.push(iAkku >= 0 ? pct(reihenB[iAkku], infos[iAkku], i) : null);
    }
    if (!r.h.length) return leer(ZU_ALT);
    const m = r.h.length;
    const endeH = runde(r.h[m - 1] + r.d[m - 1], 3);

    // Kennzahlen: Summe Leistung × Schrittlänge (kWh), Kosten und Erlös mit dem Preis des Schritts (€)
    const summe = (liste, mitPreis, preisReihe, f) => {
      let s = 0; let da = false;
      for (let k = 0; k < m; k++) {
        const w = liste[k];
        if (w === null) continue;
        const wh = w * r.d[k];
        if (mitPreis) { const p = preis(preisReihe, idx[k], f); if (p === null) continue; s += (wh / 1000) * p; } else s += wh / 1000;
        da = true;
      }
      return da ? s : null;
    };
    // Ladeenergie der Autos (dieselben höchstens vier wie unten): im Netzbezug enthalten, im Verbrauch gt nicht; ohne Auto null
    const fahrzeuge = infos.map((info, j) => (istObjekt(info) && info.type === 'vehicle' ? j : -1)).filter((j) => j >= 0).slice(0, 4);
    const autoLaden = fahrzeuge.map((j) => summe(idx.map((i) => (istObjekt(reihenB[j]) ? leistung(reihenB[j].charging_power, i) : null)))).filter((x) => x !== null);
    const kennzahlen = {
      pv_kwh: runde(summe(r.pv), 2),
      verbrauch_kwh: runde(summe(r.verbrauch), 2),
      bezug_kwh: runde(summe(r.bezug), 2),
      kosten_eur: runde(summe(r.bezug, true, ts.p_N, fN), 2),
      einspeisung_kwh: runde(summe(r.einspeisung), 2),
      erloes_eur: runde(summe(r.einspeisung, true, ts.p_E, fE), 2),
      autos_laden_kwh: autoLaden.length ? runde(autoLaden.reduce((a, b) => a + b, 0), 2) : null,
    };

    // Hausakku: tiefster und höchster Stand (erster bei Gleichstand), Laden aus dem Netz
    let akku = null;
    if (iAkku >= 0) {
      let iT = -1; let iH = -1;
      for (let k = 0; k < m; k++) {
        const p = r.akku_pct[k];
        if (p === null) continue;
        if (iT < 0 || p < r.akku_pct[iT]) iT = k;
        if (iH < 0 || p > r.akku_pct[iH]) iH = k;
      }
      const lade = reihenB[iAkku];
      const netz = [];
      for (let k = 0; k < m; k++) {
        const c = istObjekt(lade) ? leistung(lade.charging_power, idx[k]) : null;
        // nur mit bekannter PV und bekanntem Verbrauch (lieber ein Ereignis weniger als ein falsches)
        if (r.pv[k] === null || r.verbrauch[k] === null) continue;
        const ueber = Math.max(0, r.pv[k] - r.verbrauch[k]);
        if (c !== null && c > ueber + NETZ_MIN_W && r.bezug[k] !== null && r.bezug[k] > NETZ_MIN_W) netz.push(k);
      }
      akku = {
        tief: iT < 0 ? null : { h: r.h[iT], pct: r.akku_pct[iT] },
        hoch: iH < 0 ? null : { h: r.h[iH], pct: r.akku_pct[iH] },
        netzladung: fenster(netz, r.h, r.d),
      };
    }

    // Autos: Name aus den Einstellungen (wie src/plan.js), Ladestand in %, Ladefenster, Ziele
    const autos = [];
    infos.forEach((info, j) => {
      if (!istObjekt(info) || info.type !== 'vehicle' || autos.length >= 4) return;
      const titel = typeof info.title === 'string' ? info.title.trim() : '';
      const treffer = (Array.isArray(autoNamen) ? autoNamen : []).find((x) => typeof x === 'string' && x !== '' && titel.includes(x));
      const name = treffer || (titel !== '' && titel.length <= 30 && !VIN.test(titel) ? titel : 'Auto');
      const b = reihenB[j];
      const laden = [];
      for (let k = 0; k < m; k++) { const c = istObjekt(b) ? leistung(b.charging_power, idx[k]) : null; if (c !== null && c > LADE_MIN_W) laden.push(k); }
      const ziele = (Array.isArray(info.planGoals) ? info.planGoals.slice(0, 10) : []).map((g) => {
        const t = istObjekt(g) && typeof g.time === 'string' ? Date.parse(g.time) : NaN;
        const soc = istObjekt(g) ? zahl(g.soc) : null;
        return Number.isFinite(t) && soc !== null && soc >= 0 && soc <= 100 ? { t, soc } : null;
      }).filter(Boolean);
      autos.push({ name, soc_pct: idx.map((i) => pct(b, info, i)), ladefenster: fenster(laden, r.h, r.d), ziele });
    });

    // Ereignisse: nur, was der Plan sicher sagt; zeitlich geordnet, höchstens fünf
    const zeit = (k) => jetztMs + r.h[k] * H_MS;
    const ereignisse = [];
    const neu = (t, satz) => ereignisse.push({ t: Math.round(t), zeit: uhr(t, jetztMs), satz });
    if (akku && akku.tief) {
      const k0 = r.akku_pct.findIndex((x) => x !== null);
      const kT = r.h.indexOf(akku.tief.h);
      if (k0 >= 0 && kT > k0 && r.akku_pct[k0] - akku.tief.pct >= TIEF_MIN_PUNKTE) neu(zeit(kT), `Akku bei ${Math.round(akku.tief.pct)} %`);
    }
    for (const auto of autos) {
      const f = auto.ladefenster[0];
      if (f) neu(jetztMs + f[0] * H_MS, `${auto.name} lädt bis ${uhr(jetztMs + f[1] * H_MS, jetztMs + f[0] * H_MS)}`);
    }
    if (akku && akku.netzladung.length) neu(jetztMs + akku.netzladung[0][0] * H_MS, 'Akku lädt aus dem Netz');
    const deckt = (k) => r.pv[k] !== null && r.verbrauch[k] !== null && r.pv[k] > 0 && r.pv[k] >= r.verbrauch[k];
    for (let k = 1; k < m; k++) if (deckt(k) && !deckt(k - 1) && r.pv[k - 1] !== null) { neu(zeit(k), 'Sonne deckt den Verbrauch'); break; }
    const speist = (k) => r.einspeisung[k] !== null && r.einspeisung[k] > EINSPEISUNG_MIN_W;
    for (let k = 1; k < m; k++) if (speist(k) && !speist(k - 1) && r.einspeisung[k - 1] !== null) { neu(zeit(k), 'Einspeisung beginnt'); break; }
    ereignisse.sort((x, y) => x.t - y.t);

    const st = istObjekt(req.strategy) ? req.strategy : null;
    const wort = (x) => (typeof x === 'string' && x !== '' ? (Object.hasOwn(STRATEGIE, x) ? STRATEGIE[x] : x.slice(0, 40)) : null);
    const berechnet = typeof ev.updated === 'string' && Number.isFinite(Date.parse(ev.updated)) ? Date.parse(ev.updated) : ms[0];
    return {
      gueltig: true,
      grund: null,
      berechnet,
      strategie: st && (wort(st.charging_strategy) || wort(st.discharging_strategy)) ? { laden: wort(st.charging_strategy), entladen: wort(st.discharging_strategy) } : null,
      ende_h: endeH,
      reihen: r,
      autos,
      kennzahlen,
      akku,
      ereignisse: ereignisse.slice(0, MAX_EREIGNISSE),
    };
  } catch { return leer(KEIN_ERGEBNIS); }
}

module.exports = { baue, leer, KEIN_ERGEBNIS, ZU_ALT };
