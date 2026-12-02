'use strict';
// Werte der Detailansichten (Antippen eines Rings oder Autos). Reine Funktion wie stand.baue, kein Abruf.
// Jeder Wert, den es gerade nicht gibt, ist null; der Aufbau (Schlüssel, Liste der Wallboxen) bleibt immer gleich.
// Keine Fahrgestellnummern, keine Adressen, keine Einstellungen von evcc (nur die unten genannten Felder).
// Vorzeichen wie in evcc: Netz positiv = Bezug, Akku positiv = Entladen. Leistung in W, Energie in Wh, Zeiten in ms,
// Verläufe in Stunden ab jetzt.

const plan = require('./plan.js');
const { zahl, istObjekt } = require('./quellen/hilfen.js');
const venusQuelle = require('./quellen/venus.js');
const wetterdienst = require('./quellen/wetterdienst.js');
const optimizer = require('./optimizer.js');
const evccsteuern = require('./evccsteuern.js');

// HeishaMon sendet alles etwa alle 300 s neu, dazwischen nur Änderungen: zwei Runden plus Luft
const WP_ALT_MS = 660000;
const PREIS_H = 24;
const MODUS = { off: 'aus', pv: 'Sonne', minpv: 'Min + Sonne', now: 'schnell' };
const ZEIT_AB = Date.UTC(2000, 0, 1); // ältere Zeiten (etwa die Nullzeit 0001-01-01 von evcc) gelten nicht
const TAGE_MIN = 3; // heute, morgen, übermorgen immer
const TAGE_MAX = 4; // weitere nur, wenn die Vorhersage den Tag ganz enthält; mehr als vier passen nicht in die Ansicht (die Vorhersage reicht etwa vier Tage)
const SONNE_TAGE = ['today', 'tomorrow', 'dayAfterTomorrow'];
const DIENST_TAGE = 7; // mit Wetterdienst: sieben Tage, heute zuerst
// Obergrenzen der Temperaturvorhersage (Gegenlesung wetter): Werte außerhalb verwerfen, Einträge nur bis jetzt + 10 Tage,
// höchstens so viele Punkte (Rest abschneiden); sonst laufen Achse und Tagesmarken der Seite ins Uferlose
const TEMP_GRENZE_C = 60;
const VORHERSAGE_MAX_MS = 10 * 86400000;
const VORHERSAGE_MAX_PUNKTE = 2000;

const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();
const runde = (x, stellen = 0) => (x === null ? null : Math.round(x * 10 ** stellen) / 10 ** stellen);
const titel = (x) => (typeof x === 'string' ? x.trim() : '');

// Zeit aus evcc: über MQTT Unix-Sekunden, aus /api/state Text; Ergebnis ms oder null
function zeitMs(x) {
  let ms = null;
  if (typeof x === 'number' && Number.isFinite(x)) ms = x > 1e12 ? x : x * 1000;
  else if (typeof x === 'string' && x.trim() !== '') ms = Date.parse(x);
  return Number.isFinite(ms) && ms >= ZEIT_AB ? ms : null;
}

function ladepunkte(a) {
  return a && Array.isArray(a.loadpoints) ? a.loadpoints.filter(istObjekt) : [];
}

// ---------- Autos
// Nächster fälliger aktiver Ladeplan eines Fahrzeugs aus evcc (vehicles[<id>]): der einmalige Plan (plan: {soc, time}) oder die
// wiederholenden (repeatingPlans: [{weekdays (0 = Sonntag), time "HH:MM", tz, soc, active}]). Rückgabe {zeit (ms), soc} oder null.
// evcc meldet am Ladepunkt nur einen Plan, solange er noch zu laden hat; ist das Ziel erreicht oder steckt das Auto nicht,
// steht der Plan nur hier am Fahrzeug.
const WOCHENTAG = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
function wandzeit(ms, tz) {
  try {
    const teile = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date(ms));
    const p = {};
    for (const x of teile) p[x.type] = x.value;
    const w = { j: Number(p.year), m: Number(p.month), t: Number(p.day), h: Number(p.hour), min: Number(p.minute), wt: WOCHENTAG[p.weekday] };
    return Object.values(w).every((x) => Number.isInteger(x)) ? w : null;
  } catch { return null; }
}
// Wandzeit in der Zeitzone → ms (zwei Schritte gleichen den Abstand zur Weltzeit aus, auch am Tag der Zeitumstellung)
function wandZuMs(j, m, t, h, min, tz) {
  const soll = Date.UTC(j, m - 1, t, h, min);
  let ms = soll;
  for (let i = 0; i < 2; i++) {
    const w = wandzeit(ms, tz);
    if (!w) return null;
    ms -= Date.UTC(w.j, w.m - 1, w.t, w.h, w.min) - soll;
  }
  return ms;
}
function naechsterPlan(fz, jetzt) {
  if (!istObjekt(fz) || typeof jetzt !== 'number') return null;
  const kandidaten = [];
  if (istObjekt(fz.plan)) {
    const z = zeitMs(fz.plan.time); const s = zahl(fz.plan.soc);
    if (z !== null && z > jetzt && s !== null && s > 0 && s <= 100) kandidaten.push({ zeit: z, soc: s });
  }
  for (const r of (Array.isArray(fz.repeatingPlans) ? fz.repeatingPlans.slice(0, 20) : [])) {
    if (!istObjekt(r) || r.active !== true) continue;
    const s = zahl(r.soc); const u = /^(\d{1,2}):(\d{2})$/.exec(typeof r.time === 'string' ? r.time : '');
    const tage = Array.isArray(r.weekdays) ? r.weekdays.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : [];
    if (s === null || s <= 0 || s > 100 || !u || Number(u[1]) > 23 || Number(u[2]) > 59 || !tage.length) continue;
    const tz = typeof r.tz === 'string' && r.tz !== '' ? r.tz : undefined;
    for (let d = 0; d <= 7; d++) {
      const w = wandzeit(jetzt + d * 86400000, tz);
      if (!w) break;
      if (!tage.includes(w.wt)) continue;
      const z = wandZuMs(w.j, w.m, w.t, Number(u[1]), Number(u[2]), tz);
      if (z !== null && z > jetzt) { kandidaten.push({ zeit: z, soc: s }); break; }
    }
  }
  kandidaten.sort((x, y) => x.zeit - y.zeit);
  return kandidaten[0] || null;
}

function baueAuto(eintrag, standT, a, tbAuto, mitEvcc, jetzt) {
  const name = norm(eintrag.name);
  const lp = mitEvcc ? ladepunkte(a).find((l) => name !== '' && norm(l.vehicleTitle) === name && l.connected === true) : null;
  const angesteckt = mitEvcc ? !!lp : null;
  let zustand = null;
  if (eintrag.laedt) zustand = 'lädt';
  else if (lp) zustand = 'angesteckt';
  else if (tbAuto && tbAuto.schlaeft === true) zustand = 'schläft';
  else if (tbAuto && tbAuto.schlaeft === false) zustand = 'wach';

  // das Fahrzeug in evcc: am Ladepunkt über dessen vehicleName, sonst über den Titel
  let fz = null;
  if (mitEvcc && istObjekt(a.vehicles)) {
    if (lp && typeof lp.vehicleName === 'string' && Object.prototype.hasOwnProperty.call(a.vehicles, lp.vehicleName) && istObjekt(a.vehicles[lp.vehicleName])) fz = a.vehicles[lp.vehicleName];
    else fz = Object.values(a.vehicles).find((v) => istObjekt(v) && norm(v.title) === name && name !== '') || null;
  }
  let ziel = null;
  if (lp) ziel = zahl(lp.effectiveLimitSoc);
  else if (fz) ziel = zahl(fz.limitSoc);
  const np = naechsterPlan(fz, jetzt);

  let planStart = null;
  let planEnde = null;
  if (lp) {
    planStart = zeitMs(lp.planProjectedStart);
    planEnde = zeitMs(lp.planProjectedEnd);
    if (planStart === null && planEnde === null) planEnde = zeitMs(lp.effectivePlanTime);
  }

  return {
    soc: eintrag.soc,
    km: eintrag.km,
    laedt: eintrag.laedt,
    alt: eintrag.alt,
    stand_t: typeof standT === 'number' ? standT : null,
    zustand,
    angesteckt,
    leistung_w: lp ? runde(zahl(lp.chargePower)) : null,
    ziel: runde(ziel),
    plan_start: planStart,
    plan_ende: planEnde,
    // nächster aktiver Plan des Fahrzeugs (auch ohne Ladepunkt oder mit erreichtem Ziel): fällig um plan_bis, Ziel plan_ziel in Prozent
    plan_bis: np ? np.zeit : null,
    plan_ziel: np ? runde(np.soc) : null,
    ladung: lp ? { wh: runde(zahl(lp.sessionEnergy)), eur: runde(zahl(lp.sessionPrice), 2), sonne: runde(zahl(lp.sessionSolarPercentage)) } : null,
    km_stand: lp ? runde(zahl(lp.vehicleOdometer)) : null,
  };
}

// ---------- Zellspannungen; venus undefined = nicht konfiguriert (alles null)
function zellen(venus, zeit, jetzt) {
  if (venus === undefined) return { zelle_min_v: null, zelle_max_v: null, spannung_v: null, zellen_alt: null };
  const v = istObjekt(venus) ? venus : {};
  const werte = { zelle_min_v: runde(zahl(v.zelle_min_v), 3), zelle_max_v: runde(zahl(v.zelle_max_v), 3), spannung_v: runde(zahl(v.spannung_v), 2) };
  return { ...werte, zellen_alt: venusQuelle.istAlt(werte, zeit, jetzt) };
}

// ---------- Wärmepumpe
function betriebsart(w) {
  if (w.Heatpump_State === null && w.Compressor_Freq === null) return null;
  if (w.Heatpump_State === 0) return 'Aus';
  if (w.Defrosting_State === 1) return 'Abtauen';
  if (w.ThreeWay_Valve_State === 1) return 'Warmwasser';
  if (w.Compressor_Freq !== null && w.Compressor_Freq > 0) return w.Operating_Mode_State === 1 ? 'Kühlen' : 'Heizen';
  return 'Bereit';
}

// Werte der WP-App für die Ansicht „Wärmepumpe“ (aus ihrem Zustand /api/v1/zustand und den Tageswerten /api/v1/tage):
// nur wenn der Zustand frisch ist (dieselbe Regel wie bei den Räumen), sonst alles null. Keine Adressen, keine Rohdaten.
const WPAPP_FELDER = ['soll', 'durchfluss', 'leise', 'heizstab', 'stoerung', 'lauf_min', 'starts_heute', 'arbeitszahl_heute'];
const WPAPP_FRISCH_MS = 120000; // wie GRENZE_MS.wpapp in stand.js
const STOERUNG_MAX = 32; // Zeichen in der Pille
const zwei = (n) => String(n).padStart(2, '0');
const tagText = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; };
const kuerze = (t) => (t.length > STOERUNG_MAX ? `${t.slice(0, STOERUNG_MAX - 1).trimEnd()}…` : t);

// Störung: Fehlercode der Wärmepumpe (HeishaMon „Error“ ungleich „No error“) vor der Störung der Maschine der WP-App
function stoerung(fehler, maschine) {
  if (typeof fehler === 'string') {
    const f = fehler.trim().replace(/\s+/g, ' ');
    if (f !== '' && !/^no error$/i.test(f)) return kuerze(/^st(ö|oe)rung\b/i.test(f) ? f : `Störung ${f}`);
  }
  const m = istObjekt(maschine) ? maschine.stoerung : null;
  let t = null;
  if (typeof m === 'string') t = m;
  else if (istObjekt(m)) t = typeof m.text === 'string' ? m.text : typeof m.grund === 'string' ? m.grund : 'Störung';
  else if (m === true) t = 'Störung';
  if (t === null) return null;
  t = t.trim().replace(/\s+/g, ' ');
  return t === '' ? null : kuerze(t);
}

// Arbeitszahl heute: Wärme ÷ Strom des laufenden Tages aus den Tageswerten der WP-App (wie „Arbeitszahl heute“ ihrer Übersicht:
// erst ab 0,05 kWh Strom); nur für den heutigen Tag und mit frischer Antwort
function arbeitszahlHeute(wptage, zeit, jetzt) {
  if (!istObjekt(wptage) || typeof zeit !== 'number' || jetzt - zeit > WPAPP_FRISCH_MS || wptage.tag !== tagText(jetzt)) return null;
  let d = wptage.json;
  if (istObjekt(d) && istObjekt(d.daten)) d = d.daten;
  const t = istObjekt(d) && Array.isArray(d.tage) ? d.tage.find((x) => istObjekt(x) && x.tag === wptage.tag) : null;
  const el = t ? zahl(t.el_kwh) : null;
  const th = t ? zahl(t.th_kwh) : null;
  if (el === null || th === null || el <= 0.05 || th < 0) return null;
  const az = th / el;
  return az <= 20 ? runde(az, 2) : null;
}

function wpAppWerte(wpapp, frisch, wptage, wptageZeit, jetzt) {
  const aus = Object.fromEntries(WPAPP_FELDER.map((k) => [k, null]));
  let d = frisch ? wpapp : null;
  if (istObjekt(d) && istObjekt(d.daten)) d = d.daten;
  if (!istObjekt(d)) return aus;
  const an = istObjekt(d.anlage) ? d.anlage : {};
  const roh = (k) => (istObjekt(an[k]) ? an[k].wert : null);
  const z = (k) => zahl(roh(k));
  const ja = (k) => (z(k) === null ? null : z(k) > 0);
  return {
    soll: runde(z('soll_vorlauf'), 1),
    durchfluss: runde(z('durchfluss_l_min'), 1),
    leise: ja('quiet'),
    heizstab: ja('heizstab_intern'),
    stoerung: stoerung(roh('fehler'), d.maschine),
    lauf_min: runde(z('laufzeit_min')),
    starts_heute: runde(z('starts_heute')),
    arbeitszahl_heute: arbeitszahlHeute(wptage, wptageZeit, jetzt),
  };
}

function baueWp(elektrisch, wp, wpZeit, jetzt, app) {
  const w = {};
  for (const k of ['Main_Outlet_Temp', 'Main_Inlet_Temp', 'Outside_Temp', 'Compressor_Freq', 'DHW_Temp', 'Defrosting_State',
    'ThreeWay_Valve_State', 'Heatpump_State', 'Operating_Mode_State', 'cop']) w[k] = istObjekt(wp) ? zahl(wp[k]) : null;
  const laeuft = w.Compressor_Freq !== null && w.Compressor_Freq > 0;
  const alt = istObjekt(wp) && typeof wpZeit === 'number' && jetzt - wpZeit > WP_ALT_MS;
  return {
    w: elektrisch,
    // bei alten Werten keine Wärmeleistung (Arbeitszahl und Verdichter sind nicht mehr aktuell)
    waerme_w: !alt && laeuft && elektrisch !== null && w.cop !== null ? Math.round(elektrisch * w.cop) : null,
    cop: runde(w.cop, 2),
    vorlauf: w.Main_Outlet_Temp,
    ruecklauf: w.Main_Inlet_Temp,
    aussen: w.Outside_Temp,
    verdichter_hz: w.Compressor_Freq,
    warmwasser: w.DHW_Temp,
    abtauen: w.Defrosting_State === null ? null : w.Defrosting_State === 1,
    betriebsart: betriebsart(w),
    alt,
    ...(app || wpAppWerte(null, false, null, null, jetzt)),
  };
}

// ---------- Netz: Preise der nächsten 24 Stunden in ct, günstigste und teuerste Zeit (erster Abschnitt mit dem Preis)
function preise(a, jetzt) {
  const roh = a && a.forecast && Array.isArray(a.forecast.grid) ? a.forecast.grid : null;
  if (!roh) return null;
  const aus = [];
  for (const e of roh) {
    if (!Array.isArray(e)) continue;
    const von = (Number(e[0]) * 1000 - jetzt) / 3600000;
    const bis = (Number(e[1]) * 1000 - jetzt) / 3600000;
    const p = Number(e[2]);
    if (![von, bis, p].every(Number.isFinite) || bis <= 0 || von >= PREIS_H || bis <= von) continue;
    aus.push([runde(Math.max(0, von), 3), runde(Math.min(PREIS_H, bis), 3), runde(p * 100, 1)]);
  }
  aus.sort((x, y) => x[0] - y[0]);
  return aus.length ? aus : null;
}

// ---------- Wetter: Temperaturvorhersage von evcc ([beginn, ende, wert], Unix-Sekunden), sortiert und geprüft
function vorhersage(a, jetzt) {
  const roh = a && a.forecast && Array.isArray(a.forecast.temperature) ? a.forecast.temperature : [];
  const bisMs = jetzt + VORHERSAGE_MAX_MS;
  const abMs = jetzt - 86400000; // was länger als einen Tag vorbei ist, braucht niemand und verdrängt nichts
  const aus = [];
  for (const e of roh) {
    if (!Array.isArray(e) || e.length < 3) continue;
    const [b, en, c] = e;
    if (![b, en, c].every((x) => typeof x === 'number' && Number.isFinite(x)) || en <= b) continue;
    if (c < -TEMP_GRENZE_C || c > TEMP_GRENZE_C || en * 1000 > bisMs || en * 1000 < abMs) continue;
    aus.push([b * 1000, en * 1000, c]);
  }
  return aus.sort((x, y) => x[0] - y[0]).slice(0, VORHERSAGE_MAX_PUNKTE);
}

// Mitternacht (Ortszeit) des Tages von ms, plus n Tage
function mitternacht(ms, n = 0) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

// Verlauf aus den Stunden des Wetterdienstes: erster Punkt jetzt (zwischen den Stunden gerade gezogen), dann je volle Stunde
function verlaufDienst(stunden, jetzt) {
  const p = stunden.filter((e) => e.temp !== null);
  const aus = [];
  for (let i = 0; i < p.length; i++) {
    const e = p[i];
    if (e.t <= jetzt) {
      const n = p[i + 1];
      if (n && n.t > jetzt && n.t - e.t <= 3 * 3600000) aus[0] = [0, runde(e.temp + ((n.temp - e.temp) * (jetzt - e.t)) / (n.t - e.t), 1)];
      continue;
    }
    if (e.t > jetzt + VORHERSAGE_MAX_MS) break;
    aus.push([runde((e.t - jetzt) / 3600000, 3), runde(e.temp, 1)]);
  }
  return aus.filter(Boolean);
}

// Tageswerte: höchste und tiefste je Tag; dienst: Wetterdienst (null = ohne), sonst aus der Vorhersage von evcc
function baueWetter(jetztWerte, tagHell, a, mitEvcc, jetzt, dienst) {
  const wpJ = istObjekt(jetztWerte) ? jetztWerte : null;
  const dj = dienst && istObjekt(dienst.jetzt) ? dienst.jetzt : null;
  // jetzt: Werte der WP-App, solange sie frisch ist (fehlende aus dem Wetterdienst); sonst die des Wetterdienstes
  const wpFrisch = !!wpJ && wpJ.alt !== true;
  const ausWp = !!wpJ && (wpFrisch || !dj);
  const nimm = (k, d) => {
    const x = ausWp ? zahl(wpJ[k]) : null;
    return x !== null ? x : dj ? zahl(d) : null;
  };
  const dTp = dj ? wetterdienst.taupunkt(dj.temp, dj.rh) : null;
  const j = {
    temp: nimm('temp', dj && dj.temp), wolken: nimm('wolken', dj && dj.wolken), rh: nimm('rh', dj && dj.rh),
    wind: nimm('wind', dj && dj.wind), taupunkt: nimm('taupunkt', dTp),
    alt: ausWp ? wpJ.alt === true : dj ? dienst.alt === true : false,
  };
  const w = (k, stellen) => runde(zahl(j[k]), stellen);
  const sol = mitEvcc && a.forecast && istObjekt(a.forecast.solar) ? a.forecast.solar : null;
  const sonneTag = (i) => (sol && i < SONNE_TAGE.length && istObjekt(sol[SONNE_TAGE[i]]) ? runde(zahl(sol[SONNE_TAGE[i]].energy)) : null);
  const daten = dienst && istObjekt(dienst.daten) ? dienst.daten : null;
  let verlauf;
  let regen = null;
  const tage = [];
  let quelle = null;
  if (daten && Array.isArray(daten.stunden) && daten.stunden.length) {
    quelle = 'wetterdienst';
    verlauf = verlaufDienst(daten.stunden, jetzt);
    // Niederschlag je Stunde ab der laufenden: [von h, bis h, mm, %, Schnee]
    regen = [];
    for (const e of daten.stunden) {
      if (e.t + 3600000 <= jetzt || e.t > jetzt + VORHERSAGE_MAX_MS) continue;
      const von = runde(Math.max(0, (e.t - jetzt) / 3600000), 3);
      regen.push([von, runde((e.t + 3600000 - jetzt) / 3600000, 3), e.mm === null ? null : runde(e.mm, 1), e.p, wetterdienst.istSchnee(e.mm, e.schnee)]);
    }
    if (!regen.length) regen = null;
    const heute = mitternacht(jetzt);
    for (const t of Array.isArray(daten.tage) ? daten.tage : []) {
      if (t.t < heute || tage.length >= DIENST_TAGE) continue;
      const i = Math.round((t.t - heute) / 86400000);
      tage.push({ beginn: t.t, min_c: runde(t.min, 1), max_c: runde(t.max, 1), sonne_wh: sonneTag(i), code: t.code,
        mm: t.mm === null ? null : runde(t.mm, 1), p: t.p, schnee_cm: t.schnee === null ? null : runde(t.schnee, 1), auf: t.auf, unter: t.unter });
    }
  } else {
    const reihe = mitEvcc ? vorhersage(a, jetzt) : [];
    // Verlauf: von jetzt bis zum Ende (Stunden ab jetzt); je Abschnitt sein Beginn, dazu das Ende des letzten
    const zukunft = reihe.filter((e) => e[1] > jetzt);
    verlauf = zukunft.map((e) => [runde(Math.max(0, (e[0] - jetzt) / 3600000), 3), runde(e[2], 1)]);
    if (verlauf.length) verlauf.push([runde((zukunft[zukunft.length - 1][1] - jetzt) / 3600000, 3), verlauf[verlauf.length - 1][1]]);
    if (verlauf.length) quelle = 'evcc';
    // Je Tag (Ortszeit): tiefste und höchste Temperatur aller Abschnitte, die an diesem Tag beginnen; Sonnenertrag
    if (mitEvcc) {
      let ende = -Infinity; // Schleife statt Math.max(...): kein RangeError bei langen Listen
      for (const e of reihe) if (e[1] > ende) ende = e[1];
      for (let i = 0; i < TAGE_MAX; i++) {
        const von = mitternacht(jetzt, i);
        const bis = mitternacht(jetzt, i + 1);
        if (i >= TAGE_MIN && ende < bis) break;
        let tief = Infinity;
        let hoch = -Infinity;
        for (const e of reihe) if (e[0] >= von && e[0] < bis) { if (e[2] < tief) tief = e[2]; if (e[2] > hoch) hoch = e[2]; }
        const da = hoch >= tief;
        tage.push({ beginn: von, min_c: da ? runde(tief, 1) : null, max_c: da ? runde(hoch, 1) : null, sonne_wh: sonneTag(i),
          code: null, mm: null, p: null, schnee_cm: null, auf: null, unter: null });
      }
    }
  }
  // gleiche Zeit doppelt (Abschnitte, die sich überdecken): der erste gilt
  verlauf = verlauf.filter((q, i) => i === 0 || q[0] > verlauf[i - 1][0]);
  if (verlauf.length < 2) { verlauf = null; if (quelle === 'evcc') quelle = null; }
  let hoch = null;
  let tief = null;
  if (verlauf) {
    let iH = 0;
    let iT = 0;
    verlauf.forEach((q, i) => { if (q[1] > verlauf[iH][1]) iH = i; if (q[1] < verlauf[iT][1]) iT = i; });
    hoch = { h: verlauf[iH][0], c: verlauf[iH][1] };
    tief = { h: verlauf[iT][0], c: verlauf[iT][1] };
  }
  const t0 = quelle === 'wetterdienst' && tage.length && tage[0].beginn === mitternacht(jetzt) ? tage[0] : null;
  return {
    temp: w('temp', 1),
    wolken: w('wolken', 0),
    rh: w('rh', 0),
    wind: w('wind', 1),
    taupunkt: w('taupunkt', 1),
    alt: j.alt,
    tag: tagHell !== false,
    verlauf,
    hoch,
    tief,
    tage,
    // Wetterdienst: Quelle der Vorhersage, Code jetzt, Niederschlag je Stunde und heute, Vorhersage alt (über 3 h)
    quelle,
    code: dj ? dj.code : null,
    regen,
    regen_heute: t0 && (t0.mm !== null || t0.p !== null) ? { mm: t0.mm, p: t0.p } : null,
    vorhersage_alt: quelle === 'wetterdienst' && dienst.alt === true,
  };
}

// Netz im laufenden Monat aus dem Verlauf von evcc (Form von verlaufWerte in stand.js); ohne Verlauf null.
// schnitt_ct = Kosten / Bezug × 100 auf eine Stelle; ohne Kosten oder ohne Bezug null
function netzMonat(m) {
  if (!m || typeof m !== 'object') return null;
  const n = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  const kosten = n(m.netzkosten);
  const bezug = n(m.bezug);
  return {
    kosten_eur: kosten,
    bezug_kwh: bezug,
    schnitt_ct: kosten !== null && bezug !== null && bezug > 0 ? runde((kosten / bezug) * 100, 1) : null,
    eingespeist_kwh: n(m.eingespeist),
    erloes_eur: n(m.erloes),
  };
}

function baue({ a, ev, tb, autos, autoZeiten, ringe, plan: p, wp, wpZeit, wpapp, wpappFrisch, wptage, wptageZeit, tag, E, jetzt, venus, venusZeit, wetterJetzt, tagHell, dienst, verlauf: evccVerlauf }) {
  const mitEvcc = !!ev && istObjekt(a);
  const t = tag || {};
  const z = (k) => (typeof t[k] === 'number' ? t[k] : null);
  const seit = typeof t.seit === 'number' ? t.seit : null;
  const cfg = (E && E.ladepunkte) || {};
  const lps = mitEvcc ? ladepunkte(a) : [];

  // Autos
  const detailAutos = {};
  (autos || []).forEach((eintrag, i) => {
    detailAutos[eintrag.name] = baueAuto(eintrag, autoZeiten && autoZeiten[i], a, tb && tb[eintrag.name], mitEvcc, jetzt);
  });

  // Speicher
  const akku = ringe.akku;
  const kap = mitEvcc ? zahl(ev.akku.kap_kwh) : null;
  const verlauf = p && Array.isArray(p.soc) && p.soc.length ? p.soc : null;
  let hoch = null;
  let tief = null;
  if (verlauf) {
    let iH = 0;
    let iT = 0;
    verlauf.forEach((q, i) => { if (q[1] > verlauf[iH][1]) iH = i; if (q[1] < verlauf[iT][1]) iT = i; });
    hoch = { h: verlauf[iH][0], soc: verlauf[iH][1] };
    tief = { h: verlauf[iT][0], soc: verlauf[iT][1] };
  }
  const speicher = {
    soc: akku.soc,
    w: akku.w,
    kap_kwh: kap,
    inhalt_kwh: kap !== null && akku.soc !== null ? runde((kap * akku.soc) / 100, 1) : null,
    verlauf,
    hoch,
    tief,
    heute_geladen_wh: z('akku_geladen_wh'),
    heute_entladen_wh: z('akku_entladen_wh'),
    seit,
    // Zellspannungen vom Broker der Victron-Anlage (nur mit venus in der Konfiguration; zellen_alt dann true/false)
    ...zellen(E && E.venus ? venus : undefined, venusZeit, jetzt),
  };

  // PV
  const sol = mitEvcc && a.forecast && istObjekt(a.forecast.solar) ? a.forecast.solar : null;
  const sonne = sol ? plan.baueSonne(a.forecast, jetzt) : [];
  const pv = {
    w: ringe.pv.w,
    heute_wh: z('pv_wh'),
    seit,
    erwartet_heute_wh: sol && istObjekt(sol.today) ? runde(zahl(sol.today.energy)) : null,
    erwartet_morgen_wh: sol && istObjekt(sol.tomorrow) ? runde(zahl(sol.tomorrow.energy)) : null,
    verlauf: sonne.length ? sonne : null,
    felder: null, // PV nach Modulfeldern: setzt stand.js (src/quellen/pvfelder.js), ohne pv_felder null
  };

  // Netz
  const pr = mitEvcc ? preise(a, jetzt) : null;
  let guenstig = null;
  let teuer = null;
  if (pr) {
    for (const [von, , ct] of pr) {
      if (!guenstig || ct < guenstig.ct) guenstig = { h: von, ct };
      if (!teuer || ct > teuer.ct) teuer = { h: von, ct };
    }
  }
  const str = mitEvcc && istObjekt(a.grid) && Array.isArray(a.grid.currents) ? a.grid.currents.map((x) => runde(zahl(x), 1)) : null;
  const netz = {
    w: ringe.netz.w,
    preis_ct: mitEvcc ? ev.preis_ct : null,
    preise: pr,
    guenstig,
    teuer,
    stroeme: str && str.length ? str : null,
    heute_bezug_wh: z('netz_bezug_wh'),
    heute_eingespeist_wh: z('netz_eingespeist_wh'),
    seit,
    monat: netzMonat(evccVerlauf && evccVerlauf.monat),
  };

  // Wallbox: je Ladepunkt aus der Konfiguration. steuerung (nur mit quellen.evcc): Modi aus wallbox_modi und ob die Flächen
  // gesperrt sind (evcc alt, Ladepunkt nicht eindeutig oder als Heizgerät gekennzeichnet; dieselbe Prüfung wie beim Befehl)
  const mitSteuerung = !!(E && E.quellen && typeof E.quellen.evcc === 'string' && E.quellen.evcc !== '');
  const modi = evccsteuern.modiAus(E);
  const steuerung = (name) => (mitSteuerung ? { modi, gesperrt: !mitEvcc || evccsteuern.lage(name, a, jetzt, jetzt, E).status !== 200 } : null);
  const wallbox = (Array.isArray(cfg.wallbox) ? cfg.wallbox : []).map((name) => {
    const l = lps.find((x) => titel(x.title) === titel(name));
    if (!l) return { name: titel(name), zustand: null, auto: null, w: null, modus: null, ladung_wh: null, heute_wh: null, modus_roh: null, ziel: null, steuerung: steuerung(name) };
    const w = runde(zahl(l.chargePower));
    const verbunden = l.connected === true;
    const fz = titel(l.vehicleTitle);
    return {
      name: titel(name),
      zustand: w !== null && w > 100 ? 'lädt' : verbunden ? 'angesteckt' : 'frei',
      auto: verbunden && fz !== '' ? fz : null,
      w,
      modus: typeof l.mode === 'string' && l.mode !== '' ? (Object.prototype.hasOwnProperty.call(MODUS, l.mode) ? MODUS[l.mode] : l.mode) : null,
      ladung_wh: runde(zahl(l.sessionEnergy)),
      heute_wh: runde(zahl(l.todayEnergy)),
      modus_roh: typeof l.mode === 'string' && l.mode !== '' ? l.mode : null, // so, wie evcc ihn meldet
      ziel: ladeziel(l),
      steuerung: steuerung(name),
    };
  });

  // Haus: Verbrauch wie der Ring (heute: Haus + Wärmepumpe + Wallbox, wie „Verbrauch gesamt jetzt“); Warmwasser ist darin enthalten, Wärmepumpe und Wallbox nicht
  const wwTitel = titel(cfg.warmwasser);
  const wwLp = wwTitel !== '' ? lps.find((x) => titel(x.title) === wwTitel) : null;
  const ww = wwLp ? runde(zahl(wwLp.chargePower)) : null;
  const hausW = ringe.haus.w;
  const anteil = mitEvcc ? zahl(a.greenShareHome) : null;
  const haus = {
    w: hausW,
    wp_w: ringe.wp.w,
    warmwasser_w: ww,
    wallbox_w: ringe.wall.w,
    uebrig_w: hausW === null ? null : Math.max(0, hausW - (ww || 0)),
    sonne_anteil: anteil === null ? null : runde(Math.max(0, Math.min(1, anteil)), 2),
    heute_wh: z('verbrauch_wh'),
    seit,
  };

  // Optimizer: Plan von evcc (gleiche Gültigkeit wie der Plan der Übersicht); ohne evcc kein Plan mit Grund
  const namen = Array.isArray(E && E.autos) ? E.autos.map((x) => (x && typeof x.name === 'string' ? x.name : '')) : [];
  const opt = mitEvcc ? optimizer.baue(a, jetzt, namen) : optimizer.leer(optimizer.KEIN_ERGEBNIS);
  // Autarkie aus dem Verlauf von evcc (heute, Monat, Jahr) und erwartet laut Plan bis zum Ende:
  // 1 − Netzbezug / (Verbrauch + Ladeenergie der Autos); der Netzbezug des Plans enthält das Laden der Autos, der Verbrauch gt nicht
  const v = evccVerlauf || {};
  const aut = (x) => (x && typeof x.autarkie === 'number' ? x.autarkie : null);
  const k = opt.gueltig && opt.kennzahlen ? opt.kennzahlen : null;
  opt.autarkie = {
    heute: aut(v.heute),
    monat: aut(v.monat),
    jahr: aut(v.jahr),
    plan: planAutarkie(k),
  };
  opt.netz_monat = { bezug_kwh: v.monat ? v.monat.bezug : null, kosten_eur: v.monat ? v.monat.netzkosten : null };

  return { autos: detailAutos, speicher, wp: baueWp(ringe.wp.w, wp, wpZeit, jetzt, wpAppWerte(wpapp, wpappFrisch === true, wptage, wptageZeit, jetzt)), pv, netz, wallbox, haus,
    wetter: baueWetter(wetterJetzt, tagHell, a, mitEvcc, jetzt, dienst), optimizer: opt };
}

// Ladeziel eines Ladepunkts (Prozent) nur, wenn ein Auto mit Ladestand angesteckt ist: wirksames Ziel, sonst limitSoc; sonst null
function ladeziel(l) {
  const soc = zahl(l.vehicleSoc);
  if (l.connected !== true || soc === null) return null;
  for (const k of ['effectiveLimitSoc', 'limitSoc']) {
    const x = zahl(l[k]);
    if (x !== null && x >= 1 && x <= 100) return Math.round(x);
  }
  return null;
}

// Erwartete Autarkie laut Plan (0 bis 1) aus den Kennzahlen des Optimizers; ohne gültigen Plan null
function planAutarkie(k) {
  if (!k || typeof k.bezug_kwh !== 'number' || typeof k.verbrauch_kwh !== 'number') return null;
  const nenner = k.verbrauch_kwh + (typeof k.autos_laden_kwh === 'number' ? k.autos_laden_kwh : 0);
  return nenner > 0 ? runde(Math.max(0, Math.min(1, 1 - k.bezug_kwh / nenner)), 3) : null;
}

// Block gleicher Form mit lauter null, falls baue() einmal wirft; /api/stand soll weiter antworten
function leer({ autos, E } = {}) {
  const nur = (schluessel) => Object.fromEntries(schluessel.map((k) => [k, null]));
  const detailAutos = {};
  for (const eintrag of Array.isArray(autos) ? autos : []) {
    if (eintrag && typeof eintrag.name === 'string') {
      detailAutos[eintrag.name] = nur(['soc', 'km', 'laedt', 'alt', 'stand_t', 'zustand', 'angesteckt', 'leistung_w', 'ziel', 'plan_start', 'plan_ende', 'plan_bis', 'plan_ziel', 'ladung', 'km_stand']);
    }
  }
  const namen = E && E.ladepunkte && Array.isArray(E.ladepunkte.wallbox) ? E.ladepunkte.wallbox : [];
  return {
    autos: detailAutos,
    speicher: nur(['soc', 'w', 'kap_kwh', 'inhalt_kwh', 'verlauf', 'hoch', 'tief', 'heute_geladen_wh', 'heute_entladen_wh', 'seit',
      'zelle_min_v', 'zelle_max_v', 'spannung_v', 'zellen_alt']),
    wp: nur(['w', 'waerme_w', 'cop', 'vorlauf', 'ruecklauf', 'aussen', 'verdichter_hz', 'warmwasser', 'abtauen', 'betriebsart', 'alt', ...WPAPP_FELDER]),
    pv: nur(['w', 'heute_wh', 'seit', 'erwartet_heute_wh', 'erwartet_morgen_wh', 'verlauf', 'felder']),
    netz: nur(['w', 'preis_ct', 'preise', 'guenstig', 'teuer', 'stroeme', 'heute_bezug_wh', 'heute_eingespeist_wh', 'seit', 'monat']),
    wallbox: namen.map((name) => ({ name: titel(name), ...nur(['zustand', 'auto', 'w', 'modus', 'ladung_wh', 'heute_wh', 'modus_roh', 'ziel', 'steuerung']) })),
    haus: nur(['w', 'wp_w', 'warmwasser_w', 'wallbox_w', 'uebrig_w', 'sonne_anteil', 'heute_wh', 'seit']),
    wetter: nur(['temp', 'wolken', 'rh', 'wind', 'taupunkt', 'alt', 'tag', 'verlauf', 'hoch', 'tief', 'tage', 'quelle', 'code', 'regen', 'regen_heute', 'vorhersage_alt']),
    optimizer: null,
  };
}

module.exports = { baue, leer, zeitMs };
