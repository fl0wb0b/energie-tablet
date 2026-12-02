'use strict';
// Hausansicht der Übersicht (seite/hausmodell.mjs, seite/hausansicht.mjs, Einbindung in seite/stern.mjs und seite/detail.mjs):
// Rechenteil (Zustand und Richtung je Ding aus dem Modell der Übersicht, Perlen nur auf sichtbaren Stücken, Tag/Nacht,
// Speichersegmente, Lüfter, Tippflächen, gemerkte Stellung), Szene und Bilder im Repo und ihre Auslieferung, Zusammenspiel mit
// stern.mjs über ein Wegwerf-DOM mit nachgebildetem WebGL und XMLHttpRequest (Grundstellung Haus, gemerkte Stellung, ohne
// localStorage, Umschalten, 3D-Bühne nur im Stern, Tippflächen → richtige Ansicht, Rückfall ohne Szene oder Grundbild, Stufen) und
// Regeln im Quelltext (keine Animationen, also nichts, was über „fill“ hängen bleibt; keine eigene Bildschleife).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const SEITE = path.join(__dirname, '..', 'seite');
const ORDNER = path.join(SEITE, 'bild', 'hausansicht');
const H = () => import('../seite/hausmodell.mjs');
const lies = (n) => fs.readFileSync(path.join(SEITE, n), 'utf8');
const vorlage = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', `${n}.json`), 'utf8'));
const szeneText = () => fs.readFileSync(path.join(ORDNER, 'szene.json'), 'utf8');
const szene = () => JSON.parse(szeneText());
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b} (±${tol})`);
// Maße eines WebP mit VP8X-Kopf (Leinwand: Breite − 1 und Höhe − 1 als 24 Bit)
function webpMass(puffer) {
  assert.equal(puffer.subarray(0, 4).toString('latin1'), 'RIFF');
  assert.equal(puffer.subarray(8, 12).toString('latin1'), 'WEBP');
  assert.equal(puffer.subarray(12, 16).toString('latin1'), 'VP8X');
  return { b: puffer.readUIntLE(24, 3) + 1, h: puffer.readUIntLE(27, 3) + 1 };
}

// ---------- Rechenteil

test('Szene: im Repo unter seite/bild/hausansicht, besteht die Prüfung; Fläche der 3D-Bühne; Bilder 1140 × 1071 und Streifen 12 × 63 × 51', async () => {
  const M = await H();
  const S = szene();
  assert.equal(M.pruefeSzene(S), S);
  const { FLAECHE } = await import('../seite/stern3dmodell.mjs');
  assert.deepEqual(S.flaeche, { ...FLAECHE }, 'Fläche wie die 3D-Bühne der Übersicht');
  assert.equal(S.faktor, 1.5);
  for (const n of ['nacht', 'tag']) {
    assert.deepEqual(webpMass(fs.readFileSync(path.join(ORDNER, `${n}.webp`))), { b: S.flaeche.b * S.faktor, h: Math.round(S.flaeche.h * S.faktor) }, n);
    assert.equal(S.bilder[n], M.DATEIEN[n]);
    assert.deepEqual(webpMass(fs.readFileSync(path.join(ORDNER, `luefter_${n}.webp`))), { b: S.luefter.bild_b_px * S.luefter.bilder, h: S.luefter.bild_h_px }, `Lüfter ${n}`);
    assert.equal(S.luefter.dateien[n], M.DATEIEN[`luefter_${n}`]);
  }
  // Lüfter: 12 Bilder zu 10° = eine Teilung (120°), Kasten im Verhältnis der Bilder (Faktor 1,5)
  assert.equal(S.luefter.bilder * S.luefter.schritt_grad, S.luefter.periode_grad);
  nah(S.luefter.b * S.faktor, S.luefter.bild_b_px, 1e-9, 'Lüfter breit'); nah(S.luefter.h * S.faktor, S.luefter.bild_h_px, 1e-9, 'Lüfter hoch');
  // zehn Segmente wie die Speicher-Ansicht; alle Bahnen enden an der Nabe
  const { MODELL } = await import('../seite/speicher3dmodell.mjs');
  assert.equal(S.speicher_segmente.length, MODELL.segmente.anzahl);
  for (const id of M.IDS) assert.deepEqual(S.bahnen[id][S.bahnen[id].length - 1].slice(0, 2), S.nabe, `${id} endet an der Nabe`);
  // im Ordner liegt genau das, was der Dienst ausliefert
  assert.deepEqual(fs.readdirSync(ORDNER).sort(), Object.values(M.DATEIEN).sort());
  // kaputte Szenen: null
  const kaputt = [
    (s) => { delete s.bahnen.wp; }, (s) => { s.bahnen.pv[3][2] = 2; }, (s) => { s.speicher_segmente.pop(); }, (s) => { delete s.umschalter.stern; },
    (s) => { s.dinge.netz.etikett.zeilen[0].art = 'wert3'; }, (s) => { s.dinge.haus.tipp.b = 0; }, (s) => { s.luefter.bilder = 0; }, (s) => { s.flaeche = null; },
    (s) => { s.mp_lampen = [[1, 'x']]; }, (s) => { s.dinge.pv.etikett.ausrichtung = 'rechts'; },
  ];
  for (const f of kaputt) { const s = szene(); f(s); assert.equal(M.pruefeSzene(s), null, String(f)); }
  for (const x of [null, 1, 'x', [], {}]) assert.equal(M.pruefeSzene(x), null);
});

test('Bahnen: Zustand, Farbe und Richtung je Ding genau wie die Speichen des Sterns (aus baue() des Modells); Probe-Zustände des Pakets', async () => {
  const M = await H();
  const { baue, FARBE } = await import('../seite/modell.mjs');
  assert.deepEqual({ ...M.DINGE }, { pv: 'pv', speicher: 'akku', netz: 'netz', wp: 'wp', haus: 'haus', wallbox: 'wall' });
  for (const n of ['stand_haus_nacht', 'stand_haus_tag', 'stand_laden', 'stand_nz_einspeisung', 'stand_fehlt', 'stand_sp3d_ruht', 'stand_tag', 'stand_nacht']) {
    const m = baue(vorlage(n));
    for (const id of M.IDS) {
      const ring = m.ringe[M.DINGE[id]];
      const z = M.bahnZustand(ring);
      const an = ring.zustand === 'gibt' || ring.zustand === 'nimmt';
      assert.deepEqual(z, { zustand: ring.zustand, an, farbe: FARBE[ring.zustand], richtung: an ? ring.richtung : 0, punkt: an ? FARBE[ring.zustand] : '#6a6a6a' }, `${n} ${id}`);
    }
  }
  assert.deepEqual(M.bahnZustand(null), { zustand: 'fehlt', an: false, farbe: FARBE.fehlt, richtung: 0, punkt: '#6a6a6a' });
  // die Zustände der Probebilder (szene.json zustaende_beispiel) ergeben sich aus den Vorlagen mit den Werten der Probe:
  // entlädt und Bezug orange zur Nabe (+1), lädt und Einspeisung grün vom Ding weg (−1), Verbraucher orange zum Ding (−1)
  const ERWARTET = { ruht: ['ruht', 0], nimmt: ['nimmt', -1], gibt: ['gibt', 1], entlaedt: ['nimmt', 1], laedt: ['gibt', -1], einspeisung: ['gibt', -1] };
  const S = szene();
  for (const [art, n] of [['nacht', 'stand_haus_nacht'], ['tag', 'stand_haus_tag']]) {
    const m = baue(vorlage(n));
    for (const id of M.IDS) {
      const z = M.bahnZustand(m.ringe[M.DINGE[id]]);
      assert.deepEqual([z.zustand, z.richtung], ERWARTET[S.zustaende_beispiel[art][id]], `${art} ${id}`);
      // Werte wie in der Probe
      const t = M.etikettTexte(m.ringe[M.DINGE[id]]);
      const zeilen = [`${t.wert1.pfeil}${t.wert1.rest}`, ...(id === 'speicher' ? [t.wert2.rest] : [])];
      assert.deepEqual(zeilen, S.werte_beispiel[art][id], `${art} ${id} Werte`);
    }
  }
  // RINGE in detail.mjs kennt genau die Ringe der Dinge
  const det = ohneKommentare(lies('detail.mjs'));
  const ringe = /const RINGE = (\{[^}]*\});/.exec(det)[1];
  assert.deepEqual(Object.keys(Function(`return ${ringe}`)()).sort(), Object.values(M.DINGE).sort());
});

test('Bahnen: sichtbare Stücke nach dem Strahltest (verdeckt: PV 19–20, Speicher 0–4, Haus 0), Grenze in der Mitte; Ort entlang der Liste', async () => {
  const M = await H();
  const S = szene();
  const verdeckt = (id) => S.bahnen[id].map((p, i) => (p[2] === 0 ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(verdeckt('pv'), [19, 20]); assert.deepEqual(verdeckt('speicher'), [0, 1, 2, 3, 4]); assert.deepEqual(verdeckt('haus'), [0]);
  for (const id of ['netz', 'wp', 'wallbox']) assert.deepEqual(verdeckt(id), [], id);
  for (const id of M.IDS) {
    const b = M.bahn(S.bahnen[id]);
    nah(b.s[0], 0, 0, `${id} Beginn`);
    assert.deepEqual(M.ort(b, 0), S.bahnen[id][0].slice(0, 2)); assert.deepEqual(M.ort(b, b.laenge), S.nabe);
    assert.deepEqual(M.ort(b, -5), S.bahnen[id][0].slice(0, 2)); assert.deepEqual(M.ort(b, b.laenge + 9), S.nabe);
    // Abstand der Punkte höchstens 6 px
    for (let i = 1; i < b.s.length; i++) assert.ok(b.s[i] - b.s[i - 1] <= 6, `${id} Abstand bei ${i}`);
    // jeder Punkt der Liste ist sichtbar genau dann, wenn sein Flag 1 ist
    S.bahnen[id].forEach((p, i) => assert.equal(M.sichtbar(b, b.s[i]), p[2] === 1, `${id} Punkt ${i}`));
    // Linienzüge: einer je sichtbarem Stück, Anfang und Ende auf den Grenzen
    const z = M.linien(b);
    assert.equal(z.length, b.stuecke.length);
    z.forEach((zug, k) => {
      const pk = zug.split(' ').map((q) => q.split(',').map(Number));
      const [a, e] = b.stuecke[k];
      const pa = M.ort(b, a); const pe = M.ort(b, e);
      nah(pk[0][0], pa[0], 0.06, 'Anfang x'); nah(pk[0][1], pa[1], 0.06, 'Anfang y');
      nah(pk[pk.length - 1][0], pe[0], 0.06, 'Ende x'); nah(pk[pk.length - 1][1], pe[1], 0.06, 'Ende y');
    });
  }
  const pv = M.bahn(S.bahnen.pv);
  assert.equal(pv.stuecke.length, 2);
  nah(pv.stuecke[0][1], (pv.s[18] + pv.s[19]) / 2, 1e-9, 'PV bis vor den MPPT'); nah(pv.stuecke[1][0], (pv.s[20] + pv.s[21]) / 2, 1e-9, 'PV nach dem MPPT');
  const sp = M.bahn(S.bahnen.speicher);
  assert.deepEqual(sp.stuecke.length, 1); nah(sp.stuecke[0][0], (sp.s[4] + sp.s[5]) / 2, 1e-9, 'Speicher erst hinter dem Speicher sichtbar');
  const hs = M.bahn(S.bahnen.haus);
  nah(hs.stuecke[0][0], (hs.s[0] + hs.s[1]) / 2, 1e-9, 'Haus ab der Mitte zu Punkt 1');
  const wb = M.bahn(S.bahnen.wallbox);
  assert.deepEqual(wb.stuecke, [[0, wb.laenge]]);
});

test('Perlen: Punktrechnung der Speichen (schritt, punkteAus, punkteStill, Schwelle) entlang der Bahn, nur auf sichtbaren Stücken, Richtung wie das Modell', async () => {
  const M = await H();
  const Bw = await import('../seite/bewegung.mjs');
  const S = szene();
  let unterdrueckt = 0;
  for (const id of M.IDS) {
    const b = M.bahn(S.bahnen[id]);
    for (const richtung of [1, -1]) {
      for (const w of [400, 3000, 11000]) {
        let z = null;
        let vorher = null;
        for (let i = 0; i <= 600; i++) {
          const T = 2 + i / 60;
          z = Bw.schritt(z, { T, w, richtung });
          const pt = Bw.punkteAus(z, w, b.laenge);
          const p = M.perlen(b, pt);
          assert.equal(p.length, Bw.PLAETZE.length, 'je Platz eine Perle');
          p.forEach((q, j) => {
            const roh = pt[j];
            if (!q) { if (roh.deckkraft > 0) { unterdrueckt++; assert.ok(!M.sichtbar(b, roh.s + M.VOR), `${id}: nur verdeckt fällt eine Perle weg`); } return; }
            assert.ok(M.sichtbar(b, roh.s + M.VOR), `${id} Perle auf sichtbarem Stück`);
            const o = M.ort(b, roh.s + M.VOR);
            assert.deepEqual([q.x, q.y, q.r, q.deckkraft], [o[0], o[1], roh.radius, roh.deckkraft]);
          });
          assert.ok(p.filter(Boolean).length <= 6, 'höchstens sechs');
          // Richtung: der Weg ab dem Ding wächst bei +1 (Ding → Nabe) und fällt bei −1 (Nabe → Ding)
          if (vorher) {
            pt.forEach((q, j) => {
              const d = q.s - vorher[j].s;
              if (Math.abs(d) < b.laenge / 2 && q.deckkraft > 0 && vorher[j].deckkraft > 0) assert.ok(Math.sign(d) === richtung, `${id} Richtung ${richtung}`);
            });
          }
          vorher = pt;
        }
        // Stufe „aus“: ruhende Perlen, gleichmäßig, ebenso nur auf sichtbaren Stücken
        const roh = Bw.punkteStill(w, b.laenge, richtung);
        M.perlen(b, roh).forEach((q, j) => assert.equal(!!q, M.sichtbar(b, roh[j].s + M.VOR) && roh[j].deckkraft > 0, `${id} ruhend ${j}`));
        assert.equal(Bw.punkteStill(w, b.laenge, richtung).length, Math.min(6, 2 + Math.floor(w / 1300)));
      }
    }
    // bis zur Schwelle (60 W) keine Perlen
    assert.deepEqual(M.perlen(b, Bw.punkteStill(Bw.SCHWELLE_W, b.laenge, 1)), []);
  }
  assert.ok(unterdrueckt > 100, `auf den verdeckten Stücken fallen Perlen weg (${unterdrueckt})`);
});

test('Tag/Nacht genau wie das Wettersymbol im Kopf (wetter.tag); ohne Wetter bleibt es; Überblenden weich, sonst sofort', async () => {
  const M = await H();
  const { baue } = await import('../seite/modell.mjs');
  assert.equal(M.istTag(baue(vorlage('stand_haus_tag'))), true);
  assert.equal(M.istTag(baue(vorlage('stand_haus_nacht'))), false);
  for (const n of fs.readdirSync(path.join(__dirname, 'vorlagen')).filter((x) => /^stand_.*\.json$/.test(x))) {
    const m = baue(vorlage(n.replace('.json', '')));
    if (m.wetter) assert.equal(M.istTag(m, false), m.wetter.tag, `${n}: Sonne bzw. Mond im Kopf`);
  }
  // ohne Wetter (z. B. „Werte werden geholt“): bleibt, am Anfang Tag
  const { wartend } = await import('../seite/modell.mjs');
  const ohne = baue(wartend(vorlage('stand_haus_nacht')));
  assert.equal(ohne.wetter, null);
  assert.equal(M.istTag(ohne, false), false); assert.equal(M.istTag(ohne, true), true); assert.equal(M.istTag(ohne), true);
  // Überblenden
  assert.equal(M.ueberblende(null, true, 0.016, false), 1, 'erstes Bild sofort');
  assert.equal(M.ueberblende(0, true, 0.1, true), 1, 'sofort');
  let a = 0; let n = 0;
  while (a < 1 && n < 100) { a = M.ueberblende(a, true, 0.1, false); n++; }
  assert.equal(n, Math.round(M.UEBERBLEND_S / 0.1), `weich in ${M.UEBERBLEND_S} s`);
  nah(M.ueberblende(1, false, 0.3, false), 1 - 0.3 / M.UEBERBLEND_S, 1e-12, 'zur Nacht');
  assert.equal(M.ueberblende(0.5, false, -1, false), 0.5, 'Zeit rückwärts: steht');
});

test('Speichersegmente nach Ladestand (wie die Speicher-Ansicht: voll bis zum Stand, das oberste angefangene von links); Lauflicht wie das Symbol', async () => {
  const M = await H();
  assert.deepEqual([...M.segmentFuellung(64)], [1, 1, 1, 1, 1, 1, 0.4, 0, 0, 0]);
  assert.deepEqual([...M.segmentFuellung(21)], [1, 1, 0.1, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([...M.segmentFuellung(70)], [1, 1, 1, 1, 1, 1, 1, 0, 0, 0], 'kein Hauch eines achten');
  assert.deepEqual([...M.segmentFuellung(100)], Array(10).fill(1));
  for (const x of [0, null, undefined, NaN, '50']) assert.deepEqual([...M.segmentFuellung(x)], Array(10).fill(0), String(x));
  const q = szene().speicher_segmente[6];
  assert.deepEqual(M.segmentViereck(q, 1), q);
  const v = M.segmentViereck(q, 0.4);
  assert.deepEqual([v[0], v[3]], [q[0], q[3]], 'links fest');
  nah(v[1][0], q[0][0] + 0.4 * (q[1][0] - q[0][0]), 1e-9, 'unten'); nah(v[2][0], q[3][0] + 0.4 * (q[2][0] - q[3][0]), 1e-9, 'oben');
  // ohne Fluss alle gefüllten gleich hell, leere aus; mit Fluss läuft ein heller Platz (laden unten → oben, entladen oben → unten)
  const f = M.segmentFuellung(64);
  assert.deepEqual(f.map((_, i) => M.segmentHell(3, f, 0, i)), [1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  const hell = (T, r) => f.map((_, i) => M.segmentHell(T, f, r, i)).indexOf(1);
  assert.equal(hell(0, -1), 0); assert.equal(hell(0, 1), 6);
  const lauf = [];
  for (let T = 0; T < 1.2; T += 0.01) { const i = hell(T, -1); if (lauf[lauf.length - 1] !== i) lauf.push(i); }
  assert.deepEqual(lauf, [0, 1, 2, 3, 4, 5, 6, 0], 'laden: von unten nach oben, ein Durchgang wie im Symbol (3 / 2,6 s)');
  assert.ok(f.every((_, i) => i > 6 || M.segmentHell(0.2, f, -1, i) >= M.SEGMENT_GRUND));
});

test('Lüfter: Bild aus luefterWinkel der Übersicht (ab 100 W, nur in voll), zwölf Bilder je 120°, Bild 0 = Ruhelage', async () => {
  const M = await H();
  const Bw = await import('../seite/bewegung.mjs');
  const L = szene().luefter;
  assert.equal(M.luefterBild(L, 0, 5, true), 0);
  assert.equal(M.luefterBild(L, 100, 5, true), 0);
  assert.equal(M.luefterBild(L, 3000, 5.3, false), 0, 'ruhig und aus: steht');
  const gesehen = new Set();
  for (let T = 0; T < 3; T += 0.013) {
    const i = M.luefterBild(L, 520, T, true);
    assert.equal(i, Math.floor((Bw.luefterWinkel(520, T) % 120) / 10 + 1e-9) % 12);
    gesehen.add(i);
  }
  assert.equal(gesehen.size, 12);
});

test('Tippflächen: Etikett aus der Szene, mit gemessener Textbreite + 16 und mindestens 96 × 64, dazu der Kreis um den Punkt am Ding; Umschalter', async () => {
  const M = await H();
  const S = szene();
  const d = S.dinge.pv;
  assert.deepEqual(M.tipp(d, null).rechteck, d.tipp);
  const breit = M.tipp(d, { x: 598, y: 168, width: 140, height: 64 }).rechteck;
  assert.deepEqual(breit, { x: 590, y: d.tipp.y, b: 598 + 140 + 8 - 590, h: d.tipp.h });
  const klein = M.tipp({ ...d, tipp: { x: 100, y: 100, b: 40, h: 20 } }, null).rechteck;
  assert.deepEqual(klein, { x: 72, y: 78, b: 96, h: 64 });
  const t = M.tipp(d, null);
  assert.ok(M.imTipp(t, { x: d.punkt[0] + 20, y: d.punkt[1] + 20 }), 'am Ding');
  assert.ok(!M.imTipp(t, { x: d.punkt[0] + 40, y: d.punkt[1] + 40 }));
  // je Ding: Mitte des Etiketts und Punkt am Ding treffen genau dieses Ding
  const tipps = Object.fromEntries(M.IDS.map((id) => [id, M.tipp(S.dinge[id], null)]));
  for (const id of M.IDS) {
    const r = tipps[id].rechteck;
    for (const p of [{ x: r.x + r.b / 2, y: r.y + r.h / 2 }, { x: S.dinge[id].punkt[0], y: S.dinge[id].punkt[1] }]) {
      assert.equal(M.dingBei(tipps, p), id, `${id} bei ${p.x},${p.y}`);
      assert.deepEqual(M.IDS.filter((x) => M.imTipp(tipps[x], p)), [id], `${id}: kein anderes Ding`);
    }
  }
  for (const p of [{ x: 40, y: 780 }, { x: 700, y: 120 }, { x: 760, y: 400 }]) assert.equal(M.dingBei(tipps, p), null);
  // Umschalter: „Haus“ und „Stern“, sonst nichts; keine Überschneidung mit den Dingen
  const U = S.umschalter;
  assert.equal(M.umschalterBei(U, { x: 62, y: 118 }), 'haus'); assert.equal(M.umschalterBei(U, { x: 158, y: 118 }), 'stern');
  assert.equal(M.umschalterBei(U, { x: 300, y: 118 }), null); assert.equal(M.umschalterBei(null, { x: 62, y: 118 }), null);
  for (const a of M.ANSICHTEN) for (const id of M.IDS) {
    const u = U[a].tipp; const r = tipps[id].rechteck;
    assert.ok(u.x + u.b < r.x || r.x + r.b < u.x || u.y + u.h < r.y || r.y + r.h < u.y, `${a} und ${id} getrennt`);
  }
});

test('Stellung: Grundstellung Haus, gemerkt je Gerät in localStorage (jeder Zugriff geschützt), ohne Speicher Haus; &ansicht= in der Adresse', async () => {
  const M = await H();
  const speicher = (anfang = {}) => { const m = new Map(Object.entries(anfang)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  assert.equal(M.GRUNDSTELLUNG, 'haus');
  assert.equal(M.leseAnsicht(null), 'haus'); assert.equal(M.leseAnsicht(undefined), 'haus'); assert.equal(M.leseAnsicht({}), 'haus');
  assert.equal(M.leseAnsicht(speicher()), 'haus');
  assert.equal(M.leseAnsicht(speicher({ uebersicht_ansicht: 'stern' })), 'stern');
  assert.equal(M.leseAnsicht(() => speicher({ uebersicht_ansicht: 'haus' })), 'haus');
  assert.equal(M.leseAnsicht(speicher({ uebersicht_ansicht: 'Stern' })), 'haus', 'nur bekannte Werte');
  assert.equal(M.leseAnsicht(() => { throw new Error('SecurityError'); }), 'haus', 'Zugriff auf localStorage wirft');
  assert.equal(M.leseAnsicht({ getItem() { throw new Error('kaputt'); } }), 'haus', 'Lesen wirft');
  const s = speicher();
  assert.equal(M.merkeAnsicht(s, 'stern'), true); assert.equal(s.m.get('uebersicht_ansicht'), 'stern');
  assert.equal(M.merkeAnsicht(s, 'turm'), false); assert.equal(s.m.get('uebersicht_ansicht'), 'stern');
  assert.equal(M.merkeAnsicht({ setItem() { throw new Error('voll'); } }, 'haus'), false);
  assert.equal(M.merkeAnsicht(() => { throw new Error('nein'); }, 'haus'), false);
  assert.equal(M.merkeAnsicht(null, 'haus'), false);
  assert.equal(M.ansichtAusAdresse('?vorlage=stand_tag&ansicht=stern'), 'stern');
  assert.equal(M.ansichtAusAdresse('?ansicht=haus'), 'haus');
  for (const x of ['', '?ansicht=', '?ansicht=STERN', '?vorlage=x', null, undefined]) assert.equal(M.ansichtAusAdresse(x), null, String(x));
});

// ---------- Auslieferung

test('Auslieferung: genau die vier Bilder und szene.json unter /bild/hausansicht/ mit Typ, die beiden Module; sonst nichts', async () => {
  const server = require('../src/server.js');
  const s = await server.starte({ E: { adresse: '127.0.0.1', port: 0 }, stand: () => ({}), tick: () => Date.now(), seitenOrdner: SEITE });
  const anfrage = (methode, weg) => new Promise((ok, nein) => {
    const req = http.request({ host: '127.0.0.1', port: s.port, method: methode, path: weg, agent: false }, (res) => {
      const t = []; res.on('data', (d) => t.push(d)); res.on('end', () => ok({ status: res.statusCode, kopf: res.headers, roh: Buffer.concat(t) }));
    });
    req.on('error', nein); req.end();
  });
  try {
    const TYP = { webp: 'image/webp', json: 'application/json; charset=utf-8' };
    for (const n of ['nacht.webp', 'tag.webp', 'luefter_nacht.webp', 'luefter_tag.webp', 'szene.json']) {
      const r = await anfrage('GET', `/bild/hausansicht/${n}?x=1`);
      assert.equal(r.status, 200, n);
      assert.equal(r.kopf['content-type'], TYP[n.split('.')[1]], n);
      assert.equal(r.kopf['cache-control'], 'no-cache');
      assert.equal(r.kopf['x-content-type-options'], 'nosniff');
      assert.ok(r.roh.equals(fs.readFileSync(path.join(ORDNER, n))), `${n} unverändert`);
      const k = await anfrage('HEAD', `/bild/hausansicht/${n}`);
      assert.equal(k.status, 200); assert.equal(k.roh.length, 0);
    }
    for (const n of ['hausansicht.mjs', 'hausmodell.mjs']) {
      const r = await anfrage('GET', `/${n}`);
      assert.equal(r.status, 200, n);
      assert.equal(r.kopf['content-type'], 'text/javascript; charset=utf-8');
      assert.equal(r.roh.toString('utf8'), lies(n));
    }
    for (const p of ['/bild/hausansicht/LIESMICH.md', '/bild/hausansicht/pruefung_nacht.png', '/bild/hausansicht/tag.png', '/bild/hausansicht/TAG.webp',
      '/bild/hausansicht/tag.webp/x', '/bild/hausansicht//tag.webp', '/bild/hausansicht/tag.webp%00', '/bild/hausansicht/../hausansicht/tag.webp',
      '/bild/hausansicht/%2e%2e/hausansicht/szene.json', '/bild/hausansicht/', '/bild/hausansicht', '/bild/tag.webp', '/bild/szene.json',
      '/bild/wp/tag.webp', '/bild/hausansicht/luefter.webp', '/bild/hausansicht/szene.JSON', '/hausansicht/tag.webp', '/szene.json', '/hausansicht.js', '/HAUSMODELL.mjs']) {
      assert.equal((await anfrage('GET', p)).status, 404, p);
    }
  } finally { await s.stopp(); }
});

// ---------- Zusammenspiel mit stern.mjs: Wegwerf-DOM mit nachgebildetem WebGL und XMLHttpRequest

class El {
  constructor(name) {
    this.name = name; this.attr = {}; this.kinder = []; this.hoerer = {}; this.style = {}; this.textContent = ''; this.parentNode = null;
    const klassen = new Set();
    this.classList = { toggle: (c, an) => { if (an) klassen.add(c); else klassen.delete(c); }, contains: (c) => klassen.has(c) };
    El.alle.push(this);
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
  ausloesen(t) { for (const f of this.hoerer[t] || []) f(); }
  getComputedTextLength() { return 0; }
  getBBox() { throw new Error('keine Messung'); }
  getBoundingClientRect() { return { width: 1280, height: 800 }; }
  alleKinder() { return [this, ...this.kinder.flatMap((k) => k.alleKinder())]; }
}
El.alle = [];

// Szene über XMLHttpRequest: antwort(weg) → {status, text} oder null (Netzfehler); asynchrone Anfragen warten, bis offen() sie beantwortet
function xhrAttrappe(antwort) {
  const z = { anfragen: [], wartend: [] };
  class X {
    open(m, w, asyn) { this.m = m; this.w = w; this.asyn = asyn !== false; z.anfragen.push(this); }
    send() {
      if (this.asyn) { z.wartend.push(this); return; }
      const a = antwort(this.w);
      if (!a) throw new Error('Netz');
      this.status = a.status; this.responseText = a.text;
    }
  }
  z.X = X;
  z.beantworte = () => {
    for (const x of z.wartend.splice(0)) {
      const a = antwort(x.w);
      if (!a) { x.onerror(); continue; }
      x.status = a.status; x.responseText = a.text; x.onload();
    }
  };
  return z;
}
const SZENE_OK = (w) => (w === '/bild/hausansicht/szene.json' ? { status: 200, text: szeneText() } : { status: 404, text: '' });

function wegwerfDom({ suche = '', hash = '', speicher, xhr = SZENE_OK, ohneXhr = false } = {}) {
  const z = { flaechen: [], kontexte: 0, frei: 0, zeichnungen: 0 };
  const gl = new Proxy({
    isContextLost: () => false,
    getExtension: (n) => (n === 'WEBGL_lose_context' ? { loseContext() { z.frei++; } } : null),
    getShaderParameter: () => true,
    getProgramParameter: (p, n) => (n === 'ACTIVE_UNIFORMS' ? 0 : true),
    getAttribLocation: () => 0,
    drawElements: () => { z.zeichnungen++; },
    drawArrays: () => { z.zeichnungen++; },
    getError: () => 'NO_ERROR',
  }, { get: (t, n) => (n in t ? t[n] : typeof n === 'string' && /^[A-Z][A-Z0-9_]*$/.test(n) ? n : () => ({})) });
  const svg = new El('svg'); const huelle = new El('div'); const buehne = new El('div');
  huelle.appendChild(svg);
  const x = xhrAttrappe(xhr);
  const dom = { z, svg, huelle, x };
  dom.installieren = () => {
    globalThis.document = { getElementById: (id) => (id === 'uebersicht' ? huelle : id === 'buehne' ? buehne : null), createElementNS: (ns, n) => new El(n),
      createElement: (n) => { if (n !== 'canvas') return new El(n); const c = new El('canvas'); c.width = 300; c.height = 150; c.getContext = (t) => { if (t !== 'webgl') return null; z.kontexte++; return gl; }; z.flaechen.push(c); return c; } };
    globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
    if (speicher !== undefined) Object.defineProperty(globalThis.window, 'localStorage', { get: () => { if (speicher === 'wirft') throw new Error('SecurityError'); return speicher; } });
    globalThis.location = { search: suche, hash };
    if (ohneXhr) delete globalThis.XMLHttpRequest; else globalThis.XMLHttpRequest = x.X;
  };
  return dom;
}
const speicherAus = (anfang = {}) => { const m = new Map(Object.entries(anfang)); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
// Teile des Sterns im SVG: Gruppen mit dem Ring (r 54), Speichen, Punkte, Nabe
const sternGruppen = (svg) => svg.kinder.filter((e) => e.name === 'g' && e.kinder.some((k) => k.attr.r === '54'));
const hausGrund = (svg) => svg.kinder[0];
const bilderIn = (g) => g.alleKinder().filter((e) => e.name === 'image');
const texte = (g) => g.alleKinder().filter((e) => e.name === 'text').map((t) => t.textContent || t.kinder.map((k) => k.textContent).join(''));
const umschalterTexte = (svg) => svg.kinder[svg.kinder.length - 1].alleKinder().filter((e) => e.name === 'text');

async function laden(dom, stand = 'stand_haus_tag', T = 2.6, stufe = 'voll') {
  dom.installieren();
  const stern = await import('../seite/stern.mjs');
  const { baue } = await import('../seite/modell.mjs');
  stern.aufbau(dom.svg);
  stern.zeichne(baue(vorlage(stand)));
  stern.bewege(T, stufe);
  return { stern, baue };
}

test('Grundstellung Haus (Standbild: Szene synchron): Stern verborgen, keine 3D-Bühne; Grundbild, Flüsse, Perlen, Werte, Umschalter „Haus“ hell', async () => {
  const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6' });
  const { stern } = await laden(dom);
  const { svg, huelle, z, x } = dom;
  assert.equal(x.anfragen.length, 1); assert.equal(x.anfragen[0].asyn, false, 'synchron im Standbild'); assert.equal(x.anfragen[0].w, '/bild/hausansicht/szene.json');
  assert.equal(stern.ansicht(), 'haus');
  assert.equal(z.kontexte, 0, 'kein WebGL-Kontext'); assert.equal(z.flaechen.length, 0); assert.ok(!huelle.classList.contains('mit3d')); assert.equal(huelle.kinder.length, 1);
  assert.ok(sternGruppen(svg).every((g) => g.attr.display === 'none'), 'Ringe, Symbole und Texte des Sterns verborgen');
  for (const g of svg.kinder.filter((e) => e.name === 'g' && e.kinder.length && e.kinder.every((k) => k.name === 'line' && k.attr['stroke-width'] === '3'))) assert.equal(g.attr.display, 'none', 'Speichen');
  assert.equal(svg.kinder.find((e) => e.name === 'circle' && e.attr.r === '9').attr.display, 'none', 'Nabe');
  const grund = hausGrund(svg);
  assert.equal(grund.attr.display, 'inline');
  const b = bilderIn(grund).map((e) => e.attr.href);
  assert.deepEqual(b, ['/bild/hausansicht/nacht.webp', '/bild/hausansicht/tag.webp', '/bild/hausansicht/luefter_nacht.webp', '/bild/hausansicht/luefter_tag.webp']);
  const [nacht, tag] = bilderIn(grund);
  assert.deepEqual([tag.attr.opacity, tag.attr.visibility, nacht.attr.visibility], ['1', 'visible', 'hidden'], 'Tag (wetter.tag), sofort');
  assert.deepEqual([tag.attr.x, tag.attr.y, tag.attr.width, tag.attr.height], ['0', '86', '760', '714']);
  // Werte und Namen wie in der Probe
  const t = texte(grund);
  for (const s of ['6,8 kW', 'PV', '↑ 3,5 kW', '64 %', 'Speicher', '↑ 1,3 kW', 'Netz', '0,52 kW', 'Wärmepumpe', '1,45 kW', 'Haus', '0,0 kW', 'Wallbox']) assert.ok(t.includes(s), s);
  // Flüsse: sichtbar nur, was fließt, in der Zustandsfarbe; Perlen laufen
  const bahnen = grund.kinder.find((e) => e.attr['stroke-linecap'] === 'round').kinder;
  assert.deepEqual(bahnen.map((g) => [g.attr.display, g.attr.stroke]), [['inline', '#69c350'], ['inline', '#69c350'], ['inline', '#69c350'], ['inline', '#f5a93b'],
    ['inline', '#f5a93b'], ['none', undefined]], 'pv, speicher, netz grün; wp, haus orange; wallbox ruht');
  const perlen = grund.alleKinder().filter((e) => e.name === 'circle' && /^translate\(/.test(e.attr.transform || '') && Number(e.attr.opacity) > 0);
  assert.ok(perlen.length >= 10, `${perlen.length} Perlen`);
  assert.ok(perlen.every((p) => /^url\(#hausPerle(Gibt|Nimmt)\)$/.test(p.attr.fill)));
  // Speicher 64 %: sechs Segmente voll, das siebte anteilig, Lampen an
  const seg = grund.alleKinder().filter((e) => e.name === 'polygon');
  assert.equal(seg.length, 10); assert.equal(seg.filter((s) => s.attr.points).length, 7);
  // Umschalter ganz oben: „Haus“ hell, „Stern“ grau
  const u = umschalterTexte(svg);
  assert.deepEqual(u.map((e) => [e.textContent, e.attr.fill]), [['Haus', '#fff'], ['Stern', '#6e6e6e'], ['·', '#6e6e6e']]);
  assert.equal(svg.kinder[svg.kinder.length - 1].kinder[0].attr.display, 'inline');
});

test('Gemerkte Stellung Stern: genau die bisherige Übersicht mit 3D-Bühne; Tipp auf „Haus“ schaltet um und merkt, Tipp auf „Stern“ zurück', async () => {
  const sp = speicherAus({ uebersicht_ansicht: 'stern' });
  const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6', speicher: sp });
  const { stern } = await laden(dom);
  const { svg, huelle, z } = dom;
  assert.equal(stern.ansicht(), 'stern');
  assert.ok(huelle.classList.contains('mit3d'), '3D-Bühne'); assert.equal(z.kontexte, 1);
  assert.ok(sternGruppen(svg).every((g) => g.attr.display === undefined), 'Stern wie bisher (kein display gesetzt)');
  assert.equal(hausGrund(svg).attr.display, 'none');
  assert.deepEqual(umschalterTexte(svg).map((e) => e.attr.fill), ['#6e6e6e', '#fff', '#6e6e6e'], '„Stern“ hell');
  // Tipp auf „Haus“
  assert.equal(stern.umschalten({ x: 62, y: 118 }), true);
  assert.equal(stern.ansicht(), 'haus'); assert.equal(sp.m.get('uebersicht_ansicht'), 'haus', 'gemerkt');
  assert.equal(z.frei, 1, 'Kontext der Bühne frei'); assert.ok(!huelle.classList.contains('mit3d')); assert.equal(huelle.kinder.filter((e) => e.name === 'canvas').length, 0);
  assert.ok(sternGruppen(svg).every((g) => g.attr.display === 'none'));
  assert.equal(hausGrund(svg).attr.display, 'inline');
  stern.bewege(3, 'voll'); assert.equal(z.kontexte, 1, 'im Haus keine neue Bühne');
  // daneben: nichts
  assert.equal(stern.umschalten({ x: 300, y: 118 }), false); assert.equal(stern.umschalten({ x: 62, y: 300 }), false);
  // Tipp auf „Haus“ nochmal: bleibt
  assert.equal(stern.umschalten({ x: 62, y: 118 }), true); assert.equal(stern.ansicht(), 'haus');
  // Tipp auf „Stern“: zurück, die Bühne baut sich auf
  assert.equal(stern.umschalten({ x: 158, y: 118 }), true);
  assert.equal(stern.ansicht(), 'stern'); assert.equal(sp.m.get('uebersicht_ansicht'), 'stern');
  assert.ok(huelle.classList.contains('mit3d')); assert.equal(z.kontexte, 2);
  assert.ok(sternGruppen(svg).every((g) => g.attr.display === undefined));
});

test('Ohne localStorage (fehlt oder der Zugriff wirft): Haus; Umschalten geht, gemerkt wird nichts; &ansicht= in der Adresse gilt vor dem Speicher', async () => {
  for (const speicher of [undefined, 'wirft', null]) {
    const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6', speicher });
    const { stern } = await laden(dom);
    assert.equal(stern.ansicht(), 'haus', String(speicher));
    assert.equal(stern.umschalten({ x: 158, y: 118 }), true); assert.equal(stern.ansicht(), 'stern');
  }
  const sp = speicherAus({ uebersicht_ansicht: 'haus' });
  const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag&ansicht=stern', hash: '#t=2.6', speicher: sp });
  const { stern } = await laden(dom);
  assert.equal(stern.ansicht(), 'stern', 'Adresse vor Speicher');
  assert.equal(sp.m.get('uebersicht_ansicht'), 'haus', 'nicht gemerkt');
});

test('Tippflächen: jedes Ding öffnet seine Ansicht (RINGE in detail.mjs), die Ansicht wächst aus dem Ding, der Punkt am Ding verschwindet beim Öffnen', async () => {
  const M = await H();
  const S = szene();
  const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6' });
  const { stern } = await laden(dom);
  const T = stern.teile();
  const RINGE = Function(`return ${/const RINGE = (\{[^}]*\});/.exec(lies('detail.mjs'))[1]}`)();
  const ANSICHT = { pv: 'pv', speicher: 'speicher', netz: 'netz', wp: 'wp', haus: 'haus', wallbox: 'wallbox' };
  const getroffen = (p) => Object.keys(T.knoten).filter((id) => stern.imKnoten(T.knoten[id], p) && RINGE[id]).map((id) => RINGE[id]);
  for (const id of M.IDS) {
    const k = T.knoten[M.DINGE[id]];
    assert.deepEqual([k.x, k.y], S.dinge[id].punkt, `${id}: wächst aus dem Ding`);
    assert.equal(k.ring.length, 1); assert.equal(k.ring[0].name, 'circle'); assert.equal(k.ring[0].attr.r, String(M.MASS.punktR));
    const r = S.dinge[id].tipp;
    assert.deepEqual(getroffen({ x: r.x + r.b / 2, y: r.y + r.h / 2 }), [ANSICHT[id]], `${id}: Etikett`);
    assert.deepEqual(getroffen({ x: S.dinge[id].punkt[0] + 10, y: S.dinge[id].punkt[1] - 10 }), [ANSICHT[id]], `${id}: am Ding`);
  }
  // die Ringe des Sterns gelten in der Hausansicht nicht; der Umschalter ist kein Ding
  const { ORT } = await import('../seite/stern.mjs');
  assert.deepEqual(getroffen({ x: ORT.M.x + ORT.R * Math.cos(Math.PI / 6), y: ORT.M.y + ORT.R * Math.sin(Math.PI / 6) }), [], 'Ring „Netz“ des Sterns');
  assert.deepEqual(getroffen({ x: 62, y: 118 }), []);
  // in Stellung Stern wie bisher: Ringe im Umkreis 80
  stern.setzeAnsicht('stern');
  const T2 = stern.teile();
  assert.ok(Object.values(T2.knoten).every((k) => k.tipp === undefined && k.ring.length === 2));
  assert.equal(stern.imKnoten(T2.knoten.pv, { x: T2.knoten.pv.x + 79, y: T2.knoten.pv.y }), true);
  assert.equal(stern.imKnoten(T2.knoten.pv, { x: T2.knoten.pv.x + 81, y: T2.knoten.pv.y }), false);
  // detail.mjs: Umschalter zuerst, dann die Knoten über imKnoten; RINGE unverändert
  const det = ohneKommentare(lies('detail.mjs'));
  const t = det.slice(det.indexOf('function treffer('), det.indexOf('let unten = null;'));
  assert.match(t, /if \(umschalten\(p\)\) return;\s*for \(const id in T\.knoten\) \{\s*const k = T\.knoten\[id\];\s*if \(imKnoten\(k, p\) && RINGE\[id\]\) \{ oeffne\(RINGE\[id\], null, false\); return; \}/);
  assert.match(det, /const RINGE = \{ akku: 'speicher', wp: 'wp', pv: 'pv', netz: 'netz', wall: 'wallbox', haus: 'haus' \};/);
});

test('Rückfall: ohne Szene (Fehler, kaputt, kein XMLHttpRequest) oder ohne das nötige Grundbild zeigt die Seite den Stern, ohne Umschalter; Aufwachen lädt neu', async () => {
  const kaputt = [
    { xhr: () => ({ status: 404, text: 'nicht gefunden' }) },
    { xhr: () => ({ status: 200, text: '{"flaeche": 1' }) },
    { xhr: () => ({ status: 200, text: '{"flaeche": {"x": 0}}' }) },
    { xhr: () => null },
    { ohneXhr: true },
  ];
  for (const opt of kaputt) {
    const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6', ...opt });
    const { stern } = await laden(dom);
    assert.equal(stern.ansicht(), 'stern', JSON.stringify(opt));
    assert.ok(dom.huelle.classList.contains('mit3d'), 'Stern mit Bühne');
    assert.ok(sternGruppen(dom.svg).every((g) => g.attr.display === undefined));
    assert.equal(hausGrund(dom.svg).attr.display, 'none');
    assert.equal(umschalterTexte(dom.svg).length, 0, 'kein Umschalter');
    assert.equal(stern.umschalten({ x: 62, y: 118 }), false);
  }
  // Szene da, das Tagbild lädt nicht (es ist Tag): Stern; das Nachtbild allein schadet am Tag nicht
  const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6' });
  const { stern, baue } = await laden(dom);
  const [nacht, tag] = bilderIn(hausGrund(dom.svg));
  nacht.ausloesen('error');
  assert.equal(stern.ansicht(), 'haus', 'Nachtbild fehlt, es ist Tag');
  tag.ausloesen('error');
  assert.equal(stern.ansicht(), 'stern');
  assert.ok(dom.huelle.classList.contains('mit3d'), 'sofort der Stern mit Bühne');
  assert.equal(umschalterTexte(dom.svg)[0].parentNode.attr.display, 'none', 'Umschalter verborgen');
  // Aufwachen: beide Bilder neu laden (neuer Weg, damit kein Fehler aus dem Zwischenspeicher kommt); geladen → wieder das Haus
  stern.ruhe3d(true); stern.ruhe3d(false);
  assert.equal(tag.attr.href, '/bild/hausansicht/tag.webp?2'); assert.equal(nacht.attr.href, '/bild/hausansicht/nacht.webp?1');
  tag.ausloesen('load');
  stern.bewege(3, 'voll');
  assert.equal(stern.ansicht(), 'haus'); assert.ok(!dom.huelle.classList.contains('mit3d'));
  // Nacht: das Nachtbild lädt noch (nach dem neuen Versuch) – Haus; lädt es nicht, der Stern; geladen wieder das Haus
  stern.zeichne(baue(vorlage('stand_haus_nacht')));
  assert.equal(stern.ansicht(), 'haus');
  nacht.ausloesen('error');
  assert.equal(stern.ansicht(), 'stern');
  stern.ruhe3d(true); stern.ruhe3d(false);
  assert.equal(nacht.attr.href, '/bild/hausansicht/nacht.webp?3'); assert.equal(tag.attr.href, '/bild/hausansicht/tag.webp?2', 'das geladene Tagbild bleibt');
  nacht.ausloesen('load'); stern.bewege(3.1, 'voll');
  assert.equal(stern.ansicht(), 'haus');
  // Szene fehlte, beim Aufwachen da
  let geht = false;
  const d2 = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6', xhr: (w) => (geht ? SZENE_OK(w) : { status: 503, text: '' }) });
  const s2 = await laden(d2);
  assert.equal(s2.stern.ansicht(), 'stern');
  geht = true; s2.stern.ruhe3d(true); s2.stern.ruhe3d(false);
  assert.equal(s2.stern.ansicht(), 'haus'); assert.equal(d2.x.anfragen.length, 2);
});

test('Live: Szene asynchron; bis sie da ist bleibt die Fläche schwarz (kein Stern, keine Bühne), danach das Haus mit dem Stand', async () => {
  const dom = wegwerfDom({ suche: '', hash: '' });
  const { stern } = await laden(dom, 'stand_haus_nacht', 0.3, 'voll');
  assert.equal(dom.x.anfragen[0].asyn, true, 'asynchron');
  assert.equal(stern.ansicht(), 'haus');
  assert.equal(dom.z.kontexte, 0, 'keine Bühne'); assert.ok(sternGruppen(dom.svg).every((g) => g.attr.display === 'none'));
  assert.equal(hausGrund(dom.svg).kinder.length, 0, 'noch leer');
  assert.equal(stern.teile().knoten.akku.tipp, undefined, 'ohne Szene keine Tippflächen der Dinge');
  dom.x.beantworte();
  assert.ok(hausGrund(dom.svg).kinder.length > 5, 'gebaut');
  const [nacht, tag] = bilderIn(hausGrund(dom.svg));
  assert.deepEqual([nacht.attr.visibility, tag.attr.visibility], ['visible', 'hidden'], 'Nacht');
  assert.ok(texte(hausGrund(dom.svg)).includes('↓ 1,9 kW'), 'Werte vom Stand');
  assert.equal(stern.teile().knoten.akku.x, szene().dinge.speicher.punkt[0]);
});

test('Stufen und Bewegung: Perlen in voll und ruhig, ruhend in aus; Lüfter und Lauflicht nur in voll; Aufbau wie die Ringe; Tag/Nacht weich, in aus sofort; je Bild keine neuen Elemente', async () => {
  const dom = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=2.6' });
  const { stern, baue } = await laden(dom, 'stand_haus_tag', 10, 'voll');
  const grund = hausGrund(dom.svg);
  const perlen = () => grund.alleKinder().filter((e) => e.name === 'circle' && /^translate\(/.test(e.attr.transform || '') && Number(e.attr.opacity) > 0).map((e) => e.attr.transform);
  const luefter = grund.alleKinder().find((e) => e.name === 'svg');
  const segmente = grund.alleKinder().filter((e) => e.name === 'polygon');
  const n0 = El.alle.length;
  const orte = (T, st) => { stern.bewege(T, st); return perlen().join('|'); };
  const a = orte(10.0, 'voll'); const b = orte(10.1, 'voll');
  assert.notEqual(a, b, 'voll: Perlen laufen');
  // Lüfter dreht (0,52 kW): irgendwann ein anderes Bild als die Ruhelage
  let gedreht = false;
  for (let T = 10; T < 11; T += 0.05) { stern.bewege(T, 'voll'); if (luefter.attr.visibility === 'visible') gedreht = true; }
  assert.ok(gedreht, 'Lüfter dreht in voll');
  assert.ok(segmente.some((s) => s.attr.opacity === String(1)) && segmente.some((s) => Number(s.attr.opacity) < 1 && Number(s.attr.opacity) > 0), 'Lauflicht (Speicher lädt)');
  const c = orte(11.0, 'ruhig'); const d = orte(11.1, 'ruhig');
  assert.notEqual(c, d, 'ruhig: Perlen laufen wie die Speichen');
  assert.equal(luefter.attr.visibility, 'hidden', 'ruhig: Lüfter in Ruhelage');
  assert.ok(segmente.every((s) => s.attr.opacity === '0' || s.attr.opacity === '1'), 'ruhig: kein Lauflicht');
  const e = orte(12.0, 'aus'); const f = orte(13.0, 'aus');
  assert.equal(e, f, 'aus: Perlen ruhen'); assert.ok(e.length > 0);
  assert.equal(El.alle.length, n0, 'je Bild keine neuen Elemente');
  // Tag → Nacht: weich über die Bilder (voll), in „aus“ sofort
  const [nacht, tag] = bilderIn(grund);
  stern.bewege(20, 'voll');
  stern.zeichne(baue(vorlage('stand_haus_nacht')));
  stern.bewege(20.1, 'voll');
  assert.ok(Number(tag.attr.opacity) > 0 && Number(tag.attr.opacity) < 1, `weich (${tag.attr.opacity})`);
  assert.equal(nacht.attr.visibility, 'visible');
  for (let T = 20.2; T < 22; T += 0.1) stern.bewege(T, 'voll');
  assert.deepEqual([tag.attr.opacity, tag.attr.visibility], ['0', 'hidden']);
  stern.zeichne(baue(vorlage('stand_haus_tag')));
  stern.bewege(23, 'aus');
  assert.deepEqual([tag.attr.opacity, tag.attr.visibility, nacht.attr.visibility], ['1', 'visible', 'hidden'], 'aus: sofort');
  // Aufbau nach dem Laden (voll, T klein, frische Seite): Etiketten blenden nacheinander ein wie die Ringe, Perlen erst danach
  {
    const M = await H();
    const Bw = await import('../seite/bewegung.mjs');
    const d2 = wegwerfDom({ suche: '?vorlage=stand_haus_tag', hash: '#t=0.3' });
    await laden(d2, 'stand_haus_tag', 0.3, 'voll');
    const g2 = hausGrund(d2.svg);
    const etiketten = g2.kinder[g2.kinder.length - 1].kinder;
    assert.deepEqual(etiketten.map((g) => g.attr.opacity), M.IDS.map((id) => String(Math.round(Bw.sanft(Bw.aufbau(0.3, M.NR[id])) * 100) / 100)));
    assert.ok(Number(etiketten[0].attr.opacity) > 0 && etiketten[5].attr.opacity === '0');
    assert.equal(g2.alleKinder().filter((e) => e.name === 'circle' && /^translate\(/.test(e.attr.transform || '') && Number(e.attr.opacity) > 0).length, 0, 'noch keine Perlen');
  }
});

test('Lastfolge (Film): die Zustände der Punkte aus folge.mjs (setzePunkte) gelten auch für die Perlen der Hausansicht', async () => {
  const M = await H();
  const Bw = await import('../seite/bewegung.mjs');
  const dom = wegwerfDom({ suche: '?vorlage=folge_last', hash: '#t=9' });
  const { stern, baue } = await laden(dom, 'stand_laden', 7209, 'voll');
  const m = baue(vorlage('stand_laden'));
  const S = szene();
  const zustaende = {};
  for (const id of M.IDS) zustaende[M.DINGE[id]] = { T: 7209, phase: 50 + 13 * M.NR[id], richtung: id === 'pv' || id === 'netz' ? 1 : -1, deck: Bw.PLAETZE.map(() => 1) };
  stern.setzePunkte(zustaende);
  stern.bewege(7209, 'voll');
  const grund = hausGrund(dom.svg);
  const kreise = grund.alleKinder().filter((e) => e.name === 'circle' && e.attr.r === String(M.MASS.perleR));
  M.IDS.forEach((id, n) => {
    const b = M.bahn(S.bahnen[id]);
    const ring = m.ringe[M.DINGE[id]];
    const w = Math.abs(ring.w || 0);
    const an = ring.zustand === 'gibt' || ring.zustand === 'nimmt';
    const soll = an ? M.perlen(b, Bw.punkteAus(Bw.schritt(zustaende[M.DINGE[id]], { T: 7209, w, richtung: ring.richtung }), w, b.laenge)) : Bw.PLAETZE.map(() => null);
    const ist = kreise.slice(n * 12, n * 12 + 12);
    soll.forEach((q, j) => {
      if (!q) { assert.equal(ist[j].attr.opacity, '0', `${id} ${j} verborgen`); return; }
      assert.match(ist[j].attr.transform, new RegExp(`^translate\\(${Math.round(q.x * 100) / 100} ${Math.round(q.y * 100) / 100}\\)`), `${id} ${j}`);
    });
  });
});

// ---------- Quelltext

test('Quelltext: keine Animationen (nichts bleibt über „fill“ an einem Element hängen), keine eigene Bildschleife, keine Zeitgeber, keine Filter; Rechnung ohne DOM', () => {
  const h = ohneKommentare(lies('hausansicht.mjs'));
  const m = ohneKommentare(lies('hausmodell.mjs'));
  for (const q of [h, m]) {
    for (const verboten of [/\.animate\(/, /fill:\s*['"](both|forwards|backwards)['"]/, /requestAnimationFrame/, /setTimeout|setInterval/, /['"]filter['"]|style\.filter|feGaussianBlur|<filter/, /innerHTML/, /eval\(|new Function/, /\bfetch\(/, /@keyframes|transition/]) {
      assert.doesNotMatch(q, verboten);
    }
  }
  assert.doesNotMatch(m, /\b(document|window|location|XMLHttpRequest|localStorage)\b/, 'hausmodell.mjs rechnet nur');
  assert.deepEqual([...m.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((x) => x[1]), ['./modell.mjs', './bewegung.mjs', './speicher3dmodell.mjs']);
  assert.deepEqual([...h.matchAll(/\bimport\b[^;]*from\s+'([^']+)'/g)].map((x) => x[1]), ['./hausmodell.mjs', './bewegung.mjs']);
  // bewegt wird je Bild über transform und opacity (und visibility zum Verbergen), aus bewege() der Übersicht
  const bew = h.slice(h.indexOf('export function bewege('), h.indexOf('export function teile('));
  const attr = [...bew.matchAll(/setze\([^,]+, '([a-z-]+)'/g)].map((x) => x[1]);
  assert.deepEqual([...new Set(attr)].sort(), ['opacity', 'transform', 'visibility']);
  const s = ohneKommentare(lies('stern.mjs'));
  assert.equal((s.match(/Haus\.bewege\(/g) || []).length, 1);
  const sb = s.slice(s.indexOf('export function bewege('), s.indexOf('function zeige3d('));
  assert.match(sb, /if \(S\.hausAn\) Haus\.bewege\(S\.haus, T, stufe, dt, S\.wG\);/);
  assert.match(sb, /if \(!S\.hausAn && !S\.d3 && !S\.ohne3d && !S\.d3sperre\) starte3d\(\);/, 'im Haus keine Bühne');
  // localStorage nur über die geschützten Hilfen des Modells
  assert.equal((s.match(/localStorage/g) || []).length, 1);
  assert.match(s, /const speicher = \(\) => window\.localStorage;/);
  // stil.css: weiter keine CSS-Bewegung
  assert.doesNotMatch(ohneKommentare(lies('stil.css')), /transition|animation|@keyframes/);
});
