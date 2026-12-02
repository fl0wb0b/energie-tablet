// Ansicht „Netz“ in echtem 3D (WebGL von Hand, ohne Bibliothek): eine kleine Landschaft mit Windrad, Gaskraftwerk und
// Freileitungsmast auf einer dunklen Scheibe, frei drehbar mit dem Finger. Rechnung in netz3dmodell.mjs; hier Zeichenfläche,
// Programme, Bildschleife und Ziehen (wie in wb3d.mjs; der Shader-Helfer programm() kommt aus wp3d.mjs).
// Das Windrad dreht immer: in Stufe „voll“ wird laufend gezeichnet (Rotor, Lichtstücke auf den Seilen, Dampf). In „ruhig“ und
// „aus“ steht alles (Rotor, ruhige Schwaden, gleichmäßig verteilte Lichtstücke), gezeichnet wird dann nur beim Ziehen, im
// Nachlauf, bei der Rückkehr und bei neuen Werten. Ohne WebGL, ohne Modell oder bei verlorenem Kontext bleibt bzw. kommt der große
// Ring (Rückfall in detail.mjs). Für Standbilder (nur mit Vorlage und #t) steht ein einziges Bild, auf eine 2D-Fläche kopiert.
import * as R from './netz3dmodell.mjs';
import { programm, gebacken, aoPuffer, schattenTextur, bindeAo } from './wp3d.mjs';

// ---------- Modell: einmal je Seite geladen und behalten (580 680 Bytes), dazu Verdeckung und Schattenbild der Scheibe (gebacken)
let modell = null;
const GB = gebacken('netz', R.MODELL.bytes / R.MODELL.bytesJeEcke, true);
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

// Teilmenge für den weichen Schein: die Dreiecke der leuchtenden Stoffe (Band am Schornstein, Ring am Schieber, Ring an der Gondel,
// Hallenfenster), im selben 10-Byte-Format
export const LEUCHTEND = Object.freeze(['licht_orange', 'licht_gruen', 'fenster'].map((n) => R.MODELL.stoffe.indexOf(n)));
export function vorbereiten(buf) {
  const t = R.teileDesModells(buf.byteLength);
  const u8 = new Uint8Array(buf); const dv = new DataView(buf);
  const ecken = [];
  for (let i = 0; i < t.fest.anzahl; i += 3) if (LEUCHTEND.includes(dv.getUint8(i * 10 + 9))) ecken.push(i, i + 1, i + 2);
  const d = new Uint8Array(ecken.length * 10);
  ecken.forEach((e, j) => d.set(u8.subarray(e * 10, e * 10 + 10), j * 10));
  return { teile: t, schein: { daten: d, anzahl: ecken.length } };
}

// ---------- Programme
// Seile und Stäbe des Mastes sind dünner als ein Bildpunkt: sie werden um einen Bruchteil eines Bildpunkts aufgeblasen (uPx = Breite
// eines Bildpunkts der Zeichenfläche je Meter Abstand), damit sie als Linie und nicht als Punktreihe erscheinen
const VS = `attribute vec3 aP; attribute vec3 aN; attribute float aS; attribute float aAO; uniform mat4 uVP; uniform mat4 uM; uniform float uDick; uniform float uPx; uniform vec3 uAuge;
varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
void main(){ vec3 n = normalize(mat3(uM) * aN); vec4 p = uM * vec4(aP * 0.001, 1.0); vA = aAO;
  float w = aS > 9.5 ? 0.35 : (aS > 4.5 && aS < 5.5 ? 0.25 : 0.0);
  p.xyz += n * (uDick + w * uPx * length(uAuge - p.xyz)); vP = p.xyz; vN = n; vS = aS; gl_Position = uVP * p; }`;
// Stoffe (Reihenfolge wie MODELL.stoffe, Farben aus szene.py): 0 weiß, 1 hell, 2 mittel, 3 dunkel, 4 Boden, 5 Stahl, 6 Gas, 7 Licht
// orange, 8 Licht grün, 9 Fenster, 10 Seil. Vier Lichter wie die Flächenlichter der Probe (Haupt links vorn, Aufhellung rechts,
// zwei Kantenlichter von hinten), Randlicht; auf der Scheibe weiches Licht zur Mitte und Dunkel unter den Bauten (statt Schatten).
// Mit gebackenem Licht (uGebacken) dämpft die Verdeckung je Ecke (vA) Umgebungs- und gerichtetes Licht auf mix(AO_K, 1, vA), nicht
// das Leuchten und nicht Stahl (Mast) und Gas (Leitung): deren Ecken liegen meist in den Nachbarstäben bzw. -stücken, gebacken sind sie
// dort fast überall 0, auch oben. Die Scheibe nimmt ihr Dunkel aus dem Schattenbild (mix(SCHATTEN_K, 1, smoothstep(SCHATTEN_AB, 1, s))) statt aus
// den Kästen unter den Bauten. uSchein = 1 zeichnet den weichen Schein der leuchtenden Teile (aufgeblasen entlang der Normalen, addiert).
export const AO_K = 0.45;
export const SCHATTEN_K = 0.4;
export const SCHATTEN_AB = 0.9;
const SB = R.SCHATTEN;
const FS = `precision highp float; varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
uniform vec3 uAuge; uniform float uSchein; uniform float uGruen; uniform float uOrange; uniform float uFenster; uniform float uGebacken; uniform sampler2D uSchatten;
vec3 licht(vec3 N, vec3 V, vec3 L, vec3 farbe, vec3 alb, float sp, float gz){ float d = max(dot(N, L), 0.0); vec3 H = normalize(L + V); float s = pow(max(dot(N, H), 0.0), gz) * sp * step(0.0, dot(N, L)); return farbe * (alb * d + vec3(s)); }
float kasten(vec2 p, vec2 m, vec2 h, float r){ vec2 q = abs(p - m) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(uAuge - vP); if (dot(N, V) < 0.0) N = -N;
  int s = int(vS + 0.5); float nv = max(dot(N, V), 0.0);
  vec3 orange = vec3(1.0, 0.42, 0.05); vec3 gruen = vec3(0.12, 1.0, 0.18); vec3 fenster = vec3(1.0, 0.5, 0.16);
  if (uSchein > 0.5) {
    vec3 em; float a;
    if (s == 7) { em = orange; a = uOrange * 0.55; }
    else if (s == 8) { em = gruen; a = uGruen * 0.6; }
    else if (s == 9) { em = fenster; a = uFenster * 0.08; }
    else discard;
    a *= pow(nv, 1.5); gl_FragColor = vec4(pow(em, vec3(1.0 / 2.2)) * a, a); return;
  }
  vec3 alb = vec3(0.05); float sp = 0.2; float gz = 20.0; vec3 em = vec3(0.0); float emA = 0.0;
  if (s == 0) { alb = vec3(0.36, 0.37, 0.385); sp = 0.16; gz = 30.0; }
  else if (s == 1) { alb = vec3(0.12, 0.125, 0.13); sp = 0.08; gz = 26.0; }
  else if (s == 2) { alb = vec3(0.048, 0.050, 0.054); sp = 0.05; gz = 24.0; }
  else if (s == 3) { alb = vec3(0.022, 0.023, 0.026); sp = 0.05; gz = 20.0; }
  else if (s == 4) { alb = vec3(0.013, 0.0135, 0.015); sp = 0.008; gz = 5.0; }
  else if (s == 5) { alb = vec3(0.06, 0.064, 0.07); sp = 0.2; gz = 36.0; }
  else if (s == 6) { alb = vec3(0.85, 0.47, 0.03); sp = 0.35; gz = 36.0; }
  else if (s == 7) { alb = vec3(0.02); sp = 0.2; gz = 30.0; em = orange; emA = uOrange; }
  else if (s == 8) { alb = vec3(0.02); sp = 0.2; gz = 30.0; em = gruen; emA = uGruen; }
  else if (s == 9) { alb = vec3(0.02); sp = 0.1; gz = 20.0; em = fenster; emA = uFenster; }
  else if (s == 10) { alb = vec3(0.05, 0.052, 0.056); sp = 0.35; gz = 26.0; }
  vec3 c = alb * mix(vec3(0.05, 0.05, 0.06), vec3(0.16, 0.17, 0.19), N.z * 0.5 + 0.5);
  c += licht(N, V, normalize(vec3(-2.6, -3.6, 3.05)), vec3(0.62), alb, sp, gz);
  c += licht(N, V, normalize(vec3(3.2, -3.0, 0.85)), vec3(0.15, 0.16, 0.18), alb, sp, gz);
  c += licht(N, V, normalize(vec3(-3.0, 2.6, 1.85)), vec3(0.50, 0.55, 0.63), alb, sp, gz);
  c += licht(N, V, normalize(vec3(1.2, 2.4, 3.25)), vec3(0.36), alb, sp, gz);
  c += vec3(0.5, 0.56, 0.65) * pow(1.0 - nv, 4.0) * (0.04 + sp * 0.25) * (s == 4 ? 0.3 : 1.0);
  if (s == 4) {
    // Scheibe: zur Mitte hin weich heller, nach außen dunkler; unter den Bauten dunkler (statt Schatten)
    float r = length(vP.xy - vec2(-0.35, -0.3)); c *= mix(1.3, 0.6, smoothstep(0.1, 1.6, r));
    if (uGebacken > 0.5) c *= mix(${SCHATTEN_K.toFixed(3)}, 1.0, smoothstep(${SCHATTEN_AB.toFixed(3)}, 1.0, texture2D(uSchatten, vec2((vP.x - ${SB.mitte[0].toFixed(4)}) / ${SB.groesse.toFixed(4)} + 0.5, 0.5 - (vP.y - ${SB.mitte[1].toFixed(4)}) / ${SB.groesse.toFixed(4)})).r));
    else {
      float d = min(min(kasten(vP.xy, vec2(0.45, 0.14), vec2(0.6, 0.27), 0.0), kasten(vP.xy, vec2(0.77, -0.18), vec2(0.24, 0.08), 0.0)),
        min(length(vP.xy - vec2(-0.78, 0.32)) - 0.06, kasten(vP.xy, vec2(-0.08, -0.62), vec2(0.07, 0.07), 0.0)));
      c *= mix(0.6, 1.0, smoothstep(-0.03, 0.22, d));
    }
  }
  if (uGebacken > 0.5 && s != 5 && s != 6) c *= mix(${AO_K.toFixed(3)}, 1.0, vA);
  c = mix(c, em * (0.8 + 0.2 * nv), emA);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;
// Lichtstücke: Bänder, die zur Kamera schauen, entlang der Mittellinie der Seile (aU.x längs −1 … 1, aU.y quer −1 … 1); heller Kern
// und weicher Schein, addiert. aF = Farbe (linear) und Helligkeit.
const VL = 'attribute vec3 aP; attribute vec2 aU; attribute vec4 aF; uniform mat4 uVP; varying vec2 vU; varying vec4 vF; void main(){ vU = aU; vF = aF; gl_Position = uVP * vec4(aP, 1.0); }';
const FL = `precision mediump float; varying vec2 vU; varying vec4 vF;
void main(){ float d = abs(vU.y); float l = 1.0 - smoothstep(0.55, 1.0, abs(vU.x));
  float kern = 1.0 - smoothstep(0.25, 0.45, d); float hof = exp(-d * d * 6.0) * 0.35;
  vec3 c = vF.rgb * (kern + hof);
  float a = l * vF.a; gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) * a, 0.0); }`;
// Dampf: Flächen, die zur Kamera schauen, mit weichem Rand und etwas Rauschen (aU = Ecke −1 … 1; aF = Deckkraft, Saat, Alter).
const VD = 'attribute vec3 aP; attribute vec2 aU; attribute vec4 aF; uniform mat4 uVP; varying vec2 vU; varying vec4 vF; void main(){ vU = aU; vF = aF; gl_Position = uVP * vec4(aP, 1.0); }';
// highp: mit mediump (16 Bit, so auf vielen Tablets und im WebKit) gibt das Rauschen nur 0 und der Dampf verschwindet fast
const FD = `precision highp float; varying vec2 vU; varying vec4 vF;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 4375.8547); }
float rausch(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){ float r = length(vU); if (r > 1.0) discard;
  vec2 q = vU * 1.7 + vec2(vF.y, vF.y * 1.3) + vec2(0.0, -vF.z * 0.8);
  float n = rausch(q) * 0.6 + rausch(q * 2.3 + 7.0) * 0.4;
  float a = pow(1.0 - smoothstep(0.0, 1.0, r), 1.7) * (0.55 + 0.9 * (n - 0.5)) * vF.x;
  float hell = 0.62 + 0.14 * (vU.y * 0.6 - vU.x * 0.4) - 0.12 * vF.z;
  gl_FragColor = vec4(vec3(hell * 0.97, hell * 0.99, hell) * a, a); }`;

// Farben der Lichtstücke (linear): orange = FARBE.nimmt, grün = FARBE.gibt (modell.mjs)
const lin = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
const FARBEN = { nimmt: lin('#f5a93b'), gibt: lin('#69c350') };
export const BAND_BREITE = 0.014; // halbe Breite eines Lichtstücks (m), der helle Kern ist etwa ein Drittel davon
const ECKEN = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];

// Lichtstücke als Dreiecke (je Ecke 9 Zahlen: Lage, längs/quer, Farbe, Helligkeit), aus Zustand Z, Zeit T und Kamera K
export function baender(Z, T, K) {
  const aus = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const N = 6;
  Z.seile.forEach((sl, nr) => {
    if (!(sl.hell > 0)) return;
    const f = FARBEN[sl.farbe] || FARBEN.nimmt;
    const L = R.stueckLaenge(nr);
    for (const uc of R.stueckMitten(T, sl.rueck)) {
      const reihe = [];
      for (let j = 0; j <= N; j++) {
        const u = uc - L / 2 + (L * j) / N;
        const p = R.seilPunkt(nr, u);
        const t = norm(sub(R.seilPunkt(nr, Math.min(1, u + 0.02)), R.seilPunkt(nr, Math.max(0, u - 0.02))));
        const zuK = norm(sub(K.auge, p));
        let q = kreuz(t, zuK); const lq = Math.hypot(q[0], q[1], q[2]);
        q = lq > 1e-6 ? [q[0] / lq, q[1] / lq, q[2] / lq] : K.oben;
        const m = [p[0] + zuK[0] * 0.006, p[1] + zuK[1] * 0.006, p[2] + zuK[2] * 0.006]; // vor dem Seil
        const a = u >= 0 && u <= 1 ? sl.hell * R.stueckRand(u) : 0;
        reihe.push({ m, q, s: (2 * j) / N - 1, a });
      }
      for (let j = 0; j < N; j++) {
        for (const [ja, v] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) {
          const e = reihe[j + ja]; const w = BAND_BREITE;
          aus.push(e.m[0] + e.q[0] * w * v, e.m[1] + e.q[1] * w * v, e.m[2] + e.q[2] * w * v, e.s, v, f[0], f[1], f[2], e.a);
        }
      }
    }
  });
  return aus;
}
// Dampf als Dreiecke (je Ecke 9 Zahlen: Lage, Ecke, Deckkraft, Saat, Alter, frei), von hinten nach vorn
export function wolken(Z, T, K) {
  const aus = [];
  for (const w of R.dampfWolken(T, Z.dampf, K.auge)) {
    const g = w.r * 1.35;
    for (const [u, v] of ECKEN) {
      aus.push(w.p[0] + (K.rechts[0] * u + K.oben[0] * v) * g, w.p[1] + (K.rechts[1] * u + K.oben[1] * v) * g, w.p[2] + (K.rechts[2] * u + K.oben[2] * v) * g,
        u, v, w.a, w.saat, w.alter, 0);
    }
  }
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
  const st = { cv, gl, P: null, PL: null, PD: null, b: null, bSchein: null, bDyn: null, dynGroesse: 0, v: null, bAo: null, tex: null, gb: false };
  let lage = a.lage ? { ...R.ruhelage(), gier: a.lage.gier, nick: R.grenzeNick(a.lage.nick) } : R.ruhelage();
  if (a.standbild) lage = { ...lage, gier: a.standbild.gier, nick: R.grenzeNick(a.standbild.nick) };
  let ringDa = false; // zeigt der Aufrufer gerade den Ring?
  const zeigeRing = () => { if (!ringDa) { ringDa = true; a.rueckfall(); } };
  let raf = 0; let wecker = 0; let letztes = 0; let tLauf = 0; let umdrehungen = 0; let aktiv = false; let tot = false; let ziehId = null; let zuletztPunkt = null;

  function freigeben() {
    if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
    clearTimeout(wecker); wecker = 0;
    if (gl && !gl.isContextLost()) {
      for (const b of [st.b, st.bSchein, st.bDyn, st.bAo]) if (b) gl.deleteBuffer(b);
      if (st.tex) gl.deleteTexture(st.tex);
      for (const p of [st.P, st.PL, st.PD]) if (p) gl.deleteProgram(p.p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.b = st.bSchein = st.bDyn = st.bAo = st.tex = st.P = st.PL = st.PD = null; st.gb = false;
    if (cv) { cv.width = 1; cv.height = 1; if (cv.parentNode) cv.parentNode.removeChild(cv); }
  }
  function ende() {
    if (tot) return;
    tot = true;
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
    st.PD = programm(gl, VD, FD);
    st.P.ort.aAO = gl.getAttribLocation(st.P.p, 'aAO');
    st.b = puffer(new Uint8Array(buf));
    st.bSchein = puffer(st.v.schein.daten);
    st.bDyn = gl.createBuffer();
  }
  // gebackene Werte (g = {ao, bild} oder null): nur, wenn beide da sind; ein Fehler hier lässt das 3D wie ohne
  function setzeGebacken(g) {
    if (!g || !g.bild || tot || !gl || st.gb) return;
    try { st.bAo = aoPuffer(gl, g.ao); st.tex = schattenTextur(gl, g.bild); st.gb = true; } catch {
      if (st.bAo) gl.deleteBuffer(st.bAo);
      if (st.tex) gl.deleteTexture(st.tex);
      st.bAo = st.tex = null; st.gb = false;
    }
  }

  const laeuftSelbst = () => !a.standbild && a.stufe() === 'voll';

  // Modell: Lage Int16 (mm), Normale Int8 (normiert), Stoff Uint8; je Ecke 10 Bytes; dazu die Verdeckung (ein Byte je Ecke; ba = null:
  // überall frei, so für die Schein-Teilmenge)
  function teil(b, ba, erste, anzahl) {
    const o = st.P.ort;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.vertexAttribPointer(o.aP, 3, gl.SHORT, false, 10, 0);
    gl.vertexAttribPointer(o.aN, 3, gl.BYTE, true, 10, 6);
    gl.vertexAttribPointer(o.aS, 1, gl.UNSIGNED_BYTE, false, 10, 9);
    bindeAo(gl, o, ba);
    gl.drawArrays(gl.TRIANGLES, erste, anzahl);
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
  function zeichne(T, umd) {
    const m = R.pufferMass(a.massstab(), win.devicePixelRatio);
    if (cv.width !== m.b || cv.height !== m.h) { cv.width = m.b; cv.height = m.h; }
    gl.viewport(0, 0, m.b, m.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const K = R.kamera(lage.gier, lage.nick);
    const p = st.P; const o = p.ort;
    gl.useProgram(p.p); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    for (const x of [o.aP, o.aN, o.aS]) gl.enableVertexAttribArray(x);
    gl.uniformMatrix4fv(o.uVP, false, K.vp);
    gl.uniform3fv(o.uAuge, K.auge);
    gl.uniform1f(o.uPx, 1 / (R.F_PX * K.s * (m.b / R.FLAECHE.b)));
    gl.uniform1f(o.uGruen, Z.gruen); gl.uniform1f(o.uOrange, Z.orange); gl.uniform1f(o.uFenster, Z.fenster);
    gl.uniform1f(o.uSchein, 0);
    gl.uniform1f(o.uDick, 0);
    gl.uniform1f(o.uGebacken, st.gb ? 1 : 0);
    if (st.gb) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(o.uSchatten, 0); }
    const t = st.v.teile; const ba = st.gb ? st.bAo : null;
    gl.uniformMatrix4fv(o.uM, false, R.EINHEIT);
    teil(st.b, ba, t.fest.erste, t.fest.anzahl);
    gl.uniformMatrix4fv(o.uM, false, R.rotorMatrix(umd));
    teil(st.b, ba, t.rotor.erste, t.rotor.anzahl);
    // weicher Schein um die leuchtenden Teile (dünne Schale um sie herum, addiert)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    gl.uniformMatrix4fv(o.uM, false, R.EINHEIT);
    gl.uniform1f(o.uSchein, 1);
    gl.uniform1f(o.uDick, 0.006); teil(st.bSchein, null, 0, st.v.schein.anzahl);
    gl.uniform1f(o.uDick, 0.014); teil(st.bSchein, null, 0, st.v.schein.anzahl);
    for (const x of [o.aN, o.aS]) gl.disableVertexAttribArray(x);
    bindeAo(gl, o, null);
    // Lichtstücke auf den Seilen (addiert), dann der Dampf von hinten nach vorn (vorab multipliziertes Alpha)
    if (Z.stuecke) {
      gl.useProgram(st.PL.p); gl.uniformMatrix4fv(st.PL.ort.uVP, false, K.vp);
      dynamisch(st.PL, baender(Z, T, K));
    }
    if (Z.dampf > 0) {
      gl.useProgram(st.PD.p); gl.uniformMatrix4fv(st.PD.ort.uVP, false, K.vp);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      dynamisch(st.PD, wolken(Z, T, K));
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---------- Bildschleife: in „voll“ laufend; sonst nur solange etwas läuft, dazu ein Wecker für den Beginn der Rückkehr
  function bild(ms) {
    raf = 0;
    if (tot || !gl) return;
    if (gl.isContextLost()) { verloren(); return; }
    const dt = letztes ? Math.min(0.1, Math.max(0, (ms - letztes) / 1000)) : 0;
    letztes = ms;
    if (laeuftSelbst()) { tLauf += dt; umdrehungen = (umdrehungen + dt * Z.drehzahl) % 1; }
    lage = R.lauf(lage, dt, win.performance.now());
    try { zeichne(tLauf, umdrehungen); } catch (e) { verloren(); return; }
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
  // schließt die Ansicht nicht, ein Wischen über 24 px schließt nie). Die Bedienflächen rechts liegen außerhalb und bleiben unberührt.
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
    // Stufe geändert: ein Bild, danach läuft die Schleife nur weiter, wenn sie darf
    stufe: () => anstossen(),
    // neue Werte (Fluss, Preisstufe): neuer Zustand und ein Bild (der Rotor dreht ohne Sprung mit der neuen Drehzahl weiter)
    setze(szene) { Z = R.zustand(szene); anstossen(); },
    // Standbild zur Zeit t (s): ein Bild, auf eine gewöhnliche 2D-Fläche kopiert, Kontext frei
    stelle(t) {
      if (tot || !aktiv || !a.standbild) return;
      if (!bereit) { spaeter = t; return; } // das Schattenbild ist noch unterwegs
      try {
        const T = Math.max(0, t);
        zeichne(T, T * Z.drehzahl);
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
