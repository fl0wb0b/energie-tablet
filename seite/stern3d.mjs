// Übersicht als 3D-Bühne (WebGL von Hand, ohne Bibliothek): unter dem SVG der Übersicht liegen dunkle Metallringe mit
// leuchtendem Band, leuchtende Speichen, laufende Perlen und eine Metallkugel als Nabe auf einem glänzenden Boden (Variante B
// der Probe). Texte, Symbole und die rechte Spalte bleiben SVG. Rechnung in stern3dmodell.mjs; hier Zeichenfläche, Programme
// und Zeichnen (der Shader-Helfer programm() kommt aus wp3d.mjs).
// Eigene Bildschleife gibt es nicht: gezeichnet wird nur, wenn stern.mjs es aus bewege() verlangt (also in den Takten der
// Übersicht), und nur, wenn sich etwas geändert hat. Was sich nur selten ändert (Boden, Spiegelbilder, Metallringe, Speichen),
// wird einmal gezeichnet und als Bild behalten; je Takt kommen nur Band, Schein, Perlen und Nabe darauf.
// Ohne WebGL gibt erzeuge() null zurück; bei Fehler oder verlorenem Kontext meldet sich die Bühne über a.rueckfall() ab
// (stern.mjs zeigt dann die 2D-Übersicht). Für Standbilder (#t) wird jedes Bild auf eine 2D-Fläche kopiert (Firefox ohne
// Fenster nimmt eine WebGL-Fläche sonst nicht auf).
import * as R from './stern3dmodell.mjs';
import { programm } from './wp3d.mjs';

const z6 = (v) => Number(v).toFixed(6);
const v3 = (a) => `vec3(${a.map(z6).join(', ')})`;

// ---------- Programme
// Teile (Metallring, Scheibe, Band, Speiche, Nabe) und ihr Spiegelbild im Boden (uSpiegel = 1: z → −z)
const VG = `attribute vec3 aP; attribute vec3 aN; uniform mat4 uVP; uniform mat4 uM; uniform float uSpiegel;
varying vec3 vP; varying vec3 vN; varying float vU;
void main(){ vec4 p = uM * vec4(aP, 1.0); vec3 n = normalize(mat3(uM) * aN);
  if (uSpiegel > 0.5) { p.z = -p.z; n.z = -n.z; }
  vP = p.xyz; vN = n; vU = aN.x; gl_Position = uVP * p; }`;
// Stoffe: 0 Metallring, 1 Scheibe innen, 2 Band leuchtend, 3 Band ohne Leuchten (grau), 4 Speiche leuchtend, 5 Speiche dunkel,
// 6 Nabenscheibe, 7 Nabe (Kugel, nur im Spiegelbild), 8 Schein um das Band, 9 Schein längs der Speiche (beide additiv).
// Drei Lichter wie in der Probe, Randlicht; das farbige Licht in der Mitte des eigenen Rings wirkt auf die Innenseite des Metalls
// und die Scheibe (warmer Fleck vorn auf der Scheibe). Die Scheibe glänzt matt im Kantenlicht von hinten, ihr hinterer Teil liegt
// im Schatten des Metallrings. Glanzlichter über exp() des Abstands, nicht pow() nahe 1.
const FG = `precision highp float; varying vec3 vP; varying vec3 vN; varying float vU;
uniform vec3 uAuge; uniform float uStoff; uniform vec3 uFarbe; uniform float uStaerke; uniform float uDeck; uniform float uSpiegel;
uniform vec3 uLichtOrt; uniform vec3 uLichtFarbe; uniform float uLichtWeite; uniform float uRr; uniform vec3 uL1; uniform vec3 uL2; uniform vec3 uL3;
uniform vec3 uBodenLicht; uniform vec2 uAus; uniform float uSpiegelWeite;
float glanz(vec3 N, vec3 V, vec3 L, float gz){ vec3 H = normalize(L + V); return exp(-gz * (1.0 - max(dot(N, H), 0.0))) * step(0.0, dot(N, L)); }
vec3 lichter(vec3 N, vec3 V, vec3 alb, vec3 sp, float gz){
  vec3 L = normalize(uL1 - vP); vec3 c = vec3(0.80) * (alb * max(dot(N, L), 0.0) + sp * glanz(N, V, L, gz));
  L = normalize(uL2 - vP); c += vec3(0.62, 0.68, 0.80) * (alb * max(dot(N, L), 0.0) + sp * glanz(N, V, L, gz));
  L = normalize(uL3 - vP); c += vec3(0.20) * (alb * max(dot(N, L), 0.0) + sp * glanz(N, V, L, gz));
  return c; }
vec3 ringlicht(vec3 N, vec3 V, vec3 alb, vec3 sp, float gz){
  vec3 d = uLichtOrt - vP; float l2 = dot(d, d); vec3 L = d * inversesqrt(l2);
  float ab = uLichtWeite / (uLichtWeite + l2);
  return uLichtFarbe * ab * (alb * max(dot(N, L), 0.0) + sp * glanz(N, V, L, gz)); }
void main(){
  int s = int(uStoff + 0.5);
  if (s >= 8) { float a = exp(-vU * vU * (s == 8 ? 6.0 : 4.0)) * uStaerke * uDeck; gl_FragColor = vec4(pow(uFarbe, vec3(1.0 / 2.2)) * a, 0.0); return; }
  vec3 N = normalize(vN); vec3 V = normalize(uAuge - vP); if (dot(N, V) < 0.0) N = -N;
  float nv = max(dot(N, V), 0.0); float fr = pow(1.0 - nv, 5.0);
  vec3 c = vec3(0.0);
  if (s == 1) {
    // Kantenlicht von hinten: matter Glanz; Schatten des Metallrings (Höhe 0,24 r am Innenrand 0,78 r) weich
    vec3 Lk = normalize(uL2 - vP); vec2 p = vP.xy - uLichtOrt.xy; vec2 u = normalize(Lk.xy); float ri = 0.78 * uRr;
    float pu = dot(p, u); float sw = -pu + sqrt(max(0.0, pu * pu - dot(p, p) + ri * ri));
    float hell = smoothstep(-0.05 * uRr, 0.07 * uRr, (sw + 0.12 * uRr) * Lk.z / length(Lk.xy) - 0.24 * uRr);
    c = vec3(0.0008) + vec3(0.10, 0.105, 0.11) * hell * glanz(N, V, Lk, 5.0);
    // farbiges Licht des Rings nur am Rand der Scheibe: in der Mitte bliebe sonst ein Farbfleck über dem Symbol (Wallbox kaum lesbar)
    c += ringlicht(N, V, vec3(0.05), vec3(1.25), 4.0) * smoothstep(0.42, 0.76, length(vP.xy - uLichtOrt.xy) / uRr);
    c *= 0.15; // Draufsicht: die Scheibe innen schaut zur Kamera und spiegelt mehr – auf die Helligkeit der Probe (NEIG=8) gedämpft
  } else if (s == 2) {
    vec3 f = uFarbe * uStaerke;
    c = f * (0.95 + 0.4 * nv) + lichter(N, V, vec3(0.0), vec3(0.18), 140.0);
  } else if (s == 4) {
    c = uFarbe * uStaerke * (0.7 + 0.45 * nv) + lichter(N, V, vec3(0.0), vec3(0.2), 80.0);
  } else if (s == 7) {
    vec3 b = vec3(0.55, 0.57, 0.6);
    c = b * 0.04 + lichter(N, V, b * 0.1, b * 1.4, 90.0) + vec3(0.3) * fr;
  } else {
    // Metall: dunkel, scharfe helle Glanzlichter, Randlicht; innen das farbige Licht des eigenen Rings
    vec3 b = s == 0 ? vec3(0.05, 0.052, 0.056) : s == 3 ? vec3(0.069) : s == 5 ? vec3(0.033) : vec3(0.03, 0.031, 0.034);
    float gz = s == 0 ? 110.0 : s == 3 || s == 5 ? 16.0 : 50.0; // dünne Teile: breites Glanzlicht, sonst flimmert es
    c = b * (s == 5 ? 0.25 : 0.02) + lichter(N, V, b * 0.08, (s == 3 || s == 5 ? vec3(0.05) : vec3(0.16)) + b * 1.5, gz);
    c += ringlicht(N, V, b * 3.0, vec3(0.4), 20.0);
  }
  c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)) * uDeck;
  if (uSpiegel > 0.5) {
    float m = 1.0 - clamp((length(vP.xy - uBodenLicht.xy) - uAus.x) / (uAus.y - uAus.x), 0.0, 1.0);
    c *= 0.32 * m * exp(vP.z / uSpiegelWeite);
  }
  gl_FragColor = vec4(c, 1.0);
}`;
// Boden: fast schwarz und glänzend; im hellen Bereich (Ausblenden um BODEN_LICHT wie im Probebild) nach rechts hinten heller
// (weiches Spiegelbild des Kantenlichts, Stärke und Breite aus dem Probebild angepasst; am Rand des Bereichs eine helle Sichel), unter
// leuchtenden Ringen ein farbiger Fleck; außerhalb ganz schwarz (und vor der rechten Spalte sicher schwarz). Wird additiv über
// die Spiegelbilder gelegt. Feines Rauschen gegen Stufen im dunklen Verlauf.
const VB = `attribute vec3 aP; uniform mat4 uVP; uniform mat4 uM; varying vec3 vP;
void main(){ vec4 p = uM * vec4(aP, 1.0); vP = p.xyz; gl_Position = uVP * p; }`;
const FB = `precision highp float; varying vec3 vP;
uniform vec3 uNabe; uniform vec3 uBodenLicht; uniform vec2 uAus; uniform vec2 uRand; uniform float uR; uniform vec3 uAuge;
uniform vec3 uKc; uniform vec3 uKn; uniform vec3 uKx; uniform vec3 uKy; uniform float uKh;
uniform vec4 uRing[6]; uniform vec3 uRingFarbe[6];
void main(){
  float m = (1.0 - clamp((length(vP.xy - uBodenLicht.xy) - uAus.x) / (uAus.y - uAus.x), 0.0, 1.0)) * (1.0 - smoothstep(uRand.x, uRand.y, gl_FragCoord.x));
  // Spiegelbild des Kantenlichts: Abstand des gespiegelten Strahls vom Quadrat, weich (Rauheit des Bodens)
  vec3 D = normalize(vP - uAuge); vec3 Rr = vec3(D.xy, -D.z); float dn = dot(Rr, uKn); float k = 0.0;
  if (dn < -0.0001) { float t = dot(uKc - vP, uKn) / dn; vec3 Q = vP + Rr * t - uKc; vec2 q = max(abs(vec2(dot(Q, uKx), dot(Q, uKy))) - uKh, 0.0); k = exp(-length(q) / 0.42); }
  vec3 c = vec3(0.0011, 0.00115, 0.0013) + vec3(0.165, 0.17, 0.19) * k;
  for (int i = 0; i < 6; i++) {
    vec4 r = uRing[i];
    if (r.w > 0.0) { float e = length(vP.xy - r.xy) / r.z; float g = max(e - 0.9, 0.0) / 0.6; c += uRingFarbe[i] * r.w * exp(-g * g); }
  }
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // ohne sin(): auf jedem Grafikchip gleich
  gl_FragColor = vec4(max(pow(c, vec3(1.0 / 2.2)) * m + (n - 0.5) / 255.0 * step(0.004, m), 0.0), 0.0);
}`;
// Behaltenes Bild der seltenen Teile, ganz über die Fläche gelegt
const VK = 'attribute vec2 aP; void main(){ gl_Position = vec4(aP, 0.0, 1.0); }';
const FK = 'precision highp float; uniform sampler2D uT; uniform vec2 uGroesse; void main(){ gl_FragColor = texture2D(uT, gl_FragCoord.xy / uGroesse); }';
// Perlen und Nabe als Kugeln in Bildschirmlage (Ort und Halbmesser genau wie der 2D-Punkt bzw. die 2D-Nabe), beleuchtet wie die
// Teile; Perlen mit weichem Schein. aU: Lage im Viereck in Halbmessern, aF: Farbe (linear) und Deckkraft, aS: Halbmesser in
// Pufferpixeln (weiche Kante über etwa einen Bildpunkt). Ausgabe mit vorab multipliziertem Alpha (der Schein hat Alpha 0).
const VP = `attribute vec2 aP; attribute vec2 aU; attribute vec4 aF; attribute float aS; varying vec2 vU; varying vec4 vF; varying float vS;
void main(){ vU = aU; vF = aF; vS = aS; gl_Position = vec4(aP, 0.0, 1.0); }`;
const FP = `precision highp float; varying vec2 vU; varying vec4 vF; varying float vS;
uniform float uArt; uniform vec3 uSx; uniform vec3 uSy; uniform vec3 uSz; uniform vec3 uD1; uniform vec3 uD2; uniform vec3 uD3;
float glanz(vec3 N, vec3 V, vec3 L, float gz){ vec3 H = normalize(L + V); return exp(-gz * (1.0 - max(dot(N, H), 0.0))) * step(0.0, dot(N, L)); }
void main(){
  float r = length(vU); vec3 f = vF.rgb;
  float a = clamp((1.0 - r) * vS + 0.5, 0.0, 1.0) * vF.a;
  vec3 c = vec3(0.0);
  if (a > 0.0) {
    float z = sqrt(max(0.0, 1.0 - min(r * r, 1.0)));
    vec3 N = normalize(vU.x * uSx + vU.y * uSy + z * uSz); vec3 V = uSz; float fr = pow(1.0 - z, 4.0);
    if (uArt < 0.5) {
      c = f * (1.0 + 0.55 * z) + vec3(0.7) * glanz(N, V, uD1, 60.0) + vec3(0.3) * glanz(N, V, uD2, 40.0);
    } else {
      // Chrom: spiegelt oben den hellen Raum, unten den dunklen Boden; scharfe Glanzlichter der drei Lichter
      vec3 R = reflect(-V, N);
      c = mix(vec3(0.006), vec3(0.20, 0.21, 0.23), smoothstep(-0.15, 0.7, R.z)) + vec3(0.05) * fr;
      c += vec3(2.2) * glanz(N, V, uD1, 260.0) + vec3(1.4, 1.5, 1.7) * glanz(N, V, uD2, 200.0) + vec3(0.6) * glanz(N, V, uD3, 160.0);
    }
  }
  vec3 o = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)) * a;
  if (uArt < 0.5) { float g = exp(-r * r * 1.4) * 0.3 * vF.a; o += pow(f, vec3(1.0 / 2.2)) * g * (1.0 - a); }
  gl_FragColor = vec4(o, a);
}`;

const PERLEN_MAX = 6 * 12 + 1; // sechs Speichen zu je höchstens zwölf Plätzen, dazu die Nabe
const SCHEIN_PERLE = 2.6; // Viereck einer Perle in Halbmessern (Schein)
const NABE_RAND = 1.15;

// Erzeugt die Bühne in a.huelle (Hülle der Übersicht, #uebersicht). a: {doc, win, huelle, buehne, standbild, rueckfall()}.
// Gibt null zurück, wenn es kein WebGL gibt oder der Aufbau scheitert (dann bleibt die 2D-Übersicht).
export function erzeuge(a) {
  const doc = a.doc; const win = a.win;
  let cv = null; let gl = null;
  try {
    cv = doc && typeof doc.createElement === 'function' ? doc.createElement('canvas') : null;
    if (!cv || typeof cv.getContext !== 'function') return null;
    const opt = { antialias: true, alpha: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: !!a.standbild, powerPreference: 'low-power' };
    gl = cv.getContext('webgl', opt) || cv.getContext('experimental-webgl', opt);
  } catch { gl = null; }
  if (!gl) return null;

  const SZ = R.szene();
  const K = R.kamera();
  const st = { P: null, PB: null, PK: null, PP: null, g: {}, bPerlen: null, bVoll: null, tex: null };
  let tot = false; let kopie = null;
  let mass = { b: 0, h: 0, f: 1 }; let messe = true;
  let letzterS = null; const letzterD = new Float64Array(8 + PERLEN_MAX * 4); let dGueltig = false;
  let behalten = true; let geprueft = false; // gelingt das Kopieren nicht (Fehler beim ersten Mal), zeichnet die Bühne alles je Bild
  const perlDaten = new Float32Array(PERLEN_MAX * 6 * 9);

  // ---------- Aufbau
  function geo(n) {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, n.ecken, gl.STATIC_DRAW);
    const i = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, n.indizes, gl.STATIC_DRAW);
    return { b, i, n: n.indizes.length };
  }
  function aufbauen() {
    st.P = programm(gl, VG, FG);
    st.PB = programm(gl, VB, FB);
    st.PK = programm(gl, VK, FK);
    st.PP = programm(gl, VP, FP);
    st.g.metall = geo(R.torus(R.MASS.metallR, R.MASS.metallQ, 96, 16));
    st.g.band = geo(R.torus(R.MASS.metallR, R.MASS.bandQ, 128, 8));
    st.g.scheibe = geo(R.scheibe(64));
    st.g.rohr = geo(R.rohr(12));
    st.g.kugel = geo(R.kugel(24, 12));
    st.g.schein = geo(R.scheinRing(0.42, 96));
    st.g.streifen = geo(R.scheinStreifen());
    st.g.flaeche = geo(R.flaeche());
    st.bPerlen = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.bPerlen); gl.bufferData(gl.ARRAY_BUFFER, perlDaten.byteLength, gl.DYNAMIC_DRAW);
    st.bVoll = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.bVoll); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    st.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, st.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function freigeben() {
    if (gl && !gl.isContextLost()) {
      for (const k in st.g) { gl.deleteBuffer(st.g[k].b); gl.deleteBuffer(st.g[k].i); }
      for (const b of [st.bPerlen, st.bVoll]) if (b) gl.deleteBuffer(b);
      for (const p of [st.P, st.PB, st.PK, st.PP]) if (p) gl.deleteProgram(p.p);
      if (st.tex) gl.deleteTexture(st.tex);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.g = {}; st.bPerlen = st.bVoll = st.tex = st.P = st.PB = st.PK = st.PP = null;
    if (cv) { cv.width = 1; cv.height = 1; if (cv.parentNode) cv.parentNode.removeChild(cv); }
    if (kopie) { kopie.width = 1; kopie.height = 1; if (kopie.parentNode) kopie.parentNode.removeChild(kopie); kopie = null; }
  }
  const neuMessen = () => { messe = true; };
  function ende() {
    if (tot) return;
    tot = true;
    cv.removeEventListener('webglcontextlost', verloren);
    if (win && typeof win.removeEventListener === 'function') win.removeEventListener('resize', neuMessen);
    freigeben();
    gl = null;
  }
  // Kontext verloren (Speicher knapp, GPU zurückgesetzt): abmelden, 2D statt 3D, ohne Meldung
  function verloren() {
    if (tot) return;
    ende();
    a.rueckfall();
  }

  // ---------- Größe: Gerätepixel, höchstens Faktor 2 je Entwurfspixel (Bühne skaliert mit #buehne)
  function groesse() {
    if (!messe) return;
    messe = false;
    let k = 1;
    try { const r = a.buehne && a.buehne.getBoundingClientRect(); if (r && r.width > 0) k = r.width / R.BILD.b; } catch { k = 1; }
    const m = R.pufferMass(k, win && win.devicePixelRatio);
    if (m.b === mass.b && m.h === mass.h) return;
    mass = m;
    cv.width = m.b; cv.height = m.h;
    if (kopie) { kopie.width = m.b; kopie.height = m.h; }
    letzterS = null;
  }

  // ---------- Hilfen fürs Zeichnen
  let attr = [];
  function nutze(p, liste) {
    for (const i of attr) gl.disableVertexAttribArray(i);
    attr = [];
    gl.useProgram(p.p);
    for (const n of liste) if (p.ort[n] >= 0) { gl.enableVertexAttribArray(p.ort[n]); attr.push(p.ort[n]); }
  }
  const u1 = (p, n, v) => { if (p.ort[n]) gl.uniform1f(p.ort[n], v); };
  const u2 = (p, n, v) => { if (p.ort[n]) gl.uniform2fv(p.ort[n], v); };
  const u3 = (p, n, v) => { if (p.ort[n]) gl.uniform3fv(p.ort[n], v); };
  const um = (p, n, v) => { if (p.ort[n]) gl.uniformMatrix4fv(p.ort[n], false, v); };
  function teil(g, M) {
    const o = st.P.ort;
    gl.uniformMatrix4fv(o.uM, false, M);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.vertexAttribPointer(o.aP, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(o.aN, 3, gl.FLOAT, false, 24, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.i);
    gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0);
  }
  function stoff(s, farbe = [0, 0, 0], staerke = 0, deck = 1, licht = null) {
    const p = st.P;
    u1(p, 'uStoff', s); u3(p, 'uFarbe', farbe); u1(p, 'uStaerke', staerke); u1(p, 'uDeck', deck);
    u3(p, 'uLichtFarbe', licht ? licht.farbe : [0, 0, 0]); u3(p, 'uLichtOrt', licht ? licht.ort : [0, 0, 1]); u1(p, 'uLichtWeite', licht ? licht.weite : 1);
    if (licht) u1(p, 'uRr', licht.rr);
  }
  const spiegelOrt = (q) => [q[0], q[1], -q[2]];
  function gemeinsam(p, spiegel) {
    um(p, 'uVP', K.vp); u3(p, 'uAuge', K.auge);
    u3(p, 'uNabe', SZ.boden.mitte); u3(p, 'uBodenLicht', SZ.boden.licht); u2(p, 'uAus', SZ.boden.aus);
    const L = R.LICHT;
    u3(p, 'uL1', spiegel ? spiegelOrt(L.haupt) : L.haupt); u3(p, 'uL2', spiegel ? spiegelOrt(L.kante) : L.kante); u3(p, 'uL3', spiegel ? spiegelOrt(L.auf) : L.auf);
    u1(p, 'uSpiegel', spiegel ? 1 : 0); u1(p, 'uSpiegelWeite', 16 * R.S0);
  }
  // farbiges Licht in der Ringmitte (nur leuchtende Ringe; sonst schwarz) und Ring r für den Schatten auf der Scheibe
  const ringLicht = (k, f, e) => ({ ort: R.ringMatrizen(k.ring, e).licht, farbe: f.lin.map((c) => (f.leuchtet ? c * 0.9 * e : 0)), weite: (0.35 * k.ring.rr) ** 2, rr: k.ring.rr * R.aufbauMass(e) });

  // ---------- Seltene Teile: Spiegelbilder, Boden, Metallringe, Scheiben, Speichen, Nabenscheibe
  function zeichneStatisch(z) {
    gl.viewport(0, 0, mass.b, mass.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND);
    // Spiegelbilder (unter dem Boden)
    const p = st.P;
    nutze(p, ['aP', 'aN']);
    gemeinsam(p, true);
    for (const id of R.IDS) {
      const k = SZ.knoten[id]; const r = z.ringe[id]; const f = R.farbe(r.zustand);
      if (r.sicht > 0 && r.e > 0) {
        const M = R.ringMatrizen(k.ring, r.e); const d = r.e * r.sicht;
        stoff(0, [0, 0, 0], 0, d, ringLicht(k, f, d)); teil(st.g.metall, M.metall);
        stoff(f.leuchtet ? 2 : 3, f.lin, 1, d); teil(st.g.band, M.band);
      }
      if (r.e > 0) { stoff(r.an ? 4 : 5, f.lin, 1.0, 1); teil(st.g.rohr, R.speicheMatrix(k.speiche, r.e)); }
    }
    const nb = SZ.nabe;
    stoff(7, [0, 0, 0], 0, z.nabe.deckkraft); teil(st.g.kugel, R.teilMatrix(nb.mitte, 0, nb.r, nb.r, nb.r));
    // Boden, additiv über die Spiegelbilder
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const b = st.PB;
    nutze(b, ['aP']);
    gemeinsam(b, false);
    u1(b, 'uR', R.STERN.R * R.S0);
    const KF = R.KANTENFLAECHE;
    u3(b, 'uKc', KF.mitte); u3(b, 'uKn', KF.n); u3(b, 'uKx', KF.x); u3(b, 'uKy', KF.y); u1(b, 'uKh', KF.halb);
    u2(b, 'uRand', [(690 - R.FLAECHE.x) * mass.f, (R.FLAECHE.b - R.FLAECHE.x) * mass.f]);
    const ringe = new Float32Array(24); const farben = new Float32Array(18);
    R.IDS.forEach((id, i) => {
      const k = SZ.knoten[id]; const r = z.ringe[id]; const f = R.farbe(r.zustand);
      ringe.set([k.ring.mitte[0], k.ring.mitte[1], k.ring.rr, f.leuchtet ? r.e * r.sicht : 0], i * 4);
      farben.set(f.lin.map((c) => c * 0.006), i * 3);
    });
    if (b.ort['uRing[0]']) gl.uniform4fv(b.ort['uRing[0]'], ringe);
    if (b.ort['uRingFarbe[0]']) gl.uniform3fv(b.ort['uRingFarbe[0]'], farben);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniformMatrix4fv(b.ort.uM, false, R.teilMatrix(SZ.boden.mitte, 0, SZ.boden.r, SZ.boden.r, 1));
    gl.bindBuffer(gl.ARRAY_BUFFER, st.g.flaeche.b);
    gl.vertexAttribPointer(b.ort.aP, 3, gl.FLOAT, false, 24, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, st.g.flaeche.i);
    gl.drawElements(gl.TRIANGLES, st.g.flaeche.n, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);
    // Teile
    nutze(p, ['aP', 'aN']);
    gemeinsam(p, false);
    for (const id of R.IDS) {
      const k = SZ.knoten[id]; const r = z.ringe[id]; const f = R.farbe(r.zustand);
      if (r.sicht > 0 && r.e > 0) {
        const M = R.ringMatrizen(k.ring, r.e); const d = r.e * r.sicht; const licht = ringLicht(k, f, d);
        stoff(0, [0, 0, 0], 0, d, licht); teil(st.g.metall, M.metall);
        stoff(1, [0, 0, 0], 0, d, licht); teil(st.g.scheibe, M.innen);
      }
      if (r.e > 0) { stoff(r.an ? 4 : 5, f.lin, 1.0, 1); teil(st.g.rohr, R.speicheMatrix(k.speiche, r.e)); }
    }
    stoff(6, [0, 0, 0], 0, z.nabe.deckkraft); teil(st.g.scheibe, R.teilMatrix(nb.scheibe, 0, nb.scheibeR, nb.scheibeR, nb.scheibeH));
    // Schein längs der leuchtenden Speichen (auf dem Boden, additiv)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    for (const id of R.IDS) {
      const k = SZ.knoten[id]; const r = z.ringe[id];
      if (r.an && r.e > 0) { stoff(9, R.farbe(r.zustand).lin, 0.3, 1); teil(st.g.streifen, R.speicheScheinMatrix(k.speiche, r.e)); }
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  function behalte() {
    if (!behalten) return;
    gl.bindTexture(gl.TEXTURE_2D, st.tex);
    gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, mass.b, mass.h, 0);
    if (!geprueft) { geprueft = true; if (gl.getError() !== gl.NO_ERROR) behalten = false; } // einmal nachsehen (hält kurz an)
  }
  function zeigeBehalten() {
    gl.viewport(0, 0, mass.b, mass.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const p = st.PK;
    nutze(p, ['aP']);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex);
    if (p.ort.uT) gl.uniform1i(p.ort.uT, 0);
    u2(p, 'uGroesse', [mass.b, mass.h]);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bVoll);
    gl.vertexAttribPointer(p.ort.aP, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // ---------- Je Takt: Band (atmet), Schein um das Band, Perlen, Nabe
  function zeichneDynamisch(z) {
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    const p = st.P;
    nutze(p, ['aP', 'aN']);
    gemeinsam(p, false);
    for (const id of R.IDS) {
      const k = SZ.knoten[id]; const r = z.ringe[id]; const f = R.farbe(r.zustand);
      if (!(r.sicht > 0) || !(r.e > 0)) continue;
      stoff(f.leuchtet ? 2 : 3, f.lin, R.bandStaerke(r.strich), r.e * r.sicht); teil(st.g.band, R.ringMatrizen(k.ring, r.e).band);
    }
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (const id of R.IDS) {
      const k = SZ.knoten[id]; const r = z.ringe[id]; const f = R.farbe(r.zustand);
      if (!(r.sicht > 0) || !(r.e > 0) || !f.leuchtet) continue;
      stoff(8, f.lin, 0.13 * R.bandStaerke(r.strich), r.e * r.sicht); teil(st.g.schein, R.ringMatrizen(k.ring, r.e).schein);
    }
    // Perlen und Nabe
    let n = 0;
    const ecke = (x, y, ux, uy, f, deck, rPx) => {
      const c = R.clip(x, y);
      perlDaten.set([c[0], c[1], ux, uy, f[0], f[1], f[2], deck, rPx], n * 9); n++;
    };
    const viereck = (x, y, r, g, f, deck) => {
      const rPx = r * mass.f;
      for (const [ux, uy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) ecke(x + ux * g * r, y - uy * g * r, ux * g, uy * g, f, deck, rPx);
    };
    for (const id of R.IDS) {
      const r = z.ringe[id]; const f = R.farbe(r.zustand).lin;
      for (const q of R.perlen(SZ.knoten[id], r.punkte)) if (n < (PERLEN_MAX - 1) * 6) viereck(q.x, q.y, q.r, SCHEIN_PERLE, f, q.deckkraft);
    }
    const nPerlen = n;
    if (z.nabe.deckkraft > 0) viereck(R.STERN.M.x, R.STERN.M.y, R.MASS.nabeR * z.nabe.r / 9, NABE_RAND, [0, 0, 0], z.nabe.deckkraft);
    if (!n) return;
    const q = st.PP;
    nutze(q, ['aP', 'aU', 'aF', 'aS']);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    u3(q, 'uSx', R.ACHSEN.rechts); u3(q, 'uSy', R.ACHSEN.oben); u3(q, 'uSz', R.ACHSEN.zurKamera);
    u3(q, 'uD1', R.RICHTUNG.haupt); u3(q, 'uD2', R.RICHTUNG.kante); u3(q, 'uD3', R.RICHTUNG.auf);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bPerlen);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, perlDaten.subarray(0, n * 9));
    gl.vertexAttribPointer(q.ort.aP, 2, gl.FLOAT, false, 36, 0);
    gl.vertexAttribPointer(q.ort.aU, 2, gl.FLOAT, false, 36, 8);
    gl.vertexAttribPointer(q.ort.aF, 4, gl.FLOAT, false, 36, 16);
    gl.vertexAttribPointer(q.ort.aS, 1, gl.FLOAT, false, 36, 32);
    if (nPerlen) { u1(q, 'uArt', 0); gl.drawArrays(gl.TRIANGLES, 0, nPerlen); }
    if (n > nPerlen) { u1(q, 'uArt', 1); gl.drawArrays(gl.TRIANGLES, nPerlen, n - nPerlen); }
    gl.disable(gl.BLEND);
  }

  // ---------- Änderungen erkennen: seltene Teile über einen Schlüssel, Takt-Teile über eine Zahlenreihe
  function schluessel(z) {
    let s = `${mass.b}x${mass.h}|${Math.round(z.nabe.deckkraft * 100)}`;
    for (const id of R.IDS) { const r = z.ringe[id]; s += `|${r.zustand},${r.an ? 1 : 0},${Math.round(r.e * 1000)},${Math.round(r.sicht * 1000)}`; }
    return s;
  }
  const dReihe = new Float64Array(letzterD.length);
  function geaendert(z) {
    dReihe.fill(0);
    let i = 0;
    for (const id of R.IDS) dReihe[i++] = z.ringe[id].strich;
    dReihe[i++] = z.nabe.r; dReihe[i++] = z.nabe.deckkraft;
    for (const id of R.IDS) {
      for (const q of z.ringe[id].punkte || []) {
        if (i + 3 >= dReihe.length || !q || !(q.deckkraft > 0)) continue;
        dReihe[i++] = q.s; dReihe[i++] = q.deckkraft; dReihe[i++] = q.radius; dReihe[i++] = 1;
      }
    }
    let anders = !dGueltig;
    for (let j = 0; j < dReihe.length && !anders; j++) if (Math.abs(dReihe[j] - letzterD[j]) > 1e-4) anders = true;
    letzterD.set(dReihe); dGueltig = true;
    return anders;
  }
  function kopiere2d() {
    try {
      if (!kopie) {
        kopie = doc.createElement('canvas');
        kopie.width = cv.width; kopie.height = cv.height;
        kopie.className = 's-3d';
        kopie.style.cssText = cv.style.cssText;
        a.huelle.insertBefore(kopie, cv.nextSibling);
      }
      const k2 = kopie.getContext('2d');
      k2.clearRect(0, 0, kopie.width, kopie.height);
      k2.drawImage(cv, 0, 0);
    } catch { /* ohne Kopie bleibt die WebGL-Fläche */ }
  }

  // ---------- Start
  try { aufbauen(); } catch { freigeben(); gl = null; return null; }
  cv.addEventListener('webglcontextlost', verloren);
  if (win && typeof win.addEventListener === 'function') win.addEventListener('resize', neuMessen);
  cv.className = 's-3d';
  const F = R.FLAECHE;
  Object.assign(cv.style, { position: 'absolute', pointerEvents: 'none', left: `${F.x}px`, top: `${F.y}px`, width: `${F.b}px`, height: `${F.h}px` });
  a.huelle.insertBefore(cv, a.huelle.firstChild);

  return {
    get aktiv() { return !tot; },
    // neu messen (neuer Stand, Fenster geändert)
    messen: neuMessen,
    // Zustand zeichnen, wenn sich etwas geändert hat. z: {ringe: {id: {zustand, an, e, strich, punkte, sicht}}, nabe: {r, deckkraft}};
    // e: Aufbau beim Laden (Ring wächst), sicht: 0 solange eine Detailansicht aus diesem Ring geöffnet ist, danach weich wieder 1.
    // Gibt false zurück, wenn die Bühne nicht mehr zeichnen kann (sie hat sich dann abgemeldet, ohne a.rueckfall()).
    zeichne(z) {
      if (tot || !gl) return false;
      if (gl.isContextLost()) { ende(); return false; }
      try {
        groesse();
        const s = schluessel(z);
        const d = geaendert(z);
        if (s === letzterS && !d) return true;
        if (s !== letzterS || !behalten) { zeichneStatisch(z); behalte(); letzterS = s; } else zeigeBehalten();
        zeichneDynamisch(z);
        if (a.standbild) kopiere2d();
        return true;
      } catch { ende(); return false; }
    },
    ende,
  };
}
