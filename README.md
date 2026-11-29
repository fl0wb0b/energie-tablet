# energie-tablet

Kleiner Node.js-Dienst (Node 22+, ohne fremde Pakete). Er sammelt Werte aus evcc, der WP-App und TeslaBtle im Heimnetz und liefert daraus eine Anzeige für ein Wand-Tablet. Er macht nur GET-Abrufe.

## Quellen

- evcc (`GET /api/state`, alle 5 s): Leistungen, Akku, Preis, Plan, Ladepunkte.
- WP-App (`GET /api/v1/zustand`, alle 30 s): Außen- und Raumtemperaturen.
- TeslaBtle (TeslaBleHttpProxy, `GET /api/proxy/1/status`, alle 60 s): Ladestand und Reichweite der Autos. Der Dienst ruft bei TeslaBtle nur diese Status-Auskunft ab; sie liefert den zuletzt gelesenen Stand samt Zeit, ohne das Auto anzusprechen oder zu wecken. Nie `vehicle_data`, `wakeup` oder ein POST (die gingen per Bluetooth ans Auto).

Je Auto gilt die Rangfolge: 1. TeslaBtle, wenn der Stand des Autos höchstens 30 Minuten alt ist; 2. evcc, wenn das Auto angesteckt ist; 3. der ältere Stand von TeslaBtle, in der Anzeige grau mit „Stand HH:MM“ (`alt`, `stand_t` im Stand); 4. keine Werte. TeslaBtle selbst gilt als veraltet, wenn die letzte gute Antwort älter als 5 Minuten ist.

Einstellungen: `einstellungen.beispiel.json` kopieren und anpassen; `src/einstellungen.js` prüft sie beim Laden. `quellen` hat die drei Adressen `evcc`, `wpapp`, `teslable`. Jedes Auto in `autos` braucht neben `name` und `bild` das Feld `modell`: ein Zeichen `A-Z`/`0-9`, die 4. Stelle der Fahrgestellnummer (Tesla: `3`, `Y`, `S`, `X`); so wird das Auto in der Antwort von TeslaBtle gefunden. Fahrgestellnummern selbst stehen nirgends in den Einstellungen, im Stand oder im Protokoll.

Tests: `npm test`

Lokale Läufe mit `"bilder_holen": false` in den Einstellungen starten, damit nichts aus dem Netz geholt wird (vorhandene Bilder in `<daten.ordner>/bilder/` werden weiter ausgeliefert).

## Container

`Dockerfile` baut das Image ohne Netz (`git archive <Commit> | docker build --network none --build-arg COMMIT=<Commit> -t energie-tablet:<Tag> -`): Basis `node:22-bookworm-slim` mit Digest, Benutzer `app` (UID/GID 10001), nur `package.json`, `src/` und `seite/`, `VOLUME /data`, Port 8091, Healthcheck mit `src/gesund.js`. Einen Init-Prozess bringt das Image nicht mit; `compose.beispiel.yaml` setzt `init: true`. Die Einstellungen liegen im Container unter `/config/einstellungen.json` (nur lesend), die Bilder unter `/data`.

`compose.beispiel.yaml` ist die Compose-Datei mit Beispieladresse (`192.0.2.10`): Port nur an die LAN-Adresse, Dateisystem nur lesend, keine Fähigkeiten, 128 MB Speicher ohne Swap. Eingespielt wird mit dem Paket `nas-container/energie-tablet` (Skript `einspielen_tablet.sh`, Anleitung dort in `LIESMICH.md`), nicht von Hand.
