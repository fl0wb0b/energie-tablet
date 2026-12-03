# Hausansicht der Übersicht: Grundbilder, Lüfter, `szene.json`

Die Hausansicht (Grundstellung der Übersicht links, Fläche x 0, y 86, 760 × 714 der Entwurfsfläche 1280 × 800) ist ein
vorgerendertes Bild je Tag und Nacht; live darüber zeichnet `seite/hausansicht.mjs` (Rechnung `seite/hausmodell.mjs`) die Flüsse mit
Perlen, den Lüfter der Wärmepumpe, die Speichersegmente, die Lampen der MultiPlus, Werte, Namen und den Umschalter. Wo das alles liegt,
steht in `szene.json`.

`szene.py` baut die Szene „Variante C“ (Technikraum aufgeschnitten, 44° von oben): das Haus wie `../haus/` aus `dach.json`, darin drei
MultiPlus-II und der Laderegler (CAD), davor Speicher (wie `../speicher/`), Wärmepumpe (wie `../wp/`, Lamellen hier flach, damit der
Lüfter von oben sichtbar ist), Wallbox (CAD) und ein Freileitungsmast (wie `../netz/`) mit Hausanschlusskasten; alle Flüsse laufen zu
einer Nabe vor dem mittleren MultiPlus. Varianten A und B und die Probe-Seiten waren nur Proben; dafür liegen keine Skripte hier.

| Datei | Zweck |
|---|---|
| `szene.py` | Blender-Szene; Umgebung `VARIANTE=C UEBERSICHT=1 PAKET=1 [TAG=1]`, `PAKET_JSON=<datei>` (Lage aller Teile per Strahltest), `LUEFTER=<Grad>`, `RAND=<x0,y0,x1,y1>` (nur Ausschnitt), `ARBEIT` |
| `lauf.sh` | ein Bild rendern (mit Speichergrenze, Log neben dem Bild) |
| `paket.sh` | alles: Grundbilder, Lüfterstreifen, Ränder, WebP, `szene.json`, Prüfbilder |
| `paket.py` | `szene.json` aus den Lagedateien von Tag und Nacht, dazu Etiketten, Linien, Tippflächen, Umschalter |
| `pruefung.py`, `bild.sh` | Prüfseite (Grundbild + alles aus `szene.json`) und ihr Bildschirmfoto mit Firefox ohne Fenster |

## Bauen

Voraussetzungen in `<ARBEIT>`: `dach.json`, `multiplus.obj`, `mppt.obj`, `ns_grob.obj` (siehe `../haus/LIESMICH.md` und
`../cad/LIESMICH.md`); Blender mit OptiX, ImageMagick mit WebP, Firefox, zsh.

```
cd <REPO>
ARBEIT=<ARBEIT> zsh werkzeuge/3d/hausansicht/paket.sh 256
cp <ARBEIT>/hausansicht/paket/{nacht,tag,luefter_nacht,luefter_tag}.webp <ARBEIT>/hausansicht/paket/szene.json seite/bild/hausansicht/
```

Im Ursprung dauerte ein Lauf etwa eine Minute (256 Proben, 1140 × 1071 = Faktor 1,5). Ausgabe in `<ARBEIT>/hausansicht/paket/`:

| Datei | Inhalt |
|---|---|
| `nacht.webp`, `tag.webp` (1140 × 1071, WebP Qualität 95) | Grundbild: alle Leitungen ruhend grau, Segmente und Lampen aus, Lüfter in Ruhelage; Ränder laufen weich nach Schwarz aus; nachts leuchten die Fenster, am Tag Sonne auf Dach und Wänden |
| `luefter_nacht.webp`, `luefter_tag.webp` (12 Bilder zu 63 × 51, verlustfrei) | Lüfter in Schritten von 10° über eine Flügelteilung; Bild 0 = Ruhelage im Grundbild |
| `szene.json` | `flaeche`, `faktor`, `bilder`, `nabe`, `bahnen` (je Ding Punkte `[x, y, sichtbar]` vom Ding zur Nabe, Abstand höchstens 5,4 px), `dinge` (Punkt, Linie, Tippfläche, Etikett), `speicher_segmente`, `speicher_lampe`, `mp_lampen`, `luefter`, `umschalter`, Farben und Beispielwerte |
| `pruefung_nacht.png`, `pruefung_tag.png` | Nachweis zum Ansehen: Grundbild mit allem aus `szene.json` darüber |

Nachgeprüft: `paket.py` erzeugt aus den Lagedateien des Ursprungs bytegleich die ausgelieferte `seite/bild/hausansicht/szene.json`.
Die Prüfbilder unbedingt ansehen: Bahnen, Etiketten und Tippflächen müssen auf den Leitungen und Dingen liegen.

## Für das eigene Haus ersetzen

- `dach.json` und `MITTE_PX` wie in `../haus/` (Haus, Anbau, Felder).
- Die **Lage der Geräte ums Haus** ist im Ursprung angenommen, nicht vermessen: Haus `HAUS_ORT`, Schnitt `SCHNITT_X`/`SCHNITT_Y`
  (Umgebung), Technik an der Wand (`mp_x`, MPPT), Speicher `sp_ort`, Wärmepumpe `wp_ort`, Wallbox `st_ort` (am Anbau), Mast `m_ort`
  und Hausanschlusskasten, die Wege der Flüsse (`BAHNEN`) – mit dem Menschen klären und in `szene.py` setzen.
- Die Lage der Etiketten (`LAGE` in `paket.py`) passt zu dieser Anordnung; nach einer Änderung neu setzen und die Prüfbilder ansehen.
- Andere Geräte (Wallbox, Wechselrichter, Laderegler) wie in `../cad/LIESMICH.md`.
- Die Fläche (x 0, y 86, 760 × 714) ist die der Übersicht (`seite/stern3dmodell.mjs`, `FLAECHE`); sie ist nicht hausspezifisch.
