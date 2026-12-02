// Ansicht „Wetter“ in 3D (WebGL von Hand, ohne Bibliothek): der Himmel über der Temperatur – Wolken in drei Tiefen, die mit dem Wind
// ziehen und leicht quellen, Sonne mit weichem Hof und atmendem Strahlenkranz, nachts Mond mit Schein und leise funkelnde Sterne,
// Regen als kurze helle Striche, Schnee als weiche Flocken, Nebel als flache Schleier, Blitz als kurzer Lichtstoß der Wolken mit
// gezacktem Strahl. Rechnung in wetter3dmodell.mjs; hier Zeichenfläche, Bilder, Programme und Bildschleife (der Shader-Helfer
// programm() kommt aus wp3d.mjs). Keine Volumen in Echtzeit: die Wolken sind gebackene Bilder (seite/bild/wetter), je Wolke eine
// Tafel, die zur Kamera schaut. Laufend gezeichnet wird nur in Stufe „voll“; in „ruhig“ und „aus“ steht ein ruhiges Bild (ein
// einziges Bild beim Öffnen, bei neuen Werten und beim Wechsel der Stufe). Ohne WebGL, solange die Bilder fehlen, bei einem Ladefehler
// oder bei verlorenem Kontext bleibt bzw. kommt der Ring mit Symbol wie bisher (Rückfall in detail.mjs). Kein Ziehen, kein Drehen.
// Für Standbilder (nur mit Vorlage und #t) steht ein einziges Bild, auf eine 2D-Fläche kopiert.
import * as R from './wetter3dmodell.mjs';
import { programm } from './wp3d.mjs';
import { WETTER_LAGE } from './stern.mjs';

// ---------- Bilder: einmal je Seite geladen und behalten (sechs Wolken, Mondsichel); Maße werden geprüft
let bilder = null;
let laden = null;
const passt = (b, m) => b.naturalWidth === m[0] && b.naturalHeight === m[1];
const WEGE = [...R.BILDER.wolken.map((w) => [w, R.BILDER.wolkeMass]), [R.BILDER.mond, R.BILDER.mondMass]];
const fertigeBilder = (l) => ({ wolken: l.slice(0, 6), mond: l[6] });
function ladeBilder(win) {
  if (bilder) return Promise.resolve(bilder);
  if (!laden) {
    const eins = ([w, m]) => new Promise((ja, nein) => {
      const b = new win.Image();
      b.onload = () => (passt(b, m) ? ja(b) : nein(new Error(`${w}: falsche Maße`)));
      b.onerror = () => nein(new Error(`${w} fehlt`));
      b.src = w;
    });
    laden = Promise.all(WEGE.map(eins)).then((l) => { bilder = fertigeBilder(l); return bilder; }).catch((e) => { laden = null; throw e; });
  }
  return laden;
}
// Standbilder: als unsichtbare <img> im Kasten, damit sie das Ladeereignis der Seite aufhalten (die Aufnahme von Firefox ohne Fenster
// wartet darauf); fertig(bilder | null) genau einmal
function ladeBilderSofort(doc, kasten, fertig) {
  if (bilder) { fertig(bilder); return; }
  const l = []; let offen = WEGE.length; let gerufen = false;
  const ende = (ok) => {
    if (gerufen) return;
    gerufen = true;
    for (const b of l) if (b && b.parentNode) b.parentNode.removeChild(b);
    if (ok) bilder = fertigeBilder(l);
    fertig(ok ? bilder : null);
  };
  try {
    WEGE.forEach(([w, m], i) => {
      const b = doc.createElement('img');
      b.alt = '';
      Object.assign(b.style, { position: 'absolute', left: '0px', top: '0px', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
      b.addEventListener('load', () => { if (!passt(b, m)) ende(false); else if (--offen === 0) ende(true); });
      b.addEventListener('error', () => ende(false));
      l[i] = b;
      b.src = w;
      kasten.appendChild(b);
    });
  } catch { ende(false); }
}

// ---------- Programme. Gemeinsam: weicher Rand der Szene (links, rechts, unten, oben: uRand als Anteil der Fläche), damit nichts an
// der Kante der Zeichenfläche hart abbricht, und „alt“ (uGrau: alles grau wie das Symbol im Kopf). Ausgabe immer mit vorab
// multipliziertem Alpha (Farbe nie größer als Alpha), auch beim Addieren: so übersteht das Bild die Kopie auf eine 2D-Fläche.
const RAND_GLSL = `uniform vec4 uRand; uniform vec2 uPuffer; uniform float uGrau;
float rand(){ vec2 q = gl_FragCoord.xy / uPuffer; return smoothstep(0.0, uRand.x, q.x) * smoothstep(0.0, uRand.x, 1.0 - q.x) * smoothstep(0.0, uRand.y, q.y) * smoothstep(0.0, uRand.z, 1.0 - q.y); }
vec3 grau(vec3 c){ float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(c, vec3(l * 0.8), uGrau); }`;
// Tafeln (Wolken, Nebel, Mond; Sonne und Schein): ein Viereck um uMitte (Welt) mit halber Breite/Höhe uHalb, zur Kamera; vS = Lage im
// Bild (Bildhöhen) für das Gegenlicht der Sonne
const VT = `attribute vec2 aP; uniform mat4 uVP; uniform vec3 uMitte; uniform vec2 uHalb; uniform vec2 uSchirm;
varying vec2 vT; varying vec2 vS;
void main(){ vT = vec2(aP.x * 0.5 + 0.5, 0.5 - aP.y * 0.5); vec4 p = uVP * vec4(uMitte + vec3(aP.x * uHalb.x, 0.0, aP.y * uHalb.y), 1.0);
  vS = p.xy / p.w * uSchirm; gl_Position = p; }`;
// Wolke: gebackenes Bild (vorab multipliziert), Farbe je Lage, Rand der Tafel weich; dünne Ränder nahe der Sonne leuchten warm
// (Gegenlicht), beim Blitz leuchtet die Wolke von innen auf (unten mehr)
const FW = `precision highp float; varying vec2 vT; varying vec2 vS;
uniform sampler2D uBild; uniform vec4 uFarbe; uniform vec3 uSonne; uniform vec3 uSonneFarbe; uniform vec3 uBlitz; uniform float uKante; uniform vec3 uSichel;
${RAND_GLSL}
void main(){
  vec4 t = texture2D(uBild, vT);
  float k = smoothstep(0.0, uKante, vT.x) * smoothstep(0.0, uKante, 1.0 - vT.x) * smoothstep(0.0, uKante, vT.y) * smoothstep(0.0, uKante, 1.0 - vT.y);
  float m = uFarbe.a * k * rand();
  vec3 c = t.rgb * uFarbe.rgb;
  float d = length(vS - uSonne.xy) / max(uSonne.z, 1e-4);
  c += uSonneFarbe * (exp(-d * d) * (0.3 + 1.6 * (1.0 - t.a)) + 2.2 * exp(-d * d * 9.0)) * t.a;
  c += uBlitz * t.a * (0.5 + 0.5 * vT.y);
  // Mond: die Sichel hell, der Rest der Scheibe kühler (wie die Probe)
  if (uSichel.z > 0.0) c *= mix(vec3(0.8, 0.83, 0.92), vec3(1.0), smoothstep(uSichel.z + 0.025, uSichel.z - 0.025, length(vT - uSichel.xy)));
  c = min(grau(c), vec3(t.a));
  gl_FragColor = vec4(c * m, t.a * m);
}`;
// Sonne (uArt 0): helle Scheibe mit weicher Kante (uPx = ein Bildpunkt in Sonnenhalbmessern), warmer Hof, Strahlenkranz, der langsam
// atmet (uAtem 0 … 1) und sich kaum merklich dreht (uDreh); Mondschein (uArt 1): nur ein kühler, schwacher Hof. p in Halbmessern.
const FS = `precision highp float; varying vec2 vT; varying vec2 vS;
uniform float uArt; uniform float uAtem; uniform float uDreh; uniform float uPx; uniform float uWeite;
${RAND_GLSL}
void main(){
  vec2 p = vec2(vT.x - 0.5, 0.5 - vT.y) * 2.0 * uWeite; float r = length(p); float aussen = max(r - 1.0, 0.0);
  float fenster = 1.0 - smoothstep(0.55 * uWeite, uWeite, r); // am Rand der Tafel ganz aus
  vec3 c; float a;
  if (uArt < 0.5) {
    float s = 1.0 - smoothstep(1.0 - uPx, 1.0 + uPx, r);
    float w = atan(p.y, p.x);
    float st = pow(max(0.5 + 0.5 * cos(12.0 * w + uDreh), 0.0), 3.0) + 0.7 * pow(max(0.5 + 0.5 * cos(7.0 * w - 1.3 * uDreh + 1.0), 0.0), 4.0);
    float strahl = st * exp(-aussen / (0.45 + 0.55 * uAtem)) * smoothstep(0.95, 1.3, r) * (0.16 + 0.1 * uAtem);
    float hof = exp(-aussen * 2.2) * 0.7 + exp(-aussen * 0.9) * 0.22;
    vec3 glut = (vec3(1.0, 0.76, 0.34) * hof + vec3(1.0, 0.86, 0.52) * strahl) * fenster;
    vec3 kern = mix(vec3(1.0, 0.9, 0.66), vec3(1.0, 0.99, 0.95), smoothstep(1.0, 0.3, r));
    c = kern * s + glut * (1.0 - s);
    a = max(s, min(1.0, max(c.r, max(c.g, c.b))));
  } else {
    float hof = exp(-aussen * 2.4) * 0.3 + exp(-aussen * 0.8) * 0.08;
    c = vec3(0.62, 0.7, 0.95) * hof * smoothstep(0.7, 1.0, r) * fenster;
    a = min(1.0, max(c.r, max(c.g, c.b)));
  }
  float m = rand();
  gl_FragColor = vec4(min(grau(c), vec3(a)) * m, a * m);
}`;
// Striche, Punkte und Blitz: Vierecke aus der Rechnung (je Ecke Lage in der Welt, Lage im Viereck −1 … 1 längs/quer, Farbe linear
// und Deckkraft), addiert. Strich: längs weich, quer weich, unten (Spitze) heller; Punkt: weiche Scheibe; Blitz: heller Kern, Schein.
const VP = 'attribute vec3 aP; attribute vec2 aU; attribute vec4 aF; uniform mat4 uVP; varying vec2 vU; varying vec4 vF; void main(){ vU = aU; vF = aF; gl_Position = uVP * vec4(aP, 1.0); }';
const FP = `precision highp float; varying vec2 vU; varying vec4 vF; uniform float uArt;
${RAND_GLSL}
void main(){
  float a;
  if (uArt < 0.5) { a = (1.0 - smoothstep(0.45, 1.0, abs(vU.x))) * exp(-vU.y * vU.y * 2.5) * (0.6 + 0.4 * (0.5 + 0.5 * vU.x)); }
  else if (uArt < 1.5) { float r2 = dot(vU, vU); a = exp(-r2 * 3.0) * (1.0 - smoothstep(0.8, 1.0, r2)); }
  else { float d = abs(vU.y); a = (1.0 - smoothstep(0.1, 0.24, d)) + exp(-d * d * 7.0) * 0.4; }
  a = min(1.0, a * vF.a) * rand();
  gl_FragColor = vec4(grau(pow(vF.rgb, vec3(1.0 / 2.2))) * a, a);
}`;

// ---------- Vierecke aus der Rechnung (je Ecke 9 Zahlen: Lage 3, längs/quer 2, Farbe 3, Deckkraft 1)
const ECKEN = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
export const MAX_VIERECKE = 700;
// Viereck um die Bildlage (u, v) in der Tiefe y: längs (du, dv) mit halber Länge r, quer mit halber Breite b
function viereck(d, n, u, v, y, du, dv, r, b, farbe, deck) {
  if (n >= MAX_VIERECKE) return n;
  const s = (R.ABSTAND + y) / R.ABSTAND;
  const qu = -dv; const qv = du;
  let o = n * 54;
  for (const [l, q] of ECKEN) {
    const pu = u + du * r * l + qu * b * q; const pv = v + dv * r * l + qv * b * q;
    d[o++] = pu * s; d[o++] = y; d[o++] = pv * s; d[o++] = l; d[o++] = q; d[o++] = farbe[0]; d[o++] = farbe[1]; d[o++] = farbe[2]; d[o++] = deck;
  }
  return n + 1;
}
// Linienzug (Blitz) als Band mit gemeinsamen Kanten (keine doppelt hellen Gelenke): Punkte [[u, v] …] in der Tiefe y, halbe Breite b
function band(d, n, punkte, y, b, farbe, deck) {
  if (!punkte || punkte.length < 2) return n;
  const s = (R.ABSTAND + y) / R.ABSTAND;
  const quer = punkte.map((p, i) => {
    const a = punkte[Math.max(0, i - 1)]; const c = punkte[Math.min(punkte.length - 1, i + 1)];
    const du = c[0] - a[0]; const dv = c[1] - a[1]; const l = Math.hypot(du, dv) || 1;
    return [-dv / l, du / l];
  });
  for (let i = 0; i + 1 < punkte.length && n < MAX_VIERECKE; i++) {
    let o = n * 54;
    for (const [l, q] of ECKEN) {
      const k = l < 0 ? i : i + 1;
      d[o++] = (punkte[k][0] + quer[k][0] * b * q) * s; d[o++] = y; d[o++] = (punkte[k][1] + quer[k][1] * b * q) * s;
      d[o++] = 0; d[o++] = q; d[o++] = farbe[0]; d[o++] = farbe[1]; d[o++] = farbe[2]; d[o++] = deck;
    }
    n++;
  }
  return n;
}

export const STERN_FARBE = [0.85, 0.9, 1.0];
export const BLITZ_FARBE = [1.0, 0.82, 0.38];
export const BLITZ_LICHT = [0.75, 0.78, 0.95]; // Lichtstoß der Wolken (sRGB, mal Stärke)
export const SONNE_LICHT = [1.0, 0.78, 0.42]; // Gegenlicht der Sonne an dünnen Wolkenrändern
export const MOND_LICHT = [0.45, 0.5, 0.62];
export const KANTE = 0.06; // weicher Rand der Wolkentafel (Anteil)
export const SICHEL = [0.59, 0.46, 0.36]; // helle Sichel im Mondbild: Mitte (Bildanteile) und Halbmesser
export const RAND = Object.freeze({ seite: 0.18, unten: 0.14, oben: 0.08 }); // weicher Rand der Szene (Anteil der Fläche)

// Erzeugt die 3D-Ansicht in box (Kasten der Fläche F = FLAECHE.mit bzw. .ohne; detail.mjs setzt Lage und Flug des Kastens). Gibt null
// zurück, wenn es kein WebGL gibt (dann zeigt der Aufrufer den Ring). a: {doc, win, box, flaeche, szene, stufe(), massstab(),
// standbild (true/false), rueckfall(), rueckfallWeg()}
export function erzeuge(a) {
  const doc = a.doc; const win = a.win;
  let cv = null; let gl = null;
  try {
    cv = doc.createElement('canvas');
    if (!cv || typeof cv.getContext !== 'function') return null;
    const opt = { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, preserveDrawingBuffer: !!a.standbild, powerPreference: 'low-power' };
    gl = cv.getContext('webgl', opt) || cv.getContext('experimental-webgl', opt);
  } catch { gl = null; }
  if (!gl) return null;
  const F = a.flaeche || R.FLAECHE.mit;
  const K = R.kamera();
  let Z = R.zustand(a.szene, WETTER_LAGE);
  const st = { PW: null, PS: null, PP: null, bEcken: null, bDyn: null, tex: null, mond: null };
  const daten = new Float32Array(MAX_VIERECKE * 54);
  let ringDa = false; // zeigt der Aufrufer gerade den Ring?
  const zeigeRing = () => { if (!ringDa) { ringDa = true; a.rueckfall(); } };
  let raf = 0; let letztes = 0; let aktiv = false; let tot = false;
  const uhr = { T: 0, weg: 0 }; // Zeit seit dem Öffnen und Zug der vorderen Wolken (Bildhöhen)

  function freigeben() {
    if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
    if (gl && !gl.isContextLost()) {
      for (const b of [st.bEcken, st.bDyn]) if (b) gl.deleteBuffer(b);
      for (const t of [...(st.tex || []), st.mond]) if (t) gl.deleteTexture(t);
      for (const p of [st.PW, st.PS, st.PP]) if (p) gl.deleteProgram(p.p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.bEcken = st.bDyn = st.tex = st.mond = st.PW = st.PS = st.PP = null;
    if (cv) { cv.width = 1; cv.height = 1; if (cv.parentNode) cv.parentNode.removeChild(cv); }
  }
  function ende() {
    if (tot) return;
    tot = true;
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

  function textur(b) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function aufbauen(b) {
    st.PW = programm(gl, VT, FW);
    st.PS = programm(gl, VT, FS);
    st.PP = programm(gl, VP, FP);
    st.bEcken = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.bEcken);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    st.bDyn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.bDyn);
    gl.bufferData(gl.ARRAY_BUFFER, daten.byteLength, gl.DYNAMIC_DRAW);
    st.tex = b.wolken.map(textur);
    st.mond = textur(b.mond);
  }

  // läuft selbst nur in Stufe „voll“ (und nur, wenn es etwas zu zeigen gibt)
  const laeuftSelbst = () => !a.standbild && a.stufe() === 'voll' && Z.laeuft;

  // ---------- Zeichnen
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
  const u4 = (p, n, v) => { if (p.ort[n]) gl.uniform4fv(p.ort[n], v); };
  function gemeinsam(p, m) {
    if (p.ort.uVP) gl.uniformMatrix4fv(p.ort.uVP, false, K.vp);
    u4(p, 'uRand', [RAND.seite, RAND.unten, RAND.oben, 0]);
    u2(p, 'uPuffer', [m.b, m.h]);
    u1(p, 'uGrau', Z.alt ? 1 : 0);
  }
  function tafeln(p) {
    nutze(p, ['aP']);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bEcken);
    gl.vertexAttribPointer(p.ort.aP, 2, gl.FLOAT, false, 8, 0);
    u2(p, 'uSchirm', [R.HALB, 0.5]);
  }
  // eine Tafel: Mitte im Bild (u, v) in der Tiefe y, Breite und Höhe im Bild
  function tafel(p, u, v, y, breite, hoehe) {
    const s = (R.ABSTAND + y) / R.ABSTAND;
    u3(p, 'uMitte', [u * s, y, v * s]);
    u2(p, 'uHalb', [(breite / 2) * s, (hoehe / 2) * s]);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
  const tiefe = (e) => R.TIEFE[R.EBENEN[e]];
  function wolken(liste, staerke, sonne) {
    const p = st.PW;
    for (const w of liste) {
      const f = Z.farbe;
      u4(p, 'uFarbe', [f[0] * w.hell, f[1] * w.hell, f[2] * w.hell, w.deck]);
      u3(p, 'uBlitz', BLITZ_LICHT.map((x) => x * staerke * (w.ebene === 0 ? 1 : w.ebene === 1 ? 0.7 : 0.4)));
      u3(p, 'uSonneFarbe', sonne ? SONNE_LICHT.map((x) => x * (w.ebene === 0 ? 0.55 : 0.4)) : Z.himmel ? MOND_LICHT.map((x) => x * 0.25) : [0, 0, 0]);
      gl.bindTexture(gl.TEXTURE_2D, st.tex[w.bild % st.tex.length]);
      tafel(p, w.u, w.v, tiefe(w.ebene), w.breite, w.hoehe);
    }
  }
  // Vierecke aus dem Puffer: Bereich [von, bis) mit Form art (0 Strich, 1 Punkt, 2 Blitz)
  function vierecke(von, bis, art) {
    if (bis <= von) return;
    const p = st.PP;
    u1(p, 'uArt', art);
    gl.drawArrays(gl.TRIANGLES, von * 6, (bis - von) * 6);
  }

  function zeichne(z) {
    const m = R.pufferMass(a.massstab(), win.devicePixelRatio, F);
    if (cv.width !== m.b || cv.height !== m.h) { cv.width = m.b; cv.height = m.h; }
    gl.viewport(0, 0, m.b, m.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (Z.leer) return;
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    const wl = R.wolkenLage(Z, z.weg, z.T);
    const fall = R.niederschlag(Z, wl, z.T);
    const bl = R.blitz(Z, wl, z.T);
    const staerke = bl ? bl.staerke : 0;
    // Vierecke dieses Bildes: Sterne, Niederschlag der mittleren Wolken (Striche, Punkte), der vorderen, Blitzstrahl
    let n = 0; const b = {};
    const nimm = (name, f) => { const von = n; n = f(n); b[name] = [von, n]; };
    nimm('sterne', (k) => { for (const s of R.sterne(Z, z.T)) k = viereck(daten, k, s.u, s.v, R.TIEFE.himmel, 0, 1, s.r, s.r, STERN_FARBE, s.deck); return k; });
    for (const e of [1, 0]) {
      for (const form of ['strich', 'punkt']) {
        nimm(`${e}${form}`, (k) => {
          for (const t of fall) if (t.ebene === e && t.form === form) k = viereck(daten, k, t.u, t.v, tiefe(e), t.du, t.dv, t.r, t.b, t.farbe, t.deck);
          return k;
        });
      }
    }
    nimm('blitz', (k) => {
      if (!bl || !bl.strahl) return k;
      const d = bl.staerke;
      k = band(daten, k, bl.strahl, 0.2, 0.045, BLITZ_FARBE, d);
      return band(daten, k, bl.ast, 0.2, 0.03, BLITZ_FARBE, d * 0.7);
    });
    const addieren = () => gl.blendFunc(gl.ONE, gl.ONE);
    const ueber = () => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const punkte = () => {
      const p = st.PP;
      nutze(p, ['aP', 'aU', 'aF']);
      gemeinsam(p, m);
      gl.bindBuffer(gl.ARRAY_BUFFER, st.bDyn);
      gl.vertexAttribPointer(p.ort.aP, 3, gl.FLOAT, false, 36, 0);
      gl.vertexAttribPointer(p.ort.aU, 2, gl.FLOAT, false, 36, 12);
      gl.vertexAttribPointer(p.ort.aF, 4, gl.FLOAT, false, 36, 20);
      addieren();
    };
    if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, st.bDyn); gl.bufferSubData(gl.ARRAY_BUFFER, 0, daten.subarray(0, n * 54)); }
    // 1 Sterne
    if (b.sterne[1] > b.sterne[0]) { punkte(); vierecke(...b.sterne, 1); }
    // 2 Sonne bzw. Mond mit Schein
    const H = Z.himmel;
    if (H) {
      const p = st.PS; tafeln(p); gemeinsam(p, m);
      if (H.art === 'sonne') {
        const weite = 4.2;
        u1(p, 'uArt', 0); u1(p, 'uAtem', R.atem(z.T)); u1(p, 'uDreh', R.dreh(z.T)); u1(p, 'uWeite', weite);
        u1(p, 'uPx', 1 / Math.max(1, H.r * m.h)); // ein Bildpunkt in Halbmessern der Sonne
        ueber();
        tafel(p, H.u, H.v, R.TIEFE.himmel, 2 * weite * H.r, 2 * weite * H.r);
      } else {
        const weite = 3.4;
        u1(p, 'uArt', 1); u1(p, 'uWeite', weite); u1(p, 'uPx', 0.01);
        addieren();
        tafel(p, H.u, H.v, R.TIEFE.himmel, 2 * weite * H.r, 2 * weite * H.r);
        const q = st.PW; tafeln(q); gemeinsam(q, m);
        u1(q, 'uKante', 0.01); u3(q, 'uSonne', [0, 0, 1]); u3(q, 'uSonneFarbe', [0, 0, 0]); u3(q, 'uBlitz', [0, 0, 0]); u3(q, 'uSichel', SICHEL);
        u4(q, 'uFarbe', [0.98, 0.97, 0.94, 1]);
        if (q.ort.uBild) gl.uniform1i(q.ort.uBild, 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, st.mond);
        ueber();
        tafel(q, H.u, H.v, R.TIEFE.himmel, H.groesse, H.groesse);
        u3(q, 'uSichel', [0, 0, 0]);
      }
    }
    // 3 Wolken hinten, Niederschlag der mittleren, Wolken mitte, Niederschlag und Blitz vorn, Wolken vorn, Nebel davor
    const p = st.PW;
    const wolkenAn = () => {
      tafeln(p); gemeinsam(p, m);
      u1(p, 'uKante', KANTE);
      u3(p, 'uSonne', H ? [H.u, H.v, H.art === 'sonne' ? H.r * 3.2 : H.r * 2.4] : [0, 0, 1]);
      if (p.ort.uBild) gl.uniform1i(p.ort.uBild, 0);
      gl.activeTexture(gl.TEXTURE0);
      ueber();
    };
    const sonne = !!H && H.art === 'sonne';
    wolkenAn(); wolken(wl.filter((w) => w.ebene === 2), staerke, sonne);
    if (b['1strich'][1] > b['1strich'][0] || b['1punkt'][1] > b['1punkt'][0]) { punkte(); vierecke(...b['1strich'], 0); vierecke(...b['1punkt'], 1); wolkenAn(); }
    wolken(wl.filter((w) => w.ebene === 1), staerke, sonne);
    if (b['0strich'][1] > b['0strich'][0] || b['0punkt'][1] > b['0punkt'][0] || b.blitz[1] > b.blitz[0]) {
      punkte(); vierecke(...b['0strich'], 0); vierecke(...b['0punkt'], 1); vierecke(...b.blitz, 2); wolkenAn();
    }
    wolken(wl.filter((w) => w.ebene === 0), staerke, sonne);
    const nb = R.nebelLage(Z, z.weg);
    if (nb.length) {
      u1(p, 'uKante', 0.38); u3(p, 'uBlitz', [0, 0, 0]); u3(p, 'uSonneFarbe', [0, 0, 0]);
      for (const x of nb) {
        u4(p, 'uFarbe', [...Z.farbe, x.deck]);
        gl.bindTexture(gl.TEXTURE_2D, st.tex[x.bild % st.tex.length]);
        tafel(p, x.u, x.v, tiefe(x.ebene), x.breite, x.hoehe);
      }
    }
    for (const i of attr) gl.disableVertexAttribArray(i);
    attr = [];
    gl.disable(gl.BLEND);
  }

  // ---------- Bildschleife: in „voll“ laufend, sonst ein ruhiges Bild (bei Öffnen, neuen Werten, Wechsel der Stufe)
  function bild(ms) {
    raf = 0;
    if (tot || !gl) return;
    if (gl.isContextLost()) { verloren(); return; }
    const dt = letztes ? Math.min(0.1, Math.max(0, (ms - letztes) / 1000)) : 0;
    letztes = ms;
    if (laeuftSelbst()) { uhr.T += dt; uhr.weg += dt * Z.tempo; }
    try { zeichne(uhr); } catch { verloren(); return; }
    weiter();
  }
  function weiter() {
    if (tot || raf) return;
    if (laeuftSelbst() && !doc.hidden) { raf = win.requestAnimationFrame(bild); return; }
    letztes = 0;
  }
  function anstossen() {
    if (tot || !aktiv || a.standbild || raf || doc.hidden) return;
    raf = win.requestAnimationFrame(bild);
  }

  // ---------- Start, sobald die Bilder da sind
  function starte(b) {
    if (tot) return;
    try { aufbauen(b); } catch { ende(); zeigeRing(); return; }
    cv.className = 'd-3d';
    Object.assign(cv.style, { position: 'absolute', pointerEvents: 'none', left: '0px', top: '0px', width: `${F.b}px`, height: `${F.h}px` });
    a.box.insertBefore(cv, a.box.firstChild);
    aktiv = true;
    if (ringDa) { ringDa = false; a.rueckfallWeg(); }
    if (a.standbild) return; // gezeichnet wird mit stelle(t)
    anstossen();
  }
  cv.addEventListener('webglcontextlost', verloren);

  let bereit = true; let spaeter = null; let aussen = null;
  if (a.standbild) {
    bereit = false;
    ladeBilderSofort(doc, a.box, (b) => {
      if (!b) { ende(); zeigeRing(); return; }
      starte(b); bereit = true;
      if (spaeter !== null && aussen) aussen.stelle(spaeter);
    });
  } else if (bilder) starte(bilder);
  else {
    zeigeRing(); // bis die Bilder da sind: der Ring
    ladeBilder(win).then((b) => starte(b), () => ende());
  }

  aussen = {
    get aktiv() { return aktiv && !tot; },
    get zustand() { return Z; },
    // Stufe geändert: ein Bild, danach läuft die Schleife nur weiter, wenn sie darf
    stufe: () => anstossen(),
    // neue Werte (Bewölkung, Wind, alt): neuer Zustand und ein Bild; Zeit und Zug laufen ohne Sprung weiter
    setze(szene) { Z = R.zustand(szene, WETTER_LAGE); anstossen(); },
    // Standbild zur Zeit t (s): ein Bild, auf eine gewöhnliche 2D-Fläche kopiert, Kontext frei
    stelle(t) {
      if (tot || !a.standbild) return;
      if (!bereit) { spaeter = t; return; } // die Bilder sind noch unterwegs
      if (!aktiv) return;
      try {
        const T = Math.max(0, t);
        zeichne({ T, weg: Z.tempo * T });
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
