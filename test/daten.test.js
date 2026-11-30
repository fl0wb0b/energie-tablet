'use strict';
// Ablauf der Seite (seite/daten.mjs) mit nachgebildetem Browser: virtuelle Uhr, Zeitgeber, Abruf und ein
// Wegwerf-DOM. Geprüft werden Start, Ruhen, Aufwachen, Abruftakt, Drossel und die Fahrzeugbilder (ohne Nachladen).
// Die Szenarien bauen aufeinander auf (die Seite hat Zustand), daher läuft alles in EINEM Test.
process.env.TZ = 'Europe/Berlin';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const tag = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'stand_tag.json'), 'utf8'));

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
globalThis.location = { search: '?diagnose', hash: '' };
const dokumentHoerer = {};
globalThis.document = {
  getElementById: () => svg,
  createElementNS: (ns, n) => new El(n),
  addEventListener: (t, f) => { dokumentHoerer[t] = f; },
  visibilityState: 'visible',
};
globalThis.window = { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, addEventListener: () => {} };

const ringeMitWerten = () => hat(/kW/);

test('Seite: Start, Ruhen, Aufwachen, Takt, Drossel und Bilder', async () => {
  await import('../seite/daten.mjs');
  await leerlauf();

  // ---- Start: erster Stand sofort, Aufbau der Ringe beginnt mit ihm
  assert.ok(ringeMitWerten(), 'erster Stand ist da');
  assert.ok(hat(/^wolkig$/) && hat(/^0,7°$/), 'Wetter im Kopf');
  assert.equal(abrufe.length, 1);
  assert.equal(diagnose(), 'voll');

  // ---- Punkte auf den Speichen: je Bild keine Elemente anlegen; sie bewegen sich nur über transform und opacity
  const elemente = alle.length;
  const punkte = () => alle.filter((e) => e.name === 'circle' && /^translate\([^)]*\) scale\([^)]*\)$/.test(e.attr.transform || ''));
  await vor(1800); // Aufbau fertig, Punkte blenden ein
  assert.equal(alle.length, elemente, 'je Bild keine neuen Elemente');
  const sichtbar = punkte().filter((e) => Number(e.attr.opacity) > 0);
  assert.ok(sichtbar.length >= 6, 'Punkte laufen');
  assert.ok(sichtbar.every((e) => !('cx' in e.attr)), 'kein cx/cy');
  const orte = sichtbar.map((e) => e.attr.transform);
  await vor(100);
  assert.ok(sichtbar.some((e, i) => e.attr.transform !== orte[i]), 'die Punkte bewegen sich');

  // ---- danach nur alle 5 s, nie zwei Anfragen zugleich
  await vor(4900 - 1900);
  assert.equal(abrufe.length, 1, 'kein Abruf vor 5 s');
  await vor(200);
  assert.equal(abrufe.length, 2);

  // ---- Ruhen hält alles an
  window.tabletAus();
  await leerlauf();
  assert.equal(zeitgeber.size, 0, 'nach Ruhen läuft kein Zeitgeber und kein Bildtakt');
  const vorher = abrufe.length;
  await vor(3 * 3600000);
  assert.equal(abrufe.length, vorher);

  // ---- Aufwachen, Dienst antwortet nicht: sofort wartend, keine alten Werte, jede Sekunde neu
  modus = 'fehler';
  window.tabletAn();
  assert.ok(hat(/Werte werden geholt/), 'sofort wartend');
  assert.ok(!ringeMitWerten(), 'keine alten Werte nach dem Aufwachen');
  assert.equal(aufbauSichtbar(), 0, 'alte Ringe werden nicht neu aufgebaut');
  await leerlauf();
  const ab = abrufe.length;
  await vor(5000);
  assert.ok(abrufe.length - ab >= 5, `jede Sekunde ein Versuch (${abrufe.length - ab})`);
  assert.ok(hat(/Werte werden geholt/));
  assert.ok(!ringeMitWerten());
  assert.equal(aufbauSichtbar(), 0);
  await vor(14000); // 19 s nach dem Aufwachen
  assert.ok(hat(/Werte werden geholt/) && !hat(/ohne Verbindung/));
  await vor(2000); // 21 s
  assert.ok(hat(/Anzeige ohne Verbindung/) && !hat(/Werte werden geholt/), 'nach 20 s: ohne Verbindung');
  assert.ok(!ringeMitWerten());

  // ---- Dienst kommt zurück: erster Stand NACH dem Aufwachen baut die Ringe auf, danach wieder 5-s-Takt
  modus = 'ok';
  const bis = abrufe.length;
  for (let i = 0; i < 1500 && !ringeMitWerten(); i++) await vor(1);
  assert.ok(ringeMitWerten(), 'erster Stand nach dem Aufwachen ist da');
  assert.ok(!hat(/Werte werden geholt|ohne Verbindung/));
  assert.equal(aufbauSichtbar(), 6, 'der Aufbau der sechs Ringe beginnt erst mit diesem Stand (Zeit 0)');
  const nachEmpfang = abrufe.length;
  assert.ok(nachEmpfang > bis);
  await vor(4500);
  assert.equal(abrufe.length, nachEmpfang, 'nach dem Empfang wieder 5-s-Takt');
  assert.equal(hoechstOffen, 1, 'nie zwei Anfragen zugleich');

  // ---- Aufwachen bei hängendem Dienst: Zeitgrenze 4 s, nie zwei Anfragen zugleich
  window.tabletAus(); await vor(60000);
  modus = 'haengt';
  window.tabletAn();
  await vor(12000);
  assert.equal(hoechstOffen, 1);
  assert.ok(hat(/Werte werden geholt/));
  modus = 'ok';
  await vor(5000);
  assert.ok(ringeMitWerten());

  // ---- Genau ein Takt: nach mehrfachem Aufwachen laufen genau 3 Intervalle und höchstens ein Bildtakt
  window.tabletAn(); await vor(600); window.tabletAn(); await vor(600); window.tabletAn();
  await vor(2000);
  const intervalle = [...zeitgeber.values()].filter((t) => t.wiederholt).length;
  const bildtakte = [...zeitgeber.values()].filter((t) => t.rAF).length;
  assert.equal(intervalle, 3, 'Abruf, Ausfallprüfung, Messung');
  assert.ok(bildtakte <= 1, 'höchstens ein Bildtakt');

  // ---- K8: Drossel gilt nur für eine Sitzung (solange der Bildschirm an ist)
  rafMs = 100; // 10 Bilder je Sekunde: zu langsam
  window.tabletAus(); await vor(1000); window.tabletAn();
  await vor(12000);
  assert.equal(diagnose(), 'ruhig', 'Drossel greift bei langsamen Bildern');
  rafMs = 16;
  window.tabletAus(); await vor(1000);
  window.tabletAn();
  assert.equal(diagnose(), 'voll', 'nach dem Aufwachen wieder die gewünschte Stufe');
  await vor(10000);
  assert.equal(diagnose(), 'voll', 'und mit schnellen Bildern bleibt es dabei');

  // ---- Fahrzeugbilder: mitgeliefert unter /bild/<name>.png, unbekannter Name zeigt den Umriss, kein Nachladen
  const [b1, b2] = bilder();
  assert.equal(b1.attr.href, '/bild/model3.png');
  assert.equal(b2.attr.href, '/bild/modely.png');
  assert.equal(b1.attr.preserveAspectRatio, 'xMidYMid meet', 'ganz und unverzerrt');
  assert.ok(!('mask' in b1.attr) && !b1.style.mixBlendMode, 'keine Maske, keine Mischung mit dem Grund');
  const ersatz = (b) => alle.find((e) => e.name === 'g' && e.attr.visibility && e.kinder.length && alle.indexOf(e) === alle.indexOf(b) + 1);
  b1.ausloesen('error');
  assert.equal(b1.attr.visibility, 'hidden');
  assert.equal(ersatz(b1).attr.visibility, 'visible', 'Umriss statt Bild');
  window.tabletAus(); await vor(1000); window.tabletAn();
  await vor(30 * 60000);
  assert.equal(b1.attr.href, '/bild/model3.png', 'kein neuer Versuch mit Zähler');
  b2.ausloesen('load');
  assert.equal(b2.attr.visibility, 'visible');
});
