'use strict';
// Lastfolge (nur mit Vorlagen, für Filme mit fester Zeit): welcher Stand gilt zur Zeit t und wie weit das Gleiten ist
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const laden = () => import('../seite/folge.mjs');
const ringe = (pv, haus) => ({ pv: { w: pv }, haus: { w: haus } });
const folge = {
  art: 'folge', T0: 7200, dauer: 12,
  basis: { ringe: ringe(1, 1), preis_ct: 30, autos: [{ name: 'A', laedt: false }] },
  staende: [
    { ab: -5, ringe: ringe(2000, 500) },
    { ab: 2, ringe: ringe(2600, 550), autos: [{ name: 'A', laedt: true }] },
    { ab: 7, ringe: ringe(1200, 1800) },
  ],
};

test('istFolge: nur Objekte mit art „folge“, Zahl T0 und Liste staende', async () => {
  const { istFolge } = await laden();
  assert.equal(istFolge(folge), true);
  for (const x of [null, {}, { art: 'folge', T0: 1 }, { art: 'stand', T0: 1, staende: [] }, { ringe: {} }, [1]]) assert.equal(istFolge(x), false);
});

test('folgeZurZeit: T = T0 + t, geltender Stand, Vorgänger und Anteil des Gleitens', async () => {
  const { folgeZurZeit } = await laden();
  const { GLEIT_S } = await import('../seite/bewegung.mjs');
  // vor dem ersten Wechsel: erster Stand, Gleiten längst fertig
  let z = folgeZurZeit(folge, 1);
  assert.equal(z.T, 7201);
  assert.equal(z.ziel.ringe.pv.w, 2000);
  assert.equal(z.ziel.preis_ct, 30); // Rest aus der Basis
  assert.equal(z.von, null);
  assert.equal(z.anteil, 1);
  // genau beim Wechsel: neuer Stand, Gleiten beginnt beim Vorgänger
  z = folgeZurZeit(folge, 2);
  assert.equal(z.ziel.ringe.pv.w, 2600);
  assert.equal(z.ziel.autos[0].laedt, true);
  assert.equal(z.von.ringe.pv.w, 2000);
  assert.equal(z.anteil, 0);
  z = folgeZurZeit(folge, 2 + GLEIT_S / 2);
  assert.ok(Math.abs(z.anteil - 0.5) < 1e-9);
  z = folgeZurZeit(folge, 5);
  assert.equal(z.anteil, 1);
  // vor dem ersten Stand (t sehr klein): erster Stand ohne Gleiten
  z = folgeZurZeit({ ...folge, staende: [{ ab: 3, ringe: ringe(5, 5) }, ...folge.staende.slice(1)] }, 0);
  assert.equal(z.ziel.ringe.pv.w, 5);
  assert.equal(z.von, null);
});

test('folgeZurZeit: rein rechnerisch, gleiche Zeit gibt dasselbe, die Folge bleibt unverändert', async () => {
  const { folgeZurZeit } = await laden();
  const vorher = JSON.stringify(folge);
  assert.deepEqual(folgeZurZeit(folge, 7.3), folgeZurZeit(folge, 7.3));
  assert.equal(JSON.stringify(folge), vorher);
});

test('Vorlage folge_last: ausgeglichene Bilanz je Stand, alle 5 s ein Stand, T0 7200', async () => {
  const { istFolge } = await laden();
  const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'vorlagen', 'folge_last.json'), 'utf8'));
  assert.equal(istFolge(f), true);
  assert.equal(f.T0, 7200);
  assert.equal(f.basis.detail, undefined);
  f.staende.forEach((s, i) => {
    const w = (id) => s.ringe[id].w;
    assert.equal(w('pv') + w('akku') + w('netz'), w('haus') + w('wp') + w('wall'), `Stand ${i}`);
    if (i > 0) assert.equal(s.ab - f.staende[i - 1].ab, i === 1 ? 7 : 5);
  });
});

test('Seite: die Lastfolge gibt es nur mit fester Zeit und Vorlage', () => {
  const d = fs.readFileSync(path.join(__dirname, '..', 'seite', 'daten.mjs'), 'utf8').replace(/\/\/[^\n]*/g, '');
  const i = d.indexOf('istFolge(');
  assert.ok(i > 0);
  // einziger Aufruf im Zweig für feste Zeit (if (festT !== null) { … })
  assert.equal(d.split('istFolge(').length, 2);
  assert.ok(d.lastIndexOf('if (festT !== null) {', i) > 0 && d.indexOf('} else if (vorlage !== null)', 0) > i);
});
