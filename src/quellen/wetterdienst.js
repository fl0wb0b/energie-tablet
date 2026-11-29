'use strict';
// Quelle Wetterdienst (Open-Meteo, Modell dwd_icon_seamless): formt die Antwort in die wenigen Größen um, die die Anzeige
// braucht. Reine Funktionen, kein Abruf, wirft nie. Zeiten der Antwort sind Ortszeit („JJJJ-MM-TTThh:mm“, timezone
// Europe/Berlin) und werden mit der Zeitzone des Dienstes (TZ=Europe/Berlin) in ms umgerechnet. latitude, longitude,
// elevation und alles Übrige der Antwort werden verworfen. Wind in m/s, Niederschlag in mm, Schnee in cm.
// Die Abruf-Adresse ist geheim (Koordinaten des Hauses): sie steht nur in der Umgebung (WETTER_ADRESSE) und wird hier
// nur geprüft, nie gespeichert oder ausgegeben.

const { istObjekt } = require('./hilfen.js');

const MAX_STUNDEN = 240;
const MAX_TAGE = 10;
const RECHNER = 'api.open-meteo.com';
const H_MS = 3600000;

// Grenzen je Größe: [min, max, ganz]; außerhalb (oder kein Zahlwert) → null
const G = {
  temp: [-60, 60, false],
  mm: [0, 500, false],
  schnee: [0, 500, false],
  p: [0, 100, false],
  code: [0, 99, true],
  wolken: [0, 100, false],
  rh: [0, 100, false],
  wind: [0, 100, false],
  boeen: [0, 150, false],
};
// Felder je Eintrag: [eigener Name, Name bei Open-Meteo, Grenze]
const JETZT = [['temp', 'temperature_2m', 'temp'], ['rh', 'relative_humidity_2m', 'rh'], ['mm', 'precipitation', 'mm'],
  ['code', 'weather_code', 'code'], ['wolken', 'cloud_cover', 'wolken'], ['wind', 'wind_speed_10m', 'wind'], ['boeen', 'wind_gusts_10m', 'boeen']];
const STUNDE = [['temp', 'temperature_2m', 'temp'], ['mm', 'precipitation', 'mm'], ['p', 'precipitation_probability', 'p'],
  ['schnee', 'snowfall', 'schnee'], ['code', 'weather_code', 'code'], ['wolken', 'cloud_cover', 'wolken'], ['wind', 'wind_speed_10m', 'wind']];
const TAG = [['code', 'weather_code', 'code'], ['max', 'temperature_2m_max', 'temp'], ['min', 'temperature_2m_min', 'temp'],
  ['mm', 'precipitation_sum', 'mm'], ['p', 'precipitation_probability_max', 'p'], ['schnee', 'snowfall_sum', 'schnee'],
  ['boeen', 'wind_gusts_10m_max', 'boeen']];

function grenze(x, art) {
  const [min, max, ganz] = G[art];
  if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max) return null;
  if (ganz && !Number.isInteger(x)) return null;
  return x;
}

// Ortszeit „JJJJ-MM-TT“ oder „JJJJ-MM-TTThh:mm“ → ms (Zeitzone des Dienstes); sonst null
const ZEIT = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;
function ortszeit(text) {
  if (typeof text !== 'string') return null;
  const m = ZEIT.exec(text);
  if (!m) return null;
  const [j, mo, t, h, mi] = [m[1], m[2], m[3], m[4] || '0', m[5] || '0'].map(Number);
  if (mo < 1 || mo > 12 || t < 1 || t > 31 || h > 23 || mi > 59) return null;
  const d = new Date(j, mo - 1, t, h, mi, 0, 0);
  // kein Überlauf (31.02. o. Ä.)
  if (d.getFullYear() !== j || d.getMonth() !== mo - 1 || d.getDate() !== t) return null;
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

function eintrag(quelle, felder, i) {
  const o = {};
  for (const [name, fremd, art] of felder) {
    const reihe = quelle[fremd];
    o[name] = grenze(i === null ? reihe : Array.isArray(reihe) ? reihe[i] : undefined, art);
  }
  return o;
}

// Liste nach Zeit sortiert, gleiche Zeit nur einmal (die erste), höchstens max Einträge
function ordne(liste, max) {
  liste.sort((a, b) => a.t - b.t);
  const aus = [];
  for (const e of liste) {
    if (aus.length && aus[aus.length - 1].t === e.t) continue;
    aus.push(e);
    if (aus.length >= max) break;
  }
  return aus;
}

// json: Antwort von Open-Meteo; jetztMs: Stunden länger als einen Tag vorbei und weiter als 10 Tage voraus entfallen
// Rückgabe {jetzt: {t, temp, rh, mm, code, wolken, wind, boeen, tag} | null, stunden: [{t, temp, mm, p, schnee, code, wolken, wind}],
//   tage: [{t, code, max, min, mm, p, schnee, boeen, auf, unter}]} oder null (keine verwertbare Antwort)
function lese(json, jetztMs) {
  try {
    if (!istObjekt(json)) return null;
    const jetzt = Number.isFinite(jetztMs) ? jetztMs : Date.now();
    let j = null;
    const c = json.current;
    if (istObjekt(c)) {
      const t = ortszeit(c.time);
      if (t !== null && t >= jetzt - 24 * H_MS && t <= jetzt + H_MS) {
        j = { t, ...eintrag(c, JETZT, null), tag: c.is_day === 1 ? true : c.is_day === 0 ? false : null };
      }
    }
    const stunden = [];
    const h = json.hourly;
    if (istObjekt(h) && Array.isArray(h.time)) {
      const n = Math.min(h.time.length, 4 * MAX_STUNDEN);
      for (let i = 0; i < n; i++) {
        const t = ortszeit(h.time[i]);
        if (t === null || t < jetzt - 24 * H_MS || t > jetzt + MAX_TAGE * 24 * H_MS) continue;
        stunden.push({ t, ...eintrag(h, STUNDE, i) });
      }
    }
    const tage = [];
    const d = json.daily;
    if (istObjekt(d) && Array.isArray(d.time)) {
      const n = Math.min(d.time.length, 4 * MAX_TAGE);
      for (let i = 0; i < n; i++) {
        const t = ortszeit(d.time[i]);
        if (t === null || t < jetzt - 2 * 24 * H_MS || t > jetzt + MAX_TAGE * 24 * H_MS) continue;
        const e = { t, ...eintrag(d, TAG, i) };
        e.auf = ortszeit(Array.isArray(d.sunrise) ? d.sunrise[i] : null);
        e.unter = ortszeit(Array.isArray(d.sunset) ? d.sunset[i] : null);
        if (e.max !== null && e.min !== null && e.min > e.max) { e.max = null; e.min = null; }
        tage.push(e);
      }
    }
    const aus = { jetzt: j, stunden: ordne(stunden, MAX_STUNDEN), tage: ordne(tage, MAX_TAGE) };
    if (!aus.jetzt && !aus.stunden.length && !aus.tage.length) return null;
    return aus;
  } catch { return null; }
}

// Gespeicherte Auswertung (eigene Form, aus wetterdienst.json) erneut prüfen; gleiche Grenzen wie lese()
function pruefe(daten) {
  try {
    if (!istObjekt(daten)) return null;
    const zeit = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    const eigen = (o, felder) => Object.fromEntries(felder.map(([name, , art]) => [name, grenze(o[name], art)]));
    let j = null;
    if (istObjekt(daten.jetzt) && zeit(daten.jetzt.t) !== null) {
      j = { t: daten.jetzt.t, ...eigen(daten.jetzt, JETZT), tag: typeof daten.jetzt.tag === 'boolean' ? daten.jetzt.tag : null };
    }
    const stunden = (Array.isArray(daten.stunden) ? daten.stunden.slice(0, 4 * MAX_STUNDEN) : [])
      .filter((e) => istObjekt(e) && zeit(e.t) !== null).map((e) => ({ t: e.t, ...eigen(e, STUNDE) }));
    const tage = (Array.isArray(daten.tage) ? daten.tage.slice(0, 4 * MAX_TAGE) : [])
      .filter((e) => istObjekt(e) && zeit(e.t) !== null).map((e) => {
        const x = { t: e.t, ...eigen(e, TAG), auf: zeit(e.auf), unter: zeit(e.unter) };
        if (x.max !== null && x.min !== null && x.min > x.max) { x.max = null; x.min = null; }
        return x;
      });
    const aus = { jetzt: j, stunden: ordne(stunden, MAX_STUNDEN), tage: ordne(tage, MAX_TAGE) };
    if (!aus.jetzt && !aus.stunden.length && !aus.tage.length) return null;
    return aus;
  } catch { return null; }
}

// Abruf-Adresse aus der Umgebung: nur https://api.open-meteo.com/… (ohne Zugangsdaten, ohne eigenen Port);
// mit lokal (nur VORLAGEN=1, Nachbildung) zusätzlich http://127.0.0.1:<port>/…. Rückgabe die Adresse oder null.
function adresse(text, { lokal = false } = {}) {
  if (typeof text !== 'string' || text === '' || text.length > 2000 || /\s/.test(text)) return null;
  let u;
  try { u = new URL(text); } catch { return null; }
  if (u.username || u.password || u.hash) return null;
  if (u.protocol === 'https:' && u.hostname === RECHNER && u.port === '') return text;
  if (lokal && u.protocol === 'http:' && u.hostname === '127.0.0.1') return text;
  return null;
}

// Letzter guter Abruf {t, daten}: bis 3 h frisch, bis 24 h noch verwendet, aber alt (grau); danach null
const FRISCH_MS = 3 * H_MS;
const VERWENDBAR_MS = 24 * H_MS;
function auswahl(gespeichert, jetztMs) {
  if (!istObjekt(gespeichert) || typeof gespeichert.t !== 'number' || !Number.isFinite(gespeichert.t) || !istObjekt(gespeichert.daten)) return null;
  const alter = jetztMs - gespeichert.t;
  if (!(alter <= VERWENDBAR_MS)) return null;
  return { daten: gespeichert.daten, alt: alter > FRISCH_MS };
}

// Taupunkt (Magnus-Formel) aus Temperatur und Luftfeuchte; ohne beide null
function taupunkt(c, rh) {
  if (typeof c !== 'number' || typeof rh !== 'number' || !(rh > 0)) return null;
  const g = Math.log(rh / 100) + (17.62 * c) / (243.12 + c);
  const tp = (243.12 * g) / (17.62 - g);
  return Number.isFinite(tp) ? Math.round(tp * 10) / 10 : null;
}

// Schnee: Schneefall in cm (Wasser = cm × 10 / 7 mm) macht mindestens die Hälfte des Niederschlags aus
function istSchnee(mm, cm) {
  if (typeof cm !== 'number' || !(cm > 0)) return false;
  const wasser = (cm * 10) / 7;
  return typeof mm !== 'number' || wasser >= mm / 2;
}

// Werte für „jetzt“: aus current, solange es höchstens 90 Minuten alt ist, sonst aus der laufenden Stunde (ohne Luftfeuchte);
// Tag/Nacht aus is_day bzw. Sonnenauf- und -untergang des Tages. Rückgabe {temp, rh, wolken, wind, code, tag} oder null
function jetztWerte(daten, jetztMs) {
  if (!istObjekt(daten)) return null;
  const c = istObjekt(daten.jetzt) && Math.abs(jetztMs - daten.jetzt.t) <= 1.5 * H_MS ? daten.jetzt : null;
  const stunden = Array.isArray(daten.stunden) ? daten.stunden : [];
  let h = null;
  for (const e of stunden) if (e.t <= jetztMs && jetztMs < e.t + H_MS) { h = e; break; }
  const q = c || h;
  if (!q) return null;
  let tag = c && typeof c.tag === 'boolean' ? c.tag : null;
  if (tag === null) {
    const t = (Array.isArray(daten.tage) ? daten.tage : []).find((x) => x.t <= jetztMs && jetztMs < x.t + 24 * H_MS);
    if (t && typeof t.auf === 'number' && typeof t.unter === 'number') tag = jetztMs >= t.auf && jetztMs < t.unter;
  }
  return { temp: q.temp, rh: c ? c.rh : null, wolken: q.wolken, wind: q.wind, code: q.code, tag };
}

module.exports = { lese, pruefe, adresse, ortszeit, auswahl, jetztWerte, taupunkt, istSchnee, MAX_STUNDEN, MAX_TAGE };
