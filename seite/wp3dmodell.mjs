// Ansicht „Wärmepumpe“ in echtem 3D: reine Rechnung ohne DOM (Modell, Matrizen, Kamera, Lage der Ankerpunkte im Bild,
// Ziehen mit Nachlauf und Rückkehr, Lichtpunkte). Gezeichnet wird in wp3d.mjs.
// Welt in Metern, z nach oben; Matrizen als Float32Array, Spalten zuerst (wie WebGL sie erwartet).

// ---------- Modell (seite/bild/wp/modell.bin; Zahlen aus dem Paket modell.json, die JSON wird nicht ausgeliefert)
// Je Ecke 10 Bytes: Lage in Millimetern Int16 ×3 (Versatz 0), Normale Int8 ×3 mit 127 = 1 (Versatz 6), Stoffnummer Uint8 (Versatz 9).
// Dreiecke ohne Index: erst die festen Teile, dann der Lüfter.
export const MODELL = Object.freeze({
  weg: '/bild/wp/modell.bin',
  bytesJeEcke: 10,
  ecken: Object.freeze({ fest: 17868, luefter: 9012 }),
  bytes: 268800,
  stoffe: Object.freeze(['anthrazit', 'schwarz', 'innen', 'fluegel', 'silber', 'weiss', 'vorlauf', 'ruecklauf']),
  achse: Object.freeze([-0.15, -0.16, 0.5405]), // Drehachse des Lüfters, parallel zu y
  anker: Object.freeze({
    vor_von: Object.freeze([0.49, 0, 0.78]), vor_bis: Object.freeze([2.63, 0, 0.78]),
    rue_von: Object.freeze([0.49, 0, 0.3]), rue_bis: Object.freeze([2.63, 0, 0.3]),
    geraet: Object.freeze([0, 0, 0]), hk: Object.freeze([3.05, 0, 0]),
  }),
  ziel: Object.freeze([1.5, 0, 0.52]),
  kamera: Object.freeze([2.2, -8.6, 1.9]),
  brennweite: 70, // mm bei 36 mm Bildbreite
});

// Teile der Binärdatei: erste Ecke und Zahl der Ecken je Teil; wirft bei falscher Länge
export function teileDesModells(laenge) {
  if (laenge !== MODELL.bytes) throw new Error(`Modell: ${laenge} statt ${MODELL.bytes} Bytes`);
  return { fest: { erste: 0, anzahl: MODELL.ecken.fest }, luefter: { erste: MODELL.ecken.fest, anzahl: MODELL.ecken.luefter } };
}
// Eine Ecke lesen (für Prüfungen): Lage in Metern, Normale, Stoffnummer
export function ecke(dv, i) {
  const o = i * MODELL.bytesJeEcke;
  return {
    p: [dv.getInt16(o, true) / 1000, dv.getInt16(o + 2, true) / 1000, dv.getInt16(o + 4, true) / 1000],
    n: [dv.getInt8(o + 6) / 127, dv.getInt8(o + 7) / 127, dv.getInt8(o + 8) / 127],
    s: dv.getUint8(o + 9),
  };
}

// ---------- Entwurfsfläche 1280 × 800: das bisherige Bild (1800 × 620) lag bei x 40, y 172 mit Breite 1200
export const BILD = Object.freeze({ x: 40, y: 172, breite: 1200, hoehe: 620 * 1200 / 1800 });
// Hauptpunkt (Bildmitte des gerenderten Bildes) und Brennweite in Entwurfspixeln (36 mm Bildbreite = 1200 px)
export const HAUPT = Object.freeze({ x: BILD.x + BILD.breite / 2, y: BILD.y + BILD.hoehe / 2 });
export const F_PX = BILD.breite * MODELL.brennweite / 36;
// Zeichenfläche: ganze Breite, von der Linie unter dem Kopf (y 86) bis zur Linie über der unteren Reihe (y 606)
export const FLAECHE = Object.freeze({ x: 0, y: 86, b: 1280, h: 520 });
// Ziehen nur auf der Fläche der Anlage (wie das bisherige Bild; Kopf, Pille und untere Reihe bleiben frei)
export const ZIEHFLAECHE = Object.freeze({ x0: BILD.x, x1: BILD.x + BILD.breite, y0: BILD.y, y1: BILD.y + BILD.hoehe });
// Umriss der Anlage (Meter; drei Quader um Gerät, Rohre und Heizkörper, sie enthalten alle Ecken des Modells) und der Rahmen,
// in dem sie im Bild ganz bleiben soll: dreht man sie so, dass sie über den Rahmen hinausreichte (ein Ende kommt nah), wird
// das Bild verschoben und nötigenfalls verkleinert statt abgeschnitten. In der Ausgangslage passt sie (deckungsgleich mit dem
// früheren Bild).
export const UMRISS = Object.freeze([
  Object.freeze({ min: Object.freeze([-0.52, -0.25, 0]), max: Object.freeze([0.5, 0.25, 1.05]) }),
  Object.freeze({ min: Object.freeze([0.5, -0.05, 0.26]), max: Object.freeze([2.63, 0.05, 0.82]) }),
  Object.freeze({ min: Object.freeze([2.6, -0.05, 0]), max: Object.freeze([3.49, 0.05, 0.89]) }),
]);
export const RAHMEN = Object.freeze({ x0: 16, x1: 1264, y0: 150, y1: 600 }); // oben bleibt der Satz weitgehend frei

// ---------- Vektoren und Matrizen
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function mal(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
export function blick(auge, ziel, oben) {
  const f = norm(sub(ziel, auge)); const s = norm(kreuz(f, oben)); const u = kreuz(s, f);
  return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -punkt(s, auge), -punkt(u, auge), punkt(f, auge), 1]);
}
export function kegel(l, r, b, t, n, f) {
  return new Float32Array([2 * n / (r - l), 0, 0, 0, 0, 2 * n / (t - b), 0, 0, (r + l) / (r - l), (t + b) / (t - b), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]);
}
export const EINHEIT = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

// ---------- Kamera: Gieren (um die senkrechte Achse durch das Ziel) und Neigen (Höhe über der Waagrechten), Abstand fest
const V0 = sub(MODELL.kamera, MODELL.ziel);
export const ABSTAND = Math.hypot(V0[0], V0[1], V0[2]);
export const AZ0 = Math.atan2(V0[1], V0[0]);
export const EL0 = Math.asin(V0[2] / ABSTAND);
// Grenzen der Höhe: knapp unter der Waagrechten bis fast senkrecht von oben
export const EL_MIN = -0.06;
export const EL_MAX = 1.4;
const NAH = 1; const FERN = 30;

export const grenzeNick = (nick) => Math.max(EL_MIN - EL0, Math.min(EL_MAX - EL0, nick));

// Lage des Bildes so, dass der Umriss im Rahmen bleibt: erst verschieben (wenn er hineinpasst), sonst zusätzlich verkleinern
// (Maßstab höchstens 1). Ecken mit der Blickmatrix in Bildpixel um den Hauptpunkt. Gibt {s, dx, dy} zurück; passt der Umriss
// (wie in der Ausgangslage), ist es {1, 0, 0}.
export function einpassen(v) {
  let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (let i = 0; i < 8 * UMRISS.length; i++) {
    const U = UMRISS[i >> 3];
    const p = [(i & 1 ? U.max : U.min)[0], (i & 2 ? U.max : U.min)[1], (i & 4 ? U.max : U.min)[2]];
    const xc = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12];
    const yc = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13];
    const zc = Math.max(NAH, -(v[2] * p[0] + v[6] * p[1] + v[10] * p[2] + v[14]));
    const dx = F_PX * xc / zc; const dy = -F_PX * yc / zc;
    x0 = Math.min(x0, dx); x1 = Math.max(x1, dx); y0 = Math.min(y0, dy); y1 = Math.max(y1, dy);
  }
  const rx0 = RAHMEN.x0 - HAUPT.x; const rx1 = RAHMEN.x1 - HAUPT.x; const ry0 = RAHMEN.y0 - HAUPT.y; const ry1 = RAHMEN.y1 - HAUPT.y;
  const s = Math.min(1, (rx1 - rx0) / Math.max(1e-9, x1 - x0), (ry1 - ry0) / Math.max(1e-9, y1 - y0));
  const schieb = (a, b, r0, r1) => (s * a < r0 ? r0 - s * a : s * b > r1 ? r1 - s * b : 0);
  return { s, dx: schieb(x0, x1, rx0, rx1), dy: schieb(y0, y1, ry0, ry1) };
}

export function kamera(gier, nick) {
  const el = EL0 + grenzeNick(nick); const az = AZ0 + gier; const Z = MODELL.ziel;
  const auge = [Z[0] + ABSTAND * Math.cos(el) * Math.cos(az), Z[1] + ABSTAND * Math.cos(el) * Math.sin(az), Z[2] + ABSTAND * Math.sin(el)];
  const v = blick(auge, Z, [0, 0, 1]);
  const e = einpassen(v);
  const k = NAH / (F_PX * e.s); const hx = HAUPT.x + e.dx; const hy = HAUPT.y + e.dy;
  const pr = kegel((FLAECHE.x - hx) * k, (FLAECHE.x + FLAECHE.b - hx) * k, -(FLAECHE.y + FLAECHE.h - hy) * k, (hy - FLAECHE.y) * k, NAH, FERN);
  return { auge, vp: mal(pr, v), s: e.s, dx: e.dx, dy: e.dy };
}

// Weltpunkt → Entwurfsfläche (Pixel der Bühne 1280 × 800)
export function bild(vp, p) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return [FLAECHE.x + (x / w * 0.5 + 0.5) * FLAECHE.b, FLAECHE.y + (0.5 - y / w * 0.5) * FLAECHE.h];
}
// alle Ankerpunkte im Bild
export function anker(vp) {
  const p = {};
  for (const k in MODELL.anker) p[k] = bild(vp, MODELL.anker[k]);
  return p;
}
export const HEIM = Object.freeze(anker(kamera(0, 0).vp));

// Verschiebung der Texte gegenüber der Ausgangslage: Vorlauf- und Rücklaufzahl hängen am im Bild linken Ende ihres Rohrs
// (von hinten gesehen ist das das andere Ende), die Arbeitszahl dazwischen, Strom am Fuß des Geräts, „Heizstab …“ am Fuß
// des Heizkörpers. Damit alles lesbar bleibt: Vorlauf und Rücklauf rücken nie näher als TEXT_ABSTAND zusammen (von oben
// gesehen liegen die Rohre fast übereinander), und kein Block verlässt TEXTRAHMEN (Kopf und untere Reihe bleiben frei).
// Umriss je Block in der Ausgangslage (Entwurfspixel, etwas großzügig): Vorlauf, Arbeitszahl/Wärme, Rücklauf, Strom, Heizstab
export const TEXTBLOECKE = Object.freeze({
  tv: Object.freeze([420, 238, 650, 304]), tm: Object.freeze([420, 352, 850, 404]), tr: Object.freeze([420, 444, 650, 516]),
  ts: Object.freeze([80, 548, 280, 586]), hk: Object.freeze([1000, 562, 1120, 584]),
});
export const TEXTRAHMEN = Object.freeze({ x0: 16, y0: 92, x1: 1264, y1: 600 });
export const TEXT_ABSTAND = 150; // Grundlinie Vorlauf → Rücklauf, mindestens (Ausgangslage 212)
const GRUND_ABSTAND = TEXTBLOECKE.tr[1] - TEXTBLOECKE.tv[1];
function imRahmen(d, b) {
  const R = TEXTRAHMEN;
  const x = Math.max(R.x0 - b[0], Math.min(R.x1 - b[2], d[0]));
  const y = Math.max(R.y0 - b[1], Math.min(R.y1 - b[3], d[1]));
  return [x, y];
}
export function textVersatz(p) {
  const links = (a, b) => (p[a][0] <= p[b][0] ? p[a] : p[b]);
  const ab = (q, k) => [q[0] - HEIM[k][0], q[1] - HEIM[k][1]];
  let tv = ab(links('vor_von', 'vor_bis'), 'vor_von');
  let tr = ab(links('rue_von', 'rue_bis'), 'rue_von');
  const fehlt = TEXT_ABSTAND - (GRUND_ABSTAND + tr[1] - tv[1]);
  if (fehlt > 0) { tv = [tv[0], tv[1] - fehlt / 2]; tr = [tr[0], tr[1] + fehlt / 2]; }
  // erst gemeinsam in den Rahmen (der Abstand bleibt), dann jeder Block für sich
  const oben = TEXTRAHMEN.y0 - TEXTBLOECKE.tv[1] - tv[1]; const unten = tr[1] + TEXTBLOECKE.tr[3] - TEXTRAHMEN.y1;
  if (oben > 0) { tv = [tv[0], tv[1] + oben]; tr = [tr[0], tr[1] + oben]; } else if (unten > 0) { tv = [tv[0], tv[1] - unten]; tr = [tr[0], tr[1] - unten]; }
  const tm = [(tv[0] + tr[0]) / 2, (tv[1] + tr[1]) / 2];
  const B = TEXTBLOECKE;
  return { tv: imRahmen(tv, B.tv), tr: imRahmen(tr, B.tr), tm: imRahmen(tm, B.tm), ts: imRahmen(ab(p.geraet, 'geraet'), B.ts), hk: imRahmen(ab(p.hk, 'hk'), B.hk) };
}

// ---------- Lüfter: im Uhrzeigersinn von vorn, eine Umdrehung in 1,5 s; Drehung um seine Achse (parallel zu y)
export const LUEFTER_S = 1.5;
export function luefterMatrix(T) {
  const w = -(((T / LUEFTER_S) % 1) * 2 * Math.PI); const c = Math.cos(w); const s = Math.sin(w); const A = MODELL.achse;
  return new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, A[0] - c * A[0] + s * A[2], 0, A[2] - s * A[0] - c * A[2], 1]);
}

// ---------- Lichtpunkte: je Rohr vier, ein Durchlauf in 2,6 s; Vorlauf vom Gerät zum Heizkörper, Rücklauf zurück; an den
// Enden ein- und ausgeblendet. Ellipse 44 × 18 entlang des Rohrs (kürzer, wenn das Rohr im Bild kurz erscheint).
export const PUNKT_S = 2.6;
export const PUNKTE = 4;
export function lichtpunkte(T, p) {
  const aus = [];
  for (const r of [{ a: p.vor_von, b: p.vor_bis, art: 0, weg: 1 }, { a: p.rue_von, b: p.rue_bis, art: 1, weg: -1 }]) {
    const dx = r.b[0] - r.a[0]; const dy = r.b[1] - r.a[1];
    const lang = Math.hypot(dx, dy); const wi = Math.atan2(dy, dx);
    const rx = Math.max(6, 22 * Math.min(1, lang / 550));
    for (let n = 0; n < PUNKTE; n++) {
      let u = ((T / PUNKT_S + n / PUNKTE) % 1 + 1) % 1;
      if (r.weg < 0) u = 1 - u;
      aus.push({ x: r.a[0] + dx * u, y: r.a[1] + dy * u, rx, ry: 9, wi, deckkraft: Math.min(1, Math.min(u, 1 - u) / 0.08), art: r.art });
    }
  }
  return aus;
}

// ---------- Ziehen, Nachlauf, Rückkehr. Lage: {gier, nick, vg, vn (rad/s), ziehen, zuletzt (ms der letzten Berührung)}
export const GIER_JE_PX = 0.008; // waagrecht: frei ganz herum
export const NICK_JE_PX = 0.006; // senkrecht: in den Grenzen der Höhe
export const RUECK_MS = 4000; // nach 4 s ohne Berührung zurück in die Ausgangslage
const DAEMPFUNG = 4.35; // Nachlauf: 0,93 je Bild bei 60 Bildern je Sekunde
const RUECK_TEMPO = 3.7; // Rückkehr: etwa 6 % des Rests je Bild bei 60 Bildern je Sekunde
const V_MIN = 0.02; // rad/s: darunter steht der Nachlauf
const NAH_HEIM = 0.0015;
export const ruhelage = () => ({ gier: 0, nick: 0, vg: 0, vn: 0, ziehen: false, zuletzt: 0, bewegt: 0 });

export function beginne(l, jetzt) { return { ...l, ziehen: true, vg: 0, vn: 0, zuletzt: jetzt, bewegt: jetzt }; }
// dx, dy in Pixeln der Entwurfsfläche; dt in s seit der vorigen Bewegung
export function ziehe(l, dx, dy, dt, jetzt) {
  const dg = -dx * GIER_JE_PX;
  const nick = grenzeNick(l.nick + dy * NICK_JE_PX);
  const dn = nick - l.nick;
  const t = Math.max(0.008, dt);
  return { ...l, gier: l.gier + dg, nick, vg: 0.5 * l.vg + 0.5 * dg / t, vn: 0.5 * l.vn + 0.5 * dn / t, zuletzt: jetzt, bewegt: jetzt };
}
// Loslassen: hielt der Finger zuletzt still, gibt es keinen Nachlauf
export function lasse(l, jetzt) {
  const still = jetzt - l.bewegt > 80;
  return { ...l, ziehen: false, vg: still ? 0 : l.vg, vn: still ? 0 : l.vn, zuletzt: jetzt };
}
export const daheim = (l) => l.gier === 0 && l.nick === 0;
// Ein Schritt der Zeit dt (s): Nachlauf, dann nach RUECK_MS weich zurück (Gieren zum nächsten ganzen Umlauf)
export function lauf(l, dt, jetzt) {
  if (l.ziehen) return l;
  const n = { ...l };
  const d = Math.max(0, Math.min(0.1, dt));
  if (n.vg !== 0 || n.vn !== 0) {
    n.gier += n.vg * d;
    const nick = grenzeNick(n.nick + n.vn * d);
    if (nick !== n.nick + n.vn * d) n.vn = 0;
    n.nick = nick;
    const f = Math.exp(-DAEMPFUNG * d);
    n.vg *= f; n.vn *= f;
    if (Math.abs(n.vg) < V_MIN) n.vg = 0;
    if (Math.abs(n.vn) < V_MIN) n.vn = 0;
  }
  if (jetzt - n.zuletzt >= RUECK_MS && !daheim(n)) {
    const g0 = Math.round(n.gier / (2 * Math.PI)) * 2 * Math.PI;
    const f = 1 - Math.exp(-RUECK_TEMPO * d);
    n.gier += (g0 - n.gier) * f; n.nick += (0 - n.nick) * f;
    n.vg = 0; n.vn = 0;
    if (Math.abs(n.gier - g0) < NAH_HEIM && Math.abs(n.nick) < NAH_HEIM) { n.gier = 0; n.nick = 0; }
  }
  return n;
}
// Braucht die Lage weitere Bilder? (Ziehen, Nachlauf, Rückkehr läuft); sonst, wann die Rückkehr beginnt (ms) oder null
export const inBewegung = (l, jetzt) => l.ziehen || l.vg !== 0 || l.vn !== 0 || (!daheim(l) && jetzt - l.zuletzt >= RUECK_MS);
export const rueckkehrAb = (l) => (daheim(l) ? null : l.zuletzt + RUECK_MS);

// Pixel der Zeichenfläche: Gerätepixel, höchstens Faktor 2 je Entwurfspixel des Fensters
export const pufferMass = (massstab, dpr) => {
  const f = Math.max(0.1, Math.min(2, (Number(massstab) || 1) * Math.min(2, Math.max(1, Number(dpr) || 1))));
  return { b: Math.round(FLAECHE.b * f), h: Math.round(FLAECHE.h * f) };
};

// Blickwinkel aus der Adresse (&dreh=<gier>,<nick> in Grad; nur für Standbilder): [gier, nick] in rad oder null
export function drehAus(text) {
  const m = /^(-?[0-9]{1,4}(?:\.[0-9]{1,3})?),(-?[0-9]{1,3}(?:\.[0-9]{1,3})?)$/.exec(String(text || ''));
  if (!m) return null;
  return [parseFloat(m[1]) * Math.PI / 180, grenzeNick(parseFloat(m[2]) * Math.PI / 180)];
}
