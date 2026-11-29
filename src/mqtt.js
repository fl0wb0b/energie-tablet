'use strict';
// Eigener MQTT-3.1.1-Klient über node:net. Er sendet CONNECT, SUBSCRIBE (QoS 0), PINGREQ und DISCONNECT.
// Veröffentlichen (PUBLISH QoS 0 ohne retain) gibt es nur, wenn der Aufrufer darfSenden(thema, text) übergibt: dann
// hat die Rückgabe ein sende(), das jede Nachricht vorher dieser Prüfung vorlegt. Ohne darfSenden kann der Klient
// nichts veröffentlichen (die Rückgabe hat nur ende). Er verarbeitet CONNACK, SUBACK,
// PUBLISH (QoS 0) und PINGRESP; alles andere schließt die Verbindung und baut sie neu auf. Wirft nie.
// Adressen, Benutzer und Passwort erscheinen nie im Protokoll.
const net = require('node:net');
const crypto = require('node:crypto');

const MAX_PAKET = 1024 * 1024; // Restlänge darüber: verwerfen und neu verbinden
const ZEITEN = Object.freeze({
  aufbauMs: 4000, // vom Verbindungsaufbau bis CONNACK
  keepaliveS: 30,
  pingMs: 30000, // PINGREQ in diesem Takt
  pingAusMs: 45000, // so lange nach einem PINGREQ ohne PINGRESP: neu verbinden
  pausenMs: Object.freeze([1000, 2000, 4000, 8000, 16000, 30000]), // vor dem n-ten neuen Versuch, danach immer die letzte
  haltenMs: 30000, // erst wenn eine Verbindung so lange gehalten hat, beginnen die Pausen wieder vorn
});

const ZEICHEN = 'abcdefghijklmnopqrstuvwxyz0123456789';
const kennung = () => `energie-tablet-${[...crypto.randomBytes(8)].map((b) => ZEICHEN[b % ZEICHEN.length]).join('')}`;

function restlaenge(n) {
  const o = [];
  do {
    let b = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) b |= 128;
    o.push(b);
  } while (n > 0);
  return Buffer.from(o);
}
const kette = (s) => {
  const b = Buffer.from(String(s), 'utf8');
  return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]);
};
const paket = (kopf, rumpf) => Buffer.concat([Buffer.from([kopf]), restlaenge(rumpf.length), rumpf]);

function connect(id, benutzer, passwort, keepaliveS) {
  const mitBenutzer = typeof benutzer === 'string' && benutzer !== '';
  const mitPasswort = mitBenutzer && typeof passwort === 'string' && passwort !== '';
  const flags = 0x02 | (mitBenutzer ? 0x80 : 0) | (mitPasswort ? 0x40 : 0); // Clean Session
  const teile = [kette('MQTT'), Buffer.from([4, flags, keepaliveS >> 8, keepaliveS & 255]), kette(id)];
  if (mitBenutzer) teile.push(kette(benutzer));
  if (mitPasswort) teile.push(kette(passwort));
  return paket(0x10, Buffer.concat(teile));
}
function subscribe(paketId, themen) {
  const teile = [Buffer.from([paketId >> 8, paketId & 255])];
  for (const t of themen) teile.push(kette(t), Buffer.from([0]));
  return paket(0x82, Buffer.concat(teile));
}
// PUBLISH QoS 0, ohne retain, ohne DUP (Kopf 0x30); nur über sende() mit darfSenden erreichbar
const publish = (thema, text) => paket(0x30, Buffer.concat([kette(thema), Buffer.from(text, 'utf8')]));
const PINGREQ = Buffer.from([0xc0, 0]);
const DISCONNECT = Buffer.from([0xe0, 0]);

// verbinde({host, port, benutzer, passwort, themen, beiNachricht(thema, text, retain), beiZustand(verbunden), log, zeiten, darfSenden})
// beiZustand kommt nur beim Wechsel (auch false, wenn der erste Aufbau misslingt). Rückgabe {ende()};
// nur mit einer Funktion darfSenden(thema, text) → boolean zusätzlich sende(thema, text) → boolean.
function verbinde({ host, port, benutzer, passwort, themen, beiNachricht, beiZustand, log, zeiten, darfSenden }) {
  const Z = { ...ZEITEN, ...(zeiten || {}) };
  const id = kennung();
  let sock = null;
  let lauf = 0; // Nummer der laufenden Verbindung; Ereignisse alter Verbindungen werden verworfen
  let versuch = 0;
  let beendet = false;
  let zustand; // undefined, true, false
  let letzteMeldung = '';
  let timer = { aufbau: null, ping: null, pingAus: null, neu: null, halten: null };

  const melde = (t) => {
    if (t === letzteMeldung) return;
    letzteMeldung = t;
    try { if (log) log(t); } catch { /* Protokoll darf nie stören */ }
  };
  const setzeZustand = (z) => {
    if (zustand === z) return;
    zustand = z;
    try { if (beiZustand) beiZustand(z); } catch { /* ignorieren */ }
  };
  const halteTimer = () => {
    clearTimeout(timer.aufbau); clearInterval(timer.ping); clearTimeout(timer.pingAus); clearTimeout(timer.neu); clearTimeout(timer.halten);
    timer = { aufbau: null, ping: null, pingAus: null, neu: null, halten: null };
  };
  const schreibe = (b) => { try { if (sock && !sock.destroyed) sock.write(b); } catch { /* Schließen folgt */ } };

  // Verbindung abbrechen und (wenn nicht beendet) nach der Pause neu aufbauen
  function trenne(grund) {
    if (grund) melde(`MQTT: ${grund}, neu verbinden`);
    lauf++;
    halteTimer();
    if (sock) { try { sock.destroy(); } catch { /* ignorieren */ } sock = null; }
    if (beendet) return;
    setzeZustand(false);
    const pause = Z.pausenMs[Math.min(versuch, Z.pausenMs.length - 1)];
    versuch++;
    timer.neu = setTimeout(baue, pause);
  }

  function baue() {
    if (beendet) return;
    const meiner = ++lauf;
    let puffer = Buffer.alloc(0);
    let verbunden = false;
    const aktuell = () => meiner === lauf && !beendet;

    function behandle(typ, flags, rumpf) {
      if (!verbunden) {
        if (typ !== 2 || rumpf.length !== 2) return trenne('unerwartetes Paket vor CONNACK');
        const code = rumpf[1];
        if (code !== 0) return trenne(`Broker lehnt die Anmeldung ab (Code ${code})`);
        verbunden = true;
        letzteMeldung = '';
        // Pausen erst nach der Haltezeit zurücksetzen (sonst Neuverbindung im Sekundentakt bei einem Broker, der sofort trennt)
        timer.halten = setTimeout(() => { if (aktuell()) versuch = 0; }, Z.haltenMs);
        clearTimeout(timer.aufbau);
        schreibe(subscribe(1, themen || []));
        timer.ping = setInterval(() => {
          if (!aktuell()) return;
          schreibe(PINGREQ);
          if (!timer.pingAus) timer.pingAus = setTimeout(() => { if (aktuell()) trenne('keine Antwort auf Ping'); }, Z.pingAusMs);
        }, Z.pingMs);
        setzeZustand(true);
        return;
      }
      if (typ === 9) { // SUBACK: 0x80 je Thema heißt Abo abgelehnt
        if (rumpf.length > 2 && rumpf.subarray(2).includes(0x80)) return trenne('Abo abgelehnt');
        return;
      }
      if (typ === 13) { clearTimeout(timer.pingAus); timer.pingAus = null; return; } // PINGRESP
      if (typ === 3) {
        const qos = (flags >> 1) & 3;
        if (qos !== 0 || rumpf.length < 2) return trenne('Paket nicht lesbar');
        const n = rumpf.readUInt16BE(0);
        if (2 + n > rumpf.length) return trenne('Paket nicht lesbar');
        const thema = rumpf.subarray(2, 2 + n).toString('utf8');
        const text = rumpf.subarray(2 + n).toString('utf8');
        try { if (beiNachricht) beiNachricht(thema, text, (flags & 1) === 1); } catch { /* Empfänger darf nie stören */ }
        return;
      }
      trenne('Paket nicht lesbar');
    }

    function lies(stueck) {
      if (!aktuell()) return;
      puffer = puffer.length ? Buffer.concat([puffer, stueck]) : stueck;
      while (aktuell() && puffer.length >= 2) {
        let len = 0;
        let mul = 1;
        let i = 1;
        let b;
        do {
          if (i >= puffer.length) return; // Restlänge noch nicht ganz da
          if (i > 4) return trenne('Paket nicht lesbar');
          b = puffer[i++];
          len += (b & 127) * mul;
          mul *= 128;
        } while (b & 128);
        if (len > MAX_PAKET) return trenne('Paket über 1 MiB verworfen');
        if (puffer.length < i + len) return;
        const typ = puffer[0] >> 4;
        const flags = puffer[0] & 15;
        const rumpf = puffer.subarray(i, i + len);
        puffer = puffer.subarray(i + len);
        behandle(typ, flags, rumpf);
      }
    }

    try {
      sock = net.connect({ host, port });
    } catch {
      sock = null;
      return trenne();
    }
    const s = sock;
    s.setNoDelay(true);
    timer.aufbau = setTimeout(() => { if (aktuell()) trenne(); }, Z.aufbauMs);
    s.on('connect', () => { if (aktuell()) schreibe(connect(id, benutzer, passwort, Z.keepaliveS)); });
    s.on('data', (d) => { try { lies(d); } catch { if (aktuell()) trenne('Paket nicht lesbar'); } });
    s.on('error', () => { /* das Schließen folgt */ });
    s.on('close', () => { if (aktuell()) trenne(); });
  }

  baue();

  const griff = {
    ende() {
      if (beendet) return;
      beendet = true;
      halteTimer();
      if (sock) {
        const s = sock;
        sock = null;
        try { s.end(DISCONNECT); } catch { /* ignorieren */ }
        setTimeout(() => { try { s.destroy(); } catch { /* ignorieren */ } }, 1000).unref();
      }
      lauf++;
    },
  };
  if (typeof darfSenden !== 'function') return griff;
  const pruefung = darfSenden;
  // false, wenn beendet, nicht verbunden (CONNACK der laufenden Verbindung fehlt), kein Text oder die Prüfung ablehnt/wirft
  griff.sende = (thema, text) => {
    if (beendet || zustand !== true || !sock || sock.destroyed) return false;
    if (typeof thema !== 'string' || typeof text !== 'string') return false;
    let ok = false;
    try { ok = pruefung(thema, text) === true; } catch { ok = false; }
    if (!ok) return false;
    schreibe(publish(thema, text));
    return true;
  };
  return griff;
}

module.exports = { verbinde, ZEITEN };
