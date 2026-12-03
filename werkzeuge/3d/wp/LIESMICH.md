# Wärmepumpe: Modell (3D) und Anlagenbild (Rückfall)

`szene.py` baut das Außengerät einer Panasonic Aquarea L (5 kW, etwa 980 × 996 × 430 mm, nach dem Produktbild nachmodelliert, kein
CAD, kein Schriftzug) mit Lamellengitter, Lüfter, Wärmetauscher hinten und links, dazu Vorlauf (orange) und Rücklauf (blau) als
leuchtende Rohre zu einem Plattenheizkörper. Keine Eingabedateien.

| Ausgabe | nach | gebraucht von |
|---|---|---|
| `modell.bin` (268 800 Bytes: 17 868 Ecken `fest`, 9 012 `luefter`) | `seite/bild/wp/modell.bin` | `seite/wp3d.mjs`, Zahlen in `seite/wp3dmodell.mjs` |
| `modell.json` | `test/vorlagen/wp_modell.json` | `test/wp3d.test.js` |
| `anlage.webp`, `anlage_aus.webp` (1800 × 620, Alpha) | `seite/bild/wp/` | Rückfall ohne WebGL (`seite/detail.mjs`) |
| `luefter.webp` (3312 × 244 = 12 Bilder zu 276 × 244) | `seite/bild/wp/` | Lüfter im Rückfallbild |
| Lage im Bild (`anlage.json`) | `test/vorlagen/wp_anlage.json` und `WP_ANLAGE` in `seite/detailmodell.mjs` | `test/wpanlage.test.js` |

## Modell für Echtzeit-3D

```
cd <REPO>; mkdir -p <ARBEIT>/wp
EXPORT=<ARBEIT>/wp/modell.js EXPORT_BIN=<ARBEIT>/wp/modell blender -b --python werkzeuge/3d/wp/szene.py -- <ARBEIT>/wp/leer.png
```

`EXPORT` muss gesetzt sein (die JS-Datei mit Float-Zahlen war für die Probeseite und wird nicht gebraucht); `EXPORT_BIN` schreibt
`modell.bin` und `modell.json`. Gerendert wird dabei nichts. Gruppe `luefter` = Nabe und drei Flügel, sie dreht um `achse`.
`anker` (Rohrenden, Fuß von Gerät und Heizkörper) tragen die Texte der Ansicht; `kamera` (2,2 | −8,6 | 1,9), `ziel` (1,5 | 0 | 0,52) und
70 mm Brennweite ergeben dieselbe Ausgangslage wie das Rückfallbild. Danach Licht backen (`../licht/`, Name `wp`, ohne Schattenbild).

## Rückfallbild und Lüfterstreifen

```
blender -b --python werkzeuge/3d/wp/szene.py -- <ARBEIT>/wp/f_00.png 1800 620 96 w=0
blender -b --python werkzeuge/3d/wp/szene.py -- <ARBEIT>/wp/aus.png 1800 620 96 w=0 rohre=aus
for i in {1..11}; do blender -b --python werkzeuge/3d/wp/szene.py -- <ARBEIT>/wp/f_$(printf %02d $i).png 1800 620 96 w=$((-10 * i)); done
magick <ARBEIT>/wp/f_00.png -quality 90 seite/bild/wp/anlage.webp
magick <ARBEIT>/wp/aus.png -quality 90 seite/bild/wp/anlage_aus.webp
magick <ARBEIT>/wp/f_{00..11}.png -crop 276x244+91+177 +repage +append -quality 90 seite/bild/wp/luefter.webp
PUNKTE=<ARBEIT>/wp/punkte.json blender -b --python werkzeuge/3d/wp/szene.py -- <ARBEIT>/wp/punkte.png 1800 620 16 w=0
```

- Argument 5 `w=<Grad>` stellt den Lüfter, Argument 6 `rohre=aus` macht die Rohre dunkel (Anlage steht). Die Reihenfolge der
  Argumente ist fest (Breite, Höhe, Proben davor angeben).
- Der Streifen: zwölf Stellungen je 10° = eine Flügelteilung (120°); von links nach rechts abgespielt dreht der Lüfter im
  Uhrzeigersinn (von vorn); Bild 0 deckt sich mit `anlage.webp`. **Nicht überliefert:** das Vorzeichen der Stellungen (oben
  abgeleitet: im Uhrzeigersinn heißt kleinerer Winkel, so rechnet auch `hausansicht/szene.py`), die Zahl der Proben (Vorgabe 96) und der
  genaue Umwandlungsbefehl. Nachgeprüft am Arbeitsordner des Ursprungs: `-quality 90` trifft `anlage.webp` bis auf 0,005 % der
  Bildpunkte, der Streifen weicht um RMSE 0,6 % ab. Nach dem Bauen Bild 0 und 1 vergleichen (Drehsinn).
- `punkte.json` enthält die Rohrenden (`vor_von`, `vor_bis`, `rue_von`, `rue_bis`) und die Fußpunkte in Bildpixeln; sie gehen nach
  `vorlauf`/`ruecklauf` in `wp_anlage.json` bzw. `WP_ANLAGE`. Lüfterfeld (x 91, y 177, 276 × 244) und die Umrisse von Gerät und
  Heizkörper wurden am Bild ausgemessen (wie, ist nicht überliefert).
- Die ausgelieferten Bilder sind am 01.12. gerendert, **bevor** der Wärmetauscher hinten und links dazukam; die heutige Szene rendert
  ihn mit (von vorn rechts kaum sichtbar, nicht nachgeprüft).

## Für das eigene Haus ersetzen

Andere Wärmepumpe: Maße und Aufbau des Geräts oben in `szene.py` (`BR`, `T`, `HO`, Gitterfeld, Lamellen, Lüfter). Die Lage der Rohre
(`ZV`, `ZR`, `HKX`) und der Heizkörper bestimmen die Anker der Texte – nach einer Änderung `modell.json` und `punkte.json` neu
übernehmen; `test/wp3d.test.js` prüft, dass die Anker in der Ausgangslage auf die Rohrenden des Rückfallbilds fallen (3 px).
