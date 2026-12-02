// Detailansichten: Tippen auf einen Ring (in der Hausansicht: ein Ding) oder ein Auto öffnet dessen Ansicht (Aussehen und Bewegung nach dem
// freigegebenen Entwurf). Das angetippte Element wächst an seinen Platz, die Übersicht tritt zurück, die Werte bauen
// sich gestaffelt auf. Bewegt wird ausschließlich transform und opacity (Web Animations), keine Filter.
// Eine offene Ansicht läuft mit: neue Stände ändern nur die Texte; ändert sich der Aufbau (Verlauf, Zustand …),
// wird sie ohne Bewegung neu gebaut. Stufen: voll = alles, ruhig = Öffnen und Fluss, ohne Schmuck-Schleifen,
// aus = Ansicht erscheint ohne Bewegung.
// Für Standbilder (nur zusammen mit ?vorlage=, also nur mit VORLAGEN=1): ?zeige=<art>[,<art>] öffnet beim Laden;
// mit #t=<s> steht die Zeit; mit &ablauf=1 zeigt #t je Ansicht 4 s: Öffnen bei 0,5 s, Zurück bei 3,0 s;
// &dreh=<gier>,<nick> (Grad) stellt den Blickwinkel der Ansichten „Wärmepumpe“, „Wallbox“, „Netz“, „PV“ (Seite „Verlauf“), „Haus“
// und „Speicher“.
import { FARBE, tempFarbe, LEUCHTRING, LEUCHT_BOGEN } from './modell.mjs';
import { ORT, teile, imKnoten, umschalten, kopfWetter, WETTER_SYMBOL, WETTER_LAGE, zeichneTeil, faerbe, wetterSymbol, WETTER_FARBE, schaltKnopf, datumFlaeche, WALLBOX, wallboxSymbol } from './stern.mjs';
import * as SM from './schaltmodell.mjs';
import * as WB from './wallboxmodell.mjs';
import { baueDetail, form, wunsch as wunschLesen, STRICH, fenstermass, tippflaeche, MAX_SCHRITTE, VERLAUF_KOPF, markenRahmen, markenPlatz, WP_ANLAGE } from './detailmodell.mjs';
import * as Z from './detailzusatz.mjs'; // Ansichten „Räume“ und „Kalender“ (eigene Datei)
import * as PM from './pvmodell.mjs'; // Ansicht „PV“, Seite „Felder“ (Rechnen, Texte, Farben)
import { RINGLAGE, ZEILENABSTAND, wortImRing } from './ringtext.mjs';
import * as WP3D from './wp3d.mjs'; // Ansicht „Wärmepumpe“ in echtem 3D (eigene Bildschleife dort)
import { drehAus } from './wp3dmodell.mjs';
import * as WB3D from './wb3d.mjs'; // Ansicht „Wallbox“ in echtem 3D (eigene Bildschleife dort)
import * as WBM from './wb3dmodell.mjs';
import * as NZ3D from './netz3d.mjs'; // Ansicht „Netz“ in echtem 3D (eigene Bildschleife dort)
import * as NZM from './netz3dmodell.mjs';
import * as PV3D from './pv3d.mjs'; // Ansicht „PV“, Seite „Verlauf“, in echtem 3D (eigene Bildschleife dort)
import * as PVM from './pv3dmodell.mjs';
import * as HS3D from './haus3d.mjs'; // Ansicht „Haus“ in echtem 3D (eigene Bildschleife dort)
import * as HSM from './haus3dmodell.mjs';
import * as SP3D from './speicher3d.mjs'; // Ansicht „Speicher“ in echtem 3D (eigene Bildschleife dort)
import * as SPM from './speicher3dmodell.mjs';
import * as WE3D from './wetter3d.mjs'; // Ansicht „Wetter“: Himmel in 3D (eigene Bildschleife dort)
import * as WEM from './wetter3dmodell.mjs';

const GRUEN = FARBE.gibt;
const ORANGE = FARBE.nimmt;
const GRAU = '#8e8e8e';
const FL = '#1c1c1c';
const SPUR = '#262626';
const WEISS = '#fff';
const RUHE = FARBE.ruht;
const KNOPF_RAND = '#3a3a3a';
const DATUM_AN = '#2a2a2a'; // Datumsfläche im Kopf, solange der Kalender offen ist
const NS = 'http://www.w3.org/2000/svg';
const RAUS = 'cubic-bezier(.2,.8,.2,1)'; // schnell los, weich landen
const WEICH = 'cubic-bezier(.45,0,.2,1)';
const ZEICHNEN = [0.45, 0.05, 0.3, 1]; // Verlauf zeichnen
const LEERLAUF_MS = 60000;
const AUF_S = 0.5; // Ablauf für Aufnahmen: öffnen bei 0,5 s …
const ZU_S = 3.0; // … schließen bei 3,0 s
const ABSCHNITT_S = 4; // je Ansicht im Ablauf
const ZU_MS = 620;

const buehne = document.getElementById('buehne');
const ebene = document.getElementById('detail');
const uebersicht = document.getElementById('uebersicht') || document.getElementById('bild'); // Hülle: SVG und 3D-Bühne der Übersicht

// ---------- Bühne: Entwurfsfläche 1280 × 800 auf das Fenster skalieren
let mass = { k: 1, x: 0, y: 0, b: 0, h: 0 };
const sonde = document.getElementById('sonde');
function richte() {
  try {
    const r = sonde ? sonde.getBoundingClientRect() : null;
    const v = window.visualViewport || null;
    const d = document.documentElement;
    const m = fenstermass(
      [window.innerWidth, v && v.width, r && r.width, d && d.clientWidth],
      [window.innerHeight, v && v.height, r && r.height, d && d.clientHeight],
    );
    if (m.b === mass.b && m.h === mass.h) return;
    mass = m;
    buehne.style.transform = `translate(${m.x}px, ${m.y}px) scale(${m.k})`;
  } catch { /* Maß nehmen darf die Seite nie anhalten */ }
}
richte();
window.addEventListener('resize', richte);
window.addEventListener('load', richte);
if (window.visualViewport) window.visualViewport.addEventListener('resize', richte);
if (typeof ResizeObserver === 'function' && sonde) new ResizeObserver(richte).observe(sonde);
// Der WebView von Fully meldet eine geänderte Fläche nicht immer als Ereignis: bei jedem neuen Stand wird nachgemessen
// (setzeStand, alle paar Sekunden; ohne Änderung geschieht nichts). Kein eigener Zeitgeber, damit im Ruhen nichts läuft.

// ---------- Adresse
const P = new URLSearchParams(location.search);
const tm = /[#&]t=([0-9.]+)/.exec(location.hash);
const festT = tm ? parseFloat(tm[1]) : null;
// Prüfschalter nur mit ?diagnose (02.12.2026, Kalender am Fire-Tablet verzerrt gezeichnet, Anordnung laut Gerät richtig):
// &still öffnet ohne jede Bewegung (zum Vergleich mit dem normalen Öffnen)
const PRUEF_STILL = P.has('diagnose') && P.has('still');
const ablauf = P.has('ablauf');

// ---------- Zustand
let stand = null;
let stufe = 'voll';
let wunsch = null;
let offen = null;
let wTimer = 0;
// Schalten: gewünschte Zustände je Name {ziel, seit}, „nicht geschaltet“ bis, Sender aus daten.mjs (POST /api/schalte)
let sender = null;
const ausstehend = new Map();
const fehlBis = new Map();
const tempTimer = new Map();
const hellAusstehend = new Map(); // dimmbare Lichter: gewünschte Helligkeit je Name {ziel, seit}
const hellTimer = new Map();
let schaltTakt = 0;
let probe = null; // nur Standbilder: {unterwegs: {name, ms}, bestaetigt: {name, ms}}
let dreh = null; // nur Standbilder: Blickwinkel der Ansicht „Wärmepumpe“ [gier, nick] in rad
let drehWb = null; // nur Standbilder: &dreh= für die Ansicht „Wallbox“ (eigene Grenzen, gelesen in wb3dmodell.mjs)
let drehNz = null; // nur Standbilder: &dreh= für die Ansicht „Netz“ (eigene Grenzen, gelesen in netz3dmodell.mjs)
let drehPv = null; // nur Standbilder: &dreh= für die Ansicht „PV“ (eigene Grenzen, gelesen in pv3dmodell.mjs)
let drehHaus = null; // nur Standbilder: &dreh= für die Ansicht „Haus“ (eigene Grenzen, gelesen in haus3dmodell.mjs)
let drehSp = null; // nur Standbilder: &dreh= für die Ansicht „Speicher“ (eigene Grenzen, gelesen in speicher3dmodell.mjs)
// Wallbox: gewünschter Modus bzw. Ladeziel je „<Ladepunkt>|modus“ / „…|ziel“ {ziel, seit}, „nicht geschaltet“ bis, Zeitgeber für das Ladeziel
const wbWunsch = new Map();
const wbFehl = new Map();
const wbTimer = new Map();

export const verdeckt = () => !!(offen && offen.verdeckt);
export const istOffen = () => !!offen;
// Nur für die Diagnosezeile: Art der offenen Ansicht (oder leer)
export const offeneArt = () => (offen && offen.art) || '';
// Nur für die Diagnosezeile (02.12.2026, Kalender am Fire-Tablet verkleinert und verschoben): Kasten des Monatsblatts und erste Gruppe
// der Liste am Gerät – Größe und Lage in Entwurfspixeln, berechnetes transform, Animationen (Zustand@Zeit), zoom, Schriftgröße der Seite
export function kastenDiagnose() {
  try {
    if (!offen || !offen.kalBlatt) return '';
    const b = buehne.getBoundingClientRect();
    const k = mass.k || 1;
    const teil = (name, e) => {
      if (!e) return '';
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      const an = typeof e.getAnimations === 'function' ? e.getAnimations().map((a) => `${a.playState}@${Math.round(Number(a.currentTime) || 0)}`).join(',') : '?';
      return ` | ${name} ${Math.round((r.left - b.left) / k)},${Math.round((r.top - b.top) / k)} ${Math.round(r.width / k)}×${Math.round(r.height / k)}`
        + ` soll ${e.style.left},${e.style.top} ${e.style.width}×${e.style.height} tf ${cs.transform} an ${an || '-'} z ${cs.zoom || '-'}`;
    };
    const fs = getComputedStyle(document.documentElement).fontSize;
    return `${teil('Blatt', offen.kalBlatt)}${teil('Gr1', offen.reihe && offen.reihe[1])} | fs ${fs} k ${k.toFixed(3)}`;
  } catch (e) { return ' | Fehler'; }
}

// Neuer Stand: offene Ansicht läuft mit
export function setzeStand(s) {
  richte();
  stand = s;
  if (wunsch && festT === null) { const w = wunsch; wunsch = null; setTimeout(() => oeffne(w.art, w.arg, false), 900); return; }
  if (offen && !offen.zu && !offen.gefroren) auffrischen();
}

// Modell und Form je Art; „Schalten“ kommt aus schaltmodell.mjs
function modellFuer(art, arg) {
  if (Z.ARTEN.includes(art)) return Z.modell(stand, art);
  if (art !== 'schalten') return baueDetail(stand, art, arg);
  const m = SM.modell(stand);
  if (!m.flaechen.length) return null;
  const mel = stand && Array.isArray(stand.meldungen) ? stand.meldungen : [];
  m.meldung = typeof mel[0] === 'string' ? mel[0] : '';
  return m;
}
// „PV“ mit Feldern: Form je Seite (Felder: pvmodell.form; Verlauf: wie bisher, dazu dass es Felder gibt)
function formPv(m, o) {
  if (!m.pvFelder) return form(m);
  const seite = PM.startSeite(m.pvFelder, o && o.pvSeite);
  return `${seite}|${seite === 'felder' ? PM.form(m.pvFelder) : form(m)}`;
}
const formFuer = (m, o) => (m && Z.ARTEN.includes(m.art) ? m.form : m && m.art === 'schalten' ? JSON.stringify(['schalten', m.flaechen.map((f) => [f.name, f.art, f.symbol, f.alt, f.gruppe, f.dimmbar === true]), m.hinweis]) : m && m.art === 'pv' ? formPv(m, o) : form(m));

// Stufe aus daten.mjs (gewünscht und Drossel)
export function setzeStufe(st) {
  if (st === stufe) return;
  stufe = st;
  if (!offen || offen.zu) return;
  for (const x of offen.schleifen) {
    if (!x.a) continue;
    const erlaubt = st === 'voll' || (st === 'ruhig' && x.art === 'fluss');
    if (!erlaubt) { x.a.cancel(); x.a = null; if (x.ruhend) x.ruhend(); else x.el.style.opacity = '0'; }
  }
  if (offen.wp3d) offen.wp3d.stufe();
  if (offen.wb3d) offen.wb3d.stufe();
  if (offen.nz3d) offen.nz3d.stufe();
  if (offen.pv3d) offen.pv3d.stufe();
  if (offen.hs3d) offen.hs3d.stufe();
  if (offen.sp3d) offen.sp3d.stufe();
  if (offen.we3d) offen.we3d.stufe();
}

// Ohne Bewegung zurück zur Übersicht (Bildschirm aus)
export function zu() { aufraeumen(); }

// Sender für „Schalten“ und die Wallbox: fn(rumpf) → Promise<boolean> (angenommen); rumpf {name, wert} bzw. {ladepunkt, modus|ziel}
export function setzeSender(fn) { sender = typeof fn === 'function' ? fn : null; }

// ?zeige= nur, wenn die Seite eine Vorlage zeigt (die es nur mit VORLAGEN=1 gibt) – oder mit ?diagnose (Messung am Tablet, echte Werte)
export function start(erlaubt) {
  if (!erlaubt) return;
  const liste = wunschLesen(P.get('zeige'));
  if (!liste.length) return;
  if (festT !== null) {
    // Standbilder des Bereichs „Schalten“: &unterwegs=<Name>@<s> bzw. &bestaetigt=<Name>@<s> (nur mit Vorlage und #t)
    const pr = (k) => { const m = /^(.{1,40})@([0-9.]{1,6})$/.exec(P.get(k) || ''); return m ? { name: m[1], ms: parseFloat(m[2]) * 1000 } : null; };
    probe = { unterwegs: pr('unterwegs'), bestaetigt: pr('bestaetigt') };
    dreh = drehAus(P.get('dreh'));
    drehWb = P.get('dreh');
    drehNz = P.get('dreh');
    drehPv = P.get('dreh');
    drehHaus = P.get('dreh');
    drehSp = P.get('dreh');
    if (stand) standbild(liste, festT);
    return;
  }
  if (stand) setTimeout(() => oeffne(liste[0].art, liste[0].arg, false), 900); else wunsch = liste[0];
}

// Ein Bild für die Zeit t (s): alle Animationen anhalten und auf ihre Zeit stellen
function standbild(liste, t) {
  let w = liste[0];
  let lokal = t;
  if (ablauf) {
    const i = Math.min(liste.length - 1, Math.floor(t / ABSCHNITT_S));
    w = liste[i];
    lokal = t - i * ABSCHNITT_S;
  }
  const auf = ablauf ? AUF_S : 0;
  if (lokal < auf) return;
  if (w.art === 'schalten' && probe && probe.unterwegs) {
    const f = SM.modell(stand).flaechen.find((x) => x.name === probe.unterwegs.name);
    const ziel = !f ? null : f.art === 'schalter' || f.art === 'licht' ? (f.an ? 0 : 1) : f.art === 'temperatur' ? SM.naechster(f, null, 1) : null;
    if (ziel !== null) ausstehend.set(f.name, { ziel, seit: Date.now() });
  }
  // Standbild der Wallbox: &unterwegs=<Ladepunkt>@<s> wünscht „Schnell“ (oder „Sonne“, wenn schon „Schnell“)
  if (w.art === 'wallbox' && probe && probe.unterwegs) {
    const m = baueDetail(stand, 'wallbox');
    const p = m ? m.punkte.find((x) => x.name === probe.unterwegs.name) : null;
    if (p && p.steuerung) wbWunsch.set(wbSchl(p.name, 'modus'), { ziel: p.steuerung.aktiv === 'now' ? 'pv' : 'now', seit: Date.now() });
  }
  const o = oeffne(w.art, w.arg, true);
  if (!o) return;
  stelle(o.anims, (lokal - auf) * 1000);
  if (o.wp3d) o.wp3d.stelle(lokal - auf);
  if (o.wb3d) o.wb3d.stelle(lokal - auf);
  if (o.nz3d) o.nz3d.stelle(lokal - auf);
  if (o.pv3d) o.pv3d.stelle(lokal - auf);
  if (o.hs3d) o.hs3d.stelle(lokal - auf);
  if (o.sp3d) o.sp3d.stelle(lokal - auf);
  if (o.we3d) o.we3d.stelle(lokal - auf);
  if (ablauf && lokal >= ZU_S) {
    const zuA = schliesse(true);
    const ms = (lokal - ZU_S) * 1000;
    if (ms >= ZU_MS) aufraeumen(); else stelle(zuA, ms);
  }
}
function stelle(liste, ms) {
  for (const a of liste) { a.pause(); a.currentTime = ms; }
}

// ---------- Bausteine
function h(tag, cls, eltern, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  if (eltern) eltern.appendChild(e);
  return e;
}
function s(tag, a, eltern) {
  const e = document.createElementNS(NS, tag);
  for (const k in a) e.setAttribute(k, a[k]);
  if (eltern) eltern.appendChild(e);
  return e;
}
function lage(e, x, y, w, hh) {
  e.style.left = `${x}px`; e.style.top = `${y}px`;
  if (w !== undefined) e.style.width = `${w}px`;
  if (hh !== undefined) e.style.height = `${hh}px`;
  return e;
}
// Endzustand einer Bewegung fest setzen (ohne Bewegung)
function endzustand(el, frames) {
  const f = frames[frames.length - 1];
  if (f.transform !== undefined) el.style.transform = f.transform;
  if (f.opacity !== undefined) el.style.opacity = String(f.opacity);
}
// Einmalige Bewegung; ohne Bewegung (still) steht sofort der Endzustand
function anim(o, el, frames, opt) {
  if (o.still) { endzustand(el, frames); return null; }
  const a = el.animate(frames, { fill: 'both', ...opt });
  o.anims.push(a);
  // Fertige Bewegung abnehmen, ihr Endzustand bleibt als Stil stehen: Am Fire-Tablet (Fully, Android-WebView, Schriftgröße 90 %)
  // wurden Kästen, an denen eine fertige, aber über „fill“ weiter wirkende Bewegung hing, um ihre Mitte gestaucht gezeichnet
  // (Kalender 0,88 × 0,79; Lage laut Gerät richtig). Ohne die Bewegung (&still, &fest) stimmte es (02.12.2026). Standbilder (gefroren)
  // stellen ihre Bewegungen selbst und behalten sie.
  if (!o.gefroren && a && typeof a.addEventListener === 'function') a.addEventListener('finish', () => abnehmen(a));
  return a;
}
function abnehmen(a) {
  try {
    if (typeof a.commitStyles === 'function') a.commitStyles();
    a.cancel();
  } catch { /* nicht darstellbar (z. B. schon entfernt): Bewegung bleibt stehen */ }
}
// Endlose Schleife: art 'fluss' läuft in voll und ruhig, 'deko' nur in voll; sonst unsichtbar (ruhend)
function schleife(o, el, frames, opt, art, ruhend) {
  const erlaubt = !o.gefroren ? (stufe === 'voll' || (stufe === 'ruhig' && art === 'fluss')) : true;
  if (!erlaubt || (o.gefroren && o.still)) {
    if (ruhend) ruhend(); else el.style.opacity = '0';
    o.schleifen.push({ el, a: null, art, ruhend });
    return null;
  }
  const a = el.animate(frames, { fill: 'both', iterations: Infinity, ...opt });
  if (!o.still) o.anims.push(a);
  o.schleifen.push({ el, a, art, ruhend });
  return a;
}
// Läuft beim Schließen rückwärts (Held, Übersicht)
function umkehrbar(o, el, frames, opt) {
  anim(o, el, frames, opt);
  o.umkehr.push({ el, frames });
}
// Gestaffeltes Erscheinen; beim Schließen blendet es aus
function auf(o, el, delay, dy = 18) {
  anim(o, el, [{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'translateY(0px)' }],
    { duration: 480, delay, easing: RAUS });
  o.aus.push(el);
}
function blendeEin(o, el, delay, dauer = 420) {
  anim(o, el, [{ opacity: 0 }, { opacity: 1 }], { duration: dauer, delay, easing: 'linear' });
  o.aus.push(el);
}
const umdrehen = (frames) => frames.slice().reverse().map((f) => {
  const g = { ...f };
  if (typeof f.offset === 'number') g.offset = 1 - f.offset;
  return g;
});

// Wertblock: Zahl groß, Einheit klein und grau, Bezeichnung darunter. Mit schluessel läuft er mit neuen Ständen mit.
function fuelleZahl(zl, w) {
  while (zl.firstChild) zl.removeChild(zl.firstChild);
  zl.className = `d-zahl${w.grau ? ' grau' : ''}${w.leicht ? ' leicht' : ''}`;
  if (w.pfeil) { const p = h('span', 'p', zl, w.pfeil); p.style.color = w.grau ? GRAU : w.pfeilFarbe; }
  zl.appendChild(document.createTextNode(w.zahl));
  if (w.einheit) h('span', w.einheit === '°' ? 'e grad' : 'e', zl, w.einheit);
}
// Zahl samt Einheit höchstens so breit wie „passe“ (Pixel): bei Bedarf kleinere Schrift, nie größere als gr
function passeZahl(zl, gr, passe) {
  zl.style.fontSize = `${gr}px`;
  zl.style.display = 'inline-block'; // so ist offsetWidth die Breite des Inhalts, nicht des Kastens
  const b = zl.offsetWidth;
  zl.style.display = '';
  if (b > passe) zl.style.fontSize = `${(gr * passe / b).toFixed(1)}px`;
}
// Wort unter der Zahl im Ring: Zeilen und Schriftgröße aus wortImRing (Modell); mehrere Zeilen je eine eigene Zeile
function setzeName(name, wr) {
  while (name.firstChild) name.removeChild(name.firstChild);
  const px = wr.schriftPx;
  name.style.fontSize = `${px}px`;
  const zh = Math.round(px * ZEILENABSTAND);
  wr.zeilen.forEach((z, i) => {
    const d = h('div', '', name, z);
    d.style.lineHeight = `${px}px`;
    if (i > 0) d.style.marginTop = `${zh - px}px`;
  });
}
function wert(o, eltern, x, y, w, { gr = 44, ausr = 'links', breite = 300, fett, schluessel, ohneName, passe, wortRing, zeilen } = {}) {
  const b = h('div', `d-wert inhalt${ausr !== 'links' ? ` ${ausr}` : ''}`, eltern);
  b.style.top = `${y}px`;
  if (ausr === 'mitte') { b.style.left = `${x - breite / 2}px`; b.style.width = `${breite}px`; } else if (ausr === 'rechts') { b.style.left = `${x - breite}px`; b.style.width = `${breite}px`; } else b.style.left = `${x}px`;
  const zl = h('div', 'd-zahl', b);
  zl.style.fontSize = `${gr}px`;
  if (fett) zl.style.fontWeight = fett;
  fuelleZahl(zl, w);
  if (fett) zl.style.fontWeight = w.leicht ? '' : fett;
  if (passe) passeZahl(zl, gr, passe);
  let name = null;
  if (!ohneName && w.name) {
    name = h('div', 'd-name', b, wortRing || zeilen ? '' : w.name);
    if (wortRing) setzeName(name, wortRing);
    else if (zeilen) setzeNameTeile(name, w.name);
  }
  if (schluessel) o.felder[schluessel] = { zl, name, fett, gr, passe, zeilen };
  return b;
}
function setzeWert(f, w, wortRing) {
  fuelleZahl(f.zl, w);
  if (f.fett) f.zl.style.fontWeight = w.leicht ? '' : f.fett;
  if (f.passe) passeZahl(f.zl, f.gr, f.passe);
  if (f.name && wortRing) setzeName(f.name, wortRing);
  else if (f.name && f.zeilen) { if (f.name.dataset.text !== w.name) setzeNameTeile(f.name, w.name); }
  else if (f.name && f.name.textContent !== w.name) f.name.textContent = w.name;
}
// Bezeichnung auf mehrere Zeilen verteilt: an jedem „ · “ beginnt eine neue Zeile (gleiche Schrift wie sonst, nur textContent)
function setzeNameTeile(name, text) {
  while (name.firstChild) name.removeChild(name.firstChild);
  name.dataset.text = text;
  String(text).split(' · ').forEach((z, i) => { const d = h('div', '', name, z); d.style.lineHeight = '24px'; if (i > 0) d.style.marginTop = '0px'; });
}

// Bogen (Ladestand, Eigenstrom): zwei Halbkreise, die in je einer Hälfte gedreht werden – nur transform
const raus3 = (t) => 1 - (1 - t) ** 3;
function bogen(o, cx, cy, R, sw, farbe, anteil, delay, dauer) {
  const D = 2 * R + sw;
  const box = lage(h('div', 'inhalt', ebene), cx - D / 2, cy - D / 2, D, D);
  const c = D / 2;
  const halbe = [
    { links: c, dreh: -c, d: `M${c},${c + R} A${R},${R} 0 0 1 ${c},${c - R}` }, // rechte Hälfte zeigt den gedrehten linken Halbkreis
    { links: 0, dreh: 0, d: `M${c},${c - R} A${R},${R} 0 0 1 ${c},${c + R}` },
  ].map((q) => {
    const hb = lage(h('div', 'd-halb', box), q.links, 0, c, D);
    const dr = lage(h('div', '', hb), q.dreh, 0, D, D);
    const sv = s('svg', { viewBox: `0 0 ${D} ${D}`, width: D, height: D }, dr);
    s('path', { d: q.d, fill: 'none', stroke: farbe, 'stroke-width': sw }, sv);
    return dr;
  });
  const kappe = (el) => { const k = lage(h('div', 'd-kappe', el), c - sw / 2, c - R - sw / 2, sw, sw); k.style.background = farbe; return k; };
  const anfang = kappe(box);
  const endeDreh = lage(h('div', '', box), 0, 0, D, D);
  kappe(endeDreh);
  const A = 360 * Math.max(0, Math.min(1, anteil));
  const N = 36;
  const r = []; const l = []; const e = [];
  for (let i = 0; i <= N; i++) {
    const a = A * raus3(i / N);
    r.push({ transform: `rotate(${Math.min(a, 180).toFixed(2)}deg)` });
    l.push({ transform: `rotate(${Math.max(0, a - 180).toFixed(2)}deg)` });
    e.push({ transform: `rotate(${a.toFixed(2)}deg)` });
  }
  const opt = { duration: dauer, delay, easing: 'linear' };
  anim(o, halbe[0], r, opt);
  anim(o, halbe[1], l, opt);
  anim(o, endeDreh, e, opt);
  anim(o, anfang, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay, easing: 'linear' });
  anim(o, endeDreh, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay, easing: 'linear' });
  o.aus.push(box);
  return box;
}

// Kleiner Ring mit Anteil (Sonne)
function kleinerRing(o, rx, ry, anteil, delay) {
  const spur = lage(h('div', 'd-kappe', ebene), rx - 24, ry - 24, 48, 48);
  spur.style.border = `6px solid ${SPUR}`;
  blendeEin(o, spur, delay - 200, 300);
  if (anteil !== null && anteil > 0) bogen(o, rx, ry, 21, 6, GRUEN, anteil, delay, 900);
}

// Pille mit Zustandspunkt
function pille(o, x, y, z, delay, { rechts, schein } = {}) {
  const p = h('div', 'd-pille inhalt', ebene, z.text);
  if (schein) {
    const sch = h('div', 'd-pillenschein', p);
    schleife(o, sch, [{ opacity: 0.25 }, { opacity: 1 }, { opacity: 0.25 }], { duration: 1600, delay: delay + 300, easing: 'ease-in-out' }, 'deko', () => { sch.style.opacity = '0.6'; });
  }
  if (rechts) { p.style.right = `${1280 - x}px`; p.style.top = `${y}px`; } else lage(p, x, y);
  if (z.text === STRICH) p.style.color = GRAU;
  const hof = h('div', 'd-hof', p); hof.style.background = z.farbe;
  const pk = h('div', 'd-punkt', p); pk.style.background = z.farbe;
  if (z.puls) schleife(o, hof, [{ transform: 'scale(1)', opacity: 0.7 }, { transform: 'scale(2.8)', opacity: 0 }], { duration: 1600, delay: delay + 300, easing: 'cubic-bezier(.2,.6,.4,1)' }, 'deko');
  else hof.style.opacity = '0';
  auf(o, p, delay);
  return p;
}

// ---------- Symbole (Zeichnung wie in der Übersicht, im 48er-Feld um 0/0)
function symbol(id, sv, o, ic, IG, ring, q = 1) {
  const g = s('g', { fill: 'none', stroke: WEISS, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sv);
  if (ring.zustand === 'fehlt') g.setAttribute('opacity', '0.35');
  if (id === 'akku') {
    s('rect', { x: -19, y: -10, width: 34, height: 20, rx: 3.5 }, g);
    s('rect', { x: 16.5, y: -4.5, width: 3.5, height: 9, rx: 1, fill: WEISS, stroke: 'none' }, g);
    [0, 1, 2].forEach((i) => {
      const grund = ring.soc !== null && ring.soc / 100 >= (i + 0.5) / 3 ? 1 : 0.22;
      const b = s('rect', { x: -15 + i * 9.2, y: -6, width: 7, height: 12, rx: 1.2, fill: WEISS, stroke: 'none', opacity: grund }, g);
      if (ring.richtung !== 0) {
        const nr = ring.richtung < 0 ? i : 2 - i;
        const hell = Math.min(1, grund + 0.6);
        schleife(o, b, [{ opacity: grund }, { opacity: hell, offset: 0.08 }, { opacity: hell, offset: 0.3 }, { opacity: grund, offset: 0.4 }, { opacity: grund }],
          { duration: 1150, delay: 700 + nr * 383, easing: 'linear' }, 'deko', () => {});
      }
    });
  } else if (id === 'pv') {
    s('polygon', { points: '-15,3 15,3 19,17 -19,17' }, g);
    s('line', { x1: -5, y1: 3, x2: -6.4, y2: 17 }, g);
    s('line', { x1: 5, y1: 3, x2: 6.4, y2: 17 }, g);
    s('line', { x1: -17, y1: 10, x2: 17, y2: 10 }, g);
    s('path', { d: 'M-7.5,-2 A7.5,7.5 0 0 1 7.5,-2', fill: WEISS }, g);
    const an = ring.zustand === 'gibt';
    for (let i = 0; i < 5; i++) {
      const w = (-150 + i * 30) * Math.PI / 180;
      const a = 11.5; const b = a + (an ? 3.2 : 2.2);
      s('line', { x1: a * Math.cos(w), y1: -2 + a * Math.sin(w), x2: b * Math.cos(w), y2: -2 + b * Math.sin(w), opacity: an ? 1 : 0.45 }, g);
    }
  } else if (id === 'netz') {
    [[0, -20, -11, 20], [0, -20, 11, 20], [-14, -10, 14, -10], [-10, -2, 10, -2], [-6.6, 4, 11, 20], [6.6, 4, -11, 20], [-14, -10, -14, -6], [14, -10, 14, -6]]
      .forEach((z) => s('line', { x1: z[0], y1: z[1], x2: z[2], y2: z[3] }, g));
  } else if (id === 'haus') {
    s('path', { d: 'M-15,0 L0,-14 L15,0 L15,17 L-15,17 Z', fill: WEISS, stroke: 'none' }, g);
    s('polyline', { points: '-20,2 0,-17 20,2' }, g);
    s('path', { d: 'M2.5,-5 L-5.5,6 L-0.5,6 L-3,15 L6,3 L1,3 Z', fill: FL, stroke: 'none' }, g);
  } else if (id === 'wall') {
    // Wallbox wie in der Übersicht: Leuchtring in der Farbe des Zustands; beim Laden ein weicher grüner Schein, der langsam
    // atmet, und ein heller Bogen, der im Leuchtring umläuft (beide als eigene Ebene, bewegt nur über opacity bzw. transform)
    const lz = ring.leuchtring === 'lädt' || ring.leuchtring === 'angesteckt' ? ring.leuchtring : 'frei';
    sv.setAttribute('overflow', 'visible'); // das Gehäuse reicht etwas über das 48er-Feld hinaus (wie in der Übersicht)
    const teil = wallboxSymbol(g, s);
    // q: im großen Ring der Wallbox-Ansicht steht das Symbol größer (wie in der Probe); gezeichnet wird größer, nicht vergrößert
    if (q !== 1) teil.g.setAttribute('transform', `scale(${(WALLBOX.massstab * q).toFixed(4)})`);
    teil.ring.setAttribute('stroke', LEUCHTRING[lz].farbe);
    teil.ring.setAttribute('opacity', String(LEUCHTRING[lz].deckkraft));
    teil.bogen.setAttribute('display', 'none'); // der Bogen der Ansicht dreht in seiner eigenen Ebene
    if (lz === 'lädt') {
      const e = IG / 48;
      const k = WALLBOX.massstab * q;
      const mx = IG / 2 + WALLBOX.led.cx * k * e;
      const my = IG / 2 + WALLBOX.led.cy * k * e;
      // Schein: Verlauf als Hintergrund (kein Filter), unter dem Symbol
      const SD = 34 * k * e;
      const schein = lage(h('div', '', null), mx - SD / 2, my - SD / 2, SD, SD);
      schein.style.borderRadius = '50%';
      schein.style.background = 'radial-gradient(circle, rgba(105,195,80,0.6) 0%, rgba(105,195,80,0.42) 32%, rgba(105,195,80,0.16) 56%, rgba(105,195,80,0) 72%)';
      ic.insertBefore(schein, ic.firstChild);
      schleife(o, schein, [{ opacity: 0.45 }, { opacity: 1 }, { opacity: 0.45 }], { duration: 2400, easing: 'ease-in-out' }, 'deko',
        () => { schein.style.opacity = '0.8'; });
      // Bogen: Kreis um die Mitte der eigenen Ebene, Strich wie in der Übersicht
      const lr = WALLBOX.led.r;
      const BD = 2 * (lr + 2) * k * e;
      const dreh = lage(h('div', '', ic), mx - BD / 2, my - BD / 2, BD, BD);
      const bs = s('svg', { viewBox: `${-(lr + 2)} ${-(lr + 2)} ${2 * (lr + 2)} ${2 * (lr + 2)}`, width: BD, height: BD }, dreh);
      s('circle', { r: lr, fill: 'none', stroke: LEUCHT_BOGEN, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-dasharray': WALLBOX.bogenStrich,
        transform: `rotate(${WALLBOX.bogenStart})` }, bs);
      schleife(o, dreh, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 1600, easing: 'linear' }, 'deko');
    }
  }
}

// Held: der Ring aus der Übersicht, groß an seinem neuen Platz gebaut und von der alten Lage aus hineingezogen
function heldRing(o, id, K, cx, cy, R, ring, icon, mitSpur, hoch = 0) {
  const D = (2 * R * 60) / 54;
  const box = lage(h('div', 'd-held inhalt', ebene), cx - D / 2, cy - D / 2, D, D);
  const sv = s('svg', { viewBox: '-60 -60 120 120', width: D, height: D }, box);
  lage(sv, 0, 0);
  s('circle', { r: 54, fill: FL }, sv);
  if (mitSpur) s('circle', { r: 54, fill: 'none', stroke: SPUR, 'stroke-width': 5 }, sv);
  const farbig = s('circle', { r: 54, fill: 'none', stroke: ring.farbe, 'stroke-width': 5 }, sv);
  const IG = 120;
  const ic = lage(h('div', '', box), D / 2 - IG / 2, D / 2 - IG / 2, IG, IG);
  const isv = s('svg', { viewBox: '-24 -24 48 48', width: IG, height: IG }, ic);
  lage(isv, 0, 0);
  const q = icon.q || 1; // Symbol im großen Ring um q größer gezeichnet; der Flug beginnt trotzdem in der Größe der Übersicht
  symbol(id, isv, o, ic, IG, ring, q);
  const s0 = ORT.r / R;
  const dauer = 720;
  umkehrbar(o, box, [{ transform: `translate(${(K.x - cx).toFixed(1)}px, ${(K.y - cy).toFixed(1)}px) scale(${s0.toFixed(4)})` },
    { transform: 'translate(0px, 0px) scale(1)' }], { duration: dauer, easing: RAUS });
  const f0 = 1.12 / ((IG / 48) * s0) / q;
  umkehrbar(o, ic, [{ transform: `translate(0px, 0px) scale(${f0.toFixed(4)})` }, { transform: `translate(0px, ${icon.dy - hoch}px) scale(${icon.f})` }],
    { duration: dauer, easing: RAUS });
  if (mitSpur) umkehrbar(o, farbig, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, delay: 400, easing: 'linear' });
  o.verbergen.push(...K.ring);
  return box;
}

// Beschriftung eines Punktes im Verlauf: ganz über der Kurve (die Fläche darunter gehört zur Kurve), weder Linie
// noch Fläche noch andere Beschriftungen berührt; unter den möglichen Lagen die nächste am Punkt.
function platziere(blk, px, py, kurve, belegt, rahmen) {
  const w = blk.offsetWidth + 8; const hh = blk.offsetHeight + 4;
  const { box: wahl } = markenPlatz({ w, hh, px, py, kurve, belegt, rahmen });
  blk.style.left = `${wahl.x0 + 4}px`; blk.style.top = `${wahl.y0 + 2}px`; blk.style.width = `${w - 8}px`;
  const mitte = (wahl.x0 + wahl.x1) / 2;
  blk.classList.add(Math.abs(mitte - px) < w / 4 ? 'mitte' : mitte < px ? 'rechts' : 'x');
  belegt.push(wahl);
}

// Verlauf wie beim Speicher: Gitter, Achsen, Kurve mit Fläche, die sich mit einem Stift von links nach rechts
// zeichnet; Beschriftungen erscheinen, wenn der Stift vorbeikommt
function bezier([x1, y1, x2, y2]) {
  const b = (a1, a2, t) => 3 * a1 * t * (1 - t) ** 2 + 3 * a2 * t * t * (1 - t) + t ** 3;
  const tafel = [];
  for (let i = 0; i <= 400; i++) { const t = i / 400; tafel.push([b(x1, x2, t), b(y1, y2, t)]); }
  return (p) => { for (const [x, y] of tafel) if (y >= p) return x; return 1; };
}
// unten: zusätzliche Höhe unter der Kurve (Wetter: Niederschlag als Balken, v.balken); v.farbig (Wetter): Linie und Fläche
// farbig nach dem Wert (true) bzw. grau (false); ohne Angabe weiß wie bisher
function verlauf(o, v, { X, Y, W, H, titelX = X - 72, unten = 0 }) {
  const titel = lage(h('div', 'd-klein', ebene, v.titel), titelX, VERLAUF_KOPF.y);
  auf(o, titel, 240, 10);
  // Achse von ymin (Vorgabe 0) bis ymax; Marken [h, Text, Linie]: ohne Text keine Beschriftung, Linie false ohne Linie
  const y0 = typeof v.ymin === 'number' ? v.ymin : 0;
  const xz = (t) => X + (Math.max(0, Math.min(v.hMax, t)) / v.hMax) * W;
  const yz = (x) => Y + H - ((Math.max(y0, Math.min(v.ymax, x)) - y0) / (v.ymax - y0)) * H;
  const gitter = [];
  for (let x = y0, n = 0; x <= v.ymax + 1e-9 && n < MAX_SCHRITTE; x += v.schritt, n++) {
    gitter.push(lage(h('div', 'd-gitter', ebene), X, yz(x) - 1, W));
    gitter.push(lage(h('div', 'd-achse rechts', ebene, v.achse(Math.round(x * 10) / 10)), X - 84, yz(x) - 9, 70));
  }
  const belegt = [];
  for (const mk of v.marken) {
    if (mk[2] !== false) gitter.push(lage(h('div', 'd-gitter', ebene), xz(mk[0]) - 1, Y, 2, H + unten));
    if (mk[1] === '') continue;
    gitter.push(lage(h('div', 'd-achse mitte', ebene, mk[1]), xz(mk[0]), Y + H + unten + 18));
    belegt.push({ x0: xz(mk[0]) - 22, x1: xz(mk[0]) + 22, y0: Y + H + 14, y1: Y + H + unten + 40 });
  }
  gitter.forEach((g) => blendeEin(o, g, 260, 360));
  const RAND = 14;
  const FW = W + 2 * RAND; const FH = H + unten + 2 * RAND;
  const fenster = lage(h('div', 'd-fenster inhalt', ebene), X - RAND, Y - RAND, FW, FH);
  const innen = lage(h('div', '', fenster), 0, 0, FW, FH);
  const sv = s('svg', { viewBox: `0 0 ${FW} ${FH}`, width: FW, height: FH }, innen);
  lage(sv, 0, 0);
  const defs = s('defs', {}, sv);
  const id = `dFl${Math.random().toString(36).slice(2, 8)}`;
  const lg = s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  s('stop', { offset: '0', 'stop-color': WEISS, 'stop-opacity': 0.16 }, lg);
  s('stop', { offset: '1', 'stop-color': WEISS, 'stop-opacity': 0 }, lg);
  const pt = v.punkte.map((q) => [xz(q[0]) - X + RAND, yz(q[1]) - Y + RAND]);
  const linie = `M${pt.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' L')}`;
  const flaeche = `${linie} L${pt[pt.length - 1][0].toFixed(1)},${H + RAND} L${pt[0][0].toFixed(1)},${H + RAND} Z`;
  let strich = WEISS;
  if (v.farbig === undefined) s('path', { d: flaeche, fill: `url(#${id})` }, sv);
  else {
    // Farbe nach dem Wert als Verlauf entlang der Linie (höchstens 120 Haltepunkte); die Fläche darunter in derselben Farbe,
    // nach unten ausgeblendet (Maske). Alte Vorhersage: grau.
    const xa = pt[0][0]; const xb = pt[pt.length - 1][0];
    const lgf = s('linearGradient', { id: `${id}f`, gradientUnits: 'userSpaceOnUse', x1: xa.toFixed(1), y1: 0, x2: xb.toFixed(1), y2: 0 }, defs);
    const schritt = Math.max(1, Math.ceil(pt.length / 120));
    for (let i = 0; i < pt.length; i += schritt) {
      s('stop', { offset: xb > xa ? ((pt[i][0] - xa) / (xb - xa)).toFixed(4) : '0', 'stop-color': v.farbig ? tempFarbe(v.punkte[i][1]) : GRAU }, lgf);
    }
    s('stop', { offset: '1', 'stop-color': v.farbig ? tempFarbe(v.punkte[pt.length - 1][1]) : GRAU }, lgf);
    const lm = s('linearGradient', { id: `${id}m`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    s('stop', { offset: '0', 'stop-color': WEISS, 'stop-opacity': 0.42 }, lm);
    s('stop', { offset: '1', 'stop-color': WEISS, 'stop-opacity': 0.02 }, lm);
    const maske = s('mask', { id: `${id}k`, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: FW, height: H + 2 * RAND }, defs);
    s('rect', { x: 0, y: RAND, width: FW, height: H, fill: `url(#${id}m)` }, maske);
    s('path', { d: flaeche, fill: `url(#${id}f)`, mask: `url(#${id}k)` }, sv);
    strich = `url(#${id}f)`;
  }
  s('path', { d: linie, fill: 'none', stroke: strich, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, sv);
  // Niederschlag als Balken unter der Kurve (gleiche Zeitachse): Höhe nach mm, Deckkraft nach Wahrscheinlichkeit
  if (v.balken && unten > 0) {
    const b0 = RAND + H + 16; const bh = unten - 22; const b1 = b0 + bh;
    s('rect', { x: RAND, y: b1, width: W, height: 2, fill: '#2a2a2a' }, sv);
    for (const b of v.balken.liste) {
      if (!(b.mm > 0)) continue;
      const xa = xz(b.von) - X + RAND; const xb = xz(b.bis) - X + RAND;
      const hh = Math.max(2, b.anteil * bh);
      s('rect', { x: (xa + 0.8).toFixed(1), y: (b1 - hh).toFixed(1), width: Math.max(1, xb - xa - 1.6).toFixed(1), height: hh.toFixed(1), rx: 1.5,
        fill: v.farbig === false ? GRAU : b.farbe, opacity: b.deckkraft.toFixed(2) }, sv);
    }
    const einheit = lage(h('div', 'd-achse rechts', ebene, `${String(Math.round(v.balken.ymax * 10) / 10).replace('.', ',')} mm`), X - 84, Y + H + 16 - 9, 70);
    if (v.balken.leer) {
      const leer = lage(h('div', 'd-klein d-mittig', ebene, v.balken.text), X, Y + H + 16 + bh / 2 - 10, W);
      leer.style.fontSize = '18px';
      blendeEin(o, leer, 1400, 400);
    }
    blendeEin(o, einheit, 260, 360);
  }
  const START = 560; const DAUER = 1500;
  const ease = `cubic-bezier(${ZEICHNEN.join(',')})`;
  anim(o, fenster, [{ transform: `translateX(${-FW}px)` }, { transform: 'translateX(0px)' }], { duration: DAUER, delay: START, easing: ease });
  anim(o, innen, [{ transform: `translateX(${FW}px)` }, { transform: 'translateX(0px)' }], { duration: DAUER, delay: START, easing: ease });
  o.aus.push(fenster);
  // Kurve in Bühnenmaßen (dicht abgetastet) für Stift und Platzwahl
  const pb = pt.map((q) => [q[0] + X - RAND, q[1] + Y - RAND]);
  const kurve = [];
  for (let i = 1; i < pb.length; i++) {
    const [ax, ay] = pb[i - 1]; const [bx, by] = pb[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 3));
    for (let k = 0; k <= n; k++) kurve.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  const kurveY = (x) => {
    for (let i = 1; i < pb.length; i++) {
      if (pb[i][0] >= x) {
        const a = pb[i - 1]; const b = pb[i];
        const f = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 1;
        return a[1] + (b[1] - a[1]) * f;
      }
    }
    return pb[pb.length - 1][1];
  };
  const x0 = pb[0][0]; const x1 = pb[pb.length - 1][0];
  const stift = lage(h('div', '', ebene), 0, 0);
  h('div', 'd-hofstift', stift);
  h('div', 'd-stift', stift);
  const N = 80; const kf = [];
  for (let i = 0; i <= N; i++) {
    const kante = X - RAND + (FW * i) / N;
    const x = Math.max(x0, Math.min(x1, kante));
    kf.push({ transform: `translate(${x.toFixed(1)}px, ${kurveY(x).toFixed(1)}px)`, opacity: i === 0 || i >= N - 4 ? 0 : 1 });
  }
  anim(o, stift, kf, { duration: DAUER, delay: START, easing: ease });
  o.aus.push(stift);
  const zeit = bezier(ZEICHNEN);
  const wann = (x) => START + DAUER * zeit((x - (X - RAND)) / FW);
  // Marken beginnen frühestens unter der Überschrift (eigene Zeile über dem Zeichenfeld)
  const rahmen = markenRahmen({ X, Y, W, H, unten });
  for (const b of v.beschriftungen) {
    const [px, py] = pb[b.i];
    const pk = lage(h('div', 'd-punktmarke', ebene), px, py);
    const blk = wert(o, ebene, 0, 0, { zahl: b.zahl, einheit: b.einheit, name: b.name, grau: false, pfeil: '' }, { gr: 34 });
    blk.classList.add('d-etikett');
    if (b.farbe) blk.firstChild.style.color = b.farbe; // Wetter: höchste in der Farbe ihres Werts, tiefste blau
    platziere(blk, px, py, kurve, belegt, rahmen);
    const d = wann(px);
    anim(o, pk, [{ opacity: 0, transform: 'scale(0.2)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 360, delay: d, easing: RAUS });
    o.aus.push(pk);
    o.spaeter.push([blk, d + 60]);
  }
}

// Ring links mit Verlauf rechts, oder ohne Verlauf mittig mit den Werten darunter
const MIT = { cx: 250, cy: 384, R: 150 };
const OHNE = { cx: 640, cy: 318, R: 150 };

// ---------- Ansichten
const BAU = {};

BAU.speicher = (o, m, T) => {
  const K = T.knoten.akku;
  const L = m.verlauf ? MIT : OHNE;
  const n = o.reihe;
  // Mit Zellspannungen: die obere Reihe rückt hoch, darunter eine zweite, kleinere Reihe in denselben Spalten
  const Z = m.zellen;
  const ZELLEN = ['zelleMin', 'zelleMax', 'abstand', 'spannung'];
  // mit Verlauf: Inhalt, Leistung und die beiden ersten Zellwerte wechseln mit der Szene ihren Platz (spLinks setzt sie)
  const links = [];
  if (m.verlauf) {
    const y = Z ? 584 : 636;
    links.push(wert(o, ebene, 160, y, m.werte.inhalt, { ausr: 'mitte', breite: 210, schluessel: 'inhalt' }));
    links.push(wert(o, ebene, 362, y, m.werte.leistung, { ausr: 'mitte', breite: 180, schluessel: 'leistung' }));
    n.push(...links);
    verlauf(o, m.verlauf, { X: 572, Y: 160, W: 650, H: 338 });
    n.push(wert(o, ebene, 572, y, m.werte.geladen, { schluessel: 'geladen' }));
    n.push(wert(o, ebene, 836, y, m.werte.entladen, { schluessel: 'entladen' }));
    if (Z) {
      const lage4 = [[160, 'mitte', 210], [362, 'mitte', 180], [572, 'links'], [836, 'links']];
      ZELLEN.forEach((k, i) => {
        const [x, ausr, breite] = lage4[i];
        const b = wert(o, ebene, x, 680, m.werte[k], { gr: 34, ausr, breite, schluessel: k });
        n.push(b);
        if (i < 2) links.push(b);
      });
    }
  } else {
    ['inhalt', 'leistung', 'geladen', 'entladen'].forEach((k, i) => {
      n.push(wert(o, ebene, 640 + (i - 1.5) * 250, Z ? 540 : 560, m.werte[k], { ausr: 'mitte', breite: 240, schluessel: k }));
    });
    if (Z) {
      ZELLEN.forEach((k, i) => {
        n.push(wert(o, ebene, 640 + (i - 1.5) * 250, 650, m.werte[k], { gr: 34, ausr: 'mitte', breite: 240, schluessel: k }));
      });
    }
  }
  spLinks(o, m, K, L, links); // Szene (Rückfall: der große Ring mit Bogen) und Ladestand
  return { ursprung: K };
};

// Speicher links: ein Batteriemodul in 3D (speicher3d.mjs), mit dem Finger frei drehbar; die Ladestandsanzeige leuchtet bis zum
// Ladestand in der Farbe des Bogens, Schimmer und Lichtstücke auf den Kabeln aus m.szene (Ladestand, Fluss, Stärke). Die Szene wächst
// aus dem Ring der Übersicht. Mit Verlauf steht sie in der linken Spalte, darunter nebeneinander Ladestand, Inhalt und Leistung (wie
// Leistung und „heute“ in den Ansichten „Haus“, „Wallbox“ und „PV“), auf der Höhe von „heute geladen/entladen“ rechts; mit
// Zellwerten ist die Szene etwas kleiner, die Reihe sitzt höher und die beiden ersten Zellwerte stehen unter Inhalt und Leistung. Ohne
// Verlauf steht die Szene etwas kleiner in der Mitte, der Ladestand links daneben, die Zeilen darunter wie bisher (wie in den
// Ansichten „Netz“ und „PV“). Rückfall ohne WebGL, ohne Modell oder bei verlorenem Kontext (auch, bis das Modell geladen ist): der
// große Ring mit Bogen wie bisher, die Zahlen dann an ihren bisherigen Plätzen.
const SP_KASTEN = { mit: { x: 0, q: 1 }, zellen: { x: 16, q: 0.94 }, ohne: { x: 410, q: 0.85 } }; // Lage und Maßstab des Kastens (Fläche 540 × 504 ab y 96)
const SP_ZAHLEN = {
  mit: { haupt: [88, 622], inhalt: [280, 636], leistung: [460, 636] },
  zellen: { haupt: [88, 570], inhalt: [280, 584], leistung: [460, 584], zelleMin: [280, 680], zelleMax: [460, 680] },
  ohne: { haupt: [190, 262] },
};
function spLinks(o, m, K, L, links) {
  const F = SPM.FLAECHE;
  const art = !m.verlauf ? 'ohne' : m.zellen ? 'zellen' : 'mit';
  const { x: bx, q } = SP_KASTEN[art];
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), bx, F.y, F.b, F.h);
  ebene.insertBefore(box, ebene.firstChild); // unter den Zahlen
  // aus dem Ring der Übersicht: die Szene beginnt in dessen Mitte und in etwa dessen Größe
  const s0 = (1.3 * ORT.r) / SPM.HEIM.hoehe;
  const mx = SPM.HEIM.mitte[0] - F.x; const my = SPM.HEIM.mitte[1] - F.y;
  const tx = K.x - bx - mx * s0; const ty = K.y - F.y - my * s0;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: `translate(0px, 0px) scale(${q})`, opacity: 1 }], { duration: 740, easing: RAUS });
  o.verbergen.push(...K.ring);
  const n = o.reihe;
  // Ladestand: unter bzw. neben der Szene kleiner, im Ring wie bisher; eigener Kasten, damit der Rückfall den Block tauschen kann
  // (erscheint wie bisher als erster Wert)
  const hk = lage(h('div', '', ebene), 0, 0);
  n.unshift(hk);
  const haupt = (imRing) => {
    while (hk.firstChild) hk.removeChild(hk.firstChild);
    if (imRing) wert(o, hk, L.cx, L.cy - 38, m.werte.haupt, { gr: 104, ausr: 'mitte', breite: 260, fett: 800, schluessel: 'haupt', passe: 204 });
    else {
      const [x, y] = SP_ZAHLEN[art].haupt;
      wert(o, hk, x, y, m.werte.haupt, { gr: 62, ausr: 'mitte', breite: 170, fett: 800, schluessel: 'haupt', passe: 160 });
    }
  };
  // Inhalt, Leistung und die beiden ersten Zellwerte (nur mit Verlauf): in der Szene an SP_ZAHLEN, im Ring an ihren bisherigen Plätzen
  const bisher = links.map((b) => [b.style.left, b.style.top]);
  const zahlen = (imRing) => {
    haupt(imRing);
    if (art === 'ohne') return;
    const z = SP_ZAHLEN[art];
    links.forEach((b, i) => {
      if (imRing) { [b.style.left, b.style.top] = bisher[i]; return; }
      const [x, y] = z[['inhalt', 'leistung', 'zelleMin', 'zelleMax'][i]];
      b.style.left = `${x - parseFloat(b.style.width) / 2}px`; b.style.top = `${y}px`;
    });
  };
  zahlen(false);
  // Rückfall: der Ring mit Bogen wie bisher (vor den Zahlen eingefügt); kommt er nach dem Öffnen, steht er ohne Flug
  let ring = null; let ringBogen = null; let ringSchleifen = [];
  const rueckfall = () => {
    if (ring) return;
    const vorher = o.schleifen.length; const still = o.still;
    if (o.bereit) o.still = true;
    try {
      ring = heldRing(o, 'akku', K, L.cx, L.cy, L.R, m.ring, { dy: -82, f: 0.62 }, true);
      if (m.bogen) ringBogen = bogen(o, L.cx, L.cy, L.R, 14, m.bogen.farbe, m.bogen.anteil, 420, 1150);
    } finally { o.still = still; }
    ebene.insertBefore(ring, box);
    if (ringBogen) ebene.insertBefore(ringBogen, box);
    ringSchleifen = o.schleifen.slice(vorher);
    box.style.visibility = 'hidden';
    zahlen(true);
  };
  const rueckfallWeg = () => {
    for (const x of ringSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    ringSchleifen = [];
    if (ring) { ring.remove(); ring = null; }
    if (ringBogen) { ringBogen.remove(); ringBogen = null; }
    box.style.visibility = '';
    zahlen(false);
  };
  let w = null;
  try {
    w = SP3D.erzeuge({
      doc: document, win: window, box, ebene, szene: m.szene,
      stufe: () => stufe, darf: () => offen === o && o.bereit && !o.zu, massstab: () => mass.k,
      punkt: (e) => ({ x: ((e.clientX - mass.x) / mass.k - bx) / q + F.x, y: ((e.clientY - mass.y) / mass.k - F.y) / q + F.y }),
      lage: o.sp3dLage || null, standbild: o.gefroren ? SPM.blickAus(drehSp) : null,
      rueckfall, rueckfallWeg,
    });
  } catch (e) { console.error('Speicher 3D:', e); w = null; }
  o.sp3d = w;
  if (!w) rueckfall();
}

BAU.pv = (o, m, T) => {
  const K = T.knoten.pv;
  // Mit PV-Feldern zwei Seiten („Felder“ zuerst, „Verlauf“ wie bisher), Umschalter im Kopf und Wischen; ohne nur „Verlauf“
  o.pvSeite = PM.startSeite(m.pvFelder, o.pvSeite || o.arg);
  if (m.pvFelder) pvUmschalter(o);
  if (o.pvSeite === 'felder' && pvFelder(o, m)) return { ursprung: K };
  o.pvSeite = 'verlauf';
  const L = m.verlauf ? MIT : OHNE;
  const n = o.reihe;
  pvLinks(o, m, K, L); // Szene (Rückfall: der große Ring), Leistung und „heute erzeugt“
  if (m.verlauf) {
    verlauf(o, m.verlauf, { X: 572, Y: 160, W: 650, H: 338 });
    n.push(wert(o, ebene, 572, 636, m.werte.erwartetHeute, { schluessel: 'erwartetHeute' }));
    n.push(wert(o, ebene, 836, 636, m.werte.erwartetMorgen, { schluessel: 'erwartetMorgen' }));
  } else {
    ['heute', 'erwartetHeute', 'erwartetMorgen'].forEach((k, i) => {
      n.push(wert(o, ebene, 640 + (i - 1) * 260, 560, m.werte[k], { ausr: 'mitte', breite: 250, schluessel: k }));
    });
  }
  return { ursprung: K };
};

// PV links (Seite „Verlauf“): ein Solarmodul mit dem Victron-Laderegler in 3D (pv3d.mjs), mit dem Finger frei drehbar; Zellen,
// Sonnenglanz, Lampe und Lichtstücke aus m.szene (Stärke der Sonne). Die Szene wächst aus dem Ring der Übersicht (nur, wenn
// „Verlauf“ zuerst erscheint; beim Seitenwechsel steht sie wie die übrige Seite). Mit Verlauf steht sie in der linken Spalte, Leistung
// und „heute erzeugt“ nebeneinander darunter (wie in der Ansicht „Wallbox“); ohne Verlauf etwas kleiner in der Mitte, die Leistung
// links daneben, die Zeile darunter wie bisher (wie in der Ansicht „Netz“). Rückfall ohne WebGL, ohne Modell oder bei verlorenem
// Kontext (auch, bis das Modell geladen ist): der große Ring wie bisher, die Zahlen dann an ihren bisherigen Plätzen.
const PV_KASTEN = { mit: { x: 0, q: 1 }, ohne: { x: 410, q: 0.85 } }; // Lage und Maßstab des Kastens der Szene (Fläche 540 × 504 ab y 96)
const PV_ZAHLEN = { mit: { haupt: [150, 612], heute: [404, 626] }, ohne: { haupt: [190, 262] } };
function pvLinks(o, m, K, L) {
  const F = PVM.FLAECHE;
  const art = m.verlauf ? 'mit' : 'ohne';
  const { x: bx, q } = PV_KASTEN[art];
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), bx, F.y, F.b, F.h);
  // aus dem Ring der Übersicht: die Szene beginnt in dessen Mitte und in etwa dessen Größe
  const s0 = (1.3 * ORT.r) / PVM.HEIM.hoehe;
  const mx = PVM.HEIM.mitte[0] - F.x; const my = PVM.HEIM.mitte[1] - F.y;
  const tx = K.x - bx - mx * s0; const ty = K.y - F.y - my * s0;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: `translate(0px, 0px) scale(${q})`, opacity: 1 }], { duration: 740, easing: RAUS });
  o.verbergen.push(...K.ring);
  const n = o.reihe;
  // Leistung: in der Szene kleiner unter bzw. neben ihr, im Ring wie bisher; eigener Kasten, damit der Rückfall den Block tauschen kann
  const hk = lage(h('div', '', ebene), 0, 0);
  n.push(hk);
  const haupt = (imRing) => {
    while (hk.firstChild) hk.removeChild(hk.firstChild);
    if (imRing) wert(o, hk, L.cx, L.cy - 30, m.werte.haupt, { gr: 92, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 204 });
    else {
      const [x, y] = PV_ZAHLEN[art].haupt;
      wert(o, hk, x, y, m.werte.haupt, { gr: 62, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 250 });
    }
  };
  // „heute erzeugt“ (nur mit Verlauf; ohne steht es in der Zeile darunter): unter der Szene rechts neben der Leistung, im Ring darunter
  let heute = null;
  if (m.verlauf) { heute = wert(o, ebene, 0, 0, m.werte.heute, { ausr: 'mitte', breite: 260, schluessel: 'heute' }); n.push(heute); }
  const zahlen = (imRing) => {
    haupt(imRing);
    if (!heute) return;
    const [x, y] = imRing ? [L.cx, 636] : PV_ZAHLEN.mit.heute;
    heute.style.left = `${x - 130}px`; heute.style.top = `${y}px`;
  };
  zahlen(false);
  // Rückfall: der Ring wie bisher (vor den Zahlen eingefügt); kommt er nach dem Öffnen, steht er ohne Flug
  let ring = null; let ringSchleifen = [];
  const rueckfall = () => {
    if (ring) return;
    const vorher = o.schleifen.length; const still = o.still;
    if (o.bereit) o.still = true;
    try { ring = heldRing(o, 'pv', K, L.cx, L.cy, L.R, m.ring, { dy: -82, f: 0.62 }, false); } finally { o.still = still; }
    ebene.insertBefore(ring, box);
    ringSchleifen = o.schleifen.slice(vorher);
    box.style.visibility = 'hidden';
    zahlen(true);
  };
  const rueckfallWeg = () => {
    for (const x of ringSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    ringSchleifen = [];
    if (ring) { ring.remove(); ring = null; }
    box.style.visibility = '';
    zahlen(false);
  };
  let w = null;
  try {
    w = PV3D.erzeuge({
      doc: document, win: window, box, ebene, szene: m.szene,
      stufe: () => stufe, darf: () => offen === o && o.bereit && !o.zu, massstab: () => mass.k,
      punkt: (e) => ({ x: ((e.clientX - mass.x) / mass.k - bx) / q + F.x, y: ((e.clientY - mass.y) / mass.k - F.y) / q + F.y }),
      lage: o.pv3dLage || null, standbild: o.gefroren ? PVM.blickAus(drehPv) : null,
      rueckfall, rueckfallWeg,
    });
  } catch (e) { console.error('PV 3D:', e); w = null; }
  o.pv3d = w;
  if (!w) rueckfall();
}

// ---------- PV: Umschalter „Felder“ · „Verlauf“ im Kopf (die aktive hell), Tippfläche je 96 × 56
function pvUmschalter(o) {
  PM.UMSCHALTER.forEach((u, i) => {
    const f = lage(h('div', 'd-umschalter inhalt', ebene), u.x, u.y, u.b, u.h);
    f.dataset.tat = 'pvseite';
    f.dataset.seite = u.seite;
    const t = h('div', `d-umschalterwort${u.seite === o.pvSeite ? ' an' : ''}`, f, u.text);
    t.style.width = `${u.b}px`;
    if (i > 0) lage(h('div', 'd-umschalterpunkt', f, '·'), -10, 15, 12);
    anim(o, f, [{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'translateX(0px)' }], { duration: 420, delay: 260 + i * 40, easing: RAUS });
    o.aus.push(f);
  });
}

// ---------- PV, Seite „Felder“ (Entwurf B4): links die Zeichnung des Dachs, rechts Summe und Liste. Rechnen in pvmodell.mjs.
// Kein SVG-Filter: der Schein sind zwei breite, schwache Ränder je Teil; ein neuer Stand ändert nur Deckkräfte und Texte.
function pvFelder(o, m) {
  const P = PM.modell(m.pvFelder);
  if (!P) return false;
  // Eigene SVG-Flächen (Bühnenmaß im viewBox): die Karte und je Block der Liste; bewegt wird nur das Element selbst (opacity, transform)
  // Die Flächen fangen keine Tipps ab (pointer-events: none): die Karte liegt über dem Kopf und würde sonst die Umschalter
  // „Felder · Verlauf“ verdecken (am echten Dienst gesehen: der Tipp auf „Verlauf“ schloss die Ansicht).
  const flaeche = (x, y, b, hh) => { const e = lage(s('svg', { viewBox: `${x} ${y} ${b} ${hh}`, width: b, height: hh }, ebene), x, y); e.style.pointerEvents = 'none'; return e; };
  const sv = flaeche(0, 0, 1280, 800);
  const ref = { teile: [], ringe: [], marken: [], klammern: [], zeilen: [], summe: null };
  // Karte: Umrisse, Schein, Felder mit Fugen, Marken
  // Die Karte beginnt unter der Kopfleiste: was darüber hinausragt (Ecke des Schuppens), bleibt hinter der Leiste verborgen
  const karte = s('svg', { x: 0, y: 85, width: 1280, height: 715, viewBox: '0 85 1280 715' }, sv);
  const gu = s('g', { 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, karte);
  for (const u of P.umrisse) {
    const a = { d: u.d, fill: u.fuellung, stroke: u.strich, 'stroke-width': u.breite };
    if (u.strichel) a['stroke-dasharray'] = u.strichel;
    s('path', a, gu);
  }
  const gs = s('g', {}, karte);
  const gf = s('g', {}, karte);
  for (const t of P.teile) {
    const st = P.werte[t.wert].stil;
    const d = PM.pfad(t.ecken);
    const breit = s('path', { d, fill: 'none', stroke: PM.ORANGE, 'stroke-width': 16, 'stroke-linejoin': 'round', opacity: st.schein[0] }, gs);
    const schmal = s('path', { d, fill: 'none', stroke: PM.ORANGE, 'stroke-width': 7, 'stroke-linejoin': 'round', opacity: st.schein[1] }, gs);
    const flaeche = s('path', { d, ...st.feld, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, gf);
    const gitter = s('g', { ...st.gitter, 'stroke-width': 1.2 }, gf);
    for (const [p1, p2] of t.fugen) s('line', { x1: p1[0].toFixed(2), y1: p1[1].toFixed(2), x2: p2[0].toFixed(2), y2: p2[1].toFixed(2), 'stroke-width': 1.6 }, gitter);
    ref.teile.push({ wert: t.wert, breit, schmal, flaeche, gitter });
  }
  const gm = s('g', {}, karte);
  for (const k of P.marken) {
    const w = P.werte[k.wert];
    const g = s('g', {}, gm);
    if (k.klammer) {
      const kl = w.stil.klammer;
      const a = { stroke: kl.farbe, 'stroke-opacity': kl.op };
      const teile = [s('path', { d: k.klammer.d, fill: 'none', ...a, 'stroke-width': 2, 'stroke-linecap': 'round' }, g)];
      for (const [cx, cy] of k.klammer.punkte) teile.push(s('circle', { cx, cy, r: 3.5, fill: kl.farbe, 'fill-opacity': kl.op }, g));
      const [x1, y1, x2, y2] = k.klammer.linie;
      teile.push(s('line', { x1, y1, x2, y2, ...a, 'stroke-width': 2 }, g));
      ref.klammern.push({ wert: k.wert, teile });
    }
    s('rect', { x: k.x, y: k.y, width: k.b, height: k.h, rx: k.h / 2, fill: '#000', 'fill-opacity': 0.82, stroke: '#2e2e2e', 'stroke-width': 1 }, g);
    for (const r of k.ringe) pvRing(g, r.x, r.y, r.nr, P.werte, k.wert, ref);
    if (!k.mitWert) continue;
    const t = s('text', { x: k.text.x, y: k.text.y, 'text-anchor': 'end', 'font-size': 22, 'font-weight': 700, fill: WEISS }, g);
    const zahlT = s('tspan', {}, t);
    zahlT.textContent = w.kw;
    const e = s('tspan', { dx: 4, 'font-size': 13, 'font-weight': 400, fill: GRAU }, t);
    e.textContent = 'kW';
    ref.marken.push({ wert: k.wert, zahl: zahlT });
  }
  // Linie unter dem Kopf; die Zeichnung ist darunter abgeschnitten
  s('line', { x1: 0, y1: 84, x2: 1280, y2: 84, stroke: SPUR, 'stroke-width': 2 }, sv);
  anim(o, sv, [{ opacity: 0 }, { opacity: 1 }], { duration: 520, delay: 220, easing: 'linear' });
  o.aus.push(sv);
  // Liste rechts: Summe und heute, Trennlinie, Gruppen mit Zeilen
  const X0 = PM.LISTE.X0;
  const X1 = PM.LISTE.X1;
  const kopf = flaeche(X0 - 4, 96, X1 - X0 + 8, 130);
  const t1 = s('text', { x: X0, y: 166, 'font-size': 62, 'font-weight': 700, fill: P.summe.an ? WEISS : GRAU, 'letter-spacing': '-0.01em' }, kopf);
  const summeZahl = s('tspan', {}, t1);
  summeZahl.textContent = P.summe.zahl;
  const e1 = s('tspan', { dx: 6, 'font-size': 28, 'font-weight': 400, fill: GRAU }, t1);
  e1.textContent = 'kW';
  const summeZeile = s('text', { x: X0, y: 196, 'font-size': 18, fill: GRAU }, kopf);
  summeZeile.textContent = P.summe.zeile;
  const t2 = s('text', { x: X1, y: 166, 'text-anchor': 'end', 'font-size': 38, 'font-weight': 700, fill: P.summe.heuteAn ? WEISS : GRAU }, kopf);
  const heuteZahl = s('tspan', {}, t2);
  heuteZahl.textContent = P.summe.heute;
  const e2 = s('tspan', { dx: 5, 'font-size': 20, 'font-weight': 400, fill: GRAU }, t2);
  e2.textContent = 'kWh';
  const t3 = s('text', { x: X1, y: 196, 'text-anchor': 'end', 'font-size': 18, fill: GRAU }, kopf);
  t3.textContent = 'heute erzeugt';
  s('line', { x1: X0, y1: 220, x2: X1, y2: 220, stroke: '#222', 'stroke-width': 2 }, kopf);
  ref.summe = { zahl: summeZahl, zeile: summeZeile, heute: heuteZahl };
  o.reihe.push(kopf);
  for (const z of P.liste) {
    const g = z.art === 'kopf' ? flaeche(X0 - 4, z.y - 18, X1 - X0 + 8, 26) : flaeche(X0 - 4, z.y - 2, X1 - X0 + 8, 58);
    o.reihe.push(g);
    if (z.art === 'kopf') {
      const k = s('text', { x: X0, y: z.y, 'font-size': 15, 'font-weight': 600, fill: '#6e6e6e', 'letter-spacing': '0.06em' }, g);
      k.textContent = z.text;
      continue;
    }
    const w = P.werte[z.wert];
    const y = z.y;
    w.felder.slice(0, 2).forEach((nr, j) => pvRing(g, X0 + 13 + j * 29, y + 18, nr, P.werte, z.wert, ref));
    const NX = X0 + 64;
    const name = s('text', { x: NX, y: y + 24, 'font-size': 20, 'font-weight': 600, fill: w.an ? WEISS : '#bdbdbd' }, g);
    name.textContent = w.name;
    const kwp = s('text', { x: NX + 100, y: y + 23, 'font-size': 16, fill: GRAU }, g);
    kwp.textContent = w.kwp;
    const pz = s('text', { x: NX + 142, y: y + 47, 'font-size': 16, fill: GRAU }, g);
    pz.textContent = w.prozent;
    const tw = s('text', { x: X1, y: y + 25, 'text-anchor': 'end', 'font-size': 24, 'font-weight': 700, fill: w.an ? WEISS : GRAU }, g);
    const kw = s('tspan', {}, tw);
    kw.textContent = w.kw;
    const ek = s('tspan', { dx: 4, 'font-size': 14, 'font-weight': 400, fill: GRAU }, tw);
    ek.textContent = w.einheit;
    const heute = s('text', { x: X1, y: y + 47, 'text-anchor': 'end', 'font-size': 16, fill: GRAU }, g);
    heute.textContent = w.heute;
    // Auslastung als feiner Balken zwischen Name und Werten (eigene Gruppe, wächst nur über transform)
    s('rect', { x: NX, y: y + 39, width: PM.LISTE.BALKEN, height: 4, rx: 2, fill: SPUR }, g);
    let balken = null;
    if (w.an) {
      const bg = s('g', { transform: `translate(${NX} ${y + 39})` }, g);
      balken = s('rect', { x: 0, y: 0, width: w.balkenB.toFixed(1), height: 4, rx: 2, fill: PM.ORANGE, 'fill-opacity': w.stil.balken }, bg);
    }
    ref.zeilen.push({ wert: z.wert, kw, pz, heute, balken });
  }
  o.pv = ref;
  return true;
}

// Feldnummer im Ring (Marke und Liste), Farbe nach der Stärke des Werts
function pvRing(eltern, cx, cy, nr, werte, i, ref) {
  const r = werte[i].stil.ring;
  const c = s('circle', { cx, cy, r: 13, fill: FL, stroke: r.stroke, 'stroke-opacity': r['stroke-opacity'], 'stroke-width': 2 }, eltern);
  const t = s('text', { x: cx, y: cy + 5.5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 600, fill: r.text }, eltern);
  t.textContent = String(nr);
  ref.ringe.push({ wert: i, kreis: c });
}

// Neuer Stand bei gleicher Form: nur Texte und Deckkräfte (an/aus und alt bauen die Seite über die Form neu)
function pvAuffrischen(o, m) {
  const P = PM.modell(m.pvFelder);
  const r = o.pv;
  if (!P || !r) return;
  const setze = (el, a) => { for (const k in a) if (el.getAttribute(k) !== String(a[k])) el.setAttribute(k, a[k]); };
  const text = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  for (const t of r.teile) {
    const st = P.werte[t.wert].stil;
    setze(t.breit, { opacity: st.schein[0] });
    setze(t.schmal, { opacity: st.schein[1] });
    setze(t.flaeche, st.feld);
    setze(t.gitter, st.gitter);
  }
  for (const k of r.klammern) {
    const kl = P.werte[k.wert].stil.klammer;
    for (const el of k.teile) setze(el, el.tagName === 'circle' ? { 'fill-opacity': kl.op } : { 'stroke-opacity': kl.op });
  }
  for (const k of r.marken) text(k.zahl, P.werte[k.wert].kw);
  for (const z of r.zeilen) {
    const w = P.werte[z.wert];
    text(z.kw, w.kw);
    text(z.pz, w.prozent);
    text(z.heute, w.heute);
    if (z.balken) setze(z.balken, { width: w.balkenB.toFixed(1), 'fill-opacity': w.stil.balken || '1' });
  }
  text(r.summe.zahl, P.summe.zahl);
  text(r.summe.zeile, P.summe.zeile);
  text(r.summe.heute, P.summe.heute);
  // Ringe: Deckkraft nach der neuen Stärke ihres Werts
  for (const g of r.ringe) {
    const w = P.werte[g.wert];
    if (w) setze(g.kreis, { stroke: w.stil.ring.stroke, 'stroke-opacity': w.stil.ring['stroke-opacity'] });
  }
}

// Seite der Ansicht „PV“ wechseln: ohne Öffnen-Bewegung neu bauen, die Inhalte blenden kurz ein
function wechslePvSeite(seite) {
  const o = offen;
  if (!o || o.art !== 'pv' || !o.bereit || o.zu || !PM.SEITEN.includes(seite) || seite === o.pvSeite) return;
  const m = modellFuer('pv');
  const T = teile();
  if (!m || !T || !PM.seiten(m.pvFelder).includes(seite)) return;
  for (const x of o.anims) x.cancel();
  for (const x of o.schleifen) if (x.a) x.a.cancel();
  o.pvSeite = seite;
  o.still = true;
  try { baueAnsicht(o, m, T); } catch (e) { console.error('Detailansicht:', e); }
  endzustand(uebersicht, [{ opacity: 0, transform: 'scale(0.9)' }]);
  o.umkehr.push({ el: uebersicht, frames: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.9)' }] });
  // Inhalt der Seite (nicht Zurück, Titel und Umschalter) blendet kurz ein
  const kopf = (el) => el.classList && (el.classList.contains('d-zurueck') || el.classList.contains('d-titel') || el.classList.contains('d-umschalter'));
  if (stufe !== 'aus') {
    for (const el of o.aus) if (!kopf(el)) el.animate([{ opacity: 0 }, { opacity: el.style.opacity === '' ? 1 : Number(el.style.opacity) }], { duration: 240, easing: 'linear' });
  }
}

// Kalender: Monat wechseln (Wischen oder Tipp auf den Hinweis): ohne Öffnen-Bewegung neu bauen, das Blatt gleitet kurz aus der
// Richtung des Wischens herein
function wechsleMonat(k) {
  const o = offen;
  if (!o || o.art !== 'kalender' || !o.bereit || o.zu || !Number.isInteger(k) || k < 0 || k >= Z.KALENDER_SEITEN || k === o.kalSeite) return;
  const m = modellFuer('kalender');
  const T = teile();
  if (!m || !T) return;
  const richtung = k > o.kalSeite ? 1 : -1;
  for (const x of o.anims) x.cancel();
  for (const x of o.schleifen) if (x.a) x.a.cancel();
  o.kalSeite = k;
  o.still = true;
  try { baueAnsicht(o, m, T); } catch (e) { console.error('Detailansicht:', e); }
  endzustand(uebersicht, [{ opacity: 0, transform: 'scale(0.9)' }]);
  o.umkehr.push({ el: uebersicht, frames: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.9)' }] });
  if (stufe !== 'aus' && o.kalBlatt) {
    o.kalBlatt.animate([{ opacity: 0, transform: `translateX(${40 * richtung}px)` }, { opacity: 1, transform: 'translateX(0px)' }], { duration: 260, easing: RAUS });
  }
}

// Netz links: eine kleine Landschaft mit Windrad, Gaskraftwerk und Freileitungsmast in 3D (netz3d.mjs), mit dem Finger frei
// drehbar; Rotor, Dampf, Leuchten und Lichtstücke aus m.szene (Fluss und Preisstufe). Die Szene wächst aus dem Ring der Übersicht.
// Mit Preisverlauf steht sie in der linken Spalte, die Leistung mit Wort und die Phasenströme darunter; ohne Preisverlauf etwas
// kleiner in der Mitte, die Leistung links daneben, die Phasenströme wie bisher. Rückfall ohne WebGL, ohne Modell oder bei
// verlorenem Kontext (auch, bis das Modell geladen ist): der große Ring wie bisher, die Zahlen dann an ihren bisherigen Plätzen.
const NZ_KASTEN = { mit: { x: 0, q: 1 }, ohne: { x: 397, q: 0.9 } }; // Lage und Maßstab des Kastens der Szene (Fläche 540 × 456 ab y 96)
const NZ_ZAHLEN = { mit: { haupt: [270, 562], phasen: [270, 664] }, ohne: { haupt: [190, 262], phasen: [640, 660] } };
function netzLinks(o, m, K, L, phasen) {
  const F = NZM.FLAECHE;
  const art = m.verlauf ? 'mit' : 'ohne';
  const { x: bx, q } = NZ_KASTEN[art];
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), bx, F.y, F.b, F.h);
  // aus dem Ring der Übersicht: die Szene beginnt in dessen Mitte und in etwa dessen Größe
  const s0 = (1.3 * ORT.r) / NZM.HEIM.hoehe;
  const mx = NZM.HEIM.mitte[0] - F.x; const my = NZM.HEIM.mitte[1] - F.y;
  const tx = K.x - bx - mx * s0; const ty = K.y - F.y - my * s0;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: `translate(0px, 0px) scale(${q})`, opacity: 1 }], { duration: 740, easing: RAUS });
  o.verbergen.push(...K.ring);
  const n = o.reihe;
  // Leistung mit Wort: in der Szene als Wertblock (Wort darunter), im Ring wie bisher (Wort nach der Ringform); eigener Kasten,
  // damit der Rückfall den Block tauschen kann
  const hk = lage(h('div', '', ebene), 0, 0);
  n.push(hk);
  const haupt = (imRing) => {
    while (hk.firstChild) hk.removeChild(hk.firstChild);
    if (imRing) {
      const hoch = m.wortRing ? m.wortRing.hoch : 0;
      wert(o, hk, L.cx, L.cy + RINGLAGE.netz.top - hoch, m.werte.haupt, { gr: RINGLAGE.netz.gr, ausr: 'mitte', breite: 290, fett: 800, schluessel: 'haupt', passe: 204, wortRing: m.wortRing });
    } else {
      const [x, y] = NZ_ZAHLEN[art].haupt;
      wert(o, hk, x, y, m.werte.haupt, { gr: 58, ausr: 'mitte', breite: 300, fett: 800, schluessel: 'haupt', passe: 250 });
      o.felder.haupt.ohneRing = true;
    }
  };
  const ph = phasen(NZ_ZAHLEN[art].phasen);
  haupt(false);
  // Rückfall: der Ring wie bisher (vor den Zahlen eingefügt); kommt er nach dem Öffnen, steht er ohne Flug
  let ring = null; let ringSchleifen = [];
  const rueckfall = () => {
    if (ring) return;
    const vorher = o.schleifen.length; const still = o.still;
    if (o.bereit) o.still = true;
    try { ring = heldRing(o, 'netz', K, L.cx, L.cy, L.R, m.ring, { dy: -84, f: 0.58 }, false, m.wortRing ? m.wortRing.hoch : 0); } finally { o.still = still; }
    ebene.insertBefore(ring, box);
    ringSchleifen = o.schleifen.slice(vorher);
    box.style.visibility = 'hidden';
    haupt(true); ph('ring');
  };
  const rueckfallWeg = () => {
    for (const x of ringSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    ringSchleifen = [];
    if (ring) { ring.remove(); ring = null; }
    box.style.visibility = '';
    haupt(false); ph('szene');
  };
  let w = null;
  try {
    w = NZ3D.erzeuge({
      doc: document, win: window, box, ebene, szene: m.szene,
      stufe: () => stufe, darf: () => offen === o && o.bereit && !o.zu, massstab: () => mass.k,
      punkt: (e) => ({ x: ((e.clientX - mass.x) / mass.k - bx) / q + F.x, y: ((e.clientY - mass.y) / mass.k - F.y) / q + F.y }),
      lage: o.nz3dLage || null, standbild: o.gefroren ? NZM.blickAus(drehNz) : null,
      rueckfall, rueckfallWeg,
    });
  } catch (e) { console.error('Netz 3D:', e); w = null; }
  o.nz3d = w;
  if (!w) rueckfall();
}

BAU.netz = (o, m, T) => {
  const K = T.knoten.netz;
  const L = m.verlauf ? MIT : OHNE;
  const n = o.reihe;
  const monat = !!m.verlauf && m.werte.monatKosten !== undefined;
  // Phasenströme: im Ring wie bisher (mit Preisverlauf unter dem Ring, mit Monatszeile höher; ohne mittig unten), in der Szene
  // an NZ_ZAHLEN; phasen(lage) baut sie und gibt zurück, wie sie zwischen beiden Lagen wechseln
  const RING_PHASEN = m.verlauf ? [L.cx, monat ? 566 : 636] : [640, 660];
  const phasen = ([x, y]) => {
    const el = ['l1', 'l2', 'l3'].map((k, i) => {
      const b = wert(o, ebene, x + (i - 1) * 104, y, m.werte[k], { gr: 34, ausr: 'mitte', breite: 100, schluessel: k });
      n.push(b);
      return b;
    });
    return (wo) => {
      const [px, py] = wo === 'ring' ? RING_PHASEN : [x, y];
      el.forEach((b, i) => { b.style.left = `${px + (i - 1) * 104 - 50}px`; b.style.top = `${py}px`; });
    };
  };
  netzLinks(o, m, K, L, phasen);
  if (m.verlauf) {
    // mit der Zeile für den laufenden Monat (Wert monatKosten) rücken die Heute-Zeile nach oben, die Monatszeile darunter
    const y1 = monat ? 566 : 636;
    verlauf(o, m.verlauf, { X: 572, Y: 160, W: 650, H: 338 });
    n.push(wert(o, ebene, 572, y1, m.werte.preis, { schluessel: 'preis' }));
    n.push(wert(o, ebene, 790, y1, m.werte.bezug, { schluessel: 'bezug' }));
    n.push(wert(o, ebene, 1020, y1, m.werte.eingespeist, { schluessel: 'eingespeist' }));
    if (monat) {
      // die langen Bezeichnungen laufen sonst in die Nachbarspalte: zweizeilig an „ · “
      n.push(wert(o, ebene, 572, 660, m.werte.monatKosten, { schluessel: 'monatKosten', zeilen: true }));
      n.push(wert(o, ebene, 790, 660, m.werte.monatBezug, { schluessel: 'monatBezug', zeilen: true }));
      n.push(wert(o, ebene, 1020, 660, m.werte.monatEingespeist, { schluessel: 'monatEingespeist', zeilen: true }));
    }
  } else {
    ['preis', 'bezug', 'eingespeist'].forEach((k, i) => {
      n.push(wert(o, ebene, 640 + (i - 1) * 270, 540, m.werte[k], { ausr: 'mitte', breite: 260, schluessel: k }));
    });
  }
  return { ursprung: K };
};

// Wallbox links: die echte Wallbox an der Wand in 3D (wb3d.mjs), mit dem Finger frei drehbar, Zustand aus m.ring.leuchtring;
// die Szene wächst aus dem Ring der Übersicht. Leistung und „heute geladen“ stehen nebeneinander unter der Szene. Rückfall ohne
// WebGL, ohne Modell oder bei verlorenem Kontext (auch, bis das Modell geladen ist): der große Ring mit Symbol wie bisher, die
// Zahlen dann an ihren bisherigen Plätzen.
const WB_ZAHLEN = {
  szene: { haupt: [150, 612], heute: [404, 626] },
  ring: { haupt: [MIT.cx, MIT.cy + 46], heute: [MIT.cx, 636] },
};
function wbLinks(o, m, K) {
  const F = WBM.FLAECHE;
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), F.x, F.y, F.b, F.h);
  // aus dem Ring der Übersicht: die Wallbox beginnt in dessen Mitte und in etwa dessen Größe
  const s0 = (1.3 * ORT.r) / WBM.HEIM.hoehe;
  const mx = WBM.HEIM.mitte[0] - F.x; const my = WBM.HEIM.mitte[1] - F.y;
  const tx = K.x - F.x - mx * s0; const ty = K.y - F.y - my * s0;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }], { duration: 740, easing: RAUS });
  o.verbergen.push(...K.ring);
  const n = o.reihe;
  n.push(wert(o, ebene, 0, 0, m.werte.haupt, { gr: 62, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 204 }));
  n.push(wert(o, ebene, 0, 0, m.werte.heute, { ausr: 'mitte', breite: 260, schluessel: 'heute' }));
  const [haupt, heute] = n.slice(-2);
  const zahlen = (art) => {
    for (const [el, k, b] of [[haupt, 'haupt', 280], [heute, 'heute', 260]]) {
      const [x, y] = WB_ZAHLEN[art][k];
      el.style.left = `${x - b / 2}px`; el.style.top = `${y}px`;
    }
  };
  zahlen('szene');
  // Rückfall: der Ring wie bisher (vor den Zahlen eingefügt); kommt er nach dem Öffnen, steht er ohne Flug
  let ring = null; let ringSchleifen = [];
  const rueckfall = () => {
    if (ring) return;
    const vorher = o.schleifen.length; const still = o.still;
    if (o.bereit) o.still = true;
    try { ring = heldRing(o, 'wall', K, MIT.cx, MIT.cy, MIT.R, m.ring, { dy: -40, f: 0.62, q: 1.84 }, false); } finally { o.still = still; }
    ebene.insertBefore(ring, box);
    ringSchleifen = o.schleifen.slice(vorher);
    box.style.visibility = 'hidden';
    zahlen('ring');
  };
  const rueckfallWeg = () => {
    for (const x of ringSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    ringSchleifen = [];
    if (ring) { ring.remove(); ring = null; }
    box.style.visibility = '';
    zahlen('szene');
  };
  let w = null;
  try {
    w = WB3D.erzeuge({
      doc: document, win: window, box, ebene, leuchtring: m.ring.leuchtring,
      stufe: () => stufe, darf: () => offen === o && o.bereit && !o.zu, massstab: () => mass.k,
      punkt: (e) => ({ x: (e.clientX - mass.x) / mass.k, y: (e.clientY - mass.y) / mass.k }),
      lage: o.wb3dLage || null, standbild: o.gefroren ? WBM.blickAus(drehWb) : null,
      rueckfall, rueckfallWeg,
    });
  } catch (e) { console.error('Wallbox 3D:', e); w = null; }
  o.wb3d = w;
  if (!w) rueckfall();
}

BAU.wallbox = (o, m, T) => {
  const K = T.knoten.wall;
  wbLinks(o, m, K);
  const n = o.reihe;
  // Je Ladepunkt eine Zeile: Name und Zustand, darunter Leistung, Auto, Modus; dann diese Ladung und heute.
  // Mit Steuerung (quellen.evcc im Dienst): statt des Modus-Worts das Ladeziel mit „−“/„+“ und darunter die Reihe der Lademodi
  const X = 572; const Y0 = 112; const Hges = 600;
  const zeile = m.punkte.length ? Math.min(300, Hges / m.punkte.length) : 0;
  o.m = m;
  o.wb = [];
  m.punkte.forEach((p, i) => {
    const y = Y0 + i * zeile;
    if (i > 0) { const st = lage(h('div', 'd-strich', ebene), X, y - 22, 1240 - X); o.aus.push(st); blendeEin(o, st, 420, 400); }
    const name = lage(h('div', 'd-zeilenname inhalt', ebene, p.name), X, y);
    n.push(name);
    pille(o, 1240, y - 6, p.zustand, 320 + i * 80, { rechts: true });
    const k = (x) => `p${i}.${x}`;
    n.push(wert(o, ebene, X, y + 58, p.werte.leistung, { gr: 44, schluessel: k('leistung') }));
    n.push(wert(o, ebene, X + 236, y + 64, p.werte.auto, { gr: 34, schluessel: k('auto') }));
    // die Reihe der Lademodi braucht 300 px je Ladepunkt: bei mehr als zwei Ladepunkten ohne Flächen (wie ohne Steuerung)
    const st = zeile >= 280 ? p.steuerung : null;
    if (!st) {
      o.wb.push(null);
      n.push(wert(o, ebene, X + 470, y + 64, p.werte.modus, { gr: 34, schluessel: k('modus') }));
      if (zeile >= 240) {
        n.push(wert(o, ebene, X, y + 160, p.werte.ladung, { gr: 34, schluessel: k('ladung') }));
        n.push(wert(o, ebene, X + 236, y + 160, p.werte.heute, { gr: 34, schluessel: k('heute') }));
      }
      return;
    }
    // Ladeziel: Wert groß in der Mitte, „−“ und „+“ daneben (84 px); nur mit angestecktem Auto, das einen Ladestand meldet
    let ziel = null;
    if (st.ziel !== null) {
      const ZX = 1100; const ZY = y + 86;
      const minus = wbTaste(o, ZX - 98, ZY, false, i);
      const plus = wbTaste(o, ZX + 98, ZY, true, i);
      const blk = wert(o, ebene, ZX, ZY - 22, { zahl: String(st.ziel), einheit: '%', name: 'Ladeziel', grau: false }, { gr: 44, ausr: 'mitte', breite: 112 });
      n.push(blk);
      ziel = { minus, plus, zl: blk.firstChild };
    }
    // Lademodi als Reihe aus Flächen (84 px hoch); ein Tipp schaltet sofort
    const L = WB.kacheln(st.modi.length);
    const flaechen = st.modi.map((mo, j) => {
      const f = lage(h('div', 'd-kachel inhalt', ebene), L[j].x, y + 150, L[j].w, WB.REIHE.H);
      f.dataset.tat = 'modus';
      f.dataset.nr = String(i);
      f.dataset.modus = mo;
      const px = 22;
      const z = WB.zeilen(WB.WORT[mo], L[j].w, px);
      const LH = 26;
      const t = lage(h('div', 'd-kachelwort', f), 0, Math.round((WB.REIHE.H - 4 - z.length * LH) / 2), L[j].w - 4);
      z.forEach((zz) => { const d = h('div', '', t, zz); d.style.position = 'static'; d.style.lineHeight = `${LH}px`; });
      t.style.fontSize = `${px}px`;
      n.push(f);
      return { modus: mo, el: f, wort: t, pulsA: null };
    });
    const fuss = lage(h('div', 'd-klein inhalt', ebene, p.fuss), X, y + 252);
    const status = lage(h('div', 'd-klein rechts inhalt', ebene, ''), 1240 - 320, y + 252, 320);
    status.style.textAlign = 'right';
    n.push(fuss, status);
    o.wb.push({ name: p.name, flaechen, ziel, fuss, status });
  });
  wbZeige(o);
  return { ursprung: K };
};

// ---------- Wallbox steuern: Lademodus und Ladeziel (wallboxmodell.mjs). Ein Tipp schaltet sofort; die Fläche zeigt den
// gewünschten Modus „unterwegs“ (pulsiert, nur opacity), bis der Stand ihn bestätigt; nach 5 s ohne Bestätigung „nicht geschaltet“.
function wbTaste(o, x, y, plus, nr) {
  const t = lage(h('div', 'inhalt', ebene), x - WB.TASTE_R, y - WB.TASTE_R, 2 * WB.TASTE_R, 2 * WB.TASTE_R);
  t.dataset.tat = plus ? 'ziel-plus' : 'ziel-minus';
  t.dataset.nr = String(nr);
  const innen = lage(h('div', 'd-taste', t), 0, 0, 2 * WB.TASTE_R, 2 * WB.TASTE_R);
  const sv = lage(s('svg', { viewBox: '-12 -12 24 24', width: 30, height: 30 }, innen), WB.TASTE_R - 17, WB.TASTE_R - 17);
  s('line', { x1: -8, y1: 0, x2: 8, y2: 0, stroke: WEISS, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, sv);
  if (plus) s('line', { x1: 0, y1: -8, x2: 0, y2: 8, stroke: WEISS, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, sv);
  o.reihe.push(t);
  return innen;
}

const wbSchl = (name, art) => `${name}|${art}`;
function wbAnzeige(p) {
  const jetzt = Date.now();
  return WB.anzeige(p.steuerung, { modus: wbWunsch.get(wbSchl(p.name, 'modus')) || null, ziel: wbWunsch.get(wbSchl(p.name, 'ziel')) || null },
    { modus: wbFehl.get(wbSchl(p.name, 'modus')), ziel: wbFehl.get(wbSchl(p.name, 'ziel')) }, jetzt);
}

// Zustand aller Flächen aus Stand und Wünschen setzen (ohne Neubau)
function wbZeige(o) {
  if (!o || o.art !== 'wallbox' || !o.m || !o.wb) return;
  o.m.punkte.forEach((p, i) => {
    const w = o.wb[i];
    if (!w || !p.steuerung || w.name !== p.name) return;
    const a = wbAnzeige(p);
    a.flaechen.forEach((f, j) => {
      const fl = w.flaechen[j];
      if (!fl || fl.modus !== f.modus) return;
      // unterwegs: nur der Rand (und das Wort) in der Zielfarbe, pulsierend; bestätigt: ganz gefüllt
      const art = f.unterwegs ? ` unterwegs${f.modus === 'now' ? ' orange' : ''}` : f.orange ? ' schnell' : f.an ? ' an' : '';
      fl.el.className = `d-kachel inhalt${art}${a.bedienbar ? '' : ' gesperrt'}${f.rahmen ? ' rahmen' : ''}`;
      if (f.unterwegs && !fl.pulsA) {
        if (o.still || stufe === 'aus') fl.el.style.opacity = '0.6';
        else {
          const versatz = o.gefroren && probe && probe.unterwegs && probe.unterwegs.name === p.name ? probe.unterwegs.ms : 0;
          fl.pulsA = fl.el.animate([{ opacity: 0.45 }, { opacity: 0.85 }, { opacity: 0.45 }], { duration: 1400, delay: versatz, iterations: Infinity, easing: 'ease-in-out', fill: 'both' });
          if (o.gefroren) o.anims.push(fl.pulsA);
          o.schleifen.push({ el: fl.el, a: fl.pulsA, art: 'fluss', ruhend: () => { fl.el.style.opacity = '0.6'; } });
        }
      } else if (!f.unterwegs) {
        if (fl.pulsA) { fl.pulsA.cancel(); fl.pulsA = null; }
        if (fl.el.style.opacity === '0.6') fl.el.style.opacity = '';
      }
    });
    const text = !a.bedienbar ? 'gesperrt' : a.status;
    if (w.status.textContent !== text) w.status.textContent = text;
    w.status.style.color = a.fehl ? WEISS : GRAU;
    if (w.fuss.textContent !== p.fuss) w.fuss.textContent = p.fuss;
    if (w.ziel && a.ziel) {
      fuelleZahl(w.ziel.zl, { zahl: a.ziel.text, einheit: '%', grau: !a.bedienbar || a.ziel.unterwegs });
      w.ziel.minus.style.opacity = a.ziel.minus ? '' : '0.3';
      w.ziel.plus.style.opacity = a.ziel.plus ? '' : '0.3';
    }
  });
}

// Wünsche prüfen: bestätigt → fertig; nach 5 s ohne Bestätigung → „nicht geschaltet“
function wbPruefe() {
  const jetzt = Date.now();
  const m = stand ? baueDetail(stand, 'wallbox') : null;
  const punkte = m ? m.punkte : [];
  for (const [schl, a] of [...wbWunsch]) {
    const [name, art] = schl.split('|');
    const p = punkte.find((x) => x.name === name);
    if (!p || !p.steuerung || p.steuerung.gesperrt) { wbWunsch.delete(schl); continue; }
    if (WB.bestaetigt(p.steuerung, art, a)) wbWunsch.delete(schl);
    else if (jetzt - a.seit >= WB.UNTERWEGS_MS && !wbTimer.has(schl)) { wbWunsch.delete(schl); wbFehl.set(schl, jetzt + WB.FEHL_MS); }
  }
  for (const [schl, bis] of [...wbFehl]) if (jetzt >= bis) wbFehl.delete(schl);
  if (offen && offen.art === 'wallbox' && !offen.zu) wbZeige(offen);
}

function wbSende(schl, rumpf) {
  const fehl = () => { wbWunsch.delete(schl); wbFehl.set(schl, Date.now() + WB.FEHL_MS); wbPruefe(); };
  if (!sender) { fehl(); return; }
  let p;
  try { p = Promise.resolve(sender(rumpf)); } catch { p = Promise.resolve(false); }
  p.then((ok) => { if (ok !== true) fehl(); else wbPruefe(); }, fehl);
}

// Tipp auf eine Fläche („modus“) oder auf „−“/„+“ beim Ladeziel
function wbTipp(tat, nr, modus) {
  const o = offen;
  if (!o || o.art !== 'wallbox' || !o.m) return;
  const p = o.m.punkte[nr];
  const st = p && p.steuerung;
  if (!st || !wbAnzeige(p).bedienbar) return; // gesperrt: evcc alt oder Ladepunkt nicht eindeutig
  const jetzt = Date.now();
  if (tat === 'modus') {
    if (!st.modi.includes(modus)) return;
    const schl = wbSchl(p.name, 'modus');
    const offenerWunsch = wbWunsch.get(schl);
    if (modus === st.aktiv && !offenerWunsch) return; // schon aktiv
    wbFehl.delete(schl);
    wbWunsch.set(schl, { ziel: modus, seit: jetzt });
    wbZeige(o);
    wbSende(schl, { ladepunkt: p.name, modus });
  } else if ((tat === 'ziel-minus' || tat === 'ziel-plus') && st.ziel !== null) {
    const schl = wbSchl(p.name, 'ziel');
    const a = wbWunsch.get(schl);
    const z = WB.naechstesZiel(a ? a.ziel : st.ziel, tat === 'ziel-plus' ? 1 : -1);
    if (z === null) return;
    wbFehl.delete(schl);
    wbWunsch.set(schl, { ziel: z, seit: jetzt });
    wbZeige(o);
    // mehrere Tipps hintereinander: nur der letzte Wert geht hinaus (600 ms nach dem letzten Tipp)
    clearTimeout(wbTimer.get(schl));
    wbTimer.set(schl, setTimeout(() => {
      wbTimer.delete(schl);
      const w = wbWunsch.get(schl);
      if (!w) return;
      w.seit = Date.now();
      wbSende(schl, { ladepunkt: p.name, ziel: w.ziel });
    }, 600));
  }
}

// Haus links: das Haus mit Dach und Modulfeldern und drei Victron MultiPlus-II an einer Wandscheibe in 3D (haus3d.mjs), mit dem
// Finger frei drehbar; Fenster, Lampen und Lichtstücke aus m.szene (Stärke des Verbrauchs, Speicher). Die Szene wächst aus dem Ring
// der Übersicht. Leistung und „heute gesamt“ stehen nebeneinander unter der Szene (wie in den Ansichten „Wallbox“ und „PV“).
// Rückfall ohne WebGL, ohne Modell oder bei verlorenem Kontext (auch, bis das Modell geladen ist): der große Ring wie bisher, die
// Zahlen dann an ihren bisherigen Plätzen.
const HAUS_ZAHLEN = { haupt: [150, 612], heute: [404, 626] };
function hausLinks(o, m, K) {
  const F = HSM.FLAECHE;
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), F.x, F.y, F.b, F.h);
  // aus dem Ring der Übersicht: die Szene beginnt in dessen Mitte und in etwa dessen Größe
  const s0 = (1.3 * ORT.r) / HSM.HEIM.hoehe;
  const mx = HSM.HEIM.mitte[0] - F.x; const my = HSM.HEIM.mitte[1] - F.y;
  const tx = K.x - F.x - mx * s0; const ty = K.y - F.y - my * s0;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }], { duration: 740, easing: RAUS });
  o.verbergen.push(...K.ring);
  const n = o.reihe;
  // Leistung: unter der Szene kleiner, im Ring wie bisher; eigener Kasten, damit der Rückfall den Block tauschen kann
  const hk = lage(h('div', '', ebene), 0, 0);
  n.push(hk);
  const haupt = (imRing) => {
    while (hk.firstChild) hk.removeChild(hk.firstChild);
    if (imRing) wert(o, hk, MIT.cx, MIT.cy - 30, m.werte.haupt, { gr: 92, ausr: 'mitte', breite: 300, fett: 800, schluessel: 'haupt', passe: 204 });
    else {
      const [x, y] = HAUS_ZAHLEN.haupt;
      wert(o, hk, x, y, m.werte.haupt, { gr: 62, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 250 });
    }
  };
  // „heute gesamt“: unter der Szene rechts neben der Leistung, im Ring darunter wie bisher
  const heute = wert(o, ebene, 0, 0, m.werte.heute, { ausr: 'mitte', breite: 260, schluessel: 'heute' });
  n.push(heute);
  const zahlen = (imRing) => {
    haupt(imRing);
    const [x, y] = imRing ? [MIT.cx, 636] : HAUS_ZAHLEN.heute;
    heute.style.left = `${x - 130}px`; heute.style.top = `${y}px`;
  };
  zahlen(false);
  // Rückfall: der Ring wie bisher (vor den Zahlen eingefügt); kommt er nach dem Öffnen, steht er ohne Flug
  let ring = null; let ringSchleifen = [];
  const rueckfall = () => {
    if (ring) return;
    const vorher = o.schleifen.length; const still = o.still;
    if (o.bereit) o.still = true;
    try { ring = heldRing(o, 'haus', K, MIT.cx, MIT.cy, MIT.R, m.ring, { dy: -82, f: 0.62 }, false); } finally { o.still = still; }
    ebene.insertBefore(ring, box);
    ringSchleifen = o.schleifen.slice(vorher);
    box.style.visibility = 'hidden';
    zahlen(true);
  };
  const rueckfallWeg = () => {
    for (const x of ringSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    ringSchleifen = [];
    if (ring) { ring.remove(); ring = null; }
    box.style.visibility = '';
    zahlen(false);
  };
  let w = null;
  try {
    w = HS3D.erzeuge({
      doc: document, win: window, box, ebene, szene: m.szene,
      stufe: () => stufe, darf: () => offen === o && o.bereit && !o.zu, massstab: () => mass.k,
      punkt: (e) => ({ x: (e.clientX - mass.x) / mass.k, y: (e.clientY - mass.y) / mass.k }),
      lage: o.hs3dLage || null, standbild: o.gefroren ? HSM.blickAus(drehHaus) : null,
      rueckfall, rueckfallWeg,
    });
  } catch (e) { console.error('Haus 3D:', e); w = null; }
  o.hs3d = w;
  if (!w) rueckfall();
}

BAU.haus = (o, m, T) => {
  const K = T.knoten.haus;
  hausLinks(o, m, K); // Szene (Rückfall: der große Ring), Leistung und „heute gesamt“
  const n = o.reihe;
  // Aufteilung des ganzen Verbrauchs: groß die Summe, darunter ein Balken aus vier Teilen und die Teile mit Farbmarke
  const X = 572; const BW = 650; const BY = 236; const BH = 20;
  n.push(wert(o, ebene, X, 112, m.werte.gesamt, { gr: 60, schluessel: 'gesamt' }));
  const balken = lage(h('div', 'd-balken inhalt', ebene), X, BY, BW, BH);
  blendeEin(o, balken, 380, 300);
  let x = 0;
  const LUECKE = 4;
  const sichtbar = m.teile.filter((t) => t.anteil > 0);
  sichtbar.forEach((t, i) => {
    const bw = Math.max(0, BW * t.anteil - (i < sichtbar.length - 1 ? LUECKE : 0));
    const f = lage(h('div', 'd-fuell', balken), x, 0, bw, BH);
    f.style.background = t.farbe;
    f.style.borderRadius = '0';
    f.style.transformOrigin = '0 0';
    anim(o, f, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 700, delay: 520 + i * 120, easing: RAUS });
    x += BW * t.anteil;
  });
  m.teile.forEach((t, i) => {
    const px = X + (i % 2) * 330; const py = 300 + Math.floor(i / 2) * 116;
    const marke = lage(h('div', 'd-farbmarke', ebene), px, py + 14, 14, 14);
    marke.style.background = t.farbe;
    auf(o, marke, 360 + i * 55);
    n.push(wert(o, ebene, px + 28, py, t.wert, { schluessel: `teil${i}` }));
  });
  // Eigenstrom
  const strich = lage(h('div', 'd-strich', ebene), X, 560, BW);
  o.aus.push(strich);
  blendeEin(o, strich, 420, 400);
  kleinerRing(o, X + 24, 636 + 20, m.sonne, 900);
  n.push(wert(o, ebene, X + 64, 636, m.werte.sonne, { schluessel: 'sonne' }));
  return { ursprung: K };
};

// ---------- Wärmepumpe: die Anlage (Außengerät, Vorlauf, Rücklauf, Heizkörper) in echtem 3D (wp3d.mjs), mit dem Finger frei
// drehbar, mit den Zahlen daran; die Ausgangslage deckt sich mit dem früheren gerenderten Bild. Der Kasten wächst aus dem Ring
// der Übersicht (das Außengerät beginnt genau dort, wo der Ring stand) und läuft beim Schließen zurück; der Ring der Übersicht
// ist so lange verborgen. Rückfall ohne WebGL: das gerenderte Bild; läuft der Verdichter, dreht dort der Lüfter (Bildblatt aus
// zwölf Bildern, per translateX in zwölf Stufen) und laufen Lichtpunkte durch die Rohre. Alle Texte stehen in einer SVG-Ebene
// in den Maßen der Entwurfsfläche (wie im Probebild); die Blöcke an der Anlage folgen im 3D ihren Ankerpunkten.
const WA = WP_ANLAGE;
const WF = WA.lage.breite / WA.bild.breite; // Bildpixel → Bühne
const WP_LEICHT = '#6e6e6e';
const WP_PUNKT_MS = 2600; // je Durchlauf eines Lichtpunkts
const WP_PUNKTE = 4; // je Rohr
const WP_LUEFTER_MS = 500; // eine Flügelteilung (12 Bilder)
// Zahl kräftig; Grad klein hochgestellt, andere Einheit klein und grau daneben
function wpZahl(w, gr, eGr) {
  const farbe = w.leicht ? WP_LEICHT : w.grau ? GRAU : WEISS;
  const t = [{ t: w.zahl, gr, fett: w.leicht ? 400 : 800, farbe }];
  if (w.einheit === '°') t.push({ t: '°', gr: Math.round(gr * 0.56), fett: 800, farbe, dy: -Math.round(gr * 0.3) });
  else if (w.einheit) t.push({ t: w.einheit, gr: eGr, fett: 400, farbe: GRAU, dx: 5 });
  return t;
}
const wpName = (t, gr) => [{ t, gr, fett: 400, farbe: GRAU }];
// Zahl mit Einheit und Namen in einer Zeile („2,5 kW Wärme“; ohne Wert „– Wärme“)
const wpZeile = (w, gr, nGr) => [{ t: w.zahl, gr, fett: 800, farbe: w.grau ? GRAU : WEISS }, { t: w.einheit ? `${w.einheit} ${w.name}` : w.name, gr: nGr, fett: 400, farbe: GRAU, dx: 5 }];
// Texte der Ansicht: Schlüssel → [x, y, Anker, Teile]; Lage aus dem Probebild (probe3d.html)
function wpTexte(m) {
  const W = m.werte;
  const t = {
    satz: [60, 150, 'start', [{ t: m.satz.wort, gr: 46, fett: 800, farbe: m.satz.farbe }, { t: m.satz.rest, gr: 46, fett: 800, farbe: m.satz.restFarbe }]],
    zeile: [60, 186, 'start', wpName(m.zeile, 21)],
    vorlauf: [420, 292, 'start', wpZahl(W.vorlauf, 54)],
    vorlaufName: [560, 276, 'start', wpName('Vorlauf', 21)],
    soll: [560, 298, 'start', wpName(m.soll, 18)],
    cop: [420, 398, 'start', [...wpZahl(W.cop, 58), { t: 'Arbeitszahl', gr: 21, fett: 400, farbe: GRAU, dx: 8 }]],
    waerme: [680, 398, 'start', wpZeile(W.waerme, 40, 20)],
    ruecklauf: [420, 504, 'start', wpZahl(W.ruecklauf, 54)],
    ruecklaufName: [560, 488, 'start', wpName('Rücklauf', 21)],
    durchfluss: [560, 510, 'start', wpName(m.durchfluss, 18)],
    strom: [110, 578, 'start', wpZeile(W.strom, 34, 20)],
    heizstab: [1060, 578, 'middle', [{ t: m.heizstab.text, gr: m.heizstab.an ? 20 : 18, fett: m.heizstab.an ? 700 : 400, farbe: m.heizstab.an ? ORANGE : GRAU }]],
  };
  m.felder.forEach((k, i) => {
    t[`u${i}`] = [160 + i * 240, 690, 'middle', wpZahl(W[k], 46, 22)];
    t[`u${i}name`] = [160 + i * 240, 728, 'middle', wpName(W[k].name, 20)];
  });
  return t;
}
// Teile eines Textes setzen (nur textContent und Attribute); unverändert: nichts tun
function wpSetze(el, teile) {
  const k = JSON.stringify(teile);
  if (el.wpTeile === k) return;
  el.wpTeile = k;
  while (el.firstChild) el.removeChild(el.firstChild);
  for (const x of teile) {
    if (x.t === '') continue;
    const a = { 'font-size': x.gr, 'font-weight': x.fett, fill: x.farbe };
    if (x.dx) a.dx = x.dx;
    if (x.dy) a.dy = x.dy;
    s('tspan', a, el).textContent = x.t;
  }
}
function wpAuffrischen(o, m) {
  const t = wpTexte(m);
  for (const k in o.wpTexte) if (t[k]) wpSetze(o.wpTexte[k], t[k][3]);
}
// Lichtpunkte eines Rohrs (Bildpixel von → bis), im Anlagenbild; an den Enden ein- und ausgeblendet
function wpPunkte(o, box, von, bis, art, delay) {
  const x0 = von[0] * WF; const y0 = von[1] * WF;
  const dx = (bis[0] - von[0]) * WF; const dy = (bis[1] - von[1]) * WF;
  const zu = (u) => `translate(${(dx * u).toFixed(1)}px, ${(dy * u).toFixed(1)}px)`;
  for (let k = 0; k < WP_PUNKTE; k++) {
    const d = lage(h('div', `d-lp ${art}`, box), x0 - 22, y0 - 9, 44, 18);
    schleife(o, d, [{ transform: zu(0), opacity: 0 }, { transform: zu(0.08), opacity: 1, offset: 0.08 }, { transform: zu(0.92), opacity: 1, offset: 0.92 },
      { transform: zu(1), opacity: 0 }], { duration: WP_PUNKT_MS, delay: delay + (k * WP_PUNKT_MS) / WP_PUNKTE, easing: 'linear' }, 'deko',
    () => { d.style.opacity = '0'; });
  }
}
// Rückfall (kein WebGL, Modell fehlt, Kontext verloren; auch bis das Modell geladen ist): das gerenderte Bild in eigener Ebene
function wpBild(o, box, m) {
  const BH = WA.bild.hoehe * WF;
  const eb = lage(h('div', 'd-wpbild', box), 0, 0, WA.lage.breite, BH);
  const img = lage(h('img', '', eb), 0, 0, WA.lage.breite, BH);
  img.alt = '';
  img.draggable = false;
  img.src = m.bild === 'laeuft' ? '/bild/wp/anlage.webp' : '/bild/wp/anlage_aus.webp';
  if (m.bewegt) {
    // Lüfter: Fenster über dem Lüfterfeld, darin das Bildblatt; steht er, ist das Fenster unsichtbar (darunter Bild 0)
    const L = WA.luefter;
    const fw = L.breite * WF;
    const fenster = lage(h('div', 'd-luefter', eb), L.x * WF, L.y * WF, fw, L.hoehe * WF);
    const blatt = lage(h('img', '', fenster), 0, 0, fw * L.bilder, L.hoehe * WF);
    blatt.alt = '';
    blatt.draggable = false;
    blatt.src = '/bild/wp/luefter.webp';
    schleife(o, blatt, [{ transform: 'translateX(0px)' }, { transform: `translateX(${(-fw * L.bilder).toFixed(1)}px)` }],
      { duration: WP_LUEFTER_MS, easing: `steps(${L.bilder})` }, 'deko', () => { fenster.style.opacity = '0'; });
    // Lichtpunkte: Vorlauf vom Gerät zum Heizkörper, Rücklauf zurück
    wpPunkte(o, eb, WA.vorlauf.von, WA.vorlauf.bis, 'vl', 800);
    wpPunkte(o, eb, WA.ruecklauf.bis, WA.ruecklauf.von, 'rl', 800);
  }
  return eb;
}
BAU.wp = (o, m, T) => {
  const K = T.knoten.wp;
  const BH = WA.bild.hoehe * WF;
  // weicher heller Bodenschein unter Gerät und Heizkörper (zum Bild; das 3D zeichnet seinen eigenen)
  const schatten = [];
  for (const [cx, cy, rx, ry] of [[225, 528, 200, 34], [1060, 524, 170, 26]]) {
    const sch = lage(h('div', 'd-schatten', ebene), cx - rx, cy - ry, 2 * rx, 2 * ry);
    blendeEin(o, sch, 380, 500);
    sch.style.visibility = 'hidden';
    schatten.push(sch);
  }
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), WA.lage.x, WA.lage.y, WA.lage.breite, BH);
  // aus dem Ring der Übersicht: das Außengerät beginnt in dessen Mitte und in etwa dessen Größe
  const [gx, gy, gw, gh] = WA.geraet;
  const mx = (gx + gw / 2) * WF; const my = (gy + gh / 2) * WF;
  const s0 = (1.3 * ORT.r) / (gh * WF);
  const tx = K.x - WA.lage.x - mx * s0; const ty = K.y - WA.lage.y - my * s0;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }], { duration: 740, easing: RAUS });
  o.verbergen.push(...K.ring);

  if (m.pille) pille(o, 1240, 116, m.pille, 300, { rechts: true });
  const strich = lage(h('div', 'd-strich', ebene), 40, 607, 1200);
  o.aus.push(strich);
  blendeEin(o, strich, 420, 400);
  // Texte: eine SVG-Ebene über der ganzen Fläche; nur die Texte nehmen Berührung an (wie die Werte anderer Ansichten).
  // Blöcke an der Anlage stecken in einer eigenen äußeren Gruppe: sie wandert mit dem Blickwinkel (die innere bewegt das Erscheinen)
  const sv = s('svg', { viewBox: '0 0 1280 800', width: 1280, height: 800, class: 'd-wptext' }, ebene);
  lage(sv, 0, 0);
  const t = wpTexte(m);
  o.wpTexte = {};
  const wandert = {};
  const gruppe = (schl, anker) => {
    // schwarzer Rand unter der Schrift (paint-order): lesbar, wenn der Block beim Drehen über der Anlage liegt
    const aussen = anker ? s('g', { stroke: '#000', 'stroke-width': 5, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, sv) : sv;
    if (anker) wandert[anker] = aussen;
    const g = s('g', { class: 'inhalt' }, aussen);
    for (const k of schl) {
      const [x, y, ausr, teile] = t[k];
      const el = s('text', { x, y, 'text-anchor': ausr }, g);
      wpSetze(el, teile);
      o.wpTexte[k] = el;
    }
    o.reihe.push(g);
    return g;
  };
  gruppe(['satz', 'zeile']);
  gruppe(['vorlauf', 'vorlaufName', 'soll'], 'tv');
  gruppe(['cop', 'waerme'], 'tm');
  gruppe(['ruecklauf', 'ruecklaufName', 'durchfluss'], 'tr');
  const gs = gruppe(['strom'], 'ts');
  s('path', { d: 'M92,552 L82,567 L90,567 L86,581 L100,564 L92,564 Z', fill: ORANGE }, gs);
  gruppe(['heizstab'], 'hk');
  m.felder.forEach((k, i) => gruppe([`u${i}`, `u${i}name`]));

  // Anlage: echtes 3D, sonst (und bis es bereit ist) das gerenderte Bild mit Bildblatt und Lichtpunkten
  let bildEbene = null;
  let bildSchleifen = [];
  const rueckfall = () => {
    if (bildEbene) return;
    const vorher = o.schleifen.length;
    bildEbene = wpBild(o, box, m);
    bildSchleifen = o.schleifen.slice(vorher);
    for (const x of schatten) x.style.visibility = '';
  };
  const rueckfallWeg = () => {
    for (const x of bildSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    bildSchleifen = [];
    if (bildEbene) { bildEbene.remove(); bildEbene = null; }
    for (const x of schatten) x.style.visibility = 'hidden';
  };
  let w = null;
  try {
    w = WP3D.erzeuge({
      doc: document, win: window, box, ebene, texte: wandert, an: m.bild === 'laeuft', bewegt: m.bewegt,
      stufe: () => stufe, darf: () => offen === o && o.bereit && !o.zu, massstab: () => mass.k,
      punkt: (e) => ({ x: (e.clientX - mass.x) / mass.k, y: (e.clientY - mass.y) / mass.k }),
      lage: o.wp3dLage || null, standbild: o.gefroren ? { gier: dreh ? dreh[0] : 0, nick: dreh ? dreh[1] : 0 } : null,
      rueckfall, rueckfallWeg,
    });
  } catch (e) { console.error('Wärmepumpe 3D:', e); w = null; }
  o.wp3d = w;
  if (!w) rueckfall();
  return { ursprung: { x: K.x, y: K.y } };
};

BAU.auto = (o, m, T) => {
  const i = m.nr;
  if (i < 0 || i >= ORT.autoY.length) return null;
  const ar = m.seiten;
  // Bild: groß links, ganz und unverzerrt mit Luft zum Rand, von der Lage in der Übersicht aus hineingezogen
  const FX = 36; const FB = 660; const FY = 104; const FH = 404;
  const fw = Math.min(FB, FH * ar); const fh = fw / ar; const fx = FX + (FB - fw) / 2; const fy = FY + FH - fh;
  // in der Übersicht: preserveAspectRatio meet im Feld autoB × autoH
  const sw = Math.min(ORT.autoB, ORT.autoH * ar); const sh = sw / ar;
  const sx = ORT.autoX + (ORT.autoB - sw) / 2; const sy = ORT.autoY[i] + (ORT.autoH - sh) / 2;
  const schatten = lage(h('div', 'd-schatten', ebene), fx + 30, fy + fh - 58, fw - 60, 92);
  blendeEin(o, schatten, 380, 500);
  const img = lage(h('img', 'd-held auto inhalt', ebene), fx, fy, fw, fh);
  img.alt = '';
  img.draggable = false;
  if (m.bild) img.src = `/bild/${m.bild}.png`;
  if (m.alt) img.style.opacity = '1';
  umkehrbar(o, img, [{ transform: `translate(${(sx - fx).toFixed(1)}px, ${(sy - fy).toFixed(1)}px) scale(${(sw / fw).toFixed(4)})` },
    { transform: 'translate(0px, 0px) scale(1)' }], { duration: 740, easing: RAUS });
  o.verbergen.push(T.autos[i].g);

  const n = o.reihe;
  const XR = 784;
  pille(o, XR, 110, m.zustand, 300, { schein: m.laedt });
  n.push(wert(o, ebene, XR - 6, 174, m.werte.soc, { gr: 150, fett: 800, schluessel: 'soc' }));
  n.push(wert(o, ebene, XR, 336, m.werte.km, { gr: 40, schluessel: 'km' }));
  const strich = lage(h('div', 'd-strich', ebene), XR, 436, 1240 - XR);
  o.aus.push(strich);
  blendeEin(o, strich, 420, 400);
  const XR2 = 1024;
  n.push(wert(o, ebene, XR, 468, m.werte.leistung, { gr: 40, schluessel: 'leistung' }));
  n.push(wert(o, ebene, XR2, 468, m.werte.ziel, { gr: 40, schluessel: 'ziel' }));
  n.push(wert(o, ebene, XR, 572, m.werte.plan, { gr: 40, schluessel: 'plan' }));
  n.push(wert(o, ebene, XR, 678, m.werte.kmstand, { gr: 40, schluessel: 'kmstand' }));
  n.push(wert(o, ebene, XR2, 678, m.werte.stand, { gr: 40, schluessel: 'stand' }));

  // Ladebalken mit Ladeziel unter dem Bild
  const BX = 40; const BY = 552; const BW = 660; const BH = 12;
  const soc = m.balken.soc;
  const fuellW = soc === null ? 0 : (BW * Math.max(0, Math.min(100, soc))) / 100;
  let kopf = null;
  if (m.laedt && fuellW > 80) {
    // lädt: der gefüllte Teil des Balkens leuchtet und atmet (fester Schatten, bewegt wird nur opacity)
    const bs = lage(h('div', 'd-balkenschein', ebene), BX, BY, fuellW, BH);
    blendeEin(o, bs, 1500, 500);
    const bi = h('div', 'd-balkenschein-i', bs);
    schleife(o, bi, [{ opacity: 0.35 }, { opacity: 1 }, { opacity: 0.35 }], { duration: 2200, easing: 'ease-in-out' }, 'deko', () => { bi.style.opacity = '0.6'; });
    // heller Kopf am Ende der Füllung
    kopf = lage(h('div', 'd-balkenkopf', ebene), BX + fuellW - 13, BY - 7, 26, BH + 14);
    blendeEin(o, kopf, 1500, 500);
  }
  const balken = lage(h('div', 'd-balken inhalt', ebene), BX, BY, BW, BH);
  const fuell = lage(h('div', 'd-fuell', balken), 0, 0, fuellW, BH);
  fuell.style.background = m.balken.farbe;
  blendeEin(o, balken, 420, 300);
  anim(o, fuell, [{ transform: `translateX(${-fuellW}px)` }, { transform: 'translateX(0px)' }], { duration: 1000, delay: 520, easing: RAUS });
  if (m.laedt && fuellW > 80) {
    const glanz = lage(h('div', 'd-glanz', fuell), 0, 0, undefined, BH);
    schleife(o, glanz, [{ transform: 'translateX(-160px)', opacity: 0 }, { transform: `translateX(${(fuellW * 0.5).toFixed(0)}px)`, opacity: 1, offset: 0.5 },
      { transform: `translateX(${fuellW}px)`, opacity: 0 }], { duration: 2200, delay: 1600, easing: 'linear' }, 'deko');
  }
  if (m.balken.ziel !== null) {
    const mx = BX + (BW * Math.max(0, Math.min(100, m.balken.ziel))) / 100;
    const mk = lage(h('div', 'd-marke', ebene), mx - 1.5, BY - 10, 3, BH + 20);
    blendeEin(o, mk, 900, 300);
    const ml = lage(h('div', 'd-achse mitte', ebene, 'Ziel'), mx, BY + BH + 20);
    blendeEin(o, ml, 950, 300);
  }
  // Diese Ladung: angesteckt mit Werten, sonst „nicht angesteckt“
  const kopfL = lage(h('div', 'd-zeilenname inhalt', ebene, 'Diese Ladung'), BX, 636);
  n.push(kopfL);
  if (m.ladungText) {
    n.push(lage(h('div', 'd-klein inhalt', ebene, m.ladungText), BX, 690));
  } else {
    n.push(wert(o, ebene, BX, 678, m.werte.ladungWh, { gr: 40, schluessel: 'ladungWh' }));
    n.push(wert(o, ebene, BX + 226, 678, m.werte.ladungEur, { gr: 40, schluessel: 'ladungEur' }));
    kleinerRing(o, BX + 476, 698, m.sonne, 900);
    n.push(wert(o, ebene, BX + 516, 678, m.werte.ladungSonne, { gr: 40, schluessel: 'ladungSonne' }));
  }
  return { ursprung: { x: sx + sw / 2, y: sy + sh / 2 } };
};

// ---------- Schalten: virtuelle Schalter der Venus. Je Schalter ein großer Ring mit Symbol, Name und Zustand darunter;
// Solltemperatur mit dem Wert im Ring und „−“/„+“ daneben. Die Ringe wachsen aus dem Knopf im Kopf. Ein Tipp schaltet
// sofort (ohne Rückfrage): die Fläche zeigt den gewünschten Zustand „unterwegs“ (halb hell, pulsiert), bis der Stand
// ihn bestätigt; nach 5 s ohne Bestätigung zurück mit „nicht geschaltet“. Namen nur über textContent.
function schaltSymbol(art, g) {
  const F = { fill: 'currentColor', stroke: 'none' };
  if (art === 'klingel') {
    s('path', { d: 'M-12,9 L12,9 L9.5,5 L9.5,-3 A9.5,9.5 0 0 0 -9.5,-3 L-9.5,5 Z' }, g);
    s('path', { d: 'M-3.5,12.5 A3.5,3.5 0 0 0 3.5,12.5' }, g);
    s('line', { x1: 0, y1: -12.5, x2: 0, y2: -15 }, g);
  } else if (art === 'schloss') {
    s('rect', { x: -11, y: -3, width: 22, height: 17, rx: 3 }, g);
    s('path', { d: 'M-6.5,-3 L-6.5,-8.5 A6.5,6.5 0 0 1 6.5,-8.5 L6.5,-3' }, g);
    s('circle', { cx: 0, cy: 4, r: 2.2, ...F }, g);
    s('line', { x1: 0, y1: 5.5, x2: 0, y2: 9 }, g);
  } else if (art === 'boost') {
    s('path', { d: 'M0,-16 C5,-9 11,-4 11,4 A11,11 0 0 1 -11,4 C-11,-2 -7,-6 -5,-10 C-3.5,-6 -2,-4 0,-3 C1.5,-8 0.5,-12 0,-16 Z' }, g);
    s('path', { d: 'M0,13 A4.5,4.5 0 0 1 -4.5,8.5 C-4.5,5 -1.5,3 0,0.5 C1.5,3 4.5,5 4.5,8.5 A4.5,4.5 0 0 1 0,13 Z', ...F }, g);
  } else if (art === 'temperatur') {
    s('path', { d: 'M-3.5,-14 A3.5,3.5 0 0 1 3.5,-14 L3.5,3.5 A7.5,7.5 0 1 1 -3.5,3.5 Z' }, g);
    s('circle', { cx: 0, cy: 9.5, r: 3.6, ...F }, g);
    s('line', { x1: 0, y1: 8, x2: 0, y2: -6 }, g);
    s('line', { x1: 7.5, y1: -12, x2: 11, y2: -12 }, g);
    s('line', { x1: 7.5, y1: -7, x2: 11, y2: -7 }, g);
  } else if (art === 'licht') {
    // Glühbirne
    s('path', { d: 'M-6,8 L-6,4 C-6,1 -11,-2 -11,-8 A11,11 0 0 1 11,-8 C11,-2 6,1 6,4 L6,8 Z' }, g);
    s('line', { x1: -5.5, y1: 12.5, x2: 5.5, y2: 12.5 }, g);
    s('line', { x1: -3.5, y1: 16.5, x2: 3.5, y2: 16.5 }, g);
  } else if (art === 'kaelte') {
    // Schneeflocke
    for (const w of [0, 60, 120]) {
      const g2 = s('g', { transform: `rotate(${w})` }, g);
      s('line', { x1: 0, y1: -16, x2: 0, y2: 16 }, g2);
      s('polyline', { points: '-4.5,-12.5 0,-8.5 4.5,-12.5' }, g2);
      s('polyline', { points: '-4.5,12.5 0,8.5 4.5,12.5' }, g2);
    }
  } else {
    // allgemeines Schaltersymbol
    s('rect', { x: -15, y: -8, width: 30, height: 16, rx: 8 }, g);
    s('circle', { cx: 7, cy: 0, r: 4.5, ...F }, g);
  }
}

function taste(o, x, y, plus, nr) {
  const t = lage(h('div', 'inhalt', ebene), x - SM.TASTE_R, y - SM.TASTE_R, 2 * SM.TASTE_R, 2 * SM.TASTE_R);
  t.dataset.tat = plus ? 'plus' : 'minus';
  t.dataset.nr = String(nr);
  // innen: Fläche und Zeichen; nur sie wird gesperrt dargestellt (das Erscheinen bewegt die äußere Ebene)
  const innen = lage(h('div', 'd-taste', t), 0, 0, 2 * SM.TASTE_R, 2 * SM.TASTE_R);
  const sv = lage(s('svg', { viewBox: '-12 -12 24 24', width: 30, height: 30 }, innen), SM.TASTE_R - 17, SM.TASTE_R - 17);
  s('line', { x1: -8, y1: 0, x2: 8, y2: 0, stroke: WEISS, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, sv);
  if (plus) s('line', { x1: 0, y1: -8, x2: 0, y2: 8, stroke: WEISS, 'stroke-width': 2.6, 'stroke-linecap': 'round' }, sv);
  o.reihe.push(t);
  return innen;
}

// Schloss „nur Anzeige“: Mitte als Teil des Ringdurchmessers (rechts oben außen am Ring), Größe in px
const SCHLOSS = { x: 0.93, y: 0.07, b: 11, h: 15 };
BAU.schalten = (o, m) => {
  const L = SM.lage(m.flaechen);
  if (!Number.isInteger(o.seite) || o.seite < 0 || o.seite >= L.seiten) o.seite = 0;
  const seite = o.seite;
  const K = SM.KNOPF;
  o.m = m;
  o.flaechen = [];
  o.seiten = L.seiten;
  o.seitenTeile = [];
  // Gruppenköpfe: klein und grau über der ersten Fläche der Gruppe; bei „Anlage“ ohne Verbindung mit Hinweis
  for (const k of L.koepfe) {
    if (k.seite !== seite) continue;
    const el = lage(h('div', 'd-gruppe inhalt', ebene, k.text), k.x, k.y);
    o.reihe.push(el);
    o.seitenTeile.push(el);
    if (k.gruppe === SM.ANLAGE) o.felder.hinweis = { text: el, basis: k.text };
  }
  let nr = 0;
  m.flaechen.forEach((f, i) => {
    const p = L.lagen[i];
    if (!p || p.seite !== seite) { o.flaechen.push(null); return; }
    const D = (2 * p.R * 60) / 54;
    // Licht hinter einem eingeschalteten Ring (Licht: gelb)
    const hof = lage(h('div', `d-schein${f.art === 'licht' || f.art === 'ansicht' ? ' warm' : ''}`, ebene), p.cx - D * 0.78, p.cy - D * 0.78, D * 1.56, D * 1.56);
    hof.style.opacity = '0';
    const box = lage(h('div', 'd-held inhalt', ebene), p.cx - D / 2, p.cy - D / 2, D, D);
    if (f.art !== 'anzeige' && f.art !== 'ansicht') { box.dataset.tat = 'tippe'; box.dataset.nr = String(i); } // nur lesen: nicht bedienbar
    const puls = lage(h('div', '', box), 0, 0, D, D);
    const sv = lage(s('svg', { viewBox: '-60 -60 120 120', width: D, height: D }, puls), 0, 0);
    s('circle', { r: 54, fill: FL }, sv);
    const kreis = s('circle', { r: 54, fill: 'none', stroke: RUHE, 'stroke-width': 5 }, sv);
    const blitz = s('circle', { r: 54, fill: 'none', stroke: WEISS, 'stroke-width': 5, opacity: 0 }, sv);
    const mitWert = f.art === 'temperatur' || f.art === 'anzeige';
    // Symbol: mittig; mit Wert im Ring (Solltemperatur, Leistung) klein über dem Wert
    const IS = mitWert ? D * 0.22 : D * 0.42;
    const isv = lage(s('svg', { viewBox: '-24 -24 48 48', width: IS, height: IS }, puls), D / 2 - IS / 2, mitWert ? D * 0.15 : D / 2 - IS / 2);
    const sym = s('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, isv);
    schaltSymbol(f.symbol, sym);
    // nur Anzeige (ohne Messung): kleines Schloss im Linienstil, grau, rechts oben am Ring (nicht im pulsierenden Teil)
    if (f.art === 'ansicht') {
      const sh = lage(s('svg', { viewBox: '-14 -19 28 38', width: SCHLOSS.b, height: SCHLOSS.h }, box), D * SCHLOSS.x - SCHLOSS.b / 2, D * SCHLOSS.y - SCHLOSS.h / 2);
      sh.style.color = GRAU;
      const sg = s('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 3.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sh);
      schaltSymbol('schloss', sg);
    }
    let wert = null;
    if (mitWert) {
      wert = lage(h('div', 'd-schaltwert', puls), 0, D * 0.42, D);
      wert.style.fontSize = `${Math.round(D * 0.24)}px`;
      wert.style.lineHeight = `${Math.round(D * 0.26)}px`;
    }
    // Ring wächst aus dem Knopf im Kopf (beim Blättern ohne Bewegung)
    const s0 = K.r / (D / 2);
    umkehrbar(o, box, [{ transform: `translate(${(K.x - p.cx).toFixed(1)}px, ${(K.y - p.cy).toFixed(1)}px) scale(${s0.toFixed(4)})` },
      { transform: 'translate(0px, 0px) scale(1)' }], { duration: 720, delay: nr * 40, easing: RAUS });
    o.zuletzt.push({ el: box, frames: [{ opacity: 1 }, { opacity: 0 }] });
    const nb = Math.min(240, p.breite - 12);
    const name = lage(h('div', 'd-schaltname d-mittig inhalt', ebene, f.name), p.cx - nb / 2, p.nameY, nb);
    const wort = lage(h('div', 'd-klein d-mittig inhalt', ebene, ''), p.cx - nb / 2, p.wortY, nb);
    o.reihe.push(name, wort);
    const minus = f.art === 'temperatur' ? taste(o, p.cx - p.taste, p.cy, false, i) : null;
    const plus = f.art === 'temperatur' ? taste(o, p.cx + p.taste, p.cy, true, i) : null;
    // dimmbar: feine Leiste unter dem Ring mit „−“, der Zahl in Prozent (darunter der Füllstand) und „+“
    let dimm = null;
    if (f.art === 'licht' && f.dimmbar) dimm = dimmLeiste(o, p.cx, p.dimmY, i);
    o.aus.push(hof);
    o.seitenTeile.push(box, name, wort, hof);
    o.flaechen.push({ name: f.name, nameEl: name, art: f.art, D, hof, box, puls, kreis, blitz, sv, isv, wert, wort, minus, plus, dimm, pulsA: null });
    nr++;
  });
  // Seiten: Punkte unten, Tippen oder Wischen wechselt
  o.punkte = [];
  SM.punkte(L.seiten).forEach((q, k) => {
    const t = lage(h('div', 'inhalt', ebene), q.x - SM.PUNKTE.tipp / 2, q.y - SM.PUNKTE.tipp / 2, SM.PUNKTE.tipp, SM.PUNKTE.tipp);
    t.dataset.tat = 'seite';
    t.dataset.nr = String(k);
    const pk = lage(h('div', `d-seitenpunkt${k === seite ? ' an' : ''}`, t), SM.PUNKTE.tipp / 2 - 6, SM.PUNKTE.tipp / 2 - 6, 12, 12);
    o.reihe.push(t);
    o.punkte.push(pk);
  });
  schaltZeige(o);
  // Standbild: Bestätigung als Übergang (Licht und volle Helligkeit kommen)
  if (o.gefroren && probe && probe.bestaetigt) {
    const fl = o.flaechen.find((x) => x && x.name === probe.bestaetigt.name);
    if (fl) {
      anim(o, fl.puls, [{ opacity: 0.6 }, { opacity: 1 }], { duration: 360, delay: probe.bestaetigt.ms, easing: 'linear' });
      anim(o, fl.hof, [{ opacity: 0 }, { opacity: 1 }], { duration: 480, delay: probe.bestaetigt.ms, easing: 'linear' });
    }
  }
  return { ursprung: { x: K.x, y: K.y } };
};

// Feine Leiste eines dimmbaren Lichts: „−“ und „+“ (40 px, Tippfläche 64 × 64) und die Zahl mit dünnem Füllstand dazwischen
function dimmLeiste(o, cx, y, nr) {
  const D2 = SM.DIMM;
  const knopf = (x, plus) => {
    const t = lage(h('div', 'inhalt', ebene), x - D2.TIPP_B / 2, y - D2.TIPP_H / 2, D2.TIPP_B, D2.TIPP_H);
    t.dataset.tat = plus ? 'hell-plus' : 'hell-minus';
    t.dataset.nr = String(nr);
    const innen = lage(h('div', 'd-taste', t), D2.TIPP_B / 2 - D2.R, D2.TIPP_H / 2 - D2.R, 2 * D2.R, 2 * D2.R);
    const sv = lage(s('svg', { viewBox: '-12 -12 24 24', width: 18, height: 18 }, innen), D2.R - 11, D2.R - 11);
    s('line', { x1: -8, y1: 0, x2: 8, y2: 0, stroke: WEISS, 'stroke-width': 3, 'stroke-linecap': 'round' }, sv);
    if (plus) s('line', { x1: 0, y1: -8, x2: 0, y2: 8, stroke: WEISS, 'stroke-width': 3, 'stroke-linecap': 'round' }, sv);
    o.reihe.push(t);
    o.seitenTeile.push(t);
    return innen;
  };
  const minus = knopf(cx - D2.ABSTAND, false);
  const plus = knopf(cx + D2.ABSTAND, true);
  const zahl = lage(h('div', 'd-dimmzahl d-mittig inhalt', ebene, ''), cx - 40, y - 15, 80);
  const spur = lage(h('div', 'd-leiste inhalt', ebene), cx - 26, y + 11, 52, 3);
  const fuell = lage(h('div', 'd-leistefuell', spur), 0, 0, 52, 3);
  o.reihe.push(zahl, spur);
  o.seitenTeile.push(zahl, spur);
  return { minus, plus, zahl, fuell };
}

// Zustand aller Flächen aus Stand und Wünschen setzen (ohne Neubau)
function schaltZeige(o) {
  if (!o || o.art !== 'schalten' || !o.m) return;
  const jetzt = Date.now();
  o.m.flaechen.forEach((f, i) => {
    const fl = o.flaechen[i];
    if (!fl || fl.name !== f.name) return;
    const a = SM.anzeige(f, ausstehend.get(f.name) || null, fehlBis.get(f.name), jetzt, hellAusstehend.get(f.name) || null);
    const hellFarbe = f.art === 'licht' || f.art === 'ansicht' ? SM.LICHT : WEISS;
    const farbe = a.warnung ? ORANGE : a.hell ? hellFarbe : GRAU;
    fl.kreis.setAttribute('stroke', a.warnung ? ORANGE : a.hell ? hellFarbe : RUHE);
    fl.sv.style.color = farbe;
    fl.isv.style.color = farbe;
    fl.box.style.opacity = a.bedienbar || f.art === 'anzeige' || f.art === 'ansicht' ? '' : '0.45';
    if (!(o.gefroren && probe && probe.bestaetigt && probe.bestaetigt.name === f.name)) fl.hof.style.opacity = a.hell && !a.unterwegs ? '1' : '0';
    if (fl.wert) {
      // Wert im Ring (Solltemperatur, Leistung): höchstens so breit wie die Sehne des Rings auf seiner Höhe abzüglich der Luft
      const px = Math.round(fl.D * 0.24);
      // Zahl und Einheit bleiben in einer Zeile: gemessen wird mit einer Ziffer statt des Leerzeichens (breiter, also sicher)
      const r = wortImRing({ wort: String(a.wertText).replace(/ /g, '0'), R: fl.D * 0.45, oben: -0.08 * fl.D, schriftPx: px });
      fl.wert.textContent = r.zeilen.length === 1 && !r.gekuerzt ? a.wertText : STRICH;
      fl.wert.style.fontSize = `${r.schriftPx}px`;
      fl.wert.style.color = a.warnung ? ORANGE : a.hell ? WEISS : GRAU;
    }
    if (fl.wort.textContent !== a.wort) fl.wort.textContent = a.wort;
    fl.wort.style.color = a.warnung ? ORANGE : a.fehl || (a.hell && !a.unterwegs && (f.art === 'schalter' || f.art === 'licht' || f.art === 'ansicht')) ? WEISS : GRAU;
    fl.nameEl.style.color = a.bedienbar || ((f.art === 'anzeige' || f.art === 'ansicht') && !f.alt) ? '' : GRAU;
    if (fl.minus) fl.minus.style.opacity = a.minus ? '' : '0.3';
    if (fl.plus) fl.plus.style.opacity = a.plus ? '' : '0.3';
    if (fl.dimm) {
      const pr = a.prozent;
      const t = pr === null || pr === undefined ? '–' : `${pr} %`;
      if (fl.dimm.zahl.textContent !== t) fl.dimm.zahl.textContent = t;
      fl.dimm.zahl.style.color = a.bedienbar && a.hell ? WEISS : GRAU;
      fl.dimm.fuell.style.transform = `scaleX(${pr === null || pr === undefined ? 0 : Math.max(0, Math.min(1, pr / 100)).toFixed(3)})`;
      fl.dimm.fuell.style.background = a.bedienbar && a.hell ? SM.LICHT : '#5a5a5a';
      fl.dimm.minus.style.opacity = a.minus ? '' : '0.3';
      fl.dimm.plus.style.opacity = a.plus ? '' : '0.3';
    }
    // unterwegs: halb hell, leichtes Pulsieren (nur opacity); Stufe aus: still halb hell
    if (a.unterwegs && !fl.pulsA) {
      if (o.still || stufe === 'aus') fl.puls.style.opacity = '0.6';
      else {
        const versatz = o.gefroren && probe && probe.unterwegs && probe.unterwegs.name === f.name ? probe.unterwegs.ms : 0;
        fl.pulsA = fl.puls.animate([{ opacity: 0.45 }, { opacity: 0.8 }, { opacity: 0.45 }], { duration: 1400, delay: versatz, iterations: Infinity, easing: 'ease-in-out', fill: 'both' });
        if (o.gefroren) o.anims.push(fl.pulsA);
        o.schleifen.push({ el: fl.puls, a: fl.pulsA, art: 'fluss', ruhend: () => { fl.puls.style.opacity = '0.6'; } });
      }
    } else if (!a.unterwegs) {
      if (fl.pulsA) { fl.pulsA.cancel(); fl.pulsA = null; }
      if (!(o.gefroren && probe && probe.bestaetigt && probe.bestaetigt.name === f.name)) fl.puls.style.opacity = '';
    }
  });
  const h0 = o.felder.hinweis;
  if (h0) { const t = o.m.hinweis ? `${h0.basis} · ${o.m.hinweis}` : h0.basis; if (h0.text.textContent !== t) h0.text.textContent = t; }
}

// Wünsche prüfen: bestätigt → fertig; nach 5 s ohne Bestätigung → „nicht geschaltet“
function pruefeAusstehend() {
  const jetzt = Date.now();
  const liste = SM.modell(stand).flaechen;
  for (const [karte, bestaetigt, timer] of [[ausstehend, SM.bestaetigt, tempTimer], [hellAusstehend, SM.hellBestaetigt, hellTimer]]) {
    for (const [name, a] of [...karte]) {
      const f = liste.find((x) => x.name === name);
      if (!f || f.alt) { karte.delete(name); continue; }
      if (bestaetigt(f, a)) karte.delete(name);
      else if (jetzt - a.seit >= SM.UNTERWEGS_MS && !timer.has(name)) { karte.delete(name); fehlBis.set(name, jetzt + SM.FEHL_MS); }
    }
  }
  for (const [name, bis] of [...fehlBis]) if (jetzt >= bis) fehlBis.delete(name);
  if (offen && offen.art === 'schalten' && !offen.zu) schaltZeige(offen);
}

// rumpf an den Dienst; misslingt es: Wunsch verwerfen und „nicht geschaltet“
function sendeRumpf(name, rumpf, karte = ausstehend) {
  const fehl = () => { karte.delete(name); fehlBis.set(name, Date.now() + SM.FEHL_MS); pruefeAusstehend(); };
  if (!sender) { fehl(); return; }
  let p;
  try { p = Promise.resolve(sender(rumpf)); } catch { p = Promise.resolve(false); }
  p.then((ok) => { if (ok !== true) fehl(); else pruefeAusstehend(); }, fehl);
}
const sendeSchalter = (name, wert) => sendeRumpf(name, { name, wert });

// Seite wechseln: Ansicht ohne Öffnen-Bewegung neu bauen, die Flächen blenden kurz ein
function wechsleSeite(k) {
  const o = offen;
  if (!o || o.art !== 'schalten' || !o.m || !Number.isInteger(k) || k < 0 || k >= (o.seiten || 1) || k === o.seite) return;
  const T = teile();
  if (!T) return;
  for (const x of o.anims) x.cancel();
  for (const x of o.schleifen) if (x.a) x.a.cancel();
  o.seite = k;
  o.still = true;
  try { baueAnsicht(o, modellFuer('schalten') || o.m, T); } catch (e) { console.error('Detailansicht:', e); }
  endzustand(uebersicht, [{ opacity: 0, transform: 'scale(0.9)' }]);
  o.umkehr.push({ el: uebersicht, frames: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.9)' }] });
  if (stufe !== 'aus') for (const el of o.seitenTeile || []) el.animate([{ opacity: 0 }, { opacity: el.style.opacity === '' ? 1 : Number(el.style.opacity) }], { duration: 240, easing: 'linear' });
}

// Tipp auf eine Fläche („tippe“), auf „−“/„+“ (Solltemperatur, Helligkeit) oder auf einen Seitenpunkt
function schaltTipp(tat, nr) {
  const o = offen;
  if (!o || o.art !== 'schalten' || !o.m) return;
  if (tat === 'seite') { wechsleSeite(nr); return; }
  const f = o.m.flaechen[nr];
  const fl = o.flaechen[nr];
  if (!f || !fl || f.alt) return;
  const jetzt = Date.now();
  const a = ausstehend.get(f.name) || null;
  if (!SM.anzeige(f, a, null, jetzt, hellAusstehend.get(f.name) || null).bedienbar) return; // Zustand unbekannt oder nur lesen: nicht blind schalten
  fehlBis.delete(f.name);
  if ((f.art === 'schalter' || f.art === 'licht') && tat === 'tippe') {
    const an = SM.anzeige(f, a, null, jetzt, hellAusstehend.get(f.name) || null).hell;
    hellAusstehend.delete(f.name);
    ausstehend.set(f.name, { ziel: an ? 0 : 1, seit: jetzt });
    schaltZeige(o);
    if (f.art === 'schalter') sendeSchalter(f.name, an ? 0 : 1);
    else sendeRumpf(f.name, { geraet: f.name, an: !an });
  } else if (f.art === 'taster' && tat === 'tippe') {
    if (!o.still && stufe !== 'aus') fl.blitz.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' });
    sendeSchalter(f.name, 'druck');
    schaltZeige(o);
  } else if (f.art === 'temperatur' && (tat === 'minus' || tat === 'plus')) {
    const n = SM.naechster(f, a, tat === 'plus' ? 1 : -1);
    if (n === null) return;
    ausstehend.set(f.name, { ziel: n, seit: jetzt });
    schaltZeige(o);
    // mehrere Tipps hintereinander: nur der letzte Wert geht hinaus (600 ms nach dem letzten Tipp)
    clearTimeout(tempTimer.get(f.name));
    tempTimer.set(f.name, setTimeout(() => {
      tempTimer.delete(f.name);
      const z = ausstehend.get(f.name);
      if (!z) return;
      z.seit = Date.now();
      sendeSchalter(f.name, z.ziel);
    }, 600));
  } else if (f.art === 'licht' && f.dimmbar && (tat === 'hell-minus' || tat === 'hell-plus')) {
    const hz = hellAusstehend.get(f.name) || null;
    const n = SM.naechsteHelligkeit(f, hz, tat === 'hell-plus' ? 1 : -1);
    if (n === null) return;
    ausstehend.delete(f.name);
    hellAusstehend.set(f.name, { ziel: n, seit: jetzt });
    schaltZeige(o);
    clearTimeout(hellTimer.get(f.name));
    hellTimer.set(f.name, setTimeout(() => {
      hellTimer.delete(f.name);
      const z = hellAusstehend.get(f.name);
      if (!z) return;
      z.seit = Date.now();
      sendeRumpf(f.name, { geraet: f.name, helligkeit: z.ziel }, hellAusstehend);
    }, 600));
  }
}

// ---------- Wetter
// Symbol im Linienstil des Kopfes und in seinen Farben (Sonne/Mond, Wolken, Regen, Schnee, Nebel, Blitz), je Teil eine eigene
// Ebene, damit es sich per transform bewegt
function himmelTeil(ic, IG, l, name, alt) {
  const e = IG / 48;
  const d = lage(h('div', '', ic), 0, 0, IG, IG);
  if (!l) { d.style.opacity = '0'; return null; }
  d.style.transformOrigin = `${(IG / 2 + l[0] * e).toFixed(1)}px ${(IG / 2 + l[1] * e).toFixed(1)}px`;
  const sv = s('svg', { viewBox: '-24 -24 48 48', width: IG, height: IG }, d);
  lage(sv, 0, 0);
  const g = s('g', { transform: `translate(${l[0]} ${l[1]}) scale(${l[2]})`, fill: 'none', 'stroke-width': 2.2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sv);
  const liste = zeichneTeil(g, name, FL);
  if (alt) faerbe(liste, true);
  d.innen = sv;
  return d;
}
function himmel(o, ic, IG, hm, alt) {
  const L = WETTER_LAGE[hm.art] || null;
  if (!L) return;
  const sonne = himmelTeil(ic, IG, L.himmel, hm.tag ? 'sonne' : 'mond', alt);
  const hinten = himmelTeil(ic, IG, L.hinten, 'wolke', alt);
  const fall = L.fall ? himmelTeil(ic, IG, L.vorne, L.fall, alt) : null;
  const vorne = himmelTeil(ic, IG, L.vorne, 'wolke', alt);
  const blitz = L.blitz ? himmelTeil(ic, IG, L.vorne, 'blitz', alt) : null;
  if (L.nebel) himmelTeil(ic, IG, L.nebel, 'nebel', alt);
  // voll: die Sonne dreht langsam, die Wolken ziehen leicht hin und her (wie im Kopf), Regen und Schnee fallen leicht; sonst still
  if (sonne && hm.tag) schleife(o, sonne, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 60000, easing: 'linear' }, 'deko', () => {});
  const zug = (el, px, dauer) => schleife(o, el, [{ transform: 'translateX(0px)' }, { transform: `translateX(${px}px)`, offset: 0.5 }, { transform: 'translateX(0px)' }],
    { duration: dauer, easing: 'ease-in-out' }, 'deko', () => {});
  if (vorne) zug(vorne, 7, 7000);
  if (hinten) zug(hinten, -4, 9000);
  if (blitz) zug(blitz, 7, 7000);
  if (fall) {
    zug(fall, 7, 7000);
    const e = IG / 48;
    schleife(o, fall.innen, [{ transform: 'translateY(0px)', opacity: 1 }, { transform: `translateY(${(3 * e).toFixed(1)}px)`, opacity: 0.35 }],
      { duration: 900, easing: 'linear' }, 'deko', () => {});
  }
}

// Held: das Wetter aus dem Kopf wächst zu einem Ring (Symbol oben, Temperatur in der Mitte), von seiner Lage im Kopf aus;
// der Rand des Rings in der Farbe der aktuellen Temperatur
function heldWetter(o, m, cx, cy, R, kw, hoch = 0) {
  const D = (2 * R * 60) / 54;
  const box = lage(h('div', 'd-held inhalt', ebene), cx - D / 2, cy - D / 2, D, D);
  const sv = s('svg', { viewBox: '-60 -60 120 120', width: D, height: D }, box);
  lage(sv, 0, 0);
  s('circle', { r: 54, fill: FL }, sv);
  const rand = s('circle', { r: 54, fill: 'none', stroke: m.ringFarbe || KNOPF_RAND, 'stroke-width': 5 }, sv);
  const IG = 120;
  const ic = lage(h('div', '', box), D / 2 - IG / 2, D / 2 - IG / 2, IG, IG);
  himmel(o, ic, IG, m.himmel, m.alt);
  // Start: Mitte und Größe des Symbols im Kopf; der Ring ist dann so groß wie das Symbol und noch ohne Rand
  const K = { x: WETTER_SYMBOL.x, y: WETTER_SYMBOL.y };
  const s0 = 30 / R;
  const dauer = 720;
  umkehrbar(o, box, [{ transform: `translate(${(K.x - cx).toFixed(1)}px, ${(K.y - cy).toFixed(1)}px) scale(${s0.toFixed(4)})` },
    { transform: 'translate(0px, 0px) scale(1)' }], { duration: dauer, easing: RAUS });
  // Symbol: am Anfang so groß wie im Kopf, am Ende wie die Symbole der übrigen Ansichten
  const f0 = WETTER_SYMBOL.k / ((IG / 48) * s0);
  umkehrbar(o, ic, [{ transform: `translate(0px, 0px) scale(${f0.toFixed(4)})` }, { transform: `translate(0px, ${(-82 * R / 150 - hoch).toFixed(1)}px) scale(${(0.62 * Math.min(1, R / 120)).toFixed(3)})` }],
    { duration: dauer, easing: RAUS });
  umkehrbar(o, rand, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 300, easing: 'linear' });
  if (kw) o.ausKopf.push(kw.g);
  // beim Schließen: der Held blendet am Ziel aus, das Wetter im Kopf ein
  o.zuletzt.push({ el: box, frames: [{ opacity: 1 }, { opacity: 0 }] });
  for (const e of o.ausKopf) o.zuletzt.push({ el: e, frames: [{ opacity: 0 }, { opacity: 1 }] });
  return { ursprung: K, box };
}

// Lage der Wetter-Ansicht: Himmel in 3D (Rückfall: Ring) links oben, Verlauf (Temperatur, darunter Niederschlag) rechts, die Tage
// über die ganze Breite
const WL = { cx: 196, cy: 232, R: 100 };
// Y: unter der Überschrift (Zeile bis VERLAUF_KOPF) ist Platz für die Marke des höchsten Werts über der Kurve
const WV = { X: 440, Y: 190, W: 782, H: 186, unten: 70 };
const TAGE = { X: 40, B: 1200, Y: 534, MIN: 5 };

// Himmel in 3D (wetter3d.mjs) statt des Rings: mit Verlauf ein breiter Streifen links oben (WEM.FLAECHE.mit), darunter in einer Zeile
// die Temperatur groß und das Wort daneben (zu lang: es bricht um), die Werte darunter an ihren bisherigen Plätzen; ohne Verlauf
// groß in der Mitte (WEM.FLAECHE.ohne), Temperatur und Wort mittig darunter, die Werte wie bisher. Nichts davon liegt über der
// bewegten Szene. Die Szene wächst aus dem Wettersymbol im Kopf (wie bisher der Ring). Rückfall ohne WebGL, ohne bekannte Lage, bis
// die Bilder da sind, bei einem Ladefehler oder bei verlorenem Kontext: der Ring mit Symbol und Temperatur genau wie bisher.
const WE_ZAHL = { mit: { cx: 190, y: 280, gr: 58, breite: 332, wort: 24 }, ohne: { cx: 640, y: 426, gr: 84, breite: 600, wort: 30 } };
const WE_START = 58; // Breite der Szene beim Start (etwa das Symbol im Kopf)
// Grundlinie der Schrift (Outfit) über der Unterkante der Zeile, je Schriftgröße: Zahl (Zeilenhöhe 1) und Wort (Zeilenhöhe 1,1)
const WE_GRUND = { zahl: 0.138, wort: 0.18 };
function wetterSzene(o, m, kw, L, RL, hoch, mit) {
  const art = mit ? 'mit' : 'ohne';
  const F = WEM.FLAECHE[art];
  const box = lage(h('div', 'd-held d-anlage inhalt', ebene), F.x, F.y, F.b, F.h);
  ebene.insertBefore(box, ebene.firstChild); // unter den Zahlen
  const s0 = WE_START / F.b;
  const tx = WETTER_SYMBOL.x - F.x - (F.b * s0) / 2; const ty = WETTER_SYMBOL.y - F.y - (F.h * s0) / 2;
  umkehrbar(o, box, [{ transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s0.toFixed(4)})`, opacity: 0.4 }, { opacity: 1, offset: 0.3 },
    { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }], { duration: 740, easing: RAUS });
  if (kw && !o.ausKopf.includes(kw.g)) o.ausKopf.push(kw.g);
  // beim Schließen: die Szene blendet am Ziel aus, das Wetter im Kopf ein
  o.zuletzt.push({ el: box, frames: [{ opacity: 1 }, { opacity: 0 }] });
  for (const e of o.ausKopf) o.zuletzt.push({ el: e, frames: [{ opacity: 0 }, { opacity: 1 }] });
  // Temperatur mit Wort: unter der Szene in einer Zeile, im Ring wie bisher; eigener Kasten, damit der Rückfall den Block tauschen kann
  const hk = lage(h('div', '', ebene), 0, 0);
  o.reihe.push(hk);
  const haupt = (imRing) => {
    while (hk.firstChild) hk.removeChild(hk.firstChild);
    if (imRing) {
      wert(o, hk, L.cx, L.cy + RL.top - hoch, m.werte.haupt, { gr: RL.gr, ausr: 'mitte', breite: 280, fett: 800, schluessel: 'haupt', passe: 204 * L.R / 150, wortRing: m.wortRing });
      return;
    }
    const Z = WE_ZAHL[art];
    const b = wert(o, hk, Z.cx, Z.y, m.werte.haupt, { gr: Z.gr, ausr: 'mitte', breite: Z.breite, fett: 800, schluessel: 'haupt', passe: 200 * Z.gr / 58 });
    b.classList.add('d-zeile', mit ? 'links' : 'mittig');
    const name = o.felder.haupt.name;
    if (name) { name.style.fontSize = `${Z.wort}px`; name.style.marginBottom = `${(WE_GRUND.zahl * Z.gr - WE_GRUND.wort * Z.wort).toFixed(1)}px`; }
    o.felder.haupt.ohneRing = true;
  };
  haupt(false);
  // Rückfall: der Ring wie bisher (vor der Szene eingefügt); kommt er nach dem Öffnen, steht er ohne Flug
  let ring = null; let ringSchleifen = [];
  const rueckfall = () => {
    if (ring) return;
    const vorher = o.schleifen.length; const still = o.still;
    if (o.bereit) o.still = true;
    try { ring = heldWetter(o, m, L.cx, L.cy, L.R, kw, hoch).box; } finally { o.still = still; }
    ebene.insertBefore(ring, box);
    ringSchleifen = o.schleifen.slice(vorher);
    box.style.visibility = 'hidden';
    haupt(true);
  };
  const rueckfallWeg = () => {
    for (const x of ringSchleifen) if (x.a) { x.a.cancel(); x.a = null; }
    ringSchleifen = [];
    if (ring) { ring.remove(); ring = null; }
    box.style.visibility = '';
    haupt(false);
  };
  let w = null;
  const leer = !m.szene || !WETTER_LAGE[m.szene.art];
  try {
    if (!leer) {
      w = WE3D.erzeuge({
        doc: document, win: window, box, flaeche: F, szene: m.szene,
        stufe: () => stufe, massstab: () => mass.k, standbild: !!o.gefroren,
        rueckfall, rueckfallWeg,
      });
    }
  } catch (e) { console.error('Wetter 3D:', e); w = null; }
  o.we3d = w;
  if (!w) rueckfall();
}

BAU.wetter = (o, m) => {
  const kw = kopfWetter();
  const mit = !!m.verlauf;
  const L = mit ? WL : OHNE;
  const hoch = m.wortRing ? m.wortRing.hoch : 0;
  const RL = mit ? RINGLAGE.wetter : RINGLAGE.wetterGross;
  const n = o.reihe;
  wetterSzene(o, m, kw, L, RL, hoch, mit); // Szene (Rückfall: der Ring) und Temperatur
  const bau = { ursprung: { x: WETTER_SYMBOL.x, y: WETTER_SYMBOL.y } };
  // „Regen heute“ nur mit Wetterdienst
  const JETZT = m.dienst ? ['rh', 'wind', 'taupunkt', 'wolken', 'regen'] : ['rh', 'wind', 'taupunkt', 'wolken'];
  if (mit) {
    // jetzt: zwei Reihen unter dem Ring (Luftfeuchte, Wind, Taupunkt; Bewölkung, Regen heute)
    JETZT.forEach((k, i) => {
      n.push(wert(o, ebene, 40 + (i % 3) * 124, 364 + Math.floor(i / 3) * 76, m.werte[k], { gr: 32, schluessel: k }));
    });
    verlauf(o, m.verlauf, m.verlauf.balken ? WV : { ...WV, H: WV.H + WV.unten, unten: 0 });
    const strich = lage(h('div', 'd-strich', ebene), TAGE.X, TAGE.Y - 18, TAGE.B);
    o.aus.push(strich);
    blendeEin(o, strich, 420, 400);
    // je Tag eine Spalte, mittig: (heute/morgen), Wochentag, Symbol in Farbe, höchste / tiefste, Niederschlag, Sonnenertrag
    const sp = TAGE.B / Math.max(TAGE.MIN, m.tage.length);
    m.tage.forEach((t, i) => {
      const cx = TAGE.X + i * sp + sp / 2;
      const mitte = (el, y, w = sp - 8) => { el.style.lineHeight = '1.25'; return lage(el, cx - w / 2, y, w); };
      if (t.zusatz) n.push(mitte(h('div', 'd-klein d-mittig inhalt', ebene, t.zusatz), TAGE.Y));
      n.push(mitte(h('div', 'd-zeilenname d-mittig inhalt', ebene, t.name), TAGE.Y + 26));
      let y = TAGE.Y + 60;
      if (t.art) {
        const sy = lage(h('div', 'inhalt', ebene), cx - 28, y, 56, 56);
        const ss = lage(s('svg', { viewBox: '-24 -24 48 48', width: 56, height: 56 }, sy), 0, 0);
        const g = s('g', { fill: 'none', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ss);
        wetterSymbol(g, t.art, true, m.alt, '#000');
        n.push(sy);
        y += 64;
      }
      // höchste groß in ihrer Farbe, tiefste kleiner in Blau, auf einer Grundlinie, zusammen mittig
      const paar = lage(h('div', 'd-wert d-mittig inhalt', ebene), cx - sp / 2, y, sp);
      const zmax = h('span', 'd-zahl', paar); zmax.style.fontSize = '36px';
      const zmin = h('span', 'd-zahl', paar); zmin.style.fontSize = '27px'; zmin.style.marginLeft = '12px';
      o.felder[`t${i}.max`] = { zl: zmax, name: null };
      o.felder[`t${i}.min`] = { zl: zmin, name: null };
      fuelleZahl(zmax, t.werte.max); zmax.style.color = t.werte.max.grau ? GRAU : t.farbeMax;
      fuelleZahl(zmin, t.werte.min); zmin.style.color = t.werte.min.grau ? GRAU : t.farbeMin;
      n.push(paar);
      y += 50;
      if (t.regen) {
        const r = mitte(h('div', 'd-klein d-mittig inhalt', ebene, t.regen.text), y);
        r.style.color = t.regen.farbe;
        o.felder[`t${i}.regen`] = { text: r };
        n.push(r);
        y += 30;
      }
      // Sonnenertrag aus evcc in Gelb, soweit vorhanden
      if (t.werte.sonne.zahl !== STRICH) {
        const so = mitte(h('div', 'd-klein d-mittig inhalt', ebene), y);
        const tx = h('span', '', so, `${t.werte.sonne.zahl} kWh`);
        so.style.color = t.sonneFarbe;
        so.style.paddingLeft = '26px';
        n.push(so);
        // kleine Sonne links vor der Zahl (Lage nach der Breite des Textes)
        const ic = lage(s('svg', { viewBox: '-13 -13 26 26', width: 20, height: 20 }, so), Math.max(0, (sp - 8 + 26 - tx.offsetWidth) / 2 - 26), -1);
        const g = s('g', { fill: 'none', stroke: t.sonneFarbe, 'stroke-width': 2.2, 'stroke-linecap': 'round' }, ic);
        s('circle', { r: 4.5 }, g);
        for (let k = 0; k < 8; k++) {
          const w = k * Math.PI / 4;
          s('line', { x1: (7.5 * Math.cos(w)).toFixed(2), y1: (7.5 * Math.sin(w)).toFixed(2), x2: (10.5 * Math.cos(w)).toFixed(2), y2: (10.5 * Math.sin(w)).toFixed(2) }, g);
        }
      }
    });
  } else {
    JETZT.forEach((k, i) => {
      n.push(wert(o, ebene, 640 + (i - (JETZT.length - 1) / 2) * (JETZT.length > 4 ? 230 : 250), 560, m.werte[k], { ausr: 'mitte', breite: 220, schluessel: k }));
    });
  }
  return bau;
};

// ---------- Optimizer: großes Schaubild über die ganze Breite (PV-Fläche, Verbrauch, Ladestände, darunter Netz und Preis),
// Kennzahlen, „Als Nächstes“, Zeile mit Zeit der Berechnung und Strategie. Der Rahmen wächst aus dem kleinen Schaubild der
// Übersicht, die Daten zeichnen sich danach von links nach rechts (Fenster wie beim Verlauf; nur transform und opacity).
const OP = { X: 100, W: 1060, Y: 132, H: 220, NY: 236, NH: 60, PY: 308, PH: 36, GY: 350 };
const NACHT = 'rgba(140,160,230,0.065)';
const VERBRAUCH = '#d6d6d6';
const PREIS = '#9a9a9a';
function optSchaubild(o, v, T) {
  const RAND = 14;
  const HT = OP.GY + 6;
  const BW = OP.W + 2 * RAND; const BH = HT + 2 * RAND;
  const xz = (t) => RAND + (Math.max(0, Math.min(v.hMax, t)) / v.hMax) * OP.W;
  const ym = (kw) => RAND + OP.H - (Math.max(0, Math.min(v.kwMax, kw)) / v.kwMax) * OP.H;
  const yp = (pct) => RAND + OP.H - (Math.max(0, Math.min(100, pct)) / 100) * OP.H;
  const nNull = RAND + OP.NY + OP.NH / 2;
  const nh = (kw) => (Math.max(0, Math.min(v.netzMax, kw)) / v.netzMax) * (OP.NH / 2 - 2);
  const pMin = v.preisMin === null ? 0 : v.preisMin; const pMax = v.preisMax === null ? 1 : Math.max(v.preisMax, pMin + 1);
  const yc = (ct) => RAND + OP.PY + OP.PH - ((ct - pMin) / (pMax - pMin)) * OP.PH;
  // Rahmen: wächst aus dem kleinen Schaubild der Übersicht
  const box = lage(h('div', 'd-held inhalt', ebene), OP.X - RAND, OP.Y - RAND, BW, BH);
  box.style.transformOrigin = '0 0';
  const rs = lage(s('svg', { viewBox: `0 0 ${BW} ${BH}`, width: BW, height: BH }, box), 0, 0);
  for (const [a, b] of v.nacht) s('rect', { x: xz(a).toFixed(1), y: RAND - 6, width: Math.max(0, xz(b) - xz(a)).toFixed(1), height: HT + 6, fill: NACHT }, rs);
  for (const f of [0, 0.5, 1]) s('rect', { x: RAND, y: (RAND + OP.H * f - 1).toFixed(1), width: OP.W, height: 2, fill: '#1a1a1a' }, rs);
  s('rect', { x: RAND, y: nNull - 1, width: OP.W, height: 2, fill: '#2a2a2a' }, rs);
  s('rect', { x: RAND, y: RAND + OP.PY + OP.PH, width: OP.W, height: 2, fill: '#1a1a1a' }, rs);
  for (const mk of v.marken) if (/^[A-Z]/.test(mk[1])) s('rect', { x: (xz(mk[0]) - 1).toFixed(1), y: RAND - 6, width: 2, height: HT + 6, fill: '#262626' }, rs);
  const P = ORT.plan;
  umkehrbar(o, box, [{ transform: `translate(${(P.px - (OP.X - RAND)).toFixed(1)}px, ${(P.py - (OP.Y - RAND)).toFixed(1)}px) scale(${(P.pw / BW).toFixed(4)}, ${(P.ph / BH).toFixed(4)})`, opacity: 0.4 },
    { transform: 'translate(0px, 0px) scale(1, 1)', opacity: 1 }], { duration: 720, easing: RAUS });
  if (T.plan && T.plan.g) o.verbergen.push(T.plan.g);
  // Daten im Fenster, das sich von links nach rechts öffnet
  const fenster = lage(h('div', 'd-fenster', box), 0, 0, BW, BH);
  const innen = lage(h('div', '', fenster), 0, 0, BW, BH);
  const sv = lage(s('svg', { viewBox: `0 0 ${BW} ${BH}`, width: BW, height: BH }, innen), 0, 0);
  // PV als grüne Fläche mit Kante, Verbrauch als feine helle Linie
  const linie = (p, y) => p.map((q, i) => `${i ? 'L' : 'M'}${xz(q[0]).toFixed(1)},${y(q[1]).toFixed(1)}`).join(' ');
  if (v.pv.length > 1) {
    s('path', { d: `${linie(v.pv, ym)} L${xz(v.pv[v.pv.length - 1][0]).toFixed(1)},${RAND + OP.H} L${xz(v.pv[0][0]).toFixed(1)},${RAND + OP.H} Z`, fill: GRUEN, opacity: 0.3 }, sv);
    s('path', { d: linie(v.pv, ym), fill: 'none', stroke: GRUEN, 'stroke-width': 2, 'stroke-linejoin': 'round' }, sv);
  }
  if (v.last.length > 1) s('path', { d: linie(v.last, ym), fill: 'none', stroke: VERBRAUCH, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, sv);
  // Netz: Bezug orange nach unten, Einspeisung grün nach oben (eigene kleine Achse)
  for (const b of v.netz) {
    const x = xz(b.von) + 0.6; const w = Math.max(1, xz(b.bis) - xz(b.von) - 1.2);
    if (b.bezug > 0.05) s('rect', { x: x.toFixed(1), y: nNull + 1, width: w.toFixed(1), height: Math.max(1.5, nh(b.bezug)).toFixed(1), fill: ORANGE }, sv);
    if (b.einspeisung > 0.05) { const hh = Math.max(1.5, nh(b.einspeisung)); s('rect', { x: x.toFixed(1), y: (nNull - 1 - hh).toFixed(1), width: w.toFixed(1), height: hh.toFixed(1), fill: GRUEN }, sv); }
  }
  // Strompreis als dünne Stufenlinie, günstige Zeiten darunter grün (wie in der Übersicht)
  if (v.preis.length) {
    let d = '';
    v.preis.forEach((p, i) => { d += `${i ? 'L' : 'M'}${xz(p[0]).toFixed(1)},${yc(p[2]).toFixed(1)} L${xz(p[1]).toFixed(1)},${yc(p[2]).toFixed(1)} `; });
    s('path', { d, fill: 'none', stroke: PREIS, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, sv);
  }
  for (const [a, b] of v.guenstig) s('rect', { x: xz(a).toFixed(1), y: RAND + OP.GY, width: Math.max(2, xz(b) - xz(a)).toFixed(1), height: 5, rx: 1, fill: GRUEN }, sv);
  // Ladestände: Hausakku weiß, Autos gestrichelt in eigener heller Farbe (rechte Achse in %)
  for (const a of v.autos) s('path', { d: linie(a.punkte, yp), fill: 'none', stroke: a.farbe, 'stroke-width': 2.2, 'stroke-dasharray': '7 6', 'stroke-linejoin': 'round' }, sv);
  if (v.akku.length > 1) s('path', { d: linie(v.akku, yp), fill: 'none', stroke: WEISS, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, sv);
  const START = 600; const DAUER = 1500;
  const ease = `cubic-bezier(${ZEICHNEN.join(',')})`;
  anim(o, fenster, [{ transform: `translateX(${-BW}px)` }, { transform: 'translateX(0px)' }], { duration: DAUER, delay: START, easing: ease });
  anim(o, innen, [{ transform: `translateX(${BW}px)` }, { transform: 'translateX(0px)' }], { duration: DAUER, delay: START, easing: ease });
  // Stift auf der Linie des Hausakkus an der Kante des Fensters (wie beim Verlauf im Speicher)
  if (v.akku.length > 1) {
    const pb = v.akku.map((q) => [OP.X - RAND + xz(q[0]), OP.Y - RAND + yp(q[1])]);
    const yAn = (x) => { for (let i = 1; i < pb.length; i++) if (pb[i][0] >= x) { const a = pb[i - 1]; const b = pb[i]; return a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 1); } return pb[pb.length - 1][1]; };
    const stift = lage(h('div', '', ebene), 0, 0);
    h('div', 'd-hofstift', stift);
    h('div', 'd-stift', stift);
    const kf = [];
    for (let i = 0; i <= 80; i++) {
      const x = Math.max(pb[0][0], Math.min(pb[pb.length - 1][0], OP.X - RAND + (BW * i) / 80));
      kf.push({ transform: `translate(${x.toFixed(1)}px, ${yAn(x).toFixed(1)}px)`, opacity: i === 0 || i >= 76 ? 0 : 1 });
    }
    anim(o, stift, kf, { duration: DAUER, delay: START, easing: ease });
    o.aus.push(stift);
  }
  // Achsen und Namen (außerhalb des Rahmens, blenden nach dem Wachsen ein)
  const achse = (text, x, y, kl = 'd-achse rechts', w = 66) => { const e = lage(h('div', kl, ebene, text), x, y, w); blendeEin(o, e, 520, 360); return e; };
  const kw = (x) => `${String(x).replace('.', ',')} kW`;
  achse(kw(v.kwMax), OP.X - 76, OP.Y - 9); achse(kw(v.kwMax / 2), OP.X - 76, OP.Y + OP.H / 2 - 9); achse('0', OP.X - 76, OP.Y + OP.H - 9);
  achse('100 %', OP.X + OP.W + 10, OP.Y - 9, 'd-achse'); achse('50 %', OP.X + OP.W + 10, OP.Y + OP.H / 2 - 9, 'd-achse'); achse('0 %', OP.X + OP.W + 10, OP.Y + OP.H - 9, 'd-achse');
  achse('Netz', OP.X - 76, OP.Y + OP.NY + OP.NH / 2 - 9);
  achse(`± ${kw(v.netzMax)}`, OP.X + OP.W + 10, OP.Y + OP.NY + OP.NH / 2 - 9, 'd-achse', 90);
  achse('Preis', OP.X - 76, OP.Y + OP.PY + OP.PH / 2 - 9);
  if (v.preisMin !== null) achse(`${Math.round(v.preisMin)}–${Math.round(v.preisMax)} ct`, OP.X + OP.W + 10, OP.Y + OP.PY + OP.PH / 2 - 9, 'd-achse', 110);
  for (const mk of v.marken) {
    const e = lage(h('div', 'd-achse mitte', ebene, mk[1]), OP.X + xz(mk[0]) - RAND, OP.Y + OP.GY + 14);
    if (/^[A-Z]/.test(mk[1])) e.style.color = '#a0a0a0';
    blendeEin(o, e, 520, 360);
  }
  // Name jedes Autos am Ende seiner Linie (nach dem Zeichnen)
  for (const a of v.autos) {
    const q = a.punkte[a.punkte.length - 1];
    const e = lage(h('div', 'd-achse rechts', ebene, a.name), OP.X + OP.W - 160, Math.max(OP.Y - 2, Math.min(OP.Y + OP.H - 40, yp(q[1]) - RAND + OP.Y - 26)), 156);
    e.style.color = a.farbe;
    blendeEin(o, e, START + DAUER - 200, 400);
  }
  // Legende in der Titelzeile, rechtsbündig
  const leg = [[GRUEN, 0.45, 'PV', 10], [VERBRAUCH, 1, 'Verbrauch', 2], [WEISS, 1, 'Akku', 4], [ORANGE, 1, 'Bezug', 10], [GRUEN, 1, 'Einspeisung', 10], [PREIS, 1, 'Preis', 2], [GRUEN, 1, 'günstig', 5]];
  let lx = OP.X + OP.W;
  for (let i = leg.length - 1; i >= 0; i--) {
    const [f, op, t, hh] = leg[i];
    lx -= t.length * 8.4 + 8;
    const e = lage(h('div', 'd-achse', ebene, t), lx, 104);
    e.style.fontSize = '16px';
    const mk = lage(h('div', 'd-farbmarke', ebene), lx - 20, 104 + 9 - hh / 2, 14, hh);
    mk.style.background = f; mk.style.opacity = String(op);
    lx -= 34;
    blendeEin(o, e, 400, 360); blendeEin(o, mk, 400, 360);
  }
}

// Autarkie (Verlauf von evcc): heute groß mit kleinem Ringbogen (wie „Eigenstrom“ im Haus), daneben Monat, Jahr und erwartet laut
// Plan kleiner, darunter „Netz diesen Monat“
function autarkieGruppe(o, m, x, y) {
  const n = o.reihe;
  kleinerRing(o, x + 24, y + 20, m.autarkie.anteil, 900);
  n.push(wert(o, ebene, x + 64, y, m.werte.autarkieHeute, { gr: 40, schluessel: 'autarkieHeute' }));
  n.push(wert(o, ebene, x + 220, y + 8, m.werte.autarkieMonat, { gr: 30, schluessel: 'autarkieMonat' }));
  n.push(wert(o, ebene, x + 300, y + 8, m.werte.autarkieJahr, { gr: 30, schluessel: 'autarkieJahr' }));
  n.push(wert(o, ebene, x + 388, y + 8, m.werte.autarkiePlan, { gr: 30, schluessel: 'autarkiePlan' }));
  const nz = lage(h('div', 'd-klein inhalt', ebene, m.autarkie.netz || ''), x + 220, y + 84);
  o.felder.netzMonat = { text: nz };
  n.push(nz);
}

BAU.optimizer = (o, m, T) => {
  const P = ORT.plan;
  const n = o.reihe;
  if (m.gueltig) {
    const t = lage(h('div', 'd-klein', ebene, `Plan · nächste ${Math.max(1, Math.round(m.schaubild.hMax))} Stunden`), OP.X - 72, 104);
    auf(o, t, 240, 10);
    optSchaubild(o, m.schaubild, T);
    const strich = lage(h('div', 'd-strich', ebene), 40, 520, 1200);
    o.aus.push(strich);
    blendeEin(o, strich, 420, 400);
    // Kennzahlen in einer Reihe, darunter der tiefste Stand des Akkus
    [['pv', 40], ['verbrauch', 236], ['bezug', 432], ['einspeisung', 640]].forEach(([k, x]) => n.push(wert(o, ebene, x, 548, m.werte[k], { gr: 40, schluessel: k })));
    n.push(wert(o, ebene, 40, 652, m.werte.akkuTief, { gr: 40, schluessel: 'akkuTief' }));
    autarkieGruppe(o, m, 292, 652);
    // Als Nächstes: Uhrzeit hell, Satz grau-weiß
    n.push(lage(h('div', 'd-klein inhalt', ebene, m.naechstes.length ? 'Als Nächstes' : 'Als Nächstes: nichts Besonderes'), 880, 548));
    m.naechstes.forEach((x, i) => {
      const z = lage(h('div', 'd-zeilenname inhalt', ebene, x.zeit), 880, 586 + i * 36);
      z.style.fontSize = '21px';
      const st = lage(h('div', 'd-klein inhalt', ebene, x.satz), 978, 586 + i * 36);
      st.style.color = '#cfcfcf'; st.style.fontSize = '21px';
      n.push(z, st);
    });
  } else {
    // ruhige Fassung: „kein Plan“ und der Grund in einem Satz
    const k = lage(h('div', 'd-zeilenname d-mittig inhalt', ebene, 'kein Plan'), 240, 250, 800);
    k.style.fontSize = '44px'; k.style.color = GRAU; k.style.lineHeight = '1.25';
    n.push(k);
    const g = lage(h('div', 'd-klein d-mittig inhalt', ebene, m.grund), 240, 320, 800);
    g.style.lineHeight = '1.3';
    n.push(g);
    autarkieGruppe(o, m, 395, 440);
  }
  const z = lage(h('div', 'd-meldung', ebene, m.zeile), 640, 770, 600);
  z.style.textAlign = 'right';
  o.felder.zeile = { text: z };
  blendeEin(o, z, 700, 400);
  return { ursprung: { x: P.px + P.pw / 2, y: P.py + P.ph / 2 } };
};

// ---------- Räume und Kalender: Zeichnung in detailzusatz.mjs mit den Bausteinen von hier
const HELFER = { ebene, h, s, lage, anim, auf, blendeEin, umkehrbar, wert, RAUS };
for (const art of Z.ARTEN) BAU[art] = (o, m, T) => Z.baue(o, m, T, HELFER);

// ---------- Öffnen, Mitlaufen und Schließen
function kopfzeile(o, titel) {
  const z = h('div', 'd-zurueck', ebene);
  const k = h('div', 'd-knopf', z);
  const sv = s('svg', { viewBox: '0 0 24 24', width: 24, height: 24 }, k);
  s('polyline', { points: '15,4 7,12 15,20', fill: 'none', stroke: WEISS, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sv);
  anim(o, z, [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'translateX(0px)' }], { duration: 420, delay: 160, easing: RAUS });
  o.aus.push(z);
  const t = h('div', 'd-titel', ebene, titel);
  anim(o, t, [{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'translateX(0px)' }], { duration: 420, delay: 230, easing: RAUS });
  o.aus.push(t);
}

// Baut eine Ansicht in die Ebene; still = ohne Bewegung (Stufe aus oder Neubau beim Mitlaufen)
function baueAnsicht(o, m, T) {
  if (o.wp3d) { o.wp3dLage = o.wp3d.lage(); o.wp3d.ende(); o.wp3d = null; } // Neubau: Blickwinkel bleibt
  if (o.wb3d) { o.wb3dLage = o.wb3d.lage(); o.wb3d.ende(); o.wb3d = null; }
  if (o.nz3d) { o.nz3dLage = o.nz3d.lage(); o.nz3d.ende(); o.nz3d = null; }
  if (o.pv3d) { o.pv3dLage = o.pv3d.lage(); o.pv3d.ende(); o.pv3d = null; } // auch beim Wechsel zur Seite „Felder“
  if (o.hs3d) { o.hs3dLage = o.hs3d.lage(); o.hs3d.ende(); o.hs3d = null; }
  if (o.sp3d) { o.sp3dLage = o.sp3d.lage(); o.sp3d.ende(); o.sp3d = null; }
  if (o.we3d) { o.we3d.ende(); o.we3d = null; } // der Himmel hat keinen Blickwinkel
  ebene.textContent = '';
  for (const e of o.ausKopf || []) e.style.opacity = '';
  Object.assign(o, { anims: [], umkehr: [], aus: [], verbergen: [], ausKopf: [], zuletzt: [], reihe: [], spaeter: [], felder: {}, schleifen: [] });
  const bau = BAU[m.art](o, m, T);
  if (!bau) return null;
  kopfzeile(o, m.titel);
  o.reihe.forEach((el, i) => auf(o, el, 300 + i * 55));
  o.spaeter.forEach(([el, d]) => auf(o, el, d, 10));
  // Meldung wie in der Übersicht (z. B. „Anzeige ohne Verbindung“, „Werte werden geholt“)
  Z.kopfAus(o, HELFER); // Tonnen des nächsten Abholtags im Kopf: dort stehen jetzt Zurück-Zeichen und Titel
  const meld = lage(h('div', 'd-meldung', ebene, m.meldung), 40, 770);
  o.felder.meldung = { text: meld };
  o.form = formFuer(m, o);
  for (const e of o.verbergen) e.style.visibility = 'hidden';
  // Teile des Kopfes (Wetter), die zum Held geworden sind: Kinder mit visibility=visible würden ein verstecktes
  // Elternteil durchbrechen, daher über opacity
  for (const e of o.ausKopf) e.style.opacity = '0';
  return bau;
}

function oeffne(art, arg, gefroren) {
  if (offen || !stand || !BAU[art]) return null;
  const T = teile();
  if (!T) return null;
  const m = modellFuer(art, arg);
  if (!m) return null;
  ebene.hidden = false;
  const still = !gefroren && (stufe === 'aus' || PRUEF_STILL);
  const o = { art, arg, gefroren, still, bereit: false, verdeckt: false, zu: false };
  offen = o;
  let bau = null;
  try { bau = baueAnsicht(o, m, T); } catch (e) { console.error('Detailansicht:', e); }
  if (!bau) { aufraeumen(); return null; }
  if (art === 'schalten') {
    o.knopf = schaltKnopf();
    if (o.knopf) o.knopf.setAttribute('stroke', WEISS);
    if (!gefroren) { clearInterval(schaltTakt); schaltTakt = setInterval(pruefeAusstehend, 250); }
  }
  if (art === 'wallbox' && !gefroren && m.punkte.some((p) => p.steuerung)) { clearInterval(schaltTakt); schaltTakt = setInterval(wbPruefe, 250); }
  if (art === 'kalender') {
    o.datum = datumFlaeche();
    if (o.datum) o.datum.setAttribute('fill', DATUM_AN);
  }
  uebersicht.style.transformOrigin = `${bau.ursprung.x.toFixed(0)}px ${bau.ursprung.y.toFixed(0)}px`;
  umkehrbar(o, uebersicht, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0.25, transform: 'scale(0.95)', offset: 0.4 }, { opacity: 0, transform: 'scale(0.9)' }],
    { duration: 520, easing: 'cubic-bezier(.3,.6,.3,1)' });
  if (!gefroren) {
    if (still) { o.bereit = true; o.verdeckt = true; uebersicht.style.visibility = 'hidden'; } else {
      setTimeout(() => { if (offen === o) o.bereit = true; }, 600);
      setTimeout(() => { if (offen === o && !o.zu) { o.verdeckt = true; uebersicht.style.visibility = 'hidden'; } }, 700);
    }
    wecker();
  }
  return o;
}

// Neuer Stand bei offener Ansicht: Texte tauschen; geänderter Aufbau: ohne Bewegung neu bauen
function auffrischen() {
  const o = offen;
  const m = modellFuer(o.art, o.arg);
  if (!m) { schliesse(false); return; }
  if (formFuer(m, o) !== o.form) {
    const T = teile();
    if (!T) return;
    for (const x of o.anims) x.cancel();
    for (const e of o.verbergen) e.style.visibility = '';
    o.still = true;
    try { baueAnsicht(o, m, T); } catch (e) { console.error('Detailansicht:', e); }
    endzustand(uebersicht, [{ opacity: 0, transform: 'scale(0.9)' }]);
    o.umkehr.push({ el: uebersicht, frames: [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(0.9)' }] });
    return;
  }
  if (o.art === 'pv' && o.pvSeite === 'felder') {
    pvAuffrischen(o, m);
    if (o.felder.meldung && o.felder.meldung.text.textContent !== m.meldung) o.felder.meldung.text.textContent = m.meldung;
    return;
  }
  if (o.art === 'wallbox') { o.m = m; wbPruefe(); }
  if (o.art === 'netz' && o.nz3d) o.nz3d.setze(m.szene); // neue Werte: Rotor, Dampf, Leuchten und Lichtstücke
  if (o.art === 'pv' && o.pv3d) o.pv3d.setze(m.szene); // neue Werte: Zellen, Glanz, Lampe und Lichtstücke
  if (o.art === 'haus' && o.hs3d) o.hs3d.setze(m.szene); // neue Werte: Fenster, Lampen und Lichtstücke
  if (o.art === 'speicher' && o.sp3d) o.sp3d.setze(m.szene); // neue Werte: Stärke der Lichtstücke (Stand und Fluss ändern die Form)
  if (o.art === 'wetter' && o.we3d) o.we3d.setze(m.szene); // neue Werte: Bewölkung und Wind (Lage und Tag/Nacht ändern die Form)
  if (o.art === 'schalten') {
    o.m = m;
    pruefeAusstehend();
    if (o.felder.meldung && o.felder.meldung.text.textContent !== m.meldung) o.felder.meldung.text.textContent = m.meldung;
    return;
  }
  const werte = { ...m.werte };
  (m.punkte || []).forEach((p, i) => { for (const k in p.werte) werte[`p${i}.${k}`] = p.werte[k]; });
  (m.teile || []).forEach((t, i) => { werte[`teil${i}`] = t.wert; });
  (m.tage || []).forEach((t, i) => {
    for (const [k, w, f] of [['max', t.werte.max, t.farbeMax], ['min', t.werte.min, t.farbeMin]]) {
      const x = o.felder[`t${i}.${k}`];
      if (x && x.zl) { fuelleZahl(x.zl, w); x.zl.style.color = w.grau ? GRAU : f; }
    }
  });
  for (const k in o.felder) {
    const f = o.felder[k];
    if (f.zl && werte[k]) setzeWert(f, werte[k], (k === 'haupt' || k === 'cop') && !f.ohneRing ? m.wortRing : null);
  }
  if (o.felder.meldung && o.felder.meldung.text.textContent !== m.meldung) o.felder.meldung.text.textContent = m.meldung;
  if (o.felder.zeile && o.felder.zeile.text.textContent !== m.zeile) o.felder.zeile.text.textContent = m.zeile;
  if (o.felder.netzMonat && m.autarkie && o.felder.netzMonat.text.textContent !== (m.autarkie.netz || '')) o.felder.netzMonat.text.textContent = m.autarkie.netz || '';
  if (o.art === 'wp' && o.wpTexte) wpAuffrischen(o, m);
}

function schliesse(gefroren) {
  const o = offen;
  if (!o || o.zu) return [];
  o.zu = true;
  clearTimeout(wTimer);
  if (o.knopf) o.knopf.setAttribute('stroke', KNOPF_RAND);
  if (o.datum) o.datum.setAttribute('fill', FL);
  o.verdeckt = false;
  uebersicht.style.visibility = '';
  if (!gefroren && stufe === 'aus') { aufraeumen(); return []; }
  const zuA = [];
  const a = (el, frames, opt) => { const x = el.animate(frames, { fill: 'both', ...opt }); zuA.push(x); return x; };
  // von der gerade gesetzten Deckkraft aus (gesperrte Tasten, Licht hinter dem Ring), sonst 1
  for (const el of o.aus) a(el, [{ opacity: el.style.opacity === '' ? 1 : Number(el.style.opacity) }, { opacity: 0 }], { duration: 200, easing: 'linear' });
  for (const { el, frames } of o.umkehr) a(el, umdrehen(frames), { duration: 540, delay: 60, easing: WEICH });
  for (const { el, frames } of o.zuletzt) a(el, frames, { duration: 160, delay: 440, easing: 'linear' });
  o.zuAnims = zuA;
  if (!gefroren) Promise.all(zuA.map((x) => x.finished)).then(() => { if (offen === o) aufraeumen(); }, () => {});
  return zuA;
}

function aufraeumen() {
  const o = offen;
  if (!o) return;
  for (const x of o.anims) x.cancel();
  for (const x of o.schleifen) if (x.a) x.a.cancel();
  for (const x of o.zuAnims || []) x.cancel();
  if (o.wp3d) { o.wp3d.ende(); o.wp3d = null; } // 3D: Bildschleife aus, Puffer und Kontext frei
  if (o.wb3d) { o.wb3d.ende(); o.wb3d = null; }
  if (o.nz3d) { o.nz3d.ende(); o.nz3d = null; }
  if (o.pv3d) { o.pv3d.ende(); o.pv3d = null; }
  if (o.hs3d) { o.hs3d.ende(); o.hs3d = null; }
  if (o.sp3d) { o.sp3d.ende(); o.sp3d = null; }
  if (o.we3d) { o.we3d.ende(); o.we3d = null; }
  for (const e of o.verbergen) e.style.visibility = '';
  for (const e of o.ausKopf || []) e.style.opacity = '';
  uebersicht.style.visibility = '';
  uebersicht.style.transformOrigin = '';
  uebersicht.style.transform = '';
  uebersicht.style.opacity = '';
  ebene.textContent = '';
  ebene.hidden = true;
  if (o.knopf) o.knopf.setAttribute('stroke', KNOPF_RAND);
  if (o.datum) o.datum.setAttribute('fill', FL);
  clearInterval(schaltTakt);
  schaltTakt = 0;
  offen = null;
  clearTimeout(wTimer);
}

// Flur-Tablet: nach 60 s ohne Berührung zurück zur Übersicht
function wecker() {
  clearTimeout(wTimer);
  wTimer = setTimeout(() => schliesse(false), LEERLAUF_MS);
}

// ---------- Tippen
const RINGE = { akku: 'speicher', wp: 'wp', pv: 'pv', netz: 'netz', wall: 'wallbox', haus: 'haus' };
function treffer(p) {
  const T = teile();
  if (!T || !stand) return;
  // Wetter im Kopf: Symbol, Temperatur und Wort zusammen, so hoch wie der Kopf
  const f = tippflaeche(kopfWetter());
  if (f && p.x >= f.x0 && p.x <= f.x1 && p.y >= f.y0 && p.y <= f.y1) { oeffne('wetter', null, false); return; }
  // Umschalter „Haus · Stern“ oben links in der Fläche (stern.mjs); Ringe des Sterns bzw. Dinge der Hausansicht (Tippflächen aus teile())
  if (umschalten(p)) return;
  for (const id in T.knoten) {
    const k = T.knoten[id];
    if (imKnoten(k, p) && RINGE[id]) { oeffne(RINGE[id], null, false); return; }
  }
  // ganzer Block „Optimizer“ rechts in der Übersicht (endet bei y 696, die Temperaturzeile beginnt bei 700)
  const P = ORT.plan;
  if (p.x >= P.x0 - 10 && p.x <= P.x1 + 20 && p.y >= P.y0 && p.y <= P.y1) { oeffne('optimizer', null, false); return; }
  // Tonnen im Kopf links oder Datum und Uhrzeit → „Kalender“ (wächst aus dem Angetippten); Temperaturzeile unten rechts → „Räume“
  if (Z.imAbfall(p, stand)) { oeffne('kalender', 'tonnen', false); return; }
  if (Z.imDatum(p, stand)) { oeffne('kalender', 'datum', false); return; }
  if (Z.imRaeume(p, stand)) { oeffne('raeume', null, false); return; }
  const autos = Array.isArray(stand.autos) ? stand.autos : [];
  for (let i = 0; i < ORT.autoY.length; i++) {
    const y = ORT.autoY[i];
    if (p.x >= ORT.autoX - 10 && p.x <= ORT.autoRechts + 20 && p.y >= y - 4 && p.y <= y + ORT.autoH + 4 && autos[i]) {
      oeffne('auto', autos[i].name, false);
      return;
    }
  }
}

let unten = null;
buehne.addEventListener('pointerdown', (e) => {
  // dreht dieser Finger die 3D-Szene der Ansicht „PV“ (deren Hörer an der Ebene kam zuerst dran)? Dann ist er kein Wischen.
  unten = { x: e.clientX, y: e.clientY, dreht: !!(offen && offen.pv3d && offen.pv3d.zieht(e.pointerId)) };
  if (offen) wecker();
});
buehne.addEventListener('pointerup', (e) => {
  if (!unten || festT !== null) return;
  const dx = e.clientX - unten.x;
  const dy = e.clientY - unten.y;
  const d = Math.hypot(dx, dy);
  const dreht = unten.dreht;
  unten = null;
  if (d > 24 * mass.k) {
    // Wischen im Bereich „Schalten“ (waagrecht, mindestens 60 px): nächste bzw. vorige Seite
    if (offen && offen.art === 'schalten' && offen.bereit && !offen.zu && Math.abs(dx) >= 60 * mass.k && Math.abs(dx) > 1.5 * Math.abs(dy)) wechsleSeite(offen.seite + (dx < 0 ? 1 : -1));
    // ebenso in der Ansicht „PV“ mit Feldern: „Felder“ ⇄ „Verlauf“ (nicht, wenn der Finger die 3D-Szene gedreht hat)
    if (offen && offen.art === 'pv' && !dreht && offen.bereit && !offen.zu && Math.abs(dx) >= 60 * mass.k && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      const m = modellFuer('pv');
      const neu = m ? PM.nachbar(m.pvFelder, offen.pvSeite, dx) : null;
      if (neu) wechslePvSeite(neu);
    }
    // ebenso im Kalender: nächster Monat und zurück
    if (offen && offen.art === 'kalender' && offen.bereit && !offen.zu && Math.abs(dx) >= 60 * mass.k && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      const k = Z.kalenderNachbar(offen.kalSeite, dx);
      if (k !== null) wechsleMonat(k);
    }
    return;
  }
  // Knopf „Schalten“ im Kopf (der Kopf nimmt selbst keine Berührung an): öffnet den Bereich, auch aus einer anderen Ansicht
  const p = { x: (e.clientX - mass.x) / mass.k, y: (e.clientY - mass.y) / mass.k };
  if (stand && SM.hatSchalter(stand) && SM.imKnopf(p)) {
    if (offen && (!offen.bereit || offen.zu)) return;
    if (offen && offen.art === 'schalten') { schliesse(false); return; }
    if (offen) aufraeumen();
    oeffne('schalten', null, false);
    return;
  }
  if (offen) {
    if (!offen.bereit || offen.zu) return;
    const ziel = e.target instanceof Element ? e.target : null;
    const tat = (offen.art === 'schalten' || offen.art === 'wallbox' || offen.art === 'pv' || offen.art === 'kalender') && ziel ? ziel.closest('[data-tat]') : null;
    if (tat && offen.art === 'schalten') { schaltTipp(tat.dataset.tat, Number(tat.dataset.nr)); return; }
    if (tat && offen.art === 'kalender') { if (tat.dataset.tat === 'monat') wechsleMonat(Number(tat.dataset.nr)); return; }
    if (tat && offen.art === 'pv') { if (tat.dataset.tat === 'pvseite') wechslePvSeite(tat.dataset.seite); return; }
    if (tat) { wbTipp(tat.dataset.tat, Number(tat.dataset.nr), tat.dataset.modus); return; }
    const zurueck = ziel && ziel.closest('.d-zurueck');
    const inhalt = ziel && ziel.closest('.inhalt');
    if (zurueck || !inhalt) schliesse(false);
    return;
  }
  treffer(p);
});

