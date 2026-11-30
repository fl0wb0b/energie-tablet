// Lastfolge für Filme mit fester Zeit (nur mit Vorlagen): statt eines Stands eine Folge von Ständen mit Zeitpunkten.
// Reine Rechenfunktionen ohne DOM und ohne Zustand zwischen zwei Bildern; jedes Bild ist ein eigener Seitenaufruf.
// Form: {art: 'folge', T0, dauer, basis: Stand, staende: [{ab, ringe, autos?}, …]}; ab in s ab Filmbeginn (T = T0 + t).
import { GLEIT_S } from './bewegung.mjs';

const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);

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
