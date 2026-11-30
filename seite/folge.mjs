// Lastfolge für Filme mit fester Zeit (nur mit Vorlagen): statt eines Stands eine Folge von Ständen mit Zeitpunkten.
// Reine Rechenfunktionen ohne DOM und ohne Zustand zwischen zwei Bildern; jedes Bild ist ein eigener Seitenaufruf.
// Form: {art: 'folge', T0, dauer, basis: Stand, staende: [{ab, ringe, autos?}, …]}; ab in s ab Filmbeginn (T = T0 + t).
import { GLEIT_S, gleite, schritt } from './bewegung.mjs';
import { baue } from './modell.mjs';

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const grenz = (x, a, b) => Math.max(a, Math.min(b, x));

export const istFolge = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && x.art === 'folge'
  && istZahl(x.T0) && Array.isArray(x.staende) && x.staende.length > 0;

// Stand i der Folge: die Basis mit den Angaben des Eintrags (ohne ab)
function stand(folge, i) {
  const { ab, ...rest } = folge.staende[i];
  return { ...folge.basis, ...rest };
}

// Zur Filmzeit t: T (Zeit seit dem Laden), der geltende Stand (ziel), sein Vorgänger (von, null beim ersten) und der
// Anteil des Gleitens 0…1 (wie in daten.mjs: GLEIT_S lang vom Vorgänger zum neuen Stand)
export function folgeZurZeit(folge, t) {
  let i = 0;
  for (let k = 1; k < folge.staende.length; k++) if (folge.staende[k].ab <= t) i = k;
  const anteil = i === 0 ? 1 : Math.min(1, Math.max(0, (t - folge.staende[i].ab) / GLEIT_S));
  return { T: folge.T0 + t, ziel: stand(folge, i), von: i === 0 ? null : stand(folge, i - 1), anteil };
}

// Punkte auf den Speichen zur Filmzeit t: Zustand je Speiche (wie stern.mjs ihn am Tablet Bild für Bild fortschreibt),
// hergeleitet durch Aufsummieren in festen Schritten SCHRITT_S ab dem ersten Stand. Eingaben wie in stern.mjs:
// w = Betrag der gleitenden Leistung, Richtung des geltenden Stands (0, wenn der Ring ruht).
export const SCHRITT_S = 1 / 60;
const IDS = ['pv', 'akku', 'netz', 'wp', 'wall', 'haus'];
const misch = (v, n, a) => (typeof v === 'number' && typeof n === 'number' ? gleite(v, n, a) : n);

export function folgePunkte(folge, t) {
  const tafel = folge.staende.map((_, i) => {
    const ringe = baue(stand(folge, i)).ringe;
    return Object.fromEntries(IDS.map((id) => {
      const r = ringe[id];
      const an = r.zustand === 'gibt' || r.zustand === 'nimmt';
      return [id, { w: r.w, richtung: an ? r.richtung : 0 }];
    }));
  });
  const eingabe = (tt, id) => {
    let i = 0;
    for (let k = 1; k < folge.staende.length; k++) if (folge.staende[k].ab <= tt) i = k;
    const n = tafel[i][id];
    const a = i === 0 ? 1 : grenz((tt - folge.staende[i].ab) / GLEIT_S, 0, 1);
    const w = i === 0 ? n.w : misch(tafel[i - 1][id].w, n.w, a);
    return { T: folge.T0 + tt, w: Math.abs(w || 0), richtung: n.richtung };
  };
  const t0 = Math.min(folge.staende[0].ab, t);
  const schritte = Math.ceil((t - t0) / SCHRITT_S - 1e-9);
  const aus = {};
  for (const id of IDS) {
    let z = schritt(null, eingabe(t0, id));
    for (let k = 1; k <= schritte; k++) z = schritt(z, eingabe(Math.min(t, t0 + k * SCHRITT_S), id));
    aus[id] = z;
  }
  return aus;
}
