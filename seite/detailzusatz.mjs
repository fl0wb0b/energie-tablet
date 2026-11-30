// Zusätzliche Detailansichten („Räume“, „Abfall“): Modell aus eigenen reinen Modulen, Zeichnung hier mit den Bausteinen aus
// detail.mjs (H: ebene, h, s, lage, anim, auf, blendeEin, umkehrbar, wert, RAUS). Bewegt wird ausschließlich transform
// und opacity (Web Animations), Text nur über textContent. Öffnen, Mitlaufen und Schließen macht detail.mjs.
import * as RM from './raeumemodell.mjs';
import * as AM from './abfallmodell.mjs';
import { zusatzTeile } from './stern.mjs';
import { KOPF_ABFALL } from './abfallkopf.mjs';

const GRAU = '#8e8e8e';
const WEISS = '#fff';
const SPUR = '#3a3a3a';
const FL = '#1c1c1c';
const RAND = '#262626';

export const ARTEN = ['raeume', 'abfall'];

// Modell je Art (null: Ansicht gibt es gerade nicht); Meldung wie in den übrigen Ansichten
export function modell(stand, art) {
  const m = art === 'raeume' ? RM.modell(stand) : art === 'abfall' ? AM.modell(stand) : null;
  if (!m) return null;
  const mel = stand && Array.isArray(stand.meldungen) ? stand.meldungen : [];
  m.meldung = typeof mel[0] === 'string' ? mel[0] : '';
  return m;
}

// Tippen in der Übersicht: Temperaturzeile unten rechts → „Räume“ (nur mit Räumen im Stand)
export const imRaeume = (p, stand) => RM.imTempZeile(p) && RM.modell(stand) !== null;
// Hinweis auf den Abholtermin im Kopf links → „Abfall“ (nur, wenn er zu sehen ist)
export const imAbfall = (p, stand) => AM.imHinweis(p, stand);

// Jede Ansicht: der Hinweis im Kopf links tritt zurück (dort stehen Zurück-Zeichen und Titel) und kommt beim Schließen wieder
export function kopfAus(o, H) {
  const Z = zusatzTeile();
  const g = Z && Z.abfall;
  if (!g || o.ausKopf.includes(g)) return;
  H.anim(o, g, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'linear' });
  o.ausKopf.push(g);
  o.zuletzt.push({ el: g, frames: [{ opacity: 0 }, { opacity: 1 }] });
}

export function baue(o, m, T, H) {
  if (m.art === 'raeume') return raeume(o, m, H);
  if (m.art === 'abfall') return abfall(o, m, H);
  return null;
}

// ---------- Räume: je Raum eine Spalte; die Temperaturen fliegen aus der Zeile der Übersicht an ihren Platz
function tropfen(H, x, y, d, grau) {
  const box = H.lage(H.h('div', 'inhalt', H.ebene), x, y, d, d);
  const sv = H.s('svg', { viewBox: '-12 -12 24 24', width: d, height: d }, box);
  H.lage(sv, 0, 0);
  H.s('path', { d: 'M0,-9.5 C3.2,-5 6.8,-1.6 6.8,2.6 A6.8,6.8 0 0 1 -6.8,2.6 C-6.8,-1.6 -3.2,-5 0,-9.5 Z', fill: 'none', stroke: grau ? GRAU : WEISS,
    'stroke-width': 1.9, 'stroke-linejoin': 'round' }, sv);
  return box;
}

function raeume(o, m, H) {
  const L = RM.lage(m.raeume.length);
  const Z = zusatzTeile();
  const quelle = Z && Z.temp && Z.temp.n === m.raeume.length + 1 ? Z.temp : null; // Zeile: Außen, dann die Räume
  const n = o.reihe;
  const k = L.k;
  m.raeume.forEach((r, i) => {
    const c = L.zellen[i];
    const y = (versatz) => Math.round(c.y + versatz * k);
    const name = H.lage(H.h('div', 'd-zeilenname inhalt', H.ebene, r.name), c.x, y(22));
    name.style.fontSize = `${Math.max(19, Math.round(26 * k))}px`;
    name.style.color = GRAU;
    name.style.fontWeight = '400';
    n.push(name);
    // Temperatur groß; Held aus der Zeile der Übersicht (gleicher Text, dort 27 px, Mitte x, Grundlinie y)
    const gr = Math.round(108 * k);
    const tb = H.wert(o, H.ebene, c.x - Math.round(5 * k), y(72), r.temp, { gr, fett: 800, schluessel: `r${i}.temp`, passe: c.b });
    const von = quelle ? quelle.ort(i + 1) : null;
    const zl = tb.firstChild;
    const grJetzt = zl ? parseFloat(zl.style.fontSize) || gr : gr;
    if (von && zl) {
      const f = von.gr / grJetzt;
      const breite = zl.offsetWidth || 0;
      const dx = von.x - (breite * f) / 2 - parseFloat(tb.style.left);
      const dy = von.y - 0.78 * von.gr - parseFloat(tb.style.top);
      tb.style.transformOrigin = '0 0';
      H.umkehrbar(o, tb, [{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${f.toFixed(4)})` },
        { transform: 'translate(0px, 0px) scale(1)' }], { duration: 720, delay: i * 40, easing: H.RAUS });
      o.aus.push(tb);
    } else n.push(tb);
    // Luftfeuchte mit Tropfen; fehlt sie: „–“ grau
    const fy = y(270);
    const fgr = Math.round(46 * k);
    const tr = tropfen(H, c.x - Math.round(2 * k), fy + Math.round(5 * k), Math.round(38 * k), r.feuchteGrau);
    n.push(tr);
    n.push(H.wert(o, H.ebene, c.x + Math.round(40 * k), fy, r.feuchte, { gr: fgr, schluessel: `r${i}.feuchte` }));
    // Trend
    n.push(H.wert(o, H.ebene, c.x, y(364), r.trend, { gr: Math.max(21, Math.round(30 * k)), schluessel: `r${i}.trend` }));
    // Komfortband: feine Skala von min bis max, Marke für die Temperatur
    if (r.band) {
      const bw = Math.min(c.b - 8, 260);
      const by = y(492);
      const spur = H.lage(H.h('div', 'd-balken', H.ebene), c.x, by - 1.5, bw, 3);
      spur.style.background = SPUR;
      spur.style.transformOrigin = '0 50%';
      H.anim(o, spur, [{ transform: 'scaleX(0)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: 620, delay: 520 + i * 70, easing: H.RAUS });
      o.aus.push(spur);
      for (const [x, ausr, text] of [[c.x, 'links', r.band.minText], [c.x + bw, 'rechts', r.band.maxText]]) {
        const st = H.lage(H.h('div', 'd-gitter', H.ebene), x - 1, by - 8, 2, 16);
        st.style.background = SPUR;
        H.blendeEin(o, st, 600 + i * 70, 300);
        const t = H.lage(H.h('div', `d-achse${ausr === 'rechts' ? ' rechts' : ''}`, H.ebene, text), ausr === 'rechts' ? x - 80 : x, by + 18, 80);
        H.blendeEin(o, t, 640 + i * 70, 300);
      }
      if (r.band.marke !== null) {
        const D = 16;
        const mk = H.lage(H.h('div', 'd-kappe', H.ebene), c.x + r.band.marke * bw - D / 2, by - D / 2, D, D);
        mk.style.background = r.band.aussen ? RM.MARKE_AUSSEN : r.temp.grau ? GRAU : WEISS;
        H.anim(o, mk, [{ opacity: 0, transform: 'scale(0.2)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 360, delay: 900 + i * 70, easing: H.RAUS });
        o.aus.push(mk);
      }
    }
  });
  // Trennlinien zwischen den Spalten (fein, wie das Gitter der Verläufe)
  for (let s = 1; s < L.spalten; s++) {
    for (let z = 0; z < L.reihen; z++) {
      const x = 40 + s * L.breite;
      const top = 120 + z * 332;
      const li = H.lage(H.h('div', 'd-gitter', H.ebene), x - 1, top, 2, L.reihen === 1 ? 550 : 300);
      H.blendeEin(o, li, 380, 400);
    }
  }
  if (Z && Z.temp) o.verbergen.push(Z.temp.g);
  return { ursprung: { x: 1015, y: 740 } };
}

// ---------- Abfall: die Tonne aus dem Kopf wächst zu einem Ring (nächster Termin groß), rechts die folgenden Termine
function tonne(H, eltern, groesse, farbe, breite = 2.3) {
  const sv = H.s('svg', { viewBox: '-24 -24 48 48', width: groesse, height: groesse }, eltern);
  H.lage(sv, 0, 0);
  const g = H.s('g', { fill: 'none', stroke: farbe, 'stroke-width': breite, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, sv);
  for (const d of AM.TONNE) H.s('path', { d }, g);
  return sv;
}

const ABFALL = { cx: 250, cy: 318, R: 150, X: 572, Y: 156, ZEILE: 94 };
function abfall(o, m, H) {
  const A = ABFALL;
  const n = m.naechster;
  // Held: Ring mit der Tonne in der Farbe der Sorte, aus der Tonne im Kopf
  const D = (2 * A.R * 60) / 54;
  const box = H.lage(H.h('div', 'd-held inhalt', H.ebene), A.cx - D / 2, A.cy - D / 2, D, D);
  const sv = H.s('svg', { viewBox: '-60 -60 120 120', width: D, height: D }, box);
  H.lage(sv, 0, 0);
  H.s('circle', { r: 54, fill: FL }, sv);
  const rand = H.s('circle', { r: 54, fill: 'none', stroke: n.farbe, 'stroke-width': 5, opacity: m.alt ? 0.5 : 1 }, sv);
  const IG = 120;
  const ic = H.lage(H.h('div', '', box), D / 2 - IG / 2, D / 2 - IG / 2, IG, IG);
  tonne(H, ic, IG, n.farbe, 2);
  const K = KOPF_ABFALL;
  const s0 = 16 / A.R;
  H.umkehrbar(o, box, [{ transform: `translate(${(K.x - A.cx).toFixed(1)}px, ${(K.y - A.cy).toFixed(1)}px) scale(${s0.toFixed(4)})` },
    { transform: 'translate(0px, 0px) scale(1)' }], { duration: 720, easing: H.RAUS });
  const f0 = K.k / ((IG / 48) * s0);
  H.umkehrbar(o, ic, [{ transform: `scale(${f0.toFixed(4)})` }, { transform: 'scale(1.45)' }], { duration: 720, easing: H.RAUS });
  H.umkehrbar(o, rand, [{ opacity: 0 }, { opacity: m.alt ? 0.5 : 1 }], { duration: 300, delay: 300, easing: 'linear' });
  o.zuletzt.push({ el: box, frames: [{ opacity: 1 }, { opacity: 0 }] });
  const kopf = zusatzTeile();
  if (kopf && kopf.abfall) {
    o.ausKopf.push(kopf.abfall);
    o.zuletzt.push({ el: kopf.abfall, frames: [{ opacity: 0 }, { opacity: 1 }] });
  }
  // unter dem Ring: wann groß, Bezeichnung, Datum
  const r = o.reihe;
  const grau = m.alt; // der nächste Termin ist der Hauptwert: hell, nur bei altem Kalender grau
  const wann = H.lage(H.h('div', 'd-schaltwert inhalt', H.ebene, n.wann), A.cx - 240, A.cy + A.R + 34, 480);
  wann.style.fontSize = '62px';
  wann.style.lineHeight = '62px';
  wann.style.fontWeight = '800';
  if (grau) wann.style.color = GRAU;
  r.push(wann);
  const art = H.lage(H.h('div', 'd-zeilenname d-mittig inhalt', H.ebene, n.art), A.cx - 240, A.cy + A.R + 114, 480);
  art.style.fontSize = '28px';
  if (m.alt) art.style.color = GRAU;
  r.push(art);
  r.push(H.lage(H.h('div', 'd-klein d-mittig inhalt', H.ebene, n.datum), A.cx - 240, A.cy + A.R + 156, 480));
  // rechts: die folgenden Termine
  r.push(H.lage(H.h('div', 'd-klein inhalt', H.ebene, m.ueberschrift), A.X, 104));
  if (!m.liste.length) r.push(H.lage(H.h('div', 'd-klein inhalt', H.ebene, 'keine weiteren Termine im Kalender'), A.X, A.Y + 20));
  m.liste.forEach((e, i) => {
    const y = A.Y + i * A.ZEILE;
    if (i > 0) { const st = H.lage(H.h('div', 'd-strich', H.ebene), A.X, y - 18, 1240 - A.X); H.blendeEin(o, st, 420, 400); }
    const ring = H.lage(H.h('div', 'd-kappe inhalt', H.ebene), A.X, y + 2, 56, 56);
    ring.style.background = FL;
    ring.style.border = `3px solid ${RAND}`;
    const ic2 = H.lage(H.h('div', '', ring), 3, 3, 44, 44);
    tonne(H, ic2, 44, m.alt ? GRAU : e.farbe, 2.2);
    r.push(ring);
    const t = H.lage(H.h('div', 'd-zeilenname inhalt', H.ebene, e.art), A.X + 80, y + 6);
    if (m.alt) t.style.color = GRAU;
    r.push(t);
    r.push(H.lage(H.h('div', 'd-klein inhalt', H.ebene, e.datum), A.X + 80, y + 38));
    const w = H.lage(H.h('div', 'd-zeilenname inhalt', H.ebene, e.wann), 1240 - 300, y + 18, 300);
    w.style.textAlign = 'right';
    w.style.fontSize = '26px';
    if (m.alt || !e.bald) { w.style.color = GRAU; w.style.fontWeight = '400'; }
    r.push(w);
  });
  return { ursprung: { x: K.x, y: K.y } };
}
