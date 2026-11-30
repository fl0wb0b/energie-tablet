'use strict';
// Tageszähler: evcc liefert für PV, Akku und Netz keine Zählerstände. Bei jedem Lauf (aus stand.baue) wird
// Leistung × Zeit seit dem letzten Lauf aufsummiert. Lücken über 60 s zählen nicht, um Mitternacht (Ortszeit)
// beginnt es bei 0. Der Stand wird jede Minute nach <ordner>/tageszaehler.json geschrieben (Nebendatei, dann
// umbenennen) und beim Start gelesen, wenn er vom selben Tag ist. Wirft nie.
// Dazu Zählerstände (kWh, etwa der Gesamtzähler eines PV-Wechselrichters der Venus, Schlüssel wie „pvinverter/32“): je Lauf der
// aktuelle Stand (null = gerade nicht sicher bekannt). Der letzte Stand vor Mitternacht ist der Stand zu Tagesbeginn, wenn der
// Lauf höchstens 60 s vor dem ersten Lauf nach Mitternacht lag; sonst bleibt „heute“ für diesen Tag null.
// Ein Zählerstand, der kleiner ist als der zuletzt bekannte desselben Tages, wird verworfen (Ausreißer wie eine einzelne 0 kurz vor
// Mitternacht dürfen den Tagesbeginn nicht auf 0 setzen). Beim Tageswechsel wird sofort gespeichert; Zähler, die seit dem letzten
// Tageswechsel nie mehr gemeldet wurden (Umbau der Einstellungen), fallen dann heraus, damit die Obergrenze nicht volläuft.
// Vorzeichen wie in evcc: Akku positiv = Entladen, Netz positiv = Bezug.
const fs = require('node:fs');
const path = require('node:path');

const LUECKE_MS = 60000;
const SCHREIBEN_MS = 60000;
const MAX_BYTE = 4096;
const QUELLEN = ['pv', 'verbrauch', 'akku', 'netz'];
const FELDER = ['pv', 'verbrauch', 'akku_geladen', 'akku_entladen', 'netz_bezug', 'netz_eingespeist'];
const ZAEHLER_MAX = 16;
const SCHLUESSEL = /^[a-z]{1,20}\/[0-9]{1,4}$/;
const HEUTE_MAX_KWH = 10000; // mehr an einem Tag: Zähler getauscht oder Unsinn

const zwei = (n) => String(n).padStart(2, '0');
const tagVon = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; };
const mitternacht = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const leer = () => Object.fromEntries(FELDER.map((f) => [f, 0]));

function lies(datei, heute) {
  try {
    if (fs.statSync(datei).size > MAX_BYTE) return null; // nie eine unerwartet große Datei lesen
    const o = JSON.parse(fs.readFileSync(datei, 'utf8'));
    if (!o || typeof o !== 'object' || Array.isArray(o) || o.tag !== heute) return null;
    if (!o.wh || typeof o.wh !== 'object') return null;
    const wh = leer();
    for (const f of FELDER) {
      if (!istZahl(o.wh[f]) || o.wh[f] < 0) return null;
      wh[f] = o.wh[f];
    }
    const letzte = {};
    for (const q of QUELLEN) letzte[q] = o.letzte && istZahl(o.letzte[q]) ? o.letzte[q] : null;
    const zaehler = {};
    if (o.zaehler && typeof o.zaehler === 'object' && !Array.isArray(o.zaehler)) {
      for (const [k, e] of Object.entries(o.zaehler).slice(0, ZAEHLER_MAX)) {
        if (!SCHLUESSEL.test(k) || !e || typeof e !== 'object') continue;
        zaehler[k] = { beginn: istZahl(e.beginn) ? e.beginn : null, stand: istZahl(e.stand) ? e.stand : null, t: istZahl(e.t) ? e.t : null };
      }
    }
    return { tag: o.tag, wh, seit: istZahl(o.seit) ? o.seit : null, letzte, zaehler };
  } catch { return null; }
}

function erstelle({ ordner, jetzt = Date.now() } = {}) {
  const datei = typeof ordner === 'string' && ordner !== '' ? path.join(ordner, 'tageszaehler.json') : null;
  let z = (datei && lies(datei, tagVon(jetzt))) || { tag: null, wh: leer(), seit: null, letzte: Object.fromEntries(QUELLEN.map((q) => [q, null])), zaehler: {} };
  let geschrieben = null;
  let gemeldet = new Set(); // Zähler, die seit dem letzten Tageswechsel (oder Start) gemeldet wurden, auch ohne Wert

  function schreibe(ms) {
    geschrieben = ms;
    if (!datei) return;
    const neu = `${datei}.neu`;
    try {
      fs.writeFileSync(neu, JSON.stringify(z));
      fs.renameSync(neu, datei);
    } catch {
      try { fs.unlinkSync(neu); } catch { /* nichts liegt dort */ }
    }
  }

  // leistungen: {pv, haus, akku, netz} in W (null = gerade nicht bekannt); staende (optional): {Schlüssel: kWh | null}
  function lauf(leistungen, ms, staende) {
    try {
      if (!istZahl(ms)) return;
      const l = leistungen || {};
      const tag = tagVon(ms);
      let ab = -Infinity; // nur Zeit ab hier zählt (nach einem Tageswechsel: ab Mitternacht)
      let wechsel = false;
      if (z.tag === null) {
        z.tag = tag;
        z.seit = ms;
      } else if (z.tag !== tag) {
        const m0 = mitternacht(ms);
        // Den Wechsel gesehen, wenn ein Lauf höchstens 60 s vor jetzt (und vor Mitternacht) lag
        const gesehen = QUELLEN.some((q) => istZahl(z.letzte[q]) && z.letzte[q] < m0 && ms - z.letzte[q] <= LUECKE_MS);
        // Zählerstände: der letzte sichere Stand vor Mitternacht (höchstens 60 s vor jetzt) ist der Stand zu Tagesbeginn
        const zaehler = {};
        const jetztGemeldet = staende && typeof staende === 'object' ? Object.keys(staende) : [];
        for (const [k, e] of Object.entries(z.zaehler || {})) {
          if (!gemeldet.has(k) && !jetztGemeldet.includes(k)) continue; // nie mehr gemeldet: verwerfen
          const gilt = istZahl(e.stand) && istZahl(e.t) && e.t < m0 && ms - e.t <= LUECKE_MS;
          zaehler[k] = { beginn: gilt ? e.stand : null, stand: e.stand, t: e.t };
        }
        z = { tag, wh: leer(), seit: gesehen ? null : ms, letzte: gesehen ? z.letzte : Object.fromEntries(QUELLEN.map((q) => [q, null])), zaehler };
        ab = m0;
        wechsel = true;
        gemeldet = new Set();
      }
      if (staende && typeof staende === 'object') {
        if (!z.zaehler) z.zaehler = {};
        for (const [k, v] of Object.entries(staende)) {
          if (!SCHLUESSEL.test(k)) continue;
          gemeldet.add(k);
          if (!z.zaehler[k]) {
            if (Object.keys(z.zaehler).length >= ZAEHLER_MAX) continue;
            z.zaehler[k] = { beginn: null, stand: null, t: null };
          }
          const e = z.zaehler[k];
          if (!istZahl(v) || v < 0) continue;
          if (istZahl(e.stand) && istZahl(e.t) && v < e.stand && tagVon(e.t) === tag) continue; // kleiner als vorher am selben Tag: Ausreißer
          e.stand = v;
          e.t = ms;
        }
      }
      for (const q of QUELLEN) {
        const w = l[q];
        if (!istZahl(w)) continue;
        const vorher = z.letzte[q];
        if (istZahl(vorher) && ms > vorher && ms - vorher <= LUECKE_MS) {
          const wh = (w * (ms - Math.max(vorher, ab))) / 3600000;
          if (q === 'pv' || q === 'verbrauch') z.wh[q] += Math.max(0, wh);
          else if (q === 'akku') z.wh[wh > 0 ? 'akku_entladen' : 'akku_geladen'] += Math.abs(wh);
          else z.wh[wh > 0 ? 'netz_bezug' : 'netz_eingespeist'] += Math.abs(wh);
        }
        z.letzte[q] = ms;
      }
      if (wechsel || geschrieben === null || ms - geschrieben >= SCHREIBEN_MS) schreibe(ms);
    } catch { /* der Zähler darf den Stand nie stören */ }
  }

  // Stand in Wh (auf 0,1 gerundet); seit = Beginn der Zählung, wenn nicht ab Mitternacht gezählt (sonst null)
  function stand(ms) {
    if (z.tag === null || z.tag !== tagVon(ms)) return { ...Object.fromEntries(FELDER.map((f) => [`${f}_wh`, null])), seit: null };
    return { ...Object.fromEntries(FELDER.map((f) => [`${f}_wh`, Math.round(z.wh[f] * 10) / 10])), seit: z.seit };
  }

  // Ertrag heute je Zählerstand (kWh, auf 0,001 gerundet): letzter Stand − Stand zu Tagesbeginn; ohne Tagesbeginn null
  function heute(ms) {
    const aus = {};
    try {
      const gleich = z.tag !== null && z.tag === tagVon(ms);
      for (const [k, e] of Object.entries(z.zaehler || {})) {
        const d = gleich && istZahl(e.beginn) && istZahl(e.stand) ? e.stand - e.beginn : null;
        aus[k] = d !== null && d >= 0 && d <= HEUTE_MAX_KWH ? Math.round(d * 1000) / 1000 : null;
      }
    } catch { /* nie werfen */ }
    return aus;
  }

  return { lauf, stand, heute };
}

module.exports = { erstelle };
