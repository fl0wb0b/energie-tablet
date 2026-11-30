// Hinweis auf den nächsten Abholtermin im Kopf links (in der Übersicht ist dort frei): Tonne im Linienstil in der Farbe
// der Sorte, daneben „morgen Papier“. Heute und morgen hell, spätere Tage grau wie eine Bezeichnung; ohne Termine leer.
// In den Detailansichten blendet detailzusatz.mjs die Gruppe aus (dort stehen Zurück-Zeichen und Titel). Text nur über
// textContent; zu lang für den Platz bis zur Datumsfläche: auf die Breite gestaucht.
import { TONNE } from './abfallmodell.mjs';

const NS = 'http://www.w3.org/2000/svg';
const GRAU = '#8e8e8e';
const WEISS = '#fff';
// Mitte und Maßstab der Tonne, Anfang und größte Breite des Textes (Bühnenmaß; die Datumsfläche beginnt bei 490)
export const KOPF_ABFALL = { x: 44, y: 41, k: 1.05, textX: 70, textY: 50, breite: 400 };

// Größte Breite des Textes: mit dem Symbol „Klingel aus“ (links neben der Datumsfläche) endet er bei x = 420
export const KOPF_ABFALL_MIT_KLINGEL = 350;
export const breiteMax = (mitKlingel) => (mitKlingel ? KOPF_ABFALL_MIT_KLINGEL : KOPF_ABFALL.breite);

const el = (n, a, p) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, a[k]);
  if (p) p.appendChild(e);
  return e;
};

export function aufbau(kopf) {
  const K = KOPF_ABFALL;
  const g = el('g', { display: 'none' }, kopf);
  const sym = el('g', { transform: `translate(${K.x} ${K.y}) scale(${K.k})`, fill: 'none', stroke: WEISS, 'stroke-width': 2.3,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  for (const d of TONNE) el('path', { d }, sym);
  const t = el('text', { x: K.textX, y: K.textY, 'font-size': 21 }, g);
  const wann = el('tspan', { 'font-weight': 700 }, t);
  const art = el('tspan', { 'font-weight': 400 }, t);
  return { g, sym, t, wann, art, h: null, breite: KOPF_ABFALL.breite, mitKlingel: false };
}

// h aus abfallmodell.hinweis() oder null; teil.mitKlingel: das Symbol „Klingel aus“ steht im Kopf (dann weniger Platz)
export function zeichne(teil, h) {
  if (!teil) return;
  const vorher = teil.h;
  const breite = breiteMax(teil.mitKlingel === true);
  const gleichBreit = teil.breite === breite;
  teil.h = h;
  teil.breite = breite;
  teil.g.setAttribute('display', h ? 'inline' : 'none');
  if (!h) return;
  if (vorher && vorher.farbe === h.farbe && vorher.wann === h.wann && vorher.arten === h.arten && vorher.hell === h.hell && gleichBreit) return;
  teil.sym.setAttribute('stroke', h.farbe);
  teil.t.setAttribute('fill', h.hell ? WEISS : GRAU);
  teil.wann.textContent = h.wann;
  teil.art.textContent = ` ${h.arten}`;
  teil.t.removeAttribute('textLength');
  teil.t.removeAttribute('lengthAdjust');
  try {
    if (teil.t.getComputedTextLength() > breite) {
      teil.t.setAttribute('textLength', breite);
      teil.t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
  } catch { /* ohne Messung bleibt er unverändert */ }
}
