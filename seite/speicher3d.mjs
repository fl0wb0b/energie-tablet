// Ansicht „Speicher“ in echtem 3D (WebGL von Hand, ohne Bibliothek): ein Batteriemodul mit Ladestandsanzeige auf einer dunklen
// Scheibe, zwei Kabel von den Polen hinter der rechten Seite hinunter und nach vorn aus dem Bild, frei drehbar mit dem Finger.
// Rechnung in speicher3dmodell.mjs; hier Zeichenfläche, Programme, Bildschleife und Ziehen (wie in haus3d.mjs; der Shader-Helfer
// programm() kommt aus wp3d.mjs). Die zehn Segmente der Anzeige stehen dunkel im Modell (Stoff „segment_aus“); welche leuchten, rechnet
// der Shader aus ihrer Lage auf der Front (uFuell je Segment), ebenso ihren weichen Schein auf der Front und den Schimmer. Laufend
// gezeichnet wird nur in Stufe „voll“, solange geladen oder entladen wird (Lichtstücke auf den Kabeln, Schimmer). In „ruhig“ und „aus“
// stehen sie; gezeichnet wird dann nur beim Ziehen, im Nachlauf, bei der Rückkehr und bei neuen Werten. Ohne WebGL, ohne Modell oder
// bei verlorenem Kontext bleibt bzw. kommt der große Ring mit Bogen (Rückfall in detail.mjs). Für Standbilder (nur mit Vorlage und #t)
// steht ein einziges Bild, auf eine 2D-Fläche kopiert.
import * as R from './speicher3dmodell.mjs';
import { programm, gebacken, aoPuffer, schattenTextur, bindeAo } from './wp3d.mjs';

// ---------- Modell: einmal je Seite geladen und behalten (269 640 Bytes), dazu Verdeckung und Schattenbild der Scheibe (gebacken)
let modell = null;
const GB = gebacken('speicher', R.MODELL.bytes / R.MODELL.bytesJeEcke, true);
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

// Ecken für die Zeichenfläche: „fest“ ganz, dazu die Teilmenge für den weichen Schein der Lampe, im selben 10-Byte-Format
export const LAMPE = R.MODELL.stoffe.indexOf('licht_soc');
export const SEGMENT = R.MODELL.stoffe.indexOf('segment_aus');
export function vorbereiten(buf) {
  const t = R.teileDesModells(buf.byteLength);
  const u8 = new Uint8Array(buf);
  const lampen = [];
  for (let i = 0; i < t.fest.anzahl; i += 3) if (u8[i * 10 + 9] === LAMPE) lampen.push(i);
  const d = new Uint8Array(lampen.length * 30);
  lampen.forEach((e, j) => d.set(u8.subarray(e * 10, e * 10 + 30), j * 30));
  return { fest: { daten: u8.slice(0, t.fest.anzahl * 10), anzahl: t.fest.anzahl }, lampe: { daten: d, anzahl: lampen.length * 3 } };
}

// ---------- Programme
const SG = R.MODELL.segmente;
const VS = `attribute vec3 aP; attribute vec3 aN; attribute float aS; attribute float aAO; uniform mat4 uVP; uniform float uDick;
varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
void main(){ vec3 n = normalize(aN); vec3 p = aP * 0.001 + n * uDick; vP = p; vN = n; vS = aS; vA = aAO; gl_Position = uVP * vec4(p, 1.0); }`;
// Stoffe (Reihenfolge wie MODELL.stoffe, Farben aus szene.py): 0 Boden, 1 dunkel (Sockel, Schalter), 2 Gehäuse, 3 Front (glänzend
// schwarz), 4 Segment (dunkel; leuchtend bis zum Stand), 5 schwarz (Griffe, Minuspol, Anzeige), 6 rot (Pluspol), 7 Kabel, 8 Lampe.
// Vier Lichter wie die Flächenlichter der Probe (Haupt links vorn, Aufhellung rechts, zwei Kantenlichter von hinten), als Punkte an
// ihren Orten gerechnet; Randlicht; Gehäuse und Front mit einem weichen Spiegelbild der Lichter (Glanzlichter über exp() des
// Abstands, nicht pow() nahe 1). Segmente: Füllung je Segment aus uFuell, die Kante des angefangenen auf einen Bildpunkt geglättet
// (uPx = Breite eines Bildpunkts je Meter Abstand), Schein auf der Front und den dunklen Segmenten weich mit dem Abstand zur
// leuchtenden Fläche, Schimmer als helles Band um uSchimmer (z; unter −1: aus). Auf der Scheibe weiches Licht zur Mitte und weiches
// Dunkel unter dem Block (statt Schatten). Mit gebackenem Licht (uGebacken) dämpft die Verdeckung je Ecke (vA) Umgebungs- und
// gerichtetes Licht auf mix(AO_K, 1, vA), vor der Ladestandsanzeige (ihr Leuchten und ihr Schein bleiben); die Scheibe nimmt das
// Dunkel unter dem Block aus dem Schattenbild (mix(SCHATTEN_K, 1, smoothstep(SCHATTEN_AB, 1, s))) statt aus dem Kasten. Der Lichtschatten
// des Blocks im Glanz der Scheibe bleibt (er hängt an der Richtung des Kantenlichts, das Schattenbild nicht). uSchein = 1 zeichnet den
// Schein der Lampe.
export const AO_K = 0.45;
export const SCHATTEN_K = 0.4;
export const SCHATTEN_AB = 0.9;
const SB = R.SCHATTEN;
const FS = `precision highp float; varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
uniform vec3 uAuge; uniform float uSchein; uniform float uLampe; uniform vec3 uFarbe; uniform float uFuell[10]; uniform float uSchimmer; uniform float uPx;
uniform float uGebacken; uniform sampler2D uSchatten;
const float SX0 = ${R.SEG_X0.toFixed(4)}; const float SB = ${SG.breite.toFixed(4)}; const float SU = ${SG.unten.toFixed(4)}; const float SS = ${SG.schritt.toFixed(4)}; const float SH = ${SG.hoehe.toFixed(4)};
vec3 licht(vec3 N, vec3 V, vec3 L, vec3 farbe, vec3 alb, float sp, float gz){ float d = max(dot(N, L), 0.0); vec3 H = normalize(L + V); float c = max(dot(N, H), 0.0);
  float s = exp(-gz * (1.0 - c)) * sp * step(0.0, dot(N, L)); return farbe * (alb * d + vec3(s)); }
float kasten(vec2 p, vec2 m, vec2 h, float r){ vec2 q = abs(p - m) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float fuell(float k){ float f = 0.0; for (int i = 0; i < 10; i++) { if (float(i) == k) f = uFuell[i]; } return f; }
float schein(vec2 q){ float g = 0.0;
  for (int i = 0; i < 10; i++) { float f = uFuell[i]; if (f > 0.0) { float z0 = SU + float(i) * SS + 0.5 * (SS - SH);
    float d = max(kasten(q, vec2(SX0 + 0.5 * f * SB, z0 + 0.5 * SH), vec2(0.5 * f * SB, 0.5 * SH), 0.0), 0.0);
    g = max(g, exp(-d * 60.0)); } }
  return g; }
float band(float z){ if (uSchimmer < -1.0) return 0.0; float t = (z - uSchimmer) / 0.035; return exp(-t * t); }
void main(){
  int s = int(vS + 0.5);
  vec3 N0 = normalize(vN);
  // Frontplatte: ihre Fläche ist im Modell mit der Rundung der Kanten weich verbunden (gemittelte Normalen über lange, schmale
  // Dreiecke); die Fläche selbst wird eben gerechnet, sonst glänzt sie fleckig und an der Kante wellig
  if (s == 3 && N0.y < -0.8) N0 = vec3(0.0, -1.0, 0.0);
  vec3 N = N0; vec3 V = normalize(uAuge - vP); if (dot(N, V) < 0.0) N = -N;
  float nv = max(dot(N, V), 0.0);
  if (uSchein > 0.5) {
    if (s != 8) discard;
    float a = uLampe * 0.6 * pow(nv, 1.5); gl_FragColor = vec4(pow(uFarbe, vec3(1.0 / 2.2)) * a, a); return;
  }
  vec3 alb = vec3(0.05); float sp = 0.2; float gz = 20.0; float emA = 0.0; float rand = 1.0; float spiegel = 0.0; vec3 em = uFarbe;
  if (s == 0) { alb = vec3(0.013, 0.0135, 0.015); sp = 0.008; gz = 5.0; rand = 0.3; }
  else if (s == 1) { alb = vec3(0.022, 0.023, 0.026); sp = 0.08; gz = 24.0; }
  else if (s == 2) { alb = vec3(0.045, 0.047, 0.052); sp = 0.14; gz = 34.0; spiegel = 0.35; }
  else if (s == 3) { alb = vec3(0.0025, 0.0027, 0.0031); sp = 0.07; gz = 28.0; spiegel = 0.15; }
  else if (s == 4) { alb = vec3(0.013, 0.0145, 0.016); sp = 0.10; gz = 50.0; }
  else if (s == 5) { alb = vec3(0.010, 0.010, 0.011); sp = 0.22; gz = 50.0; }
  else if (s == 6) { alb = vec3(0.55, 0.02, 0.02); sp = 0.30; gz = 46.0; }
  else if (s == 7) { alb = vec3(0.012, 0.012, 0.013); sp = 0.28; gz = 30.0; }
  else if (s == 8) { alb = vec3(0.02); sp = 0.2; gz = 30.0; emA = uLampe; }
  vec3 c = alb * mix(vec3(0.02, 0.02, 0.025), vec3(0.06, 0.065, 0.075), N.z * 0.5 + 0.5);
  vec3 LK = normalize(vec3(-3.0, 2.6, 2.2) - vP);
  c += licht(N, V, normalize(vec3(-2.6, -3.6, 3.4) - vP), vec3(0.27), alb, sp, gz);
  c += licht(N, V, normalize(vec3(3.2, -3.0, 1.2) - vP), vec3(0.094, 0.10, 0.11), alb, sp, gz);
  c += licht(N, V, LK, vec3(0.40, 0.44, 0.50), alb, sp, gz);
  c += licht(N, V, normalize(vec3(1.2, 2.4, 3.6) - vP), vec3(0.40), alb, sp, gz);
  c += vec3(0.5, 0.56, 0.65) * pow(1.0 - nv, 4.0) * (0.02 + sp * 0.15) * rand;
  if (spiegel > 0.0) {
    // Spiegelbild der Flächenlichter (Haupt vorn links, Kantenlichter hinten) als weiche Scheiben um ihre Richtungen (1 − cos als
    // halbes Abstandsquadrat), dazu ein schwacher Himmel
    vec3 r = reflect(-V, N);
    vec3 d0 = r - normalize(vec3(-2.6, -3.6, 3.4) - vP); float e0 = 0.5 * dot(d0, d0);
    vec3 d1 = r - normalize(vec3(-3.0, 2.6, 2.2) - vP); float e1 = 0.5 * dot(d1, d1);
    vec3 d2 = r - normalize(vec3(1.2, 2.4, 3.6) - vP); float e2 = 0.5 * dot(d2, d2);
    float g = smoothstep(0.05, 0.012, e0) * 0.22 + exp(-18.0 * e0) * 0.05 + smoothstep(0.055, 0.012, e1) * 0.30 + exp(-18.0 * e1) * 0.07
      + smoothstep(0.05, 0.012, e2) * 0.14 + exp(-18.0 * e2) * 0.04;
    float f = 0.05 + 0.6 * pow(1.0 - nv, 5.0);
    c += (vec3(0.86, 0.88, 0.92) * g + vec3(0.04, 0.05, 0.07) * f) * spiegel;
  }
  if (uGebacken > 0.5) c *= mix(${AO_K.toFixed(3)}, 1.0, vA);
  if (s == 4 || (s == 3 && N0.y < -0.3)) {
    // Ladestandsanzeige: leuchtend bis zur Füllung des Segments (von links), Kante auf einen Bildpunkt geglättet; der Schimmer hellt auf
    float an = 0.0;
    if (s == 4) {
      float f = fuell(floor((vP.z - SU) / SS));
      float px = max(uPx * length(uAuge - vP), 1e-5);
      an = f <= 0.0 ? 0.0 : f >= 1.0 ? 1.0 : clamp((SX0 + f * SB - vP.x) / px + 0.5, 0.0, 1.0);
    }
    float b = band(vP.z);
    c += uFarbe * schein(vP.xz) * (0.12 + 0.22 * b) * (1.0 - an);
    vec3 hell = mix(uFarbe * 1.15, vec3(1.0), 0.55 * b) + uFarbe * 0.35 * b;
    c = mix(c, hell * (0.9 + 0.1 * nv), an);
  }
  if (s == 0) {
    // Scheibe (fast schwarz, Albedo 0,013): ihr matter Glanz kommt wie im Probebild vom Kantenlicht hinten links, bei flachem Blick
    // stärker; im Lichtschatten des Blocks (zur Seite vorn rechts) weich gedämpft, unter dem Block weich dunkler (statt Schatten),
    // zum Rand hin etwas dunkler
    vec3 H = normalize(LK + V); float fr = 0.35 + 0.65 * pow(1.0 - nv, 3.0);
    vec2 q = vP.xy - vec2(0.0, 0.1); float ts = dot(q, vec2(0.755, -0.655)); float us = abs(dot(q, vec2(0.655, 0.755)));
    float schatten = (1.0 - smoothstep(0.12 + 0.2 * ts, 0.34 + 0.45 * ts, us)) * smoothstep(-0.12, 0.12, ts) * (1.0 - smoothstep(0.5, 1.7, ts));
    vec3 HO = normalize(normalize(vec3(1.2, 2.4, 3.6) - vP) + V);
    c += (vec3(0.8, 0.88, 1.0) * 0.115 * exp(-5.0 * (1.0 - max(dot(N, H), 0.0))) * (1.0 - 0.75 * schatten) + vec3(0.028) * exp(-5.0 * (1.0 - max(dot(N, HO), 0.0)))) * fr;
    float r = length(vP.xy); c *= mix(1.1, 0.85, smoothstep(0.1, 1.05, r));
    if (uGebacken > 0.5) c *= mix(${SCHATTEN_K.toFixed(3)}, 1.0, smoothstep(${SCHATTEN_AB.toFixed(3)}, 1.0, texture2D(uSchatten, vec2((vP.x - ${SB.mitte[0].toFixed(4)}) / ${SB.groesse.toFixed(4)} + 0.5, 0.5 - (vP.y - ${SB.mitte[1].toFixed(4)}) / ${SB.groesse.toFixed(4)})).r));
    else {
      float k = kasten(vP.xy, vec2(0.0, 0.1), vec2(0.31, 0.15), 0.03);
      c *= mix(0.55, 1.0, smoothstep(-0.02, 0.2, k));
    }
  }
  c = mix(c, em * (0.85 + 0.15 * nv), emA);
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

// Farben (linear) aus den Farben der Übersicht (#rrggbb, auch #fff)
export function linear(hex) {
  const h = String(hex).length === 4 ? `#${[1, 2, 3].map((i) => hex[i] + hex[i]).join('')}` : String(hex);
  return [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
}
export const breite = (nr) => R.MODELL.kabel[nr].dicke * 1.7; // halbe Breite eines Lichtstücks (m): etwas breiter als das Kabel
const vorKabel = (nr) => R.MODELL.kabel[nr].dicke + 0.007; // Abstand vor der Mittellinie zur Kamera hin (knapp über der Oberfläche: in den Bögen der Kabel verdeckt sonst das Kabel selbst Teile des Stücks)

// Lichtstücke als Dreiecke (je Ecke 9 Zahlen: Lage, längs/quer, Farbe, Helligkeit), aus Zustand Z, Phase und Kamera K: auf beiden
// Kabeln in der Farbe des Bogens, entlädt vom Pol nach vorn, lädt nach hinten zum Pol
export function baender(Z, phase, K) {
  const aus = [];
  if (!Z.stuecke || !(Z.hell > 0)) return aus;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = linear(Z.farbe);
  const N = 6;
  R.MODELL.kabel.forEach((k, nr) => {
    const L = R.stueckLaenge(nr); const w = breite(nr); const vor = vorKabel(nr);
    for (const uc of R.stueckMitten(phase, Z.richtung)) {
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
  const st = { cv, gl, P: null, PL: null, b: null, bLampe: null, bDyn: null, dynGroesse: 0, v: null, bAo: null, tex: null, gb: false };
  let lage = a.lage ? { ...R.ruhelage(), gier: a.lage.gier, nick: R.grenzeNick(a.lage.nick) } : R.ruhelage();
  if (a.standbild) lage = { ...lage, gier: a.standbild.gier, nick: R.grenzeNick(a.standbild.nick) };
  let ringDa = false; // zeigt der Aufrufer gerade den Ring?
  const zeigeRing = () => { if (!ringDa) { ringDa = true; a.rueckfall(); } };
  let raf = 0; let wecker = 0; let letztes = 0; let aktiv = false; let tot = false; let ziehId = null; let zuletztPunkt = null;
  const phasen = { stueck: 0, schimmer: 0 };

  function freigeben() {
    if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
    clearTimeout(wecker); wecker = 0;
    if (gl && !gl.isContextLost()) {
      for (const b of [st.b, st.bLampe, st.bDyn, st.bAo]) if (b) gl.deleteBuffer(b);
      if (st.tex) gl.deleteTexture(st.tex);
      for (const p of [st.P, st.PL]) if (p) gl.deleteProgram(p.p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.b = st.bLampe = st.bDyn = st.bAo = st.tex = st.P = st.PL = null; st.gb = false;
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
    st.bLampe = puffer(st.v.lampe.daten);
    st.bDyn = gl.createBuffer();
  }
  // gebackene Werte (g = {ao, bild} oder null): nur, wenn beide da sind; ein Fehler hier lässt das 3D wie ohne
  function setzeGebacken(g) {
    if (!g || !g.bild || tot || !gl || st.gb || !st.v) return;
    try { st.bAo = aoPuffer(gl, g.ao.subarray(0, st.v.fest.anzahl)); st.tex = schattenTextur(gl, g.bild); st.gb = true; } catch {
      if (st.bAo) gl.deleteBuffer(st.bAo);
      if (st.tex) gl.deleteTexture(st.tex);
      st.bAo = st.tex = null; st.gb = false;
    }
  }

  // läuft selbst nur in Stufe „voll“, solange geladen oder entladen wird
  const laeuftSelbst = () => !a.standbild && a.stufe() === 'voll' && Z.laeuft;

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
  function zeichne(ph) {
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
    gl.uniform3fv(o.uFarbe, linear(Z.farbe));
    gl.uniform1fv(o['uFuell[0]'], Z.segmente);
    const sz = R.schimmerZ(ph.schimmer, Z);
    gl.uniform1f(o.uSchimmer, sz === null ? -9 : sz);
    gl.uniform1f(o.uLampe, Z.lampe);
    gl.uniform1f(o.uPx, 1 / (R.F_PX * K.s * (m.b / R.FLAECHE.b)));
    gl.uniform1f(o.uSchein, 0);
    gl.uniform1f(o.uDick, 0);
    gl.uniform1f(o.uGebacken, st.gb ? 1 : 0);
    if (st.gb) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.tex); gl.uniform1i(o.uSchatten, 0); }
    teil(st.b, st.gb ? st.bAo : null, st.v.fest.anzahl);
    // weicher Schein um die Lampe (dünne Schalen um sie herum, addiert)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    if (Z.lampe > 0) {
      gl.uniform1f(o.uSchein, 1);
      gl.uniform1f(o.uDick, 0.004); teil(st.bLampe, null, st.v.lampe.anzahl);
      gl.uniform1f(o.uDick, 0.009); teil(st.bLampe, null, st.v.lampe.anzahl);
    }
    for (const x of [o.aN, o.aS]) gl.disableVertexAttribArray(x);
    bindeAo(gl, o, null);
    // Lichtstücke auf den Kabeln (addiert, ohne Tiefe zu schreiben)
    if (Z.stuecke) {
      gl.useProgram(st.PL.p); gl.uniformMatrix4fv(st.PL.ort.uVP, false, K.vp);
      dynamisch(st.PL, baender(Z, ph.stueck, K));
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---------- Bildschleife: in „voll“ laufend, solange geladen oder entladen wird; sonst nur solange etwas läuft, dazu ein Wecker
  // für den Beginn der Rückkehr
  function bild(ms) {
    raf = 0;
    if (tot || !gl) return;
    if (gl.isContextLost()) { verloren(); return; }
    const dt = letztes ? Math.min(0.1, Math.max(0, (ms - letztes) / 1000)) : 0;
    letztes = ms;
    if (laeuftSelbst()) { phasen.stueck = (phasen.stueck + dt / Z.dauer) % 1; phasen.schimmer = (phasen.schimmer + dt / R.SCHIMMER_S) % 1; }
    lage = R.lauf(lage, dt, win.performance.now());
    try { zeichne(phasen); } catch (e) { verloren(); return; }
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
  // schließt die Ansicht nicht).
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
    // zieht dieser Finger gerade die Szene?
    zieht: (id) => !tot && ziehId !== null && ziehId === id,
    // Stufe geändert: ein Bild, danach läuft die Schleife nur weiter, wenn sie darf
    stufe: () => anstossen(),
    // neue Werte (Ladestand, Fluss, Stärke): neuer Zustand und ein Bild (Lichtstücke und Schimmer laufen ohne Sprung im neuen Tempo weiter)
    setze(szene) { Z = R.zustand(szene); anstossen(); },
    // Standbild zur Zeit t (s): ein Bild, auf eine gewöhnliche 2D-Fläche kopiert, Kontext frei
    stelle(t) {
      if (tot || !aktiv || !a.standbild) return;
      if (!bereit) { spaeter = t; return; } // das Schattenbild ist noch unterwegs
      try {
        const T = Math.max(0, t);
        zeichne({ stueck: R.stueckPhase(T, Z.dauer), schimmer: R.stueckPhase(T, R.SCHIMMER_S) });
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
