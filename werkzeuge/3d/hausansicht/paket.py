# szene.json für den Einbau: Lage aus Blender (Strahltest, Seitenkoordinaten) + Etiketten, Linien, Tippflächen, Umschalter.
# Aufruf: python3 paket.py <lage_nacht.json> <lage_tag.json> <szene.json>
import sys, json

LN, LT, AUS = sys.argv[1:4]
L = json.load(open(LN)); LTAG = json.load(open(LT))
# Tag und Nacht haben dieselbe Kamera: die Lagen müssen gleich sein (nur zur Sicherheit geprüft)
assert L['bahnen'] == LTAG['bahnen'] and L['luefter'] == LTAG['luefter'], 'Lage Tag ≠ Nacht'

ORANGE, GRUEN, GRAU, WEISS = '#f5a93b', '#69c350', '#8e8e8e', '#fff'
# Etiketten wie in seite_nacht.png / seite_tag.png, umgerechnet auf die Fläche des Codes (y 86 statt 98 im Foto: −12)
# Art: rechts = Block rechts vom Ding, linksbündig ab x; oben = Werte über dem Namen, zentriert, Grundlinie des Namens bei y;
# unten = Name über dem Wert, zentriert, Oberkante bei y. dx/dy: Zielpunkt am Ding = Anker (oben) bzw. Bodenpunkt (unten) + Versatz
LAGE = {'pv': ('rechts', 598, 200, 100, 22, 'anker'), 'speicher': ('rechts', 598, 372, 0, 0, 'anker'), 'netz': ('unten', 612, 668, 0, 0, 'boden'),
        'wp': ('unten', 342, 626, 0, 0, 'boden'), 'haus': ('unten', 205, 520, -56, 89, 'boden'), 'wallbox': ('oben', 80, 340, 0, 0, 'anker')}
ANKER_ID = {'pv': 'pv', 'speicher': 'akku', 'netz': 'netz', 'wp': 'wp', 'haus': 'haus', 'wallbox': 'wall'}
NAMEN = {'pv': 'PV', 'speicher': 'Speicher', 'netz': 'Netz', 'wp': 'Wärmepumpe', 'haus': 'Haus', 'wallbox': 'Wallbox'}
ZEILEN = {'speicher': 2}   # Speicher: Leistung und Ladestand; alle anderen eine Wertzeile
BEISPIEL = {
    'nacht': {'pv': ['0,0 kW'], 'haus': ['1,45 kW'], 'speicher': ['↓ 1,9 kW', '21 %'], 'wallbox': ['0,0 kW'], 'netz': ['0,0 kW'], 'wp': ['0,52 kW']},
    'tag': {'pv': ['6,8 kW'], 'haus': ['1,45 kW'], 'speicher': ['↑ 3,5 kW', '64 %'], 'wallbox': ['0,0 kW'], 'netz': ['↑ 1,3 kW'], 'wp': ['0,52 kW']},
}
ZUSTAND = {   # Farbe von Punkt, Bahn und Perlen; Perlen: zum_ding = von der Nabe zum Ding
    'nacht': {'pv': 'ruht', 'haus': 'nimmt', 'speicher': 'entlaedt', 'wallbox': 'ruht', 'netz': 'ruht', 'wp': 'nimmt'},
    'tag': {'pv': 'gibt', 'haus': 'nimmt', 'speicher': 'laedt', 'wallbox': 'ruht', 'netz': 'einspeisung', 'wp': 'nimmt'},
}

def breite(kid):
    texte = [t for z in BEISPIEL.values() for t in z[kid]] + [NAMEN[kid]]
    return max(max(len(t) for t in texte[:-1]) * 14.5, len(NAMEN[kid]) * 12.3)

dinge = {}
for kid, (art, x, y, dx, dy, q) in LAGE.items():
    a = L[q][ANKER_ID[kid]]; tx, ty = a[0] + dx, a[1] + dy
    n = ZEILEN.get(kid, 1); bw = breite(kid); zeilen = []
    if art == 'oben':
        for i in range(n): zeilen.append({'art': 'wert%d' % (i + 1), 'grundlinie_y': y - 34 * (n - i)})
        zeilen.append({'art': 'name', 'grundlinie_y': y})
        box = (x - bw / 2, y - 34 * n - 24, x + bw / 2, y + 7); ausr = 'mitte'; start = (x, y + 8)
    elif art == 'unten':
        zeilen.append({'art': 'name', 'grundlinie_y': y + 22})
        for i in range(n): zeilen.append({'art': 'wert%d' % (i + 1), 'grundlinie_y': y + 22 + 34 * (i + 1)})
        box = (x - bw / 2, y - 2, x + bw / 2, y + 22 + 34 * n + 8); ausr = 'mitte'; start = (x, y - 6)
    else:
        hoehe = 34 * n + 23; y0 = y - hoehe / 2 + 22
        for i in range(n): zeilen.append({'art': 'wert%d' % (i + 1), 'grundlinie_y': round(y0 + 34 * i, 1)})
        zeilen.append({'art': 'name', 'grundlinie_y': round(y0 + 34 * n - 2, 1)})
        box = (x, y - hoehe / 2 - 6, x + bw, y + hoehe / 2 + 6); ausr = 'links'; start = (x - 10, y)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    tb, th = max(96, box[2] - box[0] + 16), max(64, box[3] - box[1] + 16)
    dinge[kid] = {'name': NAMEN[kid], 'punkt': [round(tx, 1), round(ty, 1)],
                  'etikett': {'x': x, 'ausrichtung': ausr, 'zeilen': zeilen},
                  'linie': [[round(start[0], 1), round(start[1], 1)], [round(tx, 1), round(ty, 1)]],
                  'tipp': {'x': round(cx - tb / 2), 'y': round(cy - th / 2), 'b': round(tb), 'h': round(th)}}

FY = L['flaeche']['y']
U = {'haus': {'text': 'Haus', 'mitte_x': 62, 'grundlinie_y': FY + 39, 'tipp': {'x': 20, 'y': FY + 4, 'b': 84, 'h': 56}},
     'stern': {'text': 'Stern', 'mitte_x': 158, 'grundlinie_y': FY + 39, 'tipp': {'x': 112, 'y': FY + 4, 'b': 92, 'h': 56}},
     'punkt': {'text': '·', 'mitte_x': 108, 'grundlinie_y': FY + 39},
     'schrift': {'groesse': 21, 'gewicht': 600, 'aktiv': WEISS, 'inaktiv': '#6e6e6e'}, 'grundstellung': 'haus'}

lu = dict(L['luefter']); f = L['faktor']
lu.update({'drehsinn': 'im Uhrzeigersinn (Bild i = Ruhelage − i · 10°; Bild 0 entspricht dem Grundbild)',
           'bild_b_px': round(lu['b'] * f), 'bild_h_px': round(lu['h'] * f), 'dateien': {'nacht': 'luefter_nacht.webp', 'tag': 'luefter_tag.webp'}})
bahnen = {k: L['bahnen'][k] for k in ('pv', 'netz', 'speicher', 'haus', 'wp', 'wallbox')}
szene = {
    'hinweis': 'Alle Koordinaten in Entwurfspixeln der Seite (1280 × 800). Bilder bei Faktor 1,5 (1140 × 1071) für die Fläche.',
    'flaeche': L['flaeche'], 'faktor': f, 'bilder': {'nacht': 'nacht.webp', 'tag': 'tag.webp'}, 'fenster_nacht': True,
    'nabe': L['nabe'],
    'bahnen': bahnen,
    'bahnen_format': '[x, y, sichtbar] je Punkt; Punkt 0 am Ding, letzter an der Nabe; Abstand ≤ 6 px (5 px abgetastet); sichtbar per Strahltest (0 = verdeckt)',
    'dinge': dinge,
    'etikett_schrift': {'wert': {'groesse': 26, 'gewicht': 700, 'farbe': WEISS, 'pfeil_farbe': 'gibt/laedt/einspeisung #69c350, entlaedt/bezug #f5a93b'},
                        'name': {'groesse': 23, 'gewicht': 400, 'farbe': GRAU},
                        'hof': {'farbe': '#000', 'deckkraft': 0.85, 'breite': 6}},
    'speicher_segmente': L['speicher_segmente'], 'speicher_lampe': L['speicher_lampe'], 'mp_lampen': L['mp_lampen'],
    'luefter': lu, 'umschalter': U,
    'farben': {'gibt': GRUEN, 'nimmt': ORANGE, 'ruht_bahn_im_bild': '#333333', 'ruht_punkt': '#6a6a6a', 'linie': '#4a4a4a',
               'perle_orange': ['#ffffff', 'rgba(255,217,160,0.85)', 'rgba(245,169,59,0)'], 'perle_gruen': ['#ffffff', 'rgba(233,255,226,0.95)', 'rgba(105,195,80,0)'],
               'segment_an': '#19ff29 (wie akku3d, leuchtend grün)', 'mp_lampe_an': '#19ff29'},
    'zustaende_beispiel': ZUSTAND, 'werte_beispiel': BEISPIEL,
}
json.dump(szene, open(AUS, 'w'), ensure_ascii=False, indent=1)
print('szene.json', {k: len(v) for k, v in bahnen.items()}, 'Nabe', L['nabe'])
