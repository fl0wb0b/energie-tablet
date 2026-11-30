// Türklingel: reine Rechenfunktionen ohne DOM (gezeichnet in klingel.mjs). Zeiten in ms; jetzt ist die Zeit des Dienstes (stand.t bzw.
// /api/klingel jetzt), damit eine falsch gehende Uhr am Tablet nichts verschiebt.

export const KEIN_BILD_MS = 4000; // so lange ohne Bild, dann der ruhige Hinweis „kein Bild“
export const VERSUCHE_MAX = 3; // Verbindungsversuche je Klingeln (der erste eingerechnet)
export const NEU_VERSUCH_MS = 1500; // frühestens so lange nach dem vorigen Versuch
export const RING_R = 66;
export const RING_U = 2 * Math.PI * RING_R;
// Video-Codecs, die die Seite go2rtc anbietet (H.264 der Klingel; kein Ton, die Seite spielt stumm)
export const CODECS = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'avc1.42E01E', 'avc1.4D401F'];

const zahl = (x) => typeof x === 'number' && Number.isFinite(x);

// Form prüfen: {seit, bis, video} mit seit/bis als Zahl oder null; sonst null (Klingel nicht eingetragen)
export function lese(k) {
  if (!k || typeof k !== 'object') return null;
  const seit = zahl(k.seit) ? k.seit : null;
  const bis = zahl(k.bis) && seit !== null && k.bis > seit ? k.bis : null;
  return { seit, bis: seit === null ? null : bis, video: k.video === true };
}

// Läuft gerade ein Klingel-Fenster?
export const aktiv = (k, jetzt) => !!k && k.seit !== null && k.bis !== null && zahl(jetzt) && jetzt >= k.seit - 2000 && jetzt < k.bis;

// Soll die Überlagerung aufgehen? Nur bei laufendem Fenster und wenn dieses Klingeln nicht schon geschlossen wurde
export const sollOeffnen = (k, jetzt, geschlossenSeit) => aktiv(k, jetzt) && k.seit !== geschlossenSeit;

// Restzeit in ganzen Sekunden (aufgerundet, nie unter 0)
export const restS = (restMs) => Math.max(0, Math.ceil((zahl(restMs) ? restMs : 0) / 1000));

export const restText = (s) => `noch ${s} s`;

// Ablaufender Ring: stroke-dasharray für den Anteil rest/dauer
export function ringStrich(restMs, dauerMs) {
  const a = dauerMs > 0 ? Math.max(0, Math.min(1, restMs / dauerMs)) : 0;
  return `${(RING_U * a).toFixed(2)} ${RING_U.toFixed(2)}`;
}

// „HH:MM“ der Ortszeit
export function uhrzeit(ms) {
  if (!zahl(ms)) return '–';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Angebot an go2rtc: Liste der Codecs, die MediaSource abspielen kann (wie der Abspieler von go2rtc: durch Komma getrennt)
export function codecs(kann) {
  return CODECS.filter((c) => { try { return !!kann(`video/mp4; codecs="${c}"`); } catch { return false; } }).join(',');
}

// Antwort von go2rtc auf {type: "mse"}: {type: "mse", value: "video/mp4; codecs=…"} → Typ für addSourceBuffer, sonst null
export function mseTyp(text) {
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  if (!o || o.type !== 'mse' || typeof o.value !== 'string' || o.value.length > 200 || !/^video\/mp4; ?codecs="[A-Za-z0-9.,]+"$/.test(o.value)) return null;
  return o.value;
}

// Aufholen zum Live-Rand: neue Abspielzeit, wenn das Video mehr als 1,5 s hinter dem Ende des Puffers liegt, sonst null
export function aufholen(ende, jetzt) {
  return zahl(ende) && zahl(jetzt) && ende - jetzt > 1.5 ? Math.max(0, ende - 0.3) : null;
}

// Video neu verbinden? Nur wenn noch kein Bild da war, die Verbindung nicht mehr steht (geschlossen oder Fehler), weniger als VERSUCHE_MAX
// Versuche gemacht sind und der vorige mindestens NEU_VERSUCH_MS her ist.
export const nochmal = (versuche, seitLetztemMs, bildDa, verbunden) =>
  zahl(versuche) && zahl(seitLetztemMs) && !bildDa && !verbunden && versuche < VERSUCHE_MAX && seitLetztemMs >= NEU_VERSUCH_MS;

// Aufwachen (Bildschirm an): eine Überlagerung schließen? Nur wenn sie schon länger als ZU_ALT_MS offen ist (die Verbindung kann über ein
// Schlafen hinweg tot sein); eine frisch geöffnete (Klingeln hat den Bildschirm eben geweckt) bleibt offen und läuft weiter.
export const ZU_ALT_MS = 3000;
export const zuBeimAufwachen = (offenSeitMs) => zahl(offenSeitMs) && offenSeitMs > ZU_ALT_MS;

// Abspieler: liegt die Abspielzeit mehr als 0,05 s vor dem Anfang des Puffers, dorthin springen (neue Zeit), sonst null
export const startSprung = (start, jetzt) => (zahl(start) && zahl(jetzt) && start - jetzt > 0.05 ? start : null);

// Diagnose (?diagnose): Zeilen der Zeitenliste. d = {verzug (ms), auf, ws, mse, daten, puffer, bild (Zeitpunkte in ms), versuche};
// alle „+“-Zeiten ab dem Öffnen (auf), eine Nachkommastelle, Komma; fehlende Angaben als „–“
export function diagnoseZeilen(d) {
  const sek = (ms) => (Math.max(0, ms) / 1000).toFixed(1).replace('.', ',');
  const ab = (t) => (zahl(t) && zahl(d.auf) ? `+${sek(t - d.auf)}` : '–');
  return [
    `erfahren nach ${zahl(d.verzug) ? `${sek(d.verzug)} s` : '–'}`,
    `offen ${ab(d.auf)} · ws ${ab(d.ws)}`,
    `mse ${ab(d.mse)} · Daten ${ab(d.daten)}`,
    `Puffer ${ab(d.puffer)} · Bild ${ab(d.bild)}`,
    `Versuche ${zahl(d.versuche) ? d.versuche : 0}`,
  ];
}
