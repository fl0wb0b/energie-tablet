// Zusätzliche Detailansichten („Räume“, „Kalender“): Modell aus eigenen reinen Modulen, Zeichnung hier mit den Bausteinen aus
// detail.mjs (H: ebene, h, s, lage, anim, auf, blendeEin, umkehrbar, wert, RAUS). Bewegt wird ausschließlich transform
// und opacity (Web Animations), Text nur über textContent. Öffnen, Mitlaufen, Blättern und Schließen macht detail.mjs.
import * as RM from './raeumemodell.mjs';
import * as AM from './abfallmodell.mjs';
import * as KM from './kalendermodell.mjs';
import { zusatzTeile } from './stern.mjs';
import { KOPF_ABFALL, tonneX } from './abfallkopf.mjs';

const GRAU = '#8e8e8e';
const WEISS = '#fff';
const SPUR = '#3a3a3a';
const FL = '#1c1c1c';

export const ARTEN = ['raeume', 'kalender'];
export const KALENDER_SEITEN = KM.SEITEN;
export const kalenderNachbar = KM.nachbar;

// Modell je Art (null: Ansicht gibt es gerade nicht); Meldung wie in den übrigen Ansichten
export function modell(stand, art) {
  const m = art === 'raeume' ? RM.modell(stand) : art === 'kalender' ? KM.modell(stand) : null;
  if (!m) return null;
  const mel = stand && Array.isArray(stand.meldungen) ? stand.meldungen : [];
  m.meldung = typeof mel[0] === 'string' ? mel[0] : '';
  return m;
}

// Tippen in der Übersicht: Temperaturzeile unten rechts → „Räume“ (nur mit Räumen im Stand)
export const imRaeume = (p, stand) => RM.imTempZeile(p) && RM.modell(stand) !== null;
// Tonnen im Kopf links → „Kalender“ (nur, wenn sie zu sehen sind)
export const imAbfall = (p, stand) => AM.imHinweis(p, stand);
// Datum und Uhrzeit im Kopf → „Kalender“ (immer, sobald der Stand eine Zeit hat; auch ohne Abfallkalender)
export const imDatum = (p, stand) => KM.imDatum(p) && KM.modell(stand) !== null;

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
  if (m.art === 'kalender') return kalender(o, m, H);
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
  const quelle = Z && Z.temp && Z.temp.n === m.raeume.length ? Z.temp : null; // Zeile der Übersicht: dieselben Räume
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
    const von = quelle ? quelle.ort(i) : null;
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


// ---------- Kalender: links das Monatsblatt (wächst aus der Datumsfläche bzw. den Tonnen im Kopf; Wischen blättert zum nächsten
// Monat und zurück), rechts die nächsten Abholungen je Tag. Maße und Farben nach der Probe (kalender.html); kein 3D.
const DUNKEL = '#6e6e6e'; // Wochenende im Kopf des Blatts, Hinweise
const VERGANGEN = '#4a4a4a';
const NAME = '#cfcfcf';
const STRICH = '#222';
const DATUM = { x: 640, y: 42 }; // Mitte der Datumsfläche im Kopf
const KB = { x: 0, y: 90, b: 700, h: 620 }; // Fläche des Blatts (Bühnenmaß)

// Tonne im Linienstil (Einheiten wie im Kopf) an x/y in eine SVG-Gruppe
function tonneSvg(H, eltern, x, y, k, farbe, breite) {
  const g = H.s('g', { transform: `translate(${x} ${y}) scale(${k})`, fill: 'none', stroke: farbe, 'stroke-width': breite,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, eltern);
  for (const d of AM.TONNE) H.s('path', { d }, g);
  return g;
}
// Kleine eigene SVG ohne Text mit einer Tonne, Mitte der Tonne bei cx/cy (in Pixeln des Elternkastens), feste Größe 32 × 34 Einheiten
// mal k (die Tonne reicht von -14 bis 14 und von -14,5 bis 15,5, dazu die halbe Strichbreite)
function tonneKlein(H, eltern, cx, cy, k, farbe, breite) {
  const sv = H.s('svg', { viewBox: '-16 -17 32 34', width: +(32 * k).toFixed(2), height: +(34 * k).toFixed(2) }, eltern);
  H.lage(sv, +(cx - 16 * k).toFixed(2), +(cy - 17 * k).toFixed(2));
  tonneSvg(H, sv, 0, 0, 1, farbe, breite);
  return sv;
}
// Geschriebenes als HTML (am Fire-Tablet verrutschen SVG-Flächen mit Text: Größe 0,85–0,9 und zur Mitte verschoben, 02.12.2026):
// x/y wie beim SVG-Text, y = Grundlinie. Bei Outfit mit Zeilenhöhe 1 liegt die Grundlinie etwa 0,87 Schriftgrößen unter der Oberkante
// (gemessen gegen den früheren SVG-Text, Firefox: pixelgleich mit diesen ganzen Werten).
const GRUND = { 17: 15, 18: 16, 20: 18, 21: 19, 22: 19, 24: 21, 30: 26 };
// ausr: 'links' (x = linke Kante), 'mitte' (x = Mitte, Breite b), 'rechts' (x = rechte Kante, Breite b)
function schrift(H, eltern, x, y, inhalt, fs, farbe, gewicht, ausr, b) {
  const e = H.h('div', 'd-kalt', eltern, inhalt);
  e.style.fontSize = `${fs}px`;
  e.style.color = farbe;
  if (gewicht) e.style.fontWeight = String(gewicht);
  const links = ausr === 'mitte' ? x - b / 2 : ausr === 'rechts' ? x - b : x;
  H.lage(e, +links.toFixed(2), +(y - (GRUND[fs] ?? Math.round(fs * 0.87))).toFixed(2), ausr === 'links' ? undefined : b);
  if (ausr === 'mitte') e.style.textAlign = 'center';
  if (ausr === 'rechts') e.style.textAlign = 'right';
  return e;
}

function kalender(o, m, H) {
  const B = KM.BLATT;
  const L = KM.LISTE;
  if (!Number.isInteger(o.kalSeite)) o.kalSeite = o.arg === 'weiter' ? 1 : 0;
  o.kalSeite = Math.max(0, Math.min(KM.SEITEN - 1, o.kalSeite));
  const b = m.monate[o.kalSeite];
  // Blatt: Titel, Hinweis zum Wischen, Wochentage, Tage; unter dem Blatt „Termine bekannt bis …“. Der Kasten selbst nimmt keine
  // Berührung an (er ist größer als das Blatt): nur das Blatt zählt als Inhalt (Tipp dort schließt nicht), daneben schließt ein Tipp.
  const box = H.lage(H.h('div', 'd-held', H.ebene), KB.x, KB.y, KB.b, KB.h);
  box.style.pointerEvents = 'none';
  // Koordinaten im Kasten: Bühnenmaß minus KB.x/KB.y
  const bx = (x) => x - KB.x;
  const by = (y) => y - KB.y;
  schrift(H, box, bx(B.x), by(B.titelY), b.titel, 30, WEISS, 700, 'links');
  schrift(H, box, bx(B.wischX), by(B.titelY), b.wisch, 18, DUNKEL, 0, 'rechts', 300);
  KM.WOCHE.forEach((w, i) => schrift(H, box, bx(B.spalte0 + i * B.spalte), by(B.wochenY), w, 17, i >= 5 ? DUNKEL : GRAU, 0, 'mitte', B.spalte));
  for (const z of b.zellen) {
    if (z.heute || z.abholung) {
      // Rand 2 px mittig auf der Kante des Rechtecks wie der SVG-Strich: Kasten 1 px größer, Rand nach innen
      const r = H.lage(H.h('div', '', box), bx(z.x - B.zelleB / 2) - 1, by(z.y) - 1, B.zelleB + 2, B.zelleH + 2);
      r.style.boxSizing = 'border-box';
      r.style.borderRadius = '15px';
      if (z.abholung) r.style.background = FL;
      if (z.heute) r.style.border = `2px solid ${WEISS}`;
    }
    schrift(H, box, bx(z.x), by(z.y + B.zahlDy), String(z.d), 22, z.vergangen ? VERGANGEN : WEISS, z.heute || z.abholung ? 700 : 400, 'mitte', B.zelleB);
    z.farben.forEach((f, i) => tonneKlein(H, box, bx(z.x - (B.tonneAbstand * (z.farben.length - 1)) / 2 + i * B.tonneAbstand), by(z.y + B.tonneDy), B.tonneK, f, 2.6));
  }
  if (b.bekannt) schrift(H, box, bx(B.x), by(b.bekanntY), b.bekannt, 18, DUNKEL, 0, 'links');
  // Ursprung: Mitte der Datumsfläche bzw. der Tonnen im Kopf; das Blatt wächst von dort an seinen Platz
  const ursprung = o.arg === 'tonnen' && m.kopfTonnen > 0 ? { x: (tonneX(0) + tonneX(m.kopfTonnen - 1)) / 2, y: KOPF_ABFALL.y } : DATUM;
  const s0 = 0.08;
  H.umkehrbar(o, box, [{ transform: `translate(${(ursprung.x - KB.x - KB.b / 2).toFixed(1)}px, ${(ursprung.y - KB.y - KB.h / 2).toFixed(1)}px) scale(${s0})`, opacity: 0 },
    { opacity: 1, offset: 0.35 }, { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }], { duration: 720, easing: H.RAUS });
  o.kalBlatt = box;
  const oben = B.titelY - 34;
  H.lage(H.h('div', 'inhalt', H.ebene), B.x - 16, oben, B.wischX - B.x + 32, B.zeile0 + (b.zeilen - 1) * B.zeile + B.zelleH + 8 - oben);
  // Tippfläche über dem Hinweis zum Wischen: blättert ebenso
  const wt = H.lage(H.h('div', 'inhalt', H.ebene), B.wischX - 220, B.titelY - 34, 240, 48);
  wt.dataset.tat = 'monat';
  wt.dataset.nr = String(b.wischZiel);
  // rechts: Überschrift, je Abholtag eine Gruppe (Strich, Tag und Datum groß, Abstand rechts, darunter je Art Tonne und Name)
  const r = o.reihe;
  // Überschrift und „keine Termine“ als HTML-Text wie früher in der Ansicht „Abfall“: als SVG-Text in einer eigenen, nur 40 px hohen
  // Fläche erschien die Überschrift am Fire-Tablet (Fully, Android-WebView) nur etwa 0,4-mal so groß (02.12.2026, am PC nicht nachstellbar)
  // (Grundlinie bei Outfit mit Zeilenhöhe 1 etwa 0,87 Schriftgrößen unter der Oberkante: 19 px → 17, 20 px → 18; pixelgleich zum SVG-Text)
  r.push(H.lage(H.h('div', 'd-klein d-kalkopf inhalt', H.ebene, m.ueberschrift), L.x, L.titelY - 17));
  if (m.leer) r.push(H.lage(H.h('div', 'd-klein inhalt', H.ebene, m.leer), L.x, L.titelY + 70 - 18));
  m.liste.forEach((g, i) => {
    const unten = i + 1 < m.liste.length ? m.liste[i + 1].strichY : g.arten[g.arten.length - 1].y + 16;
    // eine Gruppe = ein Element (gestaffeltes Einblenden); darin alles als HTML, Koordinaten relativ zur Gruppe
    const gx = L.x - 20;
    const gy = g.strichY - 2;
    const grp = H.lage(H.h('div', 'inhalt', H.ebene), gx, gy, L.x1 - L.x + 40, unten - g.strichY + 2);
    const strich = H.lage(H.h('div', '', grp), L.x - gx, g.strichY - 1 - gy, L.x1 - L.x, 2);
    strich.style.background = STRICH;
    schrift(H, grp, L.x - gx, g.kopfY - gy, g.datum, 24, WEISS, 700, 'links');
    schrift(H, grp, L.x1 - gx, g.kopfY - gy, g.wann, 21, g.bald ? WEISS : GRAU, 0, 'rechts', 200);
    for (const a of g.arten) {
      tonneKlein(H, grp, L.x + 14 - gx, a.y - gy, 0.72, a.farbe, 2.3);
      schrift(H, grp, L.x + 34 - gx, a.y + 7 - gy, a.art, 20, m.alt ? GRAU : NAME, 0, 'links');
    }
    r.push(grp);
  });
  return { ursprung };
}
