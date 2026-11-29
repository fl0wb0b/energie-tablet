# energie-tablet

Kleiner Node.js-Dienst (Node 22+, ohne fremde Pakete). Er sammelt Werte aus evcc, der Wärmepumpe (HeishaMon), der WP-App und TeslaBtle im Heimnetz und liefert daraus eine Anzeige für ein Wand-Tablet. Er liest nur: bei der WP-App und TeslaBtle mit GET-Abrufen, bei evcc und der Wärmepumpe als Abonnent am MQTT-Broker. Er veröffentlicht nie etwas und braucht keine Verbindung ins Internet.

## Quellen

- evcc über MQTT (`mqtt` in den Einstellungen): eigener Klient für MQTT 3.1.1 (`src/mqtt.js`), der nur CONNECT, SUBSCRIBE (QoS 0), PINGREQ und DISCONNECT sendet. Abonniert werden `<wurzel>/updated`, `<wurzel>/status`, `<wurzel>/site/#`, `<wurzel>/loadpoints/#`, `<wurzel>/vehicles/#`; `src/quellen/evccmqtt.js` baut daraus ein Objekt in der Form von `/api/state` (Einstellungen von evcc unter `site/` wie `config`, `mqtt`, `influx` … werden nie gespeichert). evcc gilt als da, wenn eine Nachricht frisch veröffentlicht wurde oder `updated` höchstens 30 s alt ist; gespeicherte („retained“) Werte allein zählen nicht. Ohne Nachricht länger als 30 s: „evcc antwortet nicht seit HH:MM“. Neu verbinden nach 1, 2, 4 … höchstens 30 s.
- Wärmepumpe über dieselbe MQTT-Verbindung (`src/quellen/wpmqtt.js`): genau die Themen `<wp>/main/Main_Outlet_Temp`, `Main_Inlet_Temp`, `Outside_Temp`, `Compressor_Freq`, `DHW_Temp`, `Defrosting_State`, `ThreeWay_Valve_State`, `Heatpump_State`, `Operating_Mode_State` und die Arbeitszahl am Thema `<cop>`; nichts sonst wird gespeichert. Ohne Nachricht unter `<wp>/main/` seit 660 s gelten die Werte als alt (grau). Ohne `mqtt` sind sie `null`.
- Zellspannungen des Akkus (`venus` in den Einstellungen): zweite Verbindung mit demselben Klienten zum Broker der Victron-Anlage (Venus OS), ohne Anmeldung, nur abonniert. Genau `N/+/battery/<akku>/System/MinCellVoltage`, `…/System/MaxCellVoltage` und `…/Dc/0/Voltage` (`src/quellen/venus.js`); die Kennung der Anlage steht als `+` im Abo und wird nie gespeichert. Nutzlast `{"value": 3.312}`; Zelle außerhalb 0 bis 5 V bzw. gesamt außerhalb 0 bis 100 V ist `null`. Die Werte kommen nur bei Änderung (nicht gespeichert); 120 s ohne Nachricht: alt (grau). Ohne `venus` oder ohne Verbindung `null`, keine Meldung in der Fußzeile; die übrige Anzeige hängt nie an diesem Broker. Ein Wachhalte-Befehl an die Anlage wird nie gesendet (der Klient kann nichts veröffentlichen); es kommen also nur Werte, solange jemand anders die Anlage wach hält.
- evcc per HTTP (`GET /api/state`, alle 5 s) nur noch als Rückweg, wenn `mqtt` fehlt.
- WP-App (`GET /api/v1/zustand`, alle 30 s): Außen- und Raumtemperaturen, Bewölkung für das Wetter im Kopf; Luftfeuchte (`rh`), Wind (`wind`) und Taupunkt (`taupunkt`) für die Wetter-Ansicht.
- TeslaBtle (TeslaBleHttpProxy, `GET /api/proxy/1/status`, alle 60 s): Ladestand und Reichweite der Autos. Der Dienst ruft bei TeslaBtle nur diese Status-Auskunft ab; sie liefert den zuletzt gelesenen Stand samt Zeit, ohne das Auto anzusprechen oder zu wecken. Nie `vehicle_data`, `wakeup` oder ein POST (die gingen per Bluetooth ans Auto).

Je Auto gilt die Rangfolge: 1. TeslaBtle, wenn der Stand des Autos höchstens 30 Minuten alt und nicht mehr als 60 s in der Zukunft ist; 2. evcc, wenn das Auto angesteckt ist; 3. der ältere Stand von TeslaBtle, in der Anzeige grau mit „Stand HH:MM“ (`alt`, `stand_t` im Stand); 4. keine Werte. TeslaBtle selbst gilt als veraltet, wenn die letzte gute Antwort älter als 5 Minuten ist.

Wetter im Kopf (`wetter` in `/api/stand`: `temp`, `wolken`, `tag`, `alt` oder `null`): Symbol, Außentemperatur und „klar“ (unter 20 % Bewölkung), „wolkig“ (20 bis 70 %) oder „bedeckt“ (darüber). Tag, wenn die Solarprognose von evcc im laufenden Zeitfenster über 0 W liegt, ohne Prognose 7 bis 18 Uhr; nachts Mond statt Sonne. Älter als eine Stunde: grau wie die Außentemperatur.

Farben: Grün gibt ab, Orange nimmt auf. Beim Akku gilt (Wunsch des Nutzers): lädt = Grün mit Pfeil nach oben, entlädt = Orange mit Pfeil nach unten – Ring, Speiche, Pfeil und Detailansicht.

## Detailansichten

Tippen auf einen Ring (PV, Speicher, Netz, Wärmepumpe, Wallbox, Haus) oder ein Auto öffnet dessen Ansicht: das Element wächst an seinen Platz, die Übersicht tritt zurück, die Werte bauen sich gestaffelt auf (nur `transform` und `opacity`). Zurück mit dem Zeichen oben links, durch Tippen ins Leere, nach 60 s ohne Berührung und wenn der Bildschirm ausgeht. Eine offene Ansicht läuft mit neuen Ständen mit; „ohne Verbindung“ und „Werte werden geholt“ gelten auch dort. Stufe `aus`: Ansicht ohne Bewegung; `ruhig`: ohne Schmuck-Schleifen.

Tippen auf das Wetter im Kopf (Symbol, Temperatur und Wort, so hoch wie der Kopf) öffnet die Ansicht „Wetter“: das Symbol wächst zu einem Ring mit der Temperatur, daneben der Temperaturverlauf von evcc (`forecast.temperature`) von jetzt bis zum Ende der Vorhersage mit höchstem und tiefstem Wert, darunter je Tag (heute, morgen, übermorgen, ein vierter, wenn die Vorhersage ihn ganz enthält) tiefste und höchste Temperatur und der erwartete Sonnenertrag (`forecast.solar`). Jetzt: Luftfeuchte, Wind, Taupunkt, Bewölkung aus der WP-App. Niederschlag gibt es in den Daten nicht. Ohne evcc: nur „Jetzt“, Ring mittig.

Speicher mit `venus`: unter dem Ring bzw. in der zweiten Reihe „Zelle min“, „Zelle max“ (V, drei Stellen), „Abstand“ (mV) und „Spannung“ (V); ohne `venus` wie bisher.

Daten: `detail` in `/api/stand` (`src/detail.js`) mit `autos` (je Name), `speicher` (mit `zelle_min_v`, `zelle_max_v`, `spannung_v`, `zellen_alt`), `wp`, `pv`, `netz`, `wallbox` (Liste je Ladepunkt aus `ladepunkte.wallbox`), `haus`, `wetter` (`temp`, `wolken`, `rh`, `wind`, `taupunkt`, `alt`, `tag`, `verlauf` in Stunden ab jetzt, `hoch`, `tief`, `tage` mit `beginn`, `min_c`, `max_c`, `sonne_wh`); was es nicht gibt, ist `null`. Energie in Wh, Zeiten in ms, Verläufe in Stunden ab jetzt. „heute“ kommt aus dem Tageszähler (`src/tageszaehler.js`): Leistung × Zeit bei jedem Lauf von `stand.baue` (der Dienst baut den Stand dafür zusätzlich alle 10 s), Lücken über 60 s zählen nicht, Mitternacht beginnt bei 0, Stand jede Minute in `<daten.ordner>/tageszaehler.json`; hat er den Tag nicht ab Mitternacht gesehen, steht `seit` dabei und die Seite schreibt „seit HH:MM“.

Aufbereitung für die Seite: `seite/detailmodell.mjs` (reine Funktionen), Zeichnung und Bewegung: `seite/detail.mjs`. Für Standbilder (nur mit `VORLAGEN=1`, zusammen mit `?vorlage=`): `?zeige=<art>[,<art>]` (`speicher`, `wp`, `pv`, `netz`, `wallbox`, `haus`, `wetter`, `auto:<Name>`), mit `#t=<s>` und `&ablauf=1` (je Ansicht 4 s: öffnen bei 0,5 s, zurück bei 3,0 s).

Fahrzeugbilder: `seite/bild/model3.png` und `seite/bild/modely.png` (freigestellt), ausgeliefert unter `/bild/<name>.png`; ein anderer Bildname zeigt einen gezeichneten Umriss.

## Einstellungen

Datei `config.json` (im Container `/config/config.json`, sonst Pfad in der Umgebungsvariablen `EINSTELLUNGEN`); Vorlage `config.beispiel.json`; `src/einstellungen.js` prüft sie beim Laden, Meldungen nennen nur Schlüsselpfade.

- `mqtt` (optional): `host` (IPv4, Pflicht), `port` (Pflicht), `benutzer` (optional, leer = ohne Anmeldung), `evcc` (Themenwurzel, Vorgabe `evcc`), `wp` (Themenwurzel von HeishaMon, Vorgabe `panasonic_heat_pump`), `cop` (Thema der Arbeitszahl, Vorgabe `panasonic/cop`). Das Passwort steht nie in der Datei, nur in der Umgebungsvariablen `MQTT_PASSWORT` (wird nur mit Benutzer gesendet). Ist `mqtt` da, ist `quellen.evcc` nicht nötig.
- `venus` (optional): `host` (IPv4), `port`, `akku` (Instanz des Akkus, ganze Zahl), alle Pflicht. Die Kennung der Anlage gehört nicht hierher.
- `quellen`: `wpapp`, `teslable` und (ohne `mqtt`) `evcc` als `http://Rechner:Port`.
- `ladepunkte`: `wp` (Ladepunkt der Wärmepumpe in evcc), `wallbox` (Liste), optional `warmwasser` (z. B. `BWWP`, für die Aufteilung in der Ansicht Haus).
- `autos`: je Auto `name`, `bild` (`model3`, `modely`) und `modell`: ein Zeichen `A-Z`/`0-9`, die 4. Stelle der Fahrgestellnummer (Tesla: `3`, `Y`, `S`, `X`); so wird das Auto in der Antwort von TeslaBtle gefunden. Fahrgestellnummern selbst stehen nirgends in den Einstellungen, im Stand oder im Protokoll.
- Ein altes `bilder_holen` wird nicht beanstandet und nicht mehr gebraucht.

Tests: `npm test`

Proben: `werkzeuge/quellen_nachbildung.js <http-port> [<mqtt-port>]` bildet die Quellen auf 127.0.0.1 nach, mit `<mqtt-port>` auch einen kleinen Broker, der `test/vorlagen/evcc_mqtt.json`, `wp_mqtt.json` und `venus_mqtt.json` (Zellspannungen, erdachte Kennung) abspielt und `updated` weiterzählt. `werkzeuge/standbild.sh` (Bilder Tag, Nacht, laufender Dienst, Broker weg), `werkzeuge/video.sh` und `werkzeuge/detail_bilder.sh` (Standbilder und Film der Detailansichten) nutzen ihn; lokale Läufe nur mit Quellen auf 127.0.0.1.

## Container

`Dockerfile` baut das Image ohne Netz (`git archive <Commit> | docker build --network none --build-arg COMMIT=<Commit> -t energie-tablet:<Tag> -`): Basis `node:22-bookworm-slim` mit Digest, Benutzer `app` (UID/GID 10001), nur `package.json`, `src/` und `seite/` (mit den Fahrzeugbildern), `VOLUME /data`, Port 8091, Healthcheck mit `src/gesund.js`. Einen Init-Prozess bringt das Image nicht mit; `compose.beispiel.yaml` setzt `init: true`. Die Einstellungen liegen im Container unter `/config/config.json` (nur lesend).

`compose.beispiel.yaml` ist die Compose-Datei mit Beispieladresse (`192.0.2.10`): Port nur an die LAN-Adresse, Dateisystem nur lesend, keine Fähigkeiten, 128 MB Speicher ohne Swap. Eingespielt wird mit dem Paket `nas-container/energie-tablet` (Skript `einspielen_tablet.sh`, Anleitung dort in `LIESMICH.md`), nicht von Hand.
