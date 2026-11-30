'use strict';
// PV nach Modulfeldern (optional, `pv_felder` in den Einstellungen), nur lesend, alles am Broker der Victron-Anlage über die
// vorhandene Verbindung zur Venus (keine eigene Verbindung, nie darfSenden). Je Wert genau eine Quelle:
// - pvinverter: N/<Kennung>/pvinverter/<i>/Ac/Power (W) und …/Ac/Energy/Forward (kWh, Gesamtzähler; „heute“ bildet der
//   Tageszähler aus dem Stand zu Tagesbeginn, src/tageszaehler.js);
// - solarcharger: N/<Kennung>/solarcharger/<i>/Yield/Power (W) und …/History/Daily/0/Yield (kWh heute);
//   Nutzlast der Venus {"value": …}, die Kennung steht als + im Abo und wird nie gespeichert;
// - opendtu: solar/<Seriennummer>/0/power (W), …/0/yieldday (Wh heute), …/status/reachable (0/1), …/status/last_update
//   (Unix-Zeit in s der letzten Daten vom Wechselrichter); Nutzlast die nackte Zahl als Text. Mehrere Seriennummern je Wert
//   werden zusammengezählt, es zählt, was erreichbar ist. yieldday gilt nur, wenn last_update auf dem heutigen Kalendertag
//   (Ortszeit wie beim Tageszähler) liegt: OpenDTU behält yieldday des Vortags, bis der Wechselrichter morgens aufwacht.
// Der Tagesertrag hängt nicht an der Leistung: solange die Verbindung zur Venus steht, kommt er aus dem Tageszähler bzw.
// History/Daily/0/Yield, auch wenn die Leistung abends null oder alt ist.
// Unter solar/ sendet die App nie etwas (src/schalten.js erlaubt dort nichts). Seriennummern und Instanzen stehen nur in den
// Einstellungen: nie im Stand, nie im Protokoll, nie in Meldungen. Wirft nie.
// Alt: Werte der Venus kommen nur bei Änderung; solange die Verbindung steht und die App die Anlage wach hält (schalter),
// ist ein Wert ohne neue Nachricht nicht alt (wie src/quellen/venus.js: ohne Verbindung werden die Werte geleert). Ohne
// Wachhalten (kein schalter) gilt wie bei den Zellspannungen: alt nach 120 s ohne neue Nachricht. OpenDTU sendet alle paar
// Sekunden (auch nachts, dann reachable 0): ein Gerät ohne neue Nachricht seit 120 s ist alt.

const ALT_MS = 120000;
const ARTEN = ['pvinverter', 'solarcharger', 'opendtu'];
const LAGEN = ['hoch', 'quer'];
const UMRISSE = ['dach', 'first', 'schuppen'];
const MARKEN = ['links', 'mitte', 'klammer'];
const GRENZE = { werte: 16, teile: 24, zellen: 400, sn: 4, umrisse: 8, punkte: 32, felder: 2 }; // höchstens zwei Felder je Wert (Marke mit zwei Ringen, Klammer)
const SN = /^[0-9A-Fa-f]{9,16}$/;
const KENNUNG = /^[^/#+\s]+$/;
const RAND = 64; // so weit dürfen Koordinaten über das Bildmaß hinaus liegen
const BEREICH = { w: [-1e6, 1e6], kwh: [0, 1e9], heute_kwh: [0, 1e4], wh: [0, 1e7] };
const MAX_KWH_JE_KWP = 15; // mehr an einem Tag kann ein PV-Wechselrichter je kWp nicht erzeugen: Zähler getauscht oder Ausreißer
const LU_MAX_S = 4.1e9; // last_update: Unix-Sekunden bis zum Jahr 2099

const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const istZahl = (x) => typeof x === 'number' && Number.isFinite(x);
const istText = (x, max) => typeof x === 'string' && x.trim() !== '' && x.length <= max;
const r3 = (x) => Math.round(x * 1000) / 1000;
const GRAD = Math.PI / 180;

// Ecken eines Teils (Bildmaß): Mitte, Winkel der Oberkante (Grad), Reihen × Spalten gleich großer Zellen, quer = gedreht
function ecken(t, z) {
  const cb = t.lage === 'quer' ? z.h : z.b;
  const ch = t.lage === 'quer' ? z.b : z.h;
  const B = t.spalten * cb + (t.spalten - 1) * z.abstand;
  const H = t.reihen * ch + (t.reihen - 1) * z.abstand;
  const u = [Math.cos(t.winkel * GRAD), Math.sin(t.winkel * GRAD)];
  const v = [-u[1], u[0]];
  const o = [t.mitte[0] - (u[0] * B) / 2 - (v[0] * H) / 2, t.mitte[1] - (u[1] * B) / 2 - (v[1] * H) / 2];
  return [o, [o[0] + u[0] * B, o[1] + u[1] * B], [o[0] + u[0] * B + v[0] * H, o[1] + u[1] * B + v[1] * H], [o[0] + v[0] * H, o[1] + v[1] * H]];
}

// ---------- Prüfung für src/einstellungen.js: Liste der Mängel (nur Pfade, nie Inhalte)
function pruefe(obj) {
  if (!istObjekt(obj) || obj.pv_felder === undefined) return [];
  const p = obj.pv_felder;
  const P = 'pv_felder';
  if (!istObjekt(p)) return [`${P}: muss ein Objekt sein`];
  const m = [];
  if (obj.venus === undefined) m.push(`${P}: braucht venus (Broker der Victron-Anlage)`);
  for (const k of Object.keys(p)) if (!['bild', 'zelle', 'teile', 'umrisse', 'marken', 'werte'].includes(k)) m.push(`${P}.${k}: unbekannter Schlüssel`);
  // Bildmaß
  let bild = null;
  if (!istObjekt(p.bild) || !Number.isInteger(p.bild.b) || !Number.isInteger(p.bild.h) || p.bild.b < 100 || p.bild.b > 4000 || p.bild.h < 100 || p.bild.h > 4000
    || Object.keys(p.bild).some((k) => k !== 'b' && k !== 'h')) m.push(`${P}.bild: braucht b und h als ganze Zahlen von 100 bis 4000`);
  else bild = p.bild;
  const imBild = (q) => Array.isArray(q) && q.length === 2 && istZahl(q[0]) && istZahl(q[1]) && (!bild
    || (q[0] >= -RAND && q[0] <= bild.b + RAND && q[1] >= -RAND && q[1] <= bild.h + RAND));
  const punktFehler = (q) => (imBild(q) ? null : `muss ein Punkt [x, y] aus endlichen Zahlen innerhalb des Bildmaßes (Rand ${RAND}) sein`);
  // Zelle
  let zelle = null;
  const z = p.zelle;
  if (!istObjekt(z) || !istZahl(z.b) || !istZahl(z.h) || !istZahl(z.abstand) || z.b < 1 || z.b > 200 || z.h < 1 || z.h > 200 || z.abstand < 0 || z.abstand > 50
    || Object.keys(z).some((k) => !['b', 'h', 'abstand'].includes(k))) m.push(`${P}.zelle: braucht b und h (1 bis 200) und abstand (0 bis 50)`);
  else zelle = z;
  // Werte
  const felderZuWert = new Map();
  const sns = new Set();
  if (!Array.isArray(p.werte) || p.werte.length === 0) m.push(`${P}.werte: muss eine nicht leere Liste sein`);
  else {
    if (p.werte.length > GRENZE.werte) m.push(`${P}.werte: höchstens ${GRENZE.werte} Einträge`);
    p.werte.forEach((w, i) => {
      const q = `${P}.werte[${i}]`;
      if (!istObjekt(w)) { m.push(`${q}: muss ein Objekt sein`); return; }
      for (const k of Object.keys(w)) if (!['name', 'kwp', 'gruppe', 'felder', 'quelle'].includes(k)) m.push(`${q}.${k}: unbekannter Schlüssel`);
      if (!istText(w.name, 20)) m.push(`${q}.name: muss ein nicht leerer Text mit höchstens 20 Zeichen sein`);
      if (!istText(w.gruppe, 20)) m.push(`${q}.gruppe: muss ein nicht leerer Text mit höchstens 20 Zeichen sein`);
      if (!istZahl(w.kwp) || w.kwp <= 0 || w.kwp > 1000) m.push(`${q}.kwp: muss eine Zahl über 0 bis 1000 sein`);
      if (!Array.isArray(w.felder) || w.felder.length === 0 || w.felder.length > GRENZE.felder || !w.felder.every((f) => Number.isInteger(f) && f >= 1 && f <= 99)) {
        m.push(`${q}.felder: muss eine Liste von 1 bis ${GRENZE.felder} ganzen Zahlen von 1 bis 99 sein (ohne Doppelte)`);
      } else {
        for (const f of w.felder) {
          if (felderZuWert.has(f)) m.push(`${q}.felder: Feld gehört schon zu einem anderen Wert`);
          else felderZuWert.set(f, i);
        }
      }
      const s = w.quelle;
      if (!istObjekt(s) || !ARTEN.includes(s.art)) { m.push(`${q}.quelle.art: muss pvinverter, solarcharger oder opendtu sein`); return; }
      if (s.art === 'opendtu') {
        for (const k of Object.keys(s)) if (k !== 'art' && k !== 'seriennummern') m.push(`${q}.quelle.${k}: unbekannter Schlüssel`);
        const l = s.seriennummern;
        if (!Array.isArray(l) || l.length === 0 || l.length > GRENZE.sn || !l.every((x) => typeof x === 'string' && SN.test(x))) {
          m.push(`${q}.quelle.seriennummern: 1 bis ${GRENZE.sn} Seriennummern aus 9 bis 16 Ziffern oder Hex-Zeichen`);
        } else {
          for (const x of l) {
            const k = x.toLowerCase();
            if (sns.has(k)) m.push(`${q}.quelle.seriennummern: Seriennummer doppelt`);
            sns.add(k);
          }
        }
      } else {
        for (const k of Object.keys(s)) if (k !== 'art' && k !== 'instanz') m.push(`${q}.quelle.${k}: unbekannter Schlüssel`);
        if (!Number.isInteger(s.instanz) || s.instanz < 0 || s.instanz > 9999) m.push(`${q}.quelle.instanz: muss eine ganze Zahl von 0 bis 9999 sein`);
      }
    });
    // dieselbe Quelle zweimal ergäbe doppelte Leistung
    const gesehen = new Set();
    p.werte.forEach((w, i) => {
      if (!istObjekt(w) || !istObjekt(w.quelle) || w.quelle.art === 'opendtu' || !Number.isInteger(w.quelle.instanz)) return;
      const k = `${w.quelle.art}/${w.quelle.instanz}`;
      if (gesehen.has(k)) m.push(`${P}.werte[${i}].quelle: dieselbe Quelle steht schon bei einem anderen Wert`);
      gesehen.add(k);
    });
  }
  // Teile
  const felderMitTeil = new Set();
  if (!Array.isArray(p.teile) || p.teile.length === 0) m.push(`${P}.teile: muss eine nicht leere Liste sein`);
  else {
    if (p.teile.length > GRENZE.teile) m.push(`${P}.teile: höchstens ${GRENZE.teile} Einträge`);
    let zellen = 0;
    p.teile.forEach((t, i) => {
      const q = `${P}.teile[${i}]`;
      if (!istObjekt(t)) { m.push(`${q}: muss ein Objekt sein`); return; }
      for (const k of Object.keys(t)) if (!['feld', 'mitte', 'winkel', 'reihen', 'spalten', 'lage'].includes(k)) m.push(`${q}.${k}: unbekannter Schlüssel`);
      if (!Number.isInteger(t.feld) || !felderZuWert.has(t.feld)) m.push(`${q}.feld: muss ein Feld aus werte sein`);
      else felderMitTeil.add(t.feld);
      const fm = punktFehler(t.mitte);
      if (fm) m.push(`${q}.mitte: ${fm}`);
      if (!istZahl(t.winkel) || t.winkel < -180 || t.winkel > 180) m.push(`${q}.winkel: muss eine Zahl von −180 bis 180 sein`);
      let ok = true;
      for (const k of ['reihen', 'spalten']) if (!Number.isInteger(t[k]) || t[k] < 1 || t[k] > 50) { m.push(`${q}.${k}: muss eine ganze Zahl von 1 bis 50 sein`); ok = false; }
      if (!LAGEN.includes(t.lage)) m.push(`${q}.lage: muss hoch oder quer sein`);
      if (ok) zellen += t.reihen * t.spalten;
      if (ok && !fm && zelle && istZahl(t.winkel) && LAGEN.includes(t.lage) && !ecken(t, zelle).every(imBild)) m.push(`${q}: liegt nicht innerhalb des Bildmaßes (Rand ${RAND})`);
    });
    if (zellen > GRENZE.zellen) m.push(`${P}.teile: höchstens ${GRENZE.zellen} Zellen insgesamt`);
  }
  for (const [f, i] of felderZuWert) if (Array.isArray(p.teile) && !felderMitTeil.has(f)) m.push(`${P}.werte[${i}].felder: jedes Feld braucht mindestens ein Teil`);
  // Umrisse (Zeichnung des Dachs)
  if (p.umrisse !== undefined) {
    if (!Array.isArray(p.umrisse) || p.umrisse.length > GRENZE.umrisse) m.push(`${P}.umrisse: muss eine Liste mit höchstens ${GRENZE.umrisse} Einträgen sein`);
    else {
      p.umrisse.forEach((u, i) => {
        const q = `${P}.umrisse[${i}]`;
        if (!istObjekt(u)) { m.push(`${q}: muss ein Objekt sein`); return; }
        for (const k of Object.keys(u)) if (k !== 'art' && k !== 'punkte') m.push(`${q}.${k}: unbekannter Schlüssel`);
        if (!UMRISSE.includes(u.art)) m.push(`${q}.art: muss dach, first oder schuppen sein`);
        if (!Array.isArray(u.punkte) || u.punkte.length < 2 || u.punkte.length > GRENZE.punkte) m.push(`${q}.punkte: 2 bis ${GRENZE.punkte} Punkte`);
        else if (!u.punkte.every(imBild)) m.push(`${q}.punkte: ${punktFehler(null)}`);
      });
    }
  }
  // Marken: je Wert höchstens eine, benannt über ein Feld des Werts
  if (p.marken !== undefined) {
    if (!Array.isArray(p.marken) || p.marken.length > GRENZE.werte) m.push(`${P}.marken: muss eine Liste mit höchstens ${GRENZE.werte} Einträgen sein`);
    else {
      const werteMitMarke = new Set();
      p.marken.forEach((k, i) => {
        const q = `${P}.marken[${i}]`;
        if (!istObjekt(k)) { m.push(`${q}: muss ein Objekt sein`); return; }
        const erlaubt = k.seite === 'klammer' ? ['feld', 'seite', 'x', 'oben', 'unten'] : ['feld', 'seite', 'an'];
        for (const s of Object.keys(k)) if (!erlaubt.includes(s)) m.push(`${q}.${s}: unbekannter Schlüssel`);
        if (!Number.isInteger(k.feld) || !felderZuWert.has(k.feld)) m.push(`${q}.feld: muss ein Feld aus werte sein`);
        else if (werteMitMarke.has(felderZuWert.get(k.feld))) m.push(`${q}.feld: der Wert hat schon eine Marke`);
        else werteMitMarke.add(felderZuWert.get(k.feld));
        if (!MARKEN.includes(k.seite)) { m.push(`${q}.seite: muss links, mitte oder klammer sein`); return; }
        if (k.seite === 'klammer') {
          if (!istZahl(k.x) || !imBild([k.x, 0])) m.push(`${q}.x: muss eine Zahl innerhalb des Bildmaßes sein`);
          for (const s of ['oben', 'unten']) { const f = punktFehler(k[s]); if (f) m.push(`${q}.${s}: ${f}`); }
        } else {
          const f = punktFehler(k.an);
          if (f) m.push(`${q}.an: ${f}`);
        }
      });
    }
  }
  return m;
}

// ---------- Nutzlasten
function venusWert(text, bereich) {
  let o;
  try { o = JSON.parse(String(text)); } catch { return undefined; }
  if (!istObjekt(o) || !Object.prototype.hasOwnProperty.call(o, 'value')) return undefined;
  const v = o.value;
  if (v === null) return null; // Gerät meldet keinen Wert
  if (!istZahl(v)) return undefined;
  return v < bereich[0] || v > bereich[1] ? null : v;
}
// last_update: ganze Unix-Sekunden als Text (1 bis LU_MAX_S) → ms; sonst undefined (Unsinn, ändert nichts)
function dtuZeit(text) {
  const t = String(text).trim();
  if (!/^\d{1,10}$/.test(t)) return undefined;
  const v = Number(t);
  return v >= 1 && v <= LU_MAX_S ? v * 1000 : undefined;
}
const zwei = (n) => String(n).padStart(2, '0');
const tagVon = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`; };
function dtuZahl(text, bereich) {
  const t = String(text).trim();
  if (!/^-?\d+(\.\d+)?$/.test(t)) return undefined;
  const v = Number(t);
  if (!istZahl(v)) return undefined;
  return v < bereich[0] || v > bereich[1] ? null : v;
}

// Quellen aus den Einstellungen (nur gültige Einträge), intern mit Instanzen und Seriennummern
function quellenAus(konf) {
  const werte = istObjekt(konf) && Array.isArray(konf.werte) ? konf.werte : [];
  return werte.map((w) => {
    const s = istObjekt(w) && istObjekt(w.quelle) ? w.quelle : {};
    if ((s.art === 'pvinverter' || s.art === 'solarcharger') && Number.isInteger(s.instanz) && s.instanz >= 0 && s.instanz <= 9999) return { art: s.art, instanz: String(s.instanz) };
    if (s.art === 'opendtu' && Array.isArray(s.seriennummern)) return { art: 'opendtu', sn: s.seriennummern.filter((x) => typeof x === 'string' && SN.test(x)).slice(0, GRENZE.sn) };
    return { art: null };
  });
}

// erstelle({pv_felder, wach}) → {themen, nachricht(thema, text, retain, jetzt), werte(), leere()}
// wach: die App hält die Anlage wach (schalter eingerichtet)
function erstelle({ pv_felder: konf, wach = false } = {}) {
  const quellen = quellenAus(konf);
  let zustand;
  const leer = () => quellen.map((q) => (q.art === 'opendtu'
    ? { geraete: q.sn.map(() => ({ w: null, wh: null, erreichbar: null, lu: null, pt: null, rt: null, t: null, da: false })) }
    : { w: null, w_t: null, zaehler: null, heute: null }));
  zustand = leer();

  const themen = [];
  for (const q of quellen) {
    if (q.art === 'pvinverter') themen.push(`N/+/pvinverter/${q.instanz}/Ac/Power`, `N/+/pvinverter/${q.instanz}/Ac/Energy/Forward`);
    else if (q.art === 'solarcharger') themen.push(`N/+/solarcharger/${q.instanz}/Yield/Power`, `N/+/solarcharger/${q.instanz}/History/Daily/0/Yield`);
    else if (q.art === 'opendtu') for (const sn of q.sn) themen.push(`solar/${sn}/0/power`, `solar/${sn}/0/yieldday`, `solar/${sn}/status/reachable`, `solar/${sn}/status/last_update`);
  }

  function nachricht(thema, text, retain, jetzt) {
    try {
      if (typeof thema !== 'string' || !istZahl(jetzt)) return;
      const t = thema.split('/');
      if (t[0] === 'N' && t.length >= 6 && KENNUNG.test(t[1])) {
        const ende = t.slice(4).join('/');
        quellen.forEach((q, i) => {
          if (q.art !== t[2] || q.instanz !== t[3]) return;
          const z = zustand[i];
          if (ende === (q.art === 'pvinverter' ? 'Ac/Power' : 'Yield/Power')) {
            const v = venusWert(text, BEREICH.w);
            if (v === undefined) return;
            z.w = v;
            if (!retain) z.w_t = jetzt;
          } else if (q.art === 'pvinverter' && ende === 'Ac/Energy/Forward') {
            const v = venusWert(text, BEREICH.kwh);
            if (v !== undefined) z.zaehler = v;
          } else if (q.art === 'solarcharger' && ende === 'History/Daily/0/Yield') {
            const v = venusWert(text, BEREICH.heute_kwh);
            if (v !== undefined) z.heute = v;
          }
        });
        return;
      }
      if (t[0] !== 'solar' || t.length !== 4) return;
      const ende = `${t[2]}/${t[3]}`;
      const sn = t[1].toLowerCase(); // Seriennummern ohne Groß-/Kleinschreibung vergleichen
      quellen.forEach((q, i) => {
        if (q.art !== 'opendtu') return;
        q.sn.forEach((x, j) => {
          if (x.toLowerCase() !== sn) return;
          const g = zustand[i].geraete[j];
          if (ende === 'status/last_update') { // Zeit der letzten Daten, kein Lebenszeichen der Leistung
            const v = dtuZeit(text);
            if (v !== undefined) g.lu = v;
            return;
          }
          if (ende === '0/power') { const v = dtuZahl(text, BEREICH.w); if (v === undefined) return; g.w = v; if (!retain) g.pt = jetzt; } else if (ende === '0/yieldday') { const v = dtuZahl(text, BEREICH.wh); if (v === undefined) return; g.wh = v; } else if (ende === 'status/reachable') {
            const s = String(text).trim();
            if (s !== '0' && s !== '1') return;
            g.erreichbar = s === '1';
            if (!retain) g.rt = jetzt;
          } else return;
          g.da = true;
          if (!retain) g.t = jetzt;
        });
      });
    } catch { /* nie stören */ }
  }

  return {
    themen,
    nachricht,
    wach: !!wach,
    werte: () => JSON.parse(JSON.stringify(zustand)),
    // Verbindung weg: nichts Altes stehen lassen
    leere() { zustand = leer(); },
  };
}

// Zählerstände für den Tageszähler: {"pvinverter/<i>": kWh | null}; null ohne Verbindung (dann ist der Stand nicht sicher aktuell)
function zaehlerstaende(konf, roh) {
  const aus = {};
  try {
    const r = istObjekt(roh) ? roh : {};
    const liste = Array.isArray(r.werte) ? r.werte : [];
    quellenAus(konf).forEach((q, i) => {
      if (q.art !== 'pvinverter') return;
      const z = istObjekt(liste[i]) ? liste[i].zaehler : null;
      aus[`pvinverter/${q.instanz}`] = r.verbunden === true && istZahl(z) ? z : null;
    });
  } catch { /* nie stören */ }
  return aus;
}

// Die Zeichnung ändert sich nie: einmal je Einstellungen berechnen (nur die Geometrie, ohne Quellen)
const zeichnungen = new WeakMap();
function zeichnung(konf) {
  if (zeichnungen.has(konf)) return zeichnungen.get(konf);
  const rr = (q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100];
  const z = {
    bild: { b: konf.bild.b, h: konf.bild.h },
    zelle: { b: konf.zelle.b, h: konf.zelle.h, abstand: konf.zelle.abstand },
    teile: konf.teile.map((t) => ({ feld: t.feld, mitte: rr(t.mitte), winkel: Math.round(t.winkel * 10000) / 10000, reihen: t.reihen, spalten: t.spalten, lage: t.lage })),
    umrisse: (Array.isArray(konf.umrisse) ? konf.umrisse : []).map((u) => ({ art: u.art, punkte: u.punkte.map(rr) })),
    marken: (Array.isArray(konf.marken) ? konf.marken : []).map((k) => (k.seite === 'klammer'
      ? { feld: k.feld, seite: 'klammer', x: Math.round(k.x * 100) / 100, oben: rr(k.oben), unten: rr(k.unten) }
      : { feld: k.feld, seite: k.seite, an: rr(k.an) })),
  };
  zeichnungen.set(konf, z);
  return z;
}

// detail.pv.felder aus den Einstellungen, den Rohwerten (werte() + verbunden + wach) und „heute“ des Tageszählers
// ({"pvinverter/<i>": kWh | null}); ohne pv_felder null. Ohne Instanzen und Seriennummern.
function stand(konf, roh, heute, jetzt) {
  if (!istObjekt(konf) || !Array.isArray(konf.werte)) return null;
  const r = istObjekt(roh) ? roh : {};
  const verbunden = r.verbunden === true;
  const wach = r.wach === true;
  const liste = Array.isArray(r.werte) ? r.werte : [];
  const hz = istObjekt(heute) ? heute : {};
  const quellen = quellenAus(konf);
  const werte = konf.werte.map((w, i) => {
    const q = quellen[i];
    const z = istObjekt(liste[i]) ? liste[i] : {};
    let watt = null;
    let kwh = null;
    let alt = true;
    let teil = false;
    if (verbunden && (q.art === 'pvinverter' || q.art === 'solarcharger')) {
      const frisch = wach || (istZahl(z.w_t) && jetzt - z.w_t <= ALT_MS && z.w_t - jetzt <= ALT_MS);
      if (istZahl(z.w) && frisch) {
        alt = false;
        watt = Math.max(0, z.w);
      }
      // Tagesertrag unabhängig von der Leistung (abends meldet die Venus die Leistung oft ohne Wert)
      const h = q.art === 'pvinverter' ? hz[`pvinverter/${q.instanz}`] : z.heute;
      kwh = istZahl(h) && h >= 0 ? h : null;
      if (q.art === 'pvinverter' && kwh !== null && kwh > w.kwp * MAX_KWH_JE_KWP) kwh = null; // unglaubwürdig
    } else if (verbunden && q.art === 'opendtu') {
      const gs = (Array.isArray(z.geraete) ? z.geraete : []).filter(istObjekt);
      const frisch = (x) => istZahl(x) && jetzt - x <= ALT_MS && x - jetzt <= ALT_MS;
      // je Gerät: erreichbar 0 → 0 W; frische Leistung → Leistung; sonst (auch erreichbar ohne frische Leistung) zählt es nicht
      const ws = gs.map((g) => (frisch(g.rt) && g.erreichbar === false ? 0 : frisch(g.pt) && istZahl(g.w) ? Math.max(0, g.w) : null));
      const zaehlt = ws.filter(istZahl);
      if (zaehlt.length) {
        alt = false;
        watt = zaehlt.reduce((a, x) => a + x, 0);
        // bei mehreren Geräten fehlt eines, wenn weder eine frische erreichbar-Meldung noch eine frische Leistung da ist
        teil = gs.length > 1 && gs.some((g) => !frisch(g.rt) && !frisch(g.pt));
      }
      // Tagesertrag je Gerät nur mit last_update von heute (Vortag: 0, ohne last_update: nicht zählen)
      const heute = tagVon(jetzt);
      const whs = gs.map((g) => (istZahl(g.wh) && istZahl(g.lu) ? (tagVon(g.lu) === heute ? g.wh : 0) : null)).filter(istZahl);
      kwh = whs.length ? whs.reduce((a, x) => a + x, 0) / 1000 : null;
    }
    const kwp = w.kwp;
    return {
      name: w.name,
      gruppe: w.gruppe,
      felder: [...w.felder],
      kwp,
      w: watt === null ? null : Math.round(watt),
      heute_kwh: kwh === null ? null : r3(kwh),
      anteil: watt === null ? null : Math.round(Math.min(1, Math.max(0, watt / (kwp * 1000))) * 10000) / 10000,
      alt,
      teil,
    };
  });
  const da = werte.filter((x) => x.w !== null);
  const hs = werte.map((x) => x.heute_kwh).filter(istZahl);
  return {
    summe_w: da.length ? da.reduce((a, x) => a + x.w, 0) : null,
    heute_kwh: hs.length ? r3(hs.reduce((a, x) => a + x, 0)) : null,
    kwp: Math.round(werte.reduce((a, x) => a + x.kwp, 0) * 100) / 100,
    werte,
    zeichnung: zeichnung(konf),
  };
}

module.exports = { pruefe, erstelle, zaehlerstaende, stand, ecken, ALT_MS, GRENZE };
