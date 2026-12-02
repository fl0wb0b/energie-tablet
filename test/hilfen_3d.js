'use strict';
// Attrappen für die Tests des gebackenen Lichts der 3D-Ansichten: ein WebGL-Kontext, der nichts zeichnet, sich aber Programme,
// Uniforms, Attribute, Puffer und Texturen merkt; Kasten, Dokument und Fenster mit Bildschleife von Hand und einem Bild (Image),
// fetch mit festen Antworten aus den Dateien in seite/bild.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');

const BILD = path.join(__dirname, '..', 'seite', 'bild');
const PNG_SIG = '89504e470d0a1a0a';

// Maße und Art eines PNG aus dem Kopf (IHDR): {b, h, tiefe, farbe} (farbe 0 = Graustufen)
function pngKopf(puffer) {
  assert.equal(puffer.subarray(0, 8).toString('hex'), PNG_SIG, 'PNG-Kennung');
  assert.equal(puffer.subarray(12, 16).toString('latin1'), 'IHDR');
  return { b: puffer.readUInt32BE(16), h: puffer.readUInt32BE(20), tiefe: puffer[24], farbe: puffer[25] };
}

// WebGL-Kontext: unbekannte GROSSE Namen sind Konstanten (ihr Name), unbekannte Methoden tun nichts
function glAttrappe() {
  const z = { uniform: {}, konstant: {}, zeiger: {}, aktiv: new Set(), zuege: [], tex: [], texParameter: {}, pixelStore: {}, mipmaps: 0, programm: null, puffer: null, textur: null, frei: 0 };
  const namen = (quelle, art) => [...quelle.matchAll(new RegExp(`\\b${art}\\s+\\w+\\s+(\\w+)(\\[\\d+\\])?\\s*;`, 'g'))].map((m) => (m[2] ? `${m[1]}[0]` : m[1]));
  const roh = {
    isContextLost: () => false,
    getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext() { z.frei++; } } : null),
    createShader: (t) => ({ t, q: '' }),
    shaderSource: (s, q) => { s.q = q; },
    getShaderParameter: () => true,
    createProgram: () => ({ sh: [], uniforms: [], attribs: [] }),
    attachShader: (p, s) => { p.sh.push(s); },
    linkProgram: (p) => {
      const q = p.sh.map((s) => s.q).join('\n');
      p.uniforms = [...new Set(namen(q, 'uniform'))];
      p.attribs = [...new Set(namen(q, 'attribute'))];
    },
    getProgramParameter: (p, n) => (n === 'ACTIVE_UNIFORMS' ? p.uniforms.length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }),
    getUniformLocation: (p, name) => ({ name }),
    getAttribLocation: (p, name) => p.attribs.indexOf(name),
    useProgram: (p) => { z.programm = p; },
    uniform1f: (o, v) => { if (o) z.uniform[o.name] = v; },
    uniform1i: (o, v) => { if (o) z.uniform[o.name] = v; },
    enableVertexAttribArray: (i) => { if (i < 0) throw new Error('Attribut −1 eingeschaltet'); z.aktiv.add(i); },
    disableVertexAttribArray: (i) => { if (i < 0) throw new Error('Attribut −1 ausgeschaltet'); z.aktiv.delete(i); },
    vertexAttrib1f: (i, v) => { z.konstant[i] = v; },
    vertexAttribPointer: (i, n, typ, norm, schritt, ab) => { z.zeiger[i] = { n, typ, norm, schritt, ab, puffer: z.puffer }; },
    createBuffer: () => ({ daten: null }),
    bindBuffer: (t, b) => { z.puffer = b; },
    bufferData: (t, d) => { if (z.puffer) z.puffer.daten = d; },
    createTexture: () => ({ bild: null }),
    bindTexture: (t, x) => { z.textur = x; },
    texImage2D: (...a) => { z.tex.push(a); if (z.textur) z.textur.bild = a[a.length - 1]; },
    texParameteri: (t, p, v) => { z.texParameter[p] = v; },
    pixelStorei: (p, v) => { z.pixelStore[p] = v; },
    generateMipmap: () => { z.mipmaps++; },
    drawArrays: (art, erste, anzahl) => {
      const p = z.programm; const i = p ? p.attribs.indexOf('aAO') : -1;
      if (i < 0) return;
      const ao = z.aktiv.has(i) ? { ...z.zeiger[i] } : { konstant: z.konstant[i] };
      z.zuege.push({ ao, gebacken: z.uniform.uGebacken, schein: z.uniform.uSchein, erste, anzahl, textur: z.textur });
    },
  };
  const gl = new Proxy(roh, { get: (t, n) => (n in t ? t[n] : typeof n === 'string' && /^[A-Z][A-Z0-9_]*$/.test(n) ? n : () => null) });
  return { gl, z };
}

// Kasten, Dokument, Fenster; bilder: 'ok' (512 × 512), 'fehlt', 'klein' (falsche Maße)
function domAttrappe(gl, { bilder = 'ok' } = {}) {
  const rafs = [];
  const knoten = () => ({ kinder: [], firstChild: null, addEventListener() {}, removeEventListener() {}, setPointerCapture() {},
    insertBefore(k) { this.kinder.unshift(k); this.firstChild = this.kinder[0]; k.parentNode = this; return k; },
    appendChild(k) { this.kinder.push(k); this.firstChild = this.kinder[0]; k.parentNode = this; return k; },
    removeChild(k) { this.kinder = this.kinder.filter((x) => x !== k); this.firstChild = this.kinder[0] || null; k.parentNode = null; return k; } });
  const cv = { getContext: () => gl, addEventListener() {}, removeEventListener() {}, parentNode: null, width: 300, height: 150, style: {}, className: '' };
  class Bild {
    constructor() { this.naturalWidth = 0; this.naturalHeight = 0; this.onload = null; this.onerror = null; }
    set src(w) {
      this.weg = w;
      setImmediate(() => {
        if (bilder === 'fehlt') { if (this.onerror) this.onerror(); return; }
        const m = bilder === 'klein' ? 256 : 512; this.naturalWidth = m; this.naturalHeight = m;
        if (this.onload) this.onload();
      });
    }
  }
  const box = knoten(); const ebene = knoten();
  const doc = { createElement: (t) => (t === 'canvas' ? cv : knoten()), hidden: false };
  const win = { requestAnimationFrame(f) { rafs.push(f); return rafs.length; }, cancelAnimationFrame() {}, performance: { now: () => 0 }, devicePixelRatio: 1, Image: Bild };
  // ein Bild der Schleife zeichnen (die zuletzt angeforderten)
  const bild = () => { const f = rafs.splice(0).pop(); if (f) f(16); return !!f; };
  return { doc, win, box, ebene, cv, bild };
}

// fetch mit Antworten aus seite/bild; fehlend: Wege, die mit ok: false antworten
function fetchAttrappe(fehlend = []) {
  const geholt = [];
  const f = (weg) => {
    geholt.push(weg);
    const m = /^\/bild\/([a-z]+)\/([a-z.]+)$/.exec(weg);
    if (!m || fehlend.includes(weg)) return Promise.resolve({ ok: false });
    const d = fs.readFileSync(path.join(BILD, m[1], m[2]));
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(d.buffer.slice(d.byteOffset, d.byteOffset + d.length)) });
  };
  return { f, geholt };
}
const warte = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

// Eine 3D-Ansicht mit den Attrappen erzeugen und warten, bis das Modell (und ggf. die gebackenen Werte) da sind.
// extra: weitere Felder des Auftrags (szene, leuchtring, texte …); fehlend: Wege, die nicht geladen werden können.
async function ansicht(modul, extra, { fehlend = [], bilder = 'ok' } = {}) {
  const { gl, z } = glAttrappe();
  const dom = domAttrappe(gl, { bilder });
  const zaehler = { rueckfall: 0, weg: 0 };
  const vorher = globalThis.fetch;
  const fa = fetchAttrappe(fehlend);
  globalThis.fetch = fa.f;
  let w;
  try {
    w = modul.erzeuge({ doc: dom.doc, win: dom.win, box: dom.box, ebene: dom.ebene, stufe: () => 'ruhig', darf: () => true, massstab: () => 1,
      punkt: () => ({ x: 0, y: 0 }), lage: null, standbild: null, rueckfall: () => { zaehler.rueckfall++; }, rueckfallWeg: () => { zaehler.weg++; }, ...extra });
    await warte();
  } finally { globalThis.fetch = vorher; }
  return { w, z, dom, zaehler, geholt: fa.geholt };
}

// Gebackenes Licht einer Ansicht prüfen (je Fall eine frische Instanz des Moduls über ?fall=…):
//  - ohne ao.bin bzw. ohne Schattenbild: das 3D läuft wie bisher (uGebacken 0, Verdeckung überall 1, keine Textur), nie der Ring
//  - mit beiden: Verdeckung als UNSIGNED_BYTE normiert, ein Byte je Ecke, in derselben Reihenfolge wie die gezeichneten Ecken
//    (erwartet(ao) liefert die Puffer, die vorkommen dürfen); Schattenbild als LUMINANCE-Textur, linear, CLAMP, ohne Mipmaps
//  - Schein-Teilmengen ohne Verdeckung (überall 1)
async function pruefeGebacken({ datei, name, extra, mitSchatten, erwartet }) {
  const lade = (fall) => import(`${pathToFileURL(path.join(__dirname, '..', 'seite', datei)).href}?fall=${fall}`);
  const ao = new Uint8Array(fs.readFileSync(path.join(BILD, name, 'ao.bin')));
  const ohne = [['ohneAo', { fehlend: [`/bild/${name}/ao.bin`] }]];
  if (mitSchatten) ohne.push(['ohneBild', { bilder: 'fehlt' }], ['falschesBild', { bilder: 'klein' }]);
  for (const [fall, opt] of ohne) {
    const a = await ansicht(await lade(fall), extra, opt);
    assert.equal(a.w.aktiv, true, `${fall}: das 3D läuft`);
    assert.deepEqual(a.zaehler, { rueckfall: 1, weg: 1 }, `${fall}: Ring nur bis das Modell da ist`);
    assert.ok(a.dom.bild(), `${fall}: ein Bild angefordert`);
    assert.ok(a.z.zuege.length > 0, `${fall}: gezeichnet`);
    for (const zg of a.z.zuege) {
      assert.equal(zg.gebacken, 0, `${fall}: uGebacken 0`);
      assert.deepEqual(zg.ao, { konstant: 1 }, `${fall}: Verdeckung überall 1`);
    }
    assert.equal(a.z.tex.length, 0, `${fall}: keine Textur`);
    assert.ok(a.geholt.includes(`/bild/${name}/ao.bin`), `${fall}: ao.bin angefragt`);
    a.w.ende();
  }
  const a = await ansicht(await lade('mit'), extra);
  assert.equal(a.w.aktiv, true);
  assert.deepEqual(a.zaehler, { rueckfall: 1, weg: 1 });
  assert.ok(a.dom.bild());
  const haupt = a.z.zuege.filter((zg) => !(zg.schein > 0));
  const schein = a.z.zuege.filter((zg) => zg.schein > 0);
  assert.ok(haupt.length > 0);
  const moeglich = erwartet(ao);
  for (const zg of haupt) {
    assert.equal(zg.gebacken, 1, 'uGebacken 1');
    const { n, typ, norm, schritt, ab, puffer } = zg.ao;
    assert.deepEqual({ n, typ, norm, schritt, ab }, { n: 1, typ: 'UNSIGNED_BYTE', norm: true, schritt: 1, ab: 0 }, 'ein Byte je Ecke, normiert');
    assert.ok(puffer && puffer.daten && puffer.daten.length >= zg.erste + zg.anzahl, 'Puffer reicht für die gezeichneten Ecken');
    assert.ok(moeglich.some((e) => e.length === puffer.daten.length && Buffer.compare(Buffer.from(e), Buffer.from(puffer.daten)) === 0), 'Werte in der Reihenfolge der Ecken');
  }
  for (const zg of schein) assert.deepEqual(zg.ao, { konstant: 1 }, 'Schein ohne Verdeckung');
  if (mitSchatten) {
    assert.equal(a.z.tex.length, 1, 'eine Textur');
    assert.deepEqual(a.z.tex[0].slice(0, 5), ['TEXTURE_2D', 0, 'LUMINANCE', 'LUMINANCE', 'UNSIGNED_BYTE']);
    assert.equal(a.z.tex[0][5].naturalWidth, 512);
    assert.deepEqual(a.z.texParameter, { TEXTURE_MIN_FILTER: 'LINEAR', TEXTURE_MAG_FILTER: 'LINEAR', TEXTURE_WRAP_S: 'CLAMP_TO_EDGE', TEXTURE_WRAP_T: 'CLAMP_TO_EDGE' });
    assert.deepEqual(a.z.pixelStore, { UNPACK_FLIP_Y_WEBGL: false, UNPACK_PREMULTIPLY_ALPHA_WEBGL: false, UNPACK_COLORSPACE_CONVERSION_WEBGL: 'NONE' });
    assert.equal(a.z.mipmaps, 0, 'keine Mipmaps');
    for (const zg of haupt) assert.ok(zg.textur && zg.textur.bild, 'Schattenbild gebunden');
  } else assert.equal(a.z.tex.length, 0, 'ohne Schattenbild keine Textur');
  a.w.ende();
  assert.equal(a.z.frei, 1, 'Kontext frei');
}

// Daten des gebackenen Lichts einer Ansicht: ao.bin ein Byte je Ecke der modell.bin (Reihenfolge der Gruppen wie im Modell), große
// ebene Flächen (Stoff „boden“, „wand“) frei; Schattenbild 512 × 512, 8 Bit Graustufen; Lage im Code (S = SCHATTEN) gleich ao.json
// (test/vorlagen/<name>_ao.json, unverändert aus ao/paket/<name>/ao.json), die Fläche liegt in der Ebene und ganz im Bild.
function pruefeDaten({ name, M, S }) {
  const A = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${name}_ao.json`), 'utf8'));
  const bin = fs.readFileSync(path.join(BILD, name, 'modell.bin'));
  const ao = fs.readFileSync(path.join(BILD, name, 'ao.bin'));
  const ecken = bin.length / M.bytesJeEcke;
  assert.equal(ao.length, ecken, 'ein Byte je Ecke der modell.bin');
  assert.equal(A.ecken, ecken); assert.equal(A.name, name);
  assert.deepEqual(A.reihenfolge, Object.keys(M.ecken), 'Gruppen in der Reihenfolge des Modells');
  const flach = M.stoffe.map((s, i) => (s === 'boden' || s === 'wand' ? i : -1)).filter((i) => i >= 0);
  const lage = (i, k) => bin.readInt16LE(i * 10 + 2 * k) / 1000;
  const flaeche = [];
  for (let i = 0; i < ecken; i++) if (flach.includes(bin[i * 10 + 9])) { flaeche.push(i); assert.equal(ao[i], 255, `Ecke ${i} der großen Fläche frei`); }
  let frei = 0; for (const x of ao) if (x === 255) frei++;
  assert.ok(frei < ecken, 'nicht alles frei');
  const weg = path.join(BILD, name, 'schatten.png');
  if (!S) { assert.equal(A.schatten, null); assert.equal(fs.existsSync(weg), false, 'kein Schattenbild'); return; }
  assert.ok(flaeche.length > 0, 'große Fläche im Modell');
  assert.deepEqual(pngKopf(fs.readFileSync(weg)), { b: 512, h: 512, tiefe: 8, farbe: 0 });
  assert.equal(A.schatten.werte, 'linear (Raw)');
  assert.equal(S.ebene, A.schatten.ebene); assert.deepEqual([...S.mitte], A.schatten.mitte); assert.equal(S.groesse, A.schatten.groesse);
  // Achsen: Boden (Ebene z) u = x, v = y; Wand (Ebene y) u = x, v = z
  const [ku, kv, kn] = S.ebene === 'z' ? [0, 1, 2] : [0, 2, 1];
  const ebene = S.ebene === 'z' ? S.hoehe : S.tiefe;
  assert.equal(ebene, S.ebene === 'z' ? A.schatten.hoehe : A.schatten.tiefe);
  const nah = flaeche.filter((i) => Math.abs(lage(i, kn) - ebene) <= 0.0015);
  assert.ok(nah.length >= 3, 'die Vorderseite der Fläche liegt in der Ebene des Bildes');
  for (const i of flaeche) {
    assert.ok(Math.abs(lage(i, ku) - S.mitte[0]) <= S.groesse / 2 + 1e-3 && Math.abs(lage(i, kv) - S.mitte[1]) <= S.groesse / 2 + 1e-3, `Ecke ${i} im Bild`);
  }
}

module.exports = { pngKopf, glAttrappe, domAttrappe, fetchAttrappe, ansicht, warte, pruefeGebacken, pruefeDaten };
