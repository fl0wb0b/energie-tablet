# PV: Modell (3D, Seite „Verlauf“)

`szene.py` stellt auf eine dunkle Scheibe ein Solarmodul (1,722 × 1,134 m, 108 Halbzellen, Alurahmen) auf einem Gestell und den
Laderegler aus der CAD-Datei des Herstellers an einer Wandscheibe (als Schaubild 2,1-fach vergrößert), dazu zwei Solarkabel vom Modul
zum Regler und zwei Batteriekabel nach vorn (zum Speicher).

| Ausgabe | nach | gebraucht von |
|---|---|---|
| `modell.bin` (512 280 Bytes: 51 228 Ecken, eine Gruppe `fest`) | `seite/bild/pv/modell.bin` | `seite/pv3d.mjs`, Zahlen in `seite/pv3dmodell.mjs` |
| `modell.json` (Stoffe, `modul` = Mitte/Achsen/Maße der Zellfläche, `kabel` mit Rolle `modul`/`speicher` und Mittellinie, `lampe`, `regler`, `wand`, `scheibe`, Kamera 70 mm) | `test/vorlagen/pv_modell.json` | `test/pv3d.test.js` |

## Bauen

Voraussetzung: `<ARBEIT>/mppt.obj` (`../cad/LIESMICH.md`).

```
cd <REPO>; mkdir -p <ARBEIT>/pv
ARBEIT=<ARBEIT> EXPORT_BIN=<ARBEIT>/pv/modell blender -b --python werkzeuge/3d/pv/szene.py -- <ARBEIT>/pv/leer.png
```

Mit `BILD_DANACH=1` rendert das Skript nach dem Export noch das Probebild. Für den Export werden die CAD-Teile des Reglers
**ohne Wegschneiden** vereinfacht: doppelte Ecken weg, ebene Flächen zusammenfassen (Winkel 1,5°), dreieckig machen, je Teil auf ein
Ziel reduzieren (`t04_` Gehäuse 3600, `t05_` 3200, `t06_` 500, `t07_` 700, sonst 160); `t08_` (Stecker hinter der Blende) und `t15_`
(daneben liegendes Gehäuse einer anderen Ausführung) fallen weg. Sammelschienen und Zellen sind eigene Kästen; ihre Lage steht als
`ZELLEN` in `seite/pv3dmodell.mjs`. Danach Licht backen (`../licht/`, Name `pv`).

Unsicher: die Feinheit, mit der `mppt.obj` im Ursprung umgerechnet wurde, ist nicht überliefert – das neue Modell ist deshalb nicht
bytegleich (Eckenzahl ähnlich).

## Für das eigene Haus ersetzen

Anderer Laderegler oder Wechselrichter: dessen STEP, Zuordnung der Teile (`t04_` usw.), Ursprung und Drehung (`G`, Kommentar „CAD
(mm): Front +y …“), Lage der Klemmen (`klemme`) und der Lampe (`gp(-168, 49, 137.8)`). Das Modul ist allgemein. Wie viele Module und
Felder das Haus hat, zeigt die Seite „Felder“ (aus `pv_felder` der Konfiguration), nicht dieses Modell.
