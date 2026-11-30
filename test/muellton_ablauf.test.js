'use strict';
// Ton am Abholtag im Ablauf der Seite (seite/daten.mjs) mit nachgebildetem Browser: virtuelle Uhr, Zeitgeber, Abruf und ein
// Wegwerf-DOM. Geprüft werden Start, Ruhen, Aufwachen, Abruftakt, Drossel und die Fahrzeugbilder (ohne Nachladen).
// Die Szenarien bauen aufeinander auf (die Seite hat Zustand), daher läuft alles in EINEM Test.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const tag = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'stand_tag.json'), 'utf8'));
tag.abfall = { termine: [{ art: 'Restabfall', tag: '2026-12-03', in_tagen: 0, sorte: 'rest' }], alt: false };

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
// Wanduhr des Tablets: 3.12.2026 07:00 Ortszeit plus virtuelle Zeit; Speicher nachgebildet
const BASIS = new Date(2026, 11, 3, 7, 0, 0).getTime();
let tagVersatz = 0; // springt um ganze Tage (die Uhrzeit bleibt)
Date.now = () => BASIS + jetzt + tagVersatz;
const speicher = new Map();
let speicherKaputt = false;
globalThis.localStorage = {
  getItem: (k) => { if (speicherKaputt) throw new Error('kein Speicher'); return speicher.has(k) ? speicher.get(k) : null; },
  setItem: (k, v) => { if (speicherKaputt) throw new Error('kein Speicher'); speicher.set(k, String(v)); },
};
globalThis.location = { search: '', hash: '', origin: 'http://127.0.0.1:8091' };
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


test('Ton: Laden spielt nicht, Aufwachen + frischer Stand genau einmal je Morgen, Ersatzaufruf, Speicher', async () => {
  await import('../seite/daten.mjs');
  await leerlauf();
  assert.ok(hat(/kW/), 'erster Stand ist da (Laden)');
  await vor(30000);
  assert.deepEqual(toene, [], 'Laden und weitere Stände: kein Ton');
  assert.equal(speicher.get('muellton_tag'), undefined);

  window.tabletAus(); await vor(1000);
  window.tabletAn();
  assert.deepEqual(toene, [], 'Aufwachen allein: noch kein Ton (alter Stand zählt nicht)');
  await leerlauf();
  assert.deepEqual(toene, [['http://127.0.0.1:8091/ton/muell.mp3', false, 3]], 'erster frischer Stand: ein Ton, mit drei Angaben');
  assert.equal(speicher.get('muellton_tag'), '2026-12-03', 'Tag gemerkt');
  await vor(20000);
  assert.equal(toene.length, 1, 'weitere Stände: nicht nochmal');

  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf(); await vor(10000);
  assert.equal(toene.length, 1, 'Aufwachen binnen 60 s: kein zweiter Ton');

  window.tabletAus(); await vor(120000);
  window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 1, 'zweites Einschalten am selben Morgen (nach der 60-s-Pause): kein zweiter Ton');

  speicher.clear(); // Speicher geleert: die Modulvariable merkt den Tag weiter
  window.tabletAus(); await vor(120000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 1, 'Speicher leer, Variable gilt');

  // außerhalb des Morgens: kein Ton, auch nicht am nächsten Tag um 04:00
  tagVersatz = 86400000 - 3 * 3600000; // 4.12. 04:00
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 1, '04:00 Uhr: kein Ton');
  tagVersatz = 86400000 + 5 * 3600000; // 4.12. 12:00
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 1, '12:00 Uhr: kein Ton');
  assert.equal(speicher.get('muellton_tag'), undefined, 'ohne Ton kein Merken');

  tagVersatz = 86400000; // 4.12. 07:00 (neuer Tag, Stunde passt)
  fullyWirft = 1;
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 3, 'neuer Tag: wieder; wirft die Dreier-Form, folgt genau ein Aufruf mit zwei Angaben');
  assert.deepEqual(toene[2], ['http://127.0.0.1:8091/ton/muell.mp3', false]);
  assert.equal(speicher.get('muellton_tag'), '2026-12-04');

  speicherKaputt = true; // Speicher wirft: alles läuft weiter, nur die Variable gilt
  fullyWirft = 99;
  tagVersatz = 2 * 86400000;
  window.tabletAus(); await vor(120000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 5, 'wirft beides und der Speicher wirft: kein Fehler nach außen, Seite läuft weiter');
  assert.ok(hat(/kW/));
  window.tabletAus(); await vor(120000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 5, 'ohne Speicher: derselbe Tag sperrt über die Variable');
  speicherKaputt = false;
  fullyWirft = 0;

  const fully = window.fully;
  delete window.fully;
  tagVersatz = 3 * 86400000;
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 5, 'ohne window.fully: nichts');
  window.fully = { bind: fully.bind };
  tagVersatz = 4 * 86400000;
  window.tabletAus(); await vor(1000); window.tabletAn(); await leerlauf();
  assert.equal(toene.length, 5, 'ohne playSound: nichts');
  assert.equal(speicher.get('muellton_tag'), '2026-12-04', 'ohne Ton nichts gemerkt');
});
