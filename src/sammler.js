'use strict';
// Sammler: fragt die drei Quellen in festen Abständen ab und hält je Quelle
// die letzte gute Antwort samt Zeit. Wirft nie, nutzt setInterval/Date.now direkt
// (die Tests stellen die Uhr mit mock.timers).
// Steht mqtt in den Einstellungen, kommt evcc lesend über MQTT (Zeit = Empfang der letzten zählenden Nachricht)
// und der HTTP-Abruf von evcc entfällt; sonst wie bisher GET /api/state alle 5 s.
// Steht venus in den Einstellungen, kommen die Zellspannungen über eine zweite Verbindung zum Broker der
// Victron-Anlage (nur abonnieren, ohne Anmeldung, kein Wachhalte-Befehl). Davon hängt sonst nichts ab.
const evccmqtt = require('./quellen/evccmqtt.js');
const wpmqtt = require('./quellen/wpmqtt.js');
const venusQuelle = require('./quellen/venus.js');

const ZEITGRENZE_MS = 4000;
const TAKT = { evcc: 5000, wpapp: 30000, teslable: 60000 };
const NAMEN = { evcc: 'evcc', wpapp: 'WP-App', teslable: 'TeslaBtle' };

const gut = (a) => !!a && a.status === 200 && a.json !== null && a.json !== undefined;
const adresse = (basis, pfad) => String(basis).replace(/\/+$/, '') + pfad;

function starte({ E, hole, log, verbinde, umgebung = process.env }) {
  const q = (E && E.quellen) || {};
  const mq = E && E.mqtt && typeof E.mqtt === 'object' ? E.mqtt : null;
  let evccRoh = null;
  let wpRoh = null;
  let teslableRoh = null;
  const zeit = { evcc: null, wpapp: null, teslable: null };
  const zustand = { evcc: undefined, wpapp: undefined, teslable: undefined }; // undefined = noch unbekannt
  const laeuft = { evcc: false, wpapp: false, teslable: false };
  let letzterTakt = Date.now();
  let gestoppt = false;

  const melde = (text) => { try { if (log) log(text); } catch { /* Protokoll darf nie stören */ } };

  // Protokoll nur beim Wechsel; status nur bei Fehlschlag
  function wechsel(quelle, istGut, status) {
    const vorher = zustand[quelle];
    zustand[quelle] = istGut;
    if (vorher === istGut) return;
    if (istGut) { if (vorher === false) melde(`${NAMEN[quelle]}: antwortet wieder`); }
    else melde(`${NAMEN[quelle]}: Abruf ohne Ergebnis (Status ${Number.isFinite(status) ? status : 0})`);
  }

  async function holeSicher(url) {
    try { return await hole(url, ZEITGRENZE_MS); } catch { return { status: 0, json: null }; }
  }

  async function abrufEvcc() {
    const a = await holeSicher(adresse(q.evcc, '/api/state'));
    if (gestoppt) return;
    if (gut(a)) { evccRoh = a.json; zeit.evcc = Date.now(); }
    wechsel('evcc', gut(a), a && a.status);
  }

  async function abrufWpapp() {
    const a = await holeSicher(adresse(q.wpapp, '/api/v1/zustand'));
    if (gestoppt) return;
    if (gut(a)) { wpRoh = a.json; zeit.wpapp = Date.now(); }
    wechsel('wpapp', gut(a), a && a.status);
  }

  // Bei TeslaBtle genau dieser eine Weg: die letzte bekannte Auskunft, ohne das Auto per Bluetooth anzusprechen.
  async function abrufTeslable() {
    const a = await holeSicher(adresse(q.teslable, '/api/proxy/1/status'));
    if (gestoppt) return;
    if (gut(a)) { teslableRoh = a.json; zeit.teslable = Date.now(); }
    wechsel('teslable', gut(a), a && a.status);
  }

  const funktionen = { evcc: abrufEvcc, wpapp: abrufWpapp, teslable: abrufTeslable };

  // evcc über MQTT: nur abonnieren, nie veröffentlichen. Passwort nur aus der Umgebung, nie ins Protokoll.
  // Die Wärmepumpe (HeishaMon, Arbeitszahl) kommt über dieselbe Verbindung, ebenfalls nur abonniert.
  let baum = null;
  let wp = null;
  let broker = null;
  if (mq) {
    baum = evccmqtt.erstelle({ wurzel: typeof mq.evcc === 'string' && mq.evcc !== '' ? mq.evcc : 'evcc' });
    wp = wpmqtt.erstelle({
      wurzel: typeof mq.wp === 'string' && mq.wp !== '' ? mq.wp : 'panasonic_heat_pump',
      cop: typeof mq.cop === 'string' && mq.cop !== '' ? mq.cop : 'panasonic/cop',
    });
    const benutzer = typeof mq.benutzer === 'string' ? mq.benutzer : '';
    const passwort = benutzer !== '' && umgebung && typeof umgebung.MQTT_PASSWORT === 'string' ? umgebung.MQTT_PASSWORT : '';
    let vorher;
    try {
      broker = (verbinde || require('./mqtt.js').verbinde)({
        host: mq.host,
        port: mq.port,
        benutzer,
        passwort,
        themen: [...baum.themen, ...wp.themen],
        beiNachricht: (thema, text, retain) => {
          if (gestoppt) return;
          const jetzt = Date.now();
          baum.nachricht(thema, text, retain, jetzt);
          wp.nachricht(thema, text, retain, jetzt);
        },
        beiZustand: (verbunden) => {
          if (gestoppt || verbunden === vorher) return;
          if (verbunden && vorher === false) melde('evcc: Broker wieder verbunden');
          else if (!verbunden) melde('evcc: Broker nicht verbunden');
          vorher = verbunden;
        },
        log: melde,
      });
    } catch { broker = null; melde('evcc: Broker nicht verbunden'); }
  }

  // Zellspannungen: eigener Broker; ohne stehende Verbindung keine Werte. Keine Meldung für die Fußzeile.
  const ve = E && E.venus && typeof E.venus === 'object' ? E.venus : null;
  let venus = null;
  let venusVerbunden = false;
  let venusBroker = null;
  if (ve) {
    venus = venusQuelle.erstelle({ akku: ve.akku });
    try {
      venusBroker = (verbinde || require('./mqtt.js').verbinde)({
        host: ve.host,
        port: ve.port,
        benutzer: '',
        passwort: '',
        themen: venus.themen,
        beiNachricht: (thema, text, retain) => { if (!gestoppt) venus.nachricht(thema, text, retain, Date.now()); },
        beiZustand: (verbunden) => {
          if (gestoppt || verbunden === venusVerbunden) return;
          venusVerbunden = verbunden;
          if (!verbunden) venus.leere();
          melde(verbunden ? 'Venus: Broker verbunden' : 'Venus: Broker nicht verbunden');
        },
        log: (t) => melde(String(t).replace(/^MQTT:/, 'Venus:')),
      });
    } catch { venusBroker = null; }
  }

  // Je Quelle höchstens ein Abruf zugleich; ein Takt bei laufendem Abruf entfällt.
  function lauf(quelle) {
    if (gestoppt || laeuft[quelle]) return;
    laeuft[quelle] = true;
    let p;
    try { p = Promise.resolve(funktionen[quelle]()); } catch (e) { p = Promise.reject(e); }
    p.catch(() => {
      // Lesefehler: gilt als nicht gut, Sammler läuft weiter
      try { wechsel(quelle, false, 0); } catch { /* ignorieren */ }
    }).finally(() => { laeuft[quelle] = false; });
  }

  const takte = [];
  function takt(quelle) {
    if (quelle === 'evcc') letzterTakt = Date.now();
    lauf(quelle);
  }
  for (const quelle of Object.keys(TAKT)) {
    // Mit MQTT läuft der evcc-Takt nur noch für die Gesundheitsauskunft, ohne Abruf
    const f = quelle === 'evcc' && baum ? () => { letzterTakt = Date.now(); } : () => takt(quelle);
    f();
    takte.push(setInterval(f, TAKT[quelle]));
  }

  return {
    roh: () => ({ evcc: baum ? baum.zustand() : evccRoh, wpapp: wpRoh, teslable: teslableRoh, wp: wp ? wp.werte() : null, venus: venus ? venus.werte() : null }),
    zeiten: () => ({ ...zeit, ...(baum ? { evcc: baum.zeit() } : {}), wp: wp ? wp.zeit() : null, venus: venus ? venus.zeit() : null }),
    tick: () => letzterTakt,
    stopp() {
      gestoppt = true;
      for (const t of takte) clearInterval(t);
      if (broker) { try { broker.ende(); } catch { /* ignorieren */ } }
      if (venusBroker) { try { venusBroker.ende(); } catch { /* ignorieren */ } }
    },
  };
}

module.exports = { starte };
