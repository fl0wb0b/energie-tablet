# Haus: Modell (3D)

`szene.py` baut das Haus **aus der Dachzeichnung der PV-Felder** (`dach.json`): Umriss und First ergeben ein flaches Satteldach mit
8° Neigung aus blauem Blech (eine Etage, Wände nach innen gerückt), die Modulfelder liegen als Raster auf dem Dach, Feld 9 auf einem
Anbau links. Rechts vorn eine Wandscheibe mit drei Victron MultiPlus-II (Gehäuse, Deckel und Schild als Kästen nach den Grenzen der
CAD-Teile, Eckstücke, Verschraubungen und Wandhalter aus der CAD), Kabel zum Haus und Batteriekabel nach vorn.

| Ausgabe | nach | gebraucht von |
|---|---|---|
| `modell.bin` (334 290 Bytes: 21 216 Ecken `fest`, 12 213 `geraet` = **ein** MultiPlus im eigenen Ursprung) | `seite/bild/haus/modell.bin` | `seite/haus3d.mjs`, Zahlen in `seite/haus3dmodell.mjs` |
| `modell.json` (Stoffe, `geraete` = drei Orte des Geräts, `geraet` Maße, `lampen`, `kabel` mit Rolle `haus`/`speicher`, `haus`, `wand`, `scheibe`, Kamera 70 mm) | `test/vorlagen/haus_modell.json` | `test/haus3d.test.js` |

Die Seite zeichnet die Gruppe `geraet` dreimal an die Orte aus `geraete`.

## Eingaben

- `<ARBEIT>/multiplus.obj` aus der STEP des Herstellers (`../cad/LIESMICH.md`).
- `<ARBEIT>/dach.json` = `detail.pv.felder.zeichnung` aus dem Stand des eigenen Dienstes (gibt es nur mit `pv_felder` in der
  Konfiguration); gebraucht werden `zelle`, `teile` und in `umrisse` je ein Eintrag `art: "dach"` und `art: "first"`:

```
curl -s http://<NAS-IP>:8091/api/stand | python3 -c "import json,sys; json.dump(json.load(sys.stdin)['detail']['pv']['felder']['zeichnung'], open(sys.argv[1], 'w'))" <ARBEIT>/dach.json
```

  Zum Ausprobieren ohne eigenes Dach geht dasselbe mit `< test/vorlagen/stand_pf_tag.json` statt `curl`. Ohne PV-Felder die Datei von
  Hand schreiben (Form wie `pv_felder` in `README.md`, Abschnitt „Einstellungen“; Bildmaß 784 × 859 = Maßstab 1). Die `dach.json` des
  Ursprungs liegt bewusst nicht im Repo.

## Bauen

```
cd <REPO>; mkdir -p <ARBEIT>/haus
ARBEIT=<ARBEIT> EXPORT_BIN=<ARBEIT>/haus/modell blender -b --python werkzeuge/3d/haus/szene.py -- <ARBEIT>/haus/leer.png
```

Mit `BILD_DANACH=1` rendert das Skript nach dem Export noch das Probebild. Danach Licht backen (`../licht/`, Name `haus`: das Gerät
wird am ersten Ort gebacken, die anderen beiden verdecken nur; ein Wert gilt für alle drei).

## Für das eigene Haus ersetzen

- `dach.json` (siehe oben) und `MITTE_PX` (Bildpunkt der Dachzeichnung, der in die Mitte der Szene kommt; im Ursprung 482 | 549).
- Feld 9 als Anbau (`t['feld'] == 9`), Felder außerhalb des Dachumrisses (im Ursprung ein Schuppen im Garten) fallen weg.
- Wandhöhe, Fenster und Tür sind frei gewählt, nicht nach dem echten Haus.
- Gerät und Anzahl: drei MultiPlus-II 48/5000. Andere Wechselrichter: eigene STEP, Teilezuordnung (`WEG`, `nachbau(...)`, `ZIELE`),
  Maße in `geraet`, Abstand `ABST`, Maßstab `S`; eine andere Anzahl braucht auch Änderungen in `seite/haus3d.mjs`.
- Ein anderes Haus ergibt andere Ecken: danach immer `modell.json` übernehmen und das Licht neu backen.
