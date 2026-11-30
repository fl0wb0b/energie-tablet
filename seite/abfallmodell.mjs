// Abfallkalender: reine Funktionen ohne DOM. Stand (abfall: {termine: [{art, tag, in_tagen, sorte}], alt}) → Hinweis im
// Kopf (links) und Modell der Ansicht „Abfall“. Gezeichnet in abfallkopf.mjs (Kopf) und detailzusatz.mjs (Ansicht).

export const FARBEN = { rest: '#8e8e8e', bio: '#9a6a3a', gelb: '#e8c53a', papier: '#4a90d9', sonst: '#ffffff' };
const TAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TAG = /^(\d{4})-(\d{2})-(\d{2})$/;
export const ARTEN_MAX = 28; // länger: erste Art und „+n“
export const LISTE_MAX = 6; // weitere Termine in der Ansicht
// Tippfläche des Hinweises im Kopf (Bühnenmaß): linker Teil des Kopfes bis vor die Datumsfläche, so hoch wie der Kopf
export const TIPP = { x0: 0, x1: 480, y0: 0, y1: 86 };

// Tonne im Linienstil (48er-Feld um 0/0): Deckel mit Griff, Körper, zwei Rippen
export const TONNE = [
  'M-14,-10.5 L14,-10.5',
  'M-5,-10.5 L-5,-14.5 L5,-14.5 L5,-10.5',
  'M-11.5,-6.5 L-9.5,15.5 L9.5,15.5 L11.5,-6.5 Z',
  'M-4.2,-1.5 L-3.8,10.5',
  'M4.2,-1.5 L3.8,10.5',
];

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// Gültige Termine aus dem Stand (in der Reihenfolge des Stands)
function termineAus(a) {
  if (!istObjekt(a) || !Array.isArray(a.termine)) return [];
  return a.termine.filter((x) => istObjekt(x) && typeof x.art === 'string' && x.art !== '' && typeof x.tag === 'string' && TAG.test(x.tag)
    && Number.isInteger(x.in_tagen) && x.in_tagen >= 0)
    .map((x) => ({ art: x.art, tag: x.tag, in_tagen: x.in_tagen, sorte: Object.prototype.hasOwnProperty.call(FARBEN, x.sorte) ? x.sorte : 'sonst' }));
}

// „Do 03.12.“
export function datumText(tag) {
  const m = TAG.exec(String(tag));
  if (!m) return '';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${TAG_KURZ[d.getDay()]} ${m[3]}.${m[2]}.`;
}
export const wochentag = (tag) => datumText(tag).split(' ')[0];

// „heute“, „morgen“, „in 4 Tagen“
export const wannText = (n) => (n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`);

// Hinweis im Kopf: nächster Termin („heute Restabfall“, „morgen Papier“, sonst „Do Bioabfall“); mehrere Arten am selben
// Tag mit „ + “ (zu lang: erste Art und „+n“). Heute und morgen hell, später grau; ohne Termine null.
export function hinweis(a) {
  const t = termineAus(a);
  if (!t.length) return null;
  const erster = t[0];
  const arten = t.filter((x) => x.tag === erster.tag).map((x) => x.art);
  let text = arten.join(' + ');
  if (arten.length > 1 && text.length > ARTEN_MAX) text = `${arten[0]} +${arten.length - 1}`;
  const wann = erster.in_tagen === 0 ? 'heute' : erster.in_tagen === 1 ? 'morgen' : wochentag(erster.tag);
  return { farbe: FARBEN[erster.sorte], wann, arten: text, hell: erster.in_tagen <= 1 && a.alt !== true };
}

export const imHinweis = (p, stand) => !!p && p.x >= TIPP.x0 && p.x <= TIPP.x1 && p.y >= TIPP.y0 && p.y <= TIPP.y1
  && hinweis(stand && stand.abfall) !== null;

// Modell der Ansicht „Abfall“: der nächste Termin groß, die folgenden als Liste; ohne Termine null
export function modell(stand) {
  const a = stand && stand.abfall;
  const t = termineAus(a);
  if (!t.length) return null;
  const alt = a.alt === true;
  const eintrag = (x) => ({ art: x.art, sorte: x.sorte, farbe: FARBEN[x.sorte], datum: datumText(x.tag), wann: wannText(x.in_tagen), bald: x.in_tagen <= 1 });
  const form = JSON.stringify({ a: 'abfall', t: t.slice(0, LISTE_MAX + 1).map((x) => [x.art, x.tag, x.in_tagen, x.sorte]), alt });
  return {
    art: 'abfall',
    titel: 'Abfall',
    naechster: eintrag(t[0]),
    liste: t.slice(1, LISTE_MAX + 1).map(eintrag),
    alt,
    ueberschrift: alt ? 'Nächste Abholungen · Kalender nicht aktuell' : 'Nächste Abholungen',
    werte: {},
    form,
  };
}
