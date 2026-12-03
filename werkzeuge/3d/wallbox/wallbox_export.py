# Victron EV Charging Station NS für die Echtzeit-Ansicht: aus der grob umgerechneten CAD-Datei nur die von außen sichtbaren Flächen
# behalten, Dreiecke reduzieren, Wand, Typ-2-Stecker und Kabel dazu, alles als kleine Binärdatei ausgeben.
# Aufruf: blender -b --python wallbox_export.py -- <ns_grob.obj> <ausgabe-ohne-endung>
#   <ns_grob.obj> = Ausgabe von werkzeuge/3d/cad/step_zu_obj.py mit Winkel 22° und Abweichung 0,35 mm (siehe LIESMICH.md)
# Umgebung: RICHT (Richtungen des Sichtbarkeitstests, Vorgabe 160), RINGE (4), ABSTAND (0,012 m); BILD=<datei.png> rendert danach
#           ein Kontrollbild (DREH=<Grad>, NAH=<Abstand m>). Der Sichtbarkeitstest dauert über zehn Minuten; sein Ergebnis wird je
#           Zahl der Richtungen in sicht_<RICHT>.json neben der Ausgabe aufgehoben.
# Format wie beim Modell der Wärmepumpe: je Ecke 10 Bytes (Lage in mm als Int16 ×3, Normale als Int8 ×3 mit 127 = 1, Stoffnummer Uint8).
import bpy, bmesh, sys, math, json, struct, time, os
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

arg = sys.argv[sys.argv.index('--') + 1:]
OBJ, AUS = arg[0], arg[1]
t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.wm.obj_import(filepath=OBJ, forward_axis='Y', up_axis='Z')
alle = [o for o in sc.objects if o.type == 'MESH']
M = Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Scale(0.001, 4)
for o in alle: o.data.transform(M); o.matrix_world = Matrix.Identity(4)
def grenzen(objs):
    mi = np.array([1e9] * 3); ma = np.array([-1e9] * 3)
    for o in objs:
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        mi = np.minimum(mi, co.min(axis=0)); ma = np.maximum(ma, co.max(axis=0))
    return mi, ma
mi, ma = grenzen(alle)
ver = Vector((-(mi[0] + ma[0]) / 2, -(mi[1] + ma[1]) / 2, -mi[2]))
for o in alle: o.data.transform(Matrix.Translation(ver))
GR = Vector((ma - mi).tolist())
teil = lambda s: [o for o in alle if s in o.name.lower()]
smi, sma = grenzen(teil('o_ring_1_5x125')); RM = Vector(((smi[0] + sma[0]) / 2, 0, (smi[2] + sma[2]) / 2)); RR = float(sma[0] - smi[0]) / 2
dmi, dma = grenzen(teil('socket')); VY = float(min(dmi[1], smi[1]))
lmi, lma = grenzen(teil('lightguide'))

STOFFE = ['blau', 'dunkel', 'ring', 'dose', 'gummi', 'stecker', 'kabel', 'wand']
def stoffnr(name):
    n = name.lower()
    if 'front_cover' in n: return 0
    if 'lightguide' in n: return 2
    if 'socket' in n: return 3
    if 'gland' in n or 'o_ring' in n or 'rubber' in n: return 4
    return 1
# sicher innen liegende Teile gleich weglassen (Schrauben, Halter, innere Dichtungen)
WEG = ('ejot', 'bracket', 'clinch_nut')   # Dichtungen bleiben: sie schließen die Fuge zwischen Abdeckung und Unterteil
behalten = [o for o in alle if not any(w in o.name.lower() for w in WEG)]
for o in alle:
    if o not in behalten: bpy.data.objects.remove(o)
print('INFO Teile behalten', len(behalten), 'Dreiecke', sum(len(o.data.polygons) for o in behalten), 'Zeit %.0f s' % (time.time() - t0))

# ---------- Wand (auch als Verdeckung beim Sichtbarkeitstest)
WB, WH, WT = 0.86, 0.82, 0.06
wm = Vector((0.0, GR.y / 2 + WT / 2, GR.z / 2 - 0.02))
bpy.ops.mesh.primitive_cube_add(size=1, location=wm)
wand = bpy.context.object; wand.name = 'wand'; wand.scale = (WB, WT, WH); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bw = wand.modifiers.new('f', 'BEVEL'); bw.width = 0.012; bw.segments = 2; bpy.ops.object.modifier_apply(modifier='f'); wand.select_set(False)

# ---------- Sichtbarkeit: ein Dreieck bleibt, wenn von seiner Mitte oder nahe seinen Ecken aus in einer von vielen Richtungen nichts im Weg ist
ecken = []; drei = []
for o in behalten + [wand]:
    me = o.data; me.calc_loop_triangles(); v0 = len(ecken)
    ecken.extend(v.co.copy() for v in me.vertices); drei.extend((v0 + t.vertices[0], v0 + t.vertices[1], v0 + t.vertices[2]) for t in me.loop_triangles)
baum = BVHTree.FromPolygons(ecken, drei, all_triangles=True)
N = int(os.environ.get('RICHT', '160')); RINGE = int(os.environ.get('RINGE', '4')); richtungen = []
for i in range(N):
    z = 1 - 2 * (i + 0.5) / N; r = math.sqrt(1 - z * z); p = i * math.pi * (3 - math.sqrt(5))
    d = Vector((r * math.cos(p), r * math.sin(p), z))
    if d.y < 0.35: richtungen.append(d)   # von hinten durch die Wand sieht niemand
def frei(p):
    for d in richtungen:
        if baum.ray_cast(p + d * 0.0006, d, 4.0)[0] is None: return True
    return False
# Durchgang 1: sichtbare Dreiecke je Teil (Ergebnis wird je Zahl der Richtungen aufgehoben, der Test dauert Minuten)
ABSTAND = float(os.environ.get('ABSTAND', '0.012'))
MERK = os.path.join(os.path.dirname(os.path.abspath(AUS)), 'sicht_%d.json' % N)   # im Ursprung neben dem Skript; hier neben der Ausgabe
merk = json.load(open(MERK)) if os.path.exists(MERK) else {}
netze = {}; punkte = []
for o in behalten:
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00002)   # Ecken verbinden, damit Nachbarn auffindbar sind
    bm.faces.ensure_lookup_table()
    if o.name in merk and merk[o.name]['n'] == len(bm.faces): sicht = set(merk[o.name]['sicht'])
    else:
        sicht = set()
        for f in bm.faces:
            c = f.calc_center_median(); n = f.normal
            pkt = [c + n * 0.0003] + [c + (v.co - c) * 0.8 + n * 0.0003 for v in f.verts] + [c - n * 0.0003]
            if any(frei(p) for p in pkt): sicht.add(f.index)
        merk[o.name] = {'n': len(bm.faces), 'sicht': sorted(sicht)}
    netze[o.name] = (bm, sicht)
    for i in sicht:
        f = bm.faces[i]; punkte.append(f.calc_center_median()); punkte.extend(v.co.copy() for v in f.verts)
json.dump(merk, open(MERK, 'w'))
print('INFO sichtbar roh', sum(len(x[1]) for x in netze.values()), 'Dreiecke, Zeit %.0f s' % (time.time() - t0))
kd = KDTree(len(punkte))
for i, q in enumerate(punkte): kd.insert(q, i)
kd.balance()
# Durchgang 2: dazu alles Verdeckte, das näher als ABSTAND an etwas Sichtbarem liegt (auch an einem anderen Teil), und einige
# Dreiecksringe. Sonst reißt die Hülle an Stellen auf, die nur aus schmalen Winkeln zu sehen sind (Fuge zwischen Abdeckung und
# Unterteil), man sieht hindurch, und der Rand wird beim Reduzieren zackig.
summe = 0
for o in behalten:
    bm, sicht = netze[o.name]
    bleibt = {bm.faces[i] for i in sicht}
    for f in bm.faces:
        if f in bleibt: continue
        if any(kd.find(q)[2] < ABSTAND for q in [f.calc_center_median()] + [v.co for v in f.verts]): bleibt.add(f)
    rand = set(bleibt)
    for _ in range(RINGE):
        neu = set()
        for f in rand:
            for v in f.verts:
                for g in v.link_faces:
                    if g not in bleibt: neu.add(g)
        bleibt |= neu; rand = neu
    weg = [f for f in bm.faces if f not in bleibt]
    bmesh.ops.delete(bm, geom=weg, context='FACES')
    lose = [v for v in bm.verts if not v.link_faces]; bmesh.ops.delete(bm, geom=lose, context='VERTS')
    bm.to_mesh(o.data); bm.free(); summe += len(o.data.polygons)
print('INFO sichtbar', summe, 'Dreiecke, Zeit %.0f s' % (time.time() - t0))

# ---------- Dreiecke reduzieren (je Teil ein Ziel), weich schattieren
ZIEL = {'front_cover': 7500, 'base_part': 6500, 'electronics_cover': 2600, 'lightguide': 1800, 'socket': 900, 'gland': 220, 'o_ring': 300}
fertig = []
for o in list(behalten):
    n = len(o.data.polygons)
    if n == 0: bpy.data.objects.remove(o); continue
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.00002); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    ziel = next((z for k, z in ZIEL.items() if k in o.name.lower()), 600)
    if n > ziel:
        dz = o.modifiers.new('weniger', 'DECIMATE'); dz.ratio = ziel / n; bpy.ops.object.modifier_apply(modifier='weniger')
    try: bpy.ops.object.shade_auto_smooth(angle=math.radians(38))
    except Exception: bpy.ops.object.shade_smooth()
    o.select_set(False); o['stoff'] = stoffnr(o.name); o['gruppe'] = 'fest'; fertig.append(o)
wand['stoff'] = 7; wand['gruppe'] = 'fest'
bpy.context.view_layer.objects.active = wand; wand.select_set(True); bpy.ops.object.shade_smooth(); wand.select_set(False); fertig.append(wand)

# ---------- Typ-2-Stecker und Kabel (wie im freigegebenen Probebild, mit weniger Dreiecken)
nei = math.radians(10)
ri = Vector((0, -math.cos(nei), -math.sin(nei))); ho = Vector((0, -math.sin(nei), math.cos(nei))); qu = Vector((1, 0, 0))
fuss = Vector((RM.x, VY + 0.004, RM.z))
ST = [(0.000, 0.0370, 0.0370, 0.0), (0.010, 0.0385, 0.0385, 0.0), (0.016, 0.0385, 0.0385, 0.0), (0.022, 0.0330, 0.0340, 0.0), (0.034, 0.0300, 0.0345, 0.001),
      (0.060, 0.0265, 0.0330, 0.002), (0.095, 0.0240, 0.0300, 0.002), (0.128, 0.0225, 0.0270, 0.001), (0.148, 0.0200, 0.0225, 0.0), (0.158, 0.0165, 0.0165, 0.0),
      (0.185, 0.0135, 0.0135, 0.0), (0.212, 0.0105, 0.0105, 0.0)]
NU = 20
bm = bmesh.new(); ringe = []
for (s, rb, rh, auf) in ST:
    ringe.append([bm.verts.new(fuss + ri * s + ho * (auf + rh * math.sin(2 * math.pi * k / NU)) + qu * (rb * math.cos(2 * math.pi * k / NU))) for k in range(NU)])
for a0, b0 in zip(ringe, ringe[1:]):
    for k in range(NU): bm.faces.new((a0[k], a0[(k + 1) % NU], b0[(k + 1) % NU], b0[k]))
bm.faces.new(ringe[0][::-1]); bm.faces.new(ringe[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
me = bpy.data.meshes.new('stecker'); bm.to_mesh(me); bm.free()
so = bpy.data.objects.new('stecker', me); sc.collection.objects.link(so)
su = so.modifiers.new('fein', 'SUBSURF'); su.levels = 1; su.render_levels = 1
bpy.context.view_layer.objects.active = so; so.select_set(True); bpy.ops.object.modifier_apply(modifier='fein'); bpy.ops.object.shade_smooth(); so.select_set(False)
so['stoff'] = 5; so['gruppe'] = 'stecker'; fertig.append(so)
for s, rr in ((0.166, 0.0162), (0.175, 0.0152), (0.184, 0.0142), (0.193, 0.0132), (0.202, 0.0122)):
    bpy.ops.mesh.primitive_torus_add(location=fuss + ri * s, rotation=(math.pi / 2 - nei, 0, 0), major_radius=rr, minor_radius=0.0022, major_segments=20, minor_segments=5)
    rp = bpy.context.object; rp.name = 'rippe'; bpy.ops.object.shade_smooth(); rp.select_set(False); rp['stoff'] = 6; rp['gruppe'] = 'stecker'; fertig.append(rp)
a = fuss + ri * 0.208
pk = [a, a + ri * 0.035, a + Vector((0.0, -0.075, -0.060)), a + Vector((0.004, -0.095, -0.150)), a + Vector((0.012, -0.085, -0.290)), a + Vector((0.030, -0.060, -0.440)),
      a + Vector((0.060, -0.035, -0.590)), a + Vector((0.100, -0.020, -0.740))]
def kurve(name, dick, seiten):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; sp = cu.splines.new('NURBS'); sp.points.add(len(pk) - 1)
    for q, v in zip(sp.points, pk): q.co = (*v, 1)
    sp.use_endpoint_u = True; sp.order_u = 4; cu.resolution_u = 6; cu.bevel_depth = dick; cu.bevel_resolution = seiten
    o = bpy.data.objects.new(name, cu); sc.collection.objects.link(o); return o
ko = kurve('kabel', 0.0078, 2); ko['stoff'] = 6; ko['gruppe'] = 'stecker'; fertig.append(ko)
linie = kurve('kabellinie', 0.0, 0)
deps = bpy.context.evaluated_depsgraph_get()
lm = linie.evaluated_get(deps).to_mesh(); kabelpunkte = [[round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4)] for v in lm.vertices]

# ---------- Ausgabe
gruppen = {'fest': bytearray(), 'stecker': bytearray()}; zahl = {}
for o in fertig:
    oe = o.evaluated_get(deps); me = oe.to_mesh(); me.calc_loop_triangles()
    mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed(); si = int(o['stoff']); buf = gruppen[o['gruppe']]
    for tr in me.loop_triangles:
        for k in range(3):
            pp = mw @ me.vertices[tr.vertices[k]].co; nn = (nm @ Vector(tr.split_normals[k] if tr.use_smooth else tr.normal)).normalized()
            buf += struct.pack('<3h3bB', *(max(-32767, min(32767, round(v * 1000))) for v in pp), *(max(-127, min(127, round(v * 127))) for v in nn), si)
    zahl[o.name] = zahl.get(o.name, 0) + len(me.loop_triangles); oe.to_mesh_clear()
open(AUS + '.bin', 'wb').write(bytes(gruppen['fest']) + bytes(gruppen['stecker']))
ziel = Vector((0.03, 0, GR.z / 2 - 0.13)); r = 2.6; az = math.radians(-68); el = math.radians(8)
kam = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
kopf = {'stoffe': STOFFE,
        'format': {'bytes_je_ecke': 10, 'lage': 'Int16 x3, Millimeter, Versatz 0', 'normale': 'Int8 x3, 127 = 1, Versatz 6', 'stoff': 'Uint8, Versatz 9', 'reihenfolge': ['fest', 'stecker'],
                   'ecken': {k: len(v) // 10 for k, v in gruppen.items()}, 'bytes': sum(len(v) for v in gruppen.values())},
        'ring': {'mitte': [round(RM.x, 4), round(float(lmi[1]), 4), round(RM.z, 4)], 'radius': round(RR, 4), 'achse': [0, -1, 0]},
        'kabel': kabelpunkte, 'wallbox': {'breite': round(GR.x, 4), 'tiefe': round(GR.y, 4), 'hoehe': round(GR.z, 4)},
        'wand': {'mitte': [round(v, 4) for v in wm], 'breite': WB, 'hoehe': WH, 'tiefe': WT},
        'ziel': [round(v, 4) for v in ziel], 'kamera': [round(v, 4) for v in kam], 'brennweite': 85}
json.dump(kopf, open(AUS + '.json', 'w'), ensure_ascii=False, indent=1)
print('INFO fertig nach %.0f s:' % (time.time() - t0), kopf['format']['ecken'], kopf['format']['bytes'], 'Bytes')
for k, v in sorted(zahl.items(), key=lambda x: -x[1])[:14]: print('  %6d  %s' % (v, k))

# ---------- Umgebung BILD=<datei.png>: das verkleinerte Modell zur Kontrolle rendern (DREH=<Grad> schwenkt die Kamera)
if os.environ.get('BILD'):
    FARBE = [(0.0, 0.27, 0.63), (0.014, 0.015, 0.017), (0.0, 0.9, 0.1), (0.03, 0.03, 0.033), (0.008, 0.008, 0.008), (0.02, 0.02, 0.022), (0.012, 0.012, 0.013), (0.028, 0.029, 0.032)]
    stoffe = []
    for i, f in enumerate(FARBE):
        m = bpy.data.materials.new(STOFFE[i]); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*f, 1); b.inputs['Roughness'].default_value = 0.4
        if i == 2: b.inputs['Emission Color'].default_value = (0.0, 1.0, 0.07, 1); b.inputs['Emission Strength'].default_value = 0.95
        if i == 0: b.inputs['Coat Weight'].default_value = 0.5
        stoffe.append(m)
    for o in fertig: o.data.materials.clear(); o.data.materials.append(stoffe[int(o['stoff'])])
    bpy.data.objects.remove(linie)
    def flaeche(name, ort, ziel2, groesse, watt):
        d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt
        o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort
        o.rotation_euler = (Vector(ziel2) - Vector(ort)).to_track_quat('-Z', 'Y').to_euler()
    Z = (0, 0, GR.z / 2)
    flaeche('haupt', (-0.9, -1.6, 0.9), Z, 1.2, 34); flaeche('auf', (1.1, -1.3, 0.3), Z, 1.2, 9); flaeche('kante_l', (-1.1, 0.8, 0.7), Z, 0.8, 30); flaeche('kante_o', (0.3, 0.5, 1.4), Z, 1.0, 24)
    w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.013, 0.015, 1)
    kd = bpy.data.cameras.new('kamera'); kd.lens = 85; k = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(k); sc.camera = k
    dz = math.radians(float(os.environ.get('DREH', '0'))); rr = float(os.environ.get('NAH', '2.6'))
    k.location = ziel + Vector((rr * math.cos(el) * math.cos(az + dz), rr * math.cos(el) * math.sin(az + dz), rr * math.sin(el)))
    k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.refresh_devices()
    for d in pr.devices: d.use = (d.type == 'OPTIX')
    sc.cycles.device = 'GPU'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
    sc.render.film_transparent = True; sc.render.resolution_x = 900; sc.render.resolution_y = 900; sc.cycles.film_transparent_glass = False
    try: sc.view_settings.view_transform = 'Standard'
    except Exception: pass
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = os.environ['BILD']
    bpy.ops.render.render(write_still=True)
