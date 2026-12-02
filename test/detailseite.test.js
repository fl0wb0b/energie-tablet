'use strict';
// Detailansichten im Quelltext: bewegt wird nur transform und opacity; ?zeige= nur zusammen mit einer Vorlage;
// der Entwurf mit festen Beispielwerten (beispiel.mjs) ist nicht im Repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');
const ohneKommentare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

test('Bewegung nur über transform und opacity (Schlüsselbilder), keine Filter, kein stroke-dashoffset, keine CSS-Übergänge', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const ERLAUBT = new Set(['transform', 'opacity', 'offset', 'duration', 'delay', 'easing', 'iterations', 'fill']);
  // Schlüsselbilder: jede Zeile mit anim(, schleife(, umkehrbar( oder .animate( sowie die gesammelten Drehbilder
  const zeilen = js.split('\n').filter((z) => /\b(anim|schleife|umkehrbar)\(o,|\.animate\(|\b(r|l|e|kf)\.push\(\{/.test(z) && !/^\s*function /.test(z));
  assert.ok(zeilen.length > 20, `${zeilen.length} Zeilen mit Bewegung gefunden`);
  for (const z of zeilen) {
    for (const [, k] of z.matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(ERLAUBT.has(k), `${k} in: ${z.trim()}`);
  }
  for (const verboten of [/['"]filter['"]|style\.filter|filter:/, /stroke-dashoffset/, /requestAnimationFrame/]) assert.doesNotMatch(js, verboten);
  const css = ohneKommentare(lies('stil.css'));
  assert.doesNotMatch(css, /transition|animation|filter/);
});

test('?zeige= gilt nur zusammen mit einer Vorlage (die es nur mit VORLAGEN=1 gibt) oder mit ?diagnose (Messung am Tablet)', () => {
  const d = ohneKommentare(lies('daten.mjs'));
  assert.match(d, /const mitVorlage = vorlage !== null && VORLAGE\.test\(vorlage\);/);
  assert.match(d, /Detail\.start\(mitVorlage \|\| diagnose\);/);
  assert.match(d, /const diagnose = parameter\.has\('diagnose'\);/);
  assert.equal((d.match(/Detail\.start\(/g) || []).length, 1);
  const det = ohneKommentare(lies('detail.mjs'));
  assert.match(det, /export function start\(erlaubt\) \{\s*if \(!erlaubt\) return;/);
});

test('beispiel.mjs (feste Werte des Entwurfs) ist nicht im Repo und wird nirgends geladen', () => {
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'seite', 'beispiel.mjs')));
  for (const n of fs.readdirSync(path.join(__dirname, '..', 'seite')).filter((x) => /\.(mjs|html)$/.test(x))) {
    assert.doesNotMatch(lies(n), /beispiel/, n);
  }
});

test('Bildschirm aus schließt die Ansicht; Stufe und Stand gehen an die Ansicht', () => {
  const d = ohneKommentare(lies('daten.mjs'));
  assert.match(d, /function ruhen\(\) \{\s*ruht = true;\s*detailZu\(\);/);
  assert.match(d, /Detail\.setzeStufe\(/);
  assert.match(d, /stufeAnDetail\(neu\)/);
  assert.match(d, /Detail\.setzeStand\(stand\)/);
  assert.match(d, /if \(Detail\.verdeckt\(\)\) bewegeKopf\(/);
});

test('Aufrufe an die Detailansicht stehen nur in geschützten Hüllen (try/catch), ein Wurf hält nichts an', () => {
  const q = lies('daten.mjs');
  for (const aufruf of ['Detail.setzeStufe(', 'Detail.zu(', 'Detail.setzeStand(']) {
    const stellen = q.split(aufruf).length - 1;
    assert.equal(stellen, 1, `${aufruf} nur einmal, in einer Hülle`);
    const i = q.indexOf(aufruf);
    const davor = q.slice(Math.max(0, i - 120), i);
    assert.match(davor, /try\s*\{[^}]*$/, `${aufruf} steht in try`);
  }
});

test('Zahl im Ring: jede Leistung im Ring wird auf die Breite des Rings angepasst (Luft links und rechts), auch beim Auffrischen', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const ringZahlen = js.match(/wert\(o, (?:ebene|hk), [^\n]*schluessel: '(haupt|cop)'[^\n]*\);/g) || [];
  // Speicher, Netz, PV, Haus und Wetter je zweimal: im Ring (Rückfall) und bei der 3D-Szene, beide im eigenen Kasten hk
  assert.equal(ringZahlen.length, 11, 'Speicher (Ring und Szene), PV (Ring und Szene), Netz (Ring und Szene), Wallbox, Haus (Ring und Szene), Wetter (Ring und Szene; die Wärmepumpe hat keinen großen Ring mehr)');
  for (const z of ringZahlen) assert.match(z, /passe: \d/, z);
  assert.match(js, /function passeZahl\(/);
  assert.match(js, /function setzeWert\(f, w, wortRing\) \{[^}]*passeZahl\(/);
});

test('Wetter-Ansicht: bewegt nur transform und opacity (auch Sonne und Wolken), keine Filter, keine Zeitgeber', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const von = js.indexOf('function himmelTeil(');
  const bis = js.indexOf('function kopfzeile(');
  assert.ok(von > 0 && bis > von, 'Abschnitt Wetter gefunden');
  const teil = js.slice(von, bis);
  assert.match(teil, /BAU\.wetter = /);
  const bewegt = teil.split('\n').filter((z) => /\b(anim|schleife|umkehrbar)\(o,|\.animate\(/.test(z));
  assert.ok(bewegt.length >= 5, `${bewegt.length} Zeilen mit Bewegung`);
  // Schlüsselbilder über mehrere Zeilen: alles zwischen [ und ] der Aufrufe
  for (const [, frames] of teil.matchAll(/(?:anim|schleife|umkehrbar)\(o, [^,]+, (\[[\s\S]*?\])\s*,\s*\{/g)) {
    for (const [, k] of frames.matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(['transform', 'opacity', 'offset'].includes(k), `${k} in ${frames}`);
  }
  for (const verboten of [/filter/, /stroke-dashoffset/, /requestAnimationFrame/, /setInterval/, /setTimeout/, /style\.(left|top|width|height)\s*=.*(\$\{|\+)/]) {
    assert.doesNotMatch(teil, verboten);
  }
});

test('Wetter im Kopf öffnet die Wetter-Ansicht (Tippfläche aus dem Umriss); das Kopf-Wetter wird dabei über opacity verborgen', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  assert.match(js, /const f = tippflaeche\(kopfWetter\(\)\);\s*if \(f && p\.x >= f\.x0 && p\.x <= f\.x1 && p\.y >= f\.y0 && p\.y <= f\.y1\) \{ oeffne\('wetter', null, false\); return; \}/);
  assert.match(js, /for \(const e of o\.ausKopf\) e\.style\.opacity = '0';/);
  assert.match(js, /function aufraeumen\(\) \{[\s\S]*?for \(const e of o\.ausKopf \|\| \[\]\) e\.style\.opacity = '';/);
  const stern = ohneKommentare(lies('stern.mjs'));
  assert.match(stern, /export function kopfWetter\(\)/);
});

test('Optimizer-Ansicht: bewegt nur transform und opacity (Rahmen wächst, Daten zeichnen sich von links), keine Zeitgeber; Tippen auf den ganzen Block öffnet sie', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const von = js.indexOf('function optSchaubild(');
  const bis = js.indexOf('function kopfzeile(');
  assert.ok(von > 0 && bis > von, 'Abschnitt Optimizer gefunden');
  const teil = js.slice(von, bis);
  assert.match(teil, /BAU\.optimizer = /);
  const bewegt = teil.split('\n').filter((z) => /\b(anim|schleife|umkehrbar)\(o,|\.animate\(/.test(z));
  assert.ok(bewegt.length >= 3, `${bewegt.length} Zeilen mit Bewegung`);
  for (const [, frames] of teil.matchAll(/(?:anim|schleife|umkehrbar)\(o, [^,]+, (\[[\s\S]*?\])\s*,\s*\{/g)) {
    for (const [, k] of frames.matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(['transform', 'opacity', 'offset'].includes(k), `${k} in ${frames}`);
  }
  for (const verboten of [/filter/, /stroke-dashoffset/, /requestAnimationFrame/, /setInterval/, /setTimeout/, /innerHTML/]) assert.doesNotMatch(teil, verboten);
  // Tippfläche: ganzer Block aus ORT.plan, öffnet „optimizer“
  const t = js.slice(js.indexOf('function treffer('), js.indexOf('let unten = null;'));
  assert.match(t, /const P = ORT\.plan;\s*if \(p\.x >= P\.x0 - 10 && p\.x <= P\.x1 \+ 20 && p\.y >= P\.y0 && p\.y <= P\.y1\) \{ oeffne\('optimizer', null, false\); return; \}/);
  // die Übersicht verbirgt beim Öffnen ihren Block (Gruppe aus stern.mjs)
  assert.match(teil, /o\.verbergen\.push\(T\.plan\.g\)/);
  assert.match(lies('stern.mjs'), /plan: \{ g: S\.opt \}/);
});

test('Bühne: touch-action none, damit das Wischen im Bereich „Schalten“ nicht vom Browser abgefangen wird; nichts auf der Seite rollt', () => {
  const css = ohneKommentare(lies('stil.css'));
  const regel = /#buehne\s*\{([^}]*)\}/.exec(css);
  assert.ok(regel, '#buehne-Regel');
  assert.match(regel[1], /touch-action:\s*none\s*;/);
  assert.doesNotMatch(css, /touch-action:\s*(manipulation|auto|pan-[a-z]+|pinch-zoom)/);
  // keine nötige Bewegung geht verloren: es gibt kein Rollen und kein Zoomen, nichts liest wheel/scroll/touch- oder gesture-Ereignisse
  assert.match(css, /html, body \{[^}]*overflow:\s*hidden/);
  for (const n of fs.readdirSync(path.join(__dirname, '..', 'seite')).filter((x) => /\.(mjs|html)$/.test(x))) {
    assert.doesNotMatch(ohneKommentare(lies(n)), /scrollTo|scrollBy|scrollIntoView|scrollTop|addEventListener\(\s*['"](wheel|scroll|touch[a-z]*|gesture[a-z]*)['"]/, n);
  }
});

test('Wärmepumpe: Anlagenbild statt Ring; bewegt nur transform und opacity (Lüfter in zwölf Stufen, Lichtpunkte), Schleifen nur über schleife(…, \'deko\', ruhend), keine Filter, keine Zeitgeber', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const von = js.indexOf('const WA = WP_ANLAGE;');
  const bis = js.indexOf('BAU.auto = ');
  assert.ok(von > 0 && bis > von, 'Abschnitt Wärmepumpe gefunden');
  const teil = js.slice(von, bis);
  assert.doesNotMatch(teil, /heldRing\(/, 'kein großer Ring mehr');
  for (const [, frames] of teil.matchAll(/(?:anim|schleife|umkehrbar)\(o, [^,]+, (\[[\s\S]*?\])\s*,\s*\{/g)) {
    for (const [, k] of frames.matchAll(/[{,]\s*([A-Za-z]+)\s*:/g)) assert.ok(['transform', 'opacity', 'offset'].includes(k), `${k} in ${frames}`);
  }
  for (const verboten of [/filter/, /blur/, /stroke-dashoffset/, /requestAnimationFrame/, /setInterval/, /setTimeout/, /innerHTML/, /\.animate\(/]) assert.doesNotMatch(teil, verboten);
  // endlose Bewegungen nur über schleife mit „deko“ und einem Ruhezustand: Lüfter und Lichtpunkte
  const schleifen = teil.match(/schleife\(o, [\s\S]*?\);/g) || [];
  assert.equal(schleifen.length, 2, 'Lüfter und Lichtpunkte');
  for (const z of schleifen) assert.match(z, /'deko',\s*\(\) => \{ [a-z]+\.style\.opacity = '0'; \}\);$/, z);
  // Lüfter: Bildblatt per translateX in zwölf Stufen, eine Flügelteilung in 0,5 s, im Fenster mit overflow hidden
  assert.match(teil, /easing: `steps\(\$\{L\.bilder\}\)`/);
  assert.match(js, /const WP_LUEFTER_MS = 500;/);
  assert.match(js, /const WP_PUNKT_MS = 2600;/);
  assert.match(js, /const WP_PUNKTE = 4;/);
  assert.match(lies('stil.css'), /\.d-luefter \{ overflow: hidden; \}/);
  // Bilder nur über die festen Wege; Öffnen aus dem Ring der Übersicht (umkehrbar), der Ring wird verborgen
  for (const b of ['anlage', 'anlage_aus', 'luefter']) assert.match(teil, new RegExp(`'/bild/wp/${b}\\.webp'`));
  assert.match(teil, /umkehrbar\(o, box, /);
  assert.match(teil, /o\.verbergen\.push\(\.\.\.K\.ring\)/);
  // Texte nur über textContent
  assert.match(teil, /\.textContent = x\.t;/);
});

test('Fertige Öffnen-Bewegungen werden abgenommen (Endzustand als Stil), Standbilder behalten ihre Bewegungen (Fire-Tablet, 02.12.2026)', () => {
  const js = ohneKommentare(lies('detail.mjs'));
  const anim = js.slice(js.indexOf('function anim('), js.indexOf('function schleife('));
  assert.match(anim, /if \(!o\.gefroren && a && typeof a\.addEventListener === 'function'\) a\.addEventListener\('finish', \(\) => abnehmen\(a\)\);/);
  const ab = js.slice(js.indexOf('function abnehmen('), js.indexOf('function schleife('));
  assert.match(ab, /a\.commitStyles\(\);/);
  assert.match(ab, /a\.cancel\(\);/);
  assert.ok(ab.indexOf('commitStyles') < ab.indexOf('cancel'), 'erst Endzustand festschreiben, dann abnehmen');
  assert.match(ab, /catch/);
  // Endlose Schleifen (schleife) bleiben unberührt
  const sch = js.slice(js.indexOf('function schleife('), js.indexOf('function schleife(') + 900);
  assert.doesNotMatch(sch, /abnehmen/);
});
