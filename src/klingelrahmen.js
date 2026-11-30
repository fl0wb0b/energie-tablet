'use strict';
// Riegel für die Richtung Videodienst → Tablet: liest die WebSocket-Rahmen (RFC 6455, vom Server unmaskiert) und lässt nur durch, was die
// Seite braucht – Binärdaten (und deren Fortsetzungen) als Strom, genau eine Textnachricht {"type":"mse","value":"video/mp4; codecs=\"…\""}
// und leere Steuerrahmen. Jeder andere Text (etwa eine Fehlermeldung, deren Wortlaut eine Adresse mit Zugang enthalten könnte), jeder
// Grundtext eines Close-Rahmens und jede Nutzlast von Ping/Pong bleibt hier hängen. Alles Unklare beendet die Verbindung (schluss).
// Reine Logik: kein Netz, keine Module.
//
//   erstelle({weiter(buf) → boolean|undefined, schluss()}) → {schreibe(buf) → boolean}
//
// schreibe bekommt beliebig zerstückelte Bytes; weiter bekommt, was zum Tablet darf (false = Rückstau, wird von schreibe zurückgegeben);
// schluss kommt genau einmal, danach wird alles verworfen.

const TEXT_MAX = 512; // längste angenommene Textnachricht (Nutzlast)
const VALUE_MAX = 200; // längster Codec-Text
const LAENGE_MAX = 2 ** 31; // längste angenommene 64-Bit-Länge
const CODEC = /^video\/mp4; ?codecs="[A-Za-z0-9.,]+"$/;
const CLOSE = Buffer.from([0x88, 0x00]);
const PING = Buffer.from([0x89, 0x00]);
const PONG = Buffer.from([0x8a, 0x00]);

// Ist die Textnachricht genau {type:"mse", value:<Codec-Text>}? → der geprüfte Codec-Text, sonst null
function textGut(nutz) {
  let o;
  try { o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(nutz)); } catch { return null; }
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  const k = Object.keys(o);
  return k.length === 2 && k.includes('type') && k.includes('value') && o.type === 'mse'
    && typeof o.value === 'string' && o.value.length <= VALUE_MAX && CODEC.test(o.value) ? o.value : null;
}

// Die mse-Nachricht wird nie in ihren Originalbytes weitergegeben, sondern aus dem geprüften Codec-Text neu gebaut (ein Textrahmen mit FIN):
// was beim Tablet ankommt, besteht so nur aus dem festen Gerüst und Zeichen aus [A-Za-z0-9.,] – auch bei doppelten Schlüsseln im Original.
function mseRahmen(value) {
  const nutz = Buffer.from(JSON.stringify({ type: 'mse', value }), 'utf8');
  const k = nutz.length < 126 ? Buffer.from([0x81, nutz.length]) : Buffer.from([0x81, 126, nutz.length >> 8, nutz.length & 0xff]);
  return Buffer.concat([k, nutz]);
}

function erstelle({ weiter, schluss }) {
  let aus = false; // nach schluss wird alles verworfen
  let rueck = true;
  let kopf = Buffer.alloc(0); // bisher gelesene Bytes des Rahmenkopfs
  let rest = 0; // noch zu lesende Nutzlast des aktuellen Rahmens
  let modus = 'kopf'; // 'kopf' | 'durch' | 'text' | 'weg'
  let binaer = false; // innerhalb einer Binärnachricht (ohne FIN gestartet)
  let sammel = [];
  let textKopf = null;

  const ende = () => {
    if (aus) return;
    aus = true;
    sammel = []; textKopf = null;
    try { schluss(); } catch { /* ignorieren */ }
  };
  const gib = (b) => { if (!aus && b.length && weiter(b) === false) rueck = false; };

  // Kopf vollständig: prüfen und den Modus für die Nutzlast bestimmen
  function rahmenKopf(b, kopfLen, n) {
    const fin = (b[0] & 0x80) !== 0;
    const op = b[0] & 0x0f;
    if ((b[0] & 0x70) !== 0 || (b[1] & 0x80) !== 0) return ende();
    const roh = b.subarray(0, kopfLen);
    if (op === 2 || op === 0) {
      if ((op === 2) === binaer) return ende(); // neue Binärnachricht mitten in einer, oder Fortsetzung ohne Anfang (auch von Text)
      binaer = !fin;
      gib(roh);
      modus = 'durch';
    } else if (op === 1) {
      if (!fin || binaer || n > TEXT_MAX) return ende();
      textKopf = Buffer.from(roh);
      sammel = [];
      modus = 'text';
    } else if (op === 8 || op === 9 || op === 10) {
      if (!fin || n > 125) return ende();
      if (op === 8) { gib(CLOSE); return ende(); }
      gib(op === 9 ? PING : PONG);
      modus = 'weg';
    } else {
      return ende();
    }
    rest = n;
    return undefined;
  }

  // Nutzlast des Rahmens zu Ende
  function rahmenFertig() {
    if (modus === 'text') {
      const nutz = Buffer.concat(sammel);
      sammel = []; textKopf = null;
      const value = textGut(nutz);
      if (value === null) return ende();
      gib(mseRahmen(value));
    }
    modus = 'kopf';
    kopf = Buffer.alloc(0);
    return undefined;
  }

  function schreibe(buf) {
    rueck = true;
    let b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    while (!aus && b.length) {
      if (modus === 'kopf') {
        // so viele Bytes holen, bis der Kopf vollständig ist (2 Bytes, dazu 2 oder 8 für die Länge)
        const hab = kopf.length;
        let noetig = 2;
        if (hab >= 2) noetig = 2 + ((kopf[1] & 0x7f) === 126 ? 2 : (kopf[1] & 0x7f) === 127 ? 8 : 0);
        const nimm = Math.min(noetig - hab, b.length);
        kopf = Buffer.concat([kopf, b.subarray(0, nimm)]);
        b = b.subarray(nimm);
        if (kopf.length < 2) continue;
        const l7 = kopf[1] & 0x7f;
        const gesamt = 2 + (l7 === 126 ? 2 : l7 === 127 ? 8 : 0);
        if (kopf.length < gesamt) continue;
        let n = l7;
        if (l7 === 126) n = kopf.readUInt16BE(2);
        else if (l7 === 127) {
          if (kopf.readUInt32BE(2) !== 0 || kopf.readUInt32BE(6) > LAENGE_MAX) { ende(); break; }
          n = kopf.readUInt32BE(6);
        }
        rahmenKopf(kopf, gesamt, n);
        if (aus) break;
        if (rest === 0) rahmenFertig();
      } else {
        const n = Math.min(rest, b.length);
        const teil = b.subarray(0, n);
        b = b.subarray(n);
        rest -= n;
        if (modus === 'durch') gib(teil);
        else if (modus === 'text') sammel.push(Buffer.from(teil));
        if (rest === 0) rahmenFertig();
      }
    }
    return rueck;
  }

  return { schreibe };
}

module.exports = { erstelle, TEXT_MAX, VALUE_MAX };
