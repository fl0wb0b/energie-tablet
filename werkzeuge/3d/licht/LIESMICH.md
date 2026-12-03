# Gebackenes Licht: `ao.bin` und `schatten.png`

`ao_backen.py` backt in Blender/Cycles für ein fertiges Modell die Umgebungsverdeckung je Ecke (`ao.bin`) und den Schatten der Geräte
auf der großen Fläche (`schatten.png`). Das Tablet rechnet dafür nichts: die Shader dämpfen damit nur das Licht. Fehlt eine der
Dateien, zeichnet die Ansicht wie ohne (kein 2D-Rückfall).

| Ausgabe in `<ARBEIT>/licht/<name>/` | nach | Bedeutung |
|---|---|---|
| `ao.bin` | `seite/bild/<name>/ao.bin` | je Ecke der `modell.bin` ein Byte, gleiche Reihenfolge und Anzahl; 0 = ganz verdeckt, 255 = frei; Boden/Wand 255 |
| `ao.json` | `test/vorlagen/<name>_ao.json`, Zahlen von `schatten` als `SCHATTEN` in `seite/<name>3dmodell.mjs` (Wallbox: `wb3dmodell.mjs`) | Reichweite, Proben, Lage des Schattenbilds |
| `schatten.png` (1024 × 1024, grau, linear) | verkleinert auf 512 × 512 nach `seite/bild/<name>/schatten.png` | Boden von oben (netz, pv, haus, speicher), bei der Wallbox die Wand von vorn; die Wärmepumpe hat keins |
| `kontrolle.png` | – | nur die Verdeckung, grau, aus der Kamera der Ansicht (zum Ansehen) |

## Backen

`<name>` muss genau `wp`, `wallbox`, `netz`, `pv`, `haus` oder `speicher` sein: danach richten sich die Reichweite (0,14 / 0,06 /
0,18 / 0,25 / 0,16 / 0,22 m) und die Sonderfälle (Haus: Gerät am ersten Ort, die beiden anderen Kopien nur als Verdecker; Wallbox: die
feste Gruppe ohne Stecker, weil er im Zustand „aus“ fehlt; Rotor und Lüfter an Ort und Stelle).

```
cd <REPO>
for n in wp wallbox netz pv haus speicher; do
  blender -b --python werkzeuge/3d/licht/ao_backen.py -- seite/bild/$n/modell.bin test/vorlagen/${n}_modell.json <ARBEIT>/licht/$n $n 256
done
for n in wallbox netz pv haus speicher; do magick <ARBEIT>/licht/$n/schatten.png -resize 512x512 seite/bild/$n/schatten.png; done
for n in wp wallbox netz pv haus speicher; do cp <ARBEIT>/licht/$n/ao.bin seite/bild/$n/; cp <ARBEIT>/licht/$n/ao.json test/vorlagen/${n}_ao.json; done
```

Im Ursprung: 256 Proben (steht in `ao.json`), alle sechs zusammen wenige Minuten mit OptiX. Das Verkleinern mit `magick -resize 512x512`
ist nachgeprüft: aus den 1024er Bildern des Ursprungs entstehen pixelgleich die ausgelieferten `schatten.png`. Ob ein neues Backen
bytegleich ist, ist nicht geprüft.

Wichtig: **nach jedem neuen Export einer `modell.bin` neu backen** – `ao.bin` gilt nur für genau diese Ecken
(`test/<ansicht>3d.test.js` prüft die Länge). Wie stark die Verdeckung wirkt (K/K2 je Ansicht) und wo sie abgeschaltet ist (Mast,
Gasleitung, Hauswände, Zellen, Rohre der Wärmepumpe), steht in den Shadern der Seite (`seite/*3d.mjs`), nicht hier.

Hausspezifisch ist hier nichts; das Haus-Modell selbst ist es (`../haus/`).
