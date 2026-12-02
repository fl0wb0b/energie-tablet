// Hinweis auf den nächsten Abholtag im Kopf links (in der Übersicht ist dort frei): die Tonnen dieses Tages im Linienstil in
// der Farbe ihrer Sorte nebeneinander, dahinter der Tag („heute“, „morgen“, sonst Wochentag kurz), kein Artname. Bis zwei
// Tage vor der Abholung leuchten die Tonnen leicht und der Tag ist weiß, sonst gedämpft und grau; alter Kalender: alles grau.
// Der Schein sind zwei breite, schwache Striche unter jeder Tonne (kein Filter). Ohne Termine leer. In den Detailansichten
// blendet detailzusatz.mjs die Gruppe aus (dort stehen Zurück-Zeichen und Titel). Text nur über textContent.
import { TONNE, TONNEN_MAX } from './abfallmodell.mjs';

const NS = 'http://www.w3.org/2000/svg';
const GRAU = '#8e8e8e';
const WEISS = '#fff';
// Mitte und Maßstab der ersten Tonne, Abstand der Tonnen, Abstand des Tages hinter der letzten Tonne, Grundlinie und Schrift
// (Bühnenmaß; rechts davon das Symbol „Klingel aus“ ab x 434, die Datumsfläche ab x 490)
export const KOPF_ABFALL = { x: 44, y: 41, k: 1.05, abstand: 34, textAbstand: 26, textY: 50, schrift: 22 };
// Schein: Breite und Deckkraft der beiden Striche unter der Tonne (Einheiten der Tonne); gedämpfte Tonnen: Deckkraft
export const SCHEIN = [{ breite: 11, deckkraft: 0.07 }, { breite: 7.4, deckkraft: 0.13 }, { breite: 4.4, deckkraft: 0.3 }];
export const GEDAEMPFT = 0.8;

// Mitte der Tonne i und Anfang des Tages bei n Tonnen
export const tonneX = (i) => KOPF_ABFALL.x + i * KOPF_ABFALL.abstand;
export const textX = (n) => tonneX(Math.max(1, n) - 1) + KOPF_ABFALL.textAbstand;

const el = (n, a, p) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, a[k]);
  if (p) p.appendChild(e);
  return e;
};
const tonnenPfade = (g) => { for (const d of TONNE) el('path', { d }, g); };

export function aufbau(kopf) {
  const K = KOPF_ABFALL;
  const g = el('g', { display: 'none' }, kopf);
  const tonnen = [];
  for (let i = 0; i < TONNEN_MAX; i++) {
    const t = el('g', { display: 'none', transform: `translate(${tonneX(i)} ${K.y}) scale(${K.k})`, fill: 'none', stroke: WEISS,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
    // Deckkraft je Strich-Gruppe: Überschneidungen der Pfade werden nicht doppelt hell
    const schein = SCHEIN.map((s) => { const x = el('g', { 'stroke-width': s.breite, opacity: s.deckkraft }, t); tonnenPfade(x); return x; });
    tonnenPfade(el('g', { 'stroke-width': 2.3 }, t));
    tonnen.push({ g: t, schein });
  }
  const t = el('text', { x: textX(1), y: K.textY, 'font-size': K.schrift, 'font-weight': 700, fill: WEISS }, g);
  return { g, tonnen, t, h: null };
}

const gleich = (a, b) => !!a && !!b && a.wann === b.wann && a.stufe === b.stufe && a.farben.length === b.farben.length
  && a.farben.every((f, i) => f === b.farben[i]);

// h aus abfallmodell.hinweis() oder null
export function zeichne(teil, h) {
  if (!teil) return;
  const vorher = teil.h;
  teil.h = h;
  teil.g.setAttribute('display', h ? 'inline' : 'none');
  if (!h || gleich(vorher, h)) return;
  const hell = h.stufe === 'hell';
  const n = Math.min(h.farben.length, teil.tonnen.length);
  teil.tonnen.forEach((x, i) => {
    x.g.setAttribute('display', i < n ? 'inline' : 'none');
    if (i >= n) return;
    x.g.setAttribute('stroke', h.farben[i]);
    x.g.setAttribute('opacity', h.stufe === 'gedaempft' ? String(GEDAEMPFT) : '1');
    for (const s of x.schein) s.setAttribute('display', hell ? 'inline' : 'none');
  });
  teil.t.setAttribute('x', String(textX(n)));
  teil.t.setAttribute('fill', hell ? WEISS : GRAU);
  teil.t.textContent = h.wann;
}
