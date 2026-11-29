'use strict';
// Die Seite erklärt dem WebView (Fully Kiosk), dass sie selbst dunkel ist; sonst hellt „force dark“ Flächen und Linien auf.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lies = (n) => fs.readFileSync(path.join(__dirname, '..', 'seite', n), 'utf8');

test('index.html kennzeichnet die Seite als dunkel', () => {
  assert.match(lies('index.html'), /<meta name="color-scheme" content="dark">/);
});

test('stil.css: color-scheme dark, schwarzer Grund, keine erzwungenen Farben', () => {
  const css = lies('stil.css');
  assert.match(css, /:root\s*\{\s*color-scheme:\s*dark;\s*\}/);
  assert.match(css, /html,\s*body\s*\{[^}]*background:\s*#000;[^}]*color:\s*#fff;/);
  assert.match(css, /svg[^{]*\{[^}]*forced-color-adjust:\s*none;/);
});
