// Hausansicht der Übersicht (Zeichnung; Rechnung in hausmodell.mjs): links statt des Sterns das Haus (freigegebene Probe „Variante C“).
// Ruhender Teil: vorgerendertes Grundbild der Fläche je Tag und Nacht (seite/bild/hausansicht), weich übergeblendet. Live gezeichnet:
// die Flüsse (Bahn in der Zustandsfarbe mit weichem Rand, Perlen), der Lüfter der Wärmepumpe (Bild aus dem Streifen), die
// Speichersegmente, die Lampen der MultiPlus und des Speichers, Werte, Namen, feine Linien mit Punkt am Ding und der Umschalter
// „Haus · Stern“.
// SVG statt Canvas 2D: wie die 2D-Übersicht (stern.mjs) werden je Bild nur Attribute vorhandener Elemente gesetzt (setze schreibt nur
// Änderungen), bewegt wird nur über transform und opacity; keine zusätzliche Zeichenfläche (Speicher am Fire-Tablet), kein Filter
// (der Schein sind zwei breite, schwache Ränder), scharf in jedem Maßstab, und Firefox ohne Fenster nimmt Standbilder sicher auf.
// Keine eigene Bildschleife und keine Animationen (also auch nichts, was über „fill“ hängen bleibt): stern.mjs ruft bewege() in den
// Takten der Übersicht (daten.mjs) und jede Bewegung wird je Bild gesetzt.
// Lage aus szene.json: live per XMLHttpRequest, im Standbild synchron. Fehlt sie, ist sie kaputt oder lädt das nötige Grundbild nicht,
// meldet zustand() „fehlt“ (stern.mjs zeigt dann den Stern, ohne Meldung); neuVersuch() lädt beim Aufwachen neu.
import * as H from './hausmodell.mjs';
import * as B from './bewegung.mjs';

const NS = 'http://www.w3.org/2000/svg';
const LADE_MS = 8000;
const { MASS, FARBEN } = H;

const el = (n, a, p) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, a[k]);
  if (p) p.appendChild(e);
  return e;
};
// Schreibt ein Attribut nur, wenn es sich geändert hat (wie stern.mjs)
const setze = (e, n, v) => {
  const c = e.__c || (e.__c = {});
  if (c[n] === v) return;
  c[n] = v;
  e.setAttribute(n, v);
};
const rund = (x) => Math.round(x * 100) / 100;
const text = (e, s) => { if (e.textContent !== s) e.textContent = s; };
const leere = (e) => { while (e.firstChild) e.removeChild(e.firstChild); };
const weg = (name) => H.WEG + H.DATEIEN[name];
const melde = (Z) => { try { if (typeof Z.a.geaendert === 'function') Z.a.geaendert(); } catch { /* die Zeichnung läuft weiter */ } };

// Erzeugt die Hausansicht. a: {grund: <g> ganz unten im SVG der Übersicht, oben: <g> ganz oben (Umschalter), standbild: Szene synchron
// laden, geaendert(): Szene da oder fehlt, Grundbild fehlt}. Gibt den Zustand zurück, mit dem die übrigen Aufrufe arbeiten.
export function erzeuge(a) {
  const Z = { a, versuch: 0, neu: 0, szeneZustand: 'laedt', szene: null, gebaut: false, bilder: {}, bildEl: {}, luefterBild: {}, dinge: {},
    m: null, tag: true, anteil: null, an: false, fuell: [] };
  ladeSzene(Z);
  return Z;
}

function ladeSzene(Z) {
  const nr = ++Z.versuch;
  Z.szeneZustand = 'laedt';
  const fertig = (t) => {
    if (nr !== Z.versuch || Z.szeneZustand !== 'laedt') return;
    let s = null;
    try { s = typeof t === 'string' ? H.pruefeSzene(JSON.parse(t)) : null; } catch { s = null; }
    if (s) {
      Z.szene = s;
      try { baue(Z); Z.szeneZustand = 'da'; } catch { Z.szeneZustand = 'fehlt'; }
    } else Z.szeneZustand = 'fehlt';
    melde(Z);
  };
  try {
    const x = new XMLHttpRequest();
    const sofort = !!Z.a.standbild;
    x.open('GET', weg('szene'), !sofort);
    if (!sofort) {
      x.timeout = LADE_MS;
      x.onload = () => fertig(x.status === 200 ? x.responseText : null);
      x.onerror = () => fertig(null);
      x.ontimeout = () => fertig(null);
      x.onabort = () => fertig(null);
    }
    x.send();
    if (sofort) fertig(x.status === 200 ? x.responseText : null);
  } catch { fertig(null); }
}

// Nach einem Rückfall (beim Aufwachen): Szene bzw. fehlende Grundbilder neu laden
export function neuVersuch(Z) {
  if (!Z) return;
  if (Z.szeneZustand === 'fehlt') { ladeSzene(Z); return; }
  if (!Z.gebaut) return;
  for (const n of ['nacht', 'tag']) {
    if (Z.bilder[n] !== 'fehlt') continue;
    Z.bilder[n] = 'laedt';
    Z.bildEl[n].setAttribute('href', `${weg(n)}?${++Z.neu}`);
  }
}

// 'laedt' (Szene noch nicht da: die Fläche bleibt schwarz), 'da' oder 'fehlt' (Rückfall auf den Stern)
export function zustand(Z) {
  if (!Z || Z.szeneZustand === 'fehlt') return 'fehlt';
  if (Z.szeneZustand !== 'da' || !Z.gebaut) return 'laedt';
  return Z.bilder[Z.tag === false ? 'nacht' : 'tag'] === 'fehlt' ? 'fehlt' : 'da';
}

// Grundbild (Fläche) bzw. Lüfterstreifen; meldet „fehlt“, wenn es nicht lädt
function bild(Z, name, eltern, attr) {
  const e = el('image', { ...attr, preserveAspectRatio: 'none' }, eltern);
  e.addEventListener('error', () => { if (Z.bildEl[name] === e && Z.bilder[name] !== 'fehlt') { Z.bilder[name] = 'fehlt'; melde(Z); } });
  e.addEventListener('load', () => { if (Z.bildEl[name] === e) Z.bilder[name] = 'da'; });
  Z.bildEl[name] = e;
  Z.bilder[name] = 'laedt';
  e.setAttribute('href', weg(name));
  return e;
}

function verlauf(defs, id, stopps) {
  const g = el('radialGradient', { id, cx: 0.5, cy: 0.5, r: 0.5 }, defs);
  for (const [o, c, d] of stopps) el('stop', { offset: o, 'stop-color': c, 'stop-opacity': d }, g);
}
const PERLE = { gibt: 'url(#hausPerleGibt)', nimmt: 'url(#hausPerleNimmt)' };

function baue(Z) {
  const s = Z.szene; const F = s.flaeche; const g = Z.a.grund;
  leere(g);
  if (Z.a.oben) leere(Z.a.oben);
  // Perlen: weißer Kern (Ø 5,5 bei der größten Perle), Hof in der Zustandsfarbe wie die Lichtpunkte der WP-Ansicht; Lampen mit Schein
  const defs = el('defs', {}, g);
  verlauf(defs, 'hausPerleGibt', [[0, '#fff', 1], [0.42, '#fff', 1], [0.55, '#e9ffe2', 0.95], [1, '#69c350', 0]]);
  verlauf(defs, 'hausPerleNimmt', [[0, '#fff', 1], [0.42, '#fff', 1], [0.55, '#ffd9a0', 0.85], [1, '#f5a93b', 0]]);
  verlauf(defs, 'hausLampe', [[0, FARBEN.lampe, 0.85], [0.35, FARBEN.lampe, 0.35], [1, FARBEN.lampe, 0]]);
  // Grundbilder: Nacht unten, Tag darüber (Deckkraft = Anteil des Tags)
  const flaeche = { x: F.x, y: F.y, width: F.b, height: F.h };
  bild(Z, 'nacht', g, flaeche);
  bild(Z, 'tag', g, { ...flaeche, opacity: 0 });
  // Lüfter: Fenster auf den Streifen (zwölf Bilder nebeneinander), verschoben um ein Bild je 10°; Bild 0 = Grundbild (dann verborgen)
  const L = s.luefter;
  Z.luefter = el('svg', { x: L.x, y: L.y, width: L.b, height: L.h, viewBox: `0 0 ${L.b} ${L.h}`, overflow: 'hidden', visibility: 'hidden' }, g);
  Z.luefterDreh = el('g', {}, Z.luefter);
  for (const n of ['nacht', 'tag']) {
    const e = el('image', { x: 0, y: 0, width: L.b * L.bilder, height: L.h, preserveAspectRatio: 'none' }, Z.luefterDreh);
    e.setAttribute('href', weg(`luefter_${n}`));
    Z.luefterBild[n] = e;
  }
  // Speichersegmente (leuchtend bis zum Ladestand) und Lampen (MultiPlus, Speicher)
  const sg = el('g', { fill: FARBEN.segment }, g);
  Z.segmente = s.speicher_segmente.map(() => el('polygon', { points: '', opacity: 0 }, sg));
  const lg = el('g', {}, g);
  Z.lampen = [...s.mp_lampen, s.speicher_lampe].map(([x, y]) => {
    const l = el('g', { opacity: 0 }, lg);
    el('circle', { cx: x, cy: y, r: MASS.lampeSchein, fill: 'url(#hausLampe)' }, l);
    el('circle', { cx: x, cy: y, r: MASS.lampeR, fill: FARBEN.lampe }, l);
    return l;
  });
  // Flüsse: je Ding die sichtbaren Stücke der Bahn (Rand außen, Rand innen, Kern), Farbe am Ding-Teil; Perlen darüber; Etiketten zuoberst
  const bahnen = el('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  const perlen = el('g', {}, g);
  const etiketten = el('g', {}, g);
  for (const id of H.IDS) {
    const sz = s.dinge[id];
    const d = { id, ring: H.DINGE[id], nr: H.NR[id], szene: sz, bahn: H.bahn(s.bahnen[id]), pz: null, z: H.bahnZustand(null), k: id === 'netz' ? MASS.perleNetz : 1 };
    d.bahnG = el('g', { display: 'none' }, bahnen);
    const zuege = H.linien(d.bahn);
    for (const [b, o] of MASS.schein) for (const z of zuege) el('polyline', { points: z, 'stroke-width': b, 'stroke-opacity': o }, d.bahnG);
    for (const z of zuege) el('polyline', { points: z, 'stroke-width': id === 'netz' ? MASS.kernNetz : MASS.kern }, d.bahnG);
    d.perlen = B.PLAETZE.map(() => el('circle', { r: MASS.perleR, opacity: 0 }, perlen));
    d.g = el('g', {}, etiketten);
    const [l0, l1] = sz.linie;
    el('line', { x1: l0[0], y1: l0[1], x2: l1[0], y2: l1[1], stroke: FARBEN.linie, 'stroke-width': MASS.linie }, d.g);
    d.punkt = el('circle', { cx: sz.punkt[0], cy: sz.punkt[1], r: MASS.punktR, fill: FARBEN.punktRuht }, d.g);
    d.texte = el('g', { 'text-anchor': sz.etikett.ausrichtung === 'mitte' ? 'middle' : 'start', stroke: '#000', 'stroke-opacity': MASS.hofDeckkraft,
      'stroke-width': MASS.hof, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }, d.g);
    d.zeilen = {};
    for (const z of sz.etikett.zeilen) {
      const name = z.art === 'name';
      const t = el('text', { x: sz.etikett.x, y: z.grundlinie_y, 'font-size': name ? MASS.name : MASS.wert, 'font-weight': name ? 400 : 700,
        fill: name ? FARBEN.name : FARBEN.wert }, d.texte);
      if (name) t.textContent = sz.name;
      else d.zeilen[z.art] = { t, pfeil: el('tspan', {}, t), rest: el('tspan', {}, t) };
    }
    Z.dinge[id] = d;
  }
  // Umschalter „Haus · Stern“ oben links in der Fläche (Schrift wie der Umschalter der PV-Ansicht, .d-umschalter)
  const U = s.umschalter;
  Z.umG = el('g', { 'text-anchor': 'middle', 'font-size': 21, display: 'none' }, Z.a.oben || g);
  Z.um = {};
  for (const a of H.ANSICHTEN) {
    Z.um[a] = el('text', { x: U[a].mitte_x, y: U[a].grundlinie_y, 'font-weight': 600, fill: FARBEN.inaktiv }, Z.umG);
    Z.um[a].textContent = U[a].text;
  }
  el('text', { x: U.punkt.mitte_x, y: U.punkt.grundlinie_y, fill: FARBEN.inaktiv }, Z.umG).textContent = typeof U.punkt.text === 'string' ? U.punkt.text : '·';
  Z.gebaut = true;
  if (Z.m) zeichne(Z, Z.m);
}

// Sichtbar ja/nein (Grundstellung Haus und nicht im Rückfall); beim Einschalten beginnen Überblenden und Perlen neu
export function zeige(Z, an) {
  if (!Z) return;
  setze(Z.a.grund, 'display', an ? 'inline' : 'none');
  if (an && !Z.an) {
    Z.anteil = null;
    for (const id in Z.dinge) Z.dinge[id].pz = null;
  }
  Z.an = an;
}
// Umschalter: sichtbar (Szene da, kein Rückfall), gewählte Stellung hell
export function umschalter(Z, sichtbar, aktiv) {
  if (!Z || !Z.umG) return;
  setze(Z.umG, 'display', sichtbar ? 'inline' : 'none');
  for (const a of H.ANSICHTEN) setze(Z.um[a], 'fill', a === aktiv ? FARBEN.aktiv : FARBEN.inaktiv);
}
export const umschalterBei = (Z, p) => (Z && Z.szene ? H.umschalterBei(Z.szene.umschalter, p) : null);

function schreibe(d, t) {
  for (const art of ['wert1', 'wert2']) {
    const z = d.zeilen[art];
    if (!z) continue;
    const w = t[art];
    text(z.pfeil, w.pfeil);
    if (w.pfeilFarbe) setze(z.pfeil, 'fill', w.pfeilFarbe);
    text(z.rest, w.rest);
    setze(z.t, 'fill', t.grau ? FARBEN.grau : FARBEN.wert);
  }
}

// Neuer Stand: Zustand je Ding (Farbe der Bahn und des Punkts), Texte, Speichersegmente, Lampen, Tag/Nacht
export function zeichne(Z, m) {
  if (!Z) return;
  Z.m = m;
  Z.tag = H.istTag(m, Z.tag);
  if (!Z.gebaut || !m || !m.ringe) return;
  for (const id of H.IDS) {
    const d = Z.dinge[id];
    const ring = m.ringe[d.ring];
    const z = H.bahnZustand(ring);
    d.z = z;
    setze(d.bahnG, 'display', z.an ? 'inline' : 'none');
    if (z.an) {
      setze(d.bahnG, 'stroke', z.farbe);
      for (const c of d.perlen) setze(c, 'fill', PERLE[z.zustand]);
    }
    setze(d.punkt, 'fill', z.punkt);
    schreibe(d, H.etikettTexte(ring));
  }
  // Speichersegmente nach dem Ladestand (das oberste angefangene anteilig von links)
  const akku = m.ringe.akku || {};
  Z.fuell = H.segmentFuellung(akku.soc);
  Z.segmente.forEach((p, i) => {
    const f = Z.fuell[i];
    setze(p, 'points', f > 0 ? H.segmentViereck(Z.szene.speicher_segmente[i], f).map((q) => `${rund(q[0])},${rund(q[1])}`).join(' ') : '');
  });
  // Lampen: MultiPlus, sobald ein Hausverbrauch da ist (wie die Haus-Ansicht in 3D); Speicher, sobald ein Ladestand da ist (wie die
  // Speicher-Ansicht)
  const mp = !!m.ringe.haus && m.ringe.haus.zustand !== 'fehlt';
  const sp = typeof akku.soc === 'number';
  const n = Z.szene.mp_lampen.length;
  Z.lampen.forEach((l, i) => setze(l, 'opacity', (i < n ? mp : sp) ? 1 : 0));
}

// Gleitende Zahlen (daten.mjs): Texte aus dem Zwischenstand mG, Pfeil und Farbe vom Ziel mZiel
export function zeigeZahlen(Z, mZiel, mG) {
  if (!Z || !Z.gebaut || !mZiel || !mG || !mZiel.ringe || !mG.ringe) return;
  for (const id of H.IDS) {
    const d = Z.dinge[id];
    schreibe(d, H.etikettTexte(mG.ringe[d.ring], mZiel.ringe[d.ring]));
  }
}

// Zustände der Perlen je Ring von außen (nur Film mit Lastfolge, folge.mjs; wie stern.mjs setzePunkte). Der Zustand einer Speiche
// hängt nicht an ihrer Länge, er gilt für die Bahn des Dings genauso.
export function setzePunkte(Z, zustaende) {
  if (!Z || !Z.gebaut) return;
  for (const id of H.IDS) Z.dinge[id].pz = (zustaende && zustaende[H.DINGE[id]]) || null;
}

// Bewegung für die Zeit T und die Stufe (wie die Speichen der Übersicht): Perlen in voll und ruhig, ruhend in „aus“; Lüfter und
// Lauflicht der Segmente nur in voll; Tag/Nacht weich, ohne Bilderschleife sofort. wG: gleitende Leistungen je Ring (stern.mjs).
export function bewege(Z, T, stufe, dt, wG) {
  if (!Z || !Z.gebaut || !Z.m || !Z.an) return;
  const voll = stufe === 'voll';
  const laufen = stufe !== 'aus';
  const w = wG || {};
  // Tag/Nacht: Tagbild (und Tagstreifen des Lüfters) über dem Nachtbild; ganz verdeckte Bilder werden nicht gezeichnet
  Z.anteil = H.ueberblende(Z.anteil, Z.tag, dt, !laufen || Z.anteil === null);
  const a = rund(Z.anteil);
  for (const e of [Z.bildEl.tag, Z.luefterBild.tag]) { setze(e, 'opacity', a); setze(e, 'visibility', a > 0 ? 'visible' : 'hidden'); }
  for (const e of [Z.bildEl.nacht, Z.luefterBild.nacht]) setze(e, 'visibility', a < 1 ? 'visible' : 'hidden');
  // Lüfter der Wärmepumpe
  const L = Z.szene.luefter;
  const i = H.luefterBild(L, w.wp || 0, T, voll);
  setze(Z.luefter, 'visibility', i > 0 ? 'visible' : 'hidden');
  if (i > 0) setze(Z.luefterDreh, 'transform', `translate(${-i * L.b} 0)`);
  // Dinge: Aufbau nach dem Laden wie die Ringe (Deckkraft), Perlen mit der Punktrechnung der Speichen
  for (const id of H.IDS) {
    const d = Z.dinge[id];
    const z = d.z;
    const ww = Math.abs(w[d.ring] || 0);
    const ein = voll ? B.aufbau(T, d.nr) : 1;
    const e = rund(B.sanft(ein));
    setze(d.g, 'opacity', e);
    setze(d.bahnG, 'opacity', e);
    let pt;
    if (laufen) {
      d.pz = B.schritt(d.pz, { T, w: ww, richtung: z.an && ein >= 1 ? z.richtung : 0 });
      pt = B.punkteAus(d.pz, ww, d.bahn.laenge);
    } else {
      d.pz = null;
      pt = z.an && ein >= 1 ? B.punkteStill(ww, d.bahn.laenge, z.richtung) : [];
    }
    const p = H.perlen(d.bahn, pt);
    d.perlen.forEach((c, j) => {
      const q = p[j];
      if (!q || !z.an) { setze(c, 'opacity', 0); return; }
      setze(c, 'transform', `translate(${rund(q.x)} ${rund(q.y)}) scale(${(q.r / MASS.perleR * d.k).toFixed(3)})`);
      setze(c, 'opacity', rund(q.deckkraft));
    });
  }
  // Speichersegmente: Lauflicht bei Fluss nur in voll
  const sp = Z.dinge.speicher.z;
  Z.segmente.forEach((s, k) => setze(s, 'opacity', rund(H.segmentHell(T, Z.fuell, voll ? sp.richtung : 0, k))));
}

// Für die Detailansichten (stern.mjs teile()): je Ring der Ort am Ding (die Ansicht wächst von dort), was beim Öffnen verschwindet
// (der Punkt am Ding) und die Tippflächen (Etikett nach der gemessenen Textbreite, Kreis um den Punkt); ohne Szene null
export function teile(Z) {
  if (!Z || !Z.gebaut) return null;
  const aus = {};
  for (const id of H.IDS) {
    const d = Z.dinge[id];
    let box = null;
    try { box = d.texte.getBBox(); } catch { box = null; }
    aus[d.ring] = { x: d.szene.punkt[0], y: d.szene.punkt[1], g: d.g, ring: [d.punkt], tipp: H.tipp(d.szene, box) };
  }
  return aus;
}
