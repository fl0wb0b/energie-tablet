# Prüfbild: Grundbild aus dem Paket in der Fläche, darüber alles aus szene.json (Bahnen sichtbar/verdeckt, Nabe, Punkte, Linien,
# Etiketten mit Beispielwerten, Tippflächen, Speichersegmente, Lampen, Lüfter mit einem Bild aus dem Streifen, Umschalter).
# Aufruf: python3 pruefung.py <nacht|tag> <szene.json> <ausgabe.html>
import sys, json, os, base64

ZEIT, SZ, AUS = sys.argv[1:4]
S = json.load(open(SZ)); PK = os.path.dirname(os.path.abspath(SZ))
rel = lambda n: os.path.relpath(os.path.join(PK, n), os.path.dirname(os.path.abspath(AUS)))
# Schrift der Seite aus dem Repo (werkzeuge/3d/hausansicht → seite/schrift)
schrift = base64.b64encode(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'seite', 'schrift', 'outfit.woff2'), 'rb').read()).decode()
FL = S['flaeche']; F = S['faktor']
FARBE = {'pv': '#e8c53a', 'netz': '#4a90d9', 'speicher': '#69c350', 'haus': '#f5a93b', 'wp': '#ff6b6b', 'wallbox': '#c77dff'}
ZF = {'gibt': '#69c350', 'laedt': '#69c350', 'einspeisung': '#69c350', 'nimmt': '#f5a93b', 'entlaedt': '#f5a93b', 'bezug': '#f5a93b', 'ruht': '#6a6a6a'}
HOF = ' stroke="#000" stroke-opacity="0.85" stroke-width="6" stroke-linejoin="round" paint-order="stroke"'
t = []
# Bahnen: sichtbar durchgezogen in der Prüffarbe, verdeckt gestrichelt grau, jeder Punkt als kleiner Kreis
for kid, pts in S['bahnen'].items():
    for (x0, y0, v0), (x1, y1, v1) in zip(pts, pts[1:]):
        if v0 and v1: t.append(f'<line x1="{x0}" y1="{y0}" x2="{x1}" y2="{y1}" stroke="{FARBE[kid]}" stroke-width="2"/>')
        else: t.append(f'<line x1="{x0}" y1="{y0}" x2="{x1}" y2="{y1}" stroke="#9a9a9a" stroke-width="1.2" stroke-dasharray="2 2"/>')
    for x, y, v in pts: t.append(f'<circle cx="{x}" cy="{y}" r="1.1" fill="{FARBE[kid] if v else "#666"}"/>')
    x, y, _ = pts[0]; t.append(f'<circle cx="{x}" cy="{y}" r="3" fill="none" stroke="{FARBE[kid]}" stroke-width="1.5"/>')
nx, ny = S['nabe']
t.append(f'<circle cx="{nx}" cy="{ny}" r="7" fill="none" stroke="#fff" stroke-width="1.5"/><line x1="{nx - 10}" y1="{ny}" x2="{nx + 10}" y2="{ny}" stroke="#fff"/><line x1="{nx}" y1="{ny - 10}" x2="{nx}" y2="{ny + 10}" stroke="#fff"/>')
# Speichersegmente (Beispiel: Ladestand gefüllt), Lampen
soc = 21 if ZEIT == 'nacht' else 64
for i, q in enumerate(S['speicher_segmente']):
    an = soc / 10 > i
    t.append(f'<polygon points="{" ".join(f"{x},{y}" for x, y in q)}" fill="{"rgba(25,255,41,0.75)" if an else "none"}" stroke="#00e5ff" stroke-width="0.6"/>')
for x, y in S['mp_lampen']: t.append(f'<circle cx="{x}" cy="{y}" r="1.6" fill="#19ff29"/>')
x, y = S['speicher_lampe']; t.append(f'<circle cx="{x}" cy="{y}" r="1.6" fill="#19ff29"/>')
# Lüfter: Bild 3 aus dem Streifen an seinem Ort, Rahmen
lu = S['luefter']; fw, fh = lu['bild_b_px'], lu['bild_h_px']
t.append(f'<svg x="{lu["x"]}" y="{lu["y"]}" width="{lu["b"]}" height="{lu["h"]}" viewBox="{3 * fw} 0 {fw} {fh}" preserveAspectRatio="none"><image href="{rel(lu["dateien"][ZEIT])}" width="{12 * fw}" height="{fh}"/></svg>')
t.append(f'<rect x="{lu["x"]}" y="{lu["y"]}" width="{lu["b"]}" height="{lu["h"]}" fill="none" stroke="#ff4dff" stroke-width="1"/>')
# Dinge: Linie, Punkt, Etikett mit Beispielwerten, Tippfläche
for kid, d in S['dinge'].items():
    (sx, sy), (tx, ty) = d['linie']
    t.append(f'<line x1="{sx}" y1="{sy}" x2="{tx}" y2="{ty}" stroke="#4a4a4a" stroke-width="1.5"/>')
    t.append(f'<circle cx="{tx}" cy="{ty}" r="3.6" fill="{ZF[S["zustaende_beispiel"][ZEIT][kid]]}"/>')
    e = d['etikett']; anker = {'links': 'start', 'rechts': 'end', 'mitte': 'middle'}[e['ausrichtung']]
    werte = S['werte_beispiel'][ZEIT][kid]
    for z in e['zeilen']:
        if z['art'] == 'name':
            t.append(f'<text x="{e["x"]}" y="{z["grundlinie_y"]}" text-anchor="{anker}" font-size="23" fill="#8e8e8e"{HOF}>{d["name"]}</text>')
        else:
            w = werte[int(z['art'][4:]) - 1]
            if w[:1] in '↑↓':
                pf = '#69c350' if w[0] == '↑' else '#f5a93b'
                w = f'<tspan fill="{pf}">{w[0]}</tspan>{w[1:]}'
            t.append(f'<text x="{e["x"]}" y="{z["grundlinie_y"]}" text-anchor="{anker}" font-size="26" font-weight="700" fill="#fff"{HOF}>{w}</text>')
    tp = d['tipp']; t.append(f'<rect x="{tp["x"]}" y="{tp["y"]}" width="{tp["b"]}" height="{tp["h"]}" rx="8" fill="none" stroke="#69c350" stroke-width="1.2" stroke-dasharray="5 4"/>')
# Umschalter
U = S['umschalter']
for k in ('haus', 'stern'):
    u = U[k]; f_ = U['schrift']['aktiv'] if k == U['grundstellung'] else U['schrift']['inaktiv']
    t.append(f'<text x="{u["mitte_x"]}" y="{u["grundlinie_y"]}" text-anchor="middle" font-size="21" font-weight="600" fill="{f_}">{u["text"]}</text>')
    tp = u['tipp']; t.append(f'<rect x="{tp["x"]}" y="{tp["y"]}" width="{tp["b"]}" height="{tp["h"]}" rx="8" fill="none" stroke="#69c350" stroke-width="1.2" stroke-dasharray="5 4"/>')
p = U['punkt']; t.append(f'<text x="{p["mitte_x"]}" y="{p["grundlinie_y"]}" text-anchor="middle" font-size="21" fill="#6e6e6e">·</text>')
# Erklärung rechts
leg = [('Bahn sichtbar (je Ding eigene Prüffarbe)', '#e8c53a'), ('Bahn verdeckt (Strahltest)', '#9a9a9a'), ('Nabe', '#fff'), ('Tippfläche', '#69c350'),
       ('Speichersegment (Beispiel gefüllt)', '#00e5ff'), ('Lüfter: Bild 3 des Streifens', '#ff4dff')]
for i, (txt, c) in enumerate(leg):
    t.append(f'<rect x="790" y="{120 + i * 30}" width="18" height="4" fill="{c}"/><text x="818" y="{126 + i * 30}" font-size="17" fill="#c8c8c8">{txt}</text>')
for i, (kid, c) in enumerate(FARBE.items()):
    t.append(f'<circle cx="799" cy="{330 + i * 26}" r="5" fill="{c}"/><text x="818" y="{336 + i * 26}" font-size="17" fill="#c8c8c8">{kid}</text>')
t.append(f'<text x="790" y="510" font-size="17" fill="#8e8e8e">Prüfbild {ZEIT}: Grundbild {S["bilder"][ZEIT]} + szene.json</text>')
html = f'''<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
@font-face {{ font-family: Outfit; src: url(data:font/woff2;base64,{schrift}) format('woff2'); font-weight: 100 900; }}
* {{ margin: 0; padding: 0; }} html, body {{ width: 1280px; height: 800px; overflow: hidden; background: #000; }}
svg {{ position: absolute; left: 0; top: 0; font-family: Outfit, sans-serif; font-variant-numeric: tabular-nums; }}
</style></head><body>
<img src="{rel(S['bilder'][ZEIT])}" style="position:absolute;left:{FL['x']}px;top:{FL['y']}px;width:{FL['b']}px;height:{FL['h']}px">
<svg width="1280" height="800" viewBox="0 0 1280 800">
<line x1="0" y1="84" x2="1280" y2="84" stroke="#262626" stroke-width="2"/>
<rect x="{FL['x']}" y="{FL['y']}" width="{FL['b']}" height="{FL['h']}" fill="none" stroke="#333" stroke-dasharray="3 5"/>
{chr(10).join(t)}
</svg></body></html>'''
open(AUS, 'w').write(html)
print('Prüfseite', AUS)
