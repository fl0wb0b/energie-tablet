# Probe für die Ansicht „PV“ der Tablet-Anzeige: ein Solarmodul auf einem Gestell und ein Victron-Laderegler (MPPT) auf einer dunklen Scheibe.
# Aufruf: blender -b --python szene.py -- <ausgabe.png> [breite] [hoehe] [proben]
# Umgebung: DREH=<Grad> schwenkt die Kamera, NEIG=<Grad> hebt sie, ROTOR=<Grad> stellt den Rotor
#           ARBEIT=<Ordner> mit mppt.obj (aus werkzeuge/3d/cad/step_zu_obj.py; Vorgabe: aktueller Ordner)
#           EXPORT_BIN=<pfad ohne Endung>: Modell für die Echtzeit-Ansicht (<pfad>.bin, <pfad>.json) statt eines Bildes (LIESMICH.md)
import bpy, bmesh, sys, math, os, json, struct
from mathutils import Vector, Matrix

arg = sys.argv[sys.argv.index('--') + 1:]
AUS = arg[0]; B = int(arg[1]) if len(arg) > 1 else 1200; H = int(arg[2]) if len(arg) > 2 else 1000; PROBEN = int(arg[3]) if len(arg) > 3 else 96
DREH = float(os.environ.get('DREH', '0')); NEIG = float(os.environ.get('NEIG', '0')); ROTOR = float(os.environ.get('ROTOR', '18'))
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def stoff(name, farbe, rau=0.5, metall=0.0, klar=0.0, leucht=None, staerke=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*farbe, 1); b.inputs['Roughness'].default_value = rau; b.inputs['Metallic'].default_value = metall
    if klar: b.inputs['Coat Weight'].default_value = klar; b.inputs['Coat Roughness'].default_value = 0.08
    if leucht: b.inputs['Emission Color'].default_value = (*leucht, 1); b.inputs['Emission Strength'].default_value = staerke
    return m

WEISS = stoff('weiss', (0.62, 0.64, 0.66), rau=0.35, klar=0.3)
HELL = stoff('hell', (0.20, 0.21, 0.22), rau=0.5)
MITTEL = stoff('mittel', (0.075, 0.078, 0.083), rau=0.55)
DUNKEL = stoff('dunkel', (0.022, 0.023, 0.026), rau=0.6)
BODEN = stoff('boden', (0.012, 0.0125, 0.014), rau=0.75)
STAHL = stoff('stahl', (0.16, 0.17, 0.18), rau=0.4, metall=0.7)
GELB = stoff('gas', (0.85, 0.47, 0.03), rau=0.4, klar=0.3)
ORANGE = (1.0, 0.38, 0.03); GRUEN = (0.10, 1.0, 0.16)
L_ORANGE = stoff('licht_orange', (0.02, 0.02, 0.02), leucht=ORANGE, staerke=1.7)
L_GRUEN = stoff('licht_gruen', (0.02, 0.02, 0.02), leucht=GRUEN, staerke=1.6)
L_FENSTER = stoff('fenster', (0.02, 0.02, 0.02), leucht=(1.0, 0.55, 0.18), staerke=0.9)

def fertig(o, mat, glatt=None):
    o.data.materials.append(mat)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    if glatt is not None:
        try: bpy.ops.object.shade_auto_smooth(angle=math.radians(glatt))
        except Exception: bpy.ops.object.shade_smooth()
    o.select_set(False); return o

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


BLAU = stoff('blau', (0.0, 0.16, 0.55), rau=0.35, klar=0.5)
ZELLE = stoff('zelle', (0.012, 0.030, 0.110), rau=0.16, klar=1.0, metall=0.45)
RUECK = stoff('rueckseite', (0.010, 0.010, 0.012), rau=0.5)
ALU = stoff('alu', (0.42, 0.44, 0.46), rau=0.35, metall=0.9)
KABEL = stoff('kabel', (0.012, 0.012, 0.013), rau=0.45)
L_GELB = stoff('licht_gelb', (0.02, 0.02, 0.02), leucht=(1.0, 0.72, 0.10), staerke=1.8)

walze('scheibe', (0, 0, -0.03), 0.03, 1.36, 1.38, BODEN, ecken=128, fase=0.006)

# ---------- Solarmodul: 1,72 × 1,13 m, 108 Halbzellen (6 × 18), Alurahmen; im eigenen Rahmen gebaut, dann geneigt und gedreht
MB, MHh, MT = 1.134, 1.722, 0.032
teile = []
def lokal(o): teile.append(o); return o
lokal(kasten('modul_rueck', (0, 0, 0), (MB - 0.012, MHh - 0.012, 0.006), RUECK))
# Rahmen: vier Profile
for sx in (-1, 1): lokal(kasten('rahmen', (sx * (MB / 2 - 0.006), 0, 0.006), (0.012, MHh, MT), ALU, fase=0.002))
for sy in (-1, 1): lokal(kasten('rahmen', (0, sy * (MHh / 2 - 0.006), 0.006), (MB - 0.024, 0.012, MT), ALU, fase=0.002))
ZB, ZH = 0.182, 0.0905; LUECKE = 0.003
x0 = -(6 * ZB + 5 * LUECKE) / 2 + ZB / 2
for half in (0, 1):
    for r in range(9):
        y = (-1 if half == 0 else 1) * (0.012 + ZH / 2 + r * (ZH + LUECKE))
        for c in range(6): lokal(kasten('zelle', (x0 + c * (ZB + LUECKE), y, 0.0125), (ZB, ZH, 0.0012), ZELLE))
# feine Sammelschienen als helle Streifen quer über die Zellen (je Spalte drei)
for c in range(6):
    for b in (-0.055, 0.0, 0.055): lokal(kasten('schiene', (x0 + c * (ZB + LUECKE) + b, 0, 0.0133), (0.0012, MHh - 0.06, 0.0004), ALU))
lokal(kasten('dose', (0, MHh / 2 - 0.16, -0.012), (0.10, 0.07, 0.022), DUNKEL, fase=0.004))
NEIG_M = math.radians(58)   # Modul 32° gegen die Waagrechte nach hinten gekippt
GIER_M = math.radians(18)
MITTE_M = Vector((-0.44, 0.22, 0.86))
Mm = Matrix.Translation(MITTE_M) @ Matrix.Rotation(GIER_M, 4, 'Z') @ Matrix.Rotation(NEIG_M, 4, 'X')
for o in teile: o.matrix_world = Mm @ o.matrix_world
def welt(p): return Mm @ Vector(p)
# Gestell: zwei Dreiecksböcke aus Aluprofil, Querträger
K = []
for sx in (-0.38, 0.38):
    oben = welt((sx, MHh / 2 - 0.25, -0.02)); unten = welt((sx, -MHh / 2 + 0.25, -0.02))
    fo = Vector((oben.x, oben.y, 0)); fu = Vector((unten.x, unten.y, 0)); hinten = fo + Vector((math.sin(GIER_M) * -0.0, 0, 0))
    K += [(unten, oben), (oben, fo), (unten, fu), (fu, fo), (fu, oben)]
staebe('gestell', K, 0.016, ALU)
for sy in (MHh / 2 - 0.25, -MHh / 2 + 0.25): staebe('traeger', [(welt((-0.55, sy, -0.02)), welt((0.55, sy, -0.02)))], 0.014, ALU)
for sx in (-0.38, 0.38):
    for sy in (MHh / 2 - 0.25, -MHh / 2 + 0.25):
        q = welt((sx, sy, -0.02)); kasten('fuss', (q.x, q.y, 0.008), (0.09, 0.09, 0.016), STAHL, fase=0.003)

# ---------- Laderegler: Victron SmartSolar MPPT 150/85 … 250/100-Tr aus der CAD-Datei des Herstellers (mppt.obj aus netz.py),
# als Schaubild vergrößert, an einer dunklen Wandscheibe rechts vorn
import numpy as np
S = 2.1
WX, WY = 0.80, -0.40
kasten('wandstueck', (WX, WY + 0.06, 0.44), (0.86, 0.05, 0.88), stoff('wand', (0.028, 0.029, 0.032), rau=0.8), fase=0.01)
ARBEIT = os.environ.get('ARBEIT', os.getcwd())   # im Ursprung lag mppt.obj neben dem Skript
vorher = set(sc.objects)
bpy.ops.wm.obj_import(filepath=os.path.join(ARBEIT, 'mppt.obj'), forward_axis='Y', up_axis='Z')
cad = [o for o in sc.objects if o not in vorher and o.type == 'MESH']
# CAD (mm): Front +y, Klemmen +z → hier: Front −y, Klemmen unten; Mitte der Baugruppe x −71, Rückseite y +61, Mitte z −60
ORT = Vector((WX, WY + 0.035, 0.50))
G = Matrix.Translation(ORT) @ Matrix.Scale(S, 4) @ Matrix.Translation((0.071, -0.0614, 0.060)) @ Matrix.Rotation(math.radians(180), 4, 'X') @ Matrix.Scale(0.001, 4)
SCHWARZ = stoff('schwarz', (0.012, 0.012, 0.014), rau=0.5); KLEMME = stoff('klemme', (0.03, 0.20, 0.06), rau=0.5); METALL = stoff('metall', (0.45, 0.46, 0.48), rau=0.3, metall=1.0)
for o in cad:
    n = o.name.lower()
    if n.startswith('t15_'): bpy.data.objects.remove(o); continue   # einzeln daneben liegendes Gehäuse einer anderen Ausführung
    o.data.transform(G); o.matrix_world = Matrix.Identity(4)
    m = BLAU if n.startswith('t04_') else KLEMME if 'tml' in n else METALL if n[:4] in ('t01_', 't02_', 't03_') else SCHWARZ
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_auto_smooth(angle=math.radians(35)); o.select_set(False)
    o.data.materials.clear(); o.data.materials.append(m)
def gp(x, y, z): return G @ Vector((x, y, z))   # Punkt der CAD-Datei (mm) in der Szene
# Leuchtpunkt für den Zustand (im Echtzeit-Bild später die Lampe des Reglers)
walze('lampe', gp(-168, 49, 137.8), 0.004, 0.009, 0.009, L_GRUEN, ecken=20, achse=(0, -1, 0))

# ---------- Leitungen: zwei Solarkabel von der Anschlussdose in die Klemmen des Reglers, zwei dicke Kabel von dort nach vorn (zum Speicher)
dose = welt((0, MHh / 2 - 0.16, -0.03))
KABELLISTE = []   # für die Echtzeit-Ansicht: Mittellinie je Kabel in Flussrichtung (Modul → Regler → Speicher)
klemme = [gp(-93.5 + 15 * i, 0, 157.5) for i in range(4)]   # vier Klemmen nebeneinander, Einführung von unten
for i in range(2):
    ziel_k = klemme[i]
    pk = [dose + Vector((0.03 * i, 0, 0)), dose + Vector((0.06 + 0.03 * i, 0.10, -0.30)), Vector((dose.x + 0.25, dose.y + 0.02, 0.03)), Vector((0.20, -0.30 - 0.05 * i, 0.02)),
          Vector((ziel_k.x - 0.06, ziel_k.y - 0.10, 0.03)), Vector((ziel_k.x, ziel_k.y - 0.01, 0.07)), ziel_k + Vector((0, 0, 0.02))]
    rohr('solarkabel', pk, 0.010, KABEL, seiten=2, teile=10); KABELLISTE.append(('modul', pk, 0.010))
    for t in (2, 3):   # Lichtstücke: Strom fließt vom Modul zum Regler
        a = Vector(pk[t]); b2 = Vector(pk[t + 1]); rohr('licht', [a.lerp(b2, 0.30), a.lerp(b2, 0.42), a.lerp(b2, 0.54)], 0.013, L_GELB, seiten=2, teile=4)
for i in range(2):
    a = klemme[2 + i] + Vector((0, 0, 0.02))
    pk = [a, a + Vector((0, -0.01, -0.07)), Vector((a.x + 0.05, a.y - 0.16, 0.03)), Vector((a.x - 0.05, -0.95, 0.025)), Vector((a.x - 0.25 - 0.06 * i, -1.30, 0.025))]
    rohr('batteriekabel', pk, 0.013, KABEL, seiten=2, teile=10); KABELLISTE.append(('speicher', pk, 0.013))
    aa = Vector(pk[2]); bb = Vector(pk[3]); rohr('licht', [aa.lerp(bb, 0.40), aa.lerp(bb, 0.52), aa.lerp(bb, 0.64)], 0.016, L_GRUEN, seiten=2, teile=4)

# ---------- Licht, Kamera, Ausgabe
def flaeche(name, ort, ziel, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = farbe
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort
    o.rotation_euler = (Vector(ziel) - Vector(ort)).to_track_quat('-Z', 'Y').to_euler()
Z = (0, 0, 0.35)
flaeche('sonne', (-1.6, -2.4, 4.6), (-0.44, 0.22, 0.86), 1.6, 260, (1.0, 0.93, 0.80))
flaeche('haupt', (-2.6, -3.6, 3.4), Z, 3.0, 85)
flaeche('auf', (3.2, -3.0, 1.2), Z, 3.0, 22, (0.85, 0.9, 1.0))
flaeche('kante_l', (-3.0, 2.6, 2.2), Z, 2.5, 95, (0.8, 0.88, 1.0))
flaeche('kante_o', (1.2, 2.4, 3.6), Z, 2.5, 70)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.010, 0.011, 0.013, 1)

kd = bpy.data.cameras.new('kamera'); kd.lens = 70
k = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(k); sc.camera = k
ziel = Vector((0.05, -0.05, 0.62)); r = 5.6; az = math.radians(-74 + DREH); el = math.radians(14 + NEIG)
k.location = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- Umgebung EXPORT_BIN=<pfad ohne Endung>: Modell für die Echtzeit-Ansicht ausgeben statt zu rendern (Format wie bei
# Wärmepumpe, Wallbox und Netz: je Ecke 10 Bytes, Dreiecke ohne Index; eine Gruppe „fest“). Die CAD-Teile des Reglers werden dafür
# vereinfacht: ebene Flächen zusammenfassen, dann je Teil auf ein Ziel reduzieren. Es wird nichts weggeschnitten (geschlossene Körper).
if os.environ.get('EXPORT_BIN'):
    ZIELDATEI = os.environ['EXPORT_BIN']
    STOFFE = ['boden', 'alu', 'zelle', 'rueckseite', 'dunkel', 'stahl', 'wand', 'blau', 'schwarz', 'klemme', 'metall', 'kabel', 'licht_gruen']
    ZIELE = {'t04_': 3600, 't05_': 3200, 't06_': 500, 't07_': 700}
    for o in [o for o in sc.objects if o.type == 'MESH' and o.name[:1] == 't' and o.name[3:4] == '_']:
        if o.name.startswith('t08_'): bpy.data.objects.remove(o); continue   # Stecker hinter der Blende, von außen nicht zu sehen
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.00002); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
        d1 = o.modifiers.new('eben', 'DECIMATE'); d1.decimate_type = 'DISSOLVE'; d1.angle_limit = math.radians(1.5); bpy.ops.object.modifier_apply(modifier='eben')
        t3 = o.modifiers.new('drei', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='drei')
        n = len(o.data.polygons); zl = ZIELE.get(o.name[:4], 160)
        if n > zl:
            d2 = o.modifiers.new('weniger', 'DECIMATE'); d2.ratio = zl / n; bpy.ops.object.modifier_apply(modifier='weniger')
        bpy.ops.object.shade_auto_smooth(angle=math.radians(35)); o.select_set(False)
    deps = bpy.context.evaluated_depsgraph_get(); buf = bytearray(); zahl = {}
    for o in list(sc.objects):
        if o.type not in ('MESH', 'CURVE'): continue
        mats = o.data.materials
        if not len(mats) or o.name.startswith('licht'): continue
        si = STOFFE.index(mats[0].name.split('.')[0])
        oe = o.evaluated_get(deps); me = oe.to_mesh(); me.calc_loop_triangles()
        mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed(); glatt = o.type == 'CURVE'
        for tr in me.loop_triangles:
            for kk in range(3):
                pp = mw @ me.vertices[tr.vertices[kk]].co
                nn = (nm @ Vector(tr.split_normals[kk] if (tr.use_smooth or glatt) else tr.normal)).normalized()
                buf += struct.pack('<3h3bB', *(max(-32767, min(32767, round(v * 1000))) for v in pp), *(max(-127, min(127, round(v * 127))) for v in nn), si)
        nme = o.name.split('.')[0][:14]; zahl[nme] = zahl.get(nme, 0) + len(me.loop_triangles); oe.to_mesh_clear()
    open(ZIELDATEI + '.bin', 'wb').write(bytes(buf))
    rd = lambda v: [round(x, 4) for x in v]
    kabel = []
    for rolle, pk, dick in KABELLISTE:
        li = rohr('linie', pk, 0.0, KABEL, seiten=0, teile=10); bpy.context.view_layer.update()
        lm = li.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        kabel.append({'rolle': rolle, 'dicke': dick, 'punkte': [rd(v.co) for v in lm.vertices]}); bpy.data.objects.remove(li)
    kam = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
    R3 = Mm.to_3x3()
    kopf = {'stoffe': STOFFE,
            'format': {'bytes_je_ecke': 10, 'lage': 'Int16 x3, Millimeter, Versatz 0', 'normale': 'Int8 x3, 127 = 1, Versatz 6', 'stoff': 'Uint8, Versatz 9', 'reihenfolge': ['fest'],
                       'ecken': {'fest': len(buf) // 10}, 'bytes': len(buf)},
            'modul': {'mitte': rd(welt((0, 0, 0.0131))), 'quer': rd(R3 @ Vector((1, 0, 0))), 'hoch': rd(R3 @ Vector((0, 1, 0))), 'normale': rd(R3 @ Vector((0, 0, 1))), 'breite': MB, 'hoehe': MHh},
            'kabel': kabel, 'lampe': {'ort': rd(gp(-168, 49, 137.8)), 'achse': [0, -1, 0], 'radius': 0.009},
            'regler': {'mitte': rd(gp(-71, 0, 60)), 'massstab': S}, 'wand': {'mitte': [WX, round(WY + 0.06, 4), 0.44], 'breite': 0.86, 'hoehe': 0.88, 'tiefe': 0.05},
            'scheibe': {'radius': 1.38, 'oben': 0.0}, 'ziel': rd(ziel), 'kamera': rd(kam), 'brennweite': 70}
    json.dump(kopf, open(ZIELDATEI + '.json', 'w'), ensure_ascii=False, indent=1)
    print('INFO ausgegeben', kopf['format']['ecken'], kopf['format']['bytes'], 'Bytes,', len(kabel), 'Kabel')
    for kk, v in sorted(zahl.items(), key=lambda x: -x[1])[:16]: print('  %6d  %s' % (v, kk))
    if not os.environ.get('BILD_DANACH'): sys.exit(0)

sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN; sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPTIX'
except Exception: pass
sc.cycles.volume_bounces = 2
sc.render.film_transparent = True
sc.render.resolution_x = B; sc.render.resolution_y = H; sc.render.resolution_percentage = 100
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.render.filepath = AUS
bpy.ops.render.render(write_still=True)
print('INFO fertig', AUS)
