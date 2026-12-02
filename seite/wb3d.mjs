// Ansicht „Wallbox“ in echtem 3D (WebGL von Hand, ohne Bibliothek): die Wallbox an der Wand, frei drehbar mit dem Finger, mit den
// Zuständen aus, angesteckt und lädt. Rechnung in wb3dmodell.mjs; hier Zeichenfläche, Programme, Bildschleife und Ziehen (wie in
// wp3d.mjs, dessen Shader-Helfer programm() hier mitbenutzt wird).
// Gezeichnet wird nur, wenn sich etwas ändert: laufend nur beim Laden in Stufe „voll“ (umlaufender Bogen im Leuchtring und
// Lichtstücke auf dem Kabel), sonst nur beim Ziehen, im Nachlauf und bei der Rückkehr. Ohne WebGL, ohne Modell oder bei verlorenem
// Kontext bleibt bzw. kommt der große Ring mit Symbol (Rückfall in detail.mjs). Für Standbilder (nur mit Vorlage und #t) steht ein
// einziges Bild, auf eine gewöhnliche 2D-Fläche kopiert.
import * as R from './wb3dmodell.mjs';
import { programm, gebacken, aoPuffer, schattenTextur, bindeAo } from './wp3d.mjs';

// ---------- Modell: einmal je Seite geladen und behalten (912 660 Bytes), dazu Verdeckung und Schattenbild der Wand (gebacken)
let modell = null;
const GB = gebacken('wallbox', R.MODELL.bytes / R.MODELL.bytesJeEcke, true);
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

// Lage jeder Ecke des Kabels entlang seiner Mittellinie (0 am Stecker … 1 unten), sonst −1; dazu die Teilmengen für den Schein
// (Dreiecke des Leuchtrings und des Kabels, im selben 10-Byte-Format)
export function vorbereiten(buf) {
  const t = R.teileDesModells(buf.byteLength);
  const u8 = new Uint8Array(buf); const dv = new DataView(buf);
  const n = t.fest.anzahl + t.stecker.anzahl;
  const lage = new Float32Array(n).fill(-1);
  const kabel = R.MODELL.stoffe.indexOf('kabel'); const ring = R.MODELL.stoffe.indexOf('ring');
  for (let i = t.stecker.erste; i < n; i++) if (dv.getUint8(i * 10 + 9) === kabel) lage[i] = R.kabelLage(R.ecke(dv, i).p);
  const teil = (von, bis, stoff) => {
    const ecken = [];
    for (let i = von; i < bis; i += 3) if (dv.getUint8(i * 10 + 9) === stoff) ecken.push(i, i + 1, i + 2);
    const d = new Uint8Array(ecken.length * 10); const l = new Float32Array(ecken.length);
    ecken.forEach((e, j) => { d.set(u8.subarray(e * 10, e * 10 + 10), j * 10); l[j] = lage[e]; });
    return { daten: d, lage: l, anzahl: ecken.length };
  };
  return { teile: t, lage, ring: teil(0, t.fest.anzahl, ring), kabel: teil(t.stecker.erste, n, kabel), schein: scheinFlaeche() };
}
// Schein des Leuchtrings: ein Quadrat in der Ebene des Rings, 4 mm davor (Stoffnummer SCHEIN, im selben Format); der Shader
// zeichnet darauf einen weichen Kranz um den Ring. Es liegt in der Ringebene: von der Seite gesehen wird es schmal, von hinten
// verdeckt es die Wallbox.
export const SCHEIN = 8;
export function scheinFlaeche() {
  const { mitte, achse } = R.MODELL.ring; const h = R.MODELL.ring.radius + 0.045;
  const c = [0, 1, 2].map((k) => mitte[k] + achse[k] * 0.004);
  const ecke = (u, v) => [0, 1, 2].map((k) => Math.round((c[k] + (u * R.RING_X[k] + v * R.RING_Y[k]) * h) * 1000));
  const d = new Uint8Array(60); const dv = new DataView(d.buffer);
  [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([u, v], i) => {
    const p = ecke(u, v);
    for (let k = 0; k < 3; k++) { dv.setInt16(i * 10 + 2 * k, p[k], true); dv.setInt8(i * 10 + 6 + k, Math.round(achse[k] * 127)); }
    dv.setUint8(i * 10 + 9, SCHEIN);
  });
  return { daten: d, lage: new Float32Array(6).fill(-1), anzahl: 6 };
}

// ---------- Programm: ein Shader für alles; uSchein = 1 zeichnet den weichen Schein (aufgeblasen entlang der Normalen, addiert)
const VS = `attribute vec3 aP; attribute vec3 aN; attribute float aS; attribute float aL; attribute float aAO; uniform mat4 uVP; uniform float uDick;
varying vec3 vP; varying vec3 vN; varying float vS; varying float vL; varying float vA;
void main(){ vec3 n = normalize(aN); vec3 p = aP * 0.001 + n * uDick; vP = p; vN = n; vS = aS; vL = aL; vA = aAO; gl_Position = uVP * vec4(p, 1.0); }`;
// Stoffe (Reihenfolge wie MODELL.stoffe): 0 blau, 1 dunkel, 2 Ring, 3 Dose, 4 Gummi, 5 Stecker, 6 Kabel, 7 Wand. Vier Lichter wie in
// der Ansicht „Wärmepumpe“, Randlicht; der Leuchtring färbt seine Umgebung grün; hinter der Wallbox ist die Wand abgedunkelt (statt
// eines Schattens). Bogen (Winkel um die Ringachse) und Lichtstücke (Lage auf dem Kabel) wie in wb3dmodell.mjs gerechnet.
// Mit gebackenem Licht (uGebacken) dämpft die Verdeckung je Ecke (vA) Umgebungs- und gerichtetes Licht auf mix(AO_K, 1, vA), nicht
// das Leuchten (Ring, Lichtstücke, das Grün des Rings auf der Umgebung); die Wand nimmt ihr Dunkel aus dem Schattenbild statt aus
// dem abgerundeten Rechteck: mix(SCHATTEN_K, 1, smoothstep(SCHATTEN_AB, 1, s)) – das Bild ist neben der Wallbox nur leicht dunkel
// (meist 0,85 … 0,95), erst ab SCHATTEN_AB abwärts gilt es als voller Schatten. Unten wird das Bild in uRand Pixeln dunkel (das
// Kabel läuft aus dem Bild).
export const AO_K = 0.45;
export const SCHATTEN_K = 0.3;
export const SCHATTEN_AB = 0.9;
const SW = R.SCHATTEN;
const FS = `precision highp float; varying vec3 vP; varying vec3 vN; varying float vS; varying float vL; varying float vA;
uniform vec3 uAuge; uniform float uLeucht; uniform float uLaedt; uniform float uBogen; uniform float uPhase; uniform float uSchein; uniform float uRand;
uniform float uGebacken; uniform sampler2D uSchatten;
uniform vec3 uRingM; uniform vec3 uRingX; uniform vec3 uRingY; uniform float uRingR;
const float PI = 3.14159265;
vec3 licht(vec3 N, vec3 V, vec3 L, vec3 farbe, vec3 alb, float sp, float gz){ float d = max(dot(N, L), 0.0); vec3 H = normalize(L + V); float s = pow(max(dot(N, H), 0.0), gz) * sp * step(0.0, dot(N, L)); return farbe * (alb * d + vec3(s)); }
float bogen(vec3 p){ vec3 d = p - uRingM; float w = atan(dot(d, uRingY), dot(d, uRingX)); float x = abs(mod(w - uBogen + PI, 2.0 * PI) - PI); float h = PI * ${R.BOGEN_ANTEIL.toFixed(4)}; return 1.0 - smoothstep(h - ${R.BOGEN_WEICH.toFixed(4)}, h + ${R.BOGEN_WEICH.toFixed(4)}, x); }
float stueck(float u){ if (u < 0.0) return 0.0; float x = (u - uPhase) * ${R.STUECKE.toFixed(1)}; float d = abs(x - floor(x + 0.5)); float h = ${(R.STUECK_ANTEIL / 2).toFixed(4)}; return (1.0 - smoothstep(h - 0.06, h + 0.06, d)) * smoothstep(0.0, 0.025, u); }
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(uAuge - vP); if (dot(N, V) < 0.0) N = -N;
  int s = int(vS + 0.5); float nv = max(dot(N, V), 0.0);
  float rand = smoothstep(0.0, 1.0, clamp(gl_FragCoord.y / uRand, 0.0, 1.0));
  vec3 gruen = vec3(0.20, 0.80, 0.12); vec3 hell = vec3(0.81, 1.0, 0.76); vec3 lichtGruen = vec3(0.16, 0.95, 0.20);
  float b = s == 2 ? bogen(vP) * uLaedt : 0.0;
  float k = s == 6 ? stueck(vL) * uLaedt : 0.0;
  if (uSchein > 0.5) {
    vec3 em; float a;
    if (s == 8) { vec3 d = vP - uRingM; float w = abs(length(vec2(dot(d, uRingX), dot(d, uRingY))) - uRingR); float bb = bogen(vP) * uLaedt;
      em = mix(gruen, hell, bb); a = (0.36 * exp(-w * w / 0.00005) + 0.09 * exp(-w * w / 0.00025)) * (1.0 + 0.5 * bb) * sqrt(nv) * uLeucht; }
    else if (s == 6) { em = lichtGruen; a = pow(nv, 1.5) * 0.45 * k; }
    else discard;
    a *= rand; gl_FragColor = vec4(pow(em, vec3(1.0 / 2.2)) * a, a); return;
  }
  vec3 alb = vec3(0.028); float sp = 0.035; float gz = 6.0; vec3 em = vec3(0.0); float emA = 0.0;
  if (s == 0) { alb = vec3(0.025, 0.27, 0.72); sp = 0.6; gz = 60.0; }   // blaue Abdeckung
  else if (s == 1) { alb = vec3(0.014); sp = 0.1; gz = 14.0; }
  else if (s == 2) { alb = vec3(0.32, 0.33, 0.34); sp = 0.7; gz = 50.0; em = mix(gruen, hell, b); emA = uLeucht; }
  else if (s == 3) { alb = vec3(0.022); sp = 0.3; gz = 30.0; }
  else if (s == 4) { alb = vec3(0.012); sp = 0.06; gz = 8.0; }
  else if (s == 5) { alb = vec3(0.02); sp = 0.45; gz = 45.0; }
  else if (s == 6) { alb = vec3(0.016); sp = 0.3; gz = 28.0; em = lichtGruen; emA = k; }
  vec3 c = alb * mix(vec3(0.03, 0.03, 0.04), vec3(0.10, 0.11, 0.13), N.z * 0.5 + 0.5);
  c += licht(N, V, normalize(vec3(-2.2, -4.2, 2.1)), vec3(0.62), alb, sp, gz);
  c += licht(N, V, normalize(vec3(2.0, -3.6, 1.1)), vec3(0.22), alb, sp, gz);
  c += licht(N, V, normalize(vec3(-2.6, 2.4, 1.8)), vec3(0.55), alb, sp, gz);
  c += licht(N, V, normalize(vec3(0.0, 1.6, 3.1)), vec3(0.40), alb, sp, gz);
  c += vec3(0.5, 0.56, 0.65) * pow(1.0 - nv, 4.0) * (0.06 + sp * 0.3);
  // weiche Spiegelung eines großen Lichts oben (Abdeckung und Stecker)
  vec3 Rf = reflect(-V, N); if (s == 0 || s == 5) c += vec3(0.20, 0.22, 0.25) * sp * smoothstep(0.35, 0.95, Rf.z) * (0.35 + 0.65 * pow(1.0 - nv, 2.0));
  if (s == 7 && vP.y < 0.09) {
    if (uGebacken > 0.5) c *= mix(${SCHATTEN_K.toFixed(3)}, 1.0, smoothstep(${SCHATTEN_AB.toFixed(3)}, 1.0, texture2D(uSchatten, vec2((vP.x - ${SW.mitte[0].toFixed(4)}) / ${SW.groesse.toFixed(4)} + 0.5, 0.5 - (vP.z - ${SW.mitte[1].toFixed(4)}) / ${SW.groesse.toFixed(4)})).r));
    else { vec2 q = abs(vec2(vP.x - 0.018, vP.z - 0.178)) - vec2(0.115, 0.165); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.045; c *= mix(0.22, 1.0, smoothstep(-0.03, 0.12, d)); }
  }
  if (uGebacken > 0.5) c *= mix(${AO_K.toFixed(3)}, 1.0, vA);
  if (uLeucht > 0.5 && s != 2) { vec3 L = uRingM + vec3(0.0, -0.02, 0.0) - vP; float dd = dot(L, L); c += gruen * alb * max(dot(N, normalize(L)), 0.0) * 0.005 / (dd + 0.0015); }
  c = mix(c, em * (0.78 + 0.22 * nv), emA);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)) * rand, 1.0);
}`;

// Erzeugt die 3D-Ansicht in box (Kasten der linken Spalte, Lage FLAECHE der Entwurfsfläche). Gibt null zurück, wenn es kein WebGL
// gibt (dann zeigt der Aufrufer den Ring). a: {doc, win, box, ebene, leuchtring, stufe(), darf(), punkt(e) → Entwurfspixel,
// massstab(), lage, standbild: {gier, nick} | null, rueckfall(), rueckfallWeg()}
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
  const Z = R.zustand(a.leuchtring);
  const st = { cv, gl, P: null, b: null, bL: null, bRing: null, bRingL: null, bKabel: null, bKabelL: null, bSchein: null, bScheinL: null, v: null, bAo: null, tex: null, gb: false };
  let lage = a.lage ? { ...R.ruhelage(), gier: a.lage.gier, nick: R.grenzeNick(a.lage.nick) } : R.ruhelage();
  if (a.standbild) lage = { ...lage, gier: a.standbild.gier, nick: R.grenzeNick(a.standbild.nick) };
  let ringDa = false; // zeigt der Aufrufer gerade den Ring?
  const zeigeRing = () => { if (!ringDa) { ringDa = true; a.rueckfall(); } };
  let raf = 0; let wecker = 0; let letztes = 0; let tLauf = 0; let aktiv = false; let tot = false; let ziehId = null; let zuletztPunkt = null;

  function freigeben() {
    if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
    clearTimeout(wecker); wecker = 0;
    if (gl && !gl.isContextLost()) {
      for (const b of [st.b, st.bL, st.bRing, st.bRingL, st.bKabel, st.bKabelL, st.bSchein, st.bScheinL, st.bAo]) if (b) gl.deleteBuffer(b);
      if (st.tex) gl.deleteTexture(st.tex);
      if (st.P) gl.deleteProgram(st.P.p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.b = st.bL = st.bRing = st.bRingL = st.bKabel = st.bKabelL = st.bSchein = st.bScheinL = st.bAo = st.tex = st.P = null; st.gb = false;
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
    st.P.ort.aL = gl.getAttribLocation(st.P.p, 'aL');
    st.P.ort.aAO = gl.getAttribLocation(st.P.p, 'aAO');
    st.b = puffer(new Uint8Array(buf)); st.bL = puffer(st.v.lage);
    st.bRing = puffer(st.v.ring.daten); st.bRingL = puffer(st.v.ring.lage);
    st.bKabel = puffer(st.v.kabel.daten); st.bKabelL = puffer(st.v.kabel.lage);
    st.bSchein = puffer(st.v.schein.daten); st.bScheinL = puffer(st.v.schein.lage);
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

  const laeuftSelbst = () => !a.standbild && Z.laedt && a.stufe() === 'voll';

  // Modell: Lage Int16 (mm), Normale Int8 (normiert), Stoff Uint8; je Ecke 10 Bytes; dazu die Lage auf dem Kabel (Float32) und die
  // Verdeckung (ein Byte je Ecke; ba = null: überall frei, so für die Schein-Teilmengen)
  function teil(b, bl, ba, erste, anzahl) {
    const o = st.P.ort;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.vertexAttribPointer(o.aP, 3, gl.SHORT, false, 10, 0);
    gl.vertexAttribPointer(o.aN, 3, gl.BYTE, true, 10, 6);
    gl.vertexAttribPointer(o.aS, 1, gl.UNSIGNED_BYTE, false, 10, 9);
    gl.bindBuffer(gl.ARRAY_BUFFER, bl);
    gl.vertexAttribPointer(o.aL, 1, gl.FLOAT, false, 4, 0);
    bindeAo(gl, o, ba);
    gl.drawArrays(gl.TRIANGLES, erste, anzahl);
  }
  function zeichne(T) {
    const m = R.pufferMass(a.massstab(), win.devicePixelRatio);
    if (cv.width !== m.b || cv.height !== m.h) { cv.width = m.b; cv.height = m.h; }
    gl.viewport(0, 0, m.b, m.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const K = R.kamera(lage.gier, lage.nick);
    const p = st.P; const o = p.ort;
    gl.useProgram(p.p); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    for (const x of [o.aP, o.aN, o.aS, o.aL]) gl.enableVertexAttribArray(x);
    gl.uniformMatrix4fv(o.uVP, false, K.vp);
    gl.uniform3fv(o.uAuge, K.auge);
    gl.uniform3fv(o.uRingM, R.MODELL.ring.mitte); gl.uniform3fv(o.uRingX, R.RING_X); gl.uniform3fv(o.uRingY, R.RING_Y); gl.uniform1f(o.uRingR, R.MODELL.ring.radius);
    gl.uniform1f(o.uLeucht, Z.leuchtet ? 1 : 0);
    gl.uniform1f(o.uLaedt, Z.laedt ? 1 : 0);
    gl.uniform1f(o.uBogen, R.bogenWinkel(T));
    gl.uniform1f(o.uPhase, R.stueckPhase(T));
    gl.uniform1f(o.uRand, 30 * m.h / R.FLAECHE.h);
    gl.uniform1f(o.uSchein, 0);
    gl.uniform1f(o.uDick, 0);
    gl.uniform1f(o.uGebacken, st.gb ? 1 : 0);
    if (st.gb) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(o.uSchatten, 0); }
    const t = st.v.teile; const ba = st.gb ? st.bAo : null;
    teil(st.b, st.bL, ba, t.fest.erste, t.fest.anzahl);
    if (Z.stecker) teil(st.b, st.bL, ba, t.stecker.erste, t.stecker.anzahl);
    // weicher Schein um den Leuchtring (Kranz in der Ringebene, dazu eine dünne Schale) und um die Lichtstücke
    if (Z.leuchtet) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.uniform1f(o.uSchein, 1);
      teil(st.bSchein, st.bScheinL, null, 0, st.v.schein.anzahl);
      gl.uniform1f(o.uDick, 0.0015); teil(st.bRing, st.bRingL, null, 0, st.v.ring.anzahl);
      if (Z.laedt) { gl.uniform1f(o.uDick, 0.005); teil(st.bKabel, st.bKabelL, null, 0, st.v.kabel.anzahl); }
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    for (const x of [o.aN, o.aS, o.aL]) gl.disableVertexAttribArray(x);
    bindeAo(gl, o, null);
  }

  // ---------- Bildschleife: nur solange etwas läuft; sonst ein Wecker für den Beginn der Rückkehr
  function bild(ms) {
    raf = 0;
    if (tot || !gl) return;
    if (gl.isContextLost()) { verloren(); return; }
    const dt = letztes ? Math.min(0.1, Math.max(0, (ms - letztes) / 1000)) : 0;
    letztes = ms;
    const selbst = laeuftSelbst();
    if (selbst) tLauf += dt;
    lage = R.lauf(lage, dt, win.performance.now());
    try { zeichne(selbst ? tLauf : 0); } catch (e) { verloren(); return; }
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

  // ---------- Ziehen nur in der linken Spalte (ZIEHFLAECHE); der Finger wird am Kasten gefangen (er trägt .inhalt: ein Tippen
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
    zustand: Z,
    lage: () => ({ gier: lage.gier, nick: lage.nick }),
    // Stufe geändert: ein Bild, danach läuft die Schleife nur weiter, wenn sie darf
    stufe: () => anstossen(),
    // Standbild zur Zeit t (s): ein Bild, auf eine gewöhnliche 2D-Fläche kopiert, Kontext frei
    stelle(t) {
      if (tot || !aktiv || !a.standbild) return;
      if (!bereit) { spaeter = t; return; } // das Schattenbild ist noch unterwegs
      try {
        zeichne(Math.max(0, t));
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
