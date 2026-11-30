'use strict';
// Abfallkalender (iCal-Abo des Entsorgers): neben dem Wetterdienst (Open-Meteo) die zweite von genau zwei Adressen im Internet, die der Dienst abruft.
// Die Adresse ist geheim (persönliche Kennungen): sie kommt nur aus der Umgebungsvariablen ABFALL_ADRESSE und erscheint
// nie im Stand, im Protokoll, in Meldungen oder Fehlertexten. Aus dem Kalender werden nur Datum und Bezeichnung (SUMMARY)
// übernommen; LOCATION, DESCRIPTION, URL, CONTACT, UID usw. werden verworfen (dort steht die Anschrift).
// Abruf beim Start und danach alle 12 Stunden, nach einem Fehlschlag nach 30 Minuten wieder; Zeitgrenze 15 s, höchstens
// 512 kB, nur Status 200, keiner Weiterleitung wird gefolgt (src/abruf.js folgt nie). Die letzte gute Liste (nicht der
// Rohtext) steht in <daten.ordner>/abfall.json (Nebendatei, dann umbenennen) und wird beim Start gelesen. Wirft nie.
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTE = 512 * 1024;
const ZEITGRENZE_MS = 15000;
const TAKT_MS = 12 * 3600000;
const WIEDER_MS = 30 * 60000;
const ALT_MS = 3 * 24 * 3600000;
const MAX_TERMINE = 20;
const MAX_ART = 40;
const DATEI_MAX_BYTE = 16384;
const TAG = /^(\d{4})-(\d{2})-(\d{2})$/;
const STEUER = /[\u0000-\u001f\u007f-\u009f]/g;
const STEUER_EIN = /[\u0000-\u001f\u007f-\u009f]/;
const MELDUNG = 'Abfallkalender: Abruf ohne Ergebnis';

const zwei = (n) => String(n).padStart(2, '0');
const tagVon = (d) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);

// gültiges Kalenderdatum als JJJJ-MM-TT, sonst null
function datum(j, m, t) {
  const y = Number(j); const mo = Number(m); const d = Number(t);
  if (mo < 1 || mo > 12 || d < 1) return null;
  const tage = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (d > tage) return null;
  return `${j}-${m}-${t}`;
}

// Tag eines DTSTART-Wertes: ganztägig JJJJMMTT; JJJJMMTTThhmmssZ → Tag in Ortszeit; JJJJMMTTThhmmss (TZID/ohne Zone) → angegebener Tag
function tagAus(wert) {
  let m = /^(\d{4})(\d{2})(\d{2})$/.exec(wert);
  if (m) return datum(m[1], m[2], m[3]);
  m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(wert);
  if (m) {
    if (!datum(m[1], m[2], m[3]) || Number(m[4]) > 23 || Number(m[5]) > 59 || Number(m[6]) > 60) return null;
    return tagVon(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]))));
  }
  m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/.exec(wert);
  if (m && Number(m[4]) <= 23 && Number(m[5]) <= 59 && Number(m[6]) <= 60) return datum(m[1], m[2], m[3]);
  return null;
}

// SUMMARY entwerten (\, \; \n \\), Steuerzeichen raus, Leerraum zusammenfassen, höchstens 40 Zeichen
function artAus(wert) {
  const t = wert.replace(/\\([\\,;nN])/g, (_, c) => (c === 'n' || c === 'N' ? ' ' : c)).replace(STEUER, ' ').replace(/\s+/g, ' ').trim();
  return t.slice(0, MAX_ART).trim();
}

// Zeile „NAME;PARAM=…:WERT“ → [NAME, WERT]; der Doppelpunkt in Anführungszeichen (TZID="…:…") zählt nicht
function teile(zeile) {
  let inQ = false;
  for (let i = 0; i < zeile.length; i++) {
    const c = zeile[i];
    if (c === '"') inQ = !inQ;
    else if (c === ':' && !inQ) return [zeile.slice(0, i).split(';')[0].trim().toUpperCase(), zeile.slice(i + 1)];
  }
  return null;
}

const istKalender = (text) => typeof text === 'string' && text.length <= MAX_BYTE && /(^|[\r\n])BEGIN:VCALENDAR\s*([\r\n]|$)/i.test(text);

// lese(text, jetztMs) → [{art, tag}] sortiert, nur heute und später, höchstens 20; nie werfen
function lese(text, jetztMs) {
  try {
    if (!istKalender(text) || !istZahl(jetztMs)) return [];
    const heute = tagVon(new Date(jetztMs));
    const zeilen = text.replace(/\r\n|\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    const aus = [];
    let ev = null;
    let innen = 0; // Tiefe eingeschachtelter Teile im Termin (VALARM): ihre Zeilen gehören nicht zum Termin
    for (const z of zeilen) {
      const p = teile(z);
      if (!p) continue;
      const [name, wert] = p;
      const was = wert.trim().toUpperCase();
      if (name === 'BEGIN' && was === 'VEVENT') { ev = { tag: null, art: null, abgesagt: false }; innen = 0; }
      else if (name === 'BEGIN' && ev) innen++;
      else if (name === 'END' && was === 'VEVENT') {
        if (ev && !ev.abgesagt && ev.tag && ev.art && ev.tag >= heute) aus.push({ art: ev.art, tag: ev.tag });
        ev = null;
      } else if (name === 'END' && ev) innen = Math.max(0, innen - 1);
      else if (ev && innen === 0) {
        if (name === 'DTSTART' && ev.tag === null) ev.tag = tagAus(wert.trim()) || false;
        else if (name === 'SUMMARY' && ev.art === null) ev.art = artAus(wert) || false;
        else if (name === 'STATUS' && was === 'CANCELLED') ev.abgesagt = true;
      }
    }
    const gesehen = new Set();
    return aus.filter((x) => { const k = `${x.tag}|${x.art}`; if (gesehen.has(k)) return false; gesehen.add(k); return true; })
      .sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0)).slice(0, MAX_TERMINE);
  } catch { return []; }
}

// Sorte aus der Bezeichnung: rest, bio, gelb, papier oder sonst
function sorte(art) {
  const a = String(art == null ? '' : art).toLowerCase();
  if (a.includes('rest')) return 'rest';
  if (a.includes('bio')) return 'bio';
  if (a.includes('gelb') || a.includes('wertstoff')) return 'gelb';
  if (a.includes('papier') || a.includes('pappe')) return 'papier';
  return 'sonst';
}

// Tage von heute bis zum Tag (Kalendertage, unabhängig von der Sommerzeit)
function tageBis(heute, tag) {
  const a = TAG.exec(heute); const b = TAG.exec(tag);
  return Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
}

// Stand: {termine: [{art, tag, in_tagen, sorte}], alt} oder null, wenn es nie Daten gab
function stand(daten, jetzt) {
  if (!daten || !Array.isArray(daten.termine) || !istZahl(jetzt)) return null;
  const heute = tagVon(new Date(jetzt));
  const termine = daten.termine.filter((x) => x && typeof x.tag === 'string' && TAG.test(x.tag) && x.tag >= heute && typeof x.art === 'string')
    .map((x) => ({ art: x.art, tag: x.tag, in_tagen: tageBis(heute, x.tag), sorte: sorte(x.art) }));
  return { termine, alt: !istZahl(daten.t) || jetzt - daten.t > ALT_MS };
}

// Adresse aus der Umgebung: nur https://…; für lokale Läufe mit VORLAGEN=1 auch http://127.0.0.1…; sonst null
function adresse(umgebung) {
  const a = umgebung && typeof umgebung.ABFALL_ADRESSE === 'string' ? umgebung.ABFALL_ADRESSE.trim() : '';
  let u;
  try { u = new URL(a); } catch { return null; }
  if (u.username || u.password || !u.hostname) return null;
  if (u.protocol === 'https:' && a.startsWith('https://')) return a;
  if (u.protocol === 'http:' && umgebung.VORLAGEN === '1' && u.hostname === '127.0.0.1' && a.startsWith('http://127.0.0.1')) return a;
  return null;
}

function liesDatei(datei) {
  try {
    if (fs.statSync(datei).size > DATEI_MAX_BYTE) return null;
    const o = JSON.parse(fs.readFileSync(datei, 'utf8'));
    if (!o || typeof o !== 'object' || Array.isArray(o) || !istZahl(o.t) || !Array.isArray(o.termine) || o.termine.length > MAX_TERMINE) return null;
    const ok = o.termine.every((x) => x && typeof x.art === 'string' && x.art !== '' && x.art.length <= MAX_ART && !STEUER_EIN.test(x.art)
      && typeof x.tag === 'string' && TAG.test(x.tag));
    return ok ? { t: o.t, termine: o.termine.map((x) => ({ art: x.art, tag: x.tag })) } : null;
  } catch { return null; }
}

// starte({adresse, ordner, hole, log}) → {daten() → {t, termine} | null, stopp()}
function starte({ adresse: url, ordner, hole, log }) {
  const datei = typeof ordner === 'string' && ordner !== '' ? path.join(ordner, 'abfall.json') : null;
  let daten = datei ? liesDatei(datei) : null;
  let gut; // undefined = noch unbekannt
  let timer = null;
  let gestoppt = false;
  const melde = (t) => { try { if (log) log(t); } catch { /* Protokoll darf nie stören */ } };

  function schreibe() {
    if (!datei) return;
    const neu = `${datei}.neu`;
    try {
      fs.writeFileSync(neu, JSON.stringify(daten));
      fs.renameSync(neu, datei);
    } catch {
      try { fs.unlinkSync(neu); } catch { /* nichts liegt dort */ }
    }
  }
  function plane(ms) {
    if (gestoppt) return;
    timer = setTimeout(() => { timer = null; lauf(); }, ms);
  }
  async function lauf() {
    let a = null;
    try { a = await hole(url, ZEITGRENZE_MS, MAX_BYTE); } catch { a = null; } // Fehlertexte (mit Adresse) werden nie weitergegeben
    if (gestoppt) return;
    let text = null;
    try { text = a && a.status === 200 && Buffer.isBuffer(a.roh) && a.roh.length <= MAX_BYTE ? a.roh.toString('utf8') : null; } catch { text = null; }
    if (text !== null && istKalender(text)) {
      daten = { t: Date.now(), termine: lese(text, Date.now()) };
      schreibe();
      gut = true;
      plane(TAKT_MS);
    } else {
      if (gut !== false) melde(MELDUNG);
      gut = false;
      plane(WIEDER_MS);
    }
  }
  lauf().catch(() => { /* nie */ });

  return {
    daten: () => (daten ? { t: daten.t, termine: daten.termine.map((x) => ({ ...x })) } : null),
    stopp() { gestoppt = true; clearTimeout(timer); timer = null; },
  };
}

module.exports = { lese, sorte, stand, adresse, starte, MAX_BYTE };
