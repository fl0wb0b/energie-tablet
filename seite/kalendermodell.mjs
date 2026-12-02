// Kalender (öffnet sich über Datum und Uhrzeit im Kopf und über die Tonnen links im Kopf): reine Funktionen ohne DOM. Aus dem
// Stand (t, abfall) das Monatsblatt des laufenden und des nächsten Monats (Mo–So, heute umrandet, vergangene Tage grau,
// Abholtage mit ihren Tonnen) und rechts die nächsten Abholungen je Tag. Erfunden wird nichts: reicht der Kalender des
// Entsorgers nicht bis zum Ende des angezeigten Monats, steht unter dem Blatt, bis wann Termine bekannt sind.
// Maße nach der freigegebenen Probe (tablet_arbeit/kalender/kalender.html); gezeichnet in detailzusatz.mjs.
import { FARBEN, GRAU, HELL_TAGE, termineAus, datumText, wannText, hinweis } from './abfallmodell.mjs';

export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const WOCHE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const SEITEN = 2; // laufender und nächster Monat
// Tippfläche der Datumsfläche im Kopf (Datum und Uhrzeit, Fläche x 490–790; Bühnenmaß), so hoch wie der Kopf
export const TIPP_DATUM = { x0: 490, x1: 790, y0: 0, y1: 86 };
// Monatsblatt: Titel (links, Grundlinie), Hinweis zum Wischen (rechtsbündig), Wochentage (Grundlinie), Mitte der ersten
// Spalte und Spaltenabstand, Zelle (Breite, Höhe, Oberkante der ersten Zeile, Zeilenabstand), Zahl und Tonnen in der Zelle
// (Abstand von der Oberkante), Tonnen je Zelle (höchstens), Abstand und Maßstab; Zeile „Termine bekannt bis“ unter dem Blatt
export const BLATT = {
  x: 40, titelY: 130, wischX: 660, wochenY: 172, spalte0: 84, spalte: 88, zelleB: 80, zelleH: 66, zeile0: 194, zeile: 74,
  zahlDy: 27, tonneDy: 50, tonnenMax: 3, tonneAbstand: 24, tonneK: 0.62, bekanntDy: 44,
};
// Liste rechts: linke und rechte Kante, Überschrift (Grundlinie), erster Strich; je Gruppe ab ihrem Strich: Grundlinie des
// Tages, Mitte der ersten Art, Abstand der Arten, Abstand des nächsten Strichs unter der letzten Art; unterste Kante
export const LISTE = { x: 760, x1: 1190, titelY: 130, strich0: 160, kopfDy: 40, art0Dy: 70, artDy: 30, endeDy: 24, unten: 752 };

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const zwei = (n) => String(n).padStart(2, '0');
const tagText = (j, m, d) => `${j}-${zwei(m + 1)}-${zwei(d)}`; // m: 0 = Januar
const wochentag = (j, m, d) => (new Date(j, m, d).getDay() + 6) % 7; // 0 = Montag
const tageImMonat = (j, m) => new Date(j, m + 1, 0).getDate();

// Heute in der Ortszeit des Tablets aus stand.t (ms), wie das Datum im Kopf; ungültig → null
export function heuteAus(t) {
  if (typeof t !== 'number' || !Number.isFinite(t)) return null;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  return { j: d.getFullYear(), m: d.getMonth(), d: d.getDate(), tag: tagText(d.getFullYear(), d.getMonth(), d.getDate()) };
}

// Monat k nach dem von heute (k = 0: laufender Monat)
export function monat(heute, k) {
  const m = heute.m + k;
  return { j: heute.j + Math.floor(m / 12), m: ((m % 12) + 12) % 12 };
}

// Abholtage: Tag → Arten [{art, farbe}] in der Reihenfolge des Stands (alter Kalender: Tonnen grau)
export function abholtage(termine, alt) {
  const tage = new Map();
  for (const x of termine) {
    if (!tage.has(x.tag)) tage.set(x.tag, []);
    tage.get(x.tag).push({ art: x.art, farbe: alt ? GRAU : FARBEN[x.sorte] });
  }
  return tage;
}

// Monatsblatt für Jahr j, Monat m: Zellen je Tag mit Lage (Mitte x, Oberkante y), heute, vergangen, Wochenende und den Farben
// der Tonnen (höchstens BLATT.tonnenMax); zeilen: Zahl der Wochenzeilen. bekannt: Text unter dem Blatt, wenn die bekannten
// Termine vor dem Monatsende aufhören (bekanntBis = letzter bekannter Abholtag), sonst null.
export function blatt(j, m, heuteTag, tage, bekanntBis) {
  const B = BLATT;
  const erster = wochentag(j, m, 1);
  const n = tageImMonat(j, m);
  const zeilen = Math.ceil((erster + n) / 7);
  const zellen = [];
  for (let d = 1; d <= n; d++) {
    const i = erster + d - 1;
    const spalte = i % 7;
    const zeile = Math.floor(i / 7);
    const tag = tagText(j, m, d);
    const arten = tage.get(tag) || [];
    zellen.push({ d, tag, spalte, zeile, x: B.spalte0 + spalte * B.spalte, y: B.zeile0 + zeile * B.zeile, heute: tag === heuteTag,
      vergangen: tag < heuteTag, wochenende: spalte >= 5, abholung: arten.length > 0, farben: arten.slice(0, B.tonnenMax).map((a) => a.farbe) });
  }
  const letzter = tagText(j, m, n);
  return { j, m, titel: `${MONATE[m]} ${j}`, erster, zeilen, zellen,
    bekannt: bekanntBis && bekanntBis < letzter ? `Termine bekannt bis ${datumText(bekanntBis)}` : null,
    bekanntY: B.zeile0 + (zeilen - 1) * B.zeile + B.zelleH + B.bekanntDy };
}

// Nächste Abholungen je Tag (nach Tag geordnet): Datum („Fr 04.12.“), Abstand („übermorgen“), bald (hell), Arten mit Farbe
export function gruppen(termine, alt) {
  const tage = abholtage(termine, alt);
  const erst = new Map();
  for (const x of termine) if (!erst.has(x.tag)) erst.set(x.tag, x.in_tagen);
  return [...tage.keys()].sort().map((tag) => ({ tag, datum: datumText(tag), wann: wannText(erst.get(tag)), bald: !alt && erst.get(tag) <= HELL_TAGE,
    arten: tage.get(tag) }));
}

// Lage der Gruppen rechts: so viele, wie bis zur unteren Kante passen (eine Gruppe nur ganz; passt schon die erste nicht,
// dann deren erste Arten). Je Gruppe: Strich darüber (y), Grundlinie des Tages, Mitte jeder Art.
export function listeLage(gs) {
  const L = LISTE;
  const aus = [];
  let y = L.strich0;
  for (const g of gs) {
    const hoehe = (k) => L.art0Dy + (k - 1) * L.artDy + L.endeDy;
    let k = g.arten.length;
    if (y + hoehe(k) > L.unten) {
      if (aus.length) break;
      k = Math.max(1, Math.floor((L.unten - y - L.art0Dy - L.endeDy) / L.artDy) + 1);
    }
    aus.push({ ...g, arten: g.arten.slice(0, k).map((a, i) => ({ ...a, y: y + L.art0Dy + i * L.artDy })), strichY: y, kopfY: y + L.kopfDy });
    y += hoehe(k);
    if (k < g.arten.length) break;
  }
  return { gruppen: aus, endeY: y };
}

// Modell der Ansicht „Kalender“; ohne gültige Zeit im Stand null. Ohne Abfallkalender oder ohne Termine: Monatsblatt ohne
// Abholtage, rechts „keine Termine bekannt“. kopfTonnen: Zahl der Tonnen im Kopf (Ursprung beim Öffnen über die Tonnen).
export function modell(stand) {
  const s = istObjekt(stand) ? stand : {};
  const heute = heuteAus(s.t);
  if (!heute) return null;
  const a = s.abfall;
  const alt = istObjekt(a) && a.alt === true;
  const termine = termineAus(a);
  const tage = abholtage(termine, alt);
  const bekanntBis = termine.length ? termine.map((x) => x.tag).sort().pop() : null;
  const monate = [];
  for (let k = 0; k < SEITEN; k++) {
    const { j, m } = monat(heute, k);
    monate.push(blatt(j, m, heute.tag, tage, bekanntBis));
  }
  monate.forEach((b, k) => { b.wisch = k + 1 < SEITEN ? `wischen: ${MONATE[monate[k + 1].m]} ›` : `‹ ${MONATE[monate[k - 1].m]}`; b.wischZiel = k + 1 < SEITEN ? k + 1 : k - 1; });
  const h = hinweis(a);
  return {
    art: 'kalender',
    titel: 'Kalender',
    heute: heute.tag,
    monate,
    liste: listeLage(gruppen(termine, alt)).gruppen,
    alt,
    ueberschrift: alt ? 'Nächste Abholungen · Kalender nicht aktuell' : 'Nächste Abholungen',
    leer: termine.length ? null : 'keine Termine bekannt',
    kopfTonnen: h ? h.farben.length : 0,
    werte: {},
    form: JSON.stringify(['kalender', heute.tag, alt, termine.map((x) => [x.art, x.tag, x.in_tagen, x.sorte])]),
  };
}

// Wischen: nach links (dx < 0) der nächste Monat, nach rechts zurück; am Rand nichts (null)
export function nachbar(seite, dx) {
  const k = (Number.isInteger(seite) ? seite : 0) + (dx < 0 ? 1 : -1);
  return k >= 0 && k < SEITEN ? k : null;
}

export const imDatum = (p) => !!p && p.x >= TIPP_DATUM.x0 && p.x <= TIPP_DATUM.x1 && p.y >= TIPP_DATUM.y0 && p.y <= TIPP_DATUM.y1;
