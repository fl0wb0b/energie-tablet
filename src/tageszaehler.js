'use strict';
// Tageszähler: evcc liefert für PV, Akku und Netz keine Zählerstände. Bei jedem Lauf (aus stand.baue) wird
// Leistung × Zeit seit dem letzten Lauf aufsummiert. Lücken über 60 s zählen nicht, um Mitternacht (Ortszeit)
// beginnt es bei 0. Der Stand wird jede Minute nach <ordner>/tageszaehler.json geschrieben (Nebendatei, dann
// umbenennen) und beim Start gelesen, wenn er vom selben Tag ist. Wirft nie.
// Vorzeichen wie in evcc: Akku positiv = Entladen, Netz positiv = Bezug.
const fs = require('node:fs');
const path = require('node:path');

const LUECKE_MS = 60000;
const SCHREIBEN_MS = 60000;
const MAX_BYTE = 4096;
const QUELLEN = ['pv', 'verbrauch', 'akku', 'netz'];
const FELDER = ['pv', 'verbrauch', 'akku_geladen', 'akku_entladen', 'netz_bezug', 'netz_eingespeist'];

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
    return { tag: o.tag, wh, seit: istZahl(o.seit) ? o.seit : null, letzte };
  } catch { return null; }
}

function erstelle({ ordner, jetzt = Date.now() } = {}) {
  const datei = typeof ordner === 'string' && ordner !== '' ? path.join(ordner, 'tageszaehler.json') : null;
  let z = (datei && lies(datei, tagVon(jetzt))) || { tag: null, wh: leer(), seit: null, letzte: Object.fromEntries(QUELLEN.map((q) => [q, null])) };
  let geschrieben = null;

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

  // leistungen: {pv, haus, akku, netz} in W (null = gerade nicht bekannt)
  function lauf(leistungen, ms) {
    try {
      if (!istZahl(ms)) return;
      const l = leistungen || {};
      const tag = tagVon(ms);
      let ab = -Infinity; // nur Zeit ab hier zählt (nach einem Tageswechsel: ab Mitternacht)
      if (z.tag === null) {
        z.tag = tag;
        z.seit = ms;
      } else if (z.tag !== tag) {
        const m0 = mitternacht(ms);
        // Den Wechsel gesehen, wenn ein Lauf höchstens 60 s vor jetzt (und vor Mitternacht) lag
        const gesehen = QUELLEN.some((q) => istZahl(z.letzte[q]) && z.letzte[q] < m0 && ms - z.letzte[q] <= LUECKE_MS);
        z = { tag, wh: leer(), seit: gesehen ? null : ms, letzte: gesehen ? z.letzte : Object.fromEntries(QUELLEN.map((q) => [q, null])) };
        ab = m0;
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
      if (geschrieben === null || ms - geschrieben >= SCHREIBEN_MS) schreibe(ms);
    } catch { /* der Zähler darf den Stand nie stören */ }
  }

  // Stand in Wh (auf 0,1 gerundet); seit = Beginn der Zählung, wenn nicht ab Mitternacht gezählt (sonst null)
  function stand(ms) {
    if (z.tag === null || z.tag !== tagVon(ms)) return { ...Object.fromEntries(FELDER.map((f) => [`${f}_wh`, null])), seit: null };
    return { ...Object.fromEntries(FELDER.map((f) => [`${f}_wh`, Math.round(z.wh[f] * 10) / 10])), seit: z.seit };
  }

  return { lauf, stand };
}

module.exports = { erstelle };
