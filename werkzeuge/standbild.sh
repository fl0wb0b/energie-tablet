#!/usr/bin/env bash
# Standbilder der Seite: startet den Dienst nur auf 127.0.0.1 mit der Nachbildung der Quellen
# (HTTP für WP-App und TeslaBtle, Broker für evcc; nichts aus dem Netz), macht mit Firefox ohne Fenster
# Bilder der Vorlagen Tag und Nacht, ein Bild des laufenden Dienstes mit Broker und eines, nachdem der
# Broker beendet wurde (nach 32 s: evcc gilt als veraltet), und räumt auf. Aufruf: bash werkzeuge/standbild.sh
set -u
HIER="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AUS="${AUSGABE:-$HIER/../tablet_arbeit}"
PROFIL="$AUS/ffprofil"
TMP="$HIER/test/tmp/standbild"
LIMIT=(systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 90)
PIDS=()

aufraeumen() {
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null; done
  wait 2>/dev/null
  find /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_c/test/tmp/standbild -mindepth 1 -delete 2>/dev/null; rmdir /home/fl0wb0b/Dokumente/heishamonr-optimizer/arbeit/tablet_c/test/tmp/standbild 2>/dev/null
}
trap aufraeumen EXIT

mkdir -p "$AUS" "$PROFIL" "$TMP"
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

node "$HIER/werkzeuge/quellen_nachbildung.js" "$P_QUELLE" & PIDS+=($!)
# Broker in einem eigenen Lauf (HTTP dort auf einem beliebigen freien Port), damit er allein beendet werden kann
node "$HIER/werkzeuge/quellen_nachbildung.js" 0 "$P_MQTT" & P_BROKER=$!; PIDS+=($P_BROKER)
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

bild() { # <Vorlage oder leer für den laufenden Dienst> <Breite> <Höhe> <Datei>
  local q=""; [ -n "$1" ] && q="?vorlage=$1"
  "${LIMIT[@]}" firefox --headless --no-remote --profile "$PROFIL" --window-size "$2,$3" \
    --screenshot "$4" "http://127.0.0.1:$P_DIENST/$q#t=2.6" >/dev/null 2>&1 \
    || echo "Bild $4 fehlgeschlagen" >&2
}

bild stand_tag   1280 800 "$AUS/mqtt_tag.png"
bild stand_nacht 1280 800 "$AUS/mqtt_nacht.png"
sleep 3 # evcc über den Broker ist da
bild ""          1280 800 "$AUS/mqtt_live.png"
kill "$P_BROKER" 2>/dev/null
sleep 32 # länger als die Grenze von 30 s ohne Nachricht von evcc
bild ""          1280 800 "$AUS/mqtt_ohne_broker.png"
grep -v '^$' "$TMP/dienst.log" | sed 's/^[^ ]* //' >&2
ls -l "$AUS"/mqtt_*.png
