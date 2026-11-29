# energie-tablet

Kleiner Node.js-Dienst (Node 22+, ohne fremde Pakete). Er sammelt Werte aus evcc, der WP-App und TeslaBtle im Heimnetz und liefert daraus eine Anzeige für ein Wand-Tablet. Er liest nur: bei der WP-App und TeslaBtle mit GET-Abrufen, bei evcc als Abonnent am MQTT-Broker. Er veröffentlicht nie etwas und braucht keine Verbindung ins Internet.

## Quellen

- evcc über MQTT (`mqtt` in den Einstellungen): eigener Klient für MQTT 3.1.1 (`src/mqtt.js`), der nur CONNECT, SUBSCRIBE (QoS 0), PINGREQ und DISCONNECT sendet. Abonniert werden `<wurzel>/updated`, `<wurzel>/status`, `<wurzel>/site/#`, `<wurzel>/loadpoints/#`, `<wurzel>/vehicles/#`; `src/quellen/evccmqtt.js` baut daraus ein Objekt in der Form von `/api/state` (Einstellungen von evcc unter `site/` wie `config`, `mqtt`, `influx` … werden nie gespeichert). evcc gilt als da, wenn eine Nachricht frisch veröffentlicht wurde oder `updated` höchstens 30 s alt ist; gespeicherte („retained“) Werte allein zählen nicht. Ohne Nachricht länger als 30 s: „evcc antwortet nicht seit HH:MM“. Neu verbinden nach 1, 2, 4 … höchstens 30 s.
- evcc per HTTP (`GET /api/state`, alle 5 s) nur noch als Rückweg, wenn `mqtt` fehlt.
- WP-App (`GET /api/v1/zustand`, alle 30 s): Außen- und Raumtemperaturen, Bewölkung für das Wetter im Kopf.
- TeslaBtle (TeslaBleHttpProxy, `GET /api/proxy/1/status`, alle 60 s): Ladestand und Reichweite der Autos. Der Dienst ruft bei TeslaBtle nur diese Status-Auskunft ab; sie liefert den zuletzt gelesenen Stand samt Zeit, ohne das Auto anzusprechen oder zu wecken. Nie `vehicle_data`, `wakeup` oder ein POST (die gingen per Bluetooth ans Auto).

Je Auto gilt die Rangfolge: 1. TeslaBtle, wenn der Stand des Autos höchstens 30 Minuten alt und nicht mehr als 60 s in der Zukunft ist; 2. evcc, wenn das Auto angesteckt ist; 3. der ältere Stand von TeslaBtle, in der Anzeige grau mit „Stand HH:MM“ (`alt`, `stand_t` im Stand); 4. keine Werte. TeslaBtle selbst gilt als veraltet, wenn die letzte gute Antwort älter als 5 Minuten ist.

Wetter im Kopf (`wetter` in `/api/stand`: `temp`, `wolken`, `tag`, `alt` oder `null`): Symbol, Außentemperatur und „klar“ (unter 20 % Bewölkung), „wolkig“ (20 bis 70 %) oder „bedeckt“ (darüber). Tag, wenn die Solarprognose von evcc im laufenden Zeitfenster über 0 W liegt, ohne Prognose 7 bis 18 Uhr; nachts Mond statt Sonne. Älter als eine Stunde: grau wie die Außentemperatur.

Fahrzeugbilder: `seite/bild/model3.png` und `seite/bild/modely.png` (freigestellt), ausgeliefert unter `/bild/<name>.png`; ein anderer Bildname zeigt einen gezeichneten Umriss.

## Einstellungen

Datei `config.json` (im Container `/config/config.json`, sonst Pfad in der Umgebungsvariablen `EINSTELLUNGEN`); Vorlage `config.beispiel.json`; `src/einstellungen.js` prüft sie beim Laden, Meldungen nennen nur Schlüsselpfade.

- `mqtt` (optional): `host` (IPv4, Pflicht), `port` (Pflicht), `benutzer` (optional, leer = ohne Anmeldung), `evcc` (Themenwurzel, Vorgabe `evcc`). Das Passwort steht nie in der Datei, nur in der Umgebungsvariablen `MQTT_PASSWORT` (wird nur mit Benutzer gesendet). Ist `mqtt` da, ist `quellen.evcc` nicht nötig.
- `quellen`: `wpapp`, `teslable` und (ohne `mqtt`) `evcc` als `http://Rechner:Port`.
- `autos`: je Auto `name`, `bild` (`model3`, `modely`) und `modell`: ein Zeichen `A-Z`/`0-9`, die 4. Stelle der Fahrgestellnummer (Tesla: `3`, `Y`, `S`, `X`); so wird das Auto in der Antwort von TeslaBtle gefunden. Fahrgestellnummern selbst stehen nirgends in den Einstellungen, im Stand oder im Protokoll.
- Ein altes `bilder_holen` wird nicht beanstandet und nicht mehr gebraucht.

Tests: `npm test`

Proben: `werkzeuge/quellen_nachbildung.js <http-port> [<mqtt-port>]` bildet die Quellen auf 127.0.0.1 nach, mit `<mqtt-port>` auch einen kleinen Broker, der `test/vorlagen/evcc_mqtt.json` abspielt und `updated` weiterzählt. `werkzeuge/standbild.sh` (Bilder Tag, Nacht, laufender Dienst, Broker weg) und `werkzeuge/video.sh` nutzen ihn; lokale Läufe nur mit Quellen auf 127.0.0.1.

## Container

`Dockerfile` baut das Image ohne Netz (`git archive <Commit> | docker build --network none --build-arg COMMIT=<Commit> -t energie-tablet:<Tag> -`): Basis `node:22-bookworm-slim` mit Digest, Benutzer `app` (UID/GID 10001), nur `package.json`, `src/` und `seite/` (mit den Fahrzeugbildern), `VOLUME /data`, Port 8091, Healthcheck mit `src/gesund.js`. Einen Init-Prozess bringt das Image nicht mit; `compose.beispiel.yaml` setzt `init: true`. Die Einstellungen liegen im Container unter `/config/config.json` (nur lesend).

`compose.beispiel.yaml` ist die Compose-Datei mit Beispieladresse (`192.0.2.10`): Port nur an die LAN-Adresse, Dateisystem nur lesend, keine Fähigkeiten, 128 MB Speicher ohne Swap. Eingespielt wird mit dem Paket `nas-container/energie-tablet` (Skript `einspielen_tablet.sh`, Anleitung dort in `LIESMICH.md`), nicht von Hand.
