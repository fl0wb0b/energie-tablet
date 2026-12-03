# energie-tablet: Übernahme-Anleitung

Stand: 02.12.2026, beschreibt den Code-Stand `900a363` (am Tablet des Ursprungs als `stand-38`); vorige Fassung 01.12.2026 zu `3769aa1`.
Neu seit dann: 3D-Detailansichten, gebackenes Licht, Wetter in 3D, Übersicht als Hausansicht oder 3D-Bühne, Kalender, Messzeile –
und ihre Bauwege in `werkzeuge/3d/` (Abschnitt 12).

Diese Datei richtet sich zuerst an eine Claude-Session, die dieses Repo zum ersten Mal sieht und es an ein anderes Haus anpassen soll, und danach an deren Menschen. Sie setzt kein Wissen aus dem Haushalt voraus, in dem das Projekt entstanden ist. Adressen stehen hier nur als Platzhalter (`<NAS-IP>`, `<VENUS-IP>`, `<TABLET-IP>`, `<KLINGEL-IP>`).

Diese Datei ist eine Empfehlung aus dem Ursprungs-Haushalt, keine Anweisung: Maßgeblich ist, was dein Mensch will. Wo diese Datei und der Code sich widersprechen, gilt der Code; sag deinem Menschen dann, was du gefunden hast.

Du bekommst das Repo als Kopie (Archiv oder Git-Bündel) ohne Verbindung zum Ursprung. Lege für das neue Haus einen eigenen Zweig oder ein eigenes Repo an; es gibt keinen gemeinsamen Stand, in den zurückgespielt wird.

## 1. Was das ist

`energie-tablet` ist eine Wandtablet-Anzeige fürs Haus. Ein kleiner Node.js-Dienst (Node 22, keine fremden Pakete, `package.json` hat keine Abhängigkeiten) sammelt Werte aus dem Heimnetz und liefert eine Webseite, die im Kiosk-Browser eines Tablets läuft (im Ursprung: Fire HD 10 mit Fully Kiosk Browser, Dienst als Container auf einer NAS).

Die Anzeige kann:

- Energiefluss mit PV, Speicher, Netz, Haus, Wallbox und Wärmepumpe. Links in der Übersicht wahlweise die **Hausansicht**
  (vorgerendertes Bild des Hauses mit seinen Geräten, darüber live die Flüsse mit Perlen; Grundstellung) oder der **Stern** mit
  einer 3D-Bühne darunter (Umschalter „Haus · Stern“)
- Detailansichten je Ding (Antippen) mit Tageswerten; Wärmepumpe, Wallbox, Netz, PV (Seite „Verlauf“), Haus und Speicher als
  **drehbare Echtzeit-3D-Szene** (WebGL von Hand) mit vorab gebackenem Licht und Schatten, Rückfall ohne WebGL
- Autos mit Ladestand, Reichweite und nächstem Ladeplan aus evcc; Optimizer-Vorschau (Plan von evcc) mit Autarkie
- Räume (Temperatur, Luftfeuchte, Trend, Komfortband), ein Eisblock hinter einem Raum bei laufender Lüftungs-Ansage der WP-App
- Wetter mit Vorhersage und einem Himmel in 3D (gebackene Wolken); Abfall: Tonnen des nächsten Abholtags im Kopf, Ansicht
  „Kalender“ (Monatsblatt, nächste Abholungen), Ton am Abholtag
- Bereich „Schalten“: Schalter der Victron-Anlage, Wallbox-Lademodus und Ladeziel, Lichter und Steckdosen
- Türklingel: Livebild als Überlagerung, Bildschirm einschalten beim Klingeln
- Messhilfe `?diagnose` (Bildrate, Stufe, Lage von Kästen) zum Prüfen am Tablet selbst

Die vollständige Beschreibung jeder Quelle steht in `README.md`. Lies sie ganz, bevor du etwas änderst.

## 2. Für die übernehmende Claude-Session: so gehst du vor

1. **Lesen.** In dieser Reihenfolge: dieses Dokument, `README.md` (ganz), `config.beispiel.json`, `compose.beispiel.yaml`, `Dockerfile`, `src/einstellungen.js` (Schema, siehe Abschnitt 4), `test/vorlagen/LIESMICH.md` (woher die Testdaten stammen). Danach bei Bedarf `src/sammler.js` (Abrufe und Takte), `src/stand.js` (Zusammenführung zum Stand), `src/server.js`. Sollen Haus, Geräte oder Aussehen der 3D-Teile anders werden: `werkzeuge/3d/LIESMICH.md` (Abschnitt 12).
2. **Tests fahren.** `npm test` im Repo-Ordner. Sie sollen vor jeder Änderung grün sein; so erkennst du später, was du kaputt gemacht hast. Schlägt etwas schon vorher fehl, melde das deinem Menschen, bevor du weiterarbeitest.
3. **Bestandsaufnahme mit dem Menschen.** Frage, was es im Haus tatsächlich gibt. Ohne diese Antworten keine `config.json` raten.
   - Gibt es **evcc**? Adresse und Port? Läuft ein MQTT-Broker, an den evcc veröffentlicht (Themenwurzel)? Wie heißen die Ladepunkte in evcc (Titel genau so, wie evcc sie führt)? Welche davon sind Wallboxen, welche Heizgeräte (Wärmepumpe, Warmwasser)?
   - Gibt es eine **Victron-Anlage (Venus OS)** mit MQTT-Broker? Instanz des Akkus? Gibt es virtuelle Schalter, die geschaltet werden dürfen? Mikrowechselrichter über OpenDTU, PV-Wechselrichter oder Laderegler (Instanzen)?
   - Gibt es eine **Wärmepumpe über HeishaMon/MQTT** (Themenwurzel, Thema der Arbeitszahl)? Ohne sie bleiben die Wärmepumpenwerte leer.
   - Welche **Autos** und woher stammen deren Daten (evcc, oder ein Tesla-BLE-Proxy)? Welches Fahrzeugbild gehört dazu?
   - Was liefert die Raum- und Außentemperatur? Das Projekt erwartet dafür eine Quelle in der Form der „WP-App“ des Ursprungs-Haushalts (siehe Abschnitt 5, Punkt „Pflichtquellen“). Welche Räume gibt es? Gibt es Luftfeuchte-Fühler (Venus-Fühler, Shelly H&T)?
   - **Tablet und Kiosk-Browser:** Gerät, Bildschirmgröße, welche Kiosk-App, ist deren JavaScript-Schnittstelle und Fernsteuerung nutzbar?
   - **Türklingel:** welches Modell? Das Projekt kann nur die Reolink-Schnittstelle (`src/quellen/klingel.js`) und ein Livebild über go2rtc. Anderes Modell: kein Teil der Übernahme, außer der Mensch wünscht ausdrücklich eine Neuentwicklung.
   - **Abfallkalender:** gibt es ein iCal-Abo des Entsorgers? Die Adresse ist meist persönlich und geheim.
   - **Schaltbare Geräte:** Lichter und Steckdosen mit Shelly-HomeKit-Firmware, Shelly RGBW2 oder Tasmota (nur lesen)?
   - Wo läuft der Dienst (NAS, Docker)? Gibt es dort einen MQTT-Broker und welche Docker-Netze sind schon vergeben?
   - **Bilder des Hauses und der Geräte:** Hausansicht und Haus-Ansicht zeigen im Lieferzustand das Ursprungs-Haus (Dach mit 8°,
     eine Etage, drei Victron MultiPlus-II, Victron-Laderegler und -Wallbox, Panasonic-Wärmepumpe). Soll das eigene Haus erscheinen?
     Dann: Gibt es eine Dachzeichnung (`pv_felder`) oder Maße? Welche Geräte stehen wo am Haus (Wechselrichter, Laderegler, Speicher,
     Wallbox, Wärmepumpe, Netzanschluss als Freileitung oder Erdkabel)? Gibt es CAD-Dateien (STEP) der Hersteller? Gibt es einen Rechner
     mit Blender und einer GPU? Ohne all das: Hausansicht weglassen (Abschnitt 5) und die Geräte-Szenen als allgemeine Bilder behandeln.
4. **`config.json` bauen** aus `config.beispiel.json` und den Antworten. Nimm zunächst nur das Nötigste (Pflichtteile, Abschnitt 4) und füge wahlfreie Blöcke einzeln hinzu. `src/einstellungen.js` prüft beim Laden; Meldungen nennen den Schlüsselpfad, nie den Wert.
5. **Lokal ansehen**, mit der Nachbildung der Quellen (Abschnitt 7), bevor irgendetwas im Haus läuft. Standbilder machen und dem Menschen zeigen.
6. **Erst dann einspielen** (Abschnitt 8) und **am echten Tablet prüfen**: Bild vom Tablet holen oder den Menschen fragen. Ein Bild vom Entwicklungsrechner genügt nicht.
7. **Schreibwege** (Abschnitt 6) erst einschalten, wenn der Mensch sie wünscht, und jeden einzeln am Gerät prüfen, mit seinem Wissen.

## 3. Aufbau in Kürze

Ablauf: Sammler und Quellen holen Rohdaten (MQTT-Abos, HTTP-GET), `src/stand.js` führt sie zu **einem** Stand zusammen, `GET /api/stand` liefert ihn, die Seite zeichnet ihn.

- Der Stand hat auf oberster Ebene **genau fünfzehn Schlüssel** (`test/pvfelder.test.js` prüft das, Zeile mit `fünfzehn`). Neues gehört nach `detail.*`, nicht nach oben.
- Zwei Rückfallebenen: ohne `mqtt` holt `src/abruf.js` evcc per HTTP; fehlt eine Quelle, bleibt der Rest der Anzeige erhalten (Meldung in der Fußzeile bzw. graue Werte).

| Ordner | Inhalt |
|---|---|
| `src/` | Dienst: `main.js` (Start), `server.js` (HTTP), `sammler.js`, `stand.js`, `einstellungen.js`, `mqtt.js` (eigener MQTT-3.1.1-Klient), `abruf.js` (nur GET), `schalten.js`, `evccsteuern.js`, `geraetesteuern.js`, `bildschirm.js`, `klingeldurch.js`, `bremse.js`, `tageszaehler.js`, `gesund.js` (Healthcheck) |
| `src/quellen/` | je Quelle eine Datei: `evcc.js`, `evccmqtt.js`, `evccverlauf.js`, `wpmqtt.js`, `wpapp.js`, `teslable.js`, `venus.js`, `pvfelder.js`, `feuchte.js`, `geraete.js`, `klingel.js`, `abfall.js`, `wetterdienst.js`, `hilfen.js` |
| `seite/` | Webseite ohne Bauschritt: `index.html`, `stil.css`, Module `*.mjs`, `bild/` erzeugte Bilder und Modelle, `ton/` Müll-Ton, `schrift/` Schrift mit Lizenzvermerk. Je Teil ein Zeichen-Modul und ein reines Rechenmodul ohne DOM (`*modell.mjs`, mit Tests) |
| `werkzeuge/` | `quellen_nachbildung.js`, `standbild.sh`, `detail_bilder.sh`, `video.sh`; `3d/` Bauwege der Modelle und Bilder (Abschnitt 12) |
| `test/` | `*.test.js` mit `node --test`; `test/vorlagen/` Testdaten (erdacht oder gekürzt aufgezeichnet, siehe dortige `LIESMICH.md`) und unveränderte Kopien der Modellbeschreibungen (`*_modell.json`, `*_ao.json`, `wp_anlage.json`) |

Module der Seite (alle unter `seite/`; der Dienst liefert nur die in `FESTE` in `src/server.js` genannten):

| Bereich | Zeichnen | Rechnen |
|---|---|---|
| Abruf, Takt, Stufen, Ruhen, Messzeile | `daten.mjs`, `bewegung.mjs` | `modell.mjs`, `folge.mjs` |
| Übersicht: Stern und Kopf | `stern.mjs`, `abfallkopf.mjs` | `modell.mjs`, `abfallmodell.mjs` |
| Übersicht: Hausansicht | `hausansicht.mjs` (SVG über `bild/hausansicht/*.webp`) | `hausmodell.mjs` (Lage aus `bild/hausansicht/szene.json`) |
| Übersicht: 3D-Bühne unter dem Stern | `stern3d.mjs` | `stern3dmodell.mjs` |
| Detailansichten allgemein | `detail.mjs`, `detailzusatz.mjs` (Räume, Kalender) | `detailmodell.mjs`, `ringtext.mjs`, `raeumemodell.mjs`, `kalendermodell.mjs`, `pvmodell.mjs`, `wallboxmodell.mjs`, `schaltmodell.mjs` |
| 3D je Ansicht (WebGL von Hand) | `wp3d.mjs`, `wb3d.mjs`, `netz3d.mjs`, `pv3d.mjs`, `haus3d.mjs`, `speicher3d.mjs`, `wetter3d.mjs` | `wp3dmodell.mjs`, `wb3dmodell.mjs`, `netz3dmodell.mjs`, `pv3dmodell.mjs`, `haus3dmodell.mjs`, `speicher3dmodell.mjs`, `wetter3dmodell.mjs` |
| Türklingel | `klingel.mjs` | `klingelmodell.mjs` |

Erzeugte Dateien in `seite/bild/`: `wp/`, `wallbox/`, `netz/`, `pv/`, `haus/`, `speicher/` je `modell.bin` + `ao.bin` (+ `schatten.png`,
außer `wp`; dazu in `wp/` das Rückfallbild `anlage*.webp` und `luefter.webp`), `wetter/` Wolken und Mond, `hausansicht/` Grundbilder,
Lüfterstreifen und `szene.json`, `eis.webp`, die Fahrzeugbilder `model3.png`, `modely.png`. Herkunft jeder Datei: `werkzeuge/3d/LIESMICH.md`.

Die 3D-Ansichten zeichnen nur, wenn sich etwas ändert (laufend nur bei Bewegung in Stufe „voll“, beim Ziehen und Zurückkehren), geben
beim Schließen und Ruhen den WebGL-Kontext frei und fallen ohne WebGL auf eine 2D-Fassung zurück (Ring bzw. Bild). Fehlen `ao.bin`
oder `schatten.png`, zeichnen sie ohne gebackenes Licht. In Standbildern (`#t=`) setzen sie die WebGL-Fläche als Bild ein, weil Firefox
ohne Fenster WebGL nicht erfasst.

## 4. Was jede Installation anpassen muss

Datei `config.json` (im Container `/config/config.json`, sonst Pfad in der Umgebungsvariablen `EINSTELLUNGEN`). Belegt aus `src/einstellungen.js`; unbekannte Schlüssel werden abgelehnt.

| Block | Pflicht? | Wozu / was passiert, wenn er fehlt |
|---|---|---|
| `port`, `adresse` | Pflicht | Port (1 bis 65535) und Bindeadresse des Dienstes |
| `quellen.wpapp`, `quellen.teslable` | **Pflicht** (Schema verlangt beide als `http://Rechner:Port` ohne Pfad) | Siehe Abschnitt 5, „Pflichtquellen“ |
| `quellen.evcc` | Pflicht nur ohne `mqtt`; mit `mqtt` wahlfrei | Rückweg für evcc per HTTP; Verlauf (Autarkie, Tageswerte); ohne ihn keine Wallbox-Steuerung |
| `ladepunkte.wp` | Pflicht (nicht leerer Text) | Titel des Wärmepumpen-Ladepunkts in evcc |
| `ladepunkte.wallbox` | Pflicht (nicht leere Liste) | Titel der Wallbox-Ladepunkte; nur diese sind steuerbar |
| `ladepunkte.warmwasser` | wahlfrei | Aufteilung in der Ansicht Haus |
| `autos` | Pflicht als Liste; je Auto `name`, `bild`, `modell` | `modell` = ein Zeichen, 4. Stelle der Fahrgestellnummer (Zuordnung in der TeslaBtle-Antwort); `bild` = Dateiname unter `seite/bild/` ohne `.png` |
| `raeume` | Pflicht als Objekt `{id: Anzeigename}` | Reihenfolge und Namen der Räume; die `id` muss zur Quelle der Raumwerte passen |
| `bewegung` | Pflicht: `voll`, `ruhig` oder `aus` | Stärke der Animation |
| `daten.ordner` | Pflicht | beschreibbarer Ordner für Tageszähler, Feuchte, Wetter, Abfall (im Container `/data`) |
| `mqtt` | wahlfrei | `host` (IPv4) und `port` Pflicht darin; `benutzer`, `evcc`, `wp`, `cop` wahlfrei. Ohne `mqtt`: evcc per HTTP, Wärmepumpenwerte `null` |
| `venus` | wahlfrei | `host`, `port`, `akku` alle Pflicht darin. Zellspannungen, PV-Felder, Schalter, Fühler. Ohne: nichts davon |
| `schalter` | wahlfrei, braucht `venus` | höchstens 8 virtuelle Schalter. Ohne: kein Schalt-Knopf, kein Senden an die Venus |
| `feuchte` | wahlfrei | je Raum eine Quelle (`venus`, `shelly` oder `shellies`) |
| `pv_felder` | wahlfrei, braucht `venus` | Dachzeichnung und PV nach Modulfeldern. Ohne: die Ansicht „PV“ nur mit Verlauf |
| `geraete` | wahlfrei | höchstens 16 Lichter/Steckdosen/Messgeräte im Hausnetz |
| `wallbox_modi` | wahlfrei | Teilmenge von `off`, `pv`, `minpv`, `now`, `smart`; Vorgabe alle |
| `klingel` | wahlfrei | Türklingel, Abschnitt 9 |

Geheimnisse gehören **nicht** in `config.json`, sondern in Umgebungsvariablen aus eigenen Dateien außerhalb des Repos (im Ursprung als `env_file` in `compose.yaml` eingebunden):

| Variable | Zweck |
|---|---|
| `WETTER_ADRESSE` | Open-Meteo-Adresse mit den Koordinaten des Hauses; ohne sie kein Wetterdienst (Fallback: Werte der Raum-/Wetterquelle und Temperaturvorhersage von evcc). Nur `https://api.open-meteo.com/…` wird abgerufen |
| `ABFALL_ADRESSE` | iCal-Abo des Entsorgers (`https://…`); ohne sie kein Abfallkalender |
| `KLINGEL_BENUTZER`, `KLINGEL_PASSWORT` | Zugang zur Klingel (nur mit `klingel`) |
| `FULLY_PASSWORT` | Passwort der Fernsteuerung des Kiosk-Browsers (nur mit `klingel.tablet`) |
| `MQTT_PASSWORT` | nur, wenn `mqtt.benutzer` gesetzt ist |

Passwörter mit `$` vertragen sich nicht mit einer `env_file` von docker compose (compose ersetzt `$`); das Einspielen des Ursprungs lehnt sie deshalb ab.

## 5. Was hausspezifisch ist und ersetzt werden muss

- **Pflichtquellen `wpapp` und `teslable`.** `src/einstellungen.js` verlangt beide Adressen. `quellen.wpapp` ist im Ursprung eine eigene App des Haushalts (`GET /api/v1/zustand`), die Raumtemperaturen, Komfortband, Außentemperatur, Bewölkung, Luftfeuchte, Wind und Taupunkt liefert; sie liegt **nicht** in diesem Repo. Das erwartete Format zeigt `test/vorlagen/wpapp.json` (gekürzt) und `src/quellen/wpapp.js`, `src/raeume.js`. `quellen.teslable` ist ein TeslaBleHttpProxy (`GET /api/proxy/1/status`). Ein anderes Haus hat beides vermutlich nicht. Mögliche Wege, mit dem Menschen abzusprechen: eine eigene kleine Quelle im selben Format bereitstellen, oder Schema (`QUELLEN` in `src/einstellungen.js`) und Sammler (`src/sammler.js`, `src/stand.js`) so ändern, dass die Quelle wahlfrei wird. Ob die Anzeige ohne diese Quellen vollständig sinnvoll läuft: **prüfen**, mit Tests und Standbildern.
- **Namen der Ladepunkte** (`ladepunkte.*`) sind Titel aus evcc. `config.beispiel.json` enthält als Beispiel die Titel aus dem Ursprungs-Haushalt; durch die eigenen ersetzen.
- **Raum-IDs und -Namen** (`raeume`) und die zugehörigen Quellen der Luftfeuchte (`feuchte`).
- **Fahrzeugbilder** `seite/bild/model3.png`, `seite/bild/modely.png`. Ein anderer `bild`-Name zeigt einen gezeichneten Umriss (README, „Fahrzeugbilder“). `seite/bild/` ist im Image enthalten; neues Bild heißt neues Image. Dateinamen nach `^[a-z0-9-]{1,40}$`.
- **Dach-Zeichnung** der PV-Felder: vollständig in `pv_felder` der Konfiguration (`bild`, `zelle`, `teile`, `umrisse`, `marken`, `werte`), Beispiel `test/vorlagen/pv_felder.json`. Die Geometrie je Haus neu vermessen bzw. zeichnen; Maßstab: Bildmaß 784 × 859 entspricht Maßstab 1. Seriennummern und Instanzen stehen nur in der Konfiguration.
- **Müll-Ton** `seite/ton/muell.mp3`, Abruf als `/ton/muell.mp3` (`seite/daten.mjs`). Ersetzen, vorher Pegel messen (Abschnitt 11). Wann er spielt, steht in `seite/abfallmodell.mjs` (`tonFaellig`, `TON_AB_STUNDE`, `TON_BIS_STUNDE`): einmal am Abholtag, beim ersten Einschalten des Displays am Morgen.
- **Entwurfsfläche 1280 × 800** ist fest (`seite/stil.css`, `seite/detailmodell.mjs`, `fenstermass`); die Seite skaliert die „Bühne“ auf das Fenster, mit der kleineren Richtung. Das Fire HD 10 zeigt 768 × 480 CSS-Pixel. Ein anderes Tablet oder ein anderes Seitenverhältnis: Standbilder in dessen Größe machen und Ränder, Tippflächen (z. B. 86 px hoher Kopf) und Schriftgrößen prüfen. Im Fully-WebView meldeten sich mehrere Breitenangaben widersprüchlich; `fenstermass` nimmt je Richtung die kleinste brauchbare. Anderer Kiosk-Browser: **prüfen**.
- **Teslaspezifisches:** `autos[].modell` (Stelle der Fahrgestellnummer) und TeslaBtle gelten nur für Tesla mit BLE-Proxy. Andere Marken: Quelle der Autodaten neu klären (evcc liefert Ladestand für angesteckte Autos).
- **Wärmepumpe:** `src/quellen/wpmqtt.js` liest genau neun Themen unter `<wp>/main/` (HeishaMon-Namen wie `Main_Outlet_Temp`) und das Thema der Arbeitszahl. Andere Wärmepumpe: eigene Themen, **prüfen**.
- **Texte** in der Seite sind deutsch (`seite/*.mjs`), Zeitzone `Europe/Berlin` in `compose.beispiel.yaml` (`TZ`). Anderes Land oder Sprache: nicht belegt, **prüfen**.
- **Türklingel-Beschriftung** „Haustür“ steht fest in `seite/klingel.mjs`.
- **Hausmodell (Ansicht „Haus“ in 3D, `seite/bild/haus/`)** zeigt das Ursprungs-Haus: aus dessen Dachzeichnung gebaut (eine Etage,
  Satteldach 8°, Anbau mit einem Modulfeld), Fenster und Tür frei gesetzt, dazu drei Victron MultiPlus-II. Für ein anderes Haus neu
  bauen (`werkzeuge/3d/haus/`, braucht die eigene Dachzeichnung aus `pv_felder` und Blender).
- **Hausansicht der Übersicht (`seite/bild/hausansicht/`)** zeigt ebenfalls das Ursprungs-Haus samt angenommener Lage der Geräte
  ums Haus (Technikraum aufgeschnitten, Speicher, Wärmepumpe, Wallbox am Anbau, Freileitungsmast mit Hausanschlusskasten). Neu bauen
  mit `werkzeuge/3d/hausansicht/`, Lage der Geräte mit dem Menschen klären. Ohne eigene Hausansicht: die fünf Dateien dort weglassen –
  dann zeigt die Übersicht ohne Meldung den Stern ohne Umschalter (`seite/stern.mjs`, Rückfall); `test/hausansicht.test.js` und die
  festen Wege in `src/server.js` erwarten die Dateien und müssen dann mit angepasst werden (**prüfen**).
- **Geräte in 3D:** Wallbox (Victron EV Charging Station NS), Laderegler (Victron SmartSolar MPPT) und MultiPlus-II sind aus den
  CAD-Dateien der Hersteller abgeleitet; die Wärmepumpe (Panasonic Aquarea L, 5 kW) ist nach Maßen nachgebaut; Speicher (ein
  allgemeines Modul) und Netz (Windrad, Gaskraftwerk, Mast) sind allgemein. Andere Geräte: `werkzeuge/3d/` (eigene STEP-Dateien,
  Zuordnung der Teile, danach Zahlen in `seite/*3dmodell.mjs` und Licht neu backen). Ohne Änderung zeigen die Ansichten eben diese
  Geräte – mit dem Menschen klären, ob das genügt. Vor einer Weitergabe an Dritte die Nutzungsbedingungen der Hersteller-CAD klären
  (die abgeleiteten `modell.bin` liegen im Repo, die STEP-Dateien nicht).
- **Netz-Zustände** (Windrad dreht schnell bei günstigem Strom, Kraftwerk dampft bei teurem) folgen der Preisstufe aus dem
  Preisverlauf von evcc (`seite/netz3dmodell.mjs`); ohne Preise gilt die Mitte (Stufe 0,5). Bild, kein echter Wind- oder Gasanteil.
- **Eisblock** hinter einem Raum: nur mit dem Feld `lueften` der WP-App (README, Quelle WP-App); ohne das Feld erscheint er nie.
- **Fahrzeugbilder:** Herkunft und Rechte vor einer Weitergabe klären (Abschnitt 12).

## 6. Schreibwege und Sicherheitsgrundsätze

Die Anzeige liest fast nur. Das MQTT-Abo bei evcc und bei der Wärmepumpe veröffentlicht nie etwas. Es gibt **genau vier** eng begrenzte Schreibwege, jeweils nur auf Antippen am Tablet:

1. **Venus-Schalter** über MQTT, nur mit `schalter`: `src/schalten.js` (`darfSenden`), nur die dort aufgezählten Themen, nur auf der Verbindung zur Venus.
2. **Wallbox** über evcc-HTTP, nur mit `quellen.evcc`: `src/evccsteuern.js`, nur Lademodus und Ladeziel; Heizgeräte (`ladepunkte.wp`, `ladepunkte.warmwasser`, von evcc als Heizgerät gekennzeichnete) sind ausgeschlossen.
3. **Lichter und Steckdosen** über HTTP, nur mit `geraete`: `src/geraetesteuern.js`; Tasmota und `nur_lesen` nie.
4. **`screenOn`** an den Kiosk-Browser, nur mit `klingel.tablet` und `FULLY_PASSWORT`: `src/bildschirm.js`.

Dazu die gemeinsame Bremse in `src/bremse.js` und die Herkunftsprüfung an `POST /api/schalte`. Diese Prüfung schützt vor fremden Webseiten, nicht vor einem Rechner im Hausnetz (README, Abschnitt „Schalten“).

Grundsätze für die Übernahme:

- **Keine weiteren Schreibwege** ohne ausdrücklichen Wunsch des Menschen. `test/schreibwege.test.js` und `test/schalten.test.js` sichern die Grenzen; wer sie erweitert, passt die Tests mit an und sagt dem Menschen genau, was nun gesendet werden kann.
- **Geheimnisse nie** ins Repo, ins Protokoll, in den Chat, in Meldungen oder in Befehlszeilen. Auch nicht in Fehlermeldungen oder Standbilder. Adressen, Seriennummern, Fahrgestellnummern und Kennungen erscheinen im Stand und im Protokoll nicht; das beibehalten.
- **Erst lokal mit der Nachbildung prüfen, dann einspielen.** Nie zum Testen echte Schalter betätigen.
- **Nach jedem Einspielen am echten Tablet prüfen.**
- **Schalten nur auf ausdrücklichen Wunsch** des Menschen, nie „zum Ausprobieren“.
- **Ins Internet** gehen nur der Wetterdienst Open-Meteo und der Abfallkalender, beides nur mit gesetzter Umgebungsvariable. Alles andere bleibt im Hausnetz; das beibehalten.

## 7. Lokal starten, Tests, Werkzeuge

- **Tests:** `npm test` (ruft `node --test --test-force-exit "test/*.test.js"`). Start des Dienstes: `npm start` bzw. `node src/main.js`.
- **`werkzeuge/quellen_nachbildung.js <http-port> [<mqtt-port> …]`** bildet die Quellen auf 127.0.0.1 nach (HTTP für WP-App, TeslaBtle, Wetterdienst, evcc mit Verlauf, Abfallkalender; mit `<mqtt-port>` ein kleiner Broker, der evcc, Wärmepumpe, Venus, Feuchte und PV nach den Dateien in `test/vorlagen/` abspielt; weitere Ports für Geräte, Klingel, go2rtc und Fully). Aufbau der Argumente: Kopfkommentar der Datei. Die Testdaten sind erdacht oder gekürzt aufgezeichnet; für das eigene Haus eigene Vorlagen ergänzen.
- **`VORLAGEN=1`** (Umgebung beim Start des Dienstes) schaltet die Vorlagen für Standbilder frei und erlaubt Quellen auf 127.0.0.1. Nie im Betrieb setzen.
- **`?vorlage=<name>`** an der Seiten-Adresse zeigt den Stand aus `test/vorlagen/<name>.json` statt des echten (nur mit `VORLAGEN=1`).
- **`?zeige=<art>[,<art>]`** öffnet eine Detailansicht (`speicher`, `wp`, `pv` bzw. `pv:verlauf`/`pv:felder`, `netz`, `wallbox`, `haus`, `wetter`, `optimizer`, `raeume`, `kalender` bzw. `kalender:tonnen`/`kalender:weiter`, `schalten`, `auto:<Name>`); wirkt nur zusammen mit `?vorlage=` **oder mit `?diagnose`** (dann mit echten Werten, auch am Tablet – so lassen sich Ansichten dort aus der Ferne öffnen und messen).
- **`#t=<s>`** (im Adressanker) zeigt genau ein Bild zur Zeit `<s>`, ohne Takt und Gleiten; `&ablauf=1` spielt je Ansicht öffnen und zurück.
- **`?diagnose`** (Messhilfe, ändert sonst nichts):
  - unten rechts im SVG die Zeile „Fenster b×h · Pixelverhältnis · Browser · B/s · Stufe“ (z. B. „768×480 · 1,5 · Chrome/150 · 54 B/s · voll“);
  - unten links über allem (auch über offenen Ansichten) das Feld „B/s · längstes <ms> · Stufe (gedrosselt) · offene Ansicht“, bei offenem
    Kalender dazu die **Messzeile** der Kästen (Lage und Größe am Gerät in Entwurfspixeln, Soll, berechnetes `transform`, laufende
    Animationen als Zustand@Zeit, `zoom`, Schriftgröße der Seite; `kastenDiagnose()` in `seite/detail.mjs`);
  - `&abfallheute`: der nächste Abfalltermin gilt als heute (Prüfung des Tons);
  - `&still`: Detailansichten öffnen ohne jede Bewegung (Vergleich bei Darstellungsfehlern).
- **`&dreh=<gier>,<nick>`** (Grad, nur in Standbildern mit `?vorlage=` und `#t=`): Blickwinkel der 3D-Ansichten Wärmepumpe, Wallbox,
  Netz, PV, Haus, Speicher.
- **`&ansicht=stern`** bzw. **`&ansicht=haus`**: Stellung der Übersicht nur für diese Seite (wird nicht gemerkt; sonst gilt
  `localStorage` `uebersicht_ansicht`, Vorgabe Haus).
- **`werkzeuge/detail_bilder.sh <gruppe>`** startet den Dienst nur auf 127.0.0.1 mit der Nachbildung und macht Standbilder und Filme
  der Ansichten mit Firefox ohne Fenster nach `AUSGABE` (Vorgabe: `../tablet_arbeit` neben dem Repo; geräumt wird nur `test/tmp`).
  Gruppen (vollständige Liste im Kopfkommentar): `bilder`, `film`, `alles`, `wz`, `sch`/`schfilm`, `wd`, `op`, `au`, `zs`, `wr`, `wb`,
  `li`, `pf`, `nm`, `kg`, `ka`, `kal` (Kalender), `wp`/`wpfilm` (Rückfallbild der Wärmepumpe), die 3D-Ansichten `wp3d`, `wb3d`,
  `nz3d`, `pv3d`, `hs3d`, `sp3d`, `we3d` (je mit einer Film-Gruppe `…film`), `st3d`/`st3dfilm` (3D-Bühne in Stellung Stern) und `ha`
  (Hausansicht). `bild <datei> '<weg>'` macht ein einzelnes Bild, `dienst` lässt den Dienst laufen. Die 3D-Gruppen zeigen auch den
  Rückfall mit abgeschaltetem WebGL. `standbild.sh` und `video.sh` sind Verwandte (gleiche Vorgabe für `AUSGABE`). Die Skripte
  brauchen Firefox, `systemd-run`, `python3` und für Filme `ffmpeg`.
- **`werkzeuge/3d/`**: Bauwege der Modelle und erzeugten Bilder (Abschnitt 12).

## 8. Als Container betreiben

- **Bau ohne Netz** laut `Dockerfile`: `git archive <Commit> | docker build --network none --build-arg COMMIT=<Commit> -t energie-tablet:<Tag> -`. Basis `node:22-bookworm-slim` mit festem Digest, eigener Benutzer UID/GID 10001 ohne Anmeldung, nur `package.json`, `src/` und `seite/` im Image, `VOLUME /data`, Port 8091, Healthcheck `src/gesund.js`. Ein Init-Prozess ist nicht im Image; Compose setzt `init: true`. Die Basis muss auf dem Zielrechner schon vorhanden sein (kein `apt`, kein `npm`); sonst einmal bewusst holen.
- **`compose.beispiel.yaml`:** fester Image-Tag aus einer `.env` (nie `latest`, `pull_policy: never`); Port nur an die LAN-Adresse (`TABLET_IP`), nicht an `0.0.0.0`; Dateisystem nur lesend (`read_only: true`), schreibbar nur `/data` und ein kleines `/tmp` (tmpfs); `cap_drop: [ALL]`, `no-new-privileges`; 128 MB Speicher ohne Swap, 0,5 CPU, `pids_limit: 64`; Konfiguration lesend unter `/config`; Protokoll mit Größengrenze.
- **`network_mode: bridge`, kein eigenes Compose-Netz.** Ein Compose-Netz ohne festes Subnetz bekommt automatisch ein Docker-Subnetz; im Ursprungs-Haushalt hat das Teile des Hausnetzes verdeckt (der Broker der Anlage und die Fühler waren plötzlich nicht mehr erreichbar). Wer ein eigenes Netz braucht, vergibt ein festes Subnetz, das nichts im Hausnetz überlappt, und prüft vorher die belegten Docker-Netze.
- **Die Einspielskripte des Ursprungs-Haushalts liegen nicht im Repo** und sind auf dessen Netz zugeschnitten. Baue ein eigenes Einspielen. Übernehmen kannst du die Prüfungen, die dort laut dem Paket-LIESMICH üblich sind:
  - vorher: nur-lesender Probelauf; Konfiguration gültig (der Dienst prüft sie beim Start, Fehlerliste mit Schlüsselpfaden); Zieladressen im Hausnetz erreichbar; Route zu den Zielen unverändert; keine Geheimnisse im Paket; Tag noch nicht vergeben; Heizgeräte nicht unter `ladepunkte.wallbox`
  - Image: Selbsttest; im Image prüfen, dass Senden nur in den vier genannten Dateien vorkommt; die Gegenbeispiele (verbotene Pfade, anderer Rechner, falscher Ursprung) gegen nachgebildete Ziele ablehnen lassen
  - nachher: Container läuft und ist gesund; `/api/stand` antwortet mit genau fünfzehn Schlüsseln; Quellen melden „frisch“ (evcc nach spätestens zwei Minuten); Dateisystem nur lesend, keine Fähigkeiten, Speichergrenze gesetzt; Zahl der Docker-Netze und Routen unverändert; Port nur an der LAN-Adresse; weder Passwörter noch Adressen im Protokoll
  - bei Fehlschlag zurück auf den vorigen Tag; ein Tag wird nie neu vergeben, alte Images bleiben liegen
- Nach dem Einspielen die Seite im Kiosk-Browser einmal neu laden, sonst läuft dort das alte Skript weiter.

## 9. Türklingel (wahlfrei)

Ohne Block `klingel` ist alles davon aus, einschließlich Änderungen an der Sicherheitsrichtlinie der Seite (README, „Türklingel“).

```json
"klingel": { "geraet": "http://<KLINGEL-IP>", "video": "http://<DOCKER-BRÜCKE>:1984", "strom": "klingel", "dauer_s": 60, "tablet": "http://<TABLET-IP>:2323" }
```

- `geraet` Pflicht; `video` und `tablet` wahlfrei; Adressen nur `http://<IPv4>[:Port]` im Hausnetz, ohne Pfad und Zugang. `dauer_s` 10 bis 300.
- Der Dienst fragt die Klingel (Reolink-Schnittstelle, `src/quellen/klingel.js`) jede Sekunde nach Ereignissen und meldet ein Klingeln. Das Livebild liefert **go2rtc als eigener Container** (Paket im Ursprung: `nas-container/klingel-video`, nicht im Repo; Image `alexxit/go2rtc` mit festem Tag, nur der RTSP-Nebenstrom der Klingel).
- **go2rtc nur intern:** Port 1984 liegt nur an der Adresse der Docker-Standardbrücke, nicht im Hausnetz. Grund (aus dem Paket-LIESMICH): die API von go2rtc 1.9.9 zeigt unter `/api/streams` die Quelladresse samt Klingel-Passwort im Klartext und lässt sich nicht teilweise sperren. Auch RTSP und WebRTC werden nicht veröffentlicht.
- Die Anzeige reicht **genau einen Weg** durch: `GET /klingel/ws` als WebSocket an `ws://<video>/api/ws?src=<strom>` (`src/klingeldurch.js`), nur mit eigener Herkunft, nur in den `dauer_s` Sekunden nach einem Klingeln, höchstens zwei Verbindungen.
- Das Passwort der Klingel muss für go2rtc in einer Adresse prozentkodiert sein (Zeichen wie `#`, `/`, `?`, `@`). Der Ursprung erzeugt die kodierte Fassung auf dem Zielrechner aus der Klartextdatei; Protokollauszüge von go2rtc enthalten sonst Zugangsdaten und werden nur gefiltert gezeigt. Zeige dem Menschen nie rohe go2rtc-Protokolle.
- Prüfen: der Port 1984 darf aus dem Hausnetz nicht erreichbar sein, aber über die Brücke. Bildschirm einschalten beim Klingeln braucht `klingel.tablet`, `FULLY_PASSWORT` und im Kiosk-Browser die Fernsteuerung (Abschnitt 10).

## 10. Tablet einrichten

Soweit aus README und Code belegbar (Fully Kiosk Browser):

- **Start-Adresse:** `http://<NAS-IP>:8091/` (README und Paket-LIESMICH: öffnen, als Startadresse setzen).
- **JavaScript-Schnittstelle** des Browsers einschalten (laut Paket-LIESMICH in den erweiterten Web-Einstellungen). Die Seite nutzt `fully.bind('screenOn'/'screenOff', …)` zum Aufwachen und Ruhen und `fully.playSound(…)` für den Müll-Ton (`seite/daten.mjs`); ohne `window.fully` läuft die Seite weiter, nur ohne Ton und ohne Aufwachen über den Browser.
- **Fernsteuerung** für `screenOn`: die App sendet `GET /?cmd=screenOn&type=json&password=…` an `klingel.tablet` (Port 2323 im Beispiel). Dafür muss im Kiosk-Browser die entfernte Verwaltung mit Passwort eingeschaltet sein; die genaue Einstellung heißt je Version anders, **prüfen**.
- **Lautstärke:** der Ton läuft über einen Lautstärke-Strom 3 und fällt auf Standard zurück (`spieleMuellton`); Pegel der Datei messen (Abschnitt 11).
- Anderer Kiosk-Browser oder anderes Tablet: Schnittstellen und Fenstergrößenangaben **prüfen**.
- **Gerät im Ursprung:** Fire HD 10 (13. Generation), Fully Kiosk Browser; die Seite sieht 768 × 480 CSS-Pixel bei Pixelverhältnis 1,5,
  WebView meldet sich als Chrome/150 (Diagnosezeile).
- **Bildschirmschoner und Ruhen:** im Schoner ruht die Seite (keine Bildschleife, kein Abruf; ein Fernfoto ohne Werte ist dann kein
  Fehler). `screenOffInDarkness` (Bildschirm aus bei Dunkelheit, im Ursprung an) schaltet den Bildschirm nach einem Wecken im Dunkeln
  wieder ab → die Seite ruht → eine offene Ansicht schließt (`detailZu`). Ansichten deshalb tagsüber am Gerät prüfen.
- **Schriftgröße (Text-Zoom) von Fully** steht im Ursprung auf 90 % (bewusst so gelassen). Unter 100 % zeichnete der WebView Kästen,
  an denen eine fertige, über `fill` weiter wirkende Bewegung hing, um ihre Mitte gestaucht (Kalender 0,88 × 0,79), obwohl die
  Lage stimmte. Abhilfe in `seite/detail.mjs`: `anim()` nimmt jede einmalige Bewegung nach dem Ende ab (`abnehmen()`: `commitStyles`,
  dann `cancel`; nicht in Standbildern). Neue Bewegungen nur über `anim()`/`schleife()` bauen. Text in einer eigenen kleinen
  SVG-Fläche erschien dort winzig (0,4-fach); Beschriftungen deshalb als HTML-Text. Alle PC-Bilder entstehen mit 100 %.
- **Fernfoto von Fully** (`getScreenshot`) zeigt keine WebGL-Flächen (3D-Bühne, 3D-Ansichten, Himmel) und bewegte Teile nicht sicher;
  `data:`-Adressen lädt Fully als Seite nicht. Aussehen am Gerät vom Menschen bestätigen lassen, Bildrate mit `?diagnose` messen.
- **Bildraten am Gerät** (Stufe „voll“, `?diagnose&zeige=<Ansicht>`, 02.12.2026): Übersicht als Stern 54 B/s, als Hausansicht 36–51;
  Wärmepumpe 3D 33–38 (größte Fläche, 1280 × 520), Wallbox 46–51, Netz 43–44, PV 48, Haus 49–52, Speicher 47, Wetter 46; gelegentlich
  ein Hänger um 1/3 s (PV, Speicher; Ursache offen). Sinkt die Bildrate dauerhaft, schaltet `seite/daten.mjs` die Sitzung selbst auf
  „ruhig“ (`drossel`, Anzeige „gedrosselt“), dann stehen auch Perlen und Schleifen.

## 11. Erfahrungen aus dem Ursprungs-Haushalt

- Das Bildschirmfoto des Kiosk-Browsers zeigt keine Videoflächen; Video nur am Gerät selbst beurteilen.
- Klänge fürs Tablet vor dem Einspielen mit `ffmpeg -af volumedetect` messen; ein Ton mit −24 dB Spitze war am Tablet unhörbar, mit etwa −2 dB gut.
- In `seite/daten.mjs` ist `jetztMs()` nur `performance.now()` (Zeit seit dem Laden); für Uhrzeiten `Date.now()` nehmen.
- `?zeige=` wirkt nur zusammen mit `?vorlage=` oder `?diagnose`; am echten Tablet öffnet `?diagnose&zeige=<Ansicht>` (Adresse über
  die Fernsteuerung von Fully setzen) eine Ansicht mit echten Werten – danach die Startadresse wieder ohne `?diagnose` setzen.
- Ein Bild vom Entwicklungsrechner beweist nichts über das Tablet (anderer WebView, Schriftgröße 90 %, WebGL-Leistung).
- Shader: `mediump` reichte im WebKit-Test für den Dampf der Netz-Ansicht nicht (verschwand); dort `highp`. Am Fully-WebView ungeprüft.
- Fully-Fernfoto ohne WebGL: der Mensch sah am Gerät „alles da“, als das Foto nur Symbole und Texte zeigte.
- Adressen mit `&` beim Weiterreichen über ssh quotieren.
- Bei Gestaltungsfragen erst ein einzelnes Probebild zeigen und das Urteil abwarten; bei Änderungswünschen nur das Genannte ändern.
- Erst messen, dann eine Ursache nennen.

## 12. 3D-Teile und Bilder nachbauen

Alles, was unter `seite/bild/` erzeugt ist, hat seinen Bauweg in `werkzeuge/3d/` – je Teil ein Ordner mit Skript und `LIESMICH.md`
(Eingaben, Werkzeuge mit Version, Befehle, Ausgaben und wohin sie gehören, Dateiformate, Fallen, was für das eigene Haus zu ersetzen
ist). Einstieg und Reihenfolge: `werkzeuge/3d/LIESMICH.md`.

| Ordner | erzeugt | Eingaben |
|---|---|---|
| `cad/` | OBJ aus den STEP-Dateien der Hersteller (gmsh) | STEP von Wallbox, Laderegler, Wechselrichter |
| `wp/` | `bild/wp/modell.bin`, Rückfallbild `anlage*.webp`, `luefter.webp` | – |
| `wallbox/` | `bild/wallbox/modell.bin` | `ns_grob.obj` |
| `netz/`, `speicher/` | `bild/netz/modell.bin`, `bild/speicher/modell.bin` | – |
| `pv/` | `bild/pv/modell.bin` | `mppt.obj` |
| `haus/` | `bild/haus/modell.bin` | `multiplus.obj`, `dach.json` (Dachzeichnung aus dem Stand) |
| `licht/` | `ao.bin`, `schatten.png` je 3D-Ansicht | die fertigen `modell.bin` |
| `wetter/` | `bild/wetter/wolke0…5.webp`, `mond.webp` | – |
| `hausansicht/` | `bild/hausansicht/*` | `dach.json` und alle drei OBJ |
| `eis/` | `bild/eis.webp` | – |
| `uebersicht/` | nichts (die 3D-Bühne rechnet im Code); nur die Blender-Probe | – |

Gebraucht werden Blender 5.3 mit einer NVIDIA-Karte (OptiX), gmsh in einer eigenen Python-Umgebung, ImageMagick, Firefox. Die Hersteller-
dateien kommen nicht ins Repo. Nach einem Neubau: Dateien nach `seite/bild/…`, die Beschreibungen (`modell.json`, `ao.json`) nach
`test/vorlagen/` und ihre Zahlen in `seite/*3dmodell.mjs` übernehmen, Licht neu backen, `npm test`, Standbilder mit
`werkzeuge/detail_bilder.sh`, am Tablet prüfen. Unsicheres steht in der Tabelle „Bestand“ von `werkzeuge/3d/LIESMICH.md`: u. a. sind
die Feinheit der Umrechnung von Laderegler und Wechselrichter und die genaue Umwandlung einiger WebP-Bilder nicht überliefert; die
Ergebnisse sind dann gleichwertig, aber nicht bytegleich.

Bilder und Ton ohne Szene:

- **Fahrzeugbilder** `model3.png`, `modely.png`: Herkunft **nicht sicher** (im Ursprung zuerst über einen Dienst im Hausnetz
  nachgeladen, Quelle der Bilder nicht festgehalten) – Rechte vor jeder Weitergabe klären oder eigene Bilder nehmen. Bearbeitet mit
  ImageMagick: freigestellt auf durchsichtigen Grund; `model3.png` per Tonwertkurve aufgehellt (0→0, 41→29, 102→130, 165→193,
  193→229, 222→240, 255→255 auf den Farbkanälen), weil es silbern statt weiß gezeichnet war; bei beiden die Deckung 2 px nach innen
  gezogen und 0,7 px weich (`-morphology Erode Disk:2 -blur 0x0.7` auf den Alphakanal) gegen einen hellen Saum. Die genauen Befehle
  sind nicht überliefert.
- **Müll-Ton** `muell.mp3` (1,36 s): die Probe stammt aus dem Arbeitsordner des Ursprungs, wie sie entstand, ist **nicht überliefert**;
  ausgeliefert ist sie um 22 dB lauter (Spitze −2,1 dB, Mittel −14,6 dB, mit `ffmpeg -af volumedetect` gemessen). Eigenen Ton
  nehmen und den Pegel so einstellen.
- **Schrift** `outfit.woff2`: Herkunft und Lizenz in `seite/schrift/LIESMICH.md`.

## 13. Was nicht mitgeliefert wird

- die echte `config.json` des Ursprungs und alle Geheimnis-Dateien (`*.env`, Zugang der Klingel, Wetter- und Abfalladresse)
- die Einspielskripte (`einspielen_*.sh`) und die Pakete `nas-container/energie-tablet` und `nas-container/klingel-video` (Compose, `go2rtc.yaml`) des Ursprungs
- die WP-App, die Quelle der Raum- und Wetterwerte (siehe Abschnitt 5)
- die Arbeitsordner mit Entwürfen, Bildern und Filmen (die README verweist darauf, z. B. `tablet_arbeit/…`); sie fehlen im Repo. Die
  Skripte, aus denen die ausgelieferten Modelle und Bilder stammen, liegen bereinigt in `werkzeuge/3d/`; Probe-Skripte, verworfene
  Fassungen und die Proben „Auto in 3D“ und „Ladeszene“ nicht
- die STEP-Dateien der Hersteller, die daraus umgerechneten OBJ und die Dachzeichnung (`dach.json`) des Ursprungs
- Fahrzeugbilder und Ton anderer Fahrzeuge oder Häuser: nur die zwei Bilder und der eine Ton in `seite/` sind dabei
