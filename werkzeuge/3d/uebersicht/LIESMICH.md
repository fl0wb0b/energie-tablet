# Übersicht als 3D-Bühne (Stellung „Stern“)

Für die 3D-Bühne der Übersicht wird **nichts erzeugt**: `seite/stern3d.mjs` (WebGL von Hand) und `seite/stern3dmodell.mjs` (Rechnung)
bauen Boden, Ringe, Speichen, Perlen und Nabe im Code. Jedes Teil wird per Strahl durch seinen 2D-Bildpunkt gesetzt, darum liegen sie
genau unter Symbolen, Zahlen und Namen des SVG. Zum Nachbauen genügt das Repo.

`stern.py` ist die Blender-Probe, nach der die Bühne gebaut wurde – nur nötig, wenn das Aussehen neu entworfen werden soll. Freigegeben
waren Variante B (`STIL=ring`, erst 44° von senkrecht) und danach die Draufsicht:

```
cd <REPO>; mkdir -p <ARBEIT>/uebersicht
STIL=ring NEIG=8 MITTIG=1 HAUPT_GROESSE=3 blender -b --python werkzeuge/3d/uebersicht/stern.py -- <ARBEIT>/uebersicht/probe.png 256
```

- Weitere Stile der Probe: `puck`, `neon`, `glas`, `mini`/`ringmini` (die kleinen Modelle der Detailansichten auf den Ringen; liest
  dafür `seite/bild/<ansicht>/modell.bin` und `test/vorlagen/<ansicht>_modell.json` aus dem Repo – im Ursprung aus dem Arbeitsordner;
  dieser Weg ist nach dem Umzug nicht erneut gelaufen).
- Die Probe rendert nur die Bühne ohne Symbole und Texte; im Ursprung kamen diese als Bildschirmfoto der Seite mit ausgeblendeten
  Ringen darüber (`magick -compose lighten`). Das Profil dafür liegt nicht im Repo.
- Die Zahlen der Probe (Kamera, Maße in Entwurfspixeln, Licht) wurden von Hand in `seite/stern3dmodell.mjs` übernommen; die Seite
  ist maßgeblich, nicht die Probe (z. B. `KAMERA.neigung` 8, Bodenlicht unter der Nabe).

Hausspezifisch ist hier nichts.
