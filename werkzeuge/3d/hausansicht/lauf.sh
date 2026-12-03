#!/usr/bin/env zsh
# Ein Bild der Szene rendern: ARBEIT=<Ordner> zsh lauf.sh <variante> <ausgabe.png> [breite hoehe proben]   (weitere Umgebung wird durchgereicht)
# ARBEIT: Arbeitsordner außerhalb des Repos mit dach.json, multiplus.obj, mppt.obj, ns_grob.obj (siehe LIESMICH.md).
# Neben <ausgabe.png> entstehen <ausgabe>.json (Lage der Anker) und <ausgabe>.log (Ausgabe von Blender).
HIER=${0:A:h}
: ${ARBEIT:?ARBEIT=<Arbeitsordner> setzen (siehe LIESMICH.md)}
export ARBEIT=${ARBEIT:A}
V=$1; A=$2; Bb=${3:-1280}; Hh=${4:-800}; P=${5:-128}
export TMPDIR=$ARBEIT/hausansicht/tmp; mkdir -p $TMPDIR
VARIANTE=$V PUNKTE=${A:r}.json systemd-run --user --scope -q -p MemoryMax=12G -p MemorySwapMax=0 timeout 1800 \
  blender -b --factory-startup --python $HIER/szene.py -- $A $Bb $Hh $P > ${A:r}.log 2>&1
echo "Ende $? – $(grep -c Error ${A:r}.log) Fehlerzeilen; $(grep 'INFO fertig' ${A:r}.log)"
