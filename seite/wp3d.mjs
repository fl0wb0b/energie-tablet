// Ansicht „Wärmepumpe“ in echtem 3D (WebGL von Hand, ohne Bibliothek): die Anlage frei drehbar mit dem Finger.
// Rechnung in wp3dmodell.mjs; hier Zeichenfläche, Programme, Bildschleife und Ziehen.
// Gezeichnet wird nur, wenn sich etwas ändert: laufend nur, solange Lüfter und Lichtpunkte laufen (Stufe „voll“), gezogen
// wird oder die Ansicht zurückkehrt. Ohne WebGL, ohne Modell oder bei verlorenem Kontext bleibt bzw. kommt das gerenderte
// Bild (Rückfall in detail.mjs). Für Standbilder (nur mit Vorlage und #t) steht ein einziges Bild, auf eine gewöhnliche
// 2D-Fläche kopiert (Firefox ohne Fenster nimmt eine WebGL-Fläche sonst nicht auf).
import * as R from './wp3dmodell.mjs';

// ---------- Modell: einmal je Seite geladen und behalten (268 800 Bytes), dazu die gebackene Verdeckung (ohne Schattenbild)
let modell = null;
const GB = gebacken('wp', R.MODELL.bytes / R.MODELL.bytesJeEcke, false);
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

// ---------- Gebackenes Licht, gemeinsam für die sechs Detailansichten (vorab in Blender/Cycles gebacken; das Tablet rechnet dafür
// nichts zusätzlich): ao.bin hat je Ecke der modell.bin ein Byte Umgebungsverdeckung (gleiche Reihenfolge und Anzahl, 0 = ganz
// verdeckt, 255 = frei), schatten.png (nicht bei der Wärmepumpe) die Verdeckung der großen Fläche (Boden von oben, Wand von vorn) als
// Graustufenbild 512 × 512 mit linearen Werten (Weiß = freier Himmel). Einmal je Seite geladen und behalten. Fehlt eines davon oder
// passt es nicht, zeichnet die Ansicht wie ohne (mit den bisherigen Fälschungen), ohne Meldung; das 3D selbst bleibt.
export const SCHATTEN_PX = 512;
// Binärdatei synchron (Standbilder: das Bild muss beim Ladeereignis fertig sein; Binärdaten über x-user-defined); null, wenn sie fehlt
export function binaerSofort(weg) {
  try {
    const x = new XMLHttpRequest();
    x.open('GET', weg, false);
    x.overrideMimeType('text/plain; charset=x-user-defined');
    x.send();
    if (x.status !== 200) return null;
    const t = x.responseText; const u = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i) & 0xff;
    return u;
  } catch { return null; }
}
// Lader je Ansicht: ordner unter /bild, Eckenzahl des Modells, mit oder ohne Schattenbild
export function gebacken(ordner, ecken, mitSchatten) {
  const weg = { ao: `/bild/${ordner}/ao.bin`, bild: `/bild/${ordner}/schatten.png` };
  const pruefe = (u) => { if (!u || u.length !== ecken) throw new Error(`ao.bin: ${u ? u.length : 0} statt ${ecken} Ecken`); return u; };
  const bildOk = (b) => b.naturalWidth === SCHATTEN_PX && b.naturalHeight === SCHATTEN_PX;
  let da = null; let laden = null;
  return {
    get da() { return da; },
    // {ao, bild} oder null; lehnt nie ab. Nach einem Fehlschlag wird beim nächsten Öffnen neu geladen.
    lade(win) {
      if (da) return Promise.resolve(da);
      if (!laden) {
        const ao = Promise.resolve().then(() => fetch(weg.ao))
          .then((a) => (a.ok ? a.arrayBuffer() : Promise.reject(new Error('ao.bin fehlt')))).then((b) => pruefe(new Uint8Array(b)));
        const bild = !mitSchatten ? null : new Promise((ja, nein) => {
          const b = new win.Image();
          b.onload = () => (bildOk(b) ? ja(b) : nein(new Error('Schattenbild: falsche Maße')));
          b.onerror = () => nein(new Error('Schattenbild fehlt'));
          b.src = weg.bild;
        });
        laden = Promise.all([ao, bild]).then(([a, b]) => { da = { ao: a, bild: b }; return da; }, () => { laden = null; return null; });
      }
      return laden;
    },
    // Standbilder: ao.bin synchron; das Schattenbild als unsichtbares <img> im Kasten, damit es das Ladeereignis der Seite aufhält
    // (die Aufnahme von Firefox ohne Fenster wartet darauf). fertig({ao, bild} | null) genau einmal, ohne Schattenbild sofort.
    sofort(doc, kasten, fertig) {
      let ao = null;
      try { ao = pruefe(binaerSofort(weg.ao)); } catch { ao = null; }
      if (!ao || !mitSchatten) { fertig(ao ? { ao, bild: null } : null); return; }
      let b = null; let gerufen = false;
      const fertigMit = (ok) => {
        if (gerufen) return;
        gerufen = true;
        if (b && b.parentNode) b.parentNode.removeChild(b);
        fertig(ok ? { ao, bild: b } : null);
      };
      try {
        b = doc.createElement('img');
        b.alt = '';
        Object.assign(b.style, { position: 'absolute', left: '0px', top: '0px', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
        b.addEventListener('load', () => fertigMit(bildOk(b)));
        b.addEventListener('error', () => fertigMit(false));
        b.src = weg.bild;
        kasten.appendChild(b);
      } catch { fertigMit(false); }
    },
  };
}
// Puffer der Verdeckung (ein Byte je Ecke) und Textur des Schattenbilds (ein Kanal, linear, ohne Mipmaps, CLAMP; keine
// Farbumrechnung des Browsers, Bild oben = Textur t 0)
export function aoPuffer(gl, ao) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, ao, gl.STATIC_DRAW); return b; }
export function schattenTextur(gl, bild) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, bild);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
// Verdeckung an das Attribut aAO binden (UNSIGNED_BYTE, normiert: 0 … 1); ohne Puffer steht es überall auf 1 (frei)
export function bindeAo(gl, ort, puffer) {
  const i = ort.aAO;
  if (!(i >= 0)) return;
  if (puffer) { gl.bindBuffer(gl.ARRAY_BUFFER, puffer); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 1, gl.UNSIGNED_BYTE, true, 1, 0); }
  else { gl.disableVertexAttribArray(i); gl.vertexAttrib1f(i, 1); }
}

// ---------- Programme
const VS = `attribute vec3 aP; attribute vec3 aN; attribute float aS; attribute float aAO; uniform mat4 uVP; uniform mat4 uM; uniform float uDick;
varying vec3 vP; varying vec3 vN; varying float vS; varying float vA;
void main(){ vec3 n = normalize(mat3(uM) * aN); vec4 p = uM * vec4(aP * 0.001, 1.0); p.xyz += n * uDick; vP = p.xyz; vN = n; vS = aS; vA = aAO; gl_Position = uVP * p; }`;
// Stoffe (Reihenfolge wie MODELL.stoffe): 0 anthrazit, 1 schwarz, 2 innen, 3 Flügel, 4 silber, 5 weiß, 6 Vorlauf, 7 Rücklauf.
// Vier Lichter, Randlicht, leuchtende Rohre (uAn); Dunkel hinter den Lamellen vorn und hinter dem Gitter des Wärmetauschers
// (hinten und links) ersetzt den Schatten, den Echtzeit-Licht nicht wirft. Mit gebackenem Licht (uGebacken) dämpft die
// Verdeckung je Ecke (vA) Umgebungs- und gerichtetes Licht auf mix(AO_K, 1, vA), nicht auf den Rohren (sie leuchten; ihre langen
// Dreiecke enden in Gerät und Heizkörper, gebacken wären sie auch ausgeschaltet ganz dunkel).
// Ausgabe mit vorab multipliziertem Alpha.
export const AO_K = 0.4;
const FS = `precision highp float; varying vec3 vP; varying vec3 vN; varying float vS; varying float vA; uniform vec3 uAuge; uniform float uAn; uniform float uSchein; uniform float uGebacken;
vec3 licht(vec3 N, vec3 V, vec3 L, vec3 farbe, vec3 alb, float sp, float gz){ float d = max(dot(N, L), 0.0); vec3 H = normalize(L + V); float s = pow(max(dot(N, H), 0.0), gz) * sp * step(0.0, dot(N, L)); return farbe * (alb * d + vec3(s)); }
void main(){
  vec3 N = normalize(vN); vec3 V = normalize(uAuge - vP); if (dot(N, V) < 0.0) N = -N;
  int s = int(vS + 0.5); vec3 alb = vec3(0.075, 0.08, 0.088); float sp = 0.45; float gz = 36.0; vec3 em = vec3(0.0);
  if (s == 1) { alb = vec3(0.012); sp = 0.12; gz = 10.0; }
  else if (s == 2) { alb = vec3(0.003); sp = 0.0; }
  else if (s == 3) { alb = vec3(0.17, 0.175, 0.185); sp = 0.3; gz = 28.0; }
  else if (s == 4) { alb = vec3(0.55, 0.55, 0.57); sp = 1.0; gz = 70.0; }
  else if (s == 5) { alb = vec3(0.55, 0.55, 0.56); sp = 0.25; gz = 26.0; }
  else if (s == 6) { em = vec3(1.0, 0.30, 0.025); alb = vec3(0.10, 0.085, 0.075); sp = 0.5; gz = 40.0; }
  else if (s == 7) { em = vec3(0.05, 0.26, 1.0); alb = vec3(0.075, 0.085, 0.10); sp = 0.5; gz = 40.0; }
  float nv = max(dot(N, V), 0.0);
  if (uSchein > 0.5) { if (s < 6) discard; float a = pow(nv, 2.2) * 0.24 * uAn; gl_FragColor = vec4(pow(em, vec3(1.0 / 2.2)) * a, a); return; }
  vec3 c = alb * mix(vec3(0.03, 0.03, 0.04), vec3(0.10, 0.11, 0.13), N.z * 0.5 + 0.5);
  c += licht(N, V, normalize(vec3(-2.2, -4.2, 2.1)), vec3(0.52), alb, sp, gz);
  c += licht(N, V, normalize(vec3(2.0, -3.6, 1.1)), vec3(0.20), alb, sp, gz);
  c += licht(N, V, normalize(vec3(-2.6, 2.4, 1.8)), vec3(0.75), alb, sp, gz);
  c += licht(N, V, normalize(vec3(0.0, 1.6, 3.1)), vec3(0.50), alb, sp, gz);
  c += vec3(0.5, 0.56, 0.65) * pow(1.0 - nv, 4.0) * (0.10 + sp * 0.35);
  if (vP.x > -0.46 && vP.x < 0.16 && vP.z > 0.09 && vP.z < 0.99 && vP.y < -0.12) c *= mix(1.0, 0.22, clamp((vP.y + 0.205) / 0.07, 0.0, 1.0));
  if (s == 4 && vP.x < 0.47 && vP.z > 0.1 && vP.z < 0.99 && (vP.y > 0.17 || (vP.x < -0.44 && vP.y > -0.2))) c *= 0.45 * (1.0 - 0.4 * smoothstep(0.78, 0.98, vP.z));
  if (uGebacken > 0.5 && s < 6) c *= mix(${AO_K.toFixed(3)}, 1.0, vA);
  if (s >= 6) c = mix(c, em * (0.62 + 0.22 * nv), uAn);
  gl_FragColor = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}`;
// Bodenschein (weicher heller Fleck unter Gerät und Heizkörper) und Lichtpunkte (Ellipsen auf den Rohren, in Bildschirmlage)
const VB = 'attribute vec3 aP; attribute vec2 aU; uniform mat4 uVP; varying vec2 vU; void main(){ vU = aU; gl_Position = uVP * vec4(aP, 1.0); }';
const FB = 'precision mediump float; varying vec2 vU; void main(){ float r = length(vU); float a = 0.11 * smoothstep(1.0, 0.0, r) * smoothstep(1.0, 0.35, r); gl_FragColor = vec4(a, a, a, a); }';
const VL = 'attribute vec2 aP; attribute vec2 aU; attribute vec2 aF; varying vec2 vU; varying vec2 vF; void main(){ vU = aU; vF = aF; gl_Position = vec4(aP, 0.0, 1.0); }';
// Verlauf wie bisher: Mitte weiß, bei 35 % die Rohrfarbe hell mit 0,85, außen durchsichtig; vF = (Art, Deckkraft)
const FL = `precision mediump float; varying vec2 vU; varying vec2 vF;
void main(){ float r = length(vU); if (r > 1.0) discard;
  vec3 hell = vF.x < 0.5 ? vec3(1.0, 0.851, 0.627) : vec3(0.749, 0.878, 1.0); vec3 rand = vF.x < 0.5 ? vec3(0.961, 0.663, 0.231) : vec3(0.290, 0.565, 0.851);
  vec3 c; float a; if (r < 0.35) { float t = r / 0.35; c = mix(vec3(1.0), hell, t); a = mix(1.0, 0.85, t); } else { float t = (r - 0.35) / 0.65; c = mix(hell, rand, t); a = mix(0.85, 0.0, t); }
  a *= vF.y; gl_FragColor = vec4(c * a, a); }`;

export function programm(gl, vs, fs) { // auch für die Ansicht „Wallbox“ (wb3d.mjs)
  const p = gl.createProgram();
  for (const [t, q] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t);
    gl.shaderSource(s, q);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) || 'Shader');
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || 'Programm');
  const ort = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); if (u) ort[u.name] = gl.getUniformLocation(p, u.name); }
  for (const a of ['aP', 'aN', 'aS', 'aU', 'aF']) ort[a] = gl.getAttribLocation(p, a);
  return { p, ort };
}

const boden = (x, y, rx, ry) => [x - rx, y - ry, 0.002, -1, -1, x + rx, y - ry, 0.002, 1, -1, x + rx, y + ry, 0.002, 1, 1,
  x - rx, y - ry, 0.002, -1, -1, x + rx, y + ry, 0.002, 1, 1, x - rx, y + ry, 0.002, -1, 1];

// Erzeugt die 3D-Ansicht in box (Kasten des bisherigen Bildes, Lage BILD der Entwurfsfläche). Gibt null zurück, wenn es kein
// WebGL gibt (dann zeigt der Aufrufer das Bild). a: {doc, win, box, ebene, texte {tv, tm, tr, ts, hk}, an, bewegt, stufe(),
// darf(), punkt(e) → Entwurfspixel, massstab(), lage, standbild: {gier, nick} | null, rueckfall(), rueckfallWeg()}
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
  const st = { cv, gl, P: null, PB: null, PL: null, b: null, bBoden: null, bPunkte: null, teile: null, bAo: null, gb: false };
  let lage = a.lage ? { ...R.ruhelage(), gier: a.lage.gier, nick: R.grenzeNick(a.lage.nick) } : R.ruhelage();
  if (a.standbild) lage = { ...lage, gier: a.standbild.gier, nick: a.standbild.nick };
  let bildDa = false; // zeigt der Aufrufer gerade das gerenderte Bild?
  const zeigeBild = () => { if (!bildDa) { bildDa = true; a.rueckfall(); } };
  let raf = 0; let wecker = 0; let letztes = 0; let tLuefter = 0; let aktiv = false; let tot = false; let ziehId = null; let zuletztPunkt = null;
  const versatz = {};

  function freigeben() {
    if (raf) { win.cancelAnimationFrame(raf); raf = 0; }
    clearTimeout(wecker); wecker = 0;
    if (gl && !gl.isContextLost()) {
      for (const b of [st.b, st.bBoden, st.bPunkte, st.bAo]) if (b) gl.deleteBuffer(b);
      for (const p of [st.P, st.PB, st.PL]) if (p) gl.deleteProgram(p.p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }
    st.b = st.bBoden = st.bPunkte = st.bAo = st.P = st.PB = st.PL = null; st.gb = false;
    if (cv) { cv.width = 1; cv.height = 1; if (cv.parentNode) cv.parentNode.removeChild(cv); }
  }
  function texteHeim() {
    for (const k in a.texte) if (a.texte[k]) a.texte[k].removeAttribute('transform');
    for (const k in versatz) delete versatz[k];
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
  // Kontext verloren (Speicher knapp, GPU zurückgesetzt): Bild statt 3D, ohne Meldung
  function verloren() {
    if (tot) return;
    ende();
    texteHeim();
    zeigeBild();
  }

  function aufbauen(buf) {
    st.teile = R.teileDesModells(buf.byteLength);
    st.P = programm(gl, VS, FS);
    st.PB = programm(gl, VB, FB);
    st.PL = programm(gl, VL, FL);
    st.P.ort.aAO = gl.getAttribLocation(st.P.p, 'aAO');
    st.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.b); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf), gl.STATIC_DRAW);
    const hk = R.MODELL.anker.hk;
    st.bBoden = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.bBoden);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...boden(0, 0, 1.0, 0.75), ...boden(hk[0], 0, 0.85, 0.55)]), gl.STATIC_DRAW);
    st.bPunkte = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, st.bPunkte);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(R.PUNKTE * 2 * 6 * 6).byteLength, gl.DYNAMIC_DRAW);
  }
  // gebackene Verdeckung (g = {ao} oder null): nur, wenn sie ganz da ist; ein Fehler hier lässt das 3D wie ohne
  function setzeGebacken(g) {
    if (!g || tot || !gl || st.gb) return;
    try { st.bAo = aoPuffer(gl, g.ao); st.gb = true; } catch { if (st.bAo) gl.deleteBuffer(st.bAo); st.bAo = null; st.gb = false; }
  }

  const laeuftSelbst = () => !a.standbild && a.bewegt && a.stufe() === 'voll';
  const punkteSichtbar = () => a.bewegt && (!!a.standbild || a.stufe() === 'voll');

  function zeichne(T) {
    const m = R.pufferMass(a.massstab(), win.devicePixelRatio);
    if (cv.width !== m.b || cv.height !== m.h) { cv.width = m.b; cv.height = m.h; }
    gl.viewport(0, 0, m.b, m.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const K = R.kamera(lage.gier, lage.nick);
    // Bodenschein
    let p = st.PB;
    gl.useProgram(p.p); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bBoden);
    gl.enableVertexAttribArray(p.ort.aP); gl.vertexAttribPointer(p.ort.aP, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(p.ort.aU); gl.vertexAttribPointer(p.ort.aU, 2, gl.FLOAT, false, 20, 12);
    gl.uniformMatrix4fv(p.ort.uVP, false, K.vp);
    gl.drawArrays(gl.TRIANGLES, 0, 12);
    gl.disableVertexAttribArray(p.ort.aU);
    // Modell: Lage Int16 (mm), Normale Int8 (normiert), Stoff Uint8; je Ecke 10 Bytes
    p = st.P;
    gl.useProgram(p.p); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.b);
    gl.enableVertexAttribArray(p.ort.aP); gl.vertexAttribPointer(p.ort.aP, 3, gl.SHORT, false, 10, 0);
    gl.enableVertexAttribArray(p.ort.aN); gl.vertexAttribPointer(p.ort.aN, 3, gl.BYTE, true, 10, 6);
    gl.enableVertexAttribArray(p.ort.aS); gl.vertexAttribPointer(p.ort.aS, 1, gl.UNSIGNED_BYTE, false, 10, 9);
    bindeAo(gl, p.ort, st.gb ? st.bAo : null);
    gl.uniform1f(p.ort.uGebacken, st.gb ? 1 : 0);
    gl.uniformMatrix4fv(p.ort.uVP, false, K.vp);
    gl.uniform3fv(p.ort.uAuge, K.auge);
    gl.uniform1f(p.ort.uAn, a.an ? 1 : 0);
    gl.uniform1f(p.ort.uSchein, 0);
    gl.uniform1f(p.ort.uDick, 0);
    gl.uniformMatrix4fv(p.ort.uM, false, R.EINHEIT);
    gl.drawArrays(gl.TRIANGLES, st.teile.fest.erste, st.teile.fest.anzahl);
    gl.uniformMatrix4fv(p.ort.uM, false, R.luefterMatrix(T));
    gl.drawArrays(gl.TRIANGLES, st.teile.luefter.erste, st.teile.luefter.anzahl);
    // Schein um die leuchtenden Rohre
    if (a.an) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.uniform1f(p.ort.uSchein, 1); gl.uniform1f(p.ort.uDick, 0.03); gl.uniformMatrix4fv(p.ort.uM, false, R.EINHEIT); bindeAo(gl, p.ort, null);
      gl.drawArrays(gl.TRIANGLES, st.teile.fest.erste, st.teile.fest.anzahl);
      gl.depthMask(true);
    }
    gl.disableVertexAttribArray(p.ort.aN); gl.disableVertexAttribArray(p.ort.aS); bindeAo(gl, p.ort, null);
    // Lage der Ankerpunkte: Texte wandern mit, Lichtpunkte laufen auf den Rohren
    const an = R.anker(K.vp);
    setzeTexte(R.textVersatz(an));
    if (punkteSichtbar()) zeichnePunkte(R.lichtpunkte(T, an));
    gl.disable(gl.BLEND);
  }
  function zeichnePunkte(liste) {
    const F = R.FLAECHE; const d = [];
    const cx = (x) => (x - F.x) / F.b * 2 - 1; const cy = (y) => 1 - (y - F.y) / F.h * 2;
    for (const q of liste) {
      if (q.deckkraft <= 0) continue;
      const c = Math.cos(q.wi); const s = Math.sin(q.wi);
      const ecke = (u, v) => [cx(q.x + u * q.rx * c - v * q.ry * s), cy(q.y + u * q.rx * s + v * q.ry * c), u, v, q.art, q.deckkraft];
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) d.push(...ecke(u, v));
    }
    if (!d.length) return;
    const p = st.PL;
    gl.useProgram(p.p); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.bPunkte); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(d));
    gl.enableVertexAttribArray(p.ort.aP); gl.vertexAttribPointer(p.ort.aP, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(p.ort.aU); gl.vertexAttribPointer(p.ort.aU, 2, gl.FLOAT, false, 24, 8);
    gl.enableVertexAttribArray(p.ort.aF); gl.vertexAttribPointer(p.ort.aF, 2, gl.FLOAT, false, 24, 16);
    gl.drawArrays(gl.TRIANGLES, 0, d.length / 6);
    gl.disableVertexAttribArray(p.ort.aU); gl.disableVertexAttribArray(p.ort.aF);
  }
  // Texte: eigene äußere Gruppe je Block, nur bei Änderung gesetzt (die innere Gruppe bewegen die Web Animations)
  function setzeTexte(v) {
    for (const k in a.texte) {
      const el = a.texte[k]; const d = v[k];
      if (!el || !d) continue;
      const t = `translate(${d[0].toFixed(1)} ${d[1].toFixed(1)})`;
      if (versatz[k] === t) continue;
      versatz[k] = t;
      if (Math.abs(d[0]) < 0.05 && Math.abs(d[1]) < 0.05) el.removeAttribute('transform'); else el.setAttribute('transform', t);
    }
  }

  // ---------- Bildschleife: nur solange etwas läuft; sonst ein Wecker für den Beginn der Rückkehr
  function bild(ms) {
    raf = 0;
    if (tot || !gl) return;
    if (gl.isContextLost()) { verloren(); return; }
    const dt = letztes ? Math.min(0.1, Math.max(0, (ms - letztes) / 1000)) : 0;
    letztes = ms;
    if (laeuftSelbst()) tLuefter += dt;
    lage = R.lauf(lage, dt, win.performance.now());
    try { zeichne(tLuefter); } catch (e) { verloren(); return; }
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
  // ein neues Bild anfordern (Stufe geändert, Ziehen, Wecker)
  function anstossen() {
    if (tot || !aktiv || a.standbild || raf || doc.hidden) return;
    clearTimeout(wecker); wecker = 0;
    raf = win.requestAnimationFrame(bild);
  }

  // ---------- Ziehen auf der Fläche der Anlage: nur, wenn die Ansicht offen und bereit ist; der Finger wird am Kasten
  // gefangen (er trägt .inhalt, ein Tippen schließt die Ansicht daher wie bisher nicht; ein Wischen über 24 px schließt nie)
  function unten(e) {
    if (tot || !aktiv || a.standbild || ziehId !== null || !a.darf()) return;
    const p = a.punkt(e); const Z = R.ZIEHFLAECHE;
    if (p.x < Z.x0 || p.x > Z.x1 || p.y < Z.y0 || p.y > Z.y1) return;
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

  // ---------- Start, sobald das Modell da ist (g: gebackene Verdeckung oder null)
  function starte(buf, g) {
    if (tot) return;
    try { aufbauen(buf); } catch { ende(); zeigeBild(); return; }
    setzeGebacken(g);
    cv.className = 'd-3d';
    const F = R.FLAECHE;
    Object.assign(cv.style, { position: 'absolute', pointerEvents: 'none', left: `${F.x - R.BILD.x}px`, top: `${F.y - R.BILD.y}px`, width: `${F.b}px`, height: `${F.h}px` });
    a.box.insertBefore(cv, a.box.firstChild);
    aktiv = true;
    if (bildDa) { bildDa = false; a.rueckfallWeg(); }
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
    } else { ende(); zeigeBild(); }
  } else {
    zeigeBild(); // bis das Modell da ist: das gerenderte Bild
    Promise.all([ladeModell(), GB.lade(win)]).then(([b, g]) => starte(b, g), () => ende());
  }

  aussen = {
    get aktiv() { return aktiv && !tot; },
    lage: () => ({ gier: lage.gier, nick: lage.nick }),
    // Stufe geändert: ein Bild, danach läuft die Schleife nur weiter, wenn sie darf
    stufe: () => anstossen(),
    // Standbild zur Zeit t (s): ein Bild, auf eine gewöhnliche 2D-Fläche kopiert (die Bildschirmaufnahme von Firefox ohne Fenster
    // erfasst eine WebGL-Fläche nicht; ein Bild aus toDataURL verbietet die Inhaltsrichtlinie img-src 'self'), Kontext frei
    stelle(t) {
      if (tot || !aktiv || !a.standbild) return;
      if (!bereit) { spaeter = t; return; } // die gebackenen Werte sind noch unterwegs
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
    ende() { ende(); texteHeim(); },
  };
  return aussen;
}
