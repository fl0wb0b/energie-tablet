# energie-tablet

Kleiner Node.js-Dienst (Node 22+, ohne fremde Pakete). Er sammelt Werte aus evcc, der WP-App und dem EV-Proxy im Heimnetz und liefert daraus eine Anzeige für ein Wand-Tablet. Er macht nur GET-Abrufe.

Einstellungen: `einstellungen.beispiel.json` kopieren und anpassen; `src/einstellungen.js` prüft sie beim Laden.

Tests: `npm test`
