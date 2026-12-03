#!/usr/bin/env zsh
# Bildschirmfoto einer Seite mit Firefox ohne Fenster: ARBEIT=<Ordner> zsh bild.sh <seite.html> <ausgabe.png> [breite,hoehe]
# Profil und Zwischendateien von Firefox liegen in $ARBEIT/hausansicht/ (paket.sh räumt sie am Ende weg).
: ${ARBEIT:?ARBEIT=<Arbeitsordner> setzen (siehe LIESMICH.md)}
BAU=${ARBEIT:A}/hausansicht; PROF=$BAU/ffprofil; mkdir -p $PROF $BAU/tmp
TMPDIR=$BAU/tmp systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 timeout 90 \
  firefox --headless --no-remote --profile $PROF --window-size ${3:-1280,800} --screenshot ${2:A} file://${1:A} >/dev/null 2>&1 || echo "Bild $2 fehlgeschlagen" >&2
