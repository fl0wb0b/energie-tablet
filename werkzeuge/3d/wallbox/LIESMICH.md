# Wallbox: Modell (3D)

`wallbox_export.py` macht aus der CAD-Datei der Victron EV Charging Station NS ein kleines Echtzeit-Modell: Wallbox an einer fast
schwarzen Wandplatte (0,86 × 0,82 m), dazu ein selbst gebauter Typ-2-Stecker (zwölf ovale Querschnitte, Tülle mit fünf Rippen, Achse
10° nach unten) und das Kabel, das unten aus dem Bild hängt. Stecker und Kabel sind eine eigene Gruppe: im Zustand „aus“ fehlen sie.

| Ausgabe | nach | gebraucht von |
|---|---|---|
| `modell.bin` (912 660 Bytes: 80 778 Ecken `fest` = Wallbox und Wand, 10 488 `stecker`) | `seite/bild/wallbox/modell.bin` | `seite/wb3d.mjs`, Zahlen in `seite/wb3dmodell.mjs` |
| `modell.json` (Stoffe, `ring` = Mitte/Radius/Achse des Leuchtrings, `kabel` = Mittellinie, `wallbox`, `wand`, Kamera 85 mm) | `test/vorlagen/wallbox_modell.json` | `test/wb3d.test.js` |

Stoffe: 0 blau (Abdeckung), 1 dunkel (Unterteil, Blende), 2 ring (Lichtleiter), 3 dose, 4 gummi, 5 stecker, 6 kabel, 7 wand. Den
umlaufenden Lichtbogen und die Lichtstücke auf dem Kabel rechnet die Seite aus `ring` und `kabel`.

## Bauen

Voraussetzung: `<ARBEIT>/ns_grob.obj` aus der STEP-Datei mit Winkel 22° und Abweichung 0,35 mm (`../cad/LIESMICH.md`).

```
cd <REPO>; mkdir -p <ARBEIT>/wallbox
systemd-run --user --scope -q -p MemoryMax=12G -p MemorySwapMax=0 timeout 3600 \
  blender -b --python werkzeuge/3d/wallbox/wallbox_export.py -- <ARBEIT>/ns_grob.obj <ARBEIT>/wallbox/modell
```

Dauer im Ursprung etwa 750 s, fast alles im Sichtbarkeitstest; dessen Ergebnis liegt danach in `<ARBEIT>/wallbox/sicht_160.json` und
wird beim nächsten Lauf wiederverwendet (gleiche Teile, gleiche Zahl der Richtungen). Kontrollbild dazu:
`BILD=<ARBEIT>/wallbox/kontrolle.png` (Kamera schwenken mit `DREH=<Grad>`). Danach Licht backen (`../licht/`, Name `wallbox`: die Wand
bekommt ein Schattenbild von vorn; die Wallbox wird ohne Stecker gebacken, der Stecker mit Wallbox).

Schritte im Skript: OBJ einlesen (mm → m, Front nach −y), Grenzen aus den Ecken; sicher innen liegende Teile weg (`ejot`, `bracket`,
`clinch_nut`), **Dichtungen bleiben**; Sichtbarkeitstest je Dreieck mit 160 Richtungen (Wand verdeckt), dann alles Verdeckte bis 12 mm
neben Sichtbarem und vier Dreiecksringe zurück; je Teil auf feste Zielzahlen reduzieren (Abdeckung 7500, Unterteil 6500, Blende 2600,
Lichtleiter 1800, Dose 900, …); Wand, Stecker, Kabel dazu; Ausgabe.

## Herkunft und Unsicheres

- Ausgeliefert ist der dritte Export (im Arbeitsordner `paket3d_v3`, bytegleich mit `seite/bild/wallbox/modell.bin`). Der erste
  (Sichtbarkeit mit 34 Richtungen, Dichtungen als „innen“ weggelassen) ließ das Gehäuse an der Fuge offen – der Nutzer sah es von der
  Seite; der zweite (160 Richtungen, vier Ringe) hatte noch Löcher. Lehre: siehe „Bekannte Fallen“ in `../LIESMICH.md`.
- Ob ein neuer Lauf bytegleich ist, ist nicht geprüft (Blender nicht gestartet); Eckenzahlen und Größe oben sind der Vergleich.

## Für das eigene Haus ersetzen

Eine andere Wallbox braucht ihre eigene STEP und eigene Zuordnungen im Skript: `stoffnr()` (Teilenamen → Stoff), `WEG`, die Teile
für Ring und Dose (`o_ring_1_5x125`, `socket`, `lightguide`), `ZIEL` je Teil, Lage und Form des Steckers (`ST`, `fuss`). Die Seite
erwartet einen Leuchtring (`ring`) und eine Kabellinie (`kabel`); eine Wallbox ohne Ring braucht Änderungen in `seite/wb3d.mjs`.
