# Probe für die Ansicht „Speicher“ der Tablet-Anzeige: Batterieblock (ANZ=<Zahl>, Vorgabe 1 – ausgeliefert ist ein Modul) mit
# Ladestandsanzeige. Umgebung SOC=<0–100>.
# Aufruf: blender -b --python szene.py -- <ausgabe.png> [breite] [hoehe] [proben]
# Umgebung: DREH=<Grad> schwenkt die Kamera, NEIG=<Grad> hebt sie, ROTOR=<Grad> stellt den Rotor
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


SOC = float(os.environ.get('SOC', '62'))
GEH = stoff('gehaeuse', (0.045, 0.047, 0.052), rau=0.42, klar=0.35)
FRONT = stoff('front', (0.014, 0.015, 0.017), rau=0.25, klar=0.6)
KABEL = stoff('kabel', (0.012, 0.012, 0.013), rau=0.45)
ROT = stoff('rot', (0.55, 0.02, 0.02), rau=0.4, klar=0.3)
SCHW = stoff('schwarz', (0.01, 0.01, 0.011), rau=0.4, klar=0.3)
AUS_ = stoff('segment_aus', (0.020, 0.022, 0.024), rau=0.3)
L_SOC = stoff('licht_soc', (0.02, 0.02, 0.02), leucht=GRUEN, staerke=1.5)
L_FLUSS = stoff('licht_fluss', (0.02, 0.02, 0.02), leucht=GRUEN, staerke=1.6)

RS = 1.0 if int(os.environ.get('ANZ', '1')) == 1 else 1.38
walze('scheibe', (0, 0, -0.03), 0.03, RS - 0.02, RS, BODEN, ecken=128, fase=0.006)

# ---------- drei Batterieblöcke nebeneinander (zusammen der Speicher), jeder mit Ladestandsanzeige aus zehn Segmenten
BB, BT, BH = 0.50, 0.26, 0.92; ABST = 0.60; N_SEG = 10; ANZ = int(os.environ.get('ANZ', '1'))   # der Nutzer will ein Modul
kasten('sockelleiste', (0, 0.10, 0.02), ((ANZ - 1) * ABST + BB + 0.15, BT + 0.06, 0.04), DUNKEL, fase=0.006)
for i in range(ANZ):
    x = (i - (ANZ - 1) / 2) * ABST; y = 0.10
    kasten('block', (x, y, 0.04 + BH / 2), (BB, BT, BH), GEH, fase=0.035, teile=5)
    kasten('frontplatte', (x, y - BT / 2 - 0.003, 0.04 + BH / 2), (BB - 0.09, 0.008, BH - 0.10), FRONT, fase=0.02, teile=4)
    # Ladestand: Segmente von unten, leuchtend bis zum Stand (das oberste angefangene Segment anteilig)
    sh = (BH - 0.30) / N_SEG
    for k in range(N_SEG):
        z = 0.04 + 0.13 + k * sh + sh / 2; voll = min(1.0, max(0.0, SOC / 100 * N_SEG - k))
        kasten('segment', (x - 0.02, y - BT / 2 - 0.008, z), (BB - 0.26, 0.004, sh - 0.012), AUS_)
        if voll > 0: kasten('segment_an', (x - 0.02 - (BB - 0.26) * (1 - voll) / 2, y - BT / 2 - 0.0095, z), ((BB - 0.26) * voll, 0.004, sh - 0.012), L_SOC)
    # schmale Anzeige und Schalter rechts in der Front
    kasten('anzeige', (x + BB / 2 - 0.085, y - BT / 2 - 0.008, 0.04 + BH - 0.16), (0.06, 0.004, 0.09), SCHW)
    walze('lampe', (x + BB / 2 - 0.085, y - BT / 2 - 0.008, 0.04 + BH - 0.25), 0.004, 0.009, 0.009, L_SOC, ecken=20, achse=(0, -1, 0))
    kasten('schalter', (x + BB / 2 - 0.085, y - BT / 2 - 0.010, 0.04 + 0.20), (0.05, 0.010, 0.08), DUNKEL, fase=0.004)
    # Griffe an den Seiten oben
    for sx in (-1, 1): kasten('griff', (x + sx * (BB / 2 + 0.004), y, 0.04 + BH - 0.14), (0.012, 0.12, 0.03), SCHW, fase=0.005)
    # Pole oben: rot und schwarz, mit Kabelschuh
    for sx, m in ((-0.10, ROT), (0.10, SCHW)):
        walze('pol', (x + sx, y, 0.04 + BH), 0.035, 0.028, 0.026, m, ecken=24)
# Je Pol ein eigenes durchgehendes Kabel: senkrecht aus dem Pol, im Bogen nach hinten rechts, hinter der rechten Seite hinunter und
# vorn aus dem Bild (zu den Wechselrichtern). Am Pol eine kurze farbige Tülle (rot = Plus, schwarz = Minus).
KABELLISTE = []
for k_, (sx, m) in enumerate(((-0.10, ROT), (0.10, SCHW))):
    zp = 0.04 + BH + 0.035; px_ = sx; aus = BB / 2 + 0.07 + 0.05 * k_
    walze('tuelle', (px_, 0.10, zp - 0.004), 0.05, 0.017, 0.015, m, ecken=20)
    pk = [Vector((px_, 0.10, zp + 0.03)), Vector((px_, 0.10, zp + 0.11)), Vector((px_ + 0.10, 0.20, zp + 0.15)), Vector((aus - 0.04, 0.24, zp + 0.10)), Vector((aus, 0.22, zp - 0.10)),
          Vector((aus, 0.16, 0.30)), Vector((aus, 0.02, 0.03)), Vector((aus - 0.05, -0.30, 0.022)), Vector((aus - 0.28, -0.62, 0.022)), Vector((aus - 0.50 - 0.04 * k_, -(RS - 0.06), 0.022))]
    rohr('polkabel', pk, 0.013, KABEL, seiten=3, teile=16); KABELLISTE.append(('minus' if k_ else 'plus', pk, 0.013))
    aa = Vector(pk[7]); bb = Vector(pk[8])
    for t0 in (0.10, 0.58): rohr('licht', [aa.lerp(bb, t0), aa.lerp(bb, t0 + 0.10), aa.lerp(bb, t0 + 0.20)], 0.016, L_FLUSS, seiten=2, teile=4)

# ---------- Licht, Kamera, Ausgabe
def flaeche(name, ort, ziel, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = farbe
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort
    o.rotation_euler = (Vector(ziel) - Vector(ort)).to_track_quat('-Z', 'Y').to_euler()
Z = (0, 0, 0.35)
flaeche('haupt', (-2.6, -3.6, 3.4), Z, 3.0, 85)
flaeche('auf', (3.2, -3.0, 1.2), Z, 3.0, 22, (0.85, 0.9, 1.0))
flaeche('kante_l', (-3.0, 2.6, 2.2), Z, 2.5, 95, (0.8, 0.88, 1.0))
flaeche('kante_o', (1.2, 2.4, 3.6), Z, 2.5, 70)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.010, 0.011, 0.013, 1)

kd = bpy.data.cameras.new('kamera'); kd.lens = 70
k = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(k); sc.camera = k
ziel = Vector((0.08, -0.10, 0.50)); r = 4.3 if ANZ == 1 else 5.6; az = math.radians(-70 + DREH); el = math.radians(14 + NEIG)
k.location = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- Umgebung EXPORT_BIN=<pfad ohne Endung>: Modell für die Echtzeit-Ansicht (Format wie bei den anderen 3D-Ansichten, eine
# Gruppe „fest“). Die leuchtenden Teile der Segmente und die Lichtstücke zeichnet die Seite selbst (Ladestand, Fluss).
if os.environ.get('EXPORT_BIN'):
    ZIELDATEI = os.environ['EXPORT_BIN']
    STOFFE = ['boden', 'dunkel', 'gehaeuse', 'front', 'segment_aus', 'schwarz', 'rot', 'kabel', 'licht_soc']
    deps = bpy.context.evaluated_depsgraph_get(); buf = bytearray(); zahl = {}
    for o in list(sc.objects):
        if o.type not in ('MESH', 'CURVE') or o.name.startswith('licht') or o.name.startswith('segment_an'): continue
        mats = o.data.materials
        if not len(mats): continue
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
    rd = lambda v: [round(x_, 4) for x_ in v]
    kabel = []
    for rolle, pk, dick in KABELLISTE:
        li = rohr('linie', pk, 0.0, KABEL, seiten=0, teile=16); bpy.context.view_layer.update()
        lm = li.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        kabel.append({'rolle': rolle, 'dicke': dick, 'punkte': [rd(v.co) for v in lm.vertices]}); bpy.data.objects.remove(li)
    kam = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
    sh_ = (BH - 0.30) / N_SEG
    kopf = {'stoffe': STOFFE,
            'format': {'bytes_je_ecke': 10, 'lage': 'Int16 x3, Millimeter, Versatz 0', 'normale': 'Int8 x3, 127 = 1, Versatz 6', 'stoff': 'Uint8, Versatz 9', 'reihenfolge': ['fest'],
                       'ecken': {'fest': len(buf) // 10}, 'bytes': len(buf)},
            'segmente': {'anzahl': N_SEG, 'unten': round(0.04 + 0.13, 4), 'schritt': round(sh_, 4), 'hoehe': round(sh_ - 0.012, 4), 'mitte_x': -0.02, 'breite': round(BB - 0.26, 4), 'ebene_y': round(0.10 - BT / 2 - 0.008, 4)},
            'block': {'mitte': [0.0, 0.10, round(0.04 + BH / 2, 4)], 'breite': BB, 'tiefe': BT, 'hoehe': BH},
            'lampe': {'ort': [round(BB / 2 - 0.085, 4), round(0.10 - BT / 2 - 0.008, 4), round(0.04 + BH - 0.25, 4)], 'radius': 0.009},
            'kabel': kabel, 'scheibe': {'radius': RS, 'oben': 0.0}, 'ziel': rd(ziel), 'kamera': rd(kam), 'brennweite': 70}
    json.dump(kopf, open(ZIELDATEI + '.json', 'w'), ensure_ascii=False, indent=1)
    print('INFO ausgegeben', kopf['format']['ecken'], kopf['format']['bytes'], 'Bytes,', len(kabel), 'Kabel')
    for kk, v in sorted(zahl.items(), key=lambda x_: -x_[1])[:12]: print('  %6d  %s' % (v, kk))
    sys.exit(0)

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
