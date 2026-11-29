'use strict';
// Quelle evcc über MQTT: hält den Themenbaum, den evcc unter <wurzel>/… veröffentlicht, und baut daraus ein Objekt
// in der Form von /api/state, mit dem quellen/evcc.js und plan.js unverändert arbeiten. Kein Netz, reine Datenhaltung.
// Abbildung: <wurzel>/site/<k> → oberste Ebene, <wurzel>/loadpoints/<n>/<k> → loadpoints[n-1].<k>,
// <wurzel>/vehicles/<id>/<k> → vehicles[<id>].<k>; Listen: Anzahl am Elternthema, Einträge unter /1, /2, …;
// Objekte als Unterthemen; große Dinge (evopt, forecast/<k>, plan) als JSON am Thema.

const GRENZE_MS = 30000; // updated älter als das: veraltet (gespeicherter Wert)
const MAX_THEMEN = 10000;
const MAX_LISTE = 1000;
// Diese Themen unter site/ werden nie gespeichert (Einstellungen von evcc, nicht für die Anzeige)
const AUSGESCHLOSSEN = new Set(['eebus', 'sponsor', 'mqtt', 'influx', 'messagingEvents', 'config', 'database', 'network', 'hems', 'ocpp',
  'ocppforwarder', 'remote', 'mcp', 'modbusproxy', 'ext', 'aux', 'circuitsConfig', 'system', 'experimental', 'deviceColors']);
const BOESE = new Set(['__proto__', 'constructor', 'prototype', '']);
// Namen bleiben immer Text, auch wenn sie wie eine Zahl aussehen
const TEXT = new Set(['title', 'name', 'vehicleTitle', 'vehicleName', 'siteTitle']);
const ZAHL = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
const LISTENPLATZ = /^[1-9]\d{0,3}$/;
const MAX_TIEFE = 8; // höchstens so viele Teile unterhalb von site/loadpoints/vehicles

function wert(text, schluessel) {
  if (TEXT.has(schluessel)) return text;
  if (text === 'null' || text === '') return null;
  if (text === 'true') return true;
  if (text === 'false') return false;
  if (ZAHL.test(text)) { const n = Number(text); if (Number.isFinite(n)) return n; }
  if (text[0] === '{' || text[0] === '[') { try { return JSON.parse(text); } catch { return text; } }
  return text;
}

const knoten = () => ({ hat: false, w: null, k: new Map() });

function baue(n, tiefe = 0) {
  if (tiefe > MAX_TIEFE + 1) return null; // Absicherung: tiefer kann der Baum nicht werden
  if (n.k.size) {
    const namen = [...n.k.keys()];
    if (namen.every((x) => LISTENPLATZ.test(x))) {
      const anzahl = Number.isInteger(n.w) && n.w >= 0 ? n.w : Math.max(...namen.map(Number));
      const liste = [];
      for (let i = 1; i <= Math.min(anzahl, MAX_LISTE); i++) liste.push(n.k.has(String(i)) ? baue(n.k.get(String(i)), tiefe + 1) : null);
      return liste;
    }
    const o = {};
    for (const [name, kind] of n.k) o[name] = baue(kind, tiefe + 1);
    return o;
  }
  return n.hat ? n.w : null;
}

function erstelle({ wurzel = 'evcc' } = {}) {
  const w = String(wurzel);
  const vorne = `${w}/`;
  const baum = { site: knoten(), loadpoints: knoten(), vehicles: knoten() };
  let anzahl = 0;
  let zeit = null; // Empfang der letzten zählenden Nachricht (ms)
  let status = null;
  let fertig = null; // zwischengespeicherter Zustand

  function nachricht(thema, text, retain, jetztMs) {
    if (typeof thema !== 'string' || !thema.startsWith(vorne)) return;
    const teile = thema.slice(vorne.length).split('/');
    // Befehlsthemen (…/set) sind keine Werte: verwerfen, bevor etwas gespeichert oder die Zeit gesetzt wird
    if (teile[teile.length - 1] === 'set') return;
    const s = typeof text === 'string' ? text : String(text);
    if (teile.length === 1 && teile[0] === 'updated') {
      const sek = ZAHL.test(s) ? Number(s) : NaN;
      // Zeit = updated selbst (höchstens jetzt), nicht der Empfang
      if (Number.isFinite(sek) && jetztMs - sek * 1000 <= GRENZE_MS) zeit = Math.max(zeit || 0, Math.min(sek * 1000, jetztMs));
      return;
    }
    if (teile.length === 1 && teile[0] === 'status') { status = s; return; }
    const oben = baum[teile[0]];
    if (!oben || !Object.prototype.hasOwnProperty.call(baum, teile[0])) return;
    const pfad = teile.slice(1);
    if (pfad.length > MAX_TIEFE) return; // zu tief: verwerfen (sonst scheitert das Bauen)
    if (teile[0] === 'site' && (pfad.length === 0 || AUSGESCHLOSSEN.has(pfad[0]))) return;
    if (pfad.some((x) => BOESE.has(x))) return;
    let n = oben;
    for (const name of pfad) {
      let kind = n.k.get(name);
      if (!kind) {
        if (anzahl >= MAX_THEMEN) return;
        kind = knoten();
        n.k.set(name, kind);
        anzahl++;
      }
      n = kind;
    }
    n.w = wert(s, pfad[pfad.length - 1]);
    n.hat = true;
    fertig = null;
    if (!retain) zeit = jetztMs; // ein frisch veröffentlichter Messwert
  }

  function zustand() {
    if (fertig) return fertig;
    if (!baum.site.k.size && !baum.loadpoints.hat && !baum.loadpoints.k.size && !baum.vehicles.k.size) return null;
    const z = baum.site.k.size ? baue(baum.site) : {};
    const o = Array.isArray(z) || z === null || typeof z !== 'object' ? {} : z;
    if (baum.loadpoints.hat || baum.loadpoints.k.size) o.loadpoints = baue(baum.loadpoints);
    if (baum.vehicles.k.size) o.vehicles = baue(baum.vehicles);
    fertig = o;
    return o;
  }

  return {
    themen: [`${w}/updated`, `${w}/status`, `${w}/site/#`, `${w}/loadpoints/#`, `${w}/vehicles/#`],
    nachricht,
    zustand,
    zeit: () => zeit,
    status: () => status,
  };
}

module.exports = { erstelle };
