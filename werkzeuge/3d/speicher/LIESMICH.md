# Speicher: Modell (3D)

`szene.py` baut auf einer dunklen Scheibe (Radius 1,0) ein allgemeines Batteriemodul (0,50 × 0,26 × 0,92 m) mit Frontplatte,
Ladestandsanzeige aus zehn Segmenten, Anzeige, Lampe, Schalter, Griffen, Plus- und Minuspol und je Pol ein Kabel nach vorn. Kein CAD:
Hersteller und Typ des Speichers waren nicht bekannt („einfach einen Akku modellieren“, „ein Modul reicht“).

| Ausgabe | nach | gebraucht von |
|---|---|---|
| `modell.bin` (269 640 Bytes: 26 964 Ecken, eine Gruppe `fest`) | `seite/bild/speicher/modell.bin` | `seite/speicher3d.mjs`, Zahlen in `seite/speicher3dmodell.mjs` |
| `modell.json` (Stoffe, `segmente` = Zahl/Lage/Größe, `block`, `lampe`, `kabel` mit Rolle `plus`/`minus`, `scheibe`, Kamera 70 mm) | `test/vorlagen/speicher_modell.json` | `test/speicher3d.test.js` |

## Bauen

```
cd <REPO>; mkdir -p <ARBEIT>/speicher
EXPORT_BIN=<ARBEIT>/speicher/modell blender -b --python werkzeuge/3d/speicher/szene.py -- <ARBEIT>/speicher/leer.png
```

`ANZ` muss auf der Vorgabe 1 bleiben (ausgeliefert ist ein Modul; mit mehr Blöcken ändern sich Scheibe und Kamera). Das Modell enthält
die Segmente nur dunkel; das Leuchten nach dem Ladestand und die Lichtstücke auf den Kabeln zeichnet die Seite (`SOC` wirkt nur auf
das Probebild). Danach Licht backen (`../licht/`, Name `speicher`).

## Für das eigene Haus ersetzen

Nur, wenn der Speicher anders aussehen soll: Maße `BB`, `BT`, `BH`, Zahl der Segmente `N_SEG` (dann auch die Seite), Lage der Pole und
Kabel. Hausspezifisch ist hier nichts.
