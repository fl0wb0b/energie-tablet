'use strict';
// Übersicht als 3D-Bühne (Variante B): Rechenteil (Kamera, Strahl auf Ebene trifft die 2D-Lagen, Ringradius im Bild, Farben je
// Zustand, Perlen aus der Punktrechnung, Geometrie), Zusammenspiel mit stern.mjs über ein Wegwerf-DOM mit nachgebildetem WebGL
// (3D-Zustand des SVG, sparsames Zeichnen, Rückfall bei Verlust, Ruhen), Rückfall ohne WebGL, Auslieferung, Regeln im Quelltext.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const R = () => import('../seite/stern3dmodell.mjs');
const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
// Abstand eines Punkts von der Geraden a → b (Bildpunkte)
const abstandGerade = (p, a, b) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);

test('Kamera wie die Probe: 44° von senkrecht, 120 mm auf 36 mm bei 1280 px, Abstand 24; Strahl und Bild sind zueinander genau', async () => {
  const M = await R();
  assert.deepEqual({ ...M.KAMERA }, { neigung: 44, brennweite: 120, sensor: 36, abstand: 24 });
  nah(M.F_PX, 120 / 36 * 1280, 1e-9, 'Brennweite in Bildpunkten');
  nah(M.AUGE[1], -24 * Math.sin(44 * Math.PI / 180), 1e-12, 'Kamera y'); nah(M.AUGE[2], 24 * Math.cos(44 * Math.PI / 180), 1e-12, 'Kamera z');
  // Bildmitte liegt auf dem Ziel (Ursprung)
  const o = M.bild([0, 0, 0]); nah(o[0], 640, 1e-9, 'Hauptpunkt x'); nah(o[1], 400, 1e-9, 'Hauptpunkt y');
  // Strahl auf Ebene und zurück, an vielen Stellen und Höhen
  for (const [x, y] of [[0, 86], [384, 440], [760, 800], [123, 481], [700, 120]]) {
    for (const z of [0, 0.05, -0.1]) {
      const p = M.aufHoehe(x, y, z); nah(p[2], z, 1e-12, 'Höhe');
      const b = M.bild(p); nah(b[0], x, 1e-6, `x bei ${x},${y}`); nah(b[1], y, 1e-6, `y bei ${x},${y}`);
    }
  }
  // die Matrix der Zeichenfläche bildet wie bild() ab (Fläche x 0…760, y 86…800)
  const K = M.kamera(); const v = K.vp;
  for (const id of M.IDS) {
    const p = M.szene().knoten[id].ring.mitte;
    const x = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12]; const y = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]; const w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15];
    const b = M.bild(p);
    nah(M.FLAECHE.x + (x / w * 0.5 + 0.5) * M.FLAECHE.b, b[0], 1e-3, `${id} x`); nah(M.FLAECHE.y + (0.5 - y / w * 0.5) * M.FLAECHE.h, b[1], 1e-3, `${id} y`);
  }
  assert.deepEqual({ ...M.FLAECHE }, { x: 0, y: 86, b: 760, h: 714 }, 'unter dem Kopf, vor der rechten Spalte');
});

test('Lage: Ringe, Speichenenden und Nabe liegen im Bild auf den 2D-Lagen (± 0,5 px); Ringradius im Bild 54 px', async () => {
  const M = await R();
  const { ORT } = await import('../seite/stern.mjs');
  assert.deepEqual({ x: M.STERN.M.x, y: M.STERN.M.y, R: M.STERN.R, r: M.STERN.r }, { x: ORT.M.x, y: ORT.M.y, R: ORT.R, r: ORT.r });
  const S = M.szene();
  for (const id of M.IDS) {
    const k = S.knoten[id];
    // Mitte des Bands = Mitte des 2D-Rings
    const b = M.bild(k.ring.mitte); nah(b[0], k.x, 0.5, `${id} Ring x`); nah(b[1], k.y, 0.5, `${id} Ring y`);
    // Halbmesser waagrecht im Bild: Ring r 54 px, Band 0,9 r, Metall außen 1,02 r
    const rand = (f, z = k.ring.mitte[2]) => M.bild([k.ring.mitte[0] + f * k.ring.rr, k.ring.mitte[1], z])[0] - b[0];
    nah(rand(1), 54, 0.5, `${id} Ringradius`); nah(rand(M.MASS.metallR), 48.6, 0.5, `${id} Band`);
    nah(rand(M.MASS.metallR + M.MASS.metallQ, k.ring.mitte[2] - (M.MASS.bandZ - 1) * M.MASS.metallQ * k.ring.rr), 55.1, 0.6, `${id} Metall außen`);
    // Speiche: Nabenende auf M, Ringende auf der 2D-Speiche zwischen Ringmitte und Beginn der 2D-Speiche, ganzes Rohr auf der Linie
    const e = M.bild(k.speiche.bis); nah(e[0], M.STERN.M.x, 0.5, `${id} Speiche Nabe x`); nah(e[1], M.STERN.M.y, 0.5, `${id} Speiche Nabe y`);
    const a = M.bild(k.speiche.von);
    assert.ok(abstandGerade(a, [k.x, k.y], [M.STERN.M.x, M.STERN.M.y]) < 0.5, `${id} Ringende auf der Linie`);
    const ab = Math.hypot(a[0] - k.x, a[1] - k.y);
    assert.ok(ab > 30 && ab <= M.STERN.r + 3 + 0.5, `${id} Ringende am Ring (${ab.toFixed(1)} px von der Mitte)`);
    for (const u of [0.25, 0.5, 0.75]) {
      const q = M.bild([k.speiche.von[0] + (k.speiche.bis[0] - k.speiche.von[0]) * u, k.speiche.von[1] + (k.speiche.bis[1] - k.speiche.von[1]) * u, k.speiche.z]);
      assert.ok(abstandGerade(q, [k.x, k.y], [M.STERN.M.x, M.STERN.M.y]) < 0.5, `${id} Speiche bei ${u}`);
    }
    // Lage wie stern.mjs (Beginn der Speiche r + 3, Länge R − r − 3)
    nah(k.a.x, k.x + k.dx * (ORT.r + 3), 1e-9, `${id} a.x`); nah(k.len, ORT.R - ORT.r - 3, 1e-9, `${id} Länge`);
  }
  const n = M.bild(S.nabe.mitte); nah(n[0], 384, 0.5, 'Nabe x'); nah(n[1], 440, 0.5, 'Nabe y');
  nah(S.nabe.r / M.S0, 10, 1e-9, 'Nabe 10 px'); nah(S.boden.r / (M.STERN.R * M.S0), 2.2, 1e-9, 'Boden 2,2 R');
  assert.deepEqual(S.boden.aus.map((x) => +(x / (M.STERN.R * M.S0)).toFixed(6)), [1.25, 1.75]);
  // Mitte des Ausblendens wie im Probebild (links der Nabe); im Bild etwa bei (123 | 481)
  const l = M.bild(M.BODEN_LICHT); nah(l[0], 123.3, 1, 'Boden hell x'); nah(l[1], 480.7, 1, 'Boden hell y');
});

test('Lage stimmt mit der gezeichneten 2D-Übersicht überein (Ringmitten aus stern.mjs)', async () => {
  const M = await R();
  const dom = wegwerfDom({ mitWebgl: false });
  dom.installieren();
  const stern = await import('../seite/stern.mjs');
  stern.aufbau(dom.svg);
  const T = stern.teile();
  for (const id of M.IDS) { const k = M.knoten2d(id); nah(T.knoten[id].x, k.x, 1e-9, `${id} x`); nah(T.knoten[id].y, k.y, 1e-9, `${id} y`); }
});

test('Farben je Zustand: gibt grün, nimmt orange (beide leuchten), ruht und fehlt grau ohne Leuchten; Band atmet 0,85 … 1,15', async () => {
  const M = await R();
  const { FARBE } = await import('../seite/modell.mjs');
  assert.deepEqual(M.farbe('gibt'), { hex: FARBE.gibt, lin: M.linear(FARBE.gibt), leuchtet: true });
  assert.deepEqual(M.farbe('nimmt'), { hex: FARBE.nimmt, lin: M.linear(FARBE.nimmt), leuchtet: true });
  for (const z of ['ruht', 'fehlt', 'quatsch', undefined]) { const f = M.farbe(z); assert.equal(f.leuchtet, false, String(z)); assert.equal(f.hex, '#4a4a4a', String(z)); }
  assert.equal(FARBE.gibt, '#69c350'); assert.equal(FARBE.nimmt, '#f5a93b');
  nah(M.linear('#ffffff')[0], 1, 1e-12, 'weiß'); nah(M.linear('#000000')[2], 0, 1e-12, 'schwarz'); nah(M.linear('#808080')[1], (128 / 255) ** 2.2, 1e-12, 'grau');
  const B = await import('../seite/bewegung.mjs');
  nah(M.bandStaerke(5), 0.85, 1e-12, 'schmal'); nah(M.bandStaerke(6.6), 1.15, 1e-12, 'breit'); nah(M.bandStaerke(5.8), 1.0, 1e-12, 'ruhig');
  for (let T = 0; T < 3; T += 0.37) { const s = M.bandStaerke(B.atmen(T, 2)); assert.ok(s >= 0.85 && s <= 1.15); }
});

test('Perlen genau aus der Punktrechnung: Ort auf der 2D-Speiche, Halbmesser und Deckkraft wie der 2D-Punkt, 3D-Ort per Strahl', async () => {
  const M = await R(); const B = await import('../seite/bewegung.mjs');
  const k = M.knoten2d('wall');
  let z = null;
  for (const T of [7200, 7200.016, 7200.5, 7203.1]) {
    z = B.schritt(z, { T, w: 2300, richtung: -1 });
    const pt = B.punkteAus(z, 2300, k.len);
    const q = M.perlen(k, pt);
    const sichtbar = pt.filter((p) => p.deckkraft > 0);
    assert.equal(q.length, sichtbar.length, 'gleiche Zahl');
    q.forEach((p, i) => {
      const s = sichtbar[i];
      nah(p.x, k.a.x + k.dx * (s.s + 4), 1e-9, 'x'); nah(p.y, k.a.y + k.dy * (s.s + 4), 1e-9, 'y');
      assert.equal(p.r, s.radius); assert.equal(p.deckkraft, s.deckkraft);
      const b = M.bild(p.p); nah(b[0], p.x, 0.5, 'Bild x'); nah(b[1], p.y, 0.5, 'Bild y');
      nah(p.rWelt / M.massstab(p.p), s.radius, 1e-9, 'Halbmesser im Bild');
      nah(p.p[2], M.MASS.speicheZ * M.S0, 1e-12, 'Höhe der Speichenachse');
    });
  }
  // Stufe „aus“: ruhende Punkte gleichmäßig verteilt; ohne Punkte keine Perlen
  const still = M.perlen(k, B.punkteStill(2300, k.len, 1));
  assert.equal(still.length, B.punkteStill(2300, k.len, 1).length);
  assert.deepEqual(M.perlen(k, []), []); assert.deepEqual(M.perlen(k, null), []);
});

test('Geometrie: Torus, Rohr, Kugel, Scheibe, Schein als Zahlenfelder (Lage + Normale, Uint16-Indizes)', async () => {
  const M = await R();
  const pruefe = (g, was, test) => {
    assert.ok(g.ecken instanceof Float32Array && g.indizes instanceof Uint16Array, was);
    const n = g.ecken.length / 6; assert.equal(g.ecken.length % 6, 0, was); assert.equal(g.indizes.length % 3, 0, was);
    assert.ok(n < 65536, was);
    for (const i of g.indizes) assert.ok(i < n, `${was}: Index ${i}`);
    for (let i = 0; i < n; i++) test(g.ecken.subarray(i * 6, i * 6 + 3), g.ecken.subarray(i * 6 + 3, i * 6 + 6));
  };
  pruefe(M.torus(0.9, 0.12, 96, 16), 'Torus', (p, nn) => {
    nah(Math.hypot(...nn), 1, 1e-6, 'Normale');
    const rq = Math.hypot(p[0], p[1]); nah(Math.hypot(rq - 0.9, p[2]), 0.12, 1e-6, 'auf dem Torus');
  });
  pruefe(M.rohr(12), 'Rohr', (p, nn) => { nah(Math.hypot(p[1], p[2]), 1, 1e-6, 'Halbmesser'); assert.ok(p[0] >= 0 && p[0] <= 1); assert.equal(nn[0], 0); });
  pruefe(M.kugel(24, 12), 'Kugel', (p) => nah(Math.hypot(...p), 1, 1e-6, 'Kugel'));
  pruefe(M.scheibe(64), 'Scheibe', (p) => { assert.ok(Math.hypot(p[0], p[1]) <= 1 + 1e-6 && p[2] >= 0 && p[2] <= 1); });
  pruefe(M.scheinRing(0.42), 'Schein', (p, nn) => { nah(Math.hypot(p[0], p[1]), 1 + nn[0] * 0.42, 1e-6, 'quer'); });
  assert.equal(M.torus(0.9, 0.12, 96, 16).indizes.length, 96 * 16 * 6);
  // Teile: Metallring liegt auf dem Boden, Band in der Höhe seiner Mitte, Scheibe auf dem Boden; Aufbau wächst um die Bandmitte
  const k = M.szene().knoten.pv;
  const Mx = M.ringMatrizen(k.ring, 1);
  nah(Mx.metall[14], M.MASS.metallQ * k.ring.rr, 1e-6, 'Metallring auf dem Boden'); nah(Mx.band[14], k.ring.mitte[2], 1e-6, 'Band');
  nah(Mx.innen[14], 0, 1e-9, 'Scheibe'); nah(Mx.metall[0], k.ring.rr, 1e-6, 'Maßstab');
  nah(M.ringMatrizen(k.ring, 0).band[0], 0.86 * k.ring.rr, 1e-6, 'Aufbau 0,86'); assert.deepEqual([...M.ringMatrizen(k.ring, 0).band.slice(12, 15)], [...Mx.band.slice(12, 15)]);
  nah(M.speicheMatrix(k.speiche, 0.5)[0] / Math.cos(k.speiche.winkel), k.speiche.laenge / 2, 1e-6, 'Speiche wächst');
});

test('Zeichenfläche: Gerätepixel, höchstens Faktor 2', async () => {
  const { pufferMass } = await R();
  assert.deepEqual(pufferMass(1, 1), { b: 760, h: 714, f: 1 });
  assert.deepEqual(pufferMass(1, 1.5), { b: 1140, h: 1071, f: 1.5 });
  assert.deepEqual(pufferMass(1, 3), { b: 1520, h: 1428, f: 2 });
  assert.deepEqual(pufferMass(0.6, 1), { b: 456, h: 428, f: 0.6 });
  assert.deepEqual(pufferMass(2, 2), { b: 1520, h: 1428, f: 2 });
  assert.deepEqual(pufferMass(NaN, undefined), { b: 760, h: 714, f: 1 });
});

// ---------- Wegwerf-DOM mit nachgebildetem WebGL (zählt Zeichnen, Behalten, Freigeben)
class El {
  constructor(name) {
    this.name = name; this.attr = {}; this.kinder = []; this.hoerer = {}; this.style = {}; this.textContent = ''; this.parentNode = null;
    const klassen = new Set(); this.klassen = klassen;
    this.classList = { toggle: (c, an) => { if (an) klassen.add(c); else klassen.delete(c); }, contains: (c) => klassen.has(c) };
  }
  get firstChild() { return this.kinder[0] || null; }
  removeChild(k) { this.kinder = this.kinder.filter((x) => x !== k); k.parentNode = null; return k; }
  appendChild(k) { this.kinder.push(k); k.parentNode = this; return k; }
  insertBefore(k, ref) { const i = this.kinder.indexOf(ref); if (i < 0) this.kinder.push(k); else this.kinder.splice(i, 0, k); k.parentNode = this; return k; }
  setAttribute(n, v) { this.attr[n] = String(v); }
  getAttribute(n) { return n in this.attr ? this.attr[n] : null; }
  removeAttribute(n) { delete this.attr[n]; }
  addEventListener(t, f) { (this.hoerer[t] = this.hoerer[t] || []).push(f); }
  removeEventListener(t, f) { this.hoerer[t] = (this.hoerer[t] || []).filter((x) => x !== f); }
  getComputedTextLength() { return 0; }
  getBBox() { throw new Error('keine Messung'); }
  getBoundingClientRect() { return { width: 1280, height: 800 }; }
}
function wegwerfDom({ mitWebgl = true, getContext = null } = {}) {
  const z = { zeichnungen: 0, behalten: 0, frei: 0, verloren: false, flaechen: [], puffer: [] };
  const gl = new Proxy({
    isContextLost: () => z.verloren,
    getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext() { z.frei++; } } : null),
    getShaderParameter: () => true,
    getProgramParameter: (p, n) => (n === 'ACTIVE_UNIFORMS' ? 0 : true),
    getAttribLocation: () => 0,
    drawElements: () => { z.zeichnungen++; },
    drawArrays: () => { z.zeichnungen++; },
    copyTexImage2D: () => { z.behalten++; },
    bufferSubData: (t, o, d) => { z.puffer.push(Float32Array.from(d)); },
    getError: () => (z.kopierFehler ? 'INVALID_OPERATION' : 'NO_ERROR'),
  }, { get: (t, n) => (n in t ? t[n] : typeof n === 'string' && /^[A-Z][A-Z0-9_]*$/.test(n) ? n : () => ({})) });
  const svg = new El('svg'); const huelle = new El('div'); const buehne = new El('div');
  huelle.appendChild(svg);
  const flaeche = () => {
    const c = new El('canvas');
    c.width = 300; c.height = 150;
    c.getContext = getContext || ((t) => (mitWebgl && t === 'webgl' ? gl : null));
    z.flaechen.push(c);
    return c;
  };
  return {
    z, svg, huelle,
    installieren() {
      globalThis.document = { getElementById: (id) => (id === 'uebersicht' ? huelle : id === 'buehne' ? buehne : null), createElementNS: (ns, n) => new El(n),
        createElement: (n) => (n === 'canvas' ? flaeche() : new El(n)) };
      globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
      globalThis.location = { search: '', hash: '' };
    },
  };
}
const kreise = (svg) => svg.kinder.filter((e) => e.name === 'g').flatMap((g) => g.kinder.filter((e) => e.name === 'circle' && e.attr.r === '54'));
// Gruppe der Speichen (sechs Linien mit Strich 3) und der Punkte (72 Kreise mit r 5)
const speichenG = (svg) => svg.kinder.find((e) => e.name === 'g' && e.kinder.length === 6 && e.kinder.every((k) => k.name === 'line' && k.attr['stroke-width'] === '3'));
const punkteG = (svg) => svg.kinder.find((e) => e.name === 'g' && e.kinder.length === 72 && e.kinder.every((k) => k.name === 'circle'));

test('stern.mjs mit 3D-Bühne: im SVG nur Ring-Kreis, Speichen, Punkte und Nabe verborgen; gezeichnet nur bei Änderung', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const dom = wegwerfDom();
  dom.installieren();
  const stern = await import('../seite/stern.mjs');
  stern.aufbau(dom.svg);
  stern.zeichne(baue(vorlage('stand_tag')));
  const { svg, huelle, z } = dom;
  assert.ok(huelle.classList.contains('mit3d'), 'Hülle im 3D-Zustand');
  assert.equal(huelle.kinder[0].name, 'canvas', 'Fläche unter dem SVG');
  assert.equal(huelle.kinder[0].style.pointerEvents, 'none');
  const ringe = kreise(svg); assert.equal(ringe.length, 6);
  assert.ok(ringe.every((k) => k.attr.visibility === 'hidden'), 'Ring-Kreis verborgen');
  const speichen = speichenG(svg); const punkte = punkteG(svg);
  assert.ok(speichen && punkte);
  assert.equal(speichen.attr.display, 'none'); assert.equal(punkte.attr.display, 'none');
  const nabe = svg.kinder.find((e) => e.name === 'circle' && e.attr.r === '9' && e.attr.cx === '384');
  assert.equal(nabe.attr.display, 'none');
  // Symbole und Texte bleiben sichtbar
  const symbole = svg.kinder.filter((e) => e.name === 'g' && e.kinder.some((k) => k.attr.r === '54')).map((g) => g.kinder[1]);
  assert.ok(symbole.every((s) => s && s.attr.visibility === undefined && s.attr.display === undefined));
  assert.equal(z.behalten, 1, 'seltene Teile einmal gezeichnet und behalten');
  // ruhig ohne Änderung: nichts; neue Zeit mit laufenden Perlen (voll): nur Takt-Teile, das behaltene Bild bleibt
  const n0 = z.zeichnungen;
  stern.bewege(99, 'aus'); assert.equal(z.zeichnungen, n0, 'nichts geändert, nichts gezeichnet');
  stern.bewege(10, 'voll'); stern.bewege(10.016, 'voll'); stern.bewege(10.032, 'voll');
  assert.ok(z.zeichnungen > n0, 'voll: jedes Bild');
  assert.equal(z.behalten, 1, 'Boden, Ringe, Speichen nicht neu');
  // Aufbau beim Laden (voll, T klein): die seltenen Teile wachsen mit, also neu
  stern.bewege(0.3, 'voll'); assert.equal(z.behalten, 2);
  // verborgener Ring (Detailansicht öffnet): sofort ohne diesen Ring
  stern.bewege(10, 'voll'); const b = z.behalten;
  ringe[0].style.visibility = 'hidden'; stern.bewege(10, 'voll'); assert.equal(z.behalten, b + 1, 'Ring verborgen → neu');
  // nach dem Schließen weich wieder da (0,2 s, solange Bilder laufen): neu, bis er ganz da ist, dann nicht mehr
  ringe[0].style.visibility = ''; stern.bewege(10, 'voll'); assert.equal(z.behalten, b + 1, 'noch nicht eingeblendet');
  stern.bewege(10.1, 'voll'); assert.equal(z.behalten, b + 2, 'halb');
  stern.bewege(10.2, 'voll'); assert.equal(z.behalten, b + 3, 'ganz');
  stern.bewege(10.3, 'voll'); assert.equal(z.behalten, b + 3, 'fertig, nichts Seltenes mehr neu');
  // Stufe „aus“ (keine Bilderschleife): sofort wieder da
  ringe[1].style.visibility = 'hidden'; stern.bewege(20, 'aus'); const c = z.behalten;
  ringe[1].style.visibility = ''; stern.bewege(20, 'aus'); assert.equal(z.behalten, c + 1);
  stern.bewege(20, 'aus'); assert.equal(z.behalten, c + 1, 'sofort ganz da');
  // 2D-Punkte werden im 3D-Zustand nicht angefasst
  assert.ok(punkte.kinder.every((c) => c.attr.transform === undefined), 'keine 2D-Punkte');
  // Kopieren misslingt (Treiber): dann alles je Bild, nie ein leeres behaltenes Bild
  {
    const d2 = wegwerfDom(); d2.z.kopierFehler = true; d2.installieren();
    stern.aufbau(d2.svg); stern.zeichne(baue(vorlage('stand_tag')));
    const s0 = d2.z.zeichnungen; stern.bewege(10, 'voll'); const je = d2.z.zeichnungen - s0;
    stern.bewege(10.016, 'voll'); assert.equal(d2.z.zeichnungen - s0 - je, je, 'jedes Bild ganz');
    assert.ok(je > 20, `${je} Aufrufe je Bild`);
  }
});

test('Perlen der Bühne liegen genau auf den 2D-Punkten (gleiche Zeit, gleicher Verlauf); Nabe auf M', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const M = await R();
  const stern = await import('../seite/stern.mjs');
  const lauf = (dom) => { dom.installieren(); stern.aufbau(dom.svg); stern.zeichne(baue(vorlage('stand_laden'))); for (const T of [10, 10.016, 10.4, 11.3]) stern.bewege(T, 'voll'); };
  // 2D: Orte aus den Punkten
  const d2 = wegwerfDom({ mitWebgl: false }); lauf(d2);
  assert.ok(!d2.huelle.classList.contains('mit3d'));
  const punkte = punkteG(d2.svg).kinder
    .filter((c) => Number(c.attr.opacity) > 0)
    .map((c) => { const m = /translate\(([-0-9.]+) ([-0-9.]+)\) scale\(([0-9.]+)\)/.exec(c.attr.transform); return { x: +m[1], y: +m[2], r: +m[3] * 5, a: +c.attr.opacity }; });
  assert.ok(punkte.length >= 10, `${punkte.length} Punkte`);
  // 3D: letzte Füllung des Perlenpuffers (je Perle sechs Ecken zu neun Zahlen: Lage, Viereck, Farbe, Deckkraft, Halbmesser)
  const d3 = wegwerfDom(); lauf(d3);
  const p = d3.z.puffer[d3.z.puffer.length - 1];
  const viereck = []; for (let i = 0; i < p.length; i += 54) viereck.push(p.subarray(i, i + 54));
  const perlen = viereck.map((v) => {
    const x = (v[0] + v[9 * 2]) / 2; const y = (v[1] + v[9 * 2 + 1]) / 2;
    return { x: (x + 1) / 2 * M.FLAECHE.b + M.FLAECHE.x, y: (1 - y) / 2 * M.FLAECHE.h + M.FLAECHE.y, g: v[2 * 9 + 2], a: v[7], r: v[8] };
  });
  const nabe = perlen.pop();
  nah(nabe.x, 384, 1e-3, 'Nabe x'); nah(nabe.y, 440, 1e-3, 'Nabe y');
  assert.equal(perlen.length, punkte.length, 'gleiche Zahl');
  for (const q of punkte) {
    const t = perlen.find((x) => Math.hypot(x.x - q.x, x.y - q.y) < 0.02);
    assert.ok(t, `Perle bei ${q.x},${q.y}`);
    nah(t.r, q.r, 0.01, 'Halbmesser'); nah(t.a, q.a, 0.006, 'Deckkraft');
  }
});

test('Rückfall: Kontext verloren → sofort die 2D-Übersicht; neuer Versuch erst nach dem Aufwachen; nach drei Verlusten bleibt es 2D', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const dom = wegwerfDom();
  dom.installieren();
  const stern = await import('../seite/stern.mjs');
  stern.aufbau(dom.svg);
  stern.zeichne(baue(vorlage('stand_tag')));
  const { svg, huelle, z } = dom;
  assert.ok(huelle.classList.contains('mit3d'));
  const zwei = () => !huelle.classList.contains('mit3d') && kreise(svg).every((k) => k.attr.visibility === undefined)
    && [speichenG(svg), punkteG(svg)].every((g) => g.attr.display === undefined);
  z.verloren = true;
  stern.bewege(10, 'voll');
  assert.ok(zwei(), '2D sichtbar');
  assert.ok(punkteG(svg).kinder.some((c) => c.attr.transform), '2D-Punkte laufen');
  assert.equal(huelle.kinder.filter((e) => e.name === 'canvas').length, 0, 'Fläche weg');
  z.verloren = false;
  stern.bewege(10.1, 'voll'); assert.ok(zwei(), 'kein neuer Versuch vor dem Aufwachen');
  stern.ruhe3d(true); stern.ruhe3d(false); stern.bewege(10.2, 'voll');
  assert.ok(huelle.classList.contains('mit3d'), 'nach dem Aufwachen wieder 3D');
  for (let i = 0; i < 2; i++) { z.verloren = true; stern.bewege(11 + i, 'voll'); z.verloren = false; stern.ruhe3d(true); stern.ruhe3d(false); stern.bewege(11.5 + i, 'voll'); }
  assert.ok(zwei(), 'nach drei Verlusten bleibt es 2D');
});

test('Ruhen: Bühne ganz frei (Kontext, Fläche); Aufwachen baut beim nächsten Bild neu auf', async () => {
  const { baue } = await import('../seite/modell.mjs');
  const dom = wegwerfDom();
  dom.installieren();
  const stern = await import('../seite/stern.mjs');
  stern.aufbau(dom.svg);
  stern.zeichne(baue(vorlage('stand_tag')));
  const { huelle, z } = dom;
  const f0 = z.flaechen.length; const frei0 = z.frei;
  stern.ruhe3d(true);
  assert.equal(z.frei, frei0 + 1, 'Kontext freigegeben');
  assert.equal(huelle.kinder.filter((e) => e.name === 'canvas').length, 0);
  assert.equal(z.flaechen[f0 - 1].width, 1, 'Puffer frei');
  const n = z.zeichnungen;
  stern.bewege(5, 'voll'); assert.equal(z.zeichnungen, n, 'ruht: nichts gezeichnet, nichts aufgebaut'); assert.equal(z.flaechen.length, f0);
  stern.ruhe3d(false);
  stern.bewege(99, 'aus');
  assert.equal(z.flaechen.length, f0 + 1, 'neu aufgebaut'); assert.ok(z.zeichnungen > n);
  assert.ok(huelle.classList.contains('mit3d'));
});

test('Rückfall ohne WebGL: erzeuge() gibt null zurück, die Übersicht bleibt genau 2D', async () => {
  const D3 = await import('../seite/stern3d.mjs');
  const huelle = new El('div');
  const auftrag = (cv) => ({ doc: { createElement: () => cv }, win: null, huelle, buehne: null, standbild: false, rueckfall() { throw new Error('nicht erwartet'); } });
  for (const cv of [{}, { getContext: () => null }, { getContext: () => { throw new Error('nein'); } }, null]) assert.equal(D3.erzeuge(auftrag(cv)), null);
  assert.equal(D3.erzeuge({ doc: {}, win: null, huelle }), null, 'ohne createElement');
  assert.equal(huelle.kinder.length, 0);
  // Übersicht: ohne WebGL kein 3D-Zustand, Ring, Speichen, Punkte und Nabe wie bisher
  const { baue } = await import('../seite/modell.mjs');
  for (const opt of [{ mitWebgl: false }, { getContext: () => { throw new Error('kaputt'); } }]) {
    const dom = wegwerfDom(opt);
    dom.installieren();
    const stern = await import('../seite/stern.mjs');
    stern.aufbau(dom.svg);
    stern.zeichne(baue(vorlage('stand_tag')));
    stern.bewege(10, 'voll');
    assert.ok(!dom.huelle.classList.contains('mit3d'));
    assert.equal(dom.huelle.kinder.length, 1, 'nur das SVG');
    assert.ok(kreise(dom.svg).every((k) => k.attr.visibility === undefined && k.attr.stroke));
    assert.ok(punkteG(dom.svg).kinder.some((c) => c.attr.transform));
  }
  // ohne Hülle (alte Seite, Wegwerf-DOM ohne #uebersicht) ebenso
  globalThis.document = { getElementById: () => null, createElementNS: (ns, n) => new El(n) };
  const stern = await import('../seite/stern.mjs');
  const svg = new El('svg'); stern.aufbau(svg); stern.zeichne(baue(vorlage('stand_tag')));
  assert.ok(kreise(svg).every((k) => k.attr.visibility === undefined));
});

test('Auslieferung: /stern3d.mjs und /stern3dmodell.mjs als JavaScript, Ähnliches nicht', async () => {
  const server = require('../src/server.js');
  const s = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({}), tick: () => Date.now(), seitenOrdner: path.join(__dirname, '..', 'seite') });
  const get = (weg) => new Promise((ok, nein) => {
    http.get({ host: '127.0.0.1', port: s.port, path: weg, agent: false }, (res) => { const t = []; res.on('data', (d) => t.push(d)); res.on('end', () => ok({ status: res.statusCode, kopf: res.headers, text: Buffer.concat(t).toString('utf8') })); }).on('error', nein);
  });
  try {
    for (const n of ['stern3d.mjs', 'stern3dmodell.mjs']) {
      const r = await get(`/${n}`);
      assert.equal(r.status, 200, n);
      assert.equal(r.kopf['content-type'], 'text/javascript; charset=utf-8');
      assert.equal(r.text, lies(n));
    }
    for (const p of ['/stern3dprobe.mjs', '/STERN3D.mjs', '/stern3d.mjs/x', '/bild/stern3d.mjs', '/stern3d', '/stern3dmodell.js']) assert.equal((await get(p)).status, 404, p);
    const h = await get('/');
    assert.match(lies('index.html'), /<div id="uebersicht"><svg id="bild" viewBox="0 0 1280 800" aria-label="Energie"><\/svg><\/div>/);
    assert.equal(h.status, 200);
  } finally { await s.stopp(); }
});

test('Quelltext: WebGL von Hand; keine eigene Bildschleife (gezeichnet aus bewege()); Standbild-Kopie nur im Standbild; Hülle für Öffnen und Schließen', () => {
  const w = ohneKommentare(lies('stern3d.mjs'));
  const r = ohneKommentare(lies('stern3dmodell.mjs'));
  const s = ohneKommentare(lies('stern.mjs'));
  assert.deepEqual([...w.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./stern3dmodell.mjs', './wp3d.mjs']);
  assert.deepEqual([...r.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((m) => m[1]), ['./wp3dmodell.mjs', './modell.mjs']);
  assert.doesNotMatch(r, /\b(document|window|requestAnimationFrame|setTimeout|setInterval|fetch|location)\b/);
  // keine eigene Bildschleife, keine Zeitgeber: gezeichnet wird nur, wenn stern.mjs es aus bewege() verlangt
  for (const verboten of [/requestAnimationFrame/, /setInterval/, /setTimeout/, /innerHTML/, /eval\(/, /new Function/, /['"]filter['"]|style\.filter/, /toDataURL|data:/]) assert.doesNotMatch(w, verboten);
  assert.match(w, /preserveDrawingBuffer: !!a\.standbild/);
  assert.equal((w.match(/getContext\('2d'\)/g) || []).length, 1);
  assert.match(w, /if \(a\.standbild\) kopiere2d\(\);/);
  assert.match(w, /addEventListener\('webglcontextlost', verloren\)/);
  assert.match(w, /pointerEvents: 'none'/);
  // Shader in highp, kein mediump; Glanzlichter über exp() des Abstands
  assert.doesNotMatch(w, /mediump/);
  assert.equal((w.match(/precision highp float;/g) || []).length, 4);
  assert.equal((w.match(/exp\(-gz \* \(1\.0 - max\(dot\(N, H\), 0\.0\)\)\)/g) || []).length, 2);
  // seltene Teile behalten, je Takt nur Band, Schein, Perlen, Nabe
  assert.match(w, /if \(s !== letzterS \|\| !behalten\) \{ zeichneStatisch\(z\); behalte\(\); letzterS = s; \} else zeigeBehalten\(\);/);
  assert.match(w, /if \(!geprueft\) \{ geprueft = true; if \(gl\.getError\(\) !== gl\.NO_ERROR\) behalten = false; \}/);
  assert.match(w, /if \(s === letzterS && !d\) return true;/);
  // stern.mjs: Bühne nur aus bewege(), am Ende; Rückfall und Ruhen
  assert.equal((s.match(/S\.d3\.zeichne\(/g) || []).length, 1);
  const bewege = s.slice(s.indexOf('export function bewege('), s.indexOf('function zeige3d('));
  assert.match(bewege, /if \(d3 && S\.d3 && !S\.d3\.zeichne\(d3\)\) verlust3d\(\);\s*\}\s*$/);
  assert.match(bewege, /if \(!S\.mit3d\) \{\s*k\.p\.forEach/);
  // daten.mjs: Ruhen gibt frei, Aufwachen baut neu (beide geschützt)
  const d = ohneKommentare(lies('daten.mjs'));
  assert.match(d, /function ruhen\(\) \{\s*ruht = true;\s*detailZu\(\);\s*try \{ ruhe3d\(true\); \} catch \(e\) \{ melde\(e\); \}/);
  assert.match(d, /ruht = false;\s*try \{ ruhe3d\(false\); \} catch \(e\) \{ melde\(e\); \}/);
  // detail.mjs bewegt beim Öffnen und Schließen die Hülle (SVG und Fläche zusammen); CSS: SVG ohne Grund im 3D-Zustand
  assert.match(ohneKommentare(lies('detail.mjs')), /const uebersicht = document\.getElementById\('uebersicht'\) \|\| document\.getElementById\('bild'\);/);
  const css = ohneKommentare(lies('stil.css'));
  assert.match(css, /#uebersicht \{ position: absolute; left: 0; top: 0; width: 1280px; height: 800px; \}/);
  assert.match(css, /#uebersicht\.mit3d #bild \{ background: transparent; \}/);
  // FESTE im Dienst
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8'), /'stern3d\.mjs', 'stern3dmodell\.mjs'\]\);/);
});
