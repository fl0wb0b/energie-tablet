'use strict';
// Sammler: fragt die drei Quellen in festen Abständen ab und hält je Quelle
// die letzte gute Antwort samt Zeit. Wirft nie, nutzt setInterval/Date.now direkt
// (die Tests stellen die Uhr mit mock.timers).
// Steht mqtt in den Einstellungen, kommt evcc lesend über MQTT (Zeit = Empfang der letzten zählenden Nachricht)
// und der HTTP-Abruf von evcc entfällt; sonst wie bisher GET /api/state alle 5 s.
// Steht venus in den Einstellungen, kommen die Zellspannungen über eine zweite Verbindung zum Broker der
// Victron-Anlage (ohne Anmeldung). Davon hängt sonst nichts ab.
// Steht dazu pv_felder in den Einstellungen, kommen über dieselbe Verbindung die Leistungen je Modulfeld (src/quellen/pvfelder.js:
// PV-Wechselrichter und Laderegler der Venus, OpenDTU unter solar/…), nur abonniert; unter solar/ sendet die App nie.
// Steht dazu schalter (nicht leer) in den Einstellungen, ist diese Verbindung der einzige Schreibweg der App: nur sie
// bekommt darfSenden (src/schalten.js), sie sendet den Wachhalte-Befehl (einmal leer, dann alle 30 s ruhig) und die
// Befehle aus POST /api/schalte. Die Verbindung zum Broker der NAS bekommt nie darfSenden und kann nichts veröffentlichen.
// Steht WETTER_ADRESSE in der Umgebung (nur https://api.open-meteo.com/…), kommt stündlich die Vorhersage des Wetterdienstes
// (src/wetterabruf.js); die Adresse erscheint nie im Protokoll oder im Stand.
// Von der WP-App holt der Sammler im selben 30-s-Takt zwei Antworten, beide nur mit GET: den Zustand (/api/v1/zustand) und, wenn er
// gelang, die Tageswerte des laufenden Tages (/api/v1/tage?von=<heute>&bis=<heute>, nur aus dem Speicher der WP-App) für die
// Arbeitszahl heute; ein Fehlschlag dort bleibt ohne Meldung (ältere WP-App ohne diesen Endpunkt).
// Ins Internet gehen genau zwei Adressen: der Wetterdienst (WETTER_ADRESSE) und der Abfallkalender (ABFALL_ADRESSE, src/quellen/abfall.js).
// Steht quellen.evcc in den Einstellungen (auch mit mqtt), kommt der Verlauf von evcc für Autarkie und Tageswerte
// (src/verlaufabruf.js, nur GET /api/history/flow); evcc/site/historyUpdated über MQTT stößt „heute“ an.
// Mit quellen.evcc kann die App außerdem die Ladepunkte der Wallbox steuern (Lademodus, Ladeziel): zweiter Schreibweg, nur per
// HTTP an evcc und nur über src/evccsteuern.js (steuereWallbox, ausgelöst durch POST /api/schalte); nie über MQTT.
// Alle Schreibwege teilen sich eine Bremse (src/bremse.js).
// Mit geraete (Lichter, Steckdosen, Gefrierschrank) fragt der Sammler jedes Gerät alle 10 s mit GET ab (Zeitgrenze 2 s,
// gestaffelt, je Gerät höchstens eine Abfrage zugleich; alt nach 60 s) und kann schaltbare Geräte schalten: dritter
// Schreibweg, nur per HTTP direkt an den Rechner des Eintrags und nur über src/geraetesteuern.js (steuereGeraet).
// Mit klingel fragt der Sammler die Türklingel im 1-s-Takt lesend ab (src/quellen/klingel.js: Login, GetEvents, Logout, Zugang nur aus
// KLINGEL_BENUTZER/KLINGEL_PASSWORT) und schaltet beim Klingeln den Bildschirm des Tablets ein: vierter Schreibweg, genau ein GET screenOn an
// Fully (src/bildschirm.js, nur mit klingel.tablet und FULLY_PASSWORT, höchstens einmal je 10 s).
const evccmqtt = require('./quellen/evccmqtt.js');
const wpmqtt = require('./quellen/wpmqtt.js');
const venusQuelle = require('./quellen/venus.js');
const schaltenModul = require('./schalten.js');
const evccsteuern = require('./evccsteuern.js');
const bremseModul = require('./bremse.js');
const geraeteQuelle = require('./quellen/geraete.js');
const geraetesteuern = require('./geraetesteuern.js');
const wetterabruf = require('./wetterabruf.js');
const verlaufabruf = require('./verlaufabruf.js');
const feuchteQuelle = require('./quellen/feuchte.js');
const abfallQuelle = require('./quellen/abfall.js');
const pvfelderQuelle = require('./quellen/pvfelder.js');
const klingelQuelle = require('./quellen/klingel.js');
const bildschirm = require('./bildschirm.js');

const ZEITGRENZE_MS = 4000;
const TAKT = { evcc: 5000, wpapp: 30000, teslable: 60000 };
const GERAET_TAKT_MS = 10000; // jedes Gerät alle 10 s
const GERAET_ZEIT_MS = 2000; // Zeitgrenze je Abruf eines Geräts
const GERAET_MAX_BYTES = 65536;
const GERAET_NACH_MS = 1500; // zweite Abfrage eines Geräts nach einem Befehl
const WACH_MS = 30000; // Wachhalte-Befehl an die Venus in diesem Takt (die Venus hält 60 s)
const NAMEN = { evcc: 'evcc', wpapp: 'WP-App', teslable: 'TeslaBtle' };

const zwei = (n) => String(n).padStart(2, '0');
// lokaler Kalendertag „JJJJ-MM-TT“ (wie die WP-App ihn zählt)
const tagText = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; };
const gut = (a) => !!a && a.status === 200 && a.json !== null && a.json !== undefined;
const adresse = (basis, pfad) => String(basis).replace(/\/+$/, '') + pfad;

function starte({ E, hole, log, verbinde, umgebung = process.env }) {
  const q = (E && E.quellen) || {};
  const mq = E && E.mqtt && typeof E.mqtt === 'object' ? E.mqtt : null;
  let evccRoh = null;
  let wpRoh = null;
  let wpTageRoh = null; // {tag, json}: Tageswerte des laufenden Tages von der WP-App
  let teslableRoh = null;
  const zeit = { evcc: null, wpapp: null, teslable: null };
  let wpTageZeit = null;
  const zustand = { evcc: undefined, wpapp: undefined, teslable: undefined }; // undefined = noch unbekannt
  const laeuft = { evcc: false, wpapp: false, teslable: false };
  let letzterTakt = Date.now();
  let gestoppt = false;

  const melde = (text) => { try { if (log) log(text); } catch { /* Protokoll darf nie stören */ } };
  const bremse = bremseModul.erstelle(); // gemeinsam für Venus-Schalter, Wallbox und Geräte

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
    if (!gut(a)) return;
    const tag = tagText(Date.now());
    const b = await holeSicher(adresse(q.wpapp, `/api/v1/tage?von=${tag}&bis=${tag}`));
    if (gestoppt) return;
    if (gut(b)) { wpTageRoh = { tag, json: b.json }; wpTageZeit = Date.now(); }
  }

  // Bei TeslaBtle genau dieser eine Weg: die letzte bekannte Auskunft, ohne das Auto per Bluetooth anzusprechen.
  async function abrufTeslable() {
    const a = await holeSicher(adresse(q.teslable, '/api/proxy/1/status'));
    if (gestoppt) return;
    if (gut(a)) { teslableRoh = a.json; zeit.teslable = Date.now(); }
    wechsel('teslable', gut(a), a && a.status);
  }

  const funktionen = { evcc: abrufEvcc, wpapp: abrufWpapp, teslable: abrufTeslable };

  // Luftfeuchte je Raum (optional): Venus-Fühler über die Verbindung zur Venus, Shelly über die zur NAS; nur abonniert
  const fe = E && E.feuchte && typeof E.feuchte === 'object' ? feuchteQuelle.erstelle({ feuchte: E.feuchte, ordner: E.daten && E.daten.ordner }) : null;

  // Abfallkalender (optional, nur mit ABFALL_ADRESSE https://…): eigener Takt, der übrige Dienst hängt nie daran.
  // Die Adresse ist geheim und steht nur hier im Arbeitsspeicher (nie im Stand, nie im Protokoll).
  const abfallAdresse = abfallQuelle.adresse(umgebung);
  const ab = abfallAdresse ? abfallQuelle.starte({ adresse: abfallAdresse, ordner: E && E.daten && E.daten.ordner, hole, log: melde }) : null;

  // evcc über MQTT: nur abonnieren, nie veröffentlichen. Passwort nur aus der Umgebung, nie ins Protokoll.
  // Die Wärmepumpe (HeishaMon, Arbeitszahl) kommt über dieselbe Verbindung, ebenfalls nur abonniert.
  // Verlauf von evcc (Autarkie, Tageswerte): nur mit quellen.evcc
  const verl = verlaufabruf.erstelle({ basis: q.evcc, hole: (url, grenze, max) => hole(url, grenze, max), log: melde });

  let baum = null;
  let wp = null;
  let broker = null;
  if (mq) {
    const evccWurzel = typeof mq.evcc === 'string' && mq.evcc !== '' ? mq.evcc : 'evcc';
    const historie = `${evccWurzel}/site/historyUpdated`;
    baum = evccmqtt.erstelle({ wurzel: evccWurzel });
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
        themen: [...baum.themen, ...wp.themen, ...(fe ? fe.shellyThemen : [])],
        beiNachricht: (thema, text, retain) => {
          if (gestoppt) return;
          const jetzt = Date.now();
          baum.nachricht(thema, text, retain, jetzt);
          wp.nachricht(thema, text, retain, jetzt);
          if (thema === historie) verl.aktualisiert(text);
          if (fe) fe.nachrichtShelly(thema, text, retain, jetzt);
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
  const schalterE = ve && Array.isArray(E.schalter) && E.schalter.length > 0 ? E.schalter : null;
  let venus = null;
  let venusVerbunden = false;
  let venusBroker = null;
  let schalt = null;
  let wachErst = false; // nach dem Verbinden: einmal keepalive mit leerer Nutzlast gesendet
  let wachTakt = null; // danach alle WACH_MS ruhig; läuft nur bei stehender Verbindung
  const tasterTimer = new Set();
  const gedrueckt = new Set(); // Taster, deren „0“ noch nicht hinausging (Name)
  const aussteht = new Set(); // davon: Loslassen schon fehlgeschlagen, wartet auf die Verbindung
  const sendeVenus = (thema, text) => !!(venusBroker && typeof venusBroker.sende === 'function' && venusBroker.sende(thema, text));
  // Wachhalten: sobald die Kennung bekannt ist einmal leer (die Venus schickt dann alle Werte), danach im Takt ruhig
  function wachhalten(erst) {
    if (!schalt || !venusVerbunden || gestoppt) return;
    const k = schalt.keepalive(erst);
    if (k) sendeVenus(k[0], k[1]);
  }
  // Taster loslassen (0 mit der gelernten Kennung); gelingt es, ist der Taster frei
  function lasseLos(name) {
    const l = schalt ? schalt.loslassen(name) : null;
    if (l && l.every(([t, x]) => sendeVenus(t, x))) { gedrueckt.delete(name); aussteht.delete(name); return true; }
    return false;
  }
  let pf = null; // PV nach Modulfeldern (optional), nur über diese Verbindung
  if (ve) {
    venus = venusQuelle.erstelle({ akku: ve.akku });
    if (schalterE) schalt = schaltenModul.erstelle({ schalter: schalterE, log: melde, bremse });
    if (E.pv_felder && typeof E.pv_felder === 'object') pf = pvfelderQuelle.erstelle({ pv_felder: E.pv_felder, wach: !!schalt });
    try {
      venusBroker = (verbinde || require('./mqtt.js').verbinde)({
        host: ve.host,
        port: ve.port,
        benutzer: '',
        passwort: '',
        themen: [...venus.themen, ...(schalt ? schalt.themen : []), ...(fe ? fe.venusThemen : []), ...(fe ? fe.shelliesThemen : []), ...(pf ? pf.themen : [])],
        beiNachricht: (thema, text, retain) => {
          if (gestoppt) return;
          const jetzt = Date.now();
          venus.nachricht(thema, text, retain, jetzt);
          if (fe) { fe.nachrichtVenus(thema, text, retain, jetzt); fe.nachrichtShellies(thema, text, retain, jetzt); }
          if (pf) pf.nachricht(thema, text, retain, jetzt);
          if (!schalt) return;
          schalt.nachricht(thema, text, retain, jetzt);
          if (!wachErst && venusVerbunden && schalt.bereit()) {
            wachErst = true;
            wachhalten(true);
            for (const n of [...aussteht]) lasseLos(n); // nach dem Wiederverbinden: das Loslassen nachholen
            clearInterval(wachTakt);
            wachTakt = setInterval(() => wachhalten(false), WACH_MS);
          }
        },
        beiZustand: (verbunden) => {
          if (gestoppt || verbunden === venusVerbunden) return;
          venusVerbunden = verbunden;
          if (!verbunden) { venus.leere(); if (schalt) schalt.leere(); if (pf) pf.leere(); wachErst = false; clearInterval(wachTakt); wachTakt = null; }
          melde(verbunden ? 'Venus: Broker verbunden' : 'Venus: Broker nicht verbunden');
        },
        log: (t) => melde(String(t).replace(/^MQTT:/, 'Venus:')),
        // nur mit schalter: die einzige Verbindung, die veröffentlichen kann, und nur was schalten.js erlaubt
        ...(schalt ? { darfSenden: schalt.darfSenden } : {}),
      });
    } catch { venusBroker = null; }
  }

  // Befehl aus POST /api/schalte: {status} (200, 400, 404, 429, 503); Name und Wert ins Protokoll, nie Kennung oder Adresse
  const wertWort = (w) => (w === 1 ? 'an' : w === 0 ? 'aus' : w === 'druck' ? 'gedrückt' : `${String(w).replace('.', ',')} °C`);
  function schalte(name, wert) {
    if (!schalt) return { status: 404 };
    if (gestoppt) return { status: 503 };
    if (aussteht.has(name)) return { status: 503 }; // Loslassen steht noch aus: kein neuer Druck
    const b = schalt.befehl(name, wert, Date.now());
    if (b.status !== 200) return { status: b.status };
    for (const [t, x] of b.sofort) if (!sendeVenus(t, x)) return { status: 503 };
    schalt.buche(name, Date.now()); // erst jetzt verbraucht der Befehl Platz in der Bremse
    if (b.spaeter.length) {
      gedrueckt.add(b.name);
      const tm = setTimeout(() => {
        tasterTimer.delete(tm);
        if (gestoppt || lasseLos(b.name)) return;
        aussteht.add(b.name);
        melde(`Schalten: ${b.name} loslassen steht aus`);
      }, schaltenModul.TASTER_MS);
      tasterTimer.add(tm);
    }
    melde(`Schalten: ${b.name} → ${wertWort(b.wert)}`);
    return { status: 200 };
  }

  // Wallbox steuern (nur mit quellen.evcc): Nummer des Ladepunkts nur aus einem Zustand, den evccsteuern unmittelbar vor
  // dem Befehl frisch per GET /api/state holt (nie aus dem MQTT-Baum), Prüfung und Senden in src/evccsteuern.js. {status}: 200, 400, 403, 404, 429, 502, 503
  const wallbox = typeof q.evcc === 'string' && q.evcc !== '' ? evccsteuern.erstelle({ E, bremse, log: melde, hole }) : null;
  async function steuereWallbox(anfrage) {
    if (!wallbox) return { status: 404 };
    if (gestoppt) return { status: 503 };
    const r = await wallbox.steuere(anfrage);
    if (r.status === 200 && !baum && !gestoppt) lauf('evcc'); // neuer Zustand ohne MQTT gleich holen
    return r;
  }

  // Geräte im Hausnetz (optional): je Gerät eigener Takt, gestaffelt über die 10 s; ein Gerät, das nicht antwortet,
  // hält nur seine eigene Abfrage auf (Zeitgrenze 2 s je Abruf). Port 80; nur für Proben (VORLAGEN=1) auf 127.0.0.1 GERAETE_PORT.
  const geraeteE = E && Array.isArray(E.geraete) && E.geraete.length > 0 ? E.geraete : null;
  const geraetStart = Date.now();
  const gz = new Map(); // je Name: {werte, zeit (letzte gute Antwort), laeuft, nochmal, gut}
  const geraeteTimer = [];
  const probePort = umgebung && umgebung.VORLAGEN === '1' && /^[0-9]{1,5}$/.test(String(umgebung.GERAETE_PORT || '')) ? Number(umgebung.GERAETE_PORT) : null;
  const geraetPort = (host) => (probePort !== null && host === '127.0.0.1' ? probePort : geraetesteuern.PORT);
  async function frageGeraet(g) {
    const z = gz.get(g.name);
    if (!z || gestoppt) return;
    if (z.laeuft) { z.nochmal = true; return; }
    z.laeuft = true;
    try {
      do {
        z.nochmal = false;
        const port = geraetPort(g.host);
        const ant = [];
        for (const weg of geraeteQuelle.WEGE[g.art] || []) {
          let a = null;
          try { a = await hole(`http://${g.host}${port === 80 ? '' : `:${port}`}${weg}`, GERAET_ZEIT_MS, GERAET_MAX_BYTES); } catch { a = null; }
          if (gestoppt) return;
          ant.push(gut(a) ? a.json : null);
        }
        const w = geraeteQuelle.lese(g.art === 'tasmota' ? { sns: ant[0], power: ant[1] } : ant[0], g);
        const ok = geraeteQuelle.gut(w);
        if (ok) { z.werte = w; z.zeit = Date.now(); }
        if (ok !== z.gut) { if (ok) { if (z.gut === false) melde(`Gerät: ${g.name} antwortet wieder`); } else melde(`Gerät: ${g.name} antwortet nicht`); }
        z.gut = ok;
      } while (z.nochmal && !gestoppt);
    } finally { z.laeuft = false; }
  }
  if (geraeteE) {
    geraeteE.forEach((g, i) => {
      gz.set(g.name, { werte: null, zeit: null, laeuft: false, nochmal: false, gut: undefined });
      const versatz = Math.round((i * GERAET_TAKT_MS) / geraeteE.length);
      geraeteTimer.push(setTimeout(() => {
        frageGeraet(g);
        geraeteTimer.push(setInterval(() => frageGeraet(g), GERAET_TAKT_MS));
      }, versatz));
    });
  }
  const geraetS = geraeteE ? geraetesteuern.erstelle({ geraete: geraeteE, bremse, log: melde, port: geraetPort }) : null;
  // Befehl aus POST /api/schalte {geraet, an|helligkeit}: {status} 200, 400, 403, 404, 429, 502, 503; danach sofort und nach 1,5 s noch einmal neu abfragen
  async function steuereGeraet(anfrage) {
    if (!geraetS) return { status: 404 };
    if (gestoppt) return { status: 503 };
    const r = await geraetS.steuere(anfrage, (name) => {
      const z = gz.get(name);
      const alt = !z || typeof z.zeit !== 'number' || Date.now() - z.zeit > geraeteQuelle.ALT_MS;
      return { alt, an: z && z.werte ? z.werte.an : null };
    });
    const g = r.name ? geraeteE.find((x) => x.name === r.name) : null;
    if (g && !gestoppt) {
      frageGeraet(g);
      // zweite Nachabfrage: ein Gerät, das den neuen Zustand erst kurz nach dem Befehl meldet, soll nicht als „nicht geschaltet“ erscheinen
      geraeteTimer.push(setTimeout(() => { if (!gestoppt) frageGeraet(g); }, GERAET_NACH_MS));
    }
    return { status: r.status };
  }

  // Türklingel (optional): eigener Takt in src/quellen/klingel.js; beim Klingeln Bildschirm an (src/bildschirm.js)
  const klingelE = E && E.klingel && typeof E.klingel === 'object' ? E.klingel : null;
  const bs = klingelE ? bildschirm.erstelle({ tablet: klingelQuelle.adresse(klingelE.tablet, 2323), umgebung, log: melde }) : null;
  const kl = klingelE ? klingelQuelle.erstelle({ klingel: klingelE, umgebung, log: melde, beiKlingeln: () => { if (bs && !gestoppt) bs.an(); } }) : null;
  if (kl) kl.starte();

  // Wetterdienst: eigener Takt (stündlich, nach Fehlschlag 10 min); lokal (127.0.0.1) nur mit VORLAGEN=1
  const wetter = wetterabruf.erstelle({
    adresse: umgebung ? umgebung.WETTER_ADRESSE : undefined,
    hole: (url, grenze, max) => hole(url, grenze, max),
    ordner: E && E.daten && typeof E.daten.ordner === 'string' ? E.daten.ordner : null,
    log: melde,
    lokal: !!umgebung && umgebung.VORLAGEN === '1',
  });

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
    roh: () => ({ evcc: baum ? baum.zustand() : evccRoh, wpapp: wpRoh, wptage: wpTageRoh, teslable: teslableRoh, wp: wp ? wp.werte() : null, venus: venus ? venus.werte() : null,
      schalter: schalt ? { ...schalt.lage(), verbunden: venusVerbunden } : null, wetterdienst: wetter.stand(), verlauf: verl.stand(Date.now()),
      feuchte: fe ? fe.werte() : null, abfall: ab ? ab.daten() : null,
      pvfelder: pf ? { werte: pf.werte(), verbunden: venusVerbunden, wach: pf.wach } : null,
      ...(kl ? { klingel: kl.roh() } : {}),
      geraete: geraeteE ? { start: geraetStart, liste: geraeteE.map((g) => { const z = gz.get(g.name); return { name: g.name, werte: z.werte, zeit: z.zeit }; }) } : null }),
    zeiten: () => ({ ...zeit, ...(baum ? { evcc: baum.zeit() } : {}), wp: wp ? wp.zeit() : null, venus: venus ? venus.zeit() : null, wptage: wpTageZeit }),
    tick: () => letzterTakt,
    schalte,
    steuereWallbox,
    steuereGeraet,
    // nur mit klingel: roh() (Zeiten) und fenster(jetzt) für das Durchreichen des Videos
    klingel: kl ? { roh: kl.roh, fenster: kl.fenster } : null,
    stopp() {
      gestoppt = true;
      wetter.stopp();
      verl.stopp();
      for (const t of takte) clearInterval(t);
      for (const t of geraeteTimer) clearTimeout(t); // gilt für setTimeout und setInterval
      for (const t of tasterTimer) clearTimeout(t);
      tasterTimer.clear();
      clearInterval(wachTakt);
      for (const n of [...gedrueckt]) lasseLos(n); // gedrückte Taster noch vor dem Trennen loslassen
      if (broker) { try { broker.ende(); } catch { /* ignorieren */ } }
      if (venusBroker) { try { venusBroker.ende(); } catch { /* ignorieren */ } }
      if (fe) fe.stopp();
      if (ab) ab.stopp();
      if (kl) kl.stopp();
    },
  };
}

module.exports = { starte };
