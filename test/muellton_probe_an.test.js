'use strict';
// Prüfmodus (mit diagnose und abfallheute) im Ablauf der Seite (seite/daten.mjs) mit nachgebildetem Browser: virtuelle Uhr, Zeitgeber, Abruf und ein
// Wegwerf-DOM. Geprüft werden Start, Ruhen, Aufwachen, Abruftakt, Drossel und die Fahrzeugbilder (ohne Nachladen).
// Die Szenarien bauen aufeinander auf (die Seite hat Zustand), daher läuft alles in EINEM Test.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const tag = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'stand_tag.json'), 'utf8'));
tag.abfall = { termine: [{ art: 'Restabfall', tag: '2026-12-03', in_tagen: 3, sorte: 'rest' }], alt: false };

// ---------- virtuelle Uhr und Zeitgeber
let jetzt = 0;
let nr = 0;
let rafMs = 16;
const zeitgeber = new Map();
const neuerZeitgeber = (fn, ms, wiederholt, rAF) => {
  const id = ++nr;
  zeitgeber.set(id, { id, at: jetzt + ms, ms, wiederholt, fn, rAF, seq: ++nr });
  return id;
};
async function leerlauf() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
async function vor(ms) {
  const ziel = jetzt + ms;
  for (;;) {
    let z = null;
    for (const t of zeitgeber.values()) if (t.at <= ziel && (!z || t.at < z.at || (t.at === z.at && t.seq < z.seq))) z = t;
    if (!z) break;
    jetzt = z.at;
    if (z.wiederholt) { z.at += z.ms; z.seq = ++nr; } else zeitgeber.delete(z.id);
    z.fn(z.rAF ? jetzt : undefined);
    await leerlauf();
  }
  jetzt = ziel;
}

// ---------- Wegwerf-DOM
const alle = [];
class El {
  constructor(name) { this.name = name; this.attr = {}; this.kinder = []; this.hoerer = {}; this.style = {}; this.textContent = ''; alle.push(this); }
  get firstChild() { return this.kinder[0] || null; }
  removeChild(k) { this.kinder = this.kinder.filter((x) => x !== k); return k; }
  appendChild(k) { this.kinder.push(k); return k; }
  setAttribute(n, v) { this.attr[n] = String(v); }
  getAttribute(n) { return n in this.attr ? this.attr[n] : null; }
  removeAttribute(n) { delete this.attr[n]; }
  addEventListener(t, f) { (this.hoerer[t] = this.hoerer[t] || []).push(f); }
  ausloesen(t) { for (const f of this.hoerer[t] || []) f(); }
  getComputedTextLength() { return 0; }
}
const svg = new El('svg');
const texte = () => alle.map((e) => e.textContent).filter(Boolean);
const hat = (re) => texte().some((t) => re.test(t));
const bilder = () => alle.filter((e) => e.name === 'image');
const aufbauSichtbar = () => alle.filter((e) => /scale\(0\.86\)/.test(e.attr.transform || '')).length; // Ringe bei T = 0
const diagnose = () => (texte().find((t) => /B\/s/.test(t)) || '').split(' · ').pop();

// ---------- Abruf
let modus = 'ok'; // 'ok' | 'fehler' | 'haengt'
let offen = 0;
let hoechstOffen = 0;
const abrufe = [];
globalThis.fetch = (pfad, opt) => {
  abrufe.push(jetzt);
  offen++; hoechstOffen = Math.max(hoechstOffen, offen);
  return new Promise((ok, nein) => {
    const ende = (f) => { offen--; f(); };
    const abbruch = () => ende(() => nein(new Error('abgebrochen')));
    if (modus === 'fehler') return ende(() => nein(new Error('Netz')));
    if (modus === 'haengt') { opt.signal.addEventListener('abort', abbruch); return undefined; }
    return ende(() => ok({ ok: true, json: async () => JSON.parse(JSON.stringify(tag)) }));
  });
};
Object.defineProperty(globalThis, 'performance', { value: { now: () => jetzt }, configurable: true, writable: true });
globalThis.setInterval = (fn, ms) => neuerZeitgeber(fn, ms, true, false);
globalThis.setTimeout = (fn, ms) => neuerZeitgeber(fn, ms, false, false);
globalThis.clearInterval = globalThis.clearTimeout = (id) => { zeitgeber.delete(id); };
globalThis.requestAnimationFrame = (fn) => neuerZeitgeber(fn, rafMs, false, true);
globalThis.cancelAnimationFrame = (id) => { zeitgeber.delete(id); };
const BASIS = new Date(2026, 11, 3, 22, 0, 0).getTime(); // Abend: Probe muss trotzdem spielen
Date.now = () => BASIS + jetzt;
const speicher = new Map();
globalThis.localStorage = { getItem: (k) => (speicher.has(k) ? speicher.get(k) : null), setItem: (k, v) => { speicher.set(k, String(v)); } };
globalThis.location = { search: '?diagnose&abfallheute', hash: '', origin: 'http://127.0.0.1:8091' };
const dokumentHoerer = {};
globalThis.document = {
  getElementById: () => svg,
  createElementNS: (ns, n) => new El(n),
  addEventListener: (t, f) => { dokumentHoerer[t] = f; },
  visibilityState: 'visible',
};
const toene = [];
let fullyWirft = 0; // so viele Aufrufe von playSound werfen
globalThis.window = { localStorage: globalThis.localStorage, innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, addEventListener: () => {},
  fully: { bind: () => {}, playSound: (...a) => { toene.push(a); if (fullyWirft > 0) { fullyWirft--; throw new Error('nein'); } } } };


test('Prüfmodus mit diagnose und abfallheute: Ton ja'  , async () => {
  await import('../seite/daten.mjs');
  await leerlauf(); await vor(10000);
  assert.deepEqual(toene, []);
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 1, 'Probe spielt auch abends (22 Uhr)');
  assert.equal(speicher.get('muellton_tag'), undefined, 'Probe merkt den Tag nicht (sperrt den echten Ton nicht)');
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 1, 'binnen 60 s: Pause gilt auch in der Probe');
  window.tabletAus(); await vor(120000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 2, 'nach der Pause wieder (kein Tageslimit in der Probe)');
});
