// Übersicht als 3D-Bühne (Variante B der Probe stern.py, STIL=ring NEIG=44): reine Rechnung ohne DOM. Kamera, Strahl durch
// einen Bildpunkt auf eine waagrechte Ebene, Lage aller Teile, Geometrie als Zahlenfelder, Farben je Zustand, Perlen aus der
// Punktrechnung. Gezeichnet wird in stern3d.mjs. Welt wie in der Probe (Kamera 24 Einheiten vor dem Ziel), z nach oben.
// Jedes Teil wird per Strahl durch seinen 2D-Bildpunkt gesetzt: so liegt es im Bild genau dort, wo heute das 2D-Teil liegt.
import { mal, blick, kegel } from './wp3dmodell.mjs';
import { FARBE } from './modell.mjs';

// ---------- Kamera: 44° von senkrecht, Brennweite 120 mm auf 36 mm Sensorbreite bei 1280 px Bildbreite, Hauptpunkt in der Bildmitte
export const KAMERA = Object.freeze({ neigung: 44, brennweite: 120, sensor: 36, abstand: 24 });
export const BILD = Object.freeze({ b: 1280, h: 800 });
export const F_PX = KAMERA.brennweite / KAMERA.sensor * BILD.b;
export const HAUPT = Object.freeze({ x: BILD.b / 2, y: BILD.h / 2 });
const N = KAMERA.neigung * Math.PI / 180;
export const AUGE = Object.freeze([0, -Math.sin(N) * KAMERA.abstand, Math.cos(N) * KAMERA.abstand]);
const VOR = [0, Math.sin(N), -Math.cos(N)]; // Blickrichtung
const RECHTS = [1, 0, 0];
const OBEN = [0, Math.cos(N), Math.sin(N)];

// ---------- Stern der 2D-Übersicht (wie stern.mjs: Mitte M, Abstand R, Ring r; Winkel 0 = rechts, im Uhrzeigersinn)
export const STERN = Object.freeze({ M: Object.freeze({ x: 384, y: 440 }), R: 222, r: 54 });
export const WINKEL = Object.freeze({ pv: -90, akku: -30, netz: 30, wp: 90, wall: 150, haus: 210 });
export const IDS = Object.freeze(Object.keys(WINKEL));

// ---------- Zeichenfläche: unter dem Kopf (Linie bei y 84) bis unten, links bis vor die rechte Spalte (ab x 760 bleibt es schwarz)
export const FLAECHE = Object.freeze({ x: 0, y: 86, b: 760, h: 714 });
// Pixel der Zeichenfläche: Gerätepixel, höchstens Faktor 2 je Entwurfspixel (wie in den 3D-Ansichten)
export const pufferMass = (massstab, dpr) => {
  const f = Math.max(0.1, Math.min(2, (Number(massstab) || 1) * Math.min(2, Math.max(1, Number(dpr) || 1))));
  return { b: Math.round(FLAECHE.b * f), h: Math.round(FLAECHE.h * f), f };
};

// ---------- Maße in Bildpunkten der 2D-Übersicht (am Ort des Teils mit dem Maßstab dort in Welt-Einheiten umgerechnet);
// Ringmaße als Anteil von r wie in der Probe
export const MASS = Object.freeze({
  metallR: 0.9, metallQ: 0.12, // dicker dunkler Metallring (Torus), liegt auf dem Boden
  bandQ: 0.035, bandZ: 1.95, // leuchtendes Band darauf (Höhe der Mitte in Vielfachen von metallQ)
  innenR: 0.8, innenZ: 0.25, // flache dunkle Scheibe innen (Höhe in Bildpunkten)
  speicheQ: 2.0, speicheZ: 2.4, speicheAb: 0.97, // Rohr: Halbmesser, Höhe der Achse, Beginn im Metallring (Anteil von r)
  nabeR: 10, nabeZ: 7, nabeScheibeR: 13, nabeScheibeH: 2,
  boden: 2.2, bodenAus: Object.freeze([1.25, 1.75]), // Boden: Halbmesser und weiches Ausblenden ins Schwarze (Vielfache von R)
});

// ---------- Vektoren
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Strahl von der Kamera durch den Bildpunkt (px, py) der Entwurfsfläche
export function strahl(px, py) {
  const a = (px - HAUPT.x) / F_PX; const b = -(py - HAUPT.y) / F_PX;
  return { o: AUGE, d: norm([RECHTS[0] * a + OBEN[0] * b + VOR[0], RECHTS[1] * a + OBEN[1] * b + VOR[1], RECHTS[2] * a + OBEN[2] * b + VOR[2]]) };
}
// Schnitt dieses Strahls mit der waagrechten Ebene in der Höhe z
export function aufHoehe(px, py, z) {
  const { o, d } = strahl(px, py);
  const t = (z - o[2]) / d[2];
  return [o[0] + d[0] * t, o[1] + d[1] * t, z];
}
export const tiefe = (p) => punkt(sub(p, AUGE), VOR);
// Welt-Einheiten je Bildpunkt an der Stelle p (Tiefe entlang der Blickrichtung)
export const massstab = (p) => tiefe(p) / F_PX;
// Weltpunkt → Entwurfsfläche (Bildpunkte 1280 × 800)
export function bild(p) {
  const q = sub(p, AUGE); const t = punkt(q, VOR);
  return [HAUPT.x + F_PX * punkt(q, RECHTS) / t, HAUPT.y - F_PX * punkt(q, OBEN) / t];
}
// Ein Bildpunkt um h Bildpunkte über dem Boden: der Maßstab hängt an der Tiefe, die Tiefe an der Höhe – zweimal nachgerechnet
function inHoehe(px, py, hPx) {
  let p = aufHoehe(px, py, 0);
  for (let i = 0; i < 4; i++) p = aufHoehe(px, py, hPx * massstab(p));
  return p;
}

// Nabe auf dem Boden und der Maßstab dort (die Probe rechnet Speichen, Perlen und Nabe damit)
export const NABE_BODEN = Object.freeze(aufHoehe(STERN.M.x, STERN.M.y, 0));
export const S0 = massstab(NABE_BODEN);

// ---------- Kamera als Matrix für die Zeichenfläche (Spalten zuerst, wie WebGL sie erwartet)
const NAH = 12; const FERN = 40;
export function kamera() {
  const v = blick(AUGE, [AUGE[0] + VOR[0], AUGE[1] + VOR[1], AUGE[2] + VOR[2]], [0, 0, 1]);
  const k = NAH / F_PX; const F = FLAECHE;
  const pr = kegel((F.x - HAUPT.x) * k, (F.x + F.b - HAUPT.x) * k, -(F.y + F.h - HAUPT.y) * k, (HAUPT.y - F.y) * k, NAH, FERN);
  return { auge: AUGE, vp: mal(pr, v) };
}
// Spiegelbild im Boden: z → −z vor der Kamera
export const SPIEGEL = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]);
// Entwurfspixel → Lage auf der Zeichenfläche (−1 … 1)
export const clip = (x, y) => [(x - FLAECHE.x) / FLAECHE.b * 2 - 1, 1 - (y - FLAECHE.y) / FLAECHE.h * 2];

// ---------- Lichter wie in der Probe (Orte relativ zur Nabe): weich von links oben, Kante von hinten, schwach von rechts
const nb = NABE_BODEN;
export const LICHT = Object.freeze({
  haupt: Object.freeze([nb[0] - 5, nb[1] - 7, 11]),
  kante: Object.freeze([nb[0] + 2, nb[1] + 9, 5]),
  auf: Object.freeze([nb[0] + 9, nb[1] - 3, 3]),
  hauptGroesse: 14, kanteGroesse: 5, // Quadrate wie in der Probe
});
// Richtungen von der Nabe zu den Lichtern (für Perlen und Nabe, die in Bildschirmlage gezeichnet werden) und die Achsen der Kamera
export const RICHTUNG = Object.freeze({ haupt: Object.freeze(norm(sub(LICHT.haupt, nb))), kante: Object.freeze(norm(sub(LICHT.kante, nb))), auf: Object.freeze(norm(sub(LICHT.auf, nb))) });
export const ACHSEN = Object.freeze({ rechts: Object.freeze(RECHTS), oben: Object.freeze(OBEN), zurKamera: Object.freeze(VOR.map((v) => -v)) });
// Flächenlicht als Quadrat (wie in der Probe zur Nabe gedreht): Normale zur Nabe, x waagrecht, y so weit wie möglich nach oben
function flaechenLicht(ort, groesse) {
  const n = norm(sub(nb, ort));
  const x = norm([n[1], -n[0], 0]);
  const y = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]];
  return Object.freeze({ mitte: ort, n: Object.freeze(n), x: Object.freeze(x), y: Object.freeze(y.map((v) => (y[2] < 0 ? -v : v))), halb: groesse / 2 });
}
export const HAUPTFLAECHE = flaechenLicht(LICHT.haupt, LICHT.hauptGroesse);
// Das Kantenlicht (Quadrat 5) spiegelt sich weich im glänzenden Boden: seine Ecke liegt knapp rechts hinter dem hellen Bereich und
// macht dessen oberen rechten Rand hell (Sichel im Probebild)
export const KANTENFLAECHE = flaechenLicht(LICHT.kante, LICHT.kanteGroesse);

// ---------- Lage der Knoten in 2D wie stern.mjs (Mitte, Richtung zur Nabe, Beginn der Speiche, Länge)
export function knoten2d(id) {
  const w = WINKEL[id] * Math.PI / 180; const { M, R, r } = STERN;
  const x = M.x + R * Math.cos(w); const y = M.y + R * Math.sin(w);
  const dx = (M.x - x) / R; const dy = (M.y - y) / R;
  return { id, nr: IDS.indexOf(id), x, y, dx, dy, a: { x: x + dx * (r + 3), y: y + dy * (r + 3) }, len: R - r - 3 };
}

// Ring: die Mitte des leuchtenden Bands liegt im Bild genau auf der Mitte des 2D-Rings; rr ist der Ring r in Welt-Einheiten
// (54 Bildpunkte waagrecht), z die Höhe der Bandmitte
export function ringLage(x, y) {
  const zPx = MASS.bandZ * MASS.metallQ * STERN.r;
  const p = inHoehe(x, y, zPx);
  const s = massstab(p);
  return { mitte: p, s, rr: STERN.r * s, z: p[2] };
}
// Speiche: Rohr in der Höhe der Achse auf der Linie Ringmitte → Nabe (beide Enden per Strahl, die Linie deckt sich daher im Bild
// mit der 2D-Speiche); es beginnt im Metallring (Anteil speicheAb von rr um die Ringmitte) und endet unter der Nabe
export function speicheLage(k, ring) {
  const z = MASS.speicheZ * S0;
  const a = aufHoehe(k.x, k.y, z); const e = aufHoehe(STERN.M.x, STERN.M.y, z);
  const d = [e[0] - a[0], e[1] - a[1]]; const L = Math.hypot(d[0], d[1]); const u = [d[0] / L, d[1] / L];
  // Abstand t auf der Linie, bei dem |a + u·t − Ringmitte| = speicheAb · rr
  const c = [a[0] - ring.mitte[0], a[1] - ring.mitte[1]]; const R0 = MASS.speicheAb * ring.rr;
  const pq = c[0] * u[0] + c[1] * u[1];
  const t = -pq + Math.sqrt(Math.max(0, pq * pq - (c[0] * c[0] + c[1] * c[1] - R0 * R0)));
  const von = [a[0] + u[0] * t, a[1] + u[1] * t, z];
  return { von, bis: e, laenge: L - t, winkel: Math.atan2(u[1], u[0]), z, q: MASS.speicheQ * S0 };
}
// Nabe: Kugelmitte per Strahl durch M in der Höhe nabeZ, Scheibe darunter auf dem Boden
export function nabeLage() {
  const p = aufHoehe(STERN.M.x, STERN.M.y, MASS.nabeZ * S0);
  return { mitte: p, r: MASS.nabeR * S0, scheibe: [p[0], p[1], 0], scheibeR: MASS.nabeScheibeR * S0, scheibeH: MASS.nabeScheibeH * S0 };
}
// Alle Teile der Szene (ändert sich nie; die Zustände kommen je Bild dazu)
export function szene() {
  const knoten = {};
  for (const id of IDS) {
    const k = knoten2d(id);
    const ring = ringLage(k.x, k.y);
    knoten[id] = { ...k, ring, speiche: speicheLage(k, ring) };
  }
  return { knoten, nabe: nabeLage(), boden: { mitte: NABE_BODEN, r: MASS.boden * STERN.R * S0, aus: MASS.bodenAus.map((f) => f * STERN.R * S0), licht: BODEN_LICHT } };
}
// Mitte des weichen Ausblendens auf dem Boden, wie sie im freigegebenen Probebild wirkt: stern.py misst den Abstand in den
// Objekt-Koordinaten der Bodenscheibe (Ursprung schon an der Nabe) zur Nabe, die Mitte liegt dadurch beim Doppelten der Nabe,
// im Bild bei etwa (123 | 481). So bleibt der Boden rechts der Nabe schwarz und links liegt der helle Bereich wie in der Probe.
export const BODEN_LICHT = Object.freeze([2 * NABE_BODEN[0], 2 * NABE_BODEN[1], 0]);

// ---------- Perlen genau aus der Punktrechnung der 2D-Übersicht (bewegung.mjs: punkteAus / punkteStill): Ort auf der Speiche
// k.a + d · (s + 4), Halbmesser und Deckkraft wie der 2D-Punkt; 3D-Ort per Strahl in der Höhe der Speichenachse
export function perlen(k, punkte) {
  const aus = [];
  for (const q of punkte || []) {
    if (!q || !(q.deckkraft > 0)) continue;
    const x = k.a.x + k.dx * (q.s + 4); const y = k.a.y + k.dy * (q.s + 4);
    const p = aufHoehe(x, y, MASS.speicheZ * S0);
    aus.push({ x, y, r: q.radius, deckkraft: q.deckkraft, p, rWelt: q.radius * massstab(p) });
  }
  return aus;
}

// ---------- Farben je Zustand: gibt grün, nimmt orange (beide leuchten), ruht und fehlt grau ohne Leuchten
export const linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
export function farbe(zustand) {
  const hex = FARBE[zustand] || FARBE.fehlt;
  const leuchtet = zustand === 'gibt' || zustand === 'nimmt';
  return { hex, lin: linear(hex), leuchtet };
}
export const SPEICHE_AUS = '#333333';

// Atmen des Bands (Stufe „voll“): Strichbreite der 2D-Übersicht (bewegung.atmen, 5 … 6,6) → Stärke des Leuchtens 0,85 … 1,15
export const bandStaerke = (strich) => 0.85 + 0.3 * Math.max(0, Math.min(1, (strich - 5) / 1.6));

// ---------- Geometrie (je Ecke Lage und Normale, 6 Zahlen; Dreiecke über Uint16-Indizes)
function netz(nu, nv, ecke) {
  const e = new Float32Array((nu + 1) * (nv + 1) * 6);
  let o = 0;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const v = ecke(i / nu, j / nv); e.set(v, o); o += 6; }
  const ix = new Uint16Array(nu * nv * 6);
  o = 0;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j; const b = a + nv + 1;
      ix.set([a, b, a + 1, a + 1, b, b + 1], o); o += 6;
    }
  }
  return { ecken: e, indizes: ix };
}
// Torus um die z-Achse (großer Halbmesser R, kleiner q), Mitte im Ursprung
export function torus(R, q, nu = 96, nv = 16) {
  return netz(nu, nv, (u, v) => {
    const t = u * 2 * Math.PI; const f = v * 2 * Math.PI;
    const n = [Math.cos(f) * Math.cos(t), Math.cos(f) * Math.sin(t), Math.sin(f)];
    return [R * Math.cos(t) + q * n[0], R * Math.sin(t) + q * n[1], q * n[2], ...n];
  });
}
// Rohr entlang x von 0 bis 1, Halbmesser 1 (offen; die Enden liegen im Ring und unter der Nabe)
export function rohr(nv = 12) {
  return netz(1, nv, (u, v) => { const f = v * 2 * Math.PI; return [u, Math.cos(f), Math.sin(f), 0, Math.cos(f), Math.sin(f)]; });
}
// Kugel, Halbmesser 1
export function kugel(nu = 24, nv = 12) {
  return netz(nu, nv, (u, v) => {
    const t = u * 2 * Math.PI; const f = (v - 0.5) * Math.PI;
    const n = [Math.cos(f) * Math.cos(t), Math.cos(f) * Math.sin(t), Math.sin(f)];
    return [...n, ...n];
  });
}
// Scheibe (Halbmesser 1, Oberseite bei z = 1) mit Mantel bis z = 0
export function scheibe(n = 64) {
  const deckel = netz(n, 1, (u, v) => { const t = u * 2 * Math.PI; return [v * Math.cos(t), v * Math.sin(t), 1, 0, 0, 1]; });
  const mantel = netz(n, 1, (u, v) => { const t = u * 2 * Math.PI; return [Math.cos(t), Math.sin(t), 1 - v, Math.cos(t), Math.sin(t), 0]; });
  const e = new Float32Array(deckel.ecken.length + mantel.ecken.length);
  e.set(deckel.ecken); e.set(mantel.ecken, deckel.ecken.length);
  const versatz = deckel.ecken.length / 6;
  const ix = new Uint16Array(deckel.indizes.length + mantel.indizes.length);
  ix.set(deckel.indizes); ix.set(mantel.indizes.map((i) => i + versatz), deckel.indizes.length);
  return { ecken: e, indizes: ix };
}
// Flacher Ring für den Schein um das Band: Halbmesser 1 ± breite; in der Normalen steht x = −1 … 1 quer zum Ring (weicher Abfall)
export function scheinRing(breite, n = 96) {
  return netz(n, 1, (u, v) => { const t = u * 2 * Math.PI; const r = 1 + (2 * v - 1) * breite; return [r * Math.cos(t), r * Math.sin(t), 0, 2 * v - 1, 0, 1]; });
}
// Streifen für den Schein der Speiche: x 0 … 1, quer −1 … 1 (in der Normalen x)
export function scheinStreifen() {
  return netz(1, 1, (u, v) => [u, 2 * v - 1, 0, 2 * v - 1, 0, 1]);
}
// Rechteck −1 … 1 (Boden)
export function flaeche() {
  return netz(1, 1, (u, v) => [2 * u - 1, 2 * v - 1, 0, 0, 0, 1]);
}

// ---------- Matrizen der Teile
// Verschieben, um z drehen, je Achse strecken: M = T · Rz · S
export function teilMatrix(ort, winkel, sx, sy, sz) {
  const c = Math.cos(winkel); const s = Math.sin(winkel);
  return new Float32Array([c * sx, s * sx, 0, 0, -s * sy, c * sy, 0, 0, 0, 0, sz, 0, ort[0], ort[1], ort[2], 1]);
}
// Aufbau beim Laden: der Ring wächst um seinen Ort im Bild (Mitte des Bands) von 0,86 auf 1 (wie die 2D-Gruppe)
export const aufbauMass = (e) => 0.86 + 0.14 * e;

// Lage der Teile eines Rings bei Aufbau e (0 … 1): Metallring, Band, Scheibe innen, Schein; je Matrix
export function ringMatrizen(ring, e = 1) {
  const k = aufbauMass(e); const rr = ring.rr * k; const m = ring.mitte;
  const zMetall = m[2] - (MASS.bandZ - 1) * MASS.metallQ * rr;
  return {
    metall: teilMatrix([m[0], m[1], zMetall], 0, rr, rr, rr),
    band: teilMatrix(m, 0, rr, rr, rr),
    innen: teilMatrix([m[0], m[1], 0], 0, MASS.innenR * rr, MASS.innenR * rr, MASS.innenZ * ring.s),
    schein: teilMatrix(m, 0, MASS.metallR * rr, MASS.metallR * rr, 1),
    licht: [m[0], m[1], Math.max(0.3 * ring.rr, m[2]) * 0.4],
  };
}
// Speiche bei Aufbau e: wächst vom Ring zur Nabe
export const speicheMatrix = (sp, e = 1) => teilMatrix(sp.von, sp.winkel, Math.max(1e-6, sp.laenge * e), sp.q, sp.q);
export const speicheScheinMatrix = (sp, e = 1) => teilMatrix([sp.von[0], sp.von[1], 0.05 * S0], sp.winkel, Math.max(1e-6, sp.laenge * e), 7 * S0, 1);
