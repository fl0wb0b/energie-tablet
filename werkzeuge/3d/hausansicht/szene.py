# Probe „Hausansicht“ der Tablet-Anzeige: das Haus des Nutzers (haus3d/szene.py + dach.json) mit den sechs Dingen der Übersicht –
# PV (Module auf dem Dach, MPPT aus der CAD-Datei), Haus, Speicher (akku3d), Wallbox (Victron EV Charging Station NS, CAD),
# Netz (Freileitungsmast wie in netz3d mit Hausanschlusskasten), Wärmepumpe (Aquarea-Außengerät wie in wptab/blender) – und drei
# MultiPlus-II (CAD) als Mitte, durch die alle Flüsse laufen.
# Aufruf: blender -b --python szene.py -- <ausgabe.png> [breite] [hoehe] [proben]
# Umgebung: VARIANTE=A|B|C  (A Bühne mit Bahnen am Boden, B Ringe über den Dingen, C aufgeschnittenes Haus mit abgehobenem Dach)
#           PUNKTE=<datei.json> schreibt die Lage der Anker im Bild (Bildpunkte) für Werte und Namen
#           UEBERSICHT=1 (mit VARIANTE=C, Größe 760 714): Bild für die Fläche des Sterns der Übersicht; TAG=1: Fenster aus, Sonne aufs Dach
#           (Boden per Lichtverknüpfung ausgenommen), Flüsse bei Sonne; SOC=<%>, PHASE=<0…1> (Film), ZAEHLEN=1 (Dreiecke statt Bild)
#           ARBEIT=<Ordner> mit dach.json, multiplus.obj, mppt.obj und ns_grob.obj (Vorgabe: aktueller Ordner; siehe LIESMICH.md)
# FÜR DAS EIGENE HAUS ERSETZEN: dach.json und MITTE_PX wie in haus/szene.py, die Lage der Geräte ums Haus (HAUS_ORT, SCHNITT, sp_ort,
# wp_ort, st_ort, m_ort, Technik an der Wand) – im Ursprung frei angenommen, nicht vermessen. Gebaut wird nur VARIANTE=C (paket.sh).
import bpy, bmesh, sys, math, os, json
from mathutils import Vector, Matrix

arg = sys.argv[sys.argv.index('--') + 1:]
AUS = arg[0]; B = int(arg[1]) if len(arg) > 1 else 1280; H = int(arg[2]) if len(arg) > 2 else 800; PROBEN = int(arg[3]) if len(arg) > 3 else 128
VAR = os.environ.get('VARIANTE', 'A')
TAG = bool(os.environ.get('TAG'))               # Tag: Fenster aus, Sonne aufs Haus (Boden bleibt schwarz), Flüsse wie bei Sonne
UEB = bool(os.environ.get('UEBERSICHT'))
PAKET = bool(os.environ.get('PAKET'))           # Paket für den Einbau: alles ruhend, Segmente und Lampen aus (Grundbild)       # Übersicht: Bild nur für die Fläche des Sterns (760 × 714)
PHASE = float(os.environ.get('PHASE', '0'))   # Film: 0 … 1 schiebt die Perlen um einen Abstand weiter und dreht den Lüfter um 120°
HIER = os.path.dirname(os.path.abspath(__file__)); ARBEIT = os.environ.get('ARBEIT', os.getcwd())   # im Ursprung: Unterordner des Arbeitsordners
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def stoff(name, farbe, rau=0.5, metall=0.0, klar=0.0, leucht=None, staerke=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*farbe, 1); b.inputs['Roughness'].default_value = rau; b.inputs['Metallic'].default_value = metall
    if klar: b.inputs['Coat Weight'].default_value = klar; b.inputs['Coat Roughness'].default_value = 0.08
    if leucht: b.inputs['Emission Color'].default_value = (*leucht, 1); b.inputs['Emission Strength'].default_value = staerke
    return m

def hexlin(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))

def glaette(o, winkel):
    # Kanten nach Winkel scharf, Rest glatt – direkt im Netz (kein Modifier, damit es beim Verbinden der Teile erhalten bleibt)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    try: bpy.ops.object.shade_smooth_by_angle(angle=math.radians(winkel))
    except Exception:
        try: bpy.ops.object.shade_auto_smooth(angle=math.radians(winkel))
        except Exception: bpy.ops.object.shade_smooth()
    o.select_set(False)

def fertig(o, mat, glatt=None):
    o.data.materials.append(mat)
    if glatt is not None: glaette(o, glatt)
    return o

def kasten(name, mitte, mass, mat, fase=0.0, teile=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=mitte); o = bpy.context.object; o.name = name; o.scale = mass
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if fase:
        b = o.modifiers.new('f', 'BEVEL'); b.width = fase; b.segments = teile; bpy.ops.object.modifier_apply(modifier='f')
    o.select_set(False); return fertig(o, mat, 40 if fase else None)

def walze(name, unten, hoehe, r1, r2, mat, ecken=40, achse=None, fase=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=ecken, radius1=r1, radius2=r2, depth=hoehe, location=(0, 0, hoehe / 2)); o = bpy.context.object; o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    if fase:
        b = o.modifiers.new('f', 'BEVEL'); b.width = fase; b.segments = 2; b.limit_method = 'ANGLE'; bpy.ops.object.modifier_apply(modifier='f')
    if achse is not None: o.rotation_euler = Vector((0, 0, 1)).rotation_difference(Vector(achse).normalized()).to_euler()
    o.location = unten; o.select_set(False); return fertig(o, mat, 50)

def rohr(name, punkte, dick, mat, seiten=3, nurbs=True, teile=10):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('NURBS' if nurbs else 'POLY'); sp.points.add(len(punkte) - 1)
    for q, v in zip(sp.points, punkte): q.co = (*v, 1)
    if nurbs: sp.use_endpoint_u = True; sp.order_u = min(4, len(punkte))
    cu.resolution_u = teile; cu.bevel_depth = dick; cu.bevel_resolution = seiten; cu.use_fill_caps = True
    o = bpy.data.objects.new(name, cu); sc.collection.objects.link(o); cu.materials.append(mat); return o

def staebe(name, kanten, dick, mat):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    for a, b in kanten:
        sp = cu.splines.new('POLY'); sp.points.add(1); sp.points[0].co = (*a, 1); sp.points[1].co = (*b, 1)
    cu.bevel_depth = dick; cu.bevel_resolution = 1; cu.use_fill_caps = True
    o = bpy.data.objects.new(name, cu); sc.collection.objects.link(o); cu.materials.append(mat); return o

def zusammen(objs, name):
    """Teile (Netze und Kurven) zu einem Netz verbinden; Lage, Drehung, Maßstab eingebacken, Ursprung im Weltursprung."""
    objs = [o for o in objs if o.type in ('MESH', 'CURVE')]
    bpy.ops.object.select_all(action='DESELECT')
    kurven = [o for o in objs if o.type == 'CURVE']
    if kurven:
        for o in kurven: o.select_set(True)
        bpy.context.view_layer.objects.active = kurven[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.select_set(False); return o

def setze(o, ort, dreh=0.0, s=1.0, vor=(0, 0, 0)):
    o.matrix_world = Matrix.Translation(Vector(ort)) @ Matrix.Rotation(math.radians(dreh), 4, 'Z') @ Matrix.Scale(s, 4) @ Matrix.Translation(Vector(vor))

def neu_seit(vorher): return [o for o in sc.objects if o not in vorher]

# ---------- Stoffe (wie in den anderen Szenen)
HELL = stoff('hell', (0.20, 0.21, 0.22), rau=0.5)
MITTEL = stoff('mittel', (0.075, 0.078, 0.083), rau=0.55)
DUNKEL = stoff('dunkel', (0.022, 0.023, 0.026), rau=0.6)
STAHL = stoff('stahl', (0.16, 0.17, 0.18), rau=0.4, metall=0.7)
ORANGE = hexlin('f5a93b'); GELB = hexlin('ffc93c'); GRUEN = (0.10, 1.0, 0.16)
L_GRUEN = stoff('licht_gruen', (0.02, 0.02, 0.02), leucht=GRUEN, staerke=1.6)
L_WARM = stoff('fenster', (0.02, 0.02, 0.02), leucht=(1.0, 0.58, 0.20), staerke=1.25) if not TAG else stoff('glas', (0.010, 0.013, 0.018), rau=0.08, klar=1.0)
VBLAU = stoff('blau', (0.008, 0.33, 0.68), rau=0.36, klar=0.5)
PLAST = stoff('kunststoff', (0.035, 0.036, 0.040), rau=0.55)
SCHILD = stoff('schild', (0.008, 0.008, 0.010), rau=0.2, klar=0.6)
KABEL = stoff('kabel', (0.012, 0.012, 0.013), rau=0.45)
METALL = stoff('metall', (0.42, 0.43, 0.45), rau=0.3, metall=1.0)
DACH = stoff('dach', (0.020, 0.021, 0.024), rau=0.55)
WANDSTOFF = stoff('wand', (0.028, 0.029, 0.032), rau=0.8)
# Flüsse: leuchtend in Orange (#f5a93b) mit hellen Perlen (#ffc93c → weiß), ruhend dunkelgrau (#333333) ohne Leuchten
FLUSS = stoff('fluss', ORANGE, rau=0.3, leucht=ORANGE, staerke=2.4)
PERLE = stoff('perle', (1.0, 0.85, 0.55), rau=0.2, leucht=(1.0, 0.80, 0.42), staerke=7.0)
GRUEN_A = hexlin('69c350')     # „gibt“ in der Anzeige: PV liefert, Speicher lädt, Netz nimmt ab (Einspeisung)
FLUSS_G = stoff('fluss_gruen', GRUEN_A, rau=0.3, leucht=GRUEN_A, staerke=2.4)
PERLE_G = stoff('perle_gruen', (0.85, 1.0, 0.75), rau=0.2, leucht=(0.72, 1.0, 0.58), staerke=6.0)
RUHE = stoff('ruhe', hexlin('333333'), rau=0.35, metall=0.5)

# ---------- Maßstab: das Haus wie in haus3d (1 m ≈ 0,066 Einheiten); die Geräte als Schaubild größer (Einheiten je Meter)
SD = float(os.environ.get('GERAET', '0.30' if VAR != 'C' else '0.20'))
HAUS_ORT = Vector((-0.35, 0.10))

# ---------- Boden: weite dunkle, leicht glänzende Fläche, die weich ins Schwarze ausläuft (wie die 3D-Bühne der Übersicht)
BODEN = bpy.data.materials.new('boden'); BODEN.use_nodes = True; nt = BODEN.node_tree; bsdf = nt.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.007, 0.0072, 0.008, 1); bsdf.inputs['Roughness'].default_value = float(os.environ.get('BODEN_RAU', '0.4'))
bsdf.inputs['Coat Weight'].default_value = float(os.environ.get('BODEN_LACK', '0.04')); bsdf.inputs['Coat Roughness'].default_value = 0.12
bsdf.inputs['Specular IOR Level'].default_value = float(os.environ.get('BODEN_GLANZ', '0.06'))
tk = nt.nodes.new('ShaderNodeTexCoord'); ab = nt.nodes.new('ShaderNodeVectorMath'); ab.operation = 'LENGTH'
rampe = nt.nodes.new('ShaderNodeMapRange'); rampe.inputs['From Min'].default_value = 1.35; rampe.inputs['From Max'].default_value = 2.5
rampe.inputs['To Min'].default_value = 1.0; rampe.inputs['To Max'].default_value = 0.0
mix = nt.nodes.new('ShaderNodeMixShader'); schwarz = nt.nodes.new('ShaderNodeBsdfDiffuse'); schwarz.inputs['Color'].default_value = (0, 0, 0, 1)
nt.links.new(tk.outputs['Object'], ab.inputs[0]); nt.links.new(ab.outputs['Value'], rampe.inputs['Value'])
nt.links.new(rampe.outputs['Result'], mix.inputs['Fac']); nt.links.new(schwarz.outputs['BSDF'], mix.inputs[1]); nt.links.new(bsdf.outputs['BSDF'], mix.inputs[2])
nt.links.new(mix.outputs['Shader'], nt.nodes['Material Output'].inputs['Surface'])
bpy.ops.mesh.primitive_circle_add(vertices=160, radius=2.6, fill_type='NGON', location=(0.05, -0.05, 0))
bpy.context.object.name = 'boden'; bpy.context.object.data.materials.append(BODEN)

# ============================================================ Haus (aus haus3d/szene.py, nach dach.json)
ZD = json.load(open(os.path.join(ARBEIT, 'dach.json')))
KPX = 0.0037; MITTE_PX = Vector((482, 549)); F = KPX / 0.0031
DACHBLAU = stoff('dachblau', (0.02, 0.16, 0.50), rau=0.35, metall=0.6, klar=0.3)
MODUL = stoff('modul', (0.008, 0.016, 0.060), rau=0.15 if VAR != 'C' else 0.3, klar=1.0 if VAR != 'C' else 0.35, metall=0.4)
PUTZ = stoff('putz', (0.30, 0.30, 0.295), rau=0.8)
umriss = next(u['punkte'] for u in ZD['umrisse'] if u['art'] == 'dach'); first = next(u['punkte'] for u in ZD['umrisse'] if u['art'] == 'first')
FA = Vector(first[0]); FB = Vector(first[1]); FR = (FB - FA).normalized()
NEIGUNG = math.tan(math.radians(8)); WANDHOEHE = 0.16 * F
def abst(p): q = Vector(p) - FA; return abs(FR.x * q.y - FR.y * q.x)
GROESSTER = max(abst(p) for p in umriss)
Z_FIRST = WANDHOEHE + GROESSTER * KPX * NEIGUNG
def ort(p, dz=0.0):
    return Vector((HAUS_ORT.x + (p[0] - MITTE_PX.x) * KPX, HAUS_ORT.y - (p[1] - MITTE_PX.y) * KPX, Z_FIRST - abst(p) * KPX * NEIGUNG + dz))
def seite(p): q = Vector(p) - FA; return FR.x * q.y - FR.y * q.x
def mit_first(poly):
    aus = []
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]; aus.append(list(p)); sp, sq = seite(p), seite(q)
        if sp * sq < 0 and abs(sp) > 2 and abs(sq) > 2: t = sp / (sp - sq); aus.append([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    return aus
HEBEN = 0.0
# C: Eckschnitt – vorn rechts ist ein Viertel des Hauses (Wände, Dach, Module) weggeschnitten, darin der Technikraum
SCHNITT = (float(os.environ.get('SCHNITT_X', '-0.35')), float(os.environ.get('SCHNITT_Y', '0.02'))) if VAR == 'C' else None
def im_schnitt(x, y): return bool(SCHNITT) and x > SCHNITT[0] and y < SCHNITT[1]
SCHNITTSTOFF = stoff('schnitt', (0.50, 0.49, 0.47), rau=0.7)
def schneide(o):
    """Ecke vorn rechts aus einem (geschlossenen) Netz schneiden; die Schnittflächen bekommen den hellen Schnittstoff."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(SCHNITT[0] + 2.0, SCHNITT[1] - 2.0, 0.5)); c = bpy.context.object; c.scale = (4.0, 4.0, 2.0)
    c.data.materials.append(SCHNITTSTOFF)
    for m_ in list(o.modifiers):
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m_.name)
    if SCHNITTSTOFF.name not in [m.name for m in o.data.materials]: o.data.materials.append(SCHNITTSTOFF)
    bo = o.modifiers.new('ecke', 'BOOLEAN'); bo.object = c; bo.operation = 'DIFFERENCE'; bo.solver = 'EXACT'
    try: bo.material_mode = 'TRANSFER'
    except Exception: pass
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='ecke'); bpy.data.objects.remove(c)
def schneide_bm(bm_):
    """Netz an den Ebenen x = Schnitt und y = Schnitt teilen und alle Flächen im Viertel vorn rechts löschen."""
    for co, no in (((SCHNITT[0], 0, 0), (1, 0, 0)), ((0, SCHNITT[1], 0), (0, 1, 0))):
        bmesh.ops.bisect_plane(bm_, geom=bm_.verts[:] + bm_.edges[:] + bm_.faces[:], plane_co=co, plane_no=no)
    weg = [f_ for f_ in bm_.faces if im_schnitt(f_.calc_center_median().x, f_.calc_center_median().y)]
    bmesh.ops.delete(bm_, geom=weg, context='FACES')
def dach_z(x, y):
    p = (MITTE_PX.x + (x - HAUS_ORT.x) / KPX, MITTE_PX.y - (y - HAUS_ORT.y) / KPX); return Z_FIRST - abst(p) * KPX * NEIGUNG
dach_teile = []
dachpoly = mit_first(umriss)
bm = bmesh.new()
for vorn in (True, False):
    pk = [p for p in dachpoly if (seite(p) >= -2.5 if vorn else seite(p) <= 2.5)]
    vs = [bm.verts.new(ort(p)) for p in pk]
    if len(vs) >= 3: bm.faces.new(vs)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f_ in bm.faces:
    if f_.normal.z < 0: f_.normal_flip()
if SCHNITT: schneide_bm(bm)
me = bpy.data.meshes.new('dach'); bm.to_mesh(me); bm.free(); dach = bpy.data.objects.new('dach', me); sc.collection.objects.link(dach)
so = dach.modifiers.new('dick', 'SOLIDIFY'); so.thickness = 0.012; so.offset = -1
fertig(dach, DACHBLAU); dach_teile.append(dach)
cx = sum(p[0] for p in umriss) / len(umriss); cy = sum(p[1] for p in umriss) / len(umriss)
innen = mit_first([[cx + (p[0] - cx) * 0.955, cy + (p[1] - cy) * 0.955] for p in umriss])
kanten = sorted(range(len(innen)), key=lambda i: -(ort(innen[i]).y + ort(innen[(i + 1) % len(innen)]).y))   # hinten zuerst
vorn_i = kanten[-1]
bm = bmesh.new()
for i, p in enumerate(innen):
    q = innen[(i + 1) % len(innen)]; a0 = ort(p, -0.006); b0 = ort(q, -0.006)
    bm.faces.new([bm.verts.new((a0.x, a0.y, 0)), bm.verts.new((b0.x, b0.y, 0)), bm.verts.new(b0), bm.verts.new(a0)])
if SCHNITT: schneide_bm(bm)
me = bpy.data.meshes.new('wand'); bm.to_mesh(me); bm.free(); wd = bpy.data.objects.new('hauswand', me); sc.collection.objects.link(wd)
fertig(wd, PUTZ)
if SCHNITT:
    wd.data.materials.append(SCHNITTSTOFF)
    sw = wd.modifiers.new('dick', 'SOLIDIFY'); sw.thickness = 0.014; sw.offset = 0; sw.use_even_offset = True; sw.material_offset_rim = 1
# Module
ZB, ZH, ZA = ZD['zelle']['b'], ZD['zelle']['h'], ZD['zelle']['abstand']
def innerhalb(p, poly):
    drin = False
    for i in range(len(poly)):
        a2, b2 = poly[i], poly[(i + 1) % len(poly)]
        if (a2[1] > p[1]) != (b2[1] > p[1]) and p[0] < (b2[0] - a2[0]) * (p[1] - a2[1]) / (b2[1] - a2[1]) + a2[0]: drin = not drin
    return drin
bm = bmesh.new(); bm2 = bmesh.new(); anbau = []
for t in ZD['teile']:
    mb, mh = (ZB, ZH) if t['lage'] == 'hoch' else (ZH, ZB); w = math.radians(t['winkel']); cw, sw_ = math.cos(w), math.sin(w)
    for r_ in range(t['reihen']):
        for c_ in range(t['spalten']):
            ox = (c_ - (t['spalten'] - 1) / 2) * (mb + ZA); oy = (r_ - (t['reihen'] - 1) / 2) * (mh + ZA)
            eck = [[t['mitte'][0] + (ox + dx) * cw - (oy + dy) * sw_, t['mitte'][1] + (ox + dx) * sw_ + (oy + dy) * cw] for dx, dy in ((-mb / 2, -mh / 2), (mb / 2, -mh / 2), (mb / 2, mh / 2), (-mb / 2, mh / 2))]
            mitte_m = [sum(e[0] for e in eck) / 4, sum(e[1] for e in eck) / 4]
            if innerhalb(mitte_m, umriss):
                if not all(im_schnitt(ort(e).x, ort(e).y) for e in eck) and any(im_schnitt(ort(e).x, ort(e).y) for e in eck): continue   # Module am Schnitt ganz weg
                if im_schnitt(ort(mitte_m).x, ort(mitte_m).y): continue
                bm.faces.new([bm.verts.new(ort(e, 0.004)) for e in eck][::-1])
            elif t['feld'] == 9: anbau.append(eck)
ANBAU_Z = 0.125 * F
for eck in anbau: bm2.faces.new([bm2.verts.new((HAUS_ORT.x + (e[0] - MITTE_PX.x) * KPX, HAUS_ORT.y - (e[1] - MITTE_PX.y) * KPX, ANBAU_Z + 0.004)) for e in eck][::-1])
for b_, nm in ((bm, 'module'), (bm2, 'module_anbau')):
    bmesh.ops.recalc_face_normals(b_, faces=b_.faces)
    for f_ in b_.faces:
        if f_.normal.z < 0: f_.normal_flip()
    me = bpy.data.meshes.new(nm); b_.to_mesh(me); b_.free(); mo = bpy.data.objects.new(nm, me); sc.collection.objects.link(mo); fertig(mo, MODUL)
    if nm == 'module': dach_teile.append(mo)
xs = [HAUS_ORT.x + (e[0] - MITTE_PX.x) * KPX for q in anbau for e in q]; ys = [HAUS_ORT.y - (e[1] - MITTE_PX.y) * KPX for q in anbau for e in q]
ANBAU = (min(xs), max(xs), min(ys), max(ys))
kasten('anbaudach', ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, ANBAU_Z - 0.004), (max(xs) - min(xs) + 0.02, max(ys) - min(ys) + 0.02, 0.008), DUNKEL)
for px_ in (min(xs) + 0.01, max(xs) - 0.01):
    for py_ in (min(ys) + 0.01, max(ys) - 0.01): kasten('pfosten', (px_, py_, ANBAU_Z / 2 - 0.004), (0.008, 0.008, ANBAU_Z - 0.008), STAHL)
# Fenster und Tür (Lage frei gewählt wie in haus3d – die Fassade ist unbekannt), warm erleuchtet
def wandstelle(i, t, z, breit, hoch, mat, name='fenster'):
    p = Vector(innen[i]); q = Vector(innen[(i + 1) % len(innen)]); m2 = p.lerp(q, t); a0 = ort(m2); ri = (ort(q) - ort(p)); ri.z = 0; ri.normalize()
    aussen = Vector((ri.y, -ri.x, 0))
    if aussen.dot(Vector((a0.x, a0.y, 0)) - Vector((HAUS_ORT.x + (cx - MITTE_PX.x) * KPX, HAUS_ORT.y - (cy - MITTE_PX.y) * KPX, 0))) < 0: aussen = -aussen
    if im_schnitt(a0.x - ri.x * breit, a0.y - ri.y * breit) or im_schnitt(a0.x + ri.x * breit, a0.y + ri.y * breit): return None
    d_ = 0.003 + (0.008 if SCHNITT else 0.0)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(a0.x + aussen.x * d_, a0.y + aussen.y * d_, z)); o = bpy.context.object; o.name = name; o.scale = (breit, 0.005, hoch)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.rotation_euler = (0, 0, math.atan2(ri.y, ri.x)); o.select_set(False); fertig(o, mat); return a0, aussen
for t in ((0.12, 0.30, 0.70, 0.88) if not SCHNITT else (0.76, 0.91)): wandstelle(vorn_i, t, 0.085 * F, 0.085 * F, 0.07 * F, L_WARM)
if not SCHNITT: wandstelle(vorn_i, 0.50, 0.062 * F, 0.05 * F, 0.115 * F, DACH, 'tuer'); wandstelle(vorn_i, 0.50, 0.10 * F, 0.022 * F, 0.022 * F, L_WARM, 'tuerlicht')
else: wandstelle(vorn_i, 0.615, 0.062 * F, 0.05 * F, 0.115 * F, DACH, 'tuer'); wandstelle(vorn_i, 0.615, 0.10 * F, 0.022 * F, 0.022 * F, L_WARM, 'tuerlicht')
rechts_i = [i for i in range(len(innen)) if ort(innen[i]).x > HAUS_ORT.x + 0.2 and ort(innen[(i + 1) % len(innen)]).x > HAUS_ORT.x + 0.2]
links_i = [i for i in range(len(innen)) if ort(innen[i]).x < HAUS_ORT.x - 0.3 and ort(innen[(i + 1) % len(innen)]).x < HAUS_ORT.x - 0.3]
for i in rechts_i + links_i:
    lang = (ort(innen[i]) - ort(innen[(i + 1) % len(innen)])).length
    if lang > 0.25:
        for t in ((0.25, 0.75) if lang < 0.5 else (0.2, 0.5, 0.8)): wandstelle(i, t, 0.085 * F, 0.075 * F, 0.07 * F, L_WARM)
HAUSMITTE = ort([cx, cy]); HAUSMITTE.z = 0
def wand_punkt(i, t): p = Vector(innen[i]); q = Vector(innen[(i + 1) % len(innen)]); a = ort(p.lerp(q, t)); a.z = 0; return a
def wand_x(y_, rechts=True):
    """x der rechten (bzw. linken) Außenwand in der Tiefe y_."""
    best = None
    for i in range(len(innen)):
        a = ort(innen[i]); b2 = ort(innen[(i + 1) % len(innen)])
        if (a.y - y_) * (b2.y - y_) <= 0 and abs(a.y - b2.y) > 1e-6:
            x_ = a.x + (b2.x - a.x) * (y_ - a.y) / (b2.y - a.y)
            if best is None or (x_ > best if rechts else x_ < best): best = x_
    return best

# ============================================================ Technik: drei MultiPlus-II (CAD), MPPT (CAD), Hausanschlusskasten
def multiplus():
    vorher = set(sc.objects)
    bpy.ops.wm.obj_import(filepath=os.path.join(ARBEIT, 'multiplus.obj'), forward_axis='Y', up_axis='Z')
    cad = [o for o in neu_seit(vorher) if o.type == 'MESH']
    for o in cad:
        n = o.name.lower()
        m = VBLAU if ('front_cover' in n or n.endswith('_teil')) else SCHILD if 'sticker' in n else PLAST if ('corner' in n or 'service_cover' in n or 'gland' in n or 'strain' in n or 'switch' in n) else STAHL if 'wall_mount' in n else METALL
        o.data.materials.clear(); o.data.materials.append(m)
    mp = zusammen(cad, 'multiplus')
    glaette(mp, 35)
    # CAD (mm): Breite x −171…151, Rückseite y +8, Unterkante z −20 → Ursprung hinten unten Mitte, Meter
    mp.data.transform(Matrix.Scale(0.001, 4) @ Matrix.Translation((10, -8, 20)))
    return mp

def mppt():
    vorher = set(sc.objects)
    bpy.ops.wm.obj_import(filepath=os.path.join(ARBEIT, 'mppt.obj'), forward_axis='Y', up_axis='Z')
    cad = [o for o in neu_seit(vorher) if o.type == 'MESH']
    BL = stoff('mppt_blau', (0.0, 0.16, 0.55), rau=0.35, klar=0.5); SW = stoff('mppt_schwarz', (0.012, 0.012, 0.014), rau=0.5); KL = stoff('klemme', (0.03, 0.20, 0.06), rau=0.5)
    behalten = []
    for o in cad:
        n = o.name.lower()
        if n.startswith('t15_'): bpy.data.objects.remove(o); continue
        m = BL if n.startswith('t04_') else KL if 'tml' in n else METALL if n[:4] in ('t01_', 't02_', 't03_') else SW
        o.data.materials.clear(); o.data.materials.append(m); behalten.append(o)
    mt = zusammen(behalten, 'mppt')
    # CAD (mm): Front +y, Klemmen +z → Front −y, Klemmen unten; Ursprung in der Mitte der Rückseite (wie pv3d)
    mt.data.transform(Matrix.Translation((0.071, -0.0614, 0.060)) @ Matrix.Rotation(math.radians(180), 4, 'X') @ Matrix.Scale(0.001, 4))
    glaette(mt, 35)
    return mt

def grenzen(o):
    import numpy as np
    co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    return Vector(co.min(axis=0).tolist()), Vector(co.max(axis=0).tolist())

# ============================================================ Speicher (akku3d/szene.py, ein Block mit zehn Segmenten)
def speicher(soc):
    vorher = set(sc.objects)
    GEH = stoff('gehaeuse', (0.045, 0.047, 0.052), rau=0.42, klar=0.35); FRONT = stoff('front', (0.014, 0.015, 0.017), rau=0.25, klar=0.6)
    ROT = stoff('rot', (0.55, 0.02, 0.02), rau=0.4, klar=0.3); SCHW = stoff('schwarz', (0.01, 0.01, 0.011), rau=0.4, klar=0.3)
    AUS_ = stoff('segment_aus', (0.020, 0.022, 0.024), rau=0.3); L_SOC = stoff('licht_soc', (0.02, 0.02, 0.02), leucht=GRUEN, staerke=1.5)
    BB, BT, BH = 0.50, 0.26, 0.92; N_SEG = 10; x = 0; y = 0
    kasten('sockelleiste', (0, 0, 0.02), (BB + 0.15, BT + 0.06, 0.04), DUNKEL, fase=0.006)
    kasten('block', (x, y, 0.04 + BH / 2), (BB, BT, BH), GEH, fase=0.035, teile=5)
    kasten('frontplatte', (x, y - BT / 2 - 0.003, 0.04 + BH / 2), (BB - 0.09, 0.008, BH - 0.10), FRONT, fase=0.02, teile=4)
    sh = (BH - 0.30) / N_SEG
    for k in range(N_SEG):
        z = 0.04 + 0.13 + k * sh + sh / 2; voll = min(1.0, max(0.0, soc / 100 * N_SEG - k))
        kasten('segment', (x - 0.02, y - BT / 2 - 0.008, z), (BB - 0.26, 0.004, sh - 0.012), AUS_)
        if voll > 0: kasten('segment_an', (x - 0.02 - (BB - 0.26) * (1 - voll) / 2, y - BT / 2 - 0.0095, z), ((BB - 0.26) * voll, 0.004, sh - 0.012), L_SOC)
    kasten('anzeige', (x + BB / 2 - 0.085, y - BT / 2 - 0.008, 0.04 + BH - 0.16), (0.06, 0.004, 0.09), SCHW)
    walze('lampe', (x + BB / 2 - 0.085, y - BT / 2 - 0.008, 0.04 + BH - 0.25), 0.004, 0.009, 0.009, L_SOC if not PAKET else SCHW, ecken=20, achse=(0, -1, 0))
    kasten('schalter', (x + BB / 2 - 0.085, y - BT / 2 - 0.010, 0.04 + 0.20), (0.05, 0.010, 0.08), DUNKEL, fase=0.004)
    for sx in (-1, 1): kasten('griff', (x + sx * (BB / 2 + 0.004), y, 0.04 + BH - 0.14), (0.012, 0.12, 0.03), SCHW, fase=0.005)
    for sx, m in ((-0.10, ROT), (0.10, SCHW)):
        walze('pol', (x + sx, y, 0.04 + BH), 0.035, 0.028, 0.026, m, ecken=24)
        walze('tuelle', (x + sx, y, 0.04 + BH + 0.031), 0.05, 0.017, 0.015, m, ecken=20)
    return zusammen(neu_seit(vorher), 'speicher')

# ============================================================ Wärmepumpe (wptab/blender/szene.py: Aquarea-Außengerät, Meter)
def waermepumpe(winkel=18.0):
    vorher = set(sc.objects)
    ANTHRAZIT = stoff('anthrazit', (0.075, 0.08, 0.088), rau=0.42, metall=0.35, klar=0.25); SCHWARZ = stoff('wp_schwarz', (0.012, 0.012, 0.013), rau=0.6)
    INNEN = stoff('wp_innen', (0.004, 0.004, 0.004), rau=0.9); FLUEGEL = stoff('fluegel', (0.17, 0.175, 0.185), rau=0.4, metall=0.1)
    SILBER = stoff('silber', (0.6, 0.6, 0.62), rau=0.3, metall=1.0)
    BR, T, HO = 0.98, 0.43, 0.996; SOCKEL = 0.05
    geh = kasten('gehaeuse', (0, 0, SOCKEL + HO / 2), (BR, T, HO), ANTHRAZIT, fase=0.022, teile=4)
    kasten('sockel', (0, 0, SOCKEL / 2), (BR - 0.05, T - 0.05, SOCKEL), SCHWARZ)
    for x in (-0.33, 0.33): kasten('fuss', (x, 0, 0.012), (0.09, T + 0.06, 0.024), SCHWARZ, fase=0.006)
    GX0, GX1 = -BR / 2 + 0.035, 0.155; GZ0, GZ1 = SOCKEL + 0.045, SOCKEL + HO - 0.06
    gm = ((GX0 + GX1) / 2, -T / 2, (GZ0 + GZ1) / 2); gb, gh = GX1 - GX0, GZ1 - GZ0
    schnitt = kasten('schnitt', (gm[0], -T / 2 + 0.02, gm[2]), (gb, 0.12, gh), INNEN)
    bo = geh.modifiers.new('aus', 'BOOLEAN'); bo.object = schnitt; bo.operation = 'DIFFERENCE'
    bpy.context.view_layer.objects.active = geh; bpy.ops.object.modifier_apply(modifier='aus'); bpy.data.objects.remove(schnitt)
    kasten('rueckwand', (gm[0], -T / 2 + 0.076, gm[2]), (gb, 0.004, gh), INNEN)
    FR_ = min(gb, gh) / 2 - 0.03
    bpy.ops.mesh.primitive_torus_add(location=(gm[0], -T / 2 + 0.06, gm[2]), rotation=(math.pi / 2, 0, 0), major_radius=FR_, minor_radius=0.012)
    bpy.context.object.data.materials.append(FLUEGEL); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.05, location=(gm[0], -T / 2 + 0.055, gm[2]), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.data.materials.append(FLUEGEL)
    for i in range(3):
        w = math.radians(25 + winkel + i * 120)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(gm[0] + math.cos(w) * FR_ * 0.52, -T / 2 + 0.055, gm[2] + math.sin(w) * FR_ * 0.52))
        f_ = bpy.context.object; f_.scale = (FR_ * 0.46, 0.012, FR_ * 0.27); f_.rotation_euler = (math.radians(-14), -w - math.radians(28), 0)
        f_.data.materials.append(FLUEGEL); bpy.ops.object.shade_smooth()
    N = 26
    for i in range(N):
        z = GZ0 + (i + 0.5) * gh / N
        if UEB:   # Hausansicht (Blick von oben): schmale, flache Lamellen, damit der drehende Lüfter dahinter sichtbar bleibt
            l = kasten('lamelle', (gm[0], -T / 2 + 0.004, z), (gb, 0.005, gh / N * 0.22), ANTHRAZIT)
        else:
            l = kasten('lamelle', (gm[0], -T / 2 + 0.006, z), (gb, 0.02, gh / N * 0.40), ANTHRAZIT); l.rotation_euler = (math.radians(-22), 0, 0)
    for x in (GX0 + gb / 3, GX0 + 2 * gb / 3): kasten('steg', (x, -T / 2 + 0.004, gm[2]), (0.012, 0.02, gh), ANTHRAZIT)
    kasten('fuge', (GX1 + 0.022, -T / 2 - 0.0005, SOCKEL + HO / 2), (0.004, 0.004, HO - 0.05), SCHWARZ)
    kasten('schild', (BR / 2 - 0.13, -T / 2 - 0.001, SOCKEL + HO - 0.075), (0.12, 0.003, 0.016), SILBER)
    TZ0, TZ1 = SOCKEL + 0.06, SOCKEL + HO - 0.06
    kasten('tauscher_l', (-BR / 2 - 0.002, 0.01, (TZ0 + TZ1) / 2), (0.004, T - 0.12, TZ1 - TZ0), SCHWARZ)
    for i in range(24): kasten('tlamelle', (-BR / 2 - 0.008, 0.01 - (T - 0.14) / 2 + i * (T - 0.14) / 23, (TZ0 + TZ1) / 2), (0.012, 0.004, TZ1 - TZ0 - 0.01), SILBER)
    for i in range(9): kasten('tstab', (-BR / 2 - 0.018, 0.01, TZ0 + 0.04 + i * (TZ1 - TZ0 - 0.08) / 8), (0.006, T - 0.12, 0.008), SCHWARZ)
    kasten('tauscher_h', (-0.02, T / 2 + 0.002, (TZ0 + TZ1) / 2), (BR - 0.14, 0.004, TZ1 - TZ0), SCHWARZ)
    # Anschlüsse rechts (Vorlauf/Rücklauf) als kurze Stutzen
    for z in (0.78, 0.30):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.034, depth=0.05, location=(BR / 2 + 0.02, 0, z), rotation=(0, math.pi / 2, 0)); bpy.context.object.data.materials.append(SILBER)
    return zusammen(neu_seit(vorher), 'waermepumpe')

# ============================================================ Wallbox: Victron EV Charging Station NS aus der CAD-Datei (blau)
def wallbox():
    vorher = set(sc.objects)
    bpy.ops.wm.obj_import(filepath=os.path.join(ARBEIT, 'ns_grob.obj'), forward_axis='Y', up_axis='Z')
    objekte = [o for o in neu_seit(vorher) if o.type == 'MESH']
    BL = stoff('ns_blau', (0.0, 0.27, 0.63), rau=0.34, klar=0.5); DK = stoff('ns_dunkel', (0.014, 0.015, 0.017), rau=0.45, klar=0.2)
    GU = stoff('gummi', (0.008, 0.008, 0.008), rau=0.8); DO = stoff('dose', (0.03, 0.03, 0.033), rau=0.5)
    RI = stoff('ring', (0.35, 0.37, 0.4), rau=0.3)       # Leuchtring aus (Wallbox frei, 0 kW)
    for o in objekte:
        n = o.name.lower()
        m = BL if 'front_cover' in n else RI if 'lightguide' in n else GU if ('o_ring' in n or 'rubber' in n or 'gland' in n) else METALL if ('ejot' in n or 'screw' in n or 'bracket' in n) else DO if 'socket' in n else DK
        o.data.materials.clear(); o.data.materials.append(m)
    wb = zusammen(objekte, 'wallbox')
    wb.data.transform(Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Scale(0.001, 4))
    lo, hi = grenzen(wb)
    wb.data.transform(Matrix.Translation((-(lo.x + hi.x) / 2, -hi.y, -lo.z)))      # Ursprung: Rückseite unten Mitte, Front −y
    glaette(wb, 32)
    return wb, hi - lo

# ============================================================ Freileitungsmast (netz3d/szene.py)
def mast(mx, my, mh, fuss=0.075, kopf=0.018, arme=((0.66, 0.20), (0.82, 0.15))):
    K = []; ebenen = [i / 7 for i in range(8)]
    def eck(t):
        h = fuss + (kopf - fuss) * min(1.0, t / 0.9)
        return [Vector((mx + sx * h, my + sy * h, mh * t)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for t0, t1 in zip(ebenen, ebenen[1:]):
        a = eck(t0); b2 = eck(t1)
        for k in range(4):
            K.append((a[k], b2[k])); K.append((b2[k], b2[(k + 1) % 4])); K.append((a[k], b2[(k + 1) % 4])); K.append((a[(k + 1) % 4], b2[k]))
    spitze = Vector((mx, my, mh * 1.08))
    for p in eck(1.0): K.append((p, spitze))
    enden = []
    for (t, weite) in arme:
        z = mh * t
        for sx in (-1, 1):
            e = Vector((mx + sx * weite, my, z)); enden.append(e)
            for p in eck(t): K.append((p, e))
            K.append((Vector((mx, my, z + 0.05 * mh / 0.62)), e))
    staebe('mast', K, 0.0032 * mh / 0.62, STAHL); return enden, spitze
SEIL = stoff('seil', (0.05, 0.052, 0.056), rau=0.4, metall=0.6)
def seil(a, b2, durchhang, mat=SEIL, dick=0.0018):
    a = Vector(a); b2 = Vector(b2); m = (a + b2) / 2 - Vector((0, 0, durchhang))
    pk = [a, (a + m) / 2 - Vector((0, 0, durchhang * 0.25)), m, (b2 + m) / 2 - Vector((0, 0, durchhang * 0.25)), b2]
    return rohr('seil', pk, dick, mat, seiten=1, teile=8)

# ============================================================ Flüsse: Bahnen am Boden (bzw. an der Wand), leuchtend mit Perlen oder ruhend
def glatte_linie(punkte, rund=0.07, schritte=10):
    P = [Vector(p) for p in punkte]; aus = [P[0]]
    for i in range(1, len(P) - 1):
        a, b2, c = P[i - 1], P[i], P[i + 1]; da = b2 - a; dc = c - b2
        ra = min(rund, da.length / 2); rc = min(rund, dc.length / 2)
        p0 = b2 - da.normalized() * ra; p2 = b2 + dc.normalized() * rc
        for k in range(schritte + 1):
            t = k / schritte; aus.append((1 - t) ** 2 * p0 + 2 * (1 - t) * t * b2 + t * t * p2)
    aus.append(P[-1]); return aus
def entlang(linie, abstand, versatz=0.0):
    """Punkte alle `abstand` entlang einer Linie (ab `versatz`)."""
    aus = []; s = 0.0; ziel = versatz
    for a, b2 in zip(linie, linie[1:]):
        l = (b2 - a).length
        while ziel <= s + l and l > 0:
            aus.append(a.lerp(b2, (ziel - s) / l)); ziel += abstand
        s += l
    return aus
BAHNEN = {}
def bahn(name, punkte, an, dick=0.0055, perlen=True, abstand=0.095, gruen=False, rueck=False):
    """an: Fluss (leuchtend, Perlen); gruen: Farbe „gibt“; rueck: Perlen laufen gegen die Reihenfolge der Punkte"""
    li = glatte_linie(punkte)
    if rueck: li = li[::-1]
    rohr('bahn_' + name, li, dick if an else dick * 0.85, (FLUSS_G if gruen else FLUSS) if an else RUHE, seiten=3, nurbs=False, teile=1)
    if an and perlen:
        for q in entlang(li, abstand, abstand * ((0.5 + PHASE) % 1.0)):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=dick * 1.75, location=q, segments=16, ring_count=8)
            o = bpy.context.object; o.name = 'perle'; o.data.materials.append(PERLE_G if gruen else PERLE)
    BAHNEN[name] = [list(map(lambda v: round(v, 4), p)) for p in li]
    return li

# ============================================================ Aufbau je Variante
ANKER = {}       # Weltpunkte für Werte/Namen
G = SD           # Einheiten je Meter für Geräte

# Technik: dunkle Wandscheibe rechts vorn am Haus (wie in haus3d), darauf MPPT, drei MultiPlus, Hausanschlusskasten
if VAR == 'C':
    # C: Technikraum im weggeschnittenen Viertel: Rückwand (Wand A, y = Schnitt) mit MPPT, MultiPlus, Hausanschluss; linke Wand
    # (Wand B, x = Schnitt) mit der Hausverteilung; Boden heller; warmes Licht
    XC, YC = SCHNITT; XR = wand_x(YC) - 0.012
    INNENWAND = stoff('innenwand', (0.24, 0.235, 0.225), rau=0.8)
    WX0, WX1 = XC + 0.03, XR - 0.05
    WY = YC - 0.007; WZ = 0.0
    def wand_zwischen(a, b2, dick, mat, name):
        bm_ = bmesh.new(); za = dach_z(a[0], a[1]) - 0.013; zb = dach_z(b2[0], b2[1]) - 0.013
        vs = [bm_.verts.new(v) for v in ((a[0], a[1], 0), (b2[0], b2[1], 0), (b2[0], b2[1], zb), (a[0], a[1], za))]; bm_.faces.new(vs)
        me_ = bpy.data.meshes.new(name); bm_.to_mesh(me_); bm_.free(); o_ = bpy.data.objects.new(name, me_); sc.collection.objects.link(o_)
        so_ = o_.modifiers.new('dick', 'SOLIDIFY'); so_.thickness = dick; so_.offset = 0; o_.data.materials.append(mat); return o_
    yf = None
    for i in range(len(innen)):                                       # Vorderwand in der Lage x = XC
        a = ort(innen[i]); b2 = ort(innen[(i + 1) % len(innen)])
        if (a.x - XC) * (b2.x - XC) <= 0 and abs(a.x - b2.x) > 1e-6:
            y_ = a.y + (b2.y - a.y) * (XC - a.x) / (b2.x - a.x)
            if yf is None or y_ < yf: yf = y_
    wand_zwischen((XC, YC), (XR + 0.006, YC), 0.014, INNENWAND, 'wand_a')
    wand_zwischen((XC, yf + 0.004), (XC, YC), 0.014, INNENWAND, 'wand_b')
    ecke_vr = max((ort(p) for p in innen), key=lambda v: v.x - v.y)    # Hausecke vorn rechts
    bm_ = bmesh.new(); bm_.faces.new([bm_.verts.new(v) for v in ((XC, yf, 0.003), (ecke_vr.x, ecke_vr.y, 0.003), (XR + 0.006, YC, 0.003), (XC, YC, 0.003))])
    me_ = bpy.data.meshes.new('raumboden'); bm_.to_mesh(me_); bm_.free(); rb = bpy.data.objects.new('raumboden', me_); sc.collection.objects.link(rb)
    fertig(rb, stoff('raumboden', (0.055, 0.052, 0.05), rau=0.55))
else:
    WX0, WX1 = 0.30, 0.96; WY = -0.25; WZ = 0.0
wand_b = WX1 - WX0; wand_mx = (WX0 + WX1) / 2
if VAR != 'C':
    kasten('wandstueck', (wand_mx, WY + 0.025, 0.17), (wand_b, 0.05, 0.34), WANDSTOFF, fase=0.008)
    FRONT_Y = WY
else:
    FRONT_Y = WY
mp = multiplus()
MP_ABST = 0.36 * G
mp_x = [wand_mx + 0.03 * (wand_b / 0.66) + (i - 1) * MP_ABST for i in range(3)]
mp_z = 0.085 if VAR != 'C' else 0.045
for i, x in enumerate(mp_x):
    o = mp if i == 0 else bpy.data.objects.new('multiplus', mp.data)
    if i: sc.collection.objects.link(o)
    o.matrix_world = Matrix.Translation((x, FRONT_Y - 0.002, mp_z)) @ Matrix.Scale(G, 4)
    walze('lampe', (x - 0.075 * G, FRONT_Y - 0.1385 * G - 0.002, mp_z + 0.240 * G), 0.002, 0.0045, 0.0045, L_GRUEN if not PAKET else SCHILD, ecken=16, achse=(0, -1, 0))
mt = mppt()
lo_m, hi_m = grenzen(mt)
mppt_x = mp_x[0] - MP_ABST * 0.5 - (hi_m.x - lo_m.x) * G * 0.5 - 0.02
mppt_z = mp_z + 0.565 * G - (hi_m.z - lo_m.z) * G * 0.5
mt.matrix_world = Matrix.Translation((mppt_x, FRONT_Y + 0.0, mppt_z)) @ Matrix.Scale(G, 4)
HAK = stoff('hak', (0.16, 0.165, 0.17), rau=0.5, klar=0.2)
hak_x = mp_x[2] + MP_ABST * 0.5 + 0.06 * G / 0.3 + 0.01
if VAR != 'C':
    hak = kasten('hausanschluss', (hak_x, FRONT_Y - 0.018 * G / 0.3, mp_z + 0.30 * G), (0.09 * G / 0.3, 0.035 * G / 0.3, 0.14 * G / 0.3), HAK, fase=0.004)
    kasten('hak_fenster', (hak_x, FRONT_Y - 0.036 * G / 0.3, mp_z + 0.33 * G), (0.04 * G / 0.3, 0.003, 0.025 * G / 0.3), SCHILD)
else:
    # C: Hausanschlusskasten außen an der rechten Hauswand, gleich hinter dem Schnitt
    HAK_Y = YC + 0.10; HAK_X = wand_x(HAK_Y) + 0.02
    kasten('hausanschluss', (HAK_X, HAK_Y, 0.115), (0.022, 0.07, 0.10), HAK, fase=0.003)
    kasten('hak_fenster', (HAK_X + 0.0115, HAK_Y, 0.13), (0.002, 0.035, 0.022), SCHILD)
ANKER['technik'] = Vector((wand_mx, FRONT_Y, mp_z + 0.565 * G))
NABE_BODEN = Vector((mp_x[1], FRONT_Y - 0.05, 0.006))

# Speicher (SOC 21 %) rechts neben der Wandscheibe (C: vor der Technik)
SOC = 0.0 if PAKET else float(os.environ.get('SOC', '64' if TAG else '21'))
sp = speicher(SOC)
SPS = G * 0.92 if VAR != 'C' else G * 0.80
if VAR != 'C': sp_ort = Vector((WX1 + 0.17, FRONT_Y - 0.06, 0)); setze(sp, sp_ort, dreh=-8, s=SPS)
else:
    sp_ort = Vector((XR - 0.075, YC - 0.29, 0)); setze(sp, sp_ort, dreh=22, s=SPS)
    HV = kasten('hausverteilung', (XC + 0.015, YC - 0.075, 0.105), (0.014, 0.06, 0.085), HAK, fase=0.003)
    kasten('hv_fenster', (XC + 0.0225, YC - 0.075, 0.115), (0.002, 0.044, 0.03), SCHILD)
ANKER['akku'] = Vector((sp_ort.x, sp_ort.y, 0.96 * SPS))

# Wärmepumpe vor dem Haus
LUEFTER_W = 18.0 - float(os.environ.get('LUEFTER', str(120.0 * PHASE)))   # Lüfterstellung: 18° Ruhelage, Drehung im Uhrzeigersinn
wp = waermepumpe(LUEFTER_W)
WPS = G
if VAR != 'C': wp_ort = Vector((HAUS_ORT.x + 0.30, -1.08, 0))
else: wp_ort = Vector((-0.02, -0.90, 0))
setze(wp, wp_ort, dreh=-4 if VAR != 'C' else 12, s=WPS)
ANKER['wp'] = Vector((wp_ort.x, wp_ort.y, 1.05 * WPS))

# Wallbox vor dem Anbau auf einer dunklen Stele
wb, wb_mass = wallbox()
ST_H = 0.24 if VAR != 'C' else 0.21
st_ort = Vector((ANBAU[0] - 0.08, -0.56, 0))
kasten('stele', (st_ort.x, st_ort.y + 0.012, ST_H / 2), (0.07, 0.024, ST_H), WANDSTOFF, fase=0.004)
WBS = G * 1.25
wb.matrix_world = Matrix.Translation((st_ort.x, st_ort.y, ST_H - wb_mass.z * WBS - 0.025)) @ Matrix.Scale(WBS, 4)
ANKER['wall'] = Vector((st_ort.x, st_ort.y, ST_H + 0.01))

# Netz: Freileitungsmast hinten rechts, zwei Leiter zum Hausanschlusskasten
if VAR != 'C': m_ort = Vector((1.34, -0.72)); MH = 0.60
else: m_ort = Vector((0.80, -0.70)); MH = 0.56
enden, spitze = mast(m_ort.x, m_ort.y, MH, fuss=0.06, kopf=0.016, arme=((0.70, 0.16), (0.84, 0.12)))
ziel_hak = Vector((hak_x, FRONT_Y - 0.01, mp_z + 0.37 * G))
if VAR != 'C':
    for e in enden[:2]:
        seil(e, ziel_hak + Vector((0, 0, 0.004 if e.x > m_ort.x else -0.004)), 0.05)
else:
    # C: am Mast geht die Freileitung als Kabel hinunter in die Erde (Kabelaufführung), von dort im Boden ins Haus
    e = enden[0]; fuss_ = Vector((m_ort.x - 0.045, m_ort.y - 0.045, 0.004))
    MAST_KABEL = [Vector((e.x - 0.01, e.y - 0.012, e.z - 0.01)), Vector((m_ort.x - 0.035, m_ort.y - 0.04, MH * 0.55)), Vector((m_ort.x - 0.052, m_ort.y - 0.058, MH * 0.12)), Vector((m_ort.x - 0.06, m_ort.y - 0.07, 0.006))]
ANKER['netz'] = Vector((m_ort.x, m_ort.y, MH * 1.08))
ANKER['pv'] = Vector((HAUSMITTE.x - 0.05, HAUSMITTE.y + 0.05, Z_FIRST + HEBEN)) if VAR != 'C' else Vector((HAUSMITTE.x - 0.15, HAUSMITTE.y + 0.25, Z_FIRST))
ANKER['haus'] = Vector((HAUS_ORT.x - 0.35, HAUS_ORT.y - 0.55, WANDHOEHE))

# ---------- Flüsse
Z0 = 0.006
if VAR in ('A', 'C'):
    if VAR == 'A':
        # Mitte ist die Wandscheibe: Haus nach links (in die rechte Hauswand), Wallbox links vorn am Haus entlang, Wärmepumpe nach vorn,
        # Speicher von rechts; PV als Solarkabel von der Traufe zum MPPT; Netz als Leiter vom Mast
        F0 = FRONT_Y - 0.06
        yh = -0.33; xr = wand_x(yh)
        bahn('haus', [(mp_x[0] - 0.09, F0, Z0), (WX0 + 0.04, F0 - 0.02, Z0), (xr + 0.06, yh, Z0), (xr + 0.007, yh, Z0), (xr + 0.007, yh, 0.11)], True)
        bahn('wall', [(mp_x[0] + 0.01, F0, Z0), (WX0 + 0.08, -0.50, Z0), (wand_x(-0.56) + 0.03, -0.575, Z0),
                      (HAUS_ORT.x - 0.48, -0.75, Z0), (st_ort.x + 0.12, st_ort.y - 0.14, Z0), (st_ort.x + 0.0, st_ort.y - 0.05, Z0), (st_ort.x, st_ort.y - 0.006, 0.07)], False)
        bahn('wp', [(mp_x[1] + 0.01, F0, Z0), (mp_x[1] - 0.01, -0.70, Z0), (wp_ort.x + 0.40, wp_ort.y + 0.005, Z0), (wp_ort.x + 0.155, wp_ort.y + 0.005, Z0), (wp_ort.x + 0.155, wp_ort.y + 0.005, 0.09)], True)
        bahn('akku', [(sp_ort.x - 0.02, sp_ort.y - 0.075, Z0), (WX1 - 0.03, F0 - 0.03, Z0), (mp_x[2] + 0.02, F0, Z0)], True)
        yp = FRONT_Y - 0.02; xp = wand_x(yp)
        rohr('solarkabel', [(xp + 0.015, yp, WANDHOEHE - 0.01), ((xp + mppt_x) / 2, yp - 0.03, WANDHOEHE - 0.06), (mppt_x, FRONT_Y - 0.02, mppt_z + 0.07), (mppt_x, FRONT_Y - 0.02, mppt_z + 0.04)], 0.0035, RUHE, seiten=2, teile=12)
    else:
        # C: alle sechs Bahnen laufen vom Ding zur Nabe N auf dem Boden vor dem mittleren MultiPlus (Reihenfolge der Punkte: Ding → N).
        # Zustand: an (leuchtend, Perlen) oder ruhend; im Paket (PAKET=1) alle ruhend. Perlen laufen in Richtung der Energie.
        Z1 = 0.008; F0 = FRONT_Y - 0.035
        N = Vector((mp_x[1], F0, Z1)); NABE_3D = N
        for x_ in mp_x:   # feste Leitungen von den MultiPlus hinunter zur Nabe
            rohr('kabel_mp', [(x_, FRONT_Y - 0.004, mp_z + 0.002), (x_, FRONT_Y - 0.006, Z1 + 0.02), ((x_ + N.x) / 2, F0 + 0.012, Z1), tuple(N)], 0.0028, KABEL, seiten=2, teile=8)
        hak_oben = Vector((HAK_X + 0.012, HAK_Y, 0.15))
        e1, e2 = sorted(enden[:2], key=lambda v: (v - hak_oben).length)
        def durchhang(a, b2, d):
            a = Vector(a); b2 = Vector(b2); return [a.lerp(b2, t) - Vector((0, 0, d * 4 * t * (1 - t))) for t in [i / 8 for i in range(9)]]
        seil(e2, hak_oben + Vector((0, 0.012, 0.006)), 0.05)
        zk = dach_z(mppt_x, YC); mppt_h = (hi_m.z - lo_m.z) * G
        WEGE = {
            'speicher': [(sp_ort.x - 0.02, sp_ort.y + 0.05, Z1), (sp_ort.x - 0.04, sp_ort.y + 0.12, Z1), (mp_x[2] + 0.01, F0 - 0.012, Z1), tuple(N)],
            'haus': [(XC + 0.009, YC - 0.075, 0.06), (XC + 0.009, YC - 0.075, Z1), (XC + 0.06, YC - 0.07, Z1), (mp_x[0] - 0.03, F0 - 0.004, Z1), tuple(N)],
            'wp': [(wp_ort.x + 0.105, wp_ort.y + 0.02, 0.08), (wp_ort.x + 0.12, wp_ort.y + 0.03, Z0), (wp_ort.x + 0.20, wp_ort.y + 0.12, Z0), (mp_x[1] + 0.03, -0.40, Z1), (mp_x[1] + 0.008, F0 - 0.03, Z1), tuple(N)],
            'wallbox': [(st_ort.x, st_ort.y - 0.006, 0.07), (st_ort.x + 0.0, st_ort.y - 0.05, Z0), (st_ort.x + 0.12, st_ort.y - 0.14, Z0), (HAUS_ORT.x - 0.48, -0.75, Z0), (mp_x[1] - 0.07, -0.56, Z0), (mp_x[1] - 0.03, -0.30, Z1), (mp_x[1] - 0.012, F0 - 0.02, Z1), tuple(N)],
            'netz': [tuple(v) for v in durchhang(e1, hak_oben, 0.05)] + [(HAK_X + 0.014, HAK_Y, Z0 + 0.01), (HAK_X + 0.03, YC - 0.05, Z0), (XR - 0.03, YC - 0.09, Z1), (mp_x[2] + 0.04, F0 - 0.002, Z1), tuple(N)],
            # PV: auf dem Dach dicht abgetastet (über den First hinweg immer knapp über den Modulen), dann über die Schnittkante hinunter
            'pv': [(x_, y_, dach_z(x_, y_) + 0.009) for x_, y_ in [(mppt_x - 0.16 + 0.16 * (1 - (1 - t_) ** 2), YC + 0.30 - 0.27 * t_) for t_ in [i_ / 14 for i_ in range(15)]]] + [
                   (mppt_x, YC - 0.010, zk + 0.004), (mppt_x, FRONT_Y - 0.010, zk - 0.03), (mppt_x, FRONT_Y - 0.010, mppt_z + 0.035), (mppt_x, FRONT_Y - 0.010, mppt_z - mppt_h / 2 - 0.012),
                   (mppt_x, FRONT_Y - 0.010, Z1 + 0.012), (mppt_x + 0.03, F0, Z1), tuple(N)],
        }
        # Zustand je Bahn: (an, grün, Perlen von N zum Ding)
        ZUSTAND = {False: {'speicher': (True, False, False), 'haus': (True, False, True), 'wp': (True, False, True), 'wallbox': (False, False, False), 'netz': (False, True, True), 'pv': (False, True, False)},
                   True: {'speicher': (True, True, True), 'haus': (True, False, True), 'wp': (True, False, True), 'wallbox': (False, False, False), 'netz': (True, True, True), 'pv': (True, True, False)}}[TAG]
        ABSTAND = {'speicher': 0.06, 'haus': 0.06, 'pv': 0.07, 'netz': 0.08}
        BAHNEN_DN = {}
        for nm_, pk_ in WEGE.items():
            an_, gr_, rk_ = ZUSTAND[nm_]
            BAHNEN_DN[nm_] = glatte_linie(pk_)
            bahn(nm_, pk_, an_ and not PAKET, gruen=gr_, rueck=rk_, abstand=ABSTAND.get(nm_, 0.095), dick=0.0045 if nm_ == 'netz' else 0.0055)
        if not TAG:
            L = bpy.data.lights.new('raum', 'POINT'); L.energy = float(os.environ.get('RAUMLICHT', '0.9')); L.color = (1.0, 0.74, 0.46); L.shadow_soft_size = 0.08
            o_ = bpy.data.objects.new('raum', L); sc.collection.objects.link(o_); o_.location = (XC + 0.20, YC - 0.20, 0.17)
        ANKER['haus'] = Vector((HAUS_ORT.x - 0.30, HAUS_ORT.y - 0.10, Z_FIRST))
        ANKER['technik'] = Vector((mp_x[1], FRONT_Y, mp_z + 0.565 * G))

# ============================================================ Licht, Welt, Kamera
def flaeche(name, ort_, ziel, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = farbe
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort_
    o.rotation_euler = (Vector(ziel) - Vector(ort_)).to_track_quat('-Z', 'Y').to_euler(); return o
Z = (0.0, -0.1, 0.2)
LS = float(os.environ.get('LICHT', '1.0'))
flaeche('haupt', (-3.4, -4.6, 4.4), Z, 4.0, 190 * LS)
flaeche('auf', (4.2, -3.8, 1.8), Z, 3.5, 55 * LS, (0.85, 0.9, 1.0))
flaeche('kante_l', (-3.8, 3.4, 2.8), Z, 3.0, 170 * LS, (0.8, 0.88, 1.0))
flaeche('kante_o', (1.6, 3.2, 4.6), Z, 3.0, 130 * LS)
if TAG:
    # Sonne von vorn rechts oben aufs Dach; der Boden ist per Lichtverknüpfung ausgenommen und bleibt schwarz
    sd = bpy.data.lights.new('sonne', 'SUN'); sd.energy = float(os.environ.get('SONNE', '4.5')); sd.color = (1.0, 0.94, 0.84); sd.angle = math.radians(1.5)
    so_ = bpy.data.objects.new('sonne', sd); sc.collection.objects.link(so_)
    s_az, s_el = math.radians(float(os.environ.get('SONNE_AZ', '-100'))), math.radians(float(os.environ.get('SONNE_EL', '55')))
    s_ort = Vector((math.cos(s_el) * math.cos(s_az), math.cos(s_el) * math.sin(s_az), math.sin(s_el))) * 10
    so_.location = s_ort; so_.rotation_euler = (-s_ort).to_track_quat('-Z', 'Y').to_euler()
    try:
        kol = bpy.data.collections.new('ohne_sonne'); kol.objects.link(bpy.data.objects['boden'])
        so_.light_linking.receiver_collection = kol
        for co_ in kol.collection_objects: co_.light_linking.link_state = 'EXCLUDE'
        print('INFO Sonne ohne Boden')
        # schwacher Glanz der Sonne auf den Modulen: zweite Sonne aus der Spiegelrichtung zur Kamera, nur Dach und Module
        if float(os.environ.get('GLANZ', '0.15')) > 0:
            gd = bpy.data.lights.new('glanz', 'SUN'); gd.energy = float(os.environ.get('GLANZ', '0.15')); gd.color = (1.0, 0.93, 0.80); gd.angle = math.radians(4)
            go_ = bpy.data.objects.new('glanz', gd); sc.collection.objects.link(go_)
            g_ort = Vector((math.cos(math.radians(58)) * math.cos(math.radians(126)), math.cos(math.radians(58)) * math.sin(math.radians(126)), math.sin(math.radians(58)))) * 10
            go_.location = g_ort; go_.rotation_euler = (-g_ort).to_track_quat('-Z', 'Y').to_euler()
            kol2 = bpy.data.collections.new('nur_dach')
            for nm_ in ('module', 'dach'): kol2.objects.link(bpy.data.objects[nm_])
            go_.light_linking.receiver_collection = kol2
    except Exception as e_: print('INFO Lichtverknüpfung fehlt', e_)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True
wn = w.node_tree.nodes; wl = w.node_tree.links
hg = wn['Background']; hg.inputs['Color'].default_value = (0.010, 0.011, 0.013, 1)
schw = wn.new('ShaderNodeBackground'); schw.inputs['Color'].default_value = (0, 0, 0, 1)
lp = wn.new('ShaderNodeLightPath'); mx_ = wn.new('ShaderNodeMixShader')
wl.new(lp.outputs['Is Camera Ray'], mx_.inputs['Fac']); wl.new(hg.outputs['Background'], mx_.inputs[1]); wl.new(schw.outputs['Background'], mx_.inputs[2])
wl.new(mx_.outputs['Shader'], wn['World Output'].inputs['Surface'])

KAM = {'A': dict(ziel=(0.05, -0.22, 0.10), r=6.3, az=-84, el=33, lens=64, shift_y=0.0),
       'B': dict(ziel=(0.05, -0.22, 0.14), r=6.3, az=-84, el=48, lens=60, shift_y=0.03),
       'C': dict(ziel=(-0.14, -0.30, 0.08), r=6.3, az=-64, el=36, lens=72, shift_y=0.03),
       'U': dict(ziel=(-0.20, -0.26, 0.08), r=6.3, az=-64, el=44, lens=86, shift_y=0.0)}['U' if UEB else VAR]
for k_ in ('r', 'az', 'el', 'lens', 'shift_y'):
    if os.environ.get('K_' + k_.upper()): KAM[k_] = float(os.environ['K_' + k_.upper()])
kd = bpy.data.cameras.new('kamera'); kd.lens = KAM['lens']; kd.sensor_width = 36; kd.sensor_fit = 'HORIZONTAL'; kd.shift_y = KAM['shift_y']
k = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(k); sc.camera = k
ziel = Vector(KAM['ziel']); az = math.radians(KAM['az']); el = math.radians(KAM['el']); r = KAM['r']
k.location = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()
bpy.context.view_layer.update()

sc.render.resolution_x = B; sc.render.resolution_y = H; sc.render.resolution_percentage = 100
from bpy_extras.object_utils import world_to_camera_view
def bildpunkt(p):
    c = world_to_camera_view(sc, k, Vector(p)); return [round(c.x * B, 1), round((1 - c.y) * H, 1)]
def tiefe(p): return -(k.matrix_world.inverted() @ Vector(p)).z
F_PX = KAM['lens'] / 36 * B

# ============================================================ B: Ringe über den Dingen (zur Kamera gedreht), Speichen zur Nabe
RINGE = {}
if VAR == 'B':
    # Ringe über den Dingen: Ort = Anker des Dings + Versatz (Welt), zur Kamera gedreht; ein feiner Faden hinunter zum Ding;
    # Speichen von jedem Ring zur Nabe über der Technik (dort laufen alle Flüsse durch die MultiPlus)
    RR_PX = float(os.environ.get('RING_PX', '40'))
    VERSATZ = {'pv': (0.05, 0.10, 0.16), 'haus': (0.0, 0.0, 0.33), 'akku': (0.02, 0.0, 0.22), 'wall': (0.0, 0.0, 0.24),
               'netz': (0.10, 0.05, 0.16), 'wp': (0.0, 0.0, 0.22)}
    VERSATZ.update({kk: tuple(v) for kk, v in json.loads(os.environ.get('RINGE', '{}')).items()})
    NABE_VERSATZ = tuple(json.loads(os.environ.get('NABE', '[0.0, 0.0, 0.30]')))
    ZUST = {'pv': False, 'haus': True, 'akku': True, 'wall': False, 'netz': False, 'wp': True}
    METALLR = stoff('ringmetall', (0.05, 0.052, 0.056), rau=0.22, metall=1.0)
    INNENR = stoff('ringinnen', (0.012, 0.012, 0.014), rau=0.4, klar=0.3)
    BAND_AN = stoff('band_an', ORANGE, rau=0.3, leucht=ORANGE, staerke=2.2)
    BAND_AUS = stoff('band_aus', hexlin('4a4a4a'), rau=0.35, metall=0.8)
    STAB_AUS = stoff('stab_aus', hexlin('333333'), rau=0.35, metall=0.8)
    FADEN = stoff('faden', hexlin('3a3a3a'), rau=0.4, metall=0.5)
    for kid, v in VERSATZ.items():
        p = ANKER[kid] + Vector(v); s = tiefe(p) / F_PX; rr = RR_PX * s
        n = (k.location - p).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()
        def torus(R_, q_, mat, versatz=0.0, nm='ring'):
            bpy.ops.mesh.primitive_torus_add(location=(0, 0, 0), major_radius=R_, minor_radius=q_, major_segments=128, minor_segments=16)
            o = bpy.context.object; o.name = nm; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
            o.matrix_world = Matrix.Translation(p + n * versatz) @ rot; o.select_set(False); return o
        torus(rr * 0.9, rr * 0.12, METALLR, nm='ringmetall')
        torus(rr * 0.9, rr * 0.035, BAND_AN if ZUST[kid] else BAND_AUS, versatz=rr * 0.12, nm='ringband')
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=rr * 0.82, depth=rr * 0.06, location=(0, 0, 0))
        o = bpy.context.object; o.name = 'ringinnen'; o.data.materials.append(INNENR); o.matrix_world = Matrix.Translation(p - n * rr * 0.02) @ rot; o.select_set(False)
        if ZUST[kid]:
            L = bpy.data.lights.new('schein_' + kid, 'POINT'); L.energy = 0.12; L.color = ORANGE; L.shadow_soft_size = rr
            lo_ = bpy.data.objects.new('schein_' + kid, L); sc.collection.objects.link(lo_); lo_.location = p + n * rr * 0.5
        # feiner Faden vom Ring hinunter zum Ding
        unten = ANKER[kid] + Vector((0, 0, 0.005))
        oben = p - (p - unten).normalized() * rr * 0.95
        if (oben - unten).length > 0.02: rohr('faden', [oben, unten], 0.0011, FADEN, seiten=1, nurbs=False, teile=1)
        RINGE[kid] = {'mitte': p, 'rr': rr, 's': s, 'r_px': RR_PX}
    nabe = ANKER['technik'] + Vector(NABE_VERSATZ)
    sN = tiefe(nabe) / F_PX
    bpy.ops.mesh.primitive_uv_sphere_add(radius=9 * sN, location=nabe, segments=48, ring_count=24)
    bpy.context.object.data.materials.append(stoff('nabe', (0.6, 0.62, 0.65), rau=0.18, metall=1.0)); bpy.ops.object.shade_smooth()
    unten = ANKER['technik'] + Vector((0, 0, 0.005))
    rohr('faden', [nabe - Vector((0, 0, 9 * sN)), unten], 0.0011, FADEN, seiten=1, nurbs=False, teile=1)
    RINGE['nabe'] = {'mitte': nabe}
    for kid, R_ in list(RINGE.items()):
        if kid == 'nabe': continue
        a = R_['mitte']; d = (nabe - a); L_ = d.length; u = d / L_
        von = a + u * R_['rr'] * 0.97; bis = nabe - u * 8 * sN
        an = ZUST[kid]
        rohr('speiche_' + kid, [von, bis], 1.8 * sN if an else 1.7 * sN, FLUSS if an else STAB_AUS, seiten=3, nurbs=False, teile=1)
        if an:
            n_ = max(3, int((bis - von).length / (30 * sN)))
            zur_nabe = kid == 'akku'                      # Speicher gibt: Perlen laufen zur Nabe; Haus und WP nehmen: von der Nabe weg
            for j in range(n_):
                q = von.lerp(bis, ((j + 0.5 + (PHASE if zur_nabe else -PHASE)) % n_) / n_)
                bpy.ops.mesh.primitive_uv_sphere_add(radius=4.4 * sN, location=q, segments=16, ring_count=8)
                bpy.context.object.data.materials.append(PERLE)

# ============================================================ Anker als Bildpunkte
if os.environ.get('PUNKTE'):
    aus = {'anker': {kk: bildpunkt(v) for kk, v in ANKER.items()}, 'boden': {kk: bildpunkt((v.x, v.y, 0)) for kk, v in ANKER.items()},
           'ringe': {kk: {'px': bildpunkt(v['mitte']), 'r_px': v.get('r_px')} for kk, v in RINGE.items()},
           'kamera': KAM}
    json.dump(aus, open(os.environ['PUNKTE'], 'w'), ensure_ascii=False, indent=1)

# ============================================================ Umgebung PAKET_JSON=<datei>: Lage aller Teile für den Einbau (Seitenkoordinaten 1280 × 800)
if os.environ.get('PAKET_JSON'):
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    FL_ = {'x': 0, 'y': 86, 'b': 760, 'h': 714}
    def seite_px(p):
        c = world_to_camera_view(sc, k, Vector(p)); return (FL_['x'] + c.x * FL_['b'], FL_['y'] + (1 - c.y) * FL_['h'])
    DUENN = ('bahn_', 'perle', 'seil', 'mast', 'kabel_mp')      # feine Teile verdecken nicht (Bahnen selbst, Leiter, Gittermast)
    def sichtbar(p):
        p = Vector(p); o = k.location.copy(); d = p - o; ges = d.length; d.normalize()
        for _ in range(60):
            rest = ges - (o - k.location).length
            if rest <= 0.004: return 1
            hit, loc, nrm, idx, ob, mt = sc.ray_cast(deps, o, d, distance=rest)
            if not hit: return 1
            if ob is not None and ob.name.startswith(DUENN): o = loc + d * 2e-4; continue
            return 1 if (loc - k.location).length > ges - 0.004 else 0
        return 1
    def abtasten(li, schritt_px=5.0):
        li = [Vector(v) for v in li]; fein = []
        for a_, b_ in zip(li, li[1:]):
            n_ = max(1, int((b_ - a_).length / 0.0012))
            for i_ in range(n_): fein.append(a_.lerp(b_, i_ / n_))
        fein.append(li[-1])
        aus_ = [fein[0]]; letzte = seite_px(fein[0])
        for q in fein[1:-1]:
            s2 = seite_px(q)
            if math.dist(s2, letzte) >= schritt_px: aus_.append(q); letzte = s2
        aus_.append(fein[-1])
        return [[round(seite_px(q)[0], 1), round(seite_px(q)[1], 1), sichtbar(q)] for q in aus_]
    rd = lambda t: [round(t[0], 1), round(t[1], 1)]
    # Speichersegmente: Vorderfläche je Segment (unten links, unten rechts, oben rechts, oben links), unten → oben
    BB_, BT_, BH_ = 0.50, 0.26, 0.92; sh_ = (BH_ - 0.30) / 10; yv = -BT_ / 2 - 0.008 - 0.002
    segs = []
    for k_ in range(10):
        z_ = 0.04 + 0.13 + k_ * sh_ + sh_ / 2; h2 = (sh_ - 0.012) / 2; x0_, x1_ = -0.02 - (BB_ - 0.26) / 2, -0.02 + (BB_ - 0.26) / 2
        segs.append([rd(seite_px(sp.matrix_world @ Vector(v))) for v in ((x0_, yv, z_ - h2), (x1_, yv, z_ - h2), (x1_, yv, z_ + h2), (x0_, yv, z_ + h2))])
    sp_lampe = rd(seite_px(sp.matrix_world @ Vector((BB_ / 2 - 0.085, -BT_ / 2 - 0.012, 0.04 + BH_ - 0.25))))
    mp_l = [rd(seite_px((x_ - 0.075 * G, FRONT_Y - 0.1385 * G - 0.004, mp_z + 0.240 * G))) for x_ in mp_x]
    # Lüfter: Umriss des Flügelkreises (Halbmesser 0,29 m um die Nabe, Ebenen vorn und hinten), auf gerade Zahlen gerundet
    pts = []
    for yy in (-0.215, -0.15):
        for i_ in range(64):
            w_ = 2 * math.pi * i_ / 64; pts.append(seite_px(wp.matrix_world @ Vector((-0.15 + 0.29 * math.cos(w_), yy, 0.5405 + 0.29 * math.sin(w_)))))
    lx0 = math.floor(min(p_[0] for p_ in pts)) - 2; ly0 = math.floor(min(p_[1] for p_ in pts)) - 2
    lx1 = math.ceil(max(p_[0] for p_ in pts)) + 2; ly1 = math.ceil(max(p_[1] for p_ in pts)) + 2
    lx0 -= lx0 % 2; ly0 -= (ly0 - FL_['y']) % 2; lx1 += lx1 % 2; ly1 += (ly1 - FL_['y']) % 2
    aus = {'flaeche': FL_, 'faktor': B / FL_['b'], 'nabe': rd(seite_px(NABE_3D)),
           'bahnen': {nm_: abtasten(li_) for nm_, li_ in BAHNEN_DN.items()},
           'speicher_segmente': segs, 'speicher_lampe': sp_lampe, 'mp_lampen': mp_l,
           'luefter': {'x': lx0, 'y': ly0, 'b': lx1 - lx0, 'h': ly1 - ly0, 'bilder': 12, 'periode_grad': 120, 'schritt_grad': 10, 'ruhelage_grad': 18},
           'anker': {kk: rd(seite_px(v)) for kk, v in ANKER.items()}, 'boden': {kk: rd(seite_px((v.x, v.y, 0))) for kk, v in ANKER.items()}}
    json.dump(aus, open(os.environ['PAKET_JSON'], 'w'), ensure_ascii=False)
    print('INFO Paket', {nm_: len(v) for nm_, v in aus['bahnen'].items()}, aus['luefter'])

# ============================================================ Umgebung ZAEHLEN=1: Dreiecke je Teil (für die Abschätzung Echtzeit-3D) ausgeben, nicht rendern
if os.environ.get('ZAEHLEN'):
    deps = bpy.context.evaluated_depsgraph_get(); summe = {}
    for o in sc.objects:
        if o.type not in ('MESH', 'CURVE'): continue
        me_ = o.evaluated_get(deps).to_mesh(); me_.calc_loop_triangles(); n = len(me_.loop_triangles); o.evaluated_get(deps).to_mesh_clear()
        nm = o.name.split('.')[0]; summe[nm] = summe.get(nm, 0) + n
    for kk, v in sorted(summe.items(), key=lambda x: -x[1])[:16]: print('ZAEHLEN %8d  %s' % (v, kk))
    print('ZAEHLEN gesamt', sum(summe.values())); sys.exit(0)

# ============================================================ Ausgabe
sc.render.engine = 'CYCLES'
p_ = bpy.context.preferences.addons['cycles'].preferences
p_.compute_device_type = 'OPTIX'; p_.refresh_devices()
for d in p_.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN; sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPTIX'
except Exception: pass
sc.cycles.max_bounces = 6
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.use_nodes = True
try:
    ntc = sc.compositing_node_group if hasattr(sc, 'compositing_node_group') and sc.compositing_node_group else sc.node_tree
except Exception:
    ntc = None
if ntc is None:
    ntc = bpy.data.node_groups.new('haus_komp', 'CompositorNodeTree'); sc.compositing_node_group = ntc
for n_ in list(ntc.nodes): ntc.nodes.remove(n_)
rl = ntc.nodes.new('CompositorNodeRLayers'); gl = ntc.nodes.new('CompositorNodeGlare')
try: gl.glare_type = 'FOG_GLOW'
except Exception: pass
if 'Type' in gl.inputs: gl.inputs['Type'].default_value = 'Fog Glow'
for nm, v in (('Threshold', 0.6), ('Size', 0.5), ('Strength', 0.55), ('Smoothness', 0.4)):
    if nm in gl.inputs: gl.inputs[nm].default_value = v
try:
    ko = ntc.nodes.new('CompositorNodeComposite')
except Exception:
    ko = ntc.nodes.new('NodeGroupOutput'); ntc.interface.new_socket('Bild', in_out='OUTPUT', socket_type='NodeSocketColor')
ntc.links.new(rl.outputs['Image'], gl.inputs['Image']); ntc.links.new(gl.outputs['Image'], ko.inputs[0])
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'
sc.render.filepath = AUS
if os.environ.get('RAND'):
    # nur ein Ausschnitt (Bildpunkte des Renderbilds, links oben 0/0): x0,y0,x1,y1
    rx0, ry0, rx1, ry1 = map(float, os.environ['RAND'].split(','))
    sc.render.use_border = True; sc.render.use_crop_to_border = True
    sc.render.border_min_x = rx0 / B; sc.render.border_max_x = rx1 / B; sc.render.border_min_y = 1 - ry1 / H; sc.render.border_max_y = 1 - ry0 / H
bpy.ops.render.render(write_still=True)
print('INFO fertig', AUS)
