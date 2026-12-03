# Netz: Modell (3D)

`szene.py` baut auf einer dunklen Scheibe (Radius 1,38) ein Windrad, ein Gaskraftwerk (Halle, Abhitzekessel, Schornstein, Kühlzellen,
gelbe Gasleitung, Tanks) und einen Freileitungsmast mit Seilen zum Kraftwerk, zum Windrad und nach vorn „zum Haus“. Keine Eingaben,
nichts Hausspezifisches.

| Ausgabe | nach | gebraucht von |
|---|---|---|
| `modell.bin` (580 680 Bytes: 44 472 Ecken `fest`, 13 596 `rotor`) | `seite/bild/netz/modell.bin` | `seite/netz3d.mjs`, Zahlen in `seite/netz3dmodell.mjs` |
| `modell.json` (Stoffe, `rotor` = Nabe/Achse/Radius/Drehsinn, `windring`, `seile` mit Rolle und Mittellinie in Flussrichtung zum Haus, `dampf` = fünf Quellen, `mast`, `scheibe`, Kamera 70 mm) | `test/vorlagen/netz_modell.json` | `test/netz3d.test.js` |

## Bauen

```
cd <REPO>; mkdir -p <ARBEIT>/netz
EXPORT_BIN=<ARBEIT>/netz/modell blender -b --python werkzeuge/3d/netz/szene.py -- <ARBEIT>/netz/leer.png
```

Ohne `EXPORT_BIN` rendert das Skript das Probebild (`<ausgabe.png> [breite] [hoehe] [proben]`, Dampf als Volumen). Im Modell fehlen
Dampf und Lichtstücke: beides zeichnet die Seite (Dampf aus `dampf`, Lichtstücke entlang `seile`). `ROTOR` (Vorgabe 18°) ist die
Ruhestellung des Rotors; nicht ändern, ohne `stellung_grad` im Code nachzuziehen. Danach Licht backen (`../licht/`, Name `netz`).

Das Skript im Arbeitsordner und das ausgelieferte Modell haben dieselbe Uhrzeit; ein neuer Lauf ist nicht nachgeprüft (Blender nicht
gestartet). Vergleich: Eckenzahlen und Größe oben.
