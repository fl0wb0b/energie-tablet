#!/usr/bin/env zsh
# Paket für den Einbau der Hausansicht (Variante C) in die Übersicht: Grundbilder Nacht/Tag (nur die Fläche des Sterns, Faktor 1,5),
# Lüfterstreifen, szene.json, Prüfbilder. Aufruf: ARBEIT=<Ordner> zsh paket.sh [proben]
# Ausgabe nach $ARBEIT/hausansicht/paket/, Zwischenstände nach $ARBEIT/hausansicht/bau/ (siehe LIESMICH.md).
HIER=${0:A:h}; cd $HIER; P=${1:-256}
: ${ARBEIT:?ARBEIT=<Arbeitsordner> setzen (siehe LIESMICH.md)}
export ARBEIT=${ARBEIT:A}
Z=$ARBEIT/hausansicht/bau; O=$ARBEIT/hausansicht/paket; mkdir -p $Z $O
# 1) Grundbilder: alles ruhend, Segmente und Lampen aus, Lüfter in Ruhelage; dabei die Lage aller Teile (Strahltest) ausgeben
PAKET=1 UEBERSICHT=1 PAKET_JSON=$Z/lage_nacht.json zsh lauf.sh C $Z/grund_nacht.png 1140 1071 $P
PAKET=1 UEBERSICHT=1 TAG=1 PAKET_JSON=$Z/lage_tag.json zsh lauf.sh C $Z/grund_tag.png 1140 1071 $P
# 2) Lüfter: 12 Bilder über 120° (Symmetrie der drei Flügel), nur der Ausschnitt um den Flügelkreis
R=$(python3 -c "import json; l=json.load(open('$Z/lage_nacht.json'))['luefter']; f=1.5; print('%d,%d,%d,%d' % (l['x']*f, (l['y']-86)*f, (l['x']+l['b'])*f, (l['y']-86+l['h'])*f))")
for zeit in nacht tag; do
  for i in {0..11}; do
    if [ $zeit = tag ]; then T=1; else T=; fi
    TAG=$T PAKET=1 UEBERSICHT=1 LUEFTER=$((i * 10)) RAND=$R zsh lauf.sh C $Z/l_${zeit}_$(printf %02d $i).png 1140 1071 $P >/dev/null
  done
  magick $Z/l_${zeit}_??.png +append +repage -define webp:lossless=true $O/luefter_$zeit.webp
done
# 3) Ränder schwarz auslaufen lassen (links 45, rechts 105, oben 36, unten 45 Bildpunkte bei Faktor 1,5), WebP
magick -size 1140x1071 xc:white -fx "rl=min(1,i/45);rr=min(1,(w-1-i)/105);ro=min(1,j/36);ru=min(1,(h-1-j)/45);rm=min(min(rl,rr),min(ro,ru));rm*rm*(3-2*rm)" $Z/rand.png
for zeit in nacht tag; do
  magick $Z/grund_$zeit.png $Z/rand.png -compose multiply -composite -quality ${QUALI:-95} -define webp:method=6 $O/$zeit.webp
done
# 4) szene.json und Prüfbilder
python3 paket.py $Z/lage_nacht.json $Z/lage_tag.json $O/szene.json
for zeit in nacht tag; do
  python3 pruefung.py $zeit $O/szene.json $Z/pruefung_$zeit.html
  zsh bild.sh $Z/pruefung_$zeit.html $O/pruefung_$zeit.png
done
rm -rf $ARBEIT/hausansicht/ffprofil $ARBEIT/hausansicht/tmp
ls -la $O
