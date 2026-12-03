# CAD der Hersteller umrechnen (STEP → OBJ)

Blender 5.3 liest weder STEP noch `.3ds`. Die CAD-Dateien der Hersteller werden deshalb mit gmsh in eine OBJ-Datei umgerechnet,
je Bauteil ein Objekt `t<Nummer>_<Bauteil>` (die Nummer ist die Reihenfolge der Körper in der STEP-Datei). Die Szenen der Ansichten
lesen diese OBJ und wählen Teile über die Namen aus.

| Datei | Zweck |
|---|---|
| `step_teile.py` | Bauteile einer STEP auflisten: Nummer, Name, Farbe, Maße in mm (JSON und die 28 größten auf dem Bildschirm) |
| `step_zu_obj.py` | STEP → OBJ (+ JSON mit Name, Farbe und Dreieckszahl je Bauteil) |
| `schau.py` | OBJ in Blender ansehen (Kontrollbild), eingestellt auf den Laderegler |

## gmsh einrichten (einmal)

Im Ursprung: gmsh 4.15.2 aus PyPI (Wheel etwa 40 MB, Lizenz GPLv2+) in einer eigenen Umgebung, nichts am System (zusammen etwa 120 MB).
Das Herunterladen geht ins Internet – vorher den Menschen fragen.

```
python3 -m venv <ARBEIT>/venv
<ARBEIT>/venv/bin/pip install gmsh==4.15.2
```

## Dateien der Hersteller

**Nicht ins Repo kopieren** (Nutzungsbedingungen der Hersteller). Im Ursprung hat der Mensch sie selbst von den Produktseiten bei
Victron Energy geladen (Bereich Downloads/technische Unterlagen, 3D-Datei als STEP; genaue Stelle nicht geprüft) und geschickt. Sie
liegen danach in `<ARBEIT>/cad/` unter den Namen der rechten Spalte (Klammern im Originalnamen stören in der Shell).

| Gerät im Ursprung | Originalname der Datei | in `<ARBEIT>/cad/` | Inhalt laut `step_teile.py` |
|---|---|---|---|
| Wallbox Victron EV Charging Station NS (blau, ohne Anzeige) | `EV-Charging-station-NS-(step).STEP` (61 MB, SolidWorks 2022, STEP AP214) | `wallbox.STEP` | 47 Bauteile, Abdeckung 292,8 × 372,1 mm |
| Laderegler Victron SmartSolar MPPT 150/85 … 250/100-Tr | nicht festgehalten (gleichnamig zur `.3ds`, 7,2 MB) | `mppt.STEP` | 15 Körper; Körper 15 ist ein daneben liegendes Gehäuse der MC4-Ausführung und wird weggelassen |
| Wechselrichter Victron MultiPlus-II 48/5000 230 V (Artikel PMP482505000) | `MultiPlus-II-48V-5000VA-230V-PMP482505000-(step).STEP` (80 MB) | `multiplus.STEP` | 171 Bauteile samt Innenleben |

Achtung, Verwechslung: Es gibt die Wallbox auch mit Anzeige (`EV-Charging-station-(step).STEP`, andere Maße) – für die NS gilt nur
die Datei mit „NS“ im Namen. Andere Geräte: deren STEP nehmen; die Teilenamen und -nummern sind dann andere (siehe unten).

## Umrechnen

```
cd <REPO>
<ARBEIT>/venv/bin/python werkzeuge/3d/cad/step_teile.py <ARBEIT>/cad/wallbox.STEP <ARBEIT>/cad/wallbox_teile.json
<ARBEIT>/venv/bin/python werkzeuge/3d/cad/step_zu_obj.py <ARBEIT>/cad/wallbox.STEP <ARBEIT>/ns_grob.obj <ARBEIT>/ns_grob.json 22 0.35
<ARBEIT>/venv/bin/python werkzeuge/3d/cad/step_zu_obj.py <ARBEIT>/cad/mppt.STEP <ARBEIT>/mppt.obj <ARBEIT>/mppt.json <Winkel> <Abweichung>
<ARBEIT>/venv/bin/python werkzeuge/3d/cad/step_zu_obj.py <ARBEIT>/cad/multiplus.STEP <ARBEIT>/multiplus.obj <ARBEIT>/multiplus.json <Winkel> <Abweichung>
```

Die beiden Zahlen sind die Feinheit der Dreiecke: höchste Winkelabweichung in Grad (Vorgabe 16) und höchste Abweichung von der
Fläche in mm (Vorgabe 0,5); ein dritter Wert wird nicht benutzt.

| Ausgabe | Einstellung im Ursprung | Ergebnis im Ursprung |
|---|---|---|
| `ns_grob.obj` | 22°, 0,35 mm (aus dem Protokoll des Ursprungs) | 47 Bauteile, 646 426 Dreiecke |
| `mppt.obj` | **nicht überliefert** | 15 Bauteile, 370 106 Dreiecke (Körper 15 allein 315 696). Nachgerechnet: 9°/0,04 mm ergibt 364 182, 8°/0,1 mm 389 128, die Vorgabe nur 73 633 |
| `multiplus.obj` | **nicht überliefert** | 171 Bauteile, 809 454 Dreiecke, 25 s |

Für die Probebilder der Wallbox gab es auch eine feine Fassung (12°, 0,08 mm: 2,3 Mio. Dreiecke) – für die Modelle nicht nötig. Die
Szenen reduzieren die Teile ohnehin auf feste Zielzahlen; eine andere Feinheit ändert das Ergebnis wenig, macht es aber nicht bytegleich.

## Ansehen

```
blender -b --python werkzeuge/3d/cad/schau.py -- <ARBEIT>/mppt.obj <ARBEIT>/mppt_schau.png [DREH] [NEIG]
```

Die Drehung `M` und die Farben nach Teilenamen in `schau.py` passen zum Laderegler; für andere Geräte anpassen.

## Für das eigene Haus ersetzen

Die Szenen wählen Teile über Namen und Nummern der Victron-Dateien aus, z. B. `wallbox_export.py`: `front_cover`, `lightguide`,
`socket`, `o_ring_1_5x125` (Mitte und Radius des Leuchtrings), weggelassen `ejot`, `bracket`, `clinch_nut`; `pv/szene.py`: `t04_`
(Gehäuse, blau), `t15_` (fremdes Gehäuse, weg), `t08_` (Stecker hinter der Blende, weg); `haus/szene.py`: `front_cover`,
`service_cover`, `sticker`, `corner`, `wall_mount` und eine Liste von Innenteilen (`WEG`). Mit einem anderen Gerät erst
`step_teile.py` und `schau.py` laufen lassen, dann diese Zuordnungen und die Maße (Ursprung, Drehung) in der Szene anpassen.
