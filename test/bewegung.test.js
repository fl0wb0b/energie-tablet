'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const laden = () => import('../seite/bewegung.mjs');

// Punkte bei fester Last (erster Zustand zur Zeit T, wie ein Standbild): nur die sichtbaren Plätze, in Reihenfolge
async function punkteFest() {
  const { schritt, punkteAus, sichtbarePlaetze } = await laden();
  return (w, T, laenge, richtung) => {
    const z = schritt(null, { T, w, richtung });
    const an = sichtbarePlaetze(w);
    return punkteAus(z, w, laenge).filter((_, j) => an[j]);
  };
}

// Die Formel vor der Behebung (Ort = T · v), zum Vergleich
const WEG_ALT = (laenge) => laenge - 12;
function punkteAlt(w, T, laenge, richtung) {
  const anz = w > 60 ? Math.min(6, 2 + Math.floor(w / 1300)) : 0;
  const weg = WEG_ALT(laenge);
  const v = 38 + Math.min(130, w / 40);
  const aus = [];
  for (let i = 0; i < anz; i++) {
    let s = (((T * v + i * weg / anz) % weg) + weg) % weg;
    const deckkraft = Math.max(0, Math.min(1, Math.min(s, weg - s) / 14));
    if (richtung < 0) s = weg - s;
    aus.push({ s, deckkraft, radius: 4.2 + Math.min(1.8, w / 3500) });
  }
  return aus;
}

test('Punkte: Anzahl, Tempo, Richtung, Grenzen', async () => {
  const punkte = await punkteFest();
  assert.deepEqual(punkte(40, 3, 165, 1), []);
  assert.deepEqual(punkte(60, 3, 165, 1), []);
  assert.equal(punkte(700, 3, 165, 1).length, 2);
  assert.equal(punkte(2600, 3, 165, 1).length, 4);
  assert.equal(punkte(9000, 3, 165, 1).length, 6);
  const a = punkte(2000, 1.0, 165, 1), b = punkte(2000, 1.1, 165, 1), r = punkte(2000, 1.0, 165, -1);
  assert.ok(b[0].s !== a[0].s);
  assert.ok(a.every((p) => p.s >= 0 && p.s <= 165 && p.deckkraft >= 0 && p.deckkraft <= 1));
  assert.ok(Math.abs(a[0].s + r[0].s - 165) < 13); // Gegenrichtung spiegelt
  // Tempo 38 + w/40 Einheiten je Sekunde (2000 W: 88), Punkt 0 nach 0,1 s um 8,8 weiter
  assert.ok(Math.abs((b[0].s - a[0].s) - 8.8) < 1e-9);
  // Mehr Leistung, schneller und größer
  const p2 = punkte(6000, 1.1, 165, 1), p1 = punkte(6000, 1.0, 165, 1);
  assert.ok(p2[0].s - p1[0].s > b[0].s - a[0].s);
  assert.ok(punkte(6000, 1, 165, 1)[0].radius > punkte(100, 1, 165, 1)[0].radius);
  assert.ok(punkte(99999, 1, 165, 1)[0].radius <= 6.0001);
});

test('Punkte blenden an beiden Enden über 14 Einheiten ein und aus', async () => {
  const punkte = await punkteFest();
  const weg = 153;
  // Punkt 0 bei T=0 steht bei s=0: unsichtbar; nach 14 Einheiten voll da
  assert.equal(punkte(2000, 0, 165, 1)[0].deckkraft, 0);
  const v = 38 + 2000 / 40;
  assert.ok(Math.abs(punkte(2000, 7 / v, 165, 1)[0].deckkraft - 0.5) < 1e-9);
  assert.equal(punkte(2000, 14 / v, 165, 1)[0].deckkraft, 1);
  assert.ok(punkte(2000, (weg - 7) / v, 165, 1)[0].deckkraft < 0.51);
  // Verteilung: gleichmäßig über den Weg
  const p = punkte(2000, 0, 165, 1);
  assert.ok(Math.abs(p[1].s - p[0].s - weg / 3) < 1e-9);
});

test('Ruhende Punkte: gleichmäßig verteilt, gespiegelt bei Gegenrichtung', async () => {
  const { punkteStill } = await laden();
  assert.deepEqual(punkteStill(0, 165, 1), []);
  const p = punkteStill(3000, 165, 1), q = punkteStill(3000, 165, -1);
  assert.equal(p.length, 4);
  assert.ok(Math.abs(p[0].s + q[0].s - 153) < 1e-9);
  assert.ok(p.every((x) => x.deckkraft > 0 && x.deckkraft <= 1));
});

// ---------- Stetige Punkte: Phase je Speiche, feste Plätze, weiches Ein- und Ausblenden
const L = 165, WEG = 153, BILD = 1 / 60;
// Abstand zweier Orte auf dem Weg (über das Ende hinweg)
const abstand = (a, b) => { const d = Math.abs(a - b) % WEG; return Math.min(d, WEG - d); };
// Lauf über mehrere Bilder: eingabe(T) → {w, richtung}; Ergebnis: je Bild die Punkte und der Zustand
async function lauf(T0, bilder, eingabe, dt = BILD) {
  const { schritt, punkteAus } = await laden();
  let z = null;
  const aus = [];
  for (let n = 0; n <= bilder; n++) {
    const T = T0 + n * dt;
    const e = eingabe(T, n);
    z = schritt(z, { T, ...e });
    aus.push({ T, w: e.w, z, p: punkteAus(z, e.w, L) });
  }
  return aus;
}
// Kein sichtbarer Punkt springt: je Platz, der in zwei Bildern nacheinander zu sehen ist, höchstens Tempo · dt weiter
function pruefeStetig(folge, text) {
  for (let n = 1; n < folge.length; n++) {
    const a = folge[n - 1], b = folge[n];
    const dt = b.T - a.T;
    a.p.forEach((q, j) => {
      const r = b.p[j];
      if (q.deckkraft > 0 && r.deckkraft > 0) {
        assert.ok(abstand(q.s, r.s) <= 168 * Math.min(dt, 0.1) + 1e-6, `${text}: Platz ${j} springt in Bild ${n} um ${abstand(q.s, r.s)}`);
      }
      // auch die Deckkraft ändert sich nur weich (Rand: 168 · dt / 14, Blenden: höchstens doppelt dt / 0,4)
      assert.ok(Math.abs(q.deckkraft - r.deckkraft) <= 168 * dt / 14 + 2 * dt / 0.4 + 1e-6, `${text}: Platz ${j} blinkt in Bild ${n}`);
    });
  }
}

test('Plätze: 12 feste Plätze; sichtbar sind je Anzahl genau gleichmäßig verteilte', async () => {
  const { PLAETZE, sichtbarePlaetze } = await laden();
  assert.equal(PLAETZE.length, 12);
  assert.ok(PLAETZE.every((f, j) => f >= 0 && f < 1 && (j === 0 || f > PLAETZE[j - 1])));
  assert.deepEqual(sichtbarePlaetze(40), new Array(12).fill(false));
  for (const [w, anz] of [[700, 2], [1300, 3], [2600, 4], [5000, 5], [5200, 6], [9000, 6]]) {
    const f = PLAETZE.filter((_, j) => sichtbarePlaetze(w)[j]);
    assert.equal(f.length, anz, `${w} W`);
    f.forEach((x, i) => assert.ok(Math.abs(x - i / anz) < 1e-12, `${w} W Platz ${i}`));
  }
});

test('feste Last: dieselben Orte, Deckkraft und Größe wie bisher (Ort = T · v), auch bei großem T und Gegenrichtung', async () => {
  const punkte = await punkteFest();
  for (const w of [100, 700, 1999, 2600, 4000, 5500, 6000, 9000, 20000]) {
    for (const T of [0, 0.37, 3.3, 7200.4, 36000.07]) {
      for (const r of [1, -1]) {
        const neu = punkte(w, T, L, r), alt = punkteAlt(w, T, L, r);
        assert.equal(neu.length, alt.length);
        neu.forEach((p, i) => {
          assert.ok(Math.abs(p.s - alt[i].s) < 1e-6 || abstand(p.s, alt[i].s) < 1e-6, `${w} W, T ${T}, r ${r}, Punkt ${i}`);
          assert.ok(Math.abs(p.deckkraft - alt[i].deckkraft) < 1e-6);
          assert.equal(p.radius, alt[i].radius);
        });
      }
    }
  }
  // fester Lauf über viele Bilder: Phase = T · v bleibt (Summe statt Produkt)
  const f = await lauf(7200, 120, () => ({ w: 2000, richtung: 1 }));
  const ende = f[f.length - 1];
  const alt = punkteAlt(2000, ende.T, L, 1);
  ende.p.filter((p) => p.deckkraft > 0).forEach((p) => assert.ok(alt.some((q) => abstand(q.s, p.s) < 1e-6)));
});

test('stetiger Ort: kleine und große Änderung der Leistung zwischen zwei Bildern bei T = 2 h', async () => {
  for (const [von, nach] of [[2000, 2050], [2000, 1950], [550, 1800], [1200, 11000], [11000, 700]]) {
    const f = await lauf(7200, 90, (T, n) => ({ w: n < 30 ? von : nach, richtung: 1 }));
    pruefeStetig(f, `${von} → ${nach} W`);
    // vorher sprang der Ort bei derselben Änderung (T · Δv)
    const a = punkteAlt(von, f[29].T, L, 1)[0], b = punkteAlt(nach, f[30].T, L, 1)[0];
    assert.ok(abstand(a.s, b.s) > 168 / 60 + 1, `vorher kein Sprung bei ${von} → ${nach}?`);
  }
  // gleitende Leistung (wie daten.mjs, 0,9 s): in jedem Bild ein anderes w, nichts springt
  const { gleite } = await laden();
  const f = await lauf(7200, 120, (T, n) => ({ w: gleite(2600, 1200, (n - 20) / 54), richtung: 1 }));
  pruefeStetig(f, 'gleiten');
});

test('Anzahlwechsel: sichtbare Punkte bleiben, neue blenden in 0,4 s ein, alte aus', async () => {
  const { BLEND_S } = await laden();
  assert.equal(BLEND_S, 0.4);
  // 2000 W (3 Punkte) → 2600 W (4 Punkte): Platz 0 (Bruchteil 0) bleibt, 1/3 und 2/3 gehen, 1/4, 1/2, 3/4 kommen
  const f = await lauf(7200, 60, (T, n) => ({ w: n < 10 ? 2000 : 2600, richtung: 1 }));
  pruefeStetig(f, 'Anzahl 3 → 4');
  const deck = (n) => f[n].z.deck;
  assert.equal(deck(9)[0], 1);
  assert.equal(deck(10)[0], 1, 'der bleibende Platz bleibt voll');
  assert.ok(deck(11)[4] < 1 && deck(11)[4] > 0.9, 'Platz 1/3 blendet aus, nicht schlagartig');
  assert.ok(deck(11)[3] > 0 && deck(11)[3] < 0.1, 'Platz 1/4 blendet ein, nicht schlagartig');
  // nach 0,4 s (24 Bilder) ist der Wechsel durch
  assert.equal(deck(10 + 25)[4], 0);
  assert.equal(deck(10 + 25)[3], 1);
  assert.equal(f[40].p.filter((p, j) => f[40].z.deck[j] === 1).length, 4);
});

test('Richtungswechsel: erst blenden alle Punkte aus (alte Richtung läuft weiter), dann läuft die Speiche neu an', async () => {
  const f = await lauf(7200, 90, (T, n) => ({ w: n < 10 ? 1500 : 1600, richtung: n < 10 ? 1 : -1 }));
  pruefeStetig(f, 'Richtungswechsel');
  assert.equal(f[9].z.richtung, 1);
  // während des Ausblendens bleibt die alte Richtung, kein Punkt wird gespiegelt
  for (let n = 10; n < 10 + 23; n++) {
    assert.equal(f[n].z.richtung, 1, `Bild ${n}`);
    assert.ok(f[n].z.deck.some((d) => d > 0));
  }
  // dann alle aus, neue Richtung, wieder einblenden
  const k = f.findIndex((x) => x.z.richtung === -1);
  assert.ok(k > 10);
  assert.ok(f[k].z.deck.every((d) => d === 0));
  assert.ok(f[k].p.every((p) => p.deckkraft === 0), 'beim Umschalten ist nichts zu sehen');
  assert.ok(f[90].z.deck.filter((d) => d === 1).length === 3);
  // ab dem Umschalten laufen die Punkte vom Knoten weg: s wächst nicht mehr, sondern fällt
  const a = f[89].p.find((p, j) => f[89].z.deck[j] === 1);
  const j = f[89].p.indexOf(a);
  assert.ok(abstand(f[90].p[j].s, a.s) > 0 && (f[90].p[j].s < a.s || a.s < 10));
});

test('unter der Schwelle: Punkte blenden aus, statt zu verschwinden; darüber wieder ein', async () => {
  const f = await lauf(7200, 90, (T, n) => (n < 10 || n >= 50 ? { w: 2000, richtung: 1 } : { w: 40, richtung: 0 }));
  pruefeStetig(f, 'Schwelle');
  assert.ok(f[10].z.deck[0] > 0.9, 'nicht schlagartig weg');
  assert.ok(f[40].z.deck.every((d) => d === 0));
  assert.equal(f[50].z.richtung, 1, 'gleiche Richtung: kein Umweg über Ausblenden');
  assert.ok(f[51].z.deck[0] > 0 && f[51].z.deck[0] < 0.1);
});

test('dt ist begrenzt: nach Ruhen oder Aufwachen springt nichts; rückwärts laufende Zeit bewegt nichts', async () => {
  const { schritt, DT_MAX } = await laden();
  assert.equal(DT_MAX, 0.1);
  const z = schritt(null, { T: 100, w: 2000, richtung: 1 });
  const v = 38 + 2000 / 40;
  const nach = schritt(z, { T: 3700, w: 2000, richtung: 1 });
  assert.ok(Math.abs(nach.phase - z.phase - v * 0.1) < 1e-9);
  assert.equal(nach.T, 3700);
  const zurueck = schritt(nach, { T: 0.2, w: 2000, richtung: 1 });
  assert.equal(zurueck.phase, nach.phase);
  assert.equal(zurueck.T, 0.2);
  // ohne gültige Zeit bleibt der Zustand
  assert.equal(schritt(z, { T: undefined, w: 2000, richtung: 1 }), z);
  // der Zustand ist ein Wert: schritt ändert den alten nicht
  const kopie = JSON.stringify(z);
  schritt(z, { T: 100.05, w: 9000, richtung: -1 });
  assert.equal(JSON.stringify(z), kopie);
});

test('erster Zustand: ohne Richtung (Ring baut sich auf) ist nichts zu sehen; ohne Zustand keine Punkte', async () => {
  const { schritt, punkteAus } = await laden();
  assert.deepEqual(punkteAus(null, 2000, L), []);
  const z = schritt(null, { T: 0.5, w: 2000, richtung: 0 });
  assert.ok(punkteAus(z, 2000, L).every((p) => p.deckkraft === 0));
  // Aufbau fertig: die Punkte blenden ein
  const f = await lauf(0.5, 40, (T, n) => ({ w: 2000, richtung: n < 5 ? 0 : 1 }));
  pruefeStetig(f, 'Aufbau');
  assert.ok(f[40].z.deck.filter((d) => d === 1).length === 3);
});

test('gleite: Anfang, Ende, Mitte, Begrenzung', async () => {
  const { gleite } = await laden();
  assert.equal(gleite(0, 10, 0), 0); assert.equal(gleite(0, 10, 1), 10);
  assert.ok(gleite(0, 10, 0.5) > 4 && gleite(0, 10, 0.5) < 6);
  assert.equal(gleite(0.1, 0.3, 1), 0.3);
  assert.equal(gleite(2, 8, 5), 8); assert.equal(gleite(2, 8, -1), 2);
  assert.ok(gleite(10, 0, 0.3) < 10 && gleite(10, 0, 0.3) > 0);
});

test('stufe: Mittelwert der letzten 5 Sekunden unter 24 geht eine Stufe zurück', async () => {
  const { stufe } = await laden();
  assert.equal(stufe([30, 31, 29, 30, 30], 'voll'), 'voll');
  assert.equal(stufe([20, 22, 19, 21, 20], 'voll'), 'ruhig');
  assert.equal(stufe([10, 10, 10, 10, 10], 'ruhig'), 'aus');
  assert.equal(stufe([10, 10, 10, 10, 10], 'aus'), 'aus');
  assert.equal(stufe([20, 20], 'voll'), 'voll'); // zu wenig Messwerte
  assert.equal(stufe([5, 5, 5, 5, 40, 40, 40, 40, 40], 'voll'), 'voll'); // nur die letzten 5 zählen
  assert.equal(stufe([24, 24, 24, 24, 24], 'voll'), 'voll'); // genau 24 ist nicht darunter
  assert.equal(stufe([1, 1, 1, 1, 1], 'quatsch'), 'ruhig');
});

test('aufbau: je Ring um 0,1 s versetzt, 0,5 s lang', async () => {
  const { aufbau } = await laden();
  assert.equal(aufbau(0, 0), 0); assert.equal(aufbau(2, 5), 1);
  assert.equal(aufbau(0.15, 0), 0);
  assert.ok(Math.abs(aufbau(0.4, 0) - 0.5) < 1e-9);
  assert.ok(aufbau(0.4, 3) === 0);
  assert.equal(aufbau(0.65, 0), 1);
  assert.ok(aufbau(0.5, 1) < aufbau(0.5, 0));
});

test('Lüfter, Akku-Lauf, Atmen, Blitz, Lichtlauf', async () => {
  const { luefterWinkel, akkuBalken, atmen, blitz, lichtlauf } = await laden();
  assert.equal(luefterWinkel(100, 5), 0);
  assert.equal(luefterWinkel(0, 5), 0);
  assert.ok(Math.abs(luefterWinkel(1200, 1) - (150 + 200)) < 1e-9);
  assert.ok(luefterWinkel(1200, 2) >= 0 && luefterWinkel(1200, 2) < 360);
  // Akku: ohne Fluss nur der Ladestand; mit Fluss läuft ein Balken heller mit 2,6 Takten je Sekunde
  assert.equal(akkuBalken(1, 30, 0, 0), 1);
  assert.equal(akkuBalken(1, 30, 0, 2), 0.22);
  const hell = (T, rich) => [0, 1, 2].map((i) => akkuBalken(T, 90, rich, i));
  assert.deepEqual(hell(0, -1), [1, 1, 1]); // alle voll: Lauf nicht sichtbar, aber nie über 1
  const leer = (T, rich) => [0, 1, 2].map((i) => akkuBalken(T, 0, rich, i));
  assert.ok(leer(0, -1)[0] > leer(0, -1)[1]);
  assert.ok(leer(1 / 2.6 + 0.01, -1)[1] > leer(1 / 2.6 + 0.01, -1)[0]);
  assert.ok(leer(0, 1)[2] > leer(0, 1)[0]); // Gegenrichtung läuft von der anderen Seite
  assert.ok(Math.abs(akkuBalken(0, null, -1, 0) - 0.77) < 1e-9); // ohne Ladestand: Grundhelligkeit 0,22 plus Lauf
  assert.ok(Math.abs(atmen(0, 0) - 5.8) < 1e-9);
  assert.ok(atmen(1, 2) >= 5 && atmen(1, 2) <= 6.6);
  assert.ok(blitz(0.3) >= 0.1 && blitz(0.3) <= 1);
  const l = lichtlauf(0.7 * 0.5, 200);
  assert.ok(l.deckkraft > 0 && l.x >= 0 && l.x <= 200 - 26);
  assert.equal(lichtlauf(1.1 / 0.7, 200).deckkraft, 0);
  assert.equal(lichtlauf(0.1, 20).deckkraft >= 0, true);
});

test('zaehltMit: nur mit laufender Schleife und nach der Schonzeit', async () => {
  const { zaehltMit } = await laden();
  assert.equal(zaehltMit(10000, null, 3000), false); // keine Schleife (unsichtbar, vor dem ersten Stand)
  assert.equal(zaehltMit(10000, 8000, 3000), false); // Schonzeit
  assert.equal(zaehltMit(11000, 8000, 3000), true);
  assert.equal(zaehltMit(10000, undefined, 3000), false);
});

test('K1: Abruftakt – 1 s bis zum ersten Empfang nach dem Aufwachen, danach 5 s', async () => {
  const { abrufTakt } = await laden();
  assert.equal(abrufTakt(true), 1000);
  assert.equal(abrufTakt(false), 5000);
});

test('Wetter: Sonne dreht langsam, Wolke zieht leicht hin und her', async () => {
  const { sonneWinkel, wolkeZug } = await laden();
  assert.equal(sonneWinkel(0), 0);
  assert.ok(Math.abs(sonneWinkel(1) - 10) < 1e-9, '10° je Sekunde');
  assert.ok(sonneWinkel(100) >= 0 && sonneWinkel(100) < 360);
  assert.equal(wolkeZug(0), 0);
  for (const t of [0.5, 1.7, 3, 10, 99]) assert.ok(Math.abs(wolkeZug(t)) <= 2.5);
  assert.ok(Math.abs(wolkeZug(Math.PI / 2 / 0.9) - 2.5) < 1e-9);
});

test('Regen im Symbol fällt leicht: 0 bis 3 Einheiten je 0,9 s, blendet dabei aus; sonst still', async () => {
  const { regenFall } = await laden();
  assert.deepEqual(regenFall(0), { dy: 0, deckkraft: 1 });
  for (const t of [0.1, 0.45, 0.8, 5.3, 99.99]) {
    const f = regenFall(t);
    assert.ok(f.dy >= 0 && f.dy <= 3 && f.deckkraft >= 0.35 && f.deckkraft <= 1, String(t));
  }
  assert.ok(Math.abs(regenFall(0.45).dy - 1.5) < 1e-9);
  assert.ok(regenFall(0.8).deckkraft < regenFall(0.2).deckkraft);
  assert.deepEqual(regenFall(0.9), regenFall(0));
});
