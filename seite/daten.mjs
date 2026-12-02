// Holt den Stand, baut das Modell, zeichnet und taktet die Bewegung. Kein Abruf in den anderen Modulen.
// Einziger Schreibweg der Seite: schalte(rumpf) → POST /api/schalte (Bereich „Schalten“ und Wallbox-Ansicht in detail.mjs).
import { baue, ausfall, ohneVerbindung, wartend } from './modell.mjs';
import { aufbau, zeichne, zeigeZahlen, bewege, bewegeKopf, setzePunkte, ruhe3d } from './stern.mjs';
import { stufe as stufeAus, zaehltMit, gleite, abrufTakt, STUFEN, GLEIT_S } from './bewegung.mjs';
import * as Detail from './detail.mjs';
import { istFolge, folgeZurZeit, folgePunkte } from './folge.mjs';
import * as Klingel from './klingel.mjs';
import { tonFaellig, tonSchritt, tonTag } from './abfallmodell.mjs';

const ABRUF_MS = 4000;
const KLINGEL_MS = 900; // Frist für GET /api/klingel (kleiner als der 1-s-Takt)
const STAND_MS = 4500; // mit Klingel: der Stand weiter etwa alle 5 s, dazwischen jede Sekunde nur /api/klingel
const SCHALTE_MS = 6000;
const LUECKE_MS = 5000; // länger zwischen zwei Bildern: Tablet war aus
const SCHONZEIT_MS = 3000; // so lange nach Laden/Aufwachen zählen die Bilder je Sekunde nicht
const VORLAGE = /^[a-z0-9_]{1,40}$/;
const IDS = ['pv', 'akku', 'netz', 'wp', 'wall', 'haus'];

const parameter = new URLSearchParams(location.search);
const festeZeit = /[#&]t=([0-9.]+)/.exec(location.hash);
const vorlage = parameter.get('vorlage');
const mitVorlage = vorlage !== null && VORLAGE.test(vorlage);
// #t=<s>: ein Bild, kein Takt, kein Gleiten. Mit ?zeige= (nur mit Vorlage) läuft die Uhr der Übersicht 4 s voraus (Aufbau fertig).
const festT = festeZeit ? parseFloat(festeZeit[1]) + (mitVorlage && parameter.has('zeige') ? 4 : 0) : null;
const diagnose = parameter.has('diagnose');
Klingel.setzeDiagnose(diagnose);
const abfallHeute = diagnose && parameter.has('abfallheute'); // Prüfmodus: der nächste Abholtermin gilt als heute
const jetztMs = () => performance.now();

const svg = document.getElementById('bild');
aufbau(svg);

// ---------- Zustand
let letzterStand = null;
let letzterEmpfang = null; // jetztMs() des letzten gelungenen Empfangs
let start = jetztMs(); // Bezug für den Ausfall vor dem ersten Empfang; beim Aufwachen neu
let ausgefallen = false;
let ruht = false;
let T0 = jetztMs(); // Beginn der Zeit T des Aufbaus
let wartet = true; // seit dem Laden/Aufwachen noch kein Stand empfangen: es werden keine alten Werte gezeigt
let letztesBild = 0;
let letzteWache = -Infinity;
let raf = 0;
let zaehler = 0;
let messStart = jetztMs();
let proSekunde = [];
let aktuell = null;
let taktStart = null; // Beginn der laufenden Bilderschleife; null = keine läuft
let drossel = 0; // Index der Stufe, auf die die Seite in dieser Sitzung (Bildschirm an) zurückgegangen ist; Aufwachen setzt sie zurück
let gewuenscht = 'voll';
let abrufTimer = 0, ausfallTimer = 0, messTimer = 0;
let klingelAn = false; // steht klingel in der Konfiguration (detail.klingel im Stand)? Dann läuft der Abruf jede Sekunde
let letzterStandAbruf = -Infinity;
let klingelLaeuft = false;
let tonZustand = { aus: false }; // „Ton steht aus“: gesetzt beim Aufwachen (nicht beim Laden), erledigt beim ersten frischen Stand
let letzterTon = null; // jetztMs() des letzten Tons
let tonTagGemerkt = null; // Kalendertag (Ortszeit) des letzten echten Tons; zusätzlich in localStorage, damit ein Neuladen ihn nicht vergisst
const TON_TAG_SCHLUESSEL = 'muellton_tag';
const wanduhrMs = () => Date.now(); // Uhrzeit des Tablets (jetztMs ist nur eine laufende Zeit seit dem Laden)
function gemerkterTonTag() {
  if (tonTagGemerkt !== null) return tonTagGemerkt;
  try { const v = window.localStorage.getItem(TON_TAG_SCHLUESSEL); return typeof v === 'string' && v ? v : null; } catch { return null; }
}
function merkeTonTag() {
  const tag = tonTag(wanduhrMs());
  if (tag === null) return;
  tonTagGemerkt = tag;
  try { window.localStorage.setItem(TON_TAG_SCHLUESSEL, tag); } catch { /* ohne Speicher gilt nur die Variable */ }
}

// ---------- Stufe
const stufeJetzt = () => STUFEN[Math.max(STUFEN.indexOf(gewuenscht), drossel)];

// ---------- Zeichnen mit gleitenden Zahlen
const gemeldet = new Set();
function melde(e) {
  const t = String((e && e.message) || e);
  if (!gemeldet.has(t)) { gemeldet.add(t); console.error('Zeichnen fehlgeschlagen:', t); }
}
let gezeigt = null; // gezeigte Zahlen {ringe:{id:{w,soc}}, autos:[soc]}
let gleitVon = null;
let gleitNach = null;
let gleitStart = 0;
let zielModell = null;

const zahlenVon = (stand) => ({
  ringe: Object.fromEntries(IDS.map((id) => {
    const r = (stand.ringe && stand.ringe[id]) || {};
    return [id, { w: typeof r.w === 'number' ? r.w : null, soc: typeof r.soc === 'number' ? r.soc : null }];
  })),
  autos: (Array.isArray(stand.autos) ? stand.autos : []).map((a) => (a && typeof a.soc === 'number' ? a.soc : null)),
});
const misch = (v, n, a) => (typeof v === 'number' && typeof n === 'number' ? gleite(v, n, a) : n);
const mitZahlen = (stand, z) => ({
  ...stand,
  ringe: Object.fromEntries(IDS.map((id) => [id, { ...((stand.ringe && stand.ringe[id]) || {}), w: z.ringe[id].w, soc: z.ringe[id].soc }])),
  autos: (Array.isArray(stand.autos) ? stand.autos : []).map((a, i) => ({ ...a, soc: z.autos[i] === undefined ? null : z.autos[i] })),
});

function gleitSchritt(jetzt) {
  const a = (jetzt - gleitStart) / (GLEIT_S * 1000);
  gezeigt = {
    ringe: Object.fromEntries(IDS.map((id) => [id, { w: misch(gleitVon.ringe[id].w, gleitNach.ringe[id].w, a), soc: misch(gleitVon.ringe[id].soc, gleitNach.ringe[id].soc, a) }])),
    autos: gleitNach.autos.map((n, i) => misch(gleitVon.autos[i], n, a)),
  };
  zeigeZahlen(zielModell, baue(mitZahlen(letzterStand, gezeigt)));
  if (a >= 1) gleitVon = null;
}

function zeige(stand) {
  try {
    const m = baue(stand);
    zeichne(m);
    const ziel = zahlenVon(stand);
    zielModell = m;
    gleitNach = ziel;
    if (festT === null && gezeigt && stufeJetzt() !== 'aus') {
      gleitVon = JSON.parse(JSON.stringify(gezeigt));
      gleitStart = jetztMs();
      gleitSchritt(gleitStart);
    } else {
      gleitVon = null;
      gezeigt = ziel;
    }
    if (festT !== null) bewege(festT, 'voll');
  } catch (e) {
    // Bild bleibt stehen; jeder Fehlertext wird einmal gemeldet
    melde(e);
  }
  // Die offene Detailansicht läuft mit (auch „ohne Verbindung“ und „Werte werden geholt“)
  try { Detail.setzeStand(stand); } catch (e) { melde(e); }
}

// Lastfolge (nur Vorlage mit fester Zeit): das Bild, das die Seite zur Zeit T0 + festT am Tablet zeigen würde –
// Farben, Richtung und Texte vom geltenden Stand, die Leistungen gleiten wie in gleitSchritt vom Vorgänger her
function zeigeFolge(f) {
  try {
    const { T, ziel, von, anteil } = folgeZurZeit(f, festT);
    letzterStand = ziel;
    const m = baue(ziel);
    zeichne(m);
    zielModell = m;
    gleitNach = zahlenVon(ziel);
    gezeigt = gleitNach;
    if (von && anteil < 1) {
      gleitVon = zahlenVon(von);
      gleitStart = 0;
      gleitSchritt(anteil * GLEIT_S * 1000);
    }
    gleitVon = null;
    setzePunkte(folgePunkte(f, festT)); // Zustand der Punkte zur Zeit T, wie ihn die Seite Bild für Bild fortschreibt
    bewege(T, 'voll');
  } catch (e) { melde(e); }
}

// Türklingel aus einem frischen Stand (detail.klingel, Zeit stand.t); mit Klingel läuft der eine Abruf-Zeitgeber jede Sekunde
function klingelAusStand(stand) {
  try {
    const k = stand && stand.detail && typeof stand.detail === 'object' ? stand.detail.klingel : undefined;
    const an = k !== undefined && k !== null;
    if (an !== klingelAn) { klingelAn = an; if (festT === null && !ruht && abrufTimer) setzeAbrufTakt(); }
    if (an) Klingel.setze(k, typeof stand.t === 'number' ? stand.t : null, festT !== null);
  } catch (e) { melde(e); }
}

// Nur der kleine Stand der Klingel ({seit, bis, video, jetzt}); eine Runde zugleich, Frist unter einer Sekunde
async function klingelRunde() {
  if (klingelLaeuft || ruht) return;
  klingelLaeuft = true;
  const ctl = new AbortController();
  const frist = setTimeout(() => ctl.abort(), KLINGEL_MS);
  try {
    const a = await fetch('/api/klingel', { cache: 'no-store', signal: ctl.signal });
    if (a.ok) { const k = await a.json(); if (!ruht && k && typeof k.jetzt === 'number') Klingel.setze(k, k.jetzt); }
  } catch { /* nächster Takt */ } finally { clearTimeout(frist); klingelLaeuft = false; }
}

// Aufrufe an die Detailansicht: ein Wurf dort hält Zeichnen, Bilderschleife und Takte nicht an
function stufeAnDetail(st) { try { Detail.setzeStufe(st); } catch (e) { melde(e); } }
function detailZu() { try { Detail.zu(); } catch (e) { melde(e); } }

function neuerStand(stand) {
  letzterStand = stand;
  const w = stand && stand.bewegung;
  gewuenscht = STUFEN.includes(w) ? w : 'voll';
  stufeAnDetail(stufeJetzt());
  zeige(stand);
  if (festT === null) {
    starteBilder(); // zuerst, damit ein Fehler in bewege den Takt nicht verhindert
    try { bewege((jetztMs() - T0) / 1000, stufeJetzt()); } catch (e) { melde(e); }
  }
}

// Kurzer Ton über Fully (nie werfen; ohne window.fully oder playSound nichts tun): erst mit Lautstärke-Strom 3, sonst ohne
function spieleMuellton() {
  try {
    const fully = window.fully;
    if (!fully || typeof fully.playSound !== 'function') return;
    letzterTon = jetztMs();
    if (!abfallHeute) merkeTonTag(); // eine Probe sperrt den echten Ton am Abholmorgen nicht
    const adresse = location.origin + '/ton/muell.mp3';
    try { window.fully.playSound(adresse, false, 3); } catch { try { window.fully.playSound(adresse, false); } catch { /* kein Ton */ } }
  } catch { /* kein Ton */ }
}

// Nach dem Aufwachen: beim ersten frischen Stand einmal die Regel prüfen (der alte Stand kann von gestern sein)
function tonNachStand(stand) {
  try {
    const r = tonSchritt(tonZustand, 'stand');
    tonZustand = r.zustand;
    if (r.pruefen && tonFaellig({ abfall: stand && stand.abfall, klingelOffen: Klingel.offen(), seitLetztemTonMs: letzterTon === null ? null : jetztMs() - letzterTon, probe: abfallHeute, stunde: new Date(wanduhrMs()).getHours(), heuteGespielt: gemerkterTonTag() === tonTag(wanduhrMs()) })) spieleMuellton();
  } catch (e) { melde(e); }
}

// ---------- Abruf
let laeuft = false;
let gen = 0; // Nummer der jüngsten Runde; ältere, überholte Antworten werden verworfen
let abbruch = null;

async function hole(pfad) {
  const ctl = new AbortController();
  abbruch = ctl;
  const frist = setTimeout(() => ctl.abort(), ABRUF_MS);
  try {
    const antwort = await fetch(pfad, { cache: 'no-store', signal: ctl.signal });
    if (!antwort.ok) throw new Error('Antwort nicht in Ordnung');
    return await antwort.json();
  } finally { clearTimeout(frist); }
}

async function runde(erzwingen) {
  if (laeuft && !erzwingen) return; // keine neue Runde, solange die vorige läuft
  if (laeuft && abbruch) abbruch.abort();
  const meine = ++gen;
  laeuft = true;
  let stand = null;
  try { stand = await hole('/api/stand'); } catch { /* der Ausfall wird unabhängig vom Holen geprüft */ }
  if (meine !== gen) return; // überholt
  laeuft = false;
  if (ruht) return;
  if (stand) {
    letzterEmpfang = jetztMs();
    if (wartet) { // erster Stand nach dem Laden/Aufwachen: Aufbau der Ringe beginnt jetzt, Takt wieder 5 s
      wartet = false;
      T0 = letzterEmpfang;
      setzeAbrufTakt();
    }
    neuerStand(stand);
    klingelAusStand(stand);
    tonNachStand(stand);
  }
}

// Schalten: der Rumpf ({name, wert} für die Venus, {ladepunkt, modus|ziel} für die Wallbox) an den Dienst; er entscheidet,
// was an die Anlage bzw. an evcc geht. Danach den Stand bald neu holen, damit die Bestätigung schnell da ist (die Fläche
// wartet höchstens 5 s). Ergebnis: angenommen ja/nein. Frist 6 s (der Dienst wartet bis 4 s auf evcc).
async function schalte(rumpf) {
  if (festT !== null || ruht) return false;
  const ctl = new AbortController();
  const frist = setTimeout(() => ctl.abort(), SCHALTE_MS);
  try {
    const antwort = await fetch('/api/schalte', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rumpf), cache: 'no-store', signal: ctl.signal });
    if (antwort.ok) for (const ms of [300, 1000, 2000, 3500]) setTimeout(() => { if (!ruht) runde(true); }, ms);
    return antwort.ok;
  } catch { return false; } finally { clearTimeout(frist); }
}
try { Detail.setzeSender(schalte); } catch (e) { melde(e); }

// Genau ein Abruf-Zeitgeber: bis zum ersten Empfang nach dem Aufwachen jede Sekunde, danach alle 5 s. Mit Klingel jede Sekunde: dann
// den Stand weiter etwa alle 5 s und dazwischen nur /api/klingel (damit die Seite ein Klingeln nach höchstens etwa 1 s zeigt); derselbe
// Takt zählt die Überlagerung herunter. Beim Ruhen steht er wie bisher.
function abrufSchritt() {
  if (wartet || !klingelAn || jetztMs() - letzterStandAbruf >= STAND_MS) { letzterStandAbruf = jetztMs(); runde(false); } else klingelRunde();
  if (klingelAn) { try { Klingel.takt(); } catch (e) { melde(e); } }
}
function setzeAbrufTakt() {
  clearInterval(abrufTimer);
  abrufTimer = setInterval(abrufSchritt, abrufTakt(wartet || klingelAn));
}

function pruefeAusfall() {
  const aus = ausfall(letzterEmpfang === null ? start : letzterEmpfang, jetztMs());
  if (aus && !ausgefallen) neuerStand(ohneVerbindung(letzterStand));
  ausgefallen = aus;
}

// ---------- Bilder
function bild() {
  raf = 0;
  if (ruht) return;
  let weiter = true;
  try {
    const jetzt = jetztMs();
    if (letztesBild && jetzt - letztesBild > LUECKE_MS) { // Lücke: Tablet war aus
      if (aufwachen()) { weiter = false; return; } // die Schleife startet erst wieder mit dem ersten frischen Stand
      taktStart = jetzt; // Aufwachen war schon (Zeichen von Fully): diese Schleife läuft weiter
    }
    if (letztesBild && jetzt - letztesBild > luecke) luecke = jetzt - letztesBild; // längstes Bild der Sekunde (nur Diagnose)
    letztesBild = jetzt;
    zaehler++;
    if (gleitVon) gleitSchritt(jetzt);
    const st = stufeJetzt();
    weiter = st !== 'aus';
    stufeAnDetail(st);
    // Übersicht ganz verdeckt (Detailansicht offen): nur der Kopf mit dem Wetter bewegt sich; unter der Klingel bewegt sich nichts
    if (Klingel.offen()) { /* Überlagerung der Klingel: nichts darunter bewegen */ } else if (Detail.verdeckt()) bewegeKopf((jetzt - T0) / 1000, st); else bewege((jetzt - T0) / 1000, st);
  } catch (e) { melde(e); } finally {
    // Der Takt bleibt auch nach einem Fehler am Leben
    if (weiter && !ruht && !raf) raf = requestAnimationFrame(bild);
    else if (!weiter) taktStart = null;
  }
}

function starteBilder() {
  if (raf || ruht || festT !== null || stufeJetzt() === 'aus') return;
  letztesBild = 0;
  taktStart = jetztMs();
  raf = requestAnimationFrame(bild);
}

// ---------- Messung je volle Sekunde und Diagnose
const kennung = () => {
  const ua = navigator.userAgent || '';
  const i = ua.search(/(Chrome|Firefox)\//);
  return i < 0 ? '?' : ua.slice(i).split(' ')[0].slice(0, 24);
};
let zeile = null;
let luecke = 0; let lueckeZeige = 0; let feld = null;
if (diagnose) {
  // auch über den Detailansichten sichtbar: eigenes Feld ganz oben (stil.css #diagnose)
  if (typeof document.createElement === 'function' && document.body) { feld = document.createElement('div'); feld.id = 'diagnose'; document.body.appendChild(feld); }
  zeile = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  for (const [k, v] of Object.entries({ x: 1240, y: 784, 'text-anchor': 'end', 'font-size': 13, fill: '#8e8e8e' })) zeile.setAttribute(k, v);
  svg.appendChild(zeile);
}
function zeigeDiagnose() {
  if (!zeile) return;
  const dpr = String(Math.round((window.devicePixelRatio || 1) * 100) / 100).replace('.', ',');
  const bps = aktuell === null ? '–' : Math.round(aktuell);
  zeile.textContent = `${window.innerWidth}×${window.innerHeight} · ${dpr} · ${kennung()} · ${bps} B/s · ${stufeJetzt()}`;
  if (feld) feld.textContent = `${bps} B/s · längstes ${Math.round(lueckeZeige)} ms · ${stufeJetzt()}${drossel ? ' (gedrosselt)' : ''} · ${Detail.offeneArt() || 'Übersicht'}${Detail.kastenDiagnose()}`;
}

function messung() {
  const jetzt = jetztMs();
  const dauer = jetzt - messStart;
  messStart = jetzt;
  const bps = dauer > 0 ? zaehler * 1000 / dauer : 0;
  zaehler = 0;
  lueckeZeige = luecke; luecke = 0;
  const st = stufeJetzt();
  if (st !== 'aus') {
    aktuell = bps;
    if (zaehltMit(jetzt, taktStart, SCHONZEIT_MS)) {
      proSekunde.push(bps);
      if (proSekunde.length > 5) proSekunde.shift();
      const neu = stufeAus(proSekunde, st);
      if (STUFEN.indexOf(neu) > STUFEN.indexOf(st)) {
        drossel = STUFEN.indexOf(neu);
        proSekunde = [];
        stufeAnDetail(neu);
        bewege((jetzt - T0) / 1000, neu); // sofort in die ruhigere Stufe
      }
    }
  } else aktuell = null;
  zeigeDiagnose();
}

// ---------- Aufwachen und Ruhen
function stoppeTimer() {
  clearInterval(abrufTimer); clearInterval(ausfallTimer); clearInterval(messTimer);
  abrufTimer = ausfallTimer = messTimer = 0;
}

function ruhen() {
  ruht = true;
  detailZu(); // Bildschirm aus: zurück zur Übersicht, ohne Bewegung
  try { ruhe3d(true); } catch (e) { melde(e); } // 3D-Bühne der Übersicht: Puffer und Kontext frei
  tonZustand = tonSchritt(tonZustand, 'ruhen').zustand;
  try { Klingel.zu(); } catch (e) { melde(e); } // Klingel-Video beenden
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  taktStart = null;
  stoppeTimer();
  if (abbruch) abbruch.abort();
  laeuft = false; gen++;
}

// Gibt true zurück, wenn wirklich aufgewacht wurde (nicht bei mehreren Zeichen kurz hintereinander).
// Ab hier gilt der alte Stand nicht mehr: gezeigt wird „Werte werden geholt“, bis der erste Stand NACH dem Aufwachen da ist.
function aufwachen(mitTon) {
  const jetzt = jetztMs();
  if (jetzt - letzteWache < 500) return false; // mehrere Zeichen zugleich
  letzteWache = jetzt;
  ruht = false;
  try { ruhe3d(false); } catch (e) { melde(e); } // die 3D-Bühne baut sich mit dem nächsten Bild neu auf
  if (mitTon === true) tonZustand = tonSchritt(tonZustand, 'aufwachen').zustand; // nur Zeichen von Fully/Sichtbarwerden, nicht das Laden
  if (raf) { cancelAnimationFrame(raf); raf = 0; } // die Bilderschleife startet erst mit dem ersten frischen Stand
  letztesBild = 0; taktStart = null;
  T0 = jetzt; start = jetzt; letzterEmpfang = null; ausgefallen = false; wartet = true;
  messStart = jetzt; zaehler = 0; proSekunde = []; aktuell = null;
  drossel = 0; // Sitzung = Bildschirm an: neu messen, Stufe wie vom Stand gewünscht
  detailZu();
  try { Klingel.zuWennAlt(); } catch (e) { melde(e); } // nur eine ältere Überlagerung zu (Verbindung kann tot sein); eine eben geöffnete bleibt
  stoppeTimer();
  setzeAbrufTakt(); // wartet: jede Sekunde
  ausfallTimer = setInterval(pruefeAusfall, 1000);
  messTimer = setInterval(messung, 1000);
  zeigeWartend();
  runde(true);
  zeigeDiagnose();
  return true;
}

function zeigeWartend() {
  zeige(wartend(letzterStand));
  gezeigt = null; gleitVon = null; // der erste frische Stand gleitet nicht von „–“
  try { bewege(99, 'aus'); } catch (e) { melde(e); } // alle Ringe da, grau, nichts bewegt
}

// Läuft gerade der Bildschirmschoner von Fully (schwarz über der Seite)? Ohne Fully oder bei Fehler: nein.
function imSchoner() {
  try { return !!(window.fully && typeof window.fully.isInScreensaver === 'function' && window.fully.isInScreensaver()); } catch { return false; }
}

// Fully Kiosk führt die übergebene Zeichenkette als JavaScript aus. Bildschirm an oder Schoner vorbei → aufwachen, aber nicht, solange
// der Schoner noch davor liegt (screenOn beendet ihn nicht); Bildschirm aus oder Schoner beginnt → ruhen (keine Bilder, kein Abruf).
window.tabletAn = () => { if (festT !== null) return; if (document.visibilityState === 'visible' && !imSchoner()) aufwachen(true); };
window.tabletAus = () => { if (festT !== null) return; ruhen(); };

if (festT !== null) {
  // Standbild: ein Bild für genau diese Zeit, Stufe voll, kein Takt. Aus der Vorlage oder einmal vom Dienst, beides
  // synchron, damit das Bild beim Ladeereignis fertig ist (Firefox ohne Fenster nimmt es dann auf).
  const fertig = (s) => {
    if (mitVorlage && istFolge(s)) zeigeFolge(s); else { letzterStand = s; zeige(s); klingelAusStand(s); }
    zeigeDiagnose();
  };
  const quelle = vorlage === null ? '/api/stand' : mitVorlage ? `/vorlage/${vorlage}.json` : null;
  if (quelle) {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', quelle, false);
      x.send();
      if (x.status === 200) fertig(JSON.parse(x.responseText));
    } catch { /* Seite bleibt leer */ }
  }
} else if (vorlage !== null) {
  // Vorlage ohne #t: der Endzustand (Aufbau fertig), ohne Takt
  if (VORLAGE.test(vorlage)) {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', `/vorlage/${vorlage}.json`, false);
      x.send();
      if (x.status === 200) { letzterStand = JSON.parse(x.responseText); zeige(letzterStand); bewege(99, 'voll'); klingelAusStand(letzterStand); }
    } catch { /* Seite bleibt leer */ }
  }
} else {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (!imSchoner()) aufwachen(true); } else ruhen(); });
  if (window.fully && typeof window.fully.bind === 'function') {
    try {
      window.fully.bind('screenOn', 'window.tabletAn()');
      window.fully.bind('screenOff', 'window.tabletAus()');
      window.fully.bind('onScreensaverStart', 'window.tabletAus()');
      window.fully.bind('onScreensaverStop', 'window.tabletAn()');
    } catch { /* ohne Fully weiter */ }
  }
  if (document.visibilityState === 'visible' && !imSchoner()) aufwachen(); else ruhen();
}

// Detailansicht aus der Adresse (?zeige=…), nur zusammen mit einer Vorlage
Detail.start(mitVorlage || diagnose); // ?diagnose&zeige=<Ansicht>: Ansicht am Tablet zum Messen öffnen (02.12.2026)
