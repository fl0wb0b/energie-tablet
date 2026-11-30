// Türklingel: Überlagerung über jeder Ansicht nach dem freigegebenen Entwurf (tablet_arbeit/klingel/entwurf_klingel.html): Kamerabild 4 : 3
// groß links, rechts „Haustür“ und „klingelt HH:MM“, unten der Schließen-Knopf mit ablaufendem Ring und „noch N s“.
// Video: eigenes <video> (stumm, playsinline) mit MediaSource; die Daten kommen über den einen WebSocket-Weg /klingel/ws des Dienstes
// (go2rtc selbst ist nicht erreichbar). Kommt in 4 s kein Bild: ruhiger Hinweis „kein Bild“. Kein eigener Dauer-Zeitgeber: takt() ruft
// daten.mjs im vorhandenen 1-s-Abruf auf. Ein- und Ausblenden nur über transform/opacity, Text nur über textContent.
// In Standbildern (feste Zeit) steht statt des Videos ein festes, neutrales Musterbild aus den Vorlagen.
import * as K from './klingelmodell.mjs';

const NS = 'http://www.w3.org/2000/svg';
const MUSTER = '/vorlage/klingel_muster.svg';
const EIN = { duration: 260, easing: 'ease-out' };
const buehne = document.getElementById('buehne');

let el = null; // Teile der Überlagerung
let lage = null; // {seit, bis, dauer, endeLokal, startLokal, bildDa, standbild, versuche, letzterVersuch}
let geschlossenSeit = null; // dieses Klingeln hat der Nutzer schon geschlossen (Tipp oder Zeit abgelaufen)
let ws = null;
let ms = null;
let sb = null;
let warte = [];
let wsZu = false; // Verbindung vor dem ersten Bild geschlossen oder fehlgeschlagen
const jetztMs = () => performance.now();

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

function baue() {
  const w = h('div', '', buehne);
  w.id = 'klingel';
  w.hidden = true;
  h('div', 'k-schleier', w);
  const rahmen = h('div', 'k-bild', w);
  const hinweis = h('div', 'k-hinweis', rahmen, 'kein Bild');
  h('div', 'k-ort', w, 'Haustür');
  const zeit = h('div', 'k-zeit', w);
  zeit.append(document.createTextNode('klingelt '));
  const uhr = h('b', '', zeit, '');
  const rest = h('div', 'k-rest', w, '');
  const zu = h('div', 'k-zu', w);
  const ring = s('svg', { class: 'ring', viewBox: '0 0 140 140', width: 140, height: 140 }, zu);
  s('circle', { cx: 70, cy: 70, r: K.RING_R, fill: 'none', stroke: '#262626', 'stroke-width': 3 }, ring);
  const lauf = s('circle', { cx: 70, cy: 70, r: K.RING_R, fill: 'none', stroke: '#ffffff', 'stroke-width': 3, 'stroke-linecap': 'round', transform: 'rotate(-90 70 70)' }, ring);
  const knopf = h('div', 'k-knopf', zu);
  const x = s('svg', { viewBox: '0 0 32 32', width: 32, height: 32 }, knopf);
  for (const [a, b, c, d] of [[7, 7, 25, 25], [25, 7, 7, 25]]) s('line', { x1: a, y1: b, x2: c, y2: d, stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' }, x);
  // Berührungen bleiben in der Überlagerung (die Übersicht und die Detailansicht darunter reagieren nicht); Schließen nur über den Knopf
  for (const t of ['pointerdown', 'pointerup', 'click']) w.addEventListener(t, (e) => e.stopPropagation());
  zu.addEventListener('pointerup', () => schliesse(true));
  el = { w, rahmen, hinweis, uhr, rest, lauf, video: null, bild: null, aus: null };
}

function zeigeRest() {
  if (!el || !lage) return;
  const restMs = lage.endeLokal - jetztMs();
  el.rest.textContent = K.restText(K.restS(restMs));
  el.lauf.setAttribute('stroke-dasharray', K.ringStrich(restMs, lage.dauer));
}

function hinweis(an) {
  if (!el) return;
  const neu = an ? '1' : '0';
  if (el.hinweis.style.opacity === neu || (!an && el.hinweis.style.opacity === '')) return;
  el.hinweis.style.opacity = neu;
  if (an && lage && !lage.standbild) el.hinweis.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' });
}

// ---------- Video über MediaSource und den einen WebSocket-Weg
function stoppeVideo() {
  if (ws) { try { ws.onmessage = ws.onclose = ws.onerror = ws.onopen = null; ws.close(); } catch { /* ignorieren */ } }
  ws = null; sb = null; warte = []; wsZu = false;
  if (el && el.video) {
    try { el.video.pause(); el.video.removeAttribute('src'); el.video.load(); } catch { /* ignorieren */ }
    el.video.remove();
    el.video = null;
  }
  if (ms) { try { if (ms.readyState === 'open') ms.endOfStream(); } catch { /* ignorieren */ } }
  ms = null;
}

function anhaengen() {
  if (!sb || sb.updating || !warte.length) return;
  const d = warte.shift();
  try { sb.appendBuffer(d); } catch { warte = []; }
}

function starteVideo() {
  if (typeof window.MediaSource !== 'function' || typeof WebSocket !== 'function') return; // dann bleibt es beim Hinweis „kein Bild“
  if (lage) { lage.versuche += 1; lage.letzterVersuch = jetztMs(); }
  const v = h('video', 'k-video', null);
  v.muted = true; v.defaultMuted = true; v.autoplay = true; v.playsInline = true;
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('disablepictureinpicture', '');
  el.rahmen.insertBefore(v, el.hinweis);
  el.video = v;
  const bild = () => { if (lage && v.currentTime > 0 && v.readyState >= 2) { lage.bildDa = true; hinweis(false); } };
  v.addEventListener('timeupdate', bild);
  v.addEventListener('playing', bild);
  ms = new MediaSource();
  const meinMs = ms;
  v.src = URL.createObjectURL(meinMs);
  let quelleOffen = false;
  let wsOffen = false;
  const anbieten = () => {
    if (quelleOffen && wsOffen && ws) ws.send(JSON.stringify({ type: 'mse', value: K.codecs((t) => MediaSource.isTypeSupported(t)) }));
  };
  meinMs.addEventListener('sourceopen', () => { try { URL.revokeObjectURL(v.src); } catch { /* ignorieren */ } quelleOffen = true; anbieten(); }, { once: true });
  ws = new WebSocket(`ws://${location.host}/klingel/ws`);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => { wsOffen = true; anbieten(); };
  ws.onclose = ws.onerror = () => { if (meinMs === ms && !(lage && lage.bildDa)) wsZu = true; };
  ws.onmessage = (e) => {
    if (meinMs !== ms) return;
    if (typeof e.data === 'string') {
      const typ = K.mseTyp(e.data);
      if (!typ || sb) return;
      try {
        sb = meinMs.addSourceBuffer(typ);
        sb.mode = 'segments';
        sb.addEventListener('updateend', () => {
          anhaengen();
          // am Live-Rand bleiben und alten Puffer abgeben
          try {
            const b = v.buffered;
            if (b.length) {
              const neu = K.aufholen(b.end(b.length - 1), v.currentTime);
              if (neu !== null) v.currentTime = neu;
              if (!sb.updating && v.currentTime - b.start(0) > 20) sb.remove(b.start(0), v.currentTime - 10);
            }
          } catch { /* ignorieren */ }
        });
      } catch { sb = null; }
      return;
    }
    if (!sb) return;
    warte.push(e.data);
    if (warte.length > 60) warte.shift(); // Tablet kommt nicht nach: ältestes Stück fällt weg
    anhaengen();
    if (v.paused) { const p = v.play(); if (p && typeof p.catch === 'function') p.catch(() => {}); }
  };
}

// ---------- Öffnen und Schließen
function oeffne(k, jetzt, standbild) {
  if (!el) baue();
  stoppeVideo();
  if (el.bild) { el.bild.remove(); el.bild = null; }
  const dauer = k.bis - k.seit;
  lage = { seit: k.seit, bis: k.bis, dauer, endeLokal: jetztMs() + (k.bis - jetzt), startLokal: jetztMs(), bildDa: false, standbild, versuche: 0, letzterVersuch: 0 };
  el.uhr.textContent = K.uhrzeit(k.seit);
  hinweis(false);
  if (standbild) {
    if (k.video) { const b = h('img', 'k-muster', null); b.alt = ''; b.src = MUSTER; el.rahmen.insertBefore(b, el.hinweis); el.bild = b; lage.bildDa = true; } else hinweis(true);
  } else if (k.video) starteVideo();
  else hinweis(true);
  zeigeRest();
  if (el.aus) { el.aus.cancel(); el.aus = null; }
  el.w.hidden = false;
  if (!standbild) {
    el.w.animate([{ opacity: 0 }, { opacity: 1 }], EIN);
    el.rahmen.animate([{ transform: 'scale(0.985)' }, { transform: 'scale(1)' }], EIN);
  }
}

function schliesse(gesehen) {
  if (gesehen && lage) geschlossenSeit = lage.seit;
  stoppeVideo();
  lage = null;
  if (!el || el.w.hidden) return;
  const a = el.w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
  el.aus = a;
  a.onfinish = () => { if (el.aus === a) { el.w.hidden = true; a.cancel(); el.aus = null; } };
}

// Neuer Stand der Klingel (aus stand.detail.klingel mit stand.t oder aus /api/klingel mit jetzt). standbild: feste Zeit, Beispielbild statt Video.
export function setze(roh, jetzt, standbild = false) {
  const k = K.lese(roh);
  if (!k) { if (lage) schliesse(false); return; }
  if (lage) {
    if (k.seit !== lage.seit && K.sollOeffnen(k, jetzt, geschlossenSeit)) oeffne(k, jetzt, standbild); // neues Klingeln
    else if (lage.seit === k.seit && k.bis !== null && !lage.standbild) { lage.endeLokal = jetztMs() + (k.bis - jetzt); }
    return;
  }
  if (K.sollOeffnen(k, jetzt, geschlossenSeit)) oeffne(k, jetzt, standbild);
}

// Jede Sekunde aus dem vorhandenen Abruf: Restzeit, Ring, „kein Bild“ nach 4 s, Ende nach dauer_s
export function takt() {
  if (!lage || lage.standbild) return;
  if (lage.endeLokal - jetztMs() <= 0) { schliesse(true); return; }
  zeigeRest();
  if (!lage.bildDa && jetztMs() - lage.startLokal >= K.KEIN_BILD_MS) hinweis(true);
  if (el && el.video && K.nochmal(lage.versuche, jetztMs() - lage.letzterVersuch, lage.bildDa, !wsZu)) { stoppeVideo(); starteVideo(); }
}

// Bildschirm aus / Aufwachen: ohne Bewegung zu, die Verbindung endet; ein noch laufendes Klingeln öffnet der nächste Stand wieder
export function zu() { if (lage) schliesse(false); }
export const offen = () => !!lage;
