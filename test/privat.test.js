'use strict';
// Private Daten in Anleitungen und Werkzeugen (ergänzt die Adressprüfung über das ganze Repo in test/einstellungen.test.js): README.md, UEBERNAHME.md und alles unter werkzeuge/ (Skripte, LIESMICH) gehen mit
// dem Repo an Fremde. Darin darf nichts stehen, was das Ursprungs-Haus erkennen lässt: keine Adressen des Hausnetzes, keine Pfade mit
// Benutzernamen, keine Seriennummern, Fahrgestellnummern oder Kennungen, keine Zugangsdaten, Koordinaten, Kalender-Adressen oder
// E-Mail-Adressen. Platzhalter wie <NAS-IP>, <ARBEIT>, password=<…> sind erlaubt. Die Prüfung nennt Fundstellen, nie den Wert.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WURZEL = path.join(__dirname, '..');
const TEXT = /\.(md|py|sh|js|mjs|json|txt|html)$/;
function dateien(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory()
    ? dateien(path.join(d, e.name)) : TEXT.test(e.name) ? [path.join(d, e.name)] : []));
}
const PRUEFEN = ['README.md', 'UEBERNAHME.md'].map((f) => path.join(WURZEL, f)).concat(dateien(path.join(WURZEL, 'werkzeuge')));

// Muster: Name → regulärer Ausdruck (global); bei VIN zusätzlich Ziffer und Buchstabe verlangt
const MUSTER = {
  'Adresse im Hausnetz (10.x.x.x)': /\b10\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g,
  'Adresse im Hausnetz (192.168.x.x)': /\b192\.168\.\d{1,3}\.\d{1,3}\b/g,
  'Adresse im Hausnetz (172.16–31.x.x)': /\b172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}\b/g,
  'Pfad mit Benutzernamen': /(?:\/home\/|\/Users\/|[A-Z]:\\Users\\)[^\s/\\]+/g,
  'MAC-Adresse': /\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi,
  'Seriennummer Victron (HQ…)': /\bHQ\d{4}[A-Z0-9]{5}\b/g,
  'Kennung (12 Hex, z. B. VRM)': /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{12}\b/g,
  'Seriennummer Mikrowechselrichter (12 Ziffern)': /\b1\d{11}\b/g,
  'Fahrgestellnummer': /\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-HJ-NPR-Z])[A-HJ-NPR-Z0-9]{17}\b/g,
  'Zugangsdaten mit Wert': /\b(?:passwor[dt]|passwd|token|api_?key|secret|pin)=(?![<$({…*[])[^\s&"'`),]+/gi, // [ = Muster im Code
  'Zugangsdaten in JSON': /"(?:passwor[dt]|token|api_?key|secret)"\s*:\s*"(?![<$])[^"]+"/gi,
  'Koordinaten': /\b(?:latitude|longitude|lat|lon|lng)\s*[=:]\s*-?\d{1,3}\.\d+/gi,
  'Koordinatenpaar': /\b-?[1-8]\d\.\d{4,},\s*-?1?\d{1,2}\.\d{4,}\b/g,
  'Kalender-Abo': /webcal:\/\/|https?:\/\/(?!127\.0\.0\.1|localhost)[^\s)`'"<>]+\.ics\b/gi, // Nachbildung auf 127.0.0.1 erlaubt
  'E-Mail-Adresse': /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi,
  'Name im Hausnetz': /\b[\w-]+\.(?:fritz\.box|home\.arpa|lan|local)\b/gi,
};

test('Anleitungen und Werkzeuge enthalten keine privaten Daten des Ursprungs-Hauses', () => {
  assert.ok(PRUEFEN.length > 20, 'Dateien gefunden');
  const funde = [];
  for (const f of PRUEFEN) {
    const zeilen = fs.readFileSync(f, 'utf8').split('\n');
    zeilen.forEach((z, i) => {
      for (const [name, re] of Object.entries(MUSTER)) {
        re.lastIndex = 0;
        if (re.test(z)) funde.push(`${path.relative(WURZEL, f)}:${i + 1} ${name}`);
      }
    });
  }
  assert.deepEqual(funde, []);
});

test('Prüfmuster greifen (Gegenproben mit erdachten Werten) und lassen Platzhalter durch', () => {
  const trifft = (name, text) => { const re = MUSTER[name]; re.lastIndex = 0; return re.test(text); };
  // erdachte Adresse zur Laufzeit zusammengesetzt: test/einstellungen.test.js verbietet sie wörtlich im ganzen Repo
  assert.ok(trifft('Adresse im Hausnetz (192.168.x.x)', `http://${['192', '168', '0', '20'].join('.')}:8080`));
  assert.ok(trifft('Adresse im Hausnetz (10.x.x.x)', 'host 10.1.2.3'));
  assert.ok(trifft('Pfad mit Benutzernamen', 'cd /home/jemand/projekt'));
  assert.ok(trifft('Kennung (12 Hex, z. B. VRM)', 'N/a1b2c3d4e5f6/system'));
  assert.ok(trifft('Fahrgestellnummer', 'VIN 5YJ3E1EA0KF000000'));
  assert.ok(trifft('Zugangsdaten mit Wert', '?cmd=screenOn&password=geheim1'));
  assert.ok(trifft('Koordinaten', 'latitude=50.1234'));
  assert.ok(trifft('Kalender-Abo', 'https://example.org/abfall/abc.ics'));
  assert.ok(trifft('E-Mail-Adresse', 'jemand@example.org'));
  assert.ok(!trifft('Zugangsdaten mit Wert', 'password=<FULLY_PASSWORT>'));
  assert.ok(!trifft('Zugangsdaten mit Wert', 'token=<Token>'));
  assert.ok(!trifft('Adresse im Hausnetz (192.168.x.x)', 'http://<NAS-IP>:8091/ (Hausnetz 192.168/16)'));
  assert.ok(!trifft('Pfad mit Benutzernamen', '<ARBEIT>/wallbox/modell'));
  assert.ok(!trifft('Kennung (12 Hex, z. B. VRM)', 'Commit 900a363'));
  assert.ok(!trifft('Kalender-Abo', 'ABFALL_ADRESSE="http://127.0.0.1:$P/abfall.ics"'));
  assert.ok(!trifft('Zugangsdaten mit Wert', '/&password=[^&]+$/'));
});
