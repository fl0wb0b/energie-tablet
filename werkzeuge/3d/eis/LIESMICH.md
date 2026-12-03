# Eisblock für ein „eingefrorenes“ Zimmer

`eis.py` rendert einen unruhigen Block aus durchscheinendem Eis mit blauem Inneren, von hinten blau durchleuchtet, mit Schneekante
oben und sieben Eiszapfen, auf durchsichtigem Grund. Die Übersicht legt ihn hinter einen Raum der Raumzeile, wenn die WP-App für
diesen Raum ein laufendes Lüften mit Ansage meldet (`lueften`, siehe `README.md`).

| Ausgabe | nach |
|---|---|
| `eis.webp` (352 × 352, etwa 13 kB) | `seite/bild/eis.webp` (fester Weg `/bild/eis.webp` in `src/server.js`) |

## Bauen

```
cd <REPO>; mkdir -p <ARBEIT>/eis
blender -b --python werkzeuge/3d/eis/eis.py -- <ARBEIT>/eis/eis.png 660 660 256
magick <ARBEIT>/eis/eis.png -resize 352x352 -quality 90 seite/bild/eis.webp
```

660 × 660 und 256 Proben sind die Vorgaben des Skripts (so im Ursprung). Nachgeprüft: der Befehl `magick` macht aus dem Renderbild des
Ursprungs das ausgelieferte `eis.webp` bis auf weniger als einen Bildpunkt.

Lehre aus fünf Renderläufen: `film_transparent_glass` macht Eis auf schwarzem Grund grau – undurchsichtig rendern und ein Hinterlicht
nehmen, das die Kamera nicht sieht (so im Skript). Hausspezifisch ist hier nichts.
