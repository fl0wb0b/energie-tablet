// Ansicht „PV“, Seite „Verlauf“, in echtem 3D (WebGL von Hand, ohne Bibliothek): ein Solarmodul auf seinem Gestell und der
// Victron-Laderegler an einer Wandscheibe auf einer dunklen Scheibe, frei drehbar mit dem Finger. Rechnung in pv3dmodell.mjs; hier
// Zeichenfläche, Programme, Bildschleife und Ziehen (wie in netz3d.mjs; der Shader-Helfer programm() kommt aus wp3d.mjs).
// Laufend gezeichnet wird nur in Stufe „voll“ bei Sonne (Stärke > 0): der Glanz wandert über das Glas, Lichtstücke laufen auf den
// Kabeln. In „ruhig“ und „aus“ und nachts steht alles (Glanz oben links, Lichtstücke gleichmäßig verteilt); gezeichnet wird dann nur
// beim Ziehen, im Nachlauf, bei der Rückkehr und bei neuen Werten. Ohne WebGL, ohne Modell oder bei verlorenem Kontext bleibt bzw.
// kommt der große Ring (Rückfall in detail.mjs). Für Standbilder (nur mit Vorlage und #t) steht ein einziges Bild, auf eine 2D-Fläche kopiert.
import * as R from './pv3dmodell.mjs';
import { programm, gebacken, aoPuffer, schattenTextur, bindeAo } from './wp3d.mjs';

// ---------- Modell: einmal je Seite geladen und behalten (512 280 Bytes), dazu Verdeckung und Schattenbild der Scheibe (gebacken)
let modell = null;
const GB = gebacken('pv', R.MODELL.bytes / R.MODELL.bytesJeEcke, true);
let laden = null;
function ladeModell() {
  if (modell) return Promise.resolve(modell);
  if (!laden) {
    laden = fetch(R.MODELL.weg).then((a) => (a.ok ? a.arrayBuffer() : Promise.reject(new Error('Modell fehlt'))))
      .then((b) => { R.teileDesModells(b.byteLength); modell = b; return b; })
      .catch((e) => { laden = null; throw e; });
  }
  return laden;
}
// Standbilder: synchron (das Bild muss beim Ladeereignis fertig sein; Binärdaten über x-user-defined)
function ladeModellSofort() {
  if (modell) return modell;
  try {
    const x = new XMLHttpRequest();
    x.open('GET', R.MODELL.weg, false);
    x.overrideMimeType('text/plain; charset=x-user-defined');
    x.send();
    if (x.status !== 200) return null;
    const t = x.responseText; const u = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i) & 0xff;
    R.teileDesModells(u.byteLength);
    modell = u.buffer;
    return modell;
  } catch { return null; }
}

// Ecken für die Zeichenfläche: ohne die feinen Sammelschienen (die zeichnet der Shader der Zellen geglättet), dazu die Teilmenge für
// den weichen Schein der Lampe am Regler, beide im selben 10-Byte-Format; fest.dreiecke = erste Ecke jedes behaltenen Dreiecks
export const LAMPE = R.MODELL.stoffe.indexOf('licht_gruen');
export function vorbereiten(buf) {
  const t = R.teileDesModells(buf.byteLength);
  const u8 = new Uint8Array(buf); const dv = new DataView(buf);
  const fest = []; const schein = []; let schienen = 0;
  for (let i = 0; i < t.fest.anzahl; i += 3) {
    if (R.istSchiene(dv, i)) { schienen += 3; continue; }
    fest.push(i);
    if (dv.getUint8(i * 10 + 9) === LAMPE) schein.push(i);
  }
  const kopiere = (liste) => { const d = new Uint8Array(liste.length * 30); liste.forEach((e, j) => d.set(u8.subarray(e * 10, e * 10 + 30), j * 30)); return d; };
  return { fest: { daten: kopiere(fest), anzahl: fest.length * 3, dreiecke: fest }, schein: { daten: kopiere(schein), anzahl: schein.length * 3 }, schienen };
}
// Verdeckung (ao.bin, ein Byte je Ecke der modell.bin) für die Ecken der Zeichenfläche: dieselben Dreiecke in derselben Reihenfolge
// wie vorbereiten().fest, ohne die Sammelschienen
export function aoFuer(v, ao) {
  const d = new Uint8Array(v.fest.anzahl);
  v.fest.dreiecke.forEach((e, j) => d.set(ao.subarray(e, e + 3), j * 3));
  return d;
}

// ---------- Programme
const VS = `attribute vec3 aP; attribute vec3 aN; attribute float aS; attribute float aAO; uniform mat4 uVP; uniform float uDick;
varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
void main(){ vec3 n = normalize(aN); vec3 p = aP * 0.001 + n * uDick; vP = p; vN = n; vS = aS; vA = aAO; gl_Position = uVP * vec4(p, 1.0); }`;
// Stoffe (Reihenfolge wie MODELL.stoffe, Farben aus szene.py): 0 Boden, 1 Alu, 2 Zelle, 3 Rückseite, 4 dunkel, 5 Stahl, 6 Wand, 7 blau,
// 8 schwarz, 9 Klemme, 10 Metall, 11 Kabel, 12 Lampe. Fünf Lichter wie die Flächenlichter der Probe (Sonne, Haupt links vorn,
// Aufhellung rechts, zwei Kantenlichter von hinten), Randlicht; Glas über den Zellen mit Spiegelung und Sonnenglanz (uSonne, uGlanz);
// Sammelschienen auf den Zellen geglättet aus der Lage in Modulachsen (uPx = Breite eines Bildpunkts je Meter Abstand); auf der
// Scheibe weiches Licht zur Mitte und weiches Dunkel unter den Dingen (statt Schatten). Mit gebackenem Licht (uGebacken) dämpft die
// Verdeckung je Ecke (vA) Umgebungs- und gerichtetes Licht auf mix(AO_K, 1, vA) (nicht auf der Zellenfläche unter dem Glas: sie wird
// als eine glatte Fläche gerechnet, die Werte an den Ecken der einzelnen Zellen gäben dort ein Gitter), die Scheibe nimmt ihr
// Dunkel aus dem Schattenbild (mix(SCHATTEN_K, 1, smoothstep(SCHATTEN_AB, 1, s))) statt aus den Kästen. uSchein = 1 zeichnet den
// Schein der Lampe.
export const AO_K = 0.45;
export const SCHATTEN_K = 0.4;
export const SCHATTEN_AB = 0.9;
const SB = R.SCHATTEN;
const FS = `precision highp float; varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
uniform vec3 uAuge; uniform float uSchein; uniform float uLampe; uniform float uZellen; uniform float uGlanz; uniform vec3 uSonne; uniform float uPx;
uniform float uGebacken; uniform sampler2D uSchatten;
uniform vec3 uMitte; uniform vec3 uQuer; uniform vec3 uHoch; uniform vec3 uNorm;
const float SPALTE_0 = ${R.SPALTE_0.toFixed(5)}; const float TEILUNG = ${R.TEILUNG.toFixed(5)}; const float SCHIENE_H = ${(R.ZELLEN.schieneLaenge / 2).toFixed(4)};
vec3 licht(vec3 N, vec3 V, vec3 L, vec3 farbe, vec3 alb, float sp, float gz){ float d = max(dot(N, L), 0.0); vec3 H = normalize(L + V); float s = pow(max(dot(N, H), 0.0), gz) * sp * step(0.0, dot(N, L)); return farbe * (alb * d + vec3(s)); }
float kasten(vec2 p, vec2 m, vec2 h, float r){ vec2 q = abs(p - m) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float linie(float d, float b, float px){ return clamp((min(d + 0.5 * px, 0.5 * b) - max(d - 0.5 * px, -0.5 * b)) / px, 0.0, 1.0); }
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(uAuge - vP); if (dot(N, V) < 0.0) N = -N;
  int s = int(vS + 0.5); float nv = max(dot(N, V), 0.0);
  vec3 gruen = vec3(0.12, 1.0, 0.18);
  if (uSchein > 0.5) {
    if (s != 12) discard;
    float a = uLampe * 0.6 * pow(nv, 1.5); gl_FragColor = vec4(pow(gruen, vec3(1.0 / 2.2)) * a, a); return;
  }
  vec3 alb = vec3(0.05); float sp = 0.2; float gz = 20.0; float emA = 0.0; float glas = 0.0; float rand = 1.0;
  if (s == 0) { alb = vec3(0.013, 0.0135, 0.015); sp = 0.008; gz = 5.0; rand = 0.3; }
  else if (s == 1) { alb = vec3(0.30, 0.31, 0.33); sp = 0.55; gz = 34.0; }
  else if (s == 3) { alb = vec3(0.010, 0.010, 0.012); sp = 0.05; gz = 20.0; }
  else if (s == 4) { alb = vec3(0.022, 0.023, 0.026); sp = 0.08; gz = 24.0; }
  else if (s == 5) { alb = vec3(0.10, 0.105, 0.11); sp = 0.35; gz = 36.0; }
  else if (s == 6) { alb = vec3(0.028, 0.029, 0.032); sp = 0.02; gz = 8.0; }
  else if (s == 7) { alb = vec3(0.0, 0.16, 0.55); sp = 0.45; gz = 48.0; }
  else if (s == 8) { alb = vec3(0.012, 0.012, 0.014); sp = 0.12; gz = 26.0; }
  else if (s == 9) { alb = vec3(0.03, 0.20, 0.06); sp = 0.15; gz = 26.0; }
  else if (s == 10) { alb = vec3(0.32, 0.33, 0.35); sp = 0.7; gz = 44.0; }
  else if (s == 11) { alb = vec3(0.012, 0.012, 0.013); sp = 0.28; gz = 30.0; }
  else if (s == 12) { alb = vec3(0.02); sp = 0.2; gz = 30.0; emA = uLampe; }
  // Zellenfläche unter dem Glas (von vorn): Zellen, ihre Seiten und die Rückseite in den Fugen werden als eine glatte Fläche
  // gerechnet; Fugen und Sammelschienen kommen geglättet aus der Lage in Modulachsen (sonst flimmern die 3 mm breiten Fugen)
  if ((s == 2 || (s == 3 && dot(N, uNorm) > 0.9)) && dot(uNorm, V) > 0.0) {
    N = uNorm; nv = max(dot(N, V), 0.0); glas = 1.0;
    alb = vec3(0.010, 0.030, 0.13) * (0.25 + 1.0 * uZellen); sp = 0.02; gz = 80.0;
  }
  vec3 c = alb * mix(vec3(0.05, 0.05, 0.06), vec3(0.16, 0.17, 0.19), N.z * 0.5 + 0.5);
  c += licht(N, V, normalize(vec3(-1.16, -2.62, 3.74)), vec3(0.55, 0.51, 0.44), alb, sp, gz);
  c += licht(N, V, normalize(vec3(-2.6, -3.6, 3.05)), vec3(0.45), alb, sp, gz);
  c += licht(N, V, normalize(vec3(3.2, -3.0, 0.85)), vec3(0.13, 0.14, 0.16), alb, sp, gz);
  c += licht(N, V, normalize(vec3(-3.0, 2.6, 1.85)), vec3(0.50, 0.55, 0.63), alb, sp, gz);
  c += licht(N, V, normalize(vec3(1.2, 2.4, 3.25)), vec3(0.36), alb, sp, gz);
  c += vec3(0.5, 0.56, 0.65) * pow(1.0 - nv, 4.0) * (0.04 + sp * 0.25) * rand;
  if (uGebacken > 0.5 && glas < 0.5) c *= mix(${AO_K.toFixed(3)}, 1.0, vA);
  if (glas > 0.5) {
    // Fugen zwischen den Zellen (3 mm), der breite Streifen in der Mitte (24 mm) und je Spalte drei feine helle Sammelschienen,
    // geglättet auf die Breite eines Bildpunkts in Richtung „quer“ bzw. „hoch“
    vec3 d = vP - uMitte; float x = dot(d, uQuer) - SPALTE_0; float y = dot(d, uHoch); float ab = length(uAuge - vP);
    float qv = dot(uQuer, V); float hv = dot(uHoch, V);
    float pxq = uPx * ab / max(0.2, sqrt(max(0.0, 1.0 - qv * qv))); float pxh = uPx * ab / max(0.2, sqrt(max(0.0, 1.0 - hv * hv)));
    float k = clamp(floor(x / TEILUNG + 0.5), 0.0, 5.0); float xc = x - k * TEILUNG;
    float ay = abs(y) - 0.012; float yr = mod(ay, 0.0935);
    float fuge = max(linie(abs(abs(xc) - 0.5 * TEILUNG), 0.003, pxq), linie(min(abs(yr - 0.092), abs(yr + 0.0015)), 0.003, pxh) * step(0.0, ay));
    float mitte = linie(abs(y), 0.024, pxh);
    c = mix(c, c * 0.3 + vec3(0.010, 0.010, 0.012), max(fuge * 0.6, mitte * 0.85));
    float dd = min(min(abs(xc + 0.055), abs(xc)), abs(xc - 0.055));
    float sch = linie(dd, 0.0022, pxq) * (1.0 - smoothstep(SCHIENE_H - 0.004, SCHIENE_H, abs(y))) * (1.0 - mitte);
    vec3 hell = vec3(0.30, 0.31, 0.33) * (0.14 + 0.45 * max(dot(N, normalize(vec3(-2.6, -3.6, 3.05))), 0.0) + 0.5 * max(dot(N, normalize(vec3(-1.16, -2.62, 3.74))), 0.0));
    c = mix(c, hell, sch * 0.9);
    // Glas: schwache Spiegelung des Himmels (zum Rand hin stärker) und der Sonnenglanz (scharfer Kern, weicher Hof)
    float f = 0.04 + 0.5 * pow(1.0 - nv, 5.0);
    c += vec3(0.05, 0.06, 0.08) * f;
    // 1 − cos(Winkel zur Spiegelrichtung) als halbes Abstandsquadrat (genauer als pow() nahe 1, das manche GPUs grob rechnen)
    vec3 rl = reflect(-V, N) - uSonne; float e = 0.5 * dot(rl, rl);
    float g = exp(-25000.0 * e) * 1.5 + exp(-2200.0 * e) * 0.45 + exp(-220.0 * e) * 0.06;
    c += vec3(1.0, 0.96, 0.88) * g * uGlanz;
  }
  if (s == 0) {
    // Scheibe: zur Mitte hin weich heller, nach außen dunkler; unter Wandscheibe, Gestell und Modul weich dunkler (statt Schatten)
    float r = length(vP.xy - vec2(-0.1, -0.2)); c *= mix(1.3, 0.6, smoothstep(0.1, 1.6, r));
    if (uGebacken > 0.5) c *= mix(${SCHATTEN_K.toFixed(3)}, 1.0, smoothstep(${SCHATTEN_AB.toFixed(3)}, 1.0, texture2D(uSchatten, vec2((vP.x - ${SB.mitte[0].toFixed(4)}) / ${SB.groesse.toFixed(4)} + 0.5, 0.5 - (vP.y - ${SB.mitte[1].toFixed(4)}) / ${SB.groesse.toFixed(4)})).r));
    else {
      float w = kasten(vP.xy, vec2(0.8, -0.34), vec2(0.43, 0.025), 0.0);
      float m = kasten(vP.xy, vec2(-0.45, 0.24), vec2(0.5, 0.42), 0.1);
      c *= mix(0.55, 1.0, smoothstep(-0.02, 0.28, w)) * mix(0.75, 1.0, smoothstep(-0.2, 0.35, m));
    }
  }
  c = mix(c, gruen * (0.8 + 0.2 * nv), emA);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;
// Lichtstücke: Bänder, die zur Kamera schauen, entlang der Mittellinie der Kabel (aU.x längs −1 … 1, aU.y quer −1 … 1); heller Kern
// und weicher Schein, addiert. aF = Farbe (linear) und Helligkeit.
const VL = 'attribute vec3 aP; attribute vec2 aU; attribute vec4 aF; uniform mat4 uVP; varying vec2 vU; varying vec4 vF; void main(){ vU = aU; vF = aF; gl_Position = uVP * vec4(aP, 1.0); }';
const FL = `precision highp float; varying vec2 vU; varying vec4 vF;
void main(){ float d = abs(vU.y); float l = 1.0 - smoothstep(0.55, 1.0, abs(vU.x));
  float kern = 1.0 - smoothstep(0.3, 0.5, d); float hof = exp(-d * d * 5.0) * 0.4;
  vec3 c = vF.rgb * (kern + hof);
  float a = l * vF.a; gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) * a, 0.0); }`;

// Farben der Lichtstücke (linear): gelb wie im Probebild (Strom vom Modul), grün = FARBE.gibt (modell.mjs; zum Speicher)
const lin = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
export const FARBEN = Object.freeze({ sonne: Object.freeze([1.0, 0.72, 0.10]), gibt: Object.freeze(lin('#69c350')) });
export const breite = (nr) => R.MODELL.kabel[nr].dicke * 1.7; // halbe Breite eines Lichtstücks (m): etwas breiter als das Kabel
const vorKabel = (nr) => R.MODELL.kabel[nr].dicke + 0.003; // Abstand vor der Mittellinie zur Kamera hin (auf der Oberfläche)

// Lichtstücke als Dreiecke (je Ecke 9 Zahlen: Lage, längs/quer, Farbe, Helligkeit), aus Zustand Z, Phase und Kamera K
export function baender(Z, phase, K) {
  const aus = [];
  if (!Z.stuecke || !(Z.hell > 0)) return aus;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const N = 6;
  R.MODELL.kabel.forEach((_, nr) => {
    const f = FARBEN[Z.farben[nr]] || FARBEN.gibt;
    const L = R.stueckLaenge(nr); const w = breite(nr); const vor = vorKabel(nr);
    for (const uc of R.stueckMitten(phase)) {
      const reihe = [];
      for (let j = 0; j <= N; j++) {
        const u = uc - L / 2 + (L * j) / N;
        const p = R.kabelPunkt(nr, u);
        const t = norm(sub(R.kabelPunkt(nr, Math.min(1, u + 0.01)), R.kabelPunkt(nr, Math.max(0, u - 0.01))));
        const zuK = norm(sub(K.auge, p));
        let q = kreuz(t, zuK); const lq = Math.hypot(q[0], q[1], q[2]);
        q = lq > 1e-6 ? [q[0] / lq, q[1] / lq, q[2] / lq] : K.oben;
        const m = [p[0] + zuK[0] * vor, p[1] + zuK[1] * vor, p[2] + zuK[2] * vor];
        const a = u >= 0 && u <= 1 ? Z.hell * R.stueckRand(u) : 0;
        reihe.push({ m, q, s: (2 * j) / N - 1, a });
      }
      for (let j = 0; j < N; j++) {
        for (const [ja, v] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) {
          const e = reihe[j + ja];
          aus.push(e.m[0] + e.q[0] * w * v, e.m[1] + e.q[1] * w * v, e.m[2] + e.q[2] * w * v, e.s, v, f[0], f[1], f[2], e.a);
        }
      }
    }
  });
  return aus;
}

// Erzeugt die 3D-Ansicht in box (Kasten der Fläche FLAECHE; detail.mjs setzt Lage und Maßstab des Kastens). Gibt null zurück,
// wenn es kein WebGL gibt (dann zeigt der Aufrufer den Ring). a: {doc, win, box, ebene, szene, stufe(), darf(), punkt(e) →
// Pixel der Fläche, massstab(), lage, standbild: {gier, nick} | null, rueckfall(), rueckfallWeg()}
export function erzeuge(a) {
  const doc = a.doc; const win = a.win;
  let cv = null; let gl = null;
  try {
    cv = doc.createElement('canvas');
    if (!cv || typeof cv.getContext !== 'function') return null;
    const opt = { antialias: true, alpha: true, premultipliedAlpha: true, depth: true, stencil: false, preserveDrawingBuffer: !!a.standbild, powerPreference: 'low-power' };
    gl = cv.getContext('webgl', opt) || cv.getContext('experimental-webgl', opt);
  } catch { gl = null; }
  if (!gl) return null;
  let Z = R.zustand(a.szene);
  const st = { cv, gl, P: null, PL: null, b: null, bSchein: null, bDyn: null, dynGroesse: 0, v: null, bAo: null, tex: null, gb: false };
  let lage = a.lage ? { ...R.ruhelage(), gier: a.lage.gier, nick: R.grenzeNick(a.lage.nick) } : R.ruhelage();
  if (a.standbild) lage = { ...lage, gier: a.standbild.gier, nick: R.grenzeNick(a.standbild.nick) };
  let ringDa = false; // zeigt der Aufrufer gerade den Ring?
  const zeigeRing = () => { if (!ringDa) { ringDa = true; a.rueckfall(); } };
  let raf = 0; let wecker = 0; let letztes = 0; let tLauf = 0; let phase = 0; let aktiv = false; let tot = false; let ziehId = null; let zuletztPunkt = null;

  function freigeben() {
    if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
    clearTimeout(wecker); wecker = 0;
    if (gl && !gl.isContextLost()) {
      for (const b of [st.b, st.bSchein, st.bDyn, st.bAo]) if (b) gl.deleteBuffer(b);
      if (st.tex) gl.deleteTexture(st.tex);
      for (const p of [st.P, st.PL]) if (p) gl.deleteProgram(p.p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.b = st.bSchein = st.bDyn = st.bAo = st.tex = st.P = st.PL = null; st.gb = false;
    if (cv) { cv.width = 1; cv.height = 1; if (cv.parentNode) cv.parentNode.removeChild(cv); }
  }
  function ende() {
    if (tot) return;
    tot = true;
    ziehId = null;
    a.ebene.removeEventListener('pointerdown', unten);
    a.box.removeEventListener('pointermove', zieh);
    a.box.removeEventListener('pointerup', los);
    a.box.removeEventListener('pointercancel', los);
    cv.removeEventListener('webglcontextlost', verloren);
    freigeben();
    gl = null;
  }
  // Kontext verloren (Speicher knapp, GPU zurückgesetzt): Ring statt 3D, ohne Meldung
  function verloren() {
    if (tot) return;
    ende();
    zeigeRing();
  }

  function puffer(daten, art = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, daten, art); return b; }
  function aufbauen(buf) {
    st.v = vorbereiten(buf);
    st.P = programm(gl, VS, FS);
    st.PL = programm(gl, VL, FL);
    st.P.ort.aAO = gl.getAttribLocation(st.P.p, 'aAO');
    st.b = puffer(st.v.fest.daten);
    st.bSchein = puffer(st.v.schein.daten);
    st.bDyn = gl.createBuffer();
  }
  // gebackene Werte (g = {ao, bild} oder null): nur, wenn beide da sind; ein Fehler hier lässt das 3D wie ohne
  function setzeGebacken(g) {
    if (!g || !g.bild || tot || !gl || st.gb || !st.v) return;
    try { st.bAo = aoPuffer(gl, aoFuer(st.v, g.ao)); st.tex = schattenTextur(gl, g.bild); st.gb = true; } catch {
      if (st.bAo) gl.deleteBuffer(st.bAo);
      if (st.tex) gl.deleteTexture(st.tex);
      st.bAo = st.tex = null; st.gb = false;
    }
  }

  // läuft selbst nur in Stufe „voll“ bei Sonne (Glanz und Lichtstücke); nachts steht alles
  const laeuftSelbst = () => !a.standbild && a.stufe() === 'voll' && Z.an;

  // Modell: Lage Int16 (mm), Normale Int8 (normiert), Stoff Uint8; je Ecke 10 Bytes; dazu die Verdeckung (ein Byte je Ecke; ba = null:
  // überall frei, so für die Schein-Teilmenge)
  function teil(b, ba, anzahl) {
    const o = st.P.ort;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.vertexAttribPointer(o.aP, 3, gl.SHORT, false, 10, 0);
    gl.vertexAttribPointer(o.aN, 3, gl.BYTE, true, 10, 6);
    gl.vertexAttribPointer(o.aS, 1, gl.UNSIGNED_BYTE, false, 10, 9);
    bindeAo(gl, o, ba);
    gl.drawArrays(gl.TRIANGLES, 0, anzahl);
  }
  // Dreiecke aus der Rechnung (je Ecke 9 Zahlen: aP 3, aU 2, aF 4) in einem Puffer, der nur wächst
  function dynamisch(p, d) {
    if (!d.length) return;
    const f = new Float32Array(d);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bDyn);
    if (f.byteLength > st.dynGroesse) { st.dynGroesse = f.byteLength; gl.bufferData(gl.ARRAY_BUFFER, f, gl.DYNAMIC_DRAW); } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, f);
    const o = p.ort;
    for (const x of [o.aP, o.aU, o.aF]) gl.enableVertexAttribArray(x);
    gl.vertexAttribPointer(o.aP, 3, gl.FLOAT, false, 36, 0);
    gl.vertexAttribPointer(o.aU, 2, gl.FLOAT, false, 36, 12);
    gl.vertexAttribPointer(o.aF, 4, gl.FLOAT, false, 36, 20);
    gl.drawArrays(gl.TRIANGLES, 0, d.length / 9);
    for (const x of [o.aU, o.aF]) gl.disableVertexAttribArray(x);
  }
  function zeichne(T, ph) {
    const m = R.pufferMass(a.massstab(), win.devicePixelRatio);
    if (cv.width !== m.b || cv.height !== m.h) { cv.width = m.b; cv.height = m.h; }
    gl.viewport(0, 0, m.b, m.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const K = R.kamera(lage.gier, lage.nick);
    const p = st.P; const o = p.ort; const M = R.MODELL.modul;
    gl.useProgram(p.p); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    for (const x of [o.aP, o.aN, o.aS]) gl.enableVertexAttribArray(x);
    gl.uniformMatrix4fv(o.uVP, false, K.vp);
    gl.uniform3fv(o.uAuge, K.auge);
    gl.uniform1f(o.uPx, 1 / (R.F_PX * K.s * (m.b / R.FLAECHE.b)));
    gl.uniform3fv(o.uMitte, M.mitte); gl.uniform3fv(o.uQuer, M.quer); gl.uniform3fv(o.uHoch, M.hoch); gl.uniform3fv(o.uNorm, M.normale);
    gl.uniform3fv(o.uSonne, R.sonne(R.glanzOrt(T, true))); // T steht außer in „voll“ bei Sonne: der Glanz steht
    gl.uniform1f(o.uZellen, Z.zellen); gl.uniform1f(o.uGlanz, Z.glanz); gl.uniform1f(o.uLampe, Z.lampe);
    gl.uniform1f(o.uSchein, 0);
    gl.uniform1f(o.uDick, 0);
    gl.uniform1f(o.uGebacken, st.gb ? 1 : 0);
    if (st.gb) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(o.uSchatten, 0); }
    teil(st.b, st.gb ? st.bAo : null, st.v.fest.anzahl);
    // weicher Schein um die Lampe (dünne Schale um sie herum, addiert)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    if (Z.lampe > 0) {
      gl.uniform1f(o.uSchein, 1);
      gl.uniform1f(o.uDick, 0.006); teil(st.bSchein, null, st.v.schein.anzahl);
      gl.uniform1f(o.uDick, 0.014); teil(st.bSchein, null, st.v.schein.anzahl);
    }
    for (const x of [o.aN, o.aS]) gl.disableVertexAttribArray(x);
    bindeAo(gl, o, null);
    // Lichtstücke auf den Kabeln (addiert, ohne Tiefe zu schreiben)
    if (Z.stuecke) {
      gl.useProgram(st.PL.p); gl.uniformMatrix4fv(st.PL.ort.uVP, false, K.vp);
      dynamisch(st.PL, baender(Z, ph, K));
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---------- Bildschleife: in „voll“ bei Sonne laufend; sonst nur solange etwas läuft, dazu ein Wecker für den Beginn der Rückkehr
  function bild(ms) {
    raf = 0;
    if (tot || !gl) return;
    if (gl.isContextLost()) { verloren(); return; }
    const dt = letztes ? Math.min(0.1, Math.max(0, (ms - letztes) / 1000)) : 0;
    letztes = ms;
    if (laeuftSelbst()) { tLauf += dt; phase = (phase + dt / Z.dauer) % 1; }
    lage = R.lauf(lage, dt, win.performance.now());
    try { zeichne(tLauf, phase); } catch (e) { verloren(); return; }
    weiter();
  }
  function weiter() {
    if (tot || raf) return;
    const jetzt = win.performance.now();
    if (laeuftSelbst() || R.inBewegung(lage, jetzt)) { raf = win.requestAnimationFrame(bild); return; }
    letztes = 0;
    clearTimeout(wecker);
    const ab = R.rueckkehrAb(lage);
    if (ab !== null && !lage.ziehen) wecker = setTimeout(anstossen, Math.max(16, ab - jetzt + 5));
  }
  function anstossen() {
    if (tot || !aktiv || a.standbild || raf || doc.hidden) return;
    clearTimeout(wecker); wecker = 0;
    raf = win.requestAnimationFrame(bild);
  }

  // ---------- Ziehen nur in der Fläche der Szene (ZIEHFLAECHE); der Finger wird am Kasten gefangen (er trägt .inhalt: ein Tippen
  // schließt die Ansicht nicht). Wer hier zieht, wechselt nicht die Seite (detail.mjs fragt zieht(pointerId)).
  function unten(e) {
    if (tot || !aktiv || a.standbild || ziehId !== null || !a.darf()) return;
    const p = a.punkt(e); const F = R.ZIEHFLAECHE;
    if (p.x < F.x0 || p.x > F.x1 || p.y < F.y0 || p.y > F.y1) return;
    ziehId = e.pointerId;
    zuletztPunkt = { x: p.x, y: p.y, ms: win.performance.now() };
    try { a.box.setPointerCapture(e.pointerId); } catch { /* ohne Fangen weiter */ }
    lage = R.beginne(lage, zuletztPunkt.ms);
    clearTimeout(wecker); wecker = 0;
  }
  function zieh(e) {
    if (e.pointerId !== ziehId || !zuletztPunkt) return;
    const p = a.punkt(e); const ms = win.performance.now();
    lage = R.ziehe(lage, p.x - zuletztPunkt.x, p.y - zuletztPunkt.y, (ms - zuletztPunkt.ms) / 1000, ms);
    zuletztPunkt = { x: p.x, y: p.y, ms };
    anstossen();
  }
  function los(e) {
    if (e.pointerId !== ziehId) return;
    ziehId = null; zuletztPunkt = null;
    lage = R.lasse(lage, win.performance.now());
    anstossen();
    weiter();
  }

  // ---------- Start, sobald das Modell da ist (g: gebackene Werte oder null)
  function starte(buf, g) {
    if (tot) return;
    try { aufbauen(buf); } catch { ende(); zeigeRing(); return; }
    setzeGebacken(g);
    cv.className = 'd-3d';
    const F = R.FLAECHE;
    Object.assign(cv.style, { position: 'absolute', pointerEvents: 'none', left: '0px', top: '0px', width: `${F.b}px`, height: `${F.h}px` });
    a.box.insertBefore(cv, a.box.firstChild);
    aktiv = true;
    if (ringDa) { ringDa = false; a.rueckfallWeg(); }
    if (a.standbild) return; // gezeichnet wird mit stelle(t)
    anstossen();
  }
  cv.addEventListener('webglcontextlost', verloren);
  a.ebene.addEventListener('pointerdown', unten);
  a.box.addEventListener('pointermove', zieh);
  a.box.addEventListener('pointerup', los);
  a.box.addEventListener('pointercancel', los);

  // Standbild: gezeichnet wird erst, wenn die gebackenen Werte da sind (oder sicher fehlen)
  let bereit = true; let spaeter = null; let aussen = null;
  if (a.standbild || modell) {
    const buf = a.standbild ? ladeModellSofort() : modell;
    if (buf) {
      starte(buf, a.standbild ? null : GB.da);
      if (a.standbild) {
        bereit = false;
        GB.sofort(doc, a.box, (g) => { setzeGebacken(g); bereit = true; if (spaeter !== null && aussen) aussen.stelle(spaeter); });
      } else if (!GB.da) GB.lade(win).then((g) => { if (g) { setzeGebacken(g); anstossen(); } });
    } else { ende(); zeigeRing(); }
  } else {
    zeigeRing(); // bis das Modell da ist: der Ring
    Promise.all([ladeModell(), GB.lade(win)]).then(([b, g]) => starte(b, g), () => ende());
  }

  aussen = {
    get aktiv() { return aktiv && !tot; },
    get zustand() { return Z; },
    lage: () => ({ gier: lage.gier, nick: lage.nick }),
    // zieht dieser Finger gerade die Szene? (dann ist seine Bewegung kein Wischen zur anderen Seite)
    zieht: (id) => !tot && ziehId !== null && ziehId === id,
    // Stufe geändert: ein Bild, danach läuft die Schleife nur weiter, wenn sie darf
    stufe: () => anstossen(),
    // neue Werte (Stärke der Sonne): neuer Zustand und ein Bild (die Lichtstücke laufen ohne Sprung im neuen Tempo weiter)
    setze(szene) { Z = R.zustand(szene); anstossen(); },
    // Standbild zur Zeit t (s): ein Bild, auf eine gewöhnliche 2D-Fläche kopiert, Kontext frei
    stelle(t) {
      if (tot || !aktiv || !a.standbild) return;
      if (!bereit) { spaeter = t; return; } // das Schattenbild ist noch unterwegs
      try {
        const T = Math.max(0, t);
        zeichne(T, R.stueckPhase(T, Z.dauer));
        const kopie = doc.createElement('canvas');
        kopie.width = cv.width; kopie.height = cv.height;
        kopie.className = 'd-3d';
        kopie.style.cssText = cv.style.cssText;
        kopie.getContext('2d').drawImage(cv, 0, 0);
        a.box.insertBefore(kopie, cv);
      } catch { /* ohne Bild bleibt die Fläche leer */ }
      ende();
    },
    ende() { ende(); },
  };
  return aussen;
}
