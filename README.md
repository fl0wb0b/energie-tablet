# energie-tablet

Kleiner Node.js-Dienst (Node 22+, ohne fremde Pakete). Er sammelt Werte aus evcc, der WP-App und dem EV-Proxy im Heimnetz und liefert daraus eine Anzeige für ein Wand-Tablet. Er macht nur GET-Abrufe.

Einstellungen: `einstellungen.beispiel.json` kopieren und anpassen; `src/einstellungen.js` prüft sie beim Laden.

Tests: `npm test`

Lokale Läufe mit `"bilder_holen": false` in den Einstellungen starten, damit nichts aus dem Netz geholt wird (vorhandene Bilder in `<daten.ordner>/bilder/` werden weiter ausgeliefert).

## Container

`Dockerfile` baut das Image ohne Netz (`git archive <Commit> | docker build --network none --build-arg COMMIT=<Commit> -t energie-tablet:<Tag> -`): Basis `node:22-bookworm-slim` mit Digest, Benutzer `app` (UID/GID 10001), nur `package.json`, `src/` und `seite/`, `VOLUME /data`, Port 8091, Healthcheck mit `src/gesund.js`. Einen Init-Prozess bringt das Image nicht mit; `compose.beispiel.yaml` setzt `init: true`. Die Einstellungen liegen im Container unter `/config/einstellungen.json` (nur lesend), die Bilder unter `/data`.

`compose.beispiel.yaml` ist die Compose-Datei mit Beispieladresse (`192.0.2.10`): Port nur an die LAN-Adresse, Dateisystem nur lesend, keine Fähigkeiten, 128 MB Speicher ohne Swap. Eingespielt wird mit dem Paket `nas-container/energie-tablet` (Skript `einspielen_tablet.sh`, Anleitung dort in `LIESMICH.md`), nicht von Hand.
