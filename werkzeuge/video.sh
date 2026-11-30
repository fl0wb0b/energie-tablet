#!/usr/bin/env bash
# Video der Bewegung: startet den Dienst nur auf 127.0.0.1 mit der Nachbildung der Quellen (HTTP und Broker,
# nichts aus dem Netz), nimmt für stand_tag und stand_nacht je 100 Einzelbilder (15 je Sekunde, #t=0 bis 6,6)
# mit vier Firefox-Läufen nebeneinander auf und setzt sie mit ffmpeg zu bewegung.mp4 zusammen.
# Aufruf: bash werkzeuge/video.sh            (bewegung.mp4)
#         bash werkzeuge/video.sh laden      (auto_laedt.mp4: Übersicht mit ladendem Auto → Wallbox → zurück → Auto, 1280 × 800,
#                                              15 Bilder je Sekunde, aus der Vorlage stand_laden; sechs Einzelbilder auto_laedt_bild1…6.png)
#         bash werkzeuge/video.sh last <name>  (<name>.mp4: Übersicht mit der Lastfolge folge_last, 27 s, 1280 × 800, 15 Bilder je Sekunde)
set -u
HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AUS="${AUSGABE:-$HIER/../tablet_arbeit}"
BILDER="/home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/bilder_tmp"
VIDEO="/home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/bewegung.mp4"
N=100; FPS=15
MODUS="${1:-bewegung}"
TMP="$HIER/test/tmp/video"
LIMIT=(systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 60)
PIDS=()

aufraeumen() {
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null; done
  wait 2>/dev/null
  find /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet/test/tmp/video -mindepth 1 -delete 2>/dev/null; rmdir /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet/test/tmp/video 2>/dev/null
}
trap aufraeumen EXIT

mkdir -p "$AUS" "$BILDER" "$TMP"
for n in 0 1 2 3; do mkdir -p "$AUS/ffprofil$n"; done
freier_port() { python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])'; }
P_DIENST="$(freier_port)"
P_QUELLE="$(freier_port)"
P_MQTT="$(freier_port)"

cat > "$TMP/config.json" <<JSON
{
  "port": $P_DIENST,
  "adresse": "127.0.0.1",
  "mqtt": {"host": "127.0.0.1", "port": $P_MQTT, "evcc": "evcc"},
  "quellen": {
    "wpapp": "http://127.0.0.1:$P_QUELLE",
    "teslable": "http://127.0.0.1:$P_QUELLE"
  },
  "ladepunkte": {"wp": "Panasonic Leisha", "wallbox": ["EV Charger", "Garage"]},
  "autos": [
    {"name": "Model 3", "bild": "model3", "modell": "3"},
    {"name": "Model Y", "bild": "modely", "modell": "Y"}
  ],
  "raeume": {"wohn": "Wohnen", "schlaf": "Schlafen", "ki_oben": "Kind oben", "ki_unten": "Kind unten"},
  "bewegung": "voll",
  "daten": {"ordner": "$TMP/daten"}
}
JSON
mkdir -p "$TMP/daten"

node "$HIER/werkzeuge/quellen_nachbildung.js" "$P_QUELLE" "$P_MQTT" & PIDS+=($!)
EINSTELLUNGEN="$TMP/config.json" VORLAGEN=1 node "$HIER/src/main.js" >"$TMP/dienst.log" 2>&1 & PIDS+=($!)

# warten, bis der Dienst antwortet
for _ in $(seq 1 50); do
  python3 - "$P_DIENST" <<'PY' && break
import socket, sys
s = socket.socket(); s.settimeout(0.3)
try:
    s.connect(("127.0.0.1", int(sys.argv[1])))
except OSError:
    sys.exit(1)
PY
  sleep 0.2
done

# Lauf <Nummer 0..3>: jedes vierte Bild beider Vorlagen
arbeiter() {
  local n="$1" v i t
  for v in 0 1; do
    local vorlage; [ "$v" = 0 ] && vorlage=stand_tag || vorlage=stand_nacht
    for ((i=n; i<N; i+=4)); do
      t=$(awk -v i="$i" -v f="$FPS" 'BEGIN{printf "%.3f", i/f}')
      "${LIMIT[@]}" firefox --headless --no-remote --profile "$AUS/ffprofil$n" --window-size 1280,800 \
        --screenshot "$BILDER/f_$(printf %d "$v")$(printf %03d "$i").png" "http://127.0.0.1:$P_DIENST/?vorlage=$vorlage#t=$t" >/dev/null 2>&1 \
        || echo "Bild $vorlage $i fehlgeschlagen" >&2
    done
  done
}

# Film „Auto lädt“: zwei Blindabschnitte (auto:Nix öffnet nichts, die Übersicht läuft mit der Uhr t + 4 durch), dann Wallbox, dann Auto
# (je Abschnitt 4 s: Öffnen bei 0,5 s, Zurück bei 3,0 s). Gefilmt wird t = 2,5 bis 15,63 s: 6 s Übersicht, Tipp auf die Wallbox
# (8,5 s), zurück (11 s), Tipp auf das Auto (12,5 s), zurück (15 s).
LADEN_VON=2.5; LADEN_N=197
LADEN_WEG='?vorlage=stand_laden&zeige=auto:Nix,auto:Nix,wall,auto:Model%203&ablauf=1'
arbeiter_laden() {
  local n="$1" i t
  for ((i=n; i<LADEN_N; i+=4)); do
    t=$(awk -v i="$i" -v f="$FPS" -v v="$LADEN_VON" 'BEGIN{printf "%.4f", v + i/f}')
    "${LIMIT[@]}" firefox --headless --no-remote --profile "$AUS/ffprofil$n" --window-size 1280,800 \
      --screenshot "$BILDER/l_$(printf %03d "$i").png" "http://127.0.0.1:$P_DIENST/$LADEN_WEG#t=$t" >/dev/null 2>&1 \
      || echo "Bild laden $i fehlgeschlagen" >&2
  done
}
# Film „schwankende Last“: Lastfolge folge_last (T = 7200 + t, alle 5 s ein neuer Stand), t = 0 bis 26,93 s, Übersicht.
# Die Einzelbilder bleiben in bilder_tmp (s_000.png …), wenn BEHALTEN gesetzt ist.
LAST_N=404
arbeiter_last() {
  local n="$1" i t
  for ((i=n; i<LAST_N; i+=4)); do
    t=$(awk -v i="$i" -v f="$FPS" 'BEGIN{printf "%.4f", i/f}')
    "${LIMIT[@]}" firefox --headless --no-remote --profile "$AUS/ffprofil$n" --window-size 1280,800 \
      --screenshot "$BILDER/s_$(printf %03d "$i").png" "http://127.0.0.1:$P_DIENST/?vorlage=folge_last#t=$t" >/dev/null 2>&1 \
      || echo "Bild last $i fehlgeschlagen" >&2
  done
}
if [ "$MODUS" = last ]; then
  VIDEO="/home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/${2:-last}.mp4"
  arbeiter_last 0 & PIDS+=($!)
  arbeiter_last 1 & PIDS+=($!)
  arbeiter_last 2 & PIDS+=($!)
  arbeiter_last 3 & PIDS+=($!)
  wait "${PIDS[@]: -4}"
  echo "Bilder: $(find "$BILDER" -maxdepth 1 -name 's_*.png' | wc -l) von $LAST_N"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$BILDER/s_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -preset slow -crf 24 -movflags +faststart "$VIDEO" && ls -l "$VIDEO"
  if [ -z "${BEHALTEN:-}" ]; then find /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/bilder_tmp -maxdepth 1 -name 's_*.png' -delete; fi
  exit 0
fi
if [ "$MODUS" = laden ]; then
  VIDEO="/home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/auto_laedt.mp4"
  arbeiter_laden 0 & PIDS+=($!)
  arbeiter_laden 1 & PIDS+=($!)
  arbeiter_laden 2 & PIDS+=($!)
  arbeiter_laden 3 & PIDS+=($!)
  wait "${PIDS[@]: -4}"
  echo "Bilder: $(find "$BILDER" -maxdepth 1 -name 'l_*.png' | wc -l) von $LADEN_N"
  ffmpeg -y -loglevel error -framerate "$FPS" -i "$BILDER/l_%03d.png" -vf "format=yuv420p" \
    -c:v libx264 -preset slow -crf 24 -movflags +faststart "$VIDEO" && ls -l "$VIDEO"
  # sechs Einzelbilder (Übersicht, Tipp auf die Wallbox, Wallbox, zurück, Auto-Ansicht, Auto zurück) bleiben liegen
  k=1
  for i in 15 75 105 140 165 185; do
    cp "$BILDER/l_$(printf %03d "$i").png" "$AUS/auto_laedt_bild$k.png"; k=$((k + 1))
  done
  find /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/bilder_tmp -maxdepth 1 -name 'l_*.png' -delete
  exit 0
fi
arbeiter 0 & PIDS+=($!)
arbeiter 1 & PIDS+=($!)
arbeiter 2 & PIDS+=($!)
arbeiter 3 & PIDS+=($!)
wait "${PIDS[@]: -4}"
echo "Bilder: $(find "$BILDER" -maxdepth 1 -name 'f_*.png' | wc -l) von $((2 * N))"
ffmpeg -y -loglevel error -framerate "$FPS" -pattern_type glob -i "$BILDER/f_*.png" -vf "fps=30,format=yuv420p" \
  -c:v libx264 -crf 20 -movflags +faststart "$VIDEO" && ls -l "$VIDEO"
if [ -z "${BEHALTEN:-}" ]; then find /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_arbeit/bilder_tmp -maxdepth 1 -name 'f_*.png' -delete; fi
