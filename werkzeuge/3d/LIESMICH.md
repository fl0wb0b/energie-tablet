# 3D-Teile und erzeugte Bilder nachbauen

Stand: 02.12.2026, Code-Stand `900a363` (am Tablet des Ursprungs als `stand-38`).

Hier liegen die Skripte, aus denen die erzeugten Dateien unter `seite/bild/` stammen: die Modelle der sechs 3D-Detailansichten,
das gebackene Licht, die Wolken der Wetter-Ansicht, die Hausansicht der Übersicht, das Anlagenbild der Wärmepumpe und der Eisblock.
Sie sind aus dem Arbeitsordner des Ursprungs-Haushalts übernommen und nur bereinigt (Pfade, Kopfkommentare); die Rechnung ist
unverändert. Was davon für das eigene Haus ersetzt werden muss, steht je Ordner unter „Für das eigene Haus ersetzen“.

Die Seite braucht nur die fertigen Dateien in `seite/bild/`. Nachbauen ist nötig, wenn sich etwas ändern soll (anderes Haus,
andere Geräte, anderes Aussehen). Ohne Blender bleiben die mitgelieferten Dateien gültig.

## Werkzeuge

| Werkzeug | Version im Ursprung | wofür |
|---|---|---|
| Blender | 5.3.0 (gebaut 11.11.2026), Cycles auf einer NVIDIA-Karte mit OptiX (RTX 4060) | alle Szenen, Modelle, Licht |
| gmsh | 4.15.2 aus PyPI (GPLv2+) in einer eigenen Python-Umgebung (Python 3.14), siehe `cad/LIESMICH.md` | STEP der Hersteller → OBJ |
| ImageMagick | 7.1.2 (`magick`) | PNG → WebP, verkleinern, Streifen, Ränder |
| Firefox | 161, ohne Fenster (`--headless --screenshot`) | Prüfbilder der Hausansicht, `werkzeuge/detail_bilder.sh` |
| ffmpeg | 9.1 | nur für Filme (`detail_bilder.sh …film`) |
| zsh, `systemd-run --user` | – | Skripte der Hausansicht (Speichergrenzen) |

- Die Skripte stellen Cycles fest auf OptiX (`compute_device_type = 'OPTIX'`). Ohne NVIDIA-Karte dort `CUDA`, `HIP` oder die CPU
  eintragen; das ist im Ursprung **nicht geprüft** (CPU: sehr viel langsamer). Die Warnung `HIPEW initialization failed` ist harmlos.
- Alle Blender-Aufrufe laufen ohne Fenster: `blender -b --python <skript> -- <argumente>`. Es wird nichts installiert, keine
  Erweiterung gebraucht. Die Python-Skripte außerhalb von Blender (`hausansicht/paket.py`, `pruefung.py`) brauchen nur Python 3.
- Lange Läufe mit Speichergrenze starten, z. B. `systemd-run --user --scope -q -p MemoryMax=12G -p MemorySwapMax=0 timeout 1800 blender …`.

## Arbeitsordner `<ARBEIT>`

Zwischenstände (OBJ bis 90 MB, Renderbilder, Logs, die STEP-Dateien der Hersteller) gehören **nicht** ins Repo. Lege einen Ordner
außerhalb an, im Folgenden `<ARBEIT>`, und übergib ihn den Skripten in der Umgebungsvariablen `ARBEIT` (Vorgabe: der aktuelle
Ordner). Feste Namen darin:

| Datei in `<ARBEIT>` | woher | gebraucht von |
|---|---|---|
| `cad/*.STEP` | Hersteller, siehe `cad/LIESMICH.md` | `cad/step_zu_obj.py` |
| `ns_grob.obj` | Wallbox-STEP, `cad/step_zu_obj.py … 22 0.35` | `wallbox/`, `hausansicht/` |
| `mppt.obj` | Laderegler-STEP, `cad/step_zu_obj.py` | `pv/`, `hausansicht/` |
| `multiplus.obj` | Wechselrichter-STEP, `cad/step_zu_obj.py` | `haus/`, `hausansicht/` |
| `dach.json` | Dachzeichnung aus dem eigenen Stand, siehe `haus/LIESMICH.md` | `haus/`, `hausansicht/` |
| `venv/` | Python-Umgebung mit gmsh | `cad/` |

Befehle in den LIESMICH-Dateien laufen im Repo-Ordner (`<REPO>`); `<ARBEIT>` dort durch den eigenen Pfad ersetzen.

## Reihenfolge und Abhängigkeiten

1. Werkzeuge einrichten (oben; gmsh nur, wenn CAD-Geräte gebraucht werden).
2. **CAD umrechnen** (`cad/`): STEP → `ns_grob.obj`, `mppt.obj`, `multiplus.obj`.
3. **`dach.json`** aus dem eigenen Stand (`haus/LIESMICH.md`).
4. **Modelle** exportieren: `wp/`, `netz/`, `speicher/` (ohne Eingaben), `wallbox/` (braucht `ns_grob.obj`), `pv/` (`mppt.obj`),
   `haus/` (`multiplus.obj`, `dach.json`). Ergebnis je Ansicht `modell.bin` + `modell.json`.
5. **Licht backen** (`licht/`) für jedes Modell, das sich geändert hat – `ao.bin` gehört Ecke für Ecke zu genau einer `modell.bin`.
6. **Bilder**: Rückfallbilder der Wärmepumpe (`wp/`), Wolken und Mond (`wetter/`), Eisblock (`eis/`) – unabhängig von allem anderen.
7. **Hausansicht** (`hausansicht/`): braucht `dach.json` und alle drei OBJ; baut Wärmepumpe, Speicher und Mast im eigenen Skript nach.
8. **Einbauen und prüfen** (unten).

`uebersicht/` erzeugt nichts: die 3D-Bühne der Übersicht (`seite/stern3d.mjs`) rechnet alles im Code; dort liegt nur die Probe, nach
der sie gebaut wurde.

## Bestand: woher jede erzeugte Datei stammt

„Vollständig“ heißt: Skript und Aufruf liegen hier, die Datei entsteht neu. Bytegleich ist das Ergebnis nur, wo es dabei steht.

| Datei in `seite/` | Quelle | Stand |
|---|---|---|
| `bild/wp/modell.bin` | `wp/szene.py` mit `EXPORT_BIN` | vollständig |
| `bild/wp/anlage.webp`, `anlage_aus.webp` | `wp/szene.py`, 1800 × 620, dann `magick -quality 90` | Umwandlung **nicht sicher** (Nachbau weicht in 0,005 % der Bildpunkte ab); gerendert vor dem Wärmetauscher hinten/links, der heute mitgerendert wird (von vorn rechts kaum zu sehen, nicht geprüft) |
| `bild/wp/luefter.webp` | zwölf Renderbilder `wp/szene.py … w=<Grad>`, Ausschnitt, nebeneinander | Umwandlung und Vorzeichen der Stellungen **nicht sicher** (Nachbau weicht um RMSE 0,6 % ab) |
| `bild/wallbox/modell.bin` | `cad/step_zu_obj.py` (22°, 0,35 mm) → `wallbox/wallbox_export.py` | vollständig, braucht die Hersteller-STEP |
| `bild/netz/modell.bin` | `netz/szene.py` | vollständig |
| `bild/pv/modell.bin` | `cad/step_zu_obj.py` → `pv/szene.py` | Einstellung der Umrechnung **nicht überliefert**, Ergebnis daher nicht bytegleich |
| `bild/haus/modell.bin` | `cad/step_zu_obj.py` → `haus/szene.py` + `dach.json` | Einstellung der Umrechnung **nicht überliefert**; `dach.json` des Ursprungs liegt nicht im Repo |
| `bild/speicher/modell.bin` | `speicher/szene.py` | vollständig |
| `bild/<ansicht>/ao.bin`, `schatten.png` | `licht/ao_backen.py` (256 Proben), Schatten `magick -resize 512x512` | vollständig; Verkleinern nachgeprüft (pixelgleich) |
| `bild/wetter/wolke0…5.webp`, `mond.webp` | `wetter/bausteine.py`, dann `magick -quality 90` | Proben und Umwandlung **nicht überliefert** (Nachbau mit `-quality 90` weicht in 0,014 % der Bildpunkte ab) |
| `bild/hausansicht/*` | `hausansicht/paket.sh` | vollständig; `szene.json` aus den Lagedateien nachgeprüft (bytegleich) |
| `bild/eis.webp` | `eis/eis.py`, dann `magick -resize 352x352 -quality 90` | vollständig; Umwandlung nachgeprüft (Abweichung unter einem Bildpunkt) |
| `bild/model3.png`, `modely.png` | keine Szene; Herkunft und Bearbeitung: `UEBERNAHME.md`, Abschnitt 12 | Herkunft **nicht sicher** |
| `ton/muell.mp3` | `UEBERNAHME.md`, Abschnitt 12 | Herkunft der Probe **nicht sicher** |
| `schrift/outfit.woff2` | `seite/schrift/LIESMICH.md` | vollständig |

## Dateiformat der Modelle (`modell.bin`, `ao.bin`)

- **`modell.bin`**: Dreiecke ohne Index (je drei Ecken hintereinander ein Dreieck), je Ecke **10 Bytes**, Little Endian:
  Lage `Int16 × 3` in Millimetern (Versatz 0, 2, 4), Normale `Int8 × 3` mit 127 = 1 (Versatz 6, 7, 8), Stoffnummer `Uint8`
  (Versatz 9, Index in `stoffe` der `modell.json`). Welt in Metern, z nach oben, Vorderseite nach −y. Int16 in mm begrenzt die Szene
  auf ±32,7 m. Die Gruppen (z. B. `fest`, dann `luefter`/`stecker`/`rotor`/`geraet`) liegen hintereinander in der Reihenfolge
  `format.reihenfolge` mit `format.ecken` Ecken. Gelesen in `seite/wp3dmodell.mjs` (`getInt16(o, true) / 1000`, `getInt8(o + 6) / 127`,
  `getUint8(o + 9)`), die anderen Ansichten genauso.
- **`modell.json`** (wird nicht ausgeliefert): Format, Stoffe, Kamera (`kamera`, `ziel`, `brennweite`), Anker, Kabel, Ringe usw. Die
  Zahlen stehen als `MODELL` in `seite/<ansicht>3dmodell.mjs`; die JSON selbst liegt unverändert als `test/vorlagen/<ansicht>_modell.json`.
- **`ao.bin`**: je Ecke der `modell.bin` ein Byte Umgebungsverdeckung, gleiche Reihenfolge und Anzahl; 0 = ganz verdeckt, 255 = frei;
  große ebene Flächen (Stoff `boden` bzw. `wand`) stehen auf 255.
- **`schatten.png`**: 512 × 512, 8 Bit grau, Werte linear (Weiß = freier Himmel): der Schatten der Geräte auf dem Boden von oben
  (bei der Wallbox: auf der Wand von vorn). Lage in `ao.json` → `schatten`, im Code `SCHATTEN` in `seite/<ansicht>3dmodell.mjs`;
  `ao.json` unverändert als `test/vorlagen/<ansicht>_ao.json`.

## Einbauen

| Ansicht | Dateien nach | Zahlen nachziehen in | Test |
|---|---|---|---|
| Wärmepumpe | `seite/bild/wp/` | `seite/wp3dmodell.mjs` (`MODELL`, `UMRISS`), `seite/detailmodell.mjs` (`WP_ANLAGE`, Rückfallbild) | `test/wp3d.test.js`, `test/wpanlage.test.js` |
| Wallbox | `seite/bild/wallbox/` | `seite/wb3dmodell.mjs` (`MODELL`, `SCHATTEN`, `UMRISS`) | `test/wb3d.test.js` |
| Netz | `seite/bild/netz/` | `seite/netz3dmodell.mjs` | `test/netz3d.test.js` |
| PV | `seite/bild/pv/` | `seite/pv3dmodell.mjs` (auch `ZELLEN`) | `test/pv3d.test.js` |
| Haus | `seite/bild/haus/` | `seite/haus3dmodell.mjs` | `test/haus3d.test.js` |
| Speicher | `seite/bild/speicher/` | `seite/speicher3dmodell.mjs` | `test/speicher3d.test.js` |
| Wetter | `seite/bild/wetter/` | – | `test/wetter3d.test.js` |
| Hausansicht | `seite/bild/hausansicht/` | – (`szene.json` wird gelesen) | `test/hausansicht.test.js` |
| Eisblock | `seite/bild/eis.webp` | – | `test/eis.test.js` |

1. `modell.json` und `ao.json` nach `test/vorlagen/<ansicht>_modell.json` bzw. `_ao.json` kopieren, dieselben Zahlen in
   `seite/<ansicht>3dmodell.mjs` übernehmen (Eckenzahlen, Anker, Kamera, Kabel, Schatten). `UMRISS` ist ein Quader um alle Ecken des
   Modells und muss das neue Modell umschließen. Die Tests vergleichen Code, JSON und Binärdatei.
2. Der Dienst liefert nur feste Namen aus (`src/server.js`: `WP_BILDER`, `*_MODELL`, `GEBACKEN`, `WETTER_BILDER`, `HAUS_ANSICHT`,
   `/bild/eis.webp`). Gleiche Namen behalten; ein neuer Name heißt Änderung in `src/server.js` samt Test.
3. `npm test`, dann Standbilder mit `bash werkzeuge/detail_bilder.sh wp3d|wb3d|nz3d|pv3d|hs3d|sp3d|we3d|ha` (einzeln:
   `bild <datei> '<weg>'`, Blickwinkel mit `&dreh=<gier>,<nick>`). Ansehen, auch vergrößert.
4. Am echten Tablet prüfen (Bildrate mit `?diagnose`, siehe `UEBERNAHME.md`, Abschnitt 7). Fernfotos zeigen WebGL nicht.

## Bekannte Fallen

- **Kein `.3ds` in Blender 5.3** (der Import `import_scene.max3ds` fehlt). Hersteller liefern oft `.3ds` und `.STEP` – die STEP
  nehmen und mit gmsh umrechnen (`cad/`).
- **gmsh-Netzgenerator** scheiterte an CAD-Flächen („1D mesh not forming a closed loop“, später Absturz nach 20 min). Darum nimmt
  `cad/step_zu_obj.py` die Darstellungs-Dreiecke des CAD-Kerns (`gmsh.model.mesh.importStl()`): Sekunden statt Minuten.
- **Nie Dreiecke nach Sichtbarkeit wegschneiden.** Die erste Wallbox (Sichtbarkeitstest mit 34 Richtungen) hatte ein offenes
  Gehäuse: die Fuge zwischen Abdeckung und Unterteil ist nur aus schmalen Winkeln zu sehen. Das ausgelieferte Modell behält deshalb
  alles bis 12 mm neben Sichtbarem und vier Dreiecksringe mehr (`wallbox/wallbox_export.py`). Für neue Geräte besser wie bei PV und
  Haus: ganze Teile behalten oder weglassen, ebene Flächen zusammenfassen (`DECIMATE`/`DISSOLVE`), dann je Teil reduzieren.
- **Dichtungen behalten** (Wallbox: `rubber_cord`, `o_ring`): sie schließen die Fuge des Gehäuses.
- **Schwere CAD-Außenteile** (MultiPlus-Gehäuse und Deckel, zusammen über 300 000 Dreiecke) verziehen sich beim Reduzieren:
  `haus/szene.py` baut sie als Kästen genau nach den CAD-Grenzen nach (`nachbau`).
- **Hüllkasten nach `data.transform`** ist veraltet; Grenzen aus den Ecken rechnen (`grenzen()` in `wallbox_export.py`).
- **`transform_apply`** verschiebt den Ursprung; Drehungen erst danach setzen (die Lamellen der Wärmepumpe standen sonst falsch).
- **Glare-Knoten** (Fog Glow): in Blender 5.3 ist die Art ein Eingang `Type`, nicht mehr `glare_type`.
- **Noise-Textur**: den Eingang `W` gibt es erst nach `noise_dimensions = '4D'`.
- **Eis und Glas** auf schwarzem Grund: `film_transparent_glass` macht Eis grau; undurchsichtig rendern und ein Hinterlicht nehmen,
  das die Kamera nicht sieht (`eis/eis.py`).
- **Boolean der Mondsichel** griff beim Backen nicht: `mond.webp` ist ein voller Mond, die Sichel schneidet die Seite im Shader.
- **Gebackenes Licht hängt an der Eckenfolge**: nach jedem neuen Export von `modell.bin` auch `ao.bin` neu backen.
- **Firefox ohne Fenster und das Fernfoto von Fully erfassen WebGL nicht.** Die Seite setzt im Standbild die Fläche als Bild ein;
  am Tablet selbst hinsehen.
