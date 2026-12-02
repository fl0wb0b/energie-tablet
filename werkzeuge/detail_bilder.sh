#!/usr/bin/env bash
# Standbilder und Film der Detailansichten: startet den Dienst nur auf 127.0.0.1 mit der Nachbildung der Quellen
# (HTTP für WP-App, TeslaBtle, den Wetterdienst, den Verlauf von evcc und den Abfallkalender, Broker für evcc und die Wärmepumpe, Geräte auf
# 127.0.0.1 über GERAETE_PORT; nichts aus dem Netz) und VORLAGEN=1,
# macht mit Firefox ohne Fenster die Bilder aus den Vorlagen stand_detail / stand_detail_ohne_plan und den Film
# detail_oeffnen.mp4 (Übersicht → Speicher → zurück → Auto → zurück, 8 s), räumt auf.
# Aufruf: bash werkzeuge/detail_bilder.sh [bilder|film|alles|wz] (Vorgabe alles; wz: Zellspannungen und Wetter, wz_*.png,
#         dazu Wetter und Speicher mit 768 × 480 wie am Tablet; sch: Bereich „Schalten“, sch_*.png; schfilm: sch_oeffnen.mp4;
#         wd: Wetter mit Wetterdienst, wd_*.png; op: Ansicht „Optimizer“, op_*.png; au: dieselben mit Autarkie als au_*.png;
#         zs: zusammengeführter Stand, zs_*.png; wr: Wort im Ring der Wetter-Ansicht, wr_*.png; wb: Wallbox steuern, wb_*.png; li: Lichter und Geräte im Bereich „Schalten“, li_*.png;
#         pf: PV nach Modulfeldern, pf_*.png; nm: Netz mit den Kosten des laufenden Monats, nm_*.png;
#         kg: Türklingel (Überlagerung mit Musterbild, ohne Bild, 768 × 480, Übersicht ohne Klingel), kg_*.png;
#         ka: Symbol „Klingel aus“ in der Kopfleiste, ka_*.png;
#         kal: Kalender (Tonnen im Kopf, Monatsblatt Dezember/Januar, Öffnen und Schließen aus Datum und Tonnen), kal_*.png;
#         wp: Ansicht „Wärmepumpe“ mit Anlagenbild (Vorlagen stand_wp_*: läuft, steht, taut ab, Störung, Heizstab an, Werte alt,
#         WP-App fehlt; läuft auch mit 768 × 480, zu zwei Zeiten und beim Öffnen), wp_*.png; wpfilm: wp_laeuft.mp4, 5 s laufend)
#         wp3d: Ansicht „Wärmepumpe“ in 3D (Ausgangslage 1280 × 800 und 768 × 480, vier gedrehte Ansichten über &dreh=<gier>,<nick>,
#         steht, taut ab, zwei Zeiten, Öffnen und Schließen, Rückfall mit abgeschaltetem WebGL), w3_*.png; wp3dfilm: w3_flug.mp4, Kameraflug 9 s mit 30 Bildern je Sekunde
#         wb3d: Ansicht „Wallbox“ in 3D (aus, angesteckt, lädt in der Ausgangslage, lädt mit 768 × 480, lädt von rechts, links, oben
#         und hinten über &dreh=<gier>,<nick>, lädt zu zwei Zeiten, Öffnen und Schließen, Rückfall mit abgeschaltetem WebGL), wb3_*.png;
#         wb3dfilm: wb3_flug.mp4, Kameraflug 8 s mit 30 Bildern je Sekunde, lädt
#         nz3d: Ansicht „Netz“ in 3D (teuer + Bezug, günstig + Bezug, Einspeisung, ruht in der Ausgangslage, teuer + Bezug mit
#         768 × 480, von rechts, links, oben und hinten, zu zwei Zeiten, mit Monatszeile, ohne Preisverlauf, Öffnen und Schließen,
#         Rückfall mit abgeschaltetem WebGL), nz3_*.png; nz3dfilm: nz3_flug.mp4, Kameraflug 8 s mit 30 Bildern je Sekunde
#         pv3d: Ansicht „PV“, Seite „Verlauf“, in 3D (volle Sonne ohne Felder, wenig Sonne mit Feldern, Nacht in der Ausgangslage,
#         volle Sonne mit 768 × 480, von rechts, links, oben und hinten, zu zwei Zeiten, ohne Verlauf, Öffnen und Schließen, Seite
#         „Felder“, Rückfall mit abgeschaltetem WebGL), pv3_*.png; pv3dfilm: pv3_flug.mp4, Kameraflug 8 s mit 30 Bildern je Sekunde
#         hs3d: Ansicht „Haus“ in 3D (viel Verbrauch + Speicher entlädt, wenig + lädt, ohne Werte in der Ausgangslage, viel mit
#         768 × 480, von rechts, links, oben und hinten, zu zwei Zeiten, Öffnen und Schließen, Rückfall mit abgeschaltetem WebGL),
#         hs3_*.png; hs3dfilm: hs3_flug.mp4, Kameraflug 8 s mit 30 Bildern je Sekunde
#         sp3d: Ansicht „Speicher“ in 3D (lädt, entlädt, ruht, ohne Wert, fast leer, voll in der Ausgangslage, entlädt mit 768 × 480,
#         von rechts, links, oben und hinten, zu zwei Zeiten, Öffnen und Schließen, die Aufbauten ohne Zellen, ohne Verlauf und ohne
#         beides, doppelt groß, Rückfall mit abgeschaltetem WebGL in allen Aufbauten), sp3_*.png; sp3dfilm: sp3_flug.mp4, Kameraflug 8 s
#         mit 30 Bildern je Sekunde, lädt
#         we3d: Ansicht „Wetter“ mit Himmel in 3D (alle Wetterlagen, Tag und Nacht, schwacher und starker Wind, mit und ohne Verlauf
#         und Wetterdienst, 768 × 480, doppelt groß, zwei Zeiten, Blitz, Öffnen und Schließen, Rückfall mit abgeschaltetem WebGL), we3_*.png;
#         we3dfilm: we3_regen_sturm.mp4 und we3_heiter.mp4 (je 8 s mit 30 Bildern je Sekunde, dazu *_nah.mp4 nur die Szene)
#         st3d: Übersicht als 3D-Bühne (Tag, Bezug, Einspeisung, Nacht, ohne Werte, Aufbau, Öffnen und Schließen, Rückfall), st3_*.png;
#         st3dfilm: st3_film.mp4, 8 s mit 30 Bildern je Sekunde (beide in Stellung Stern, &ansicht=stern)
#         ha: Hausansicht der Übersicht (Nacht, Tag, 768 × 480, zwei Zeiten, Aufbau, ohne Werte, Stellung Stern, Öffnen), ha_*.png
#         (Ausgabe mit AUSGABE=<Ordner>)
#         bash werkzeuge/detail_bilder.sh bild <datei> '<weg ohne Rechner>'   ein einzelnes Bild zum Nachbessern
#         bash werkzeuge/detail_bilder.sh dienst   Dienst laufen lassen (Strg-C beendet), Adresse wird ausgegeben
set -u
HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AUS="${AUSGABE:-$HIER/../tablet_arbeit}"
TMP="$HIER/test/tmp/detail_bilder"
FF=(systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 90 firefox)
NODE=(systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 900 node)
PIDS=()

aufraeumen() {
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && { pkill -TERM -P "$p" 2>/dev/null; kill "$p" 2>/dev/null; }; done
  wait 2>/dev/null
  # nur der eigene Ordner (auch in einem zweiten Arbeitsbaum), danach test/tmp, wenn leer
  find "$TMP" -mindepth 1 -delete 2>/dev/null
  rmdir "$TMP" "$HIER/test/tmp" 2>/dev/null
}
trap aufraeumen EXIT
trap 'exit 130' INT TERM

mkdir -p "$AUS" "$TMP/daten"
freier_port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }
P_DIENST="$(freier_port)"
P_QUELLE="$(freier_port)"
P_MQTT="$(freier_port)"
P_GERAETE="$(freier_port)"

cat > "$TMP/config.json" <<JSON
{
  "port": $P_DIENST,
  "adresse": "127.0.0.1",
  "mqtt": {"host": "127.0.0.1", "port": $P_MQTT, "evcc": "evcc", "wp": "panasonic_heat_pump", "cop": "panasonic/cop"},
  "venus": {"host": "127.0.0.1", "port": $P_MQTT, "akku": 512},
  "schalter": [
    {"name": "Klingel", "instanz": 103, "art": "schalter", "symbol": "klingel"},
    {"name": "Kindersicherung", "instanz": 104, "art": "schalter", "symbol": "schloss"},
    {"name": "Kinderzimmer Boost", "instanz": 101, "art": "taster", "symbol": "boost"},
    {"name": "Kinderzimmer", "instanz": 100, "art": "temperatur", "min": 20, "max": 24, "schritt": 0.5, "symbol": "temperatur"}
  ],
  "quellen": {
    "evcc": "http://127.0.0.1:$P_QUELLE",
    "wpapp": "http://127.0.0.1:$P_QUELLE",
    "teslable": "http://127.0.0.1:$P_QUELLE"
  },
  "ladepunkte": {"wp": "Panasonic Leisha", "wallbox": ["EV Charger", "Garage"], "warmwasser": "BWWP"},
  "autos": [
    {"name": "Model 3", "bild": "model3", "modell": "3"},
    {"name": "Model Y", "bild": "modely", "modell": "Y"}
  ],
  "raeume": {"wohn": "Wohnen", "schlaf": "Schlafen", "ki_oben": "Kind oben", "ki_unten": "Kind unten"},
  "feuchte": {"ki_oben": {"venus": 103}, "ki_unten": {"venus": 104}, "schlaf": {"venus": 106}, "wohn": {"shelly": "ht-wohn"}},
  "geraete": [
    {"name": "Sofa", "art": "homekit", "host": "127.0.0.1", "kanal": 1, "symbol": "licht", "gruppe": "Licht"},
    {"name": "Esstisch", "art": "homekit", "host": "127.0.0.1", "kanal": 2, "symbol": "licht", "gruppe": "Licht"},
    {"name": "LED-Streifen", "art": "rgbw2", "host": "127.0.0.1", "kanal": 0, "symbol": "licht", "gruppe": "Licht", "dimmbar": true},
    {"name": "Gefrierschrank", "art": "tasmota", "host": "127.0.0.1", "nur_lesen": true, "symbol": "kaelte", "gruppe": "Haus", "warnen": {"aus": true, "ohne_antwort_min": 15}}
  ],
  "pv_felder": $(cat "$HIER/test/vorlagen/pv_felder.json"),
  "bewegung": "voll",
  "daten": {"ordner": "$TMP/daten"}
}
JSON

"${NODE[@]}" "$HIER/werkzeuge/quellen_nachbildung.js" "$P_QUELLE" "$P_MQTT" "$P_GERAETE" & PIDS+=($!)
EINSTELLUNGEN="$TMP/config.json" VORLAGEN=1 GERAETE_PORT="$P_GERAETE" WETTER_ADRESSE="http://127.0.0.1:$P_QUELLE/v1/forecast?latitude=0&longitude=0" ABFALL_ADRESSE="http://127.0.0.1:$P_QUELLE/abfall.ics" "${NODE[@]}" "$HIER/src/main.js" >"$TMP/dienst.log" 2>&1 & PIDS+=($!)
for _ in $(seq 1 50); do
  python3 -c 'import socket,sys;s=socket.socket();s.settimeout(0.3);s.connect(("127.0.0.1",int(sys.argv[1])))' "$P_DIENST" 2>/dev/null && break
  sleep 0.2
done
BASIS="http://127.0.0.1:$P_DIENST"

bild() { # <datei> <weg> [profil-nr]
  local prof="$TMP/ffprofil${3:-0}"
  mkdir -p "$prof"
  "${FF[@]}" --headless --no-remote --profile "$prof" --window-size ${FENSTER:-1280,800} --screenshot "$1" "$BASIS$2" >/dev/null 2>&1 \
    || echo "Bild $1 fehlgeschlagen" >&2
}

# Türklingel: Überlagerung (Vorlagen stand_kg_*, Musterbild statt Video), 1280 × 800 und 768 × 480; Übersicht ohne klingel (stand_tag)
kg() {
  bild "$AUS/kg_klingelt.png" "/?vorlage=stand_kg_klingelt#t=2.6" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/kg_klingelt_768.png" "/?vorlage=stand_kg_klingelt#t=2.6" 1 & b1=$!
  bild "$AUS/kg_kein_bild.png" "/?vorlage=stand_kg_kein_bild#t=2.6" 2 & b2=$!
  bild "$AUS/kg_ohne.png" "/?vorlage=stand_tag#t=2.6" 3 & b3=$!
  bild "$AUS/kg_diagnose.png" "/?vorlage=stand_kg_klingelt&diagnose#t=2.6" 4 & b4=$!
  wait $b0 $b1 $b2 $b3 $b4
  ls -l "$AUS"/kg_*.png
}

# Symbol „Klingel aus“ in der Kopfleiste (Vorlagen stand_ka*: Klingel aus mit langem Abfallhinweis, dieselbe mit Klingel an, Ansichten mit
# Symbol im Kopf), 1280 × 800 und 768 × 480; Übersicht ohne Klingel-Schalter (stand_tag) als ka_ohne.png; ka_*.png
ka() {
  bild "$AUS/ka_uebersicht.png" "/?vorlage=stand_ka#t=2.6" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/ka_uebersicht_768.png" "/?vorlage=stand_ka#t=2.6" 1 & b1=$!
  bild "$AUS/ka_wp.png" "/?vorlage=stand_ka_detail&zeige=wp#t=4" 2 & b2=$!
  bild "$AUS/ka_pv_felder.png" "/?vorlage=stand_ka_detail&zeige=pv#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/ka_an.png" "/?vorlage=stand_ka_an#t=2.6" 0 & b0=$!
  bild "$AUS/ka_ohne.png" "/?vorlage=stand_tag#t=2.6" 1 & b1=$!
  bild "$AUS/ka_pv_verlauf.png" "/?vorlage=stand_ka_detail&zeige=pv:verlauf#t=4" 2 & b2=$!
  bild "$AUS/ka_netz.png" "/?vorlage=stand_ka_detail&zeige=netz#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/ka_kalender.png" "/?vorlage=stand_ka_detail&zeige=kalender:tonnen#t=4" 0 & b0=$!
  bild "$AUS/ka_speicher.png" "/?vorlage=stand_ka_detail&zeige=speicher#t=4" 1 & b1=$!
  bild "$AUS/ka_wetter.png" "/?vorlage=stand_ka_detail&zeige=wetter#t=4" 2 & b2=$!
  bild "$AUS/ka_schalten.png" "/?vorlage=stand_ka_detail&zeige=schalten#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/ka_*.png
}

# Kalender (Vorlagen stand_kal*, stand_abfall*, stand_ka): Kopf der Übersicht mit den Tonnen des nächsten Abholtags (heute, morgen,
# in 2 und 5 Tagen, zwei Arten hell und gedämpft, drei Arten, alter Kalender, ohne Termine, ohne Kalender, mit „Klingel aus“,
# 768 × 480), die Ansicht „Kalender“ (Dezember, Januar, November, alt, ohne Termine, drei Arten, 768 × 480) und Öffnen/Schließen
# aus der Datumsfläche und aus den Tonnen; kal_*.png
kal() {
  bild "$AUS/kal_kopf_heute.png" "/?vorlage=stand_kal_heute#t=2.6" 0 & b0=$!
  bild "$AUS/kal_kopf_morgen.png" "/?vorlage=stand_abfall#t=2.6" 1 & b1=$!
  bild "$AUS/kal_kopf_2tage.png" "/?vorlage=stand_kal_zwei#t=2.6" 2 & b2=$!
  bild "$AUS/kal_kopf_5tage.png" "/?vorlage=stand_kal_fuenf#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/kal_kopf_zwei_arten.png" "/?vorlage=stand_kal#t=2.6" 0 & b0=$!
  bild "$AUS/kal_kopf_zwei_arten_spaeter.png" "/?vorlage=stand_abfall_spaeter#t=2.6" 1 & b1=$!
  bild "$AUS/kal_kopf_drei.png" "/?vorlage=stand_kal_drei#t=2.6" 2 & b2=$!
  bild "$AUS/kal_kopf_alt.png" "/?vorlage=stand_kal_alt#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/kal_kopf_leer.png" "/?vorlage=stand_kal_leer#t=2.6" 0 & b0=$!
  bild "$AUS/kal_kopf_ohne.png" "/?vorlage=stand_tag#t=2.6" 1 & b1=$!
  bild "$AUS/kal_kopf_klingel.png" "/?vorlage=stand_ka#t=2.6" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/kal_kopf_zwei_arten_768.png" "/?vorlage=stand_kal#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/kal_dezember.png" "/?vorlage=stand_kal&zeige=kalender#t=4" 0 & b0=$!
  bild "$AUS/kal_januar.png" "/?vorlage=stand_kal&zeige=kalender:weiter#t=4" 1 & b1=$!
  bild "$AUS/kal_november.png" "/?vorlage=stand_abfall&zeige=kalender#t=4" 2 & b2=$!
  bild "$AUS/kal_alt.png" "/?vorlage=stand_kal_alt&zeige=kalender#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/kal_leer.png" "/?vorlage=stand_kal_leer&zeige=kalender#t=4" 0 & b0=$!
  bild "$AUS/kal_drei.png" "/?vorlage=stand_kal_drei&zeige=kalender#t=4" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/kal_dezember_768.png" "/?vorlage=stand_kal&zeige=kalender#t=4" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/kal_januar_768.png" "/?vorlage=stand_kal&zeige=kalender:weiter#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/kal_oeffnen_datum_1.png" "/?vorlage=stand_kal&zeige=kalender&ablauf=1#t=0.68" 0 & b0=$!
  bild "$AUS/kal_oeffnen_datum_2.png" "/?vorlage=stand_kal&zeige=kalender&ablauf=1#t=0.95" 1 & b1=$!
  bild "$AUS/kal_oeffnen_tonnen_1.png" "/?vorlage=stand_kal&zeige=kalender:tonnen&ablauf=1#t=0.68" 2 & b2=$!
  bild "$AUS/kal_oeffnen_tonnen_2.png" "/?vorlage=stand_kal&zeige=kalender:tonnen&ablauf=1#t=0.95" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/kal_schliessen_datum.png" "/?vorlage=stand_kal&zeige=kalender&ablauf=1#t=3.25" 0 & b0=$!
  bild "$AUS/kal_schliessen_tonnen.png" "/?vorlage=stand_kal&zeige=kalender:tonnen&ablauf=1#t=3.25" 1 & b1=$!
  bild "$AUS/kal_geschlossen.png" "/?vorlage=stand_kal&zeige=kalender&ablauf=1#t=3.8" 2 & b2=$!
  wait $b0 $b1 $b2
  ls -l "$AUS"/kal_*.png
}

# Ansicht „Wärmepumpe“ (Vorlagen stand_wp_*), wp_*.png
wp() {
  local W="/?vorlage=stand_wp"
  bild "$AUS/wp_laeuft.png" "${W}_laeuft&zeige=wp#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/wp_laeuft_768.png" "${W}_laeuft&zeige=wp#t=4" 1 & b1=$!
  bild "$AUS/wp_laeuft_t2.png" "${W}_laeuft&zeige=wp#t=5.37" 2 & b2=$!
  bild "$AUS/wp_steht.png" "${W}_steht&zeige=wp#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wp_abtauen.png" "${W}_abtauen&zeige=wp#t=4" 0 & b0=$!
  bild "$AUS/wp_stoerung.png" "${W}_stoerung&zeige=wp#t=4" 1 & b1=$!
  bild "$AUS/wp_heizstab.png" "${W}_heizstab&zeige=wp#t=4" 2 & b2=$!
  bild "$AUS/wp_alt.png" "${W}_alt&zeige=wp#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wp_ohne_app.png" "${W}_ohne_app&zeige=wp#t=4" 0 & b0=$!
  bild "$AUS/wp_oeffnen_1.png" "${W}_laeuft&zeige=wp&ablauf=1#t=0.68" 1 & b1=$!
  bild "$AUS/wp_oeffnen_2.png" "${W}_laeuft&zeige=wp&ablauf=1#t=0.95" 2 & b2=$!
  bild "$AUS/wp_schliessen.png" "${W}_laeuft&zeige=wp&ablauf=1#t=3.25" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/wp_*.png
}

# Film der Ansicht „Wärmepumpe“, laufend (Lüfter und Lichtpunkte), 5 s ab 4 s nach dem Öffnen, wp_laeuft.mp4
wpfilm() {
  local FPS=30 N=150 D="$TMP/wpfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t
    for ((i=n; i<N; i+=4)); do
      t=$(awk -v i="$i" -v f="$FPS" 'BEGIN{printf "%.4f", 4 + i/f}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_wp_laeuft&zeige=wp#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/wp_laeuft.mp4" && ls -l "$AUS/wp_laeuft.mp4"
}

# Ansicht „Wärmepumpe“ in 3D, w3_*.png
wp3d() {
  local W="/?vorlage=stand_wp"
  bild "$AUS/w3_laeuft.png" "${W}_laeuft&zeige=wp#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/w3_laeuft_768.png" "${W}_laeuft&zeige=wp#t=4" 1 & b1=$!
  bild "$AUS/w3_laeuft_t2.png" "${W}_laeuft&zeige=wp#t=5.37" 2 & b2=$!
  bild "$AUS/w3_steht.png" "${W}_steht&zeige=wp#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/w3_rechts.png" "${W}_laeuft&zeige=wp&dreh=55,12#t=4" 0 & b0=$!
  bild "$AUS/w3_links.png" "${W}_laeuft&zeige=wp&dreh=-60,12#t=4" 1 & b1=$!
  bild "$AUS/w3_hinten.png" "${W}_laeuft&zeige=wp&dreh=180,8#t=4" 2 & b2=$!
  bild "$AUS/w3_oben.png" "${W}_laeuft&zeige=wp&dreh=0,72#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/w3_abtauen.png" "${W}_abtauen&zeige=wp#t=4" 0 & b0=$!
  bild "$AUS/w3_oeffnen.png" "${W}_laeuft&zeige=wp&ablauf=1#t=0.8" 1 & b1=$!
  bild "$AUS/w3_schliessen.png" "${W}_laeuft&zeige=wp&ablauf=1#t=3.25" 2 & b2=$!
  bild "$AUS/w3_hinten_links.png" "${W}_laeuft&zeige=wp&dreh=-135,20#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  # Rückfall: eigenes Profil mit abgeschaltetem WebGL (das gerenderte Bild mit Bildblatt und Lichtpunkten)
  for n in 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/w3_rueckfall.png" "${W}_laeuft&zeige=wp#t=4" 9 & b0=$!
  FENSTER=768,480 bild "$AUS/w3_rueckfall_768.png" "${W}_laeuft&zeige=wp#t=4" 8 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/w3_*.png
}

# Kameraflug wie in der Probe (gl.html): kurz nach rechts, einmal ganz herum, dabei hinauf und wieder herab; Lüfter läuft (ab 4 s)
wp3dfilm() {
  local FPS=30 N=270 D="$TMP/wp3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t g k
    for ((i=n; i<N; i+=4)); do
      read -r t g k < <(awk -v i="$i" -v f="$FPS" 'function gl(x){return x*x*(3-2*x)} function zw(a,b){x=(t9-a)/(b-a); if(x<0)x=0; if(x>1)x=1; return gl(x)}
        BEGIN{pi=atan2(0,-1); T=i/f; t9=T/9; if(t9>1)t9=1;
        g=(-0.45*sin(pi*zw(0.03,0.22))+2*pi*zw(0.26,0.86))*180/pi; k=0.42*sin(pi*zw(0.12,0.92))*180/pi;
        printf "%.4f %.3f %.3f", 4+T, g, k}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_wp_laeuft&zeige=wp&dreh=$g,$k#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/w3_flug.mp4" && ls -l "$AUS/w3_flug.mp4"
}

# Ansicht „Wallbox“ in 3D, wb3_*.png (Vorlagen stand_wb_frei, stand_wb_angesteckt, stand_laden)
wb3d() {
  local W="&zeige=wallbox"
  bild "$AUS/wb3_aus.png" "/?vorlage=stand_wb_frei$W#t=4" 0 & b0=$!
  bild "$AUS/wb3_angesteckt.png" "/?vorlage=stand_wb_angesteckt$W#t=4" 1 & b1=$!
  bild "$AUS/wb3_laedt.png" "/?vorlage=stand_laden$W#t=4" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/wb3_laedt_768.png" "/?vorlage=stand_laden$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wb3_rechts.png" "/?vorlage=stand_laden$W&dreh=55,10#t=4" 0 & b0=$!
  bild "$AUS/wb3_links.png" "/?vorlage=stand_laden$W&dreh=-75,10#t=4" 1 & b1=$!
  bild "$AUS/wb3_oben.png" "/?vorlage=stand_laden$W&dreh=0,65#t=4" 2 & b2=$!
  bild "$AUS/wb3_hinten.png" "/?vorlage=stand_laden$W&dreh=180,10#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wb3_laedt_t2.png" "/?vorlage=stand_laden$W#t=4.9" 0 & b0=$!
  bild "$AUS/wb3_oeffnen.png" "/?vorlage=stand_laden$W&ablauf=1#t=0.8" 1 & b1=$!
  bild "$AUS/wb3_schliessen.png" "/?vorlage=stand_laden$W&ablauf=1#t=3.25" 2 & b2=$!
  bild "$AUS/wb3_angesteckt_links.png" "/?vorlage=stand_wb_angesteckt$W&dreh=-40,25#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  # Rückfall: eigenes Profil mit abgeschaltetem WebGL (der große Ring mit Symbol wie bisher)
  for n in 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/wb3_rueckfall.png" "/?vorlage=stand_laden$W#t=4" 9 & b0=$!
  FENSTER=768,480 bild "$AUS/wb3_rueckfall_768.png" "/?vorlage=stand_laden$W#t=4" 8 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/wb3_*.png
}

# Kameraflug bei „lädt“: kurz nach rechts, einmal ganz herum, dabei hinauf und wieder herab (8 s ab 4 s nach dem Öffnen)
wb3dfilm() {
  local FPS=30 N=240 D="$TMP/wb3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t g k
    for ((i=n; i<N; i+=4)); do
      read -r t g k < <(awk -v i="$i" -v f="$FPS" 'function gl(x){return x*x*(3-2*x)} function zw(a,b){x=(t8-a)/(b-a); if(x<0)x=0; if(x>1)x=1; return gl(x)}
        BEGIN{pi=atan2(0,-1); T=i/f; t8=T/8; if(t8>1)t8=1;
        g=(-0.5*sin(pi*zw(0.03,0.24))+2*pi*zw(0.28,0.9))*180/pi; k=0.5*sin(pi*zw(0.14,0.94))*180/pi;
        printf "%.4f %.3f %.3f", 4+T, g, k}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_laden&zeige=wallbox&dreh=$g,$k#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/wb3_flug.mp4" && ls -l "$AUS/wb3_flug.mp4"
}

# Ansicht „Netz“ in 3D, nz3_*.png (Vorlagen stand_laden: teuer + Bezug; stand_nz_guenstig: günstig + Bezug; stand_nz_einspeisung:
# Einspeisung bei mittlerem Preis; stand_detail: ruht; stand_nm: mit Monatszeile; stand_nz_ohne_preise: ohne Preisverlauf)
nz3d() {
  local W="&zeige=netz"
  bild "$AUS/nz3_teuer_bezug.png" "/?vorlage=stand_laden$W#t=4" 0 & b0=$!
  bild "$AUS/nz3_guenstig_bezug.png" "/?vorlage=stand_nz_guenstig$W#t=4" 1 & b1=$!
  bild "$AUS/nz3_einspeisung.png" "/?vorlage=stand_nz_einspeisung$W#t=4" 2 & b2=$!
  bild "$AUS/nz3_ruht.png" "/?vorlage=stand_detail$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  FENSTER=768,480 bild "$AUS/nz3_teuer_bezug_768.png" "/?vorlage=stand_laden$W#t=4" 0 & b0=$!
  bild "$AUS/nz3_rechts.png" "/?vorlage=stand_laden$W&dreh=55,10#t=4" 1 & b1=$!
  bild "$AUS/nz3_links.png" "/?vorlage=stand_laden$W&dreh=-60,10#t=4" 2 & b2=$!
  bild "$AUS/nz3_oben.png" "/?vorlage=stand_laden$W&dreh=0,60#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/nz3_hinten.png" "/?vorlage=stand_laden$W&dreh=180,10#t=4" 0 & b0=$!
  bild "$AUS/nz3_teuer_bezug_t2.png" "/?vorlage=stand_laden$W#t=5.3" 1 & b1=$!
  bild "$AUS/nz3_monat.png" "/?vorlage=stand_nm$W#t=4" 2 & b2=$!
  bild "$AUS/nz3_ohne_preise.png" "/?vorlage=stand_nz_ohne_preise$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/nz3_oeffnen.png" "/?vorlage=stand_laden$W&ablauf=1#t=0.8" 0 & b0=$!
  bild "$AUS/nz3_schliessen.png" "/?vorlage=stand_laden$W&ablauf=1#t=3.25" 1 & b1=$!
  bild "$AUS/nz3_guenstig_t2.png" "/?vorlage=stand_nz_guenstig$W#t=5.3" 2 & b2=$!
  bild "$AUS/nz3_einspeisung_links.png" "/?vorlage=stand_nz_einspeisung$W&dreh=-40,25#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  # Rückfall: eigenes Profil mit abgeschaltetem WebGL (der große Ring wie bisher)
  for n in 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/nz3_rueckfall.png" "/?vorlage=stand_laden$W#t=4" 9 & b0=$!
  bild "$AUS/nz3_rueckfall_ohne_preise.png" "/?vorlage=stand_nz_ohne_preise$W#t=4" 8 & b1=$!
  wait $b0 $b1
  bild "$AUS/nz3_rueckfall_monat.png" "/?vorlage=stand_nm$W#t=4" 9
  ls -l "$AUS"/nz3_*.png
}

# Kameraflug bei „teuer + Bezug“: kurz nach rechts, einmal ganz herum, dabei hinauf und wieder herab (8 s ab 4 s nach dem Öffnen)
nz3dfilm() {
  local FPS=30 N=240 D="$TMP/nz3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t g k
    for ((i=n; i<N; i+=4)); do
      read -r t g k < <(awk -v i="$i" -v f="$FPS" 'function gl(x){return x*x*(3-2*x)} function zw(a,b){x=(t8-a)/(b-a); if(x<0)x=0; if(x>1)x=1; return gl(x)}
        BEGIN{pi=atan2(0,-1); T=i/f; t8=T/8; if(t8>1)t8=1;
        g=(-0.5*sin(pi*zw(0.03,0.24))+2*pi*zw(0.28,0.9))*180/pi; k=0.6*sin(pi*zw(0.14,0.94))*180/pi;
        printf "%.4f %.3f %.3f", 4+T, g, k}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_laden&zeige=netz&dreh=$g,$k#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/nz3_flug.mp4" && ls -l "$AUS/nz3_flug.mp4"
}

# Ansicht „PV“, Seite „Verlauf“, in 3D, pv3_*.png (Vorlagen stand_detail: volle Sonne, ohne Felder; stand_pf_tag: wenig Sonne, mit
# Feldern; stand_pv3d_nacht: Nacht; stand_pv3d_ohne_verlauf: ohne Verlauf)
pv3d() {
  local W="&zeige=pv:verlauf"
  bild "$AUS/pv3_voll.png" "/?vorlage=stand_detail$W#t=4" 0 & b0=$!
  bild "$AUS/pv3_wenig.png" "/?vorlage=stand_pf_tag$W#t=4" 1 & b1=$!
  bild "$AUS/pv3_nacht.png" "/?vorlage=stand_pv3d_nacht$W#t=4" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/pv3_voll_768.png" "/?vorlage=stand_detail$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/pv3_rechts.png" "/?vorlage=stand_detail$W&dreh=55,10#t=4" 0 & b0=$!
  bild "$AUS/pv3_links.png" "/?vorlage=stand_detail$W&dreh=-60,10#t=4" 1 & b1=$!
  bild "$AUS/pv3_oben.png" "/?vorlage=stand_detail$W&dreh=0,60#t=4" 2 & b2=$!
  bild "$AUS/pv3_hinten.png" "/?vorlage=stand_detail$W&dreh=180,10#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/pv3_voll_t2.png" "/?vorlage=stand_detail$W#t=5.3" 0 & b0=$!
  bild "$AUS/pv3_ohne_verlauf.png" "/?vorlage=stand_pv3d_ohne_verlauf$W#t=4" 1 & b1=$!
  bild "$AUS/pv3_oeffnen.png" "/?vorlage=stand_detail$W&ablauf=1#t=0.8" 2 & b2=$!
  bild "$AUS/pv3_schliessen.png" "/?vorlage=stand_detail$W&ablauf=1#t=3.25" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/pv3_felder.png" "/?vorlage=stand_pf_tag&zeige=pv#t=4" 0 & b0=$!
  bild "$AUS/pv3_wenig_t2.png" "/?vorlage=stand_pf_tag$W#t=5.3" 1 & b1=$!
  wait $b0 $b1
  # Rückfall: eigenes Profil mit abgeschaltetem WebGL (der große Ring wie bisher)
  for n in 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/pv3_rueckfall.png" "/?vorlage=stand_detail$W#t=4" 9 & b0=$!
  bild "$AUS/pv3_rueckfall_ohne_verlauf.png" "/?vorlage=stand_pv3d_ohne_verlauf$W#t=4" 8 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/pv3_*.png
}

# Kameraflug bei voller Sonne: kurz nach links, einmal ganz herum, dabei hinauf und wieder herab (8 s ab 4 s nach dem Öffnen)
pv3dfilm() {
  local FPS=30 N=240 D="$TMP/pv3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t g k
    for ((i=n; i<N; i+=4)); do
      read -r t g k < <(awk -v i="$i" -v f="$FPS" 'function gl(x){return x*x*(3-2*x)} function zw(a,b){x=(t8-a)/(b-a); if(x<0)x=0; if(x>1)x=1; return gl(x)}
        BEGIN{pi=atan2(0,-1); T=i/f; t8=T/8; if(t8>1)t8=1;
        g=(0.5*sin(pi*zw(0.03,0.24))-2*pi*zw(0.28,0.9))*180/pi; k=0.6*sin(pi*zw(0.14,0.94))*180/pi;
        printf "%.4f %.3f %.3f", 4+T, g, k}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_detail&zeige=pv:verlauf&dreh=$g,$k#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/pv3_flug.mp4" && ls -l "$AUS/pv3_flug.mp4"
}

# Ansicht „Haus“ in 3D, hs3_*.png (Vorlagen stand_haus3d_viel: 11 kW, Speicher entlädt; stand_haus3d_wenig: 0,4 kW, Speicher lädt;
# stand_haus3d_ohne: ohne Verbrauch und Speicher)
hs3d() {
  local W="&zeige=haus"
  bild "$AUS/hs3_viel.png" "/?vorlage=stand_haus3d_viel$W#t=4" 0 & b0=$!
  bild "$AUS/hs3_wenig.png" "/?vorlage=stand_haus3d_wenig$W#t=4" 1 & b1=$!
  bild "$AUS/hs3_ohne.png" "/?vorlage=stand_haus3d_ohne$W#t=4" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/hs3_viel_768.png" "/?vorlage=stand_haus3d_viel$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/hs3_rechts.png" "/?vorlage=stand_haus3d_viel$W&dreh=55,10#t=4" 0 & b0=$!
  bild "$AUS/hs3_links.png" "/?vorlage=stand_haus3d_viel$W&dreh=-60,10#t=4" 1 & b1=$!
  bild "$AUS/hs3_oben.png" "/?vorlage=stand_haus3d_viel$W&dreh=0,55#t=4" 2 & b2=$!
  bild "$AUS/hs3_hinten.png" "/?vorlage=stand_haus3d_viel$W&dreh=180,10#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/hs3_viel_t2.png" "/?vorlage=stand_haus3d_viel$W#t=5.3" 0 & b0=$!
  bild "$AUS/hs3_wenig_t2.png" "/?vorlage=stand_haus3d_wenig$W#t=5.3" 1 & b1=$!
  bild "$AUS/hs3_oeffnen.png" "/?vorlage=stand_haus3d_viel$W&ablauf=1#t=0.8" 2 & b2=$!
  bild "$AUS/hs3_schliessen.png" "/?vorlage=stand_haus3d_viel$W&ablauf=1#t=3.25" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/hs3_detail.png" "/?vorlage=stand_detail$W#t=4" 0 & b0=$!
  FENSTER=2560,1600 bild "$AUS/hs3_viel_2x.png" "/?vorlage=stand_haus3d_viel$W#t=4" 1 & b1=$!
  wait $b0 $b1
  # Rückfall: eigenes Profil mit abgeschaltetem WebGL (der große Ring wie bisher)
  for n in 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/hs3_rueckfall.png" "/?vorlage=stand_haus3d_viel$W#t=4" 9 & b0=$!
  bild "$AUS/hs3_rueckfall_detail.png" "/?vorlage=stand_detail$W#t=4" 8 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/hs3_*.png
}

# Kameraflug bei viel Verbrauch: kurz nach links, einmal ganz herum, dabei hinauf und wieder herab (8 s ab 4 s nach dem Öffnen)
hs3dfilm() {
  local FPS=30 N=240 D="$TMP/hs3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t g k
    for ((i=n; i<N; i+=4)); do
      read -r t g k < <(awk -v i="$i" -v f="$FPS" 'function gl(x){return x*x*(3-2*x)} function zw(a,b){x=(t8-a)/(b-a); if(x<0)x=0; if(x>1)x=1; return gl(x)}
        BEGIN{pi=atan2(0,-1); T=i/f; t8=T/8; if(t8>1)t8=1;
        g=(0.5*sin(pi*zw(0.03,0.24))-2*pi*zw(0.28,0.9))*180/pi; k=0.5*sin(pi*zw(0.14,0.94))*180/pi;
        printf "%.4f %.3f %.3f", 4+T, g, k}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_haus3d_viel&zeige=haus&dreh=$g,$k#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/hs3_flug.mp4" && ls -l "$AUS/hs3_flug.mp4"
}

# Ansicht „Speicher“ in 3D, sp3_*.png (Vorlagen: stand_detail lädt 1,9 kW bei 68 % mit Verlauf und Zellwerten; stand_sp3d_entlaedt
# 4,5 kW bei 62 %; stand_sp3d_ruht 62 %; stand_sp3d_ohne ohne Ladestand und Leistung; stand_sp3d_leer 4 %, entlädt 350 W;
# stand_sp3d_voll 100 %; Aufbauten stand_sp3d_ohne_zellen, stand_detail_ohne_plan, stand_sp3d_ohne_beides)
sp3d() {
  local W="&zeige=speicher"
  bild "$AUS/sp3_laedt.png" "/?vorlage=stand_detail$W#t=4" 0 & b0=$!
  bild "$AUS/sp3_entlaedt.png" "/?vorlage=stand_sp3d_entlaedt$W#t=4" 1 & b1=$!
  bild "$AUS/sp3_ruht.png" "/?vorlage=stand_sp3d_ruht$W#t=4" 2 & b2=$!
  bild "$AUS/sp3_ohne.png" "/?vorlage=stand_sp3d_ohne$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/sp3_leer.png" "/?vorlage=stand_sp3d_leer$W#t=4" 0 & b0=$!
  bild "$AUS/sp3_voll.png" "/?vorlage=stand_sp3d_voll$W#t=4" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/sp3_entlaedt_768.png" "/?vorlage=stand_sp3d_entlaedt$W#t=4" 2 & b2=$!
  bild "$AUS/sp3_laedt_t2.png" "/?vorlage=stand_detail$W#t=5.3" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/sp3_rechts.png" "/?vorlage=stand_sp3d_entlaedt$W&dreh=55,10#t=4" 0 & b0=$!
  bild "$AUS/sp3_links.png" "/?vorlage=stand_sp3d_entlaedt$W&dreh=-60,10#t=4" 1 & b1=$!
  bild "$AUS/sp3_oben.png" "/?vorlage=stand_sp3d_entlaedt$W&dreh=0,55#t=4" 2 & b2=$!
  bild "$AUS/sp3_hinten.png" "/?vorlage=stand_sp3d_entlaedt$W&dreh=180,10#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/sp3_entlaedt_t2.png" "/?vorlage=stand_sp3d_entlaedt$W#t=5.3" 0 & b0=$!
  bild "$AUS/sp3_oeffnen.png" "/?vorlage=stand_sp3d_entlaedt$W&ablauf=1#t=0.8" 1 & b1=$!
  bild "$AUS/sp3_schliessen.png" "/?vorlage=stand_sp3d_entlaedt$W&ablauf=1#t=3.25" 2 & b2=$!
  FENSTER=2560,1600 bild "$AUS/sp3_entlaedt_2x.png" "/?vorlage=stand_sp3d_entlaedt$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/sp3_ohne_zellen.png" "/?vorlage=stand_sp3d_ohne_zellen$W#t=4" 0 & b0=$!
  bild "$AUS/sp3_ohne_verlauf.png" "/?vorlage=stand_detail_ohne_plan$W#t=4" 1 & b1=$!
  bild "$AUS/sp3_ohne_beides.png" "/?vorlage=stand_sp3d_ohne_beides$W#t=4" 2 & b2=$!
  wait $b0 $b1 $b2
  # Rückfall: eigene Profile mit abgeschaltetem WebGL (der große Ring mit Bogen wie bisher), in allen vier Aufbauten
  for n in 6 7 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/sp3_rueckfall.png" "/?vorlage=stand_sp3d_entlaedt$W#t=4" 9 & b0=$!
  bild "$AUS/sp3_rueckfall_ohne_zellen.png" "/?vorlage=stand_sp3d_ohne_zellen$W#t=4" 8 & b1=$!
  bild "$AUS/sp3_rueckfall_ohne_verlauf.png" "/?vorlage=stand_detail_ohne_plan$W#t=4" 7 & b2=$!
  bild "$AUS/sp3_rueckfall_ohne_beides.png" "/?vorlage=stand_sp3d_ohne_beides$W#t=4" 6 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/sp3_*.png
}

# Kameraflug beim Laden: kurz nach links, einmal ganz herum, dabei hinauf und wieder herab (8 s ab 4 s nach dem Öffnen)
sp3dfilm() {
  local FPS=30 N=240 D="$TMP/sp3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t g k
    for ((i=n; i<N; i+=4)); do
      read -r t g k < <(awk -v i="$i" -v f="$FPS" 'function gl(x){return x*x*(3-2*x)} function zw(a,b){x=(t8-a)/(b-a); if(x<0)x=0; if(x>1)x=1; return gl(x)}
        BEGIN{pi=atan2(0,-1); T=i/f; t8=T/8; if(t8>1)t8=1;
        g=(0.5*sin(pi*zw(0.03,0.24))-2*pi*zw(0.28,0.9))*180/pi; k=0.5*sin(pi*zw(0.14,0.94))*180/pi;
        printf "%.4f %.3f %.3f", 4+T, g, k}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_detail&zeige=speicher&dreh=$g,$k#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/sp3_flug.mp4" && ls -l "$AUS/sp3_flug.mp4"
}

# Ansicht „Wetter“ mit Himmel in 3D, we3_*.png (Vorlagen stand_we_*: Abwandlungen von stand_wd je Wetterlage, Tag/Nacht, Wind;
# dazu stand_wd = Regen nachts, stand_wd_trocken = bedeckt nachts, stand_wd_schnee, stand_wd_eisregen, stand_wd_schneeschauer (nachts),
# stand_detail = wolkig ohne Wetterdienst, stand_wetter_ohne_evcc = ohne Verlauf ohne Dienst, stand_we_ohne_dienst = ohne Verlauf
# mit Dienst). Blitz: der zweite kommt 5,95 s nach dem Öffnen (#t=5.98 trifft ihn). Rückfall mit abgeschaltetem WebGL.
we3d() {
  local W="&zeige=wetter"
  local -a L=(
    "klar_tag stand_we_klar_tag 4" "klar_nacht stand_we_klar_nacht 4" "heiter stand_we_heiter 4" "heiter_nacht stand_we_heiter_nacht 4"
    "wolkig stand_detail 4" "wolkig_sturm stand_we_wolkig_sturm 4" "bedeckt stand_we_bedeckt 4" "bedeckt_nacht stand_wd_trocken 4"
    "nebel stand_we_nebel 4" "niesel stand_we_niesel 4" "regen_nacht stand_wd 4" "regen_sturm stand_we_regen_sturm 4"
    "eisregen stand_we_eisregen 4" "eisregen_nacht stand_wd_eisregen 4" "schnee stand_we_schnee 4" "schnee_nacht stand_wd_schnee 4"
    "schauer stand_we_schauer 4" "schneeschauer stand_we_schneeschauer 4" "schneeschauer_nacht stand_wd_schneeschauer 4" "gewitter stand_we_gewitter 4"
    "gewitter_blitz stand_we_gewitter 5.98" "gewitter_nacht_blitz stand_we_gewitter_nacht 5.98" "ohne stand_wetter_ohne_evcc 4" "ohne_dienst stand_we_ohne_dienst 4"
    "regen_sturm_t2 stand_we_regen_sturm 5.3" "wolkig_t2 stand_detail 5.3" "heiter_t2 stand_we_heiter 5.3" "schnee_t2 stand_we_schnee 5.3"
  )
  local i=0 e n v t
  for e in "${L[@]}"; do
    read -r n v t <<<"$e"
    bild "$AUS/we3_$n.png" "/?vorlage=$v$W#t=$t" $((i % 4)) & PIDS_B[i % 4]=$!
    i=$((i + 1))
    if ((i % 4 == 0)); then wait "${PIDS_B[@]}"; fi
  done
  wait "${PIDS_B[@]}" 2>/dev/null
  FENSTER=768,480 bild "$AUS/we3_regen_sturm_768.png" "/?vorlage=stand_we_regen_sturm$W#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/we3_heiter_768.png" "/?vorlage=stand_we_heiter$W#t=4" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/we3_ohne_dienst_768.png" "/?vorlage=stand_we_ohne_dienst$W#t=4" 2 & b2=$!
  FENSTER=2560,1600 bild "$AUS/we3_heiter_2x.png" "/?vorlage=stand_we_heiter$W#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/we3_oeffnen.png" "/?vorlage=stand_wd$W&ablauf=1#t=0.8" 0 & b0=$!
  bild "$AUS/we3_oeffnen2.png" "/?vorlage=stand_wd$W&ablauf=1#t=1.0" 1 & b1=$!
  bild "$AUS/we3_schliessen.png" "/?vorlage=stand_wd$W&ablauf=1#t=3.25" 2 & b2=$!
  bild "$AUS/we3_schliessen2.png" "/?vorlage=stand_wd$W&ablauf=1#t=3.45" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  # Rückfall: eigene Profile mit abgeschaltetem WebGL (der Ring mit Symbol wie bisher), in beiden Aufbauten, mit und ohne Dienst
  for n in 6 7 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/we3_rueckfall.png" "/?vorlage=stand_detail$W#t=4" 9 & b0=$!
  bild "$AUS/we3_rueckfall_dienst.png" "/?vorlage=stand_wd$W#t=4" 8 & b1=$!
  bild "$AUS/we3_rueckfall_ohne.png" "/?vorlage=stand_wetter_ohne_evcc$W#t=4" 7 & b2=$!
  bild "$AUS/we3_rueckfall_ohne_dienst.png" "/?vorlage=stand_we_ohne_dienst$W#t=4" 6 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/we3_*.png
}

# Film der Wetter-Ansicht: 8 s mit 30 Bildern je Sekunde ab 4 s nach dem Öffnen; Vorlage als erstes Argument, Name als zweites
we3dfilm() {
  local V="${1:-stand_we_regen_sturm}" NAME="${2:-we3_regen_sturm}" FPS=30 N=240 D="$TMP/we3dfilm_$2"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t
    for ((i=n; i<N; i+=4)); do
      t=$(awk -v i="$i" -v f="$FPS" 'BEGIN{printf "%.4f", 4 + i / f}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=$V&zeige=wetter#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/$NAME.mp4" && ls -l "$AUS/$NAME.mp4"
  # dazu die Szene allein, doppelt groß (ohne Rand der Seite)
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "crop=344:260:16:84,scale=688:520:flags=lanczos,format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/${NAME}_nah.mp4" && ls -l "$AUS/${NAME}_nah.mp4"
}

# Übersicht als 3D-Bühne (Variante B), st3_*.png: Tag (1280 × 800 und 768 × 480), Netz-Bezug mit entladendem Speicher und ladender
# Wallbox (stand_laden), Einspeisung (stand_nz_einspeisung), Nacht ohne PV (stand_nacht), ohne Werte (stand_fehlt), Aufbau beim Laden, Tag doppelt groß,
# Öffnen und Schließen der Ansichten „Speicher“ (2D) und „Wallbox“ (3D) mit &ablauf=1, Rückfall mit abgeschaltetem WebGL
st3d() {
  bild "$AUS/st3_tag.png" "/?vorlage=stand_tag&ansicht=stern#t=2.6" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/st3_tag_768.png" "/?vorlage=stand_tag&ansicht=stern#t=2.6" 1 & b1=$!
  bild "$AUS/st3_bezug.png" "/?vorlage=stand_laden&ansicht=stern#t=2.6" 2 & b2=$!
  bild "$AUS/st3_einspeisung.png" "/?vorlage=stand_nz_einspeisung&ansicht=stern#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/st3_nacht.png" "/?vorlage=stand_nacht&ansicht=stern#t=2.6" 0 & b0=$!
  bild "$AUS/st3_fehlt.png" "/?vorlage=stand_fehlt&ansicht=stern#t=2.6" 1 & b1=$!
  bild "$AUS/st3_aufbau.png" "/?vorlage=stand_tag&ansicht=stern#t=0.55" 2 & b2=$!
  bild "$AUS/st3_tag_t2.png" "/?vorlage=stand_tag&ansicht=stern#t=5.37" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  FENSTER=2560,1600 bild "$AUS/st3_tag_2x.png" "/?vorlage=stand_tag&ansicht=stern#t=2.6" 0
  local i=0 t
  for t in 0.5 0.53 0.58 0.7 3.3 3.55 3.64 3.7; do
    bild "$AUS/st3_speicher_$t.png" "/?vorlage=stand_detail&zeige=speicher&ablauf=1&ansicht=stern#t=$t" $((i % 4)) & eval "b$((i % 4))=\$!"
    i=$((i + 1)); [ $((i % 4)) = 0 ] && wait $b0 $b1 $b2 $b3
  done
  for t in 0.5 0.58 3.3 3.64; do
    bild "$AUS/st3_wallbox_$t.png" "/?vorlage=stand_laden&zeige=wallbox&ablauf=1&ansicht=stern#t=$t" $((i % 4)) & eval "b$((i % 4))=\$!"
    i=$((i + 1)); [ $((i % 4)) = 0 ] && wait $b0 $b1 $b2 $b3
  done
  # Rückfall: eigenes Profil mit abgeschaltetem WebGL (genau die 2D-Übersicht)
  for n in 8 9; do mkdir -p "$TMP/ffprofil$n"; echo 'user_pref("webgl.disabled", true);' > "$TMP/ffprofil$n/user.js"; done
  bild "$AUS/st3_rueckfall.png" "/?vorlage=stand_tag&ansicht=stern#t=2.6" 9 & b0=$!
  FENSTER=768,480 bild "$AUS/st3_rueckfall_768.png" "/?vorlage=stand_tag&ansicht=stern#t=2.6" 8 & b1=$!
  wait $b0 $b1
  bild "$AUS/st3_rueckfall_speicher.png" "/?vorlage=stand_detail&zeige=speicher&ablauf=1&ansicht=stern#t=0.58" 9
  ls -l "$AUS"/st3_*.png
}

# Film der Übersicht als 3D-Bühne (stand_tag): 8 s ab 4 s nach dem Laden (Aufbau fertig), laufende Perlen und atmende Ringe; st3_film.mp4
st3dfilm() {
  local FPS=30 N=240 D="$TMP/st3dfilm"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t
    for ((i=n; i<N; i+=4)); do
      t=$(awk -v i="$i" -v f="$FPS" 'BEGIN{printf "%.4f", 4 + i/f}')
      bild "$D/f_$(printf %03d "$i").png" "/?vorlage=stand_tag&ansicht=stern#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/st3_film.mp4" && ls -l "$AUS/st3_film.mp4"
}

# Hausansicht der Übersicht (Grundstellung), ha_*.png: Nacht und Tag mit den Werten der Probe (Vorlagen stand_haus_nacht/_tag), beide mit
# 768 × 480, Tag zu zwei weiteren Zeiten (Perlen an anderer Stelle), Aufbau nach dem Laden, Stellung Stern (&ansicht=stern), ohne Werte,
# Öffnen und Schließen der Speicher- und der Wallbox-Ansicht aus dem Ding
ha() {
  bild "$AUS/ha_nacht.png" "/?vorlage=stand_haus_nacht#t=2.6" 0 & b0=$!
  bild "$AUS/ha_tag.png" "/?vorlage=stand_haus_tag#t=2.6" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/ha_nacht_768.png" "/?vorlage=stand_haus_nacht#t=2.6" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/ha_tag_768.png" "/?vorlage=stand_haus_tag#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/ha_tag_t2.png" "/?vorlage=stand_haus_tag#t=3.3" 0 & b0=$!
  bild "$AUS/ha_tag_t3.png" "/?vorlage=stand_haus_tag#t=4.05" 1 & b1=$!
  bild "$AUS/ha_aufbau.png" "/?vorlage=stand_haus_tag#t=0.55" 2 & b2=$!
  bild "$AUS/ha_fehlt.png" "/?vorlage=stand_fehlt#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/ha_stern_nacht.png" "/?vorlage=stand_haus_nacht&ansicht=stern#t=2.6" 0 & b0=$!
  bild "$AUS/ha_stern_tag.png" "/?vorlage=stand_haus_tag&ansicht=stern#t=2.6" 1 & b1=$!
  bild "$AUS/ha_laden.png" "/?vorlage=stand_laden#t=2.6" 2 & b2=$!
  bild "$AUS/ha_einspeisung.png" "/?vorlage=stand_nz_einspeisung#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  local i=0 t
  for t in 0.5 0.58 0.7 3.3 3.64; do
    bild "$AUS/ha_speicher_$t.png" "/?vorlage=stand_detail&zeige=speicher&ablauf=1#t=$t" $((i % 4)) & eval "b$((i % 4))=\$!"
    i=$((i + 1)); [ $((i % 4)) = 0 ] && wait $b0 $b1 $b2 $b3
  done
  for t in 0.58 3.64; do
    bild "$AUS/ha_wallbox_$t.png" "/?vorlage=stand_laden&zeige=wallbox&ablauf=1#t=$t" $((i % 4)) & eval "b$((i % 4))=\$!"
    i=$((i + 1)); [ $((i % 4)) = 0 ] && wait $b0 $b1 $b2 $b3
  done
  wait $b0 $b1 $b2 $b3 # nur die Bilder (ein bloßes wait wartete auch auf Dienst und Nachbildung)
  ls -l "$AUS"/ha_*.png
}

V="vorlage=stand_detail"
bilder() {
  bild "$AUS/detail_uebersicht.png" "/?$V#t=2.6" 0 & b0=$!
  bild "$AUS/detail_auto3.png" "/?$V&zeige=auto:Model%203#t=4" 1 & b1=$!
  bild "$AUS/detail_autoy.png" "/?$V&zeige=auto:Model%20Y#t=4" 2 & b2=$!
  bild "$AUS/detail_speicher.png" "/?$V&zeige=speicher#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/detail_speicher_ohne_plan.png" "/?vorlage=stand_detail_ohne_plan&zeige=speicher#t=4" 0 & b0=$!
  bild "$AUS/detail_wp.png" "/?$V&zeige=wp#t=4" 1 & b1=$!
  bild "$AUS/detail_pv.png" "/?$V&zeige=pv#t=4" 2 & b2=$!
  bild "$AUS/detail_netz.png" "/?$V&zeige=netz#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/detail_wallbox.png" "/?$V&zeige=wallbox#t=4" 0 & b0=$!
  bild "$AUS/detail_haus.png" "/?$V&zeige=haus#t=4" 1 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/detail_*.png
}

wz() {
  bild "$AUS/wz_speicher.png" "/?$V&zeige=speicher#t=4" 0 & b0=$!
  bild "$AUS/wz_speicher_ohne_plan.png" "/?vorlage=stand_detail_ohne_plan&zeige=speicher#t=4" 1 & b1=$!
  bild "$AUS/wz_wetter.png" "/?$V&zeige=wetter#t=4" 2 & b2=$!
  bild "$AUS/wz_wetter_ohne_evcc.png" "/?vorlage=stand_wetter_ohne_evcc&zeige=wetter#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wz_wp.png" "/?vorlage=stand_wp_ohne_ww&zeige=wp#t=4" 0 & b0=$!
  bild "$AUS/wz_uebersicht.png" "/?$V#t=2.6" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/wz_wetter_768.png" "/?$V&zeige=wetter#t=4" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/wz_speicher_768.png" "/?$V&zeige=speicher#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/wz_*.png
}

# Wetter mit Wetterdienst (Vorlagen stand_wd*: Regen an zwei Tagen, trocken, Schnee), ohne Dienst (stand_detail), Übersicht
wd() {
  bild "$AUS/wd_wetter.png" "/?vorlage=stand_wd&zeige=wetter#t=4" 0 & b0=$!
  bild "$AUS/wd_wetter_trocken.png" "/?vorlage=stand_wd_trocken&zeige=wetter#t=4" 1 & b1=$!
  bild "$AUS/wd_wetter_schnee.png" "/?vorlage=stand_wd_schnee&zeige=wetter#t=4" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/wd_wetter_768.png" "/?vorlage=stand_wd&zeige=wetter#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wd_wetter_ohne_dienst.png" "/?$V&zeige=wetter#t=4" 0 & b0=$!
  bild "$AUS/wd_uebersicht.png" "/?vorlage=stand_wd#t=2.6" 1 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/wd_*.png
}

# Wort im Ring der Wetter-Ansicht: „gefrierender Regen“ (WMO 56) und „Schnee“ nach Schneeschauer (85), 1280 × 800 und 768 × 480
wr() {
  bild "$AUS/wr_gefrierend.png" "/?vorlage=stand_wd_eisregen&zeige=wetter#t=4" 0 & b0=$!
  bild "$AUS/wr_schneeschauer.png" "/?vorlage=stand_wd_schneeschauer&zeige=wetter#t=4" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/wr_gefrierend_768.png" "/?vorlage=stand_wd_eisregen&zeige=wetter#t=4" 2 & b2=$!
  wait $b0 $b1 $b2
  ls -l "$AUS"/wr_*.png
}

# Ansicht „Optimizer“ (Vorlagen stand_op mit erdachtem Plan, stand_op_ohne_plan: Berechnung älter als eine Stunde); mit „au“ als au_*.png
op() {
  local P="${1:-op}" A="${2:-ansicht}" O="${3:-ohne_plan}"
  bild "$AUS/${P}_${A}.png" "/?vorlage=stand_op&zeige=optimizer#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/${P}_${A}_768.png" "/?vorlage=stand_op&zeige=optimizer#t=4" 1 & b1=$!
  bild "$AUS/${P}_${O}.png" "/?vorlage=stand_op_ohne_plan&zeige=optimizer#t=4" 2 & b2=$!
  bild "$AUS/${P}_uebersicht.png" "/?vorlage=stand_op#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/"${P}"_*.png
}

# Zusammengeführter Stand: Übersicht aus dem laufenden Dienst mit der Nachbildung (Abfall-Hinweis, Wetter in Farbe, Schalt-Knopf,
# Autarkie in der Fußzeile), dazu die Ansichten Wetter, Optimizer, Räume, Kalender und Schalten aus ihren Vorlagen und der engste Kopf
# (stand_kopf_eng: langer Abfall-Hinweis, „−12,5° gefrierender Regen“, Schalt-Knopf); zs_*.png
zs() {
  bild "$AUS/zs_uebersicht.png" "/#t=2.6" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/zs_uebersicht_768.png" "/#t=2.6" 1 & b1=$!
  bild "$AUS/zs_wetter.png" "/?vorlage=stand_wd&zeige=wetter#t=4" 2 & b2=$!
  bild "$AUS/zs_optimizer.png" "/?vorlage=stand_op&zeige=optimizer#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/zs_raeume.png" "/?vorlage=stand_raeume&zeige=raeume#t=4" 0 & b0=$!
  bild "$AUS/zs_kalender.png" "/?vorlage=stand_abfall&zeige=kalender:tonnen#t=4" 1 & b1=$!
  bild "$AUS/zs_schalten.png" "/?vorlage=stand_schalten&zeige=schalten#t=4" 2 & b2=$!
  bild "$AUS/zs_kopf_eng.png" "/?vorlage=stand_kopf_eng#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/zs_*.png
}

# Bereich „Schalten“ (Vorlagen stand_schalten*, Klingel an / aus, ohne Verbindung)
sch() {
  local S="vorlage=stand_schalten"
  bild "$AUS/sch_uebersicht.png" "/?$S#t=2.6" 0 & b0=$!
  bild "$AUS/sch_bereich.png" "/?$S&zeige=schalten#t=4" 1 & b1=$!
  bild "$AUS/sch_unterwegs.png" "/?vorlage=stand_schalten_aus&zeige=schalten&unterwegs=Klingel@4#t=4.5" 2 & b2=$!
  bild "$AUS/sch_ohne_verbindung.png" "/?vorlage=stand_schalten_alt&zeige=schalten#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  FENSTER=768,480 bild "$AUS/sch_bereich_768.png" "/?$S&zeige=schalten#t=4" 0 & b0=$!
  bild "$AUS/sch_wp.png" "/?$S&zeige=wp#t=4" 1 & b1=$!
  bild "$AUS/sch_live.png" "/#t=2.6" 2 & b2=$!
  wait $b0 $b1 $b2
  ls -l "$AUS"/sch_*.png
}

# Wallbox steuern (Vorlagen stand_wb*: EV Charger „Smart“ mit Ladeziel, Garage „Aus“; „Schnell“ aktiv; gesperrt), wb_*.png
wb() {
  bild "$AUS/wb_ansicht.png" "/?vorlage=stand_wb&zeige=wallbox#t=4" 0 & b0=$!
  bild "$AUS/wb_schnell.png" "/?vorlage=stand_wb_schnell&zeige=wallbox#t=4" 1 & b1=$!
  bild "$AUS/wb_unterwegs.png" "/?vorlage=stand_wb&zeige=wallbox&unterwegs=Garage@4#t=4.5" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/wb_ansicht_768.png" "/?vorlage=stand_wb&zeige=wallbox#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/wb_gesperrt.png" "/?vorlage=stand_wb_gesperrt&zeige=wallbox#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/wb_schnell_768.png" "/?vorlage=stand_wb_schnell&zeige=wallbox#t=4" 1 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/wb_*.png
}

# Lichter, Steckdosen, Gefrierschrank im Bereich „Schalten“ (Vorlagen stand_li*: vier Venus-Schalter, acht Lichter, Gefrierschrank), li_*.png
li() {
  bild "$AUS/li_bereich.png" "/?vorlage=stand_li&zeige=schalten#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/li_bereich_768.png" "/?vorlage=stand_li&zeige=schalten#t=4" 1 & b1=$!
  bild "$AUS/li_gedimmt.png" "/?vorlage=stand_li_gedimmt&zeige=schalten#t=4" 2 & b2=$!
  bild "$AUS/li_warnung.png" "/?vorlage=stand_li_warnung#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/li_gesperrt.png" "/?vorlage=stand_li_gesperrt&zeige=schalten#t=4" 0 & b0=$!
  bild "$AUS/li_seiten.png" "/?vorlage=stand_li_viele&zeige=schalten#t=4" 1 & b1=$!
  bild "$AUS/li_unterwegs.png" "/?vorlage=stand_li&zeige=schalten&unterwegs=Esstisch@4#t=4.5" 2 & b2=$!
  FENSTER=768,480 bild "$AUS/li_warnung_768.png" "/?vorlage=stand_li_warnung#t=2.6" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  ls -l "$AUS"/li_*.png
}

# PV nach Modulfeldern (Vorlagen stand_pf_*: Tag, Nacht, Mikro L1 ohne Verbindung; stand_detail ohne pv_felder), pf_*.png
pf() {
  bild "$AUS/pf_tag.png" "/?vorlage=stand_pf_tag&zeige=pv#t=4" 0 & b0=$!
  bild "$AUS/pf_nacht.png" "/?vorlage=stand_pf_nacht&zeige=pv#t=4" 1 & b1=$!
  FENSTER=768,480 bild "$AUS/pf_tag_768.png" "/?vorlage=stand_pf_tag&zeige=pv#t=4" 2 & b2=$!
  bild "$AUS/pf_alt.png" "/?vorlage=stand_pf_alt&zeige=pv#t=4" 3 & b3=$!
  wait $b0 $b1 $b2 $b3
  bild "$AUS/pf_verlauf.png" "/?vorlage=stand_pf_tag&zeige=pv:verlauf#t=4" 0 & b0=$!
  bild "$AUS/pf_ohne.png" "/?$V&zeige=pv#t=4" 1 & b1=$!
  wait $b0 $b1
  ls -l "$AUS"/pf_*.png
}

# Netz-Ansicht mit der Zeile für den laufenden Monat (Vorlage stand_nm), mit 768 × 480 und ohne Monatswerte (stand_detail), nm_*.png
nm() {
  bild "$AUS/nm_netz.png" "/?vorlage=stand_nm&zeige=netz#t=4" 0 & b0=$!
  FENSTER=768,480 bild "$AUS/nm_netz_768.png" "/?vorlage=stand_nm&zeige=netz#t=4" 1 & b1=$!
  bild "$AUS/nm_netz_ohne.png" "/?$V&zeige=netz#t=4" 2 & b2=$!
  wait $b0 $b1 $b2
  ls -l "$AUS"/nm_*.png
}

# Film: Übersicht → Schalten (0,5 s) → Klingel antippen (2,2 s, unterwegs) → bestätigt (3,4 s) → zurück (4,6 s), 6 s
schfilm() {
  local FPS=30 N=180 D="$TMP/schfilm"
  mkdir -p "$D"
  weg() { # Bildnummer → Weg
    awk -v i="$1" -v f="$FPS" 'BEGIN{ t=i/f;
      if (t < 2.2) printf "/?vorlage=stand_schalten_aus&zeige=schalten&ablauf=1#t=%.4f", t;
      else if (t < 3.4) printf "/?vorlage=stand_schalten_aus&zeige=schalten&unterwegs=Klingel@10#t=%.4f", 10 + t - 2.2;
      else if (t < 4.6) printf "/?vorlage=stand_schalten&zeige=schalten&bestaetigt=Klingel@10#t=%.4f", 10 + t - 3.4;
      else printf "/?vorlage=stand_schalten&zeige=schalten&ablauf=1#t=%.4f", 3.0 + t - 4.6 }'
  }
  arbeiter() {
    local n="$1" i
    for ((i=n; i<N; i+=4)); do bild "$D/f_$(printf %03d "$i").png" "$(weg "$i")" "$n"; done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/sch_oeffnen.mp4" && ls -l "$AUS/sch_oeffnen.mp4"
}

film() {
  local FPS=30 N=240 D="$TMP/film"
  mkdir -p "$D"
  arbeiter() {
    local n="$1" i t
    for ((i=n; i<N; i+=4)); do
      t=$(awk -v i="$i" -v f="$FPS" 'BEGIN{printf "%.4f", i/f}')
      bild "$D/f_$(printf %03d "$i").png" "/?$V&zeige=speicher,auto:Model%203&ablauf=1#t=$t" "$n"
    done
  }
  arbeiter 0 & a0=$!; arbeiter 1 & a1=$!; arbeiter 2 & a2=$!; arbeiter 3 & a3=$!
  wait $a0 $a1 $a2 $a3
  echo "Film: $(find "$D" -maxdepth 1 -name 'f_*.png' | wc -l) von $N Bildern"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$D/f_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -crf 18 -movflags +faststart "$AUS/detail_oeffnen.mp4" && ls -l "$AUS/detail_oeffnen.mp4"
}

case "${1:-alles}" in
  bilder) bilder ;;
  film) film ;;
  alles) bilder; film ;;
  wz) wz ;;
  sch) sch ;;
  wb) sleep 4; wb ;;
  li) sleep 4; li ;;
  pf) sleep 4; pf ;;
  nm) sleep 4; nm ;;
  kg) sleep 4; kg ;;
  ka) sleep 4; ka ;;
  kal) sleep 4; kal ;;
  wp) sleep 4; wp ;;
  wpfilm) sleep 4; wpfilm ;;
  wp3d) sleep 4; wp3d ;;
  wp3dfilm) sleep 4; wp3dfilm ;;
  wb3d) sleep 4; wb3d ;;
  wb3dfilm) sleep 4; wb3dfilm ;;
  nz3d) sleep 4; nz3d ;;
  nz3dfilm) sleep 4; nz3dfilm ;;
  pv3d) sleep 4; pv3d ;;
  pv3dfilm) sleep 4; pv3dfilm ;;
  hs3d) sleep 4; hs3d ;;
  hs3dfilm) sleep 4; hs3dfilm ;;
  sp3d) sleep 4; sp3d ;;
  sp3dfilm) sleep 4; sp3dfilm ;;
  we3d) sleep 4; we3d ;;
  we3dfilm) sleep 4; we3dfilm stand_we_regen_sturm we3_regen_sturm; we3dfilm stand_we_heiter we3_heiter ;;
  st3d) sleep 4; st3d ;;
  st3dfilm) sleep 4; st3dfilm ;;
  ha) sleep 4; ha ;;
  wd) wd ;;
  wr) sleep 4; wr ;;
  op) op ;;
  au) op au optimizer optimizer_ohne_plan ;;
  zs) sleep 4; zs ;;
  schfilm) schfilm ;;
  bild) sleep 4; bild "$2" "$3" 0 ;;
  dienst) echo "$BASIS/?$V&zeige=speicher"; wait ;;
  *) echo "Aufruf: bash werkzeuge/detail_bilder.sh [bilder|film|alles|wz|sch|schfilm|kg|ka|kal|wp|wpfilm|wp3d|wp3dfilm|wb3d|wb3dfilm|nz3d|nz3dfilm|pv3d|pv3dfilm|hs3d|hs3dfilm|sp3d|sp3dfilm|we3d|we3dfilm|st3d|st3dfilm|ha|bild <datei> <weg>]" ;;
esac
grep -v '^$' "$TMP/dienst.log" | sed 's/^[^ ]* //' >&2
