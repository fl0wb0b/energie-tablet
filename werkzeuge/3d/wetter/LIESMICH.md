# Wetter: Wolken und Mond als Bildtafeln

Die Wetter-Ansicht (`seite/wetter3d.mjs`) zeichnet den Himmel in WebGL; die Wolken sind vorab gebackene Bildtafeln mit Alpha, die
die Seite je Wetterlage färbt (hell bis gewittergrau), in drei Tiefen ziehen lässt und leicht quellen lässt. Sonne, Strahlen, Sterne,
Regen, Schnee, Nebel und Blitz rechnet die Seite selbst.

`bausteine.py` rendert je Lauf **einen** Baustein: einen Wolkenhaufen aus 6 bis 9 Volumenkugeln mit Rauschen (weiß, Licht von links oben
vorn, Gegenlicht von hinten; Zufall fest je Nummer) oder den Mond. Orthografische Kamera, durchsichtiger Grund.

| Ausgabe | Größe | nach |
|---|---|---|
| `wolke0.webp` … `wolke5.webp` | 512 × 384 | `seite/bild/wetter/` |
| `mond.webp` | 256 × 256 | `seite/bild/wetter/` |

## Bauen

```
cd <REPO>; mkdir -p <ARBEIT>/wetter
for i in 0 1 2 3 4 5; do TEIL=wolke$i blender -b --python werkzeuge/3d/wetter/bausteine.py -- <ARBEIT>/wetter/wolke$i.png 512 384 96; done
TEIL=mond blender -b --python werkzeuge/3d/wetter/bausteine.py -- <ARBEIT>/wetter/mond.png 256 256 96
for n in wolke0 wolke1 wolke2 wolke3 wolke4 wolke5 mond; do magick <ARBEIT>/wetter/$n.png -quality 90 seite/bild/wetter/$n.webp; done
```

**Nicht überliefert:** die Zahl der Proben (oben die Vorgabe des Skripts, 96) und der genaue Befehl der WebP-Umwandlung. Nachgeprüft:
`magick wolke0.png -quality 90` aus dem Renderbild des Ursprungs weicht vom ausgelieferten `wolke0.webp` in 0,014 % der Bildpunkte ab
– sehr wahrscheinlich dieser Befehl.

Bekannt: Die Mondsichel sollte ein Boolean (Kugel minus Kugel) ausschneiden; das griff nicht, `mond.webp` zeigt einen vollen Mond. Die
Sichel schneidet die Seite im Shader – beim Neubau ruhig so lassen.

Hausspezifisch ist hier nichts. Der Server liefert genau diese sieben Namen aus (`WETTER_BILDER` in `src/server.js`).
