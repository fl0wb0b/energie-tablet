# Probe für den WP-Tab: Außengerät der Aquarea L (5 kW, etwa 980 × 996 × 430 mm) als Modell, Vorlauf und Rücklauf als
# leuchtende Rohre zu einem Heizkörper. Durchsichtiger Grund, Cycles/OptiX. Aufruf:
#   blender -b --python szene.py -- <ausgabe.png> [breite] [hoehe] [proben] [w=<Grad Lüfterstellung>] [rohre=aus]
# Umgebung: EXPORT=<datei.js> (+ EXPORT_BIN=<pfad ohne Endung>) gibt das Modell für die Echtzeit-Ansicht aus statt zu rendern;
#           PUNKTE=<datei.json> schreibt die Lage der Rohrenden im Bild; DREH=<Grad> schwenkt die Kamera. Schritte: LIESMICH.md.
import bpy, sys, math
from mathutils import Vector

arg = sys.argv[sys.argv.index('--') + 1:]
AUS = arg[0]
B = int(arg[1]) if len(arg) > 1 else 1600
H = int(arg[2]) if len(arg) > 2 else 700
PROBEN = int(arg[3]) if len(arg) > 3 else 96
WINKEL = float(arg[4][2:]) if len(arg) > 4 and arg[4].startswith('w=') else 0.0  # Stellung des Lüfters in Grad
ROHRE_AUS = len(arg) > 5 and arg[5] == 'rohre=aus'  # Rohre ohne Leuchten (Anlage steht)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def stoff(name, farbe, rau=0.5, metall=0.0, leucht=None, staerke=0.0, klar=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*farbe, 1)
    b.inputs['Roughness'].default_value = rau
    b.inputs['Metallic'].default_value = metall
    if klar:
        b.inputs['Coat Weight'].default_value = klar
    if leucht:
        b.inputs['Emission Color'].default_value = (*leucht, 1)
        b.inputs['Emission Strength'].default_value = staerke
    return m

def kasten(name, mitte, mass, mat, fase=0.0, teile=4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=mitte)
    o = bpy.context.object; o.name = name; o.scale = mass
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if fase:
        md = o.modifiers.new('fase', 'BEVEL'); md.width = fase; md.segments = teile
        bpy.ops.object.shade_smooth()
        try: o.data.use_auto_smooth = True
        except Exception: pass
    o.data.materials.append(mat)
    return o

def rohr(name, punkte, radius, mat):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'
    s = c.splines.new('POLY'); s.points.add(len(punkte) - 1)
    for p, q in zip(s.points, punkte): p.co = (*q, 1)
    c.bevel_depth = radius; c.bevel_resolution = 8
    o = bpy.data.objects.new(name, c); sc.collection.objects.link(o)
    o.data.materials.append(mat)
    return o

ANTHRAZIT = stoff('anthrazit', (0.075, 0.08, 0.088), rau=0.42, metall=0.35, klar=0.25)
SCHWARZ = stoff('schwarz', (0.012, 0.012, 0.013), rau=0.6)
INNEN = stoff('innen', (0.004, 0.004, 0.004), rau=0.9)
FLUEGEL = stoff('fluegel', (0.17, 0.175, 0.185), rau=0.4, metall=0.1)
SILBER = stoff('silber', (0.6, 0.6, 0.62), rau=0.3, metall=1.0)
WEISS = stoff('weiss', (0.62, 0.62, 0.63), rau=0.5, klar=0.2)
VORLAUF = stoff('vorlauf', (1.0, 0.35, 0.05), rau=0.35, leucht=(1.0, 0.33, 0.03), staerke=0.95)
RUECKLAUF = stoff('ruecklauf', (0.12, 0.38, 1.0), rau=0.35, leucht=(0.04, 0.24, 1.0), staerke=1.05)

if ROHRE_AUS:
    VORLAUF = stoff('vorlauf_aus', (0.10, 0.085, 0.075), rau=0.4, metall=0.6)
    RUECKLAUF = stoff('ruecklauf_aus', (0.075, 0.085, 0.10), rau=0.4, metall=0.6)

# ---------- Außengerät: x Breite, y Tiefe (Front bei y = -T/2), z Höhe
BR, T, HO = 0.98, 0.43, 0.996
SOCKEL = 0.05
geh = kasten('gehaeuse', (0, 0, SOCKEL + HO / 2), (BR, T, HO), ANTHRAZIT, fase=0.022)
kasten('sockel', (0, 0, SOCKEL / 2), (BR - 0.05, T - 0.05, SOCKEL), SCHWARZ)
for x in (-0.33, 0.33):
    kasten('fuss', (x, 0, 0.012), (0.09, T + 0.06, 0.024), SCHWARZ, fase=0.006, teile=2)

# Gitterfeld links (zwei Drittel der Front): Vertiefung mit Lüfter, davor feine waagrechte Lamellen
GX0, GX1 = -BR / 2 + 0.035, 0.155
GZ0, GZ1 = SOCKEL + 0.045, SOCKEL + HO - 0.06
gm = ((GX0 + GX1) / 2, -T / 2, (GZ0 + GZ1) / 2)
gb, gh = GX1 - GX0, GZ1 - GZ0
schnitt = kasten('schnitt', (gm[0], -T / 2 + 0.02, gm[2]), (gb, 0.12, gh), INNEN)
bo = geh.modifiers.new('aus', 'BOOLEAN'); bo.object = schnitt; bo.operation = 'DIFFERENCE'
geh.modifiers.move(len(geh.modifiers) - 1, 0)
bpy.context.view_layer.objects.active = geh
bpy.ops.object.modifier_apply(modifier='aus')
bpy.data.objects.remove(schnitt)
kasten('rueckwand', (gm[0], -T / 2 + 0.076, gm[2]), (gb, 0.004, gh), INNEN)
# Lüfter: Ring und drei Flügel
FR = min(gb, gh) / 2 - 0.03
bpy.ops.mesh.primitive_torus_add(location=(gm[0], -T / 2 + 0.06, gm[2]), rotation=(math.pi / 2, 0, 0), major_radius=FR, minor_radius=0.012)
bpy.context.object.data.materials.append(FLUEGEL); bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.05, location=(gm[0], -T / 2 + 0.055, gm[2]), rotation=(math.pi / 2, 0, 0))
bpy.context.object.name = 'nabe'; bpy.context.object.data.materials.append(FLUEGEL); bpy.ops.object.shade_smooth()
for i in range(3):
    w = math.radians(25 + WINKEL + i * 120)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(gm[0] + math.cos(w) * FR * 0.52, -T / 2 + 0.055, gm[2] + math.sin(w) * FR * 0.52))
    f = bpy.context.object; f.name = 'fluegel%d' % i; f.scale = (FR * 0.46, 0.012, FR * 0.27)
    f.rotation_euler = (math.radians(-14), -w - math.radians(28), 0)  # Flügel für Drehung im Uhrzeigersinn (von vorn gesehen)
    f.data.materials.append(FLUEGEL); bpy.ops.object.shade_smooth()
# Lamellen
N = 26
for i in range(N):
    z = GZ0 + (i + 0.5) * gh / N
    l = kasten('lamelle', (gm[0], -T / 2 + 0.006, z), (gb, 0.02, gh / N * 0.40), ANTHRAZIT)
    l.rotation_euler = (math.radians(-22), 0, 0)
# senkrechte Stege im Gitter
for x in (GX0 + gb / 3, GX0 + 2 * gb / 3):
    kasten('steg', (x, -T / 2 + 0.004, gm[2]), (0.012, 0.02, gh), ANTHRAZIT)
# Fuge zur rechten Blende und kleines Schild
kasten('fuge', (GX1 + 0.022, -T / 2 - 0.0005, SOCKEL + HO / 2), (0.004, 0.004, HO - 0.05), SCHWARZ)
kasten('schild', (BR / 2 - 0.13, -T / 2 - 0.001, SOCKEL + HO - 0.075), (0.12, 0.003, 0.016), SILBER)
# Wärmetauscher an Rückseite und linker Seite: dunkle Fläche, feine senkrechte Lamellen, davor ein Schutzgitter aus Stäben
TZ0, TZ1 = SOCKEL + 0.06, SOCKEL + HO - 0.06
kasten('tauscher_h', (-0.02, T / 2 + 0.002, (TZ0 + TZ1) / 2), (BR - 0.14, 0.004, TZ1 - TZ0), SCHWARZ)
for i in range(64):
    kasten('tlamelle', (-0.02 - (BR - 0.16) / 2 + i * (BR - 0.16) / 63, T / 2 + 0.008, (TZ0 + TZ1) / 2), (0.004, 0.012, TZ1 - TZ0 - 0.01), SILBER)
for i in range(9):
    kasten('tstab', (-0.02, T / 2 + 0.018, TZ0 + 0.04 + i * (TZ1 - TZ0 - 0.08) / 8), (BR - 0.14, 0.006, 0.008), SCHWARZ)
kasten('tauscher_l', (-BR / 2 - 0.002, 0.01, (TZ0 + TZ1) / 2), (0.004, T - 0.12, TZ1 - TZ0), SCHWARZ)
for i in range(24):
    kasten('tlamelle', (-BR / 2 - 0.008, 0.01 - (T - 0.14) / 2 + i * (T - 0.14) / 23, (TZ0 + TZ1) / 2), (0.012, 0.004, TZ1 - TZ0 - 0.01), SILBER)
for i in range(9):
    kasten('tstab', (-BR / 2 - 0.018, 0.01, TZ0 + 0.04 + i * (TZ1 - TZ0 - 0.08) / 8), (0.006, T - 0.12, 0.008), SCHWARZ)

# ---------- Rohre: aus der rechten Seite zum Heizkörper
RX = BR / 2
ZV, ZR = 0.78, 0.30
HKX = 3.05  # Mitte des Heizkörpers
rohr('vorlauf', [(RX - 0.02, 0.0, ZV), (HKX - 0.42, 0.0, ZV)], 0.024, VORLAUF)
rohr('ruecklauf', [(HKX - 0.42, 0.0, ZR), (RX - 0.02, 0.0, ZR)], 0.024, RUECKLAUF)
for z in (ZV, ZR):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.034, depth=0.03, location=(HKX - 0.445, 0, z), rotation=(0, math.pi / 2, 0))
    bpy.context.object.data.materials.append(SILBER); bpy.ops.object.shade_smooth()
for z in (ZV, ZR):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.034, depth=0.03, location=(RX + 0.012, 0, z), rotation=(0, math.pi / 2, 0))
    bpy.context.object.data.materials.append(SILBER); bpy.ops.object.shade_smooth()

# ---------- Heizkörper (Plattenheizkörper mit Rippen)
HB, HH, HT = 0.86, 0.70, 0.07
hz = 0.18 + HH / 2
kasten('hk', (HKX, 0, hz), (HB, HT, HH), WEISS, fase=0.012)
for i in range(13):
    x = HKX - HB / 2 + 0.05 + i * (HB - 0.10) / 12
    kasten('rippe', (x, -HT / 2 - 0.004, hz), (0.02, 0.012, HH - 0.08), WEISS, fase=0.005, teile=2)
for x in (HKX - 0.30, HKX + 0.30):
    kasten('hkfuss', (x, 0, 0.10), (0.03, 0.05, 0.20), WEISS)

# ---------- Umgebung EXPORT=<datei.js>: Modell für Echtzeit-3D ausgeben (Dreiecke mit Lage, Normale, Stoffnummer) und beenden
import os
if os.environ.get('EXPORT'):
    import struct, base64, json as _json
    deps = bpy.context.evaluated_depsgraph_get()
    STOFFE = ['anthrazit', 'schwarz', 'innen', 'fluegel', 'silber', 'weiss', 'vorlauf', 'ruecklauf']
    teile = {'fest': [], 'luefter': []}
    for o in sc.objects:
        if o.type not in ('MESH', 'CURVE'): continue
        oe = o.evaluated_get(deps); me = oe.to_mesh()
        me.calc_loop_triangles()
        mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed()
        ziel = teile['luefter'] if o.name.startswith(('fluegel', 'nabe')) else teile['fest']
        for tr in me.loop_triangles:
            name = me.materials[tr.material_index].name if len(me.materials) else 'anthrazit'
            si = STOFFE.index(name) if name in STOFFE else 0
            for k in range(3):
                pp = mw @ me.vertices[tr.vertices[k]].co
                nn = (nm @ Vector(tr.split_normals[k] if tr.use_smooth else tr.normal)).normalized()
                ziel.extend((pp.x, pp.y, pp.z, nn.x, nn.y, nn.z, float(si)))
        oe.to_mesh_clear()
    b64 = lambda l: base64.b64encode(struct.pack('<%df' % len(l), *l)).decode()
    kopf = {'stoffe': STOFFE, 'achse': [gm[0], -T / 2 + 0.055, gm[2]], 'dreiecke': {k: len(v) // 21 for k, v in teile.items()},
            'anker': {'vor_von': [RX, 0, ZV], 'vor_bis': [HKX - 0.42, 0, ZV], 'rue_von': [RX, 0, ZR], 'rue_bis': [HKX - 0.42, 0, ZR], 'geraet': [0, 0, 0], 'hk': [HKX, 0, 0]},
            'ziel': [1.50, 0, 0.52], 'kamera': [2.2, -8.6, 1.9], 'brennweite': 70}
    open(os.environ['EXPORT'], 'w').write('const MODELL = ' + _json.dumps(kopf) + ';\nMODELL.fest = "' + b64(teile['fest']) + '";\nMODELL.luefter = "' + b64(teile['luefter']) + '";\n')
    if os.environ.get('EXPORT_BIN'):
        def klein(l):
            aus = bytearray()
            for i in range(0, len(l), 7):
                aus += struct.pack('<3h3bB', *(max(-32767, min(32767, round(v * 1000))) for v in l[i:i + 3]), *(max(-127, min(127, round(v * 127))) for v in l[i + 3:i + 6]), int(l[i + 6]))
            return bytes(aus)
        bf, bl = klein(teile['fest']), klein(teile['luefter'])
        open(os.environ['EXPORT_BIN'] + '.bin', 'wb').write(bf + bl)
        kopf2 = dict(kopf); kopf2['format'] = {'bytes_je_ecke': 10, 'lage': 'Int16 x3, Millimeter, Versatz 0', 'normale': 'Int8 x3, 127 = 1, Versatz 6', 'stoff': 'Uint8, Versatz 9', 'reihenfolge': ['fest', 'luefter'],
                           'ecken': {'fest': len(bf) // 10, 'luefter': len(bl) // 10}, 'bytes': len(bf) + len(bl)}
        _json.dump(kopf2, open(os.environ['EXPORT_BIN'] + '.json', 'w'), ensure_ascii=False, indent=1)
    print('INFO export', kopf['dreiecke'])
    raise SystemExit

# ---------- Boden nur als Schattenfänger
bpy.ops.mesh.primitive_plane_add(size=30, location=(1.5, 0, 0))
bd = bpy.context.object; bd.is_shadow_catcher = True

# ---------- Licht: weiches Hauptlicht von vorn links, Kanten von hinten oben, damit das dunkle Gerät auf Schwarz lesbar bleibt
def flaeche(name, ort, ziel, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = farbe
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort
    o.rotation_euler = (Vector(ziel) - Vector(ort)).to_track_quat('-Z', 'Y').to_euler()
    return o
flaeche('haupt', (-1.6, -4.2, 2.6), (0.6, 0, 0.5), 3.5, 95)
flaeche('auf', (3.8, -3.6, 1.6), (1.8, 0, 0.5), 3.0, 34)
flaeche('kante_l', (-2.6, 2.4, 2.4), (0, 0, 0.6), 2.0, 260)
flaeche('kante_o', (1.2, 1.6, 3.6), (1.2, 0, 0.5), 3.0, 170)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.013, 0.015, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0

# ---------- Kamera: leicht von vorn rechts oben, lange Brennweite
kd = bpy.data.cameras.new('kamera'); kd.lens = 70
k = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(k); sc.camera = k
k.location = (2.2, -8.6, 1.9)
k.rotation_euler = (Vector((1.50, 0, 0.52)) - k.location).to_track_quat('-Z', 'Y').to_euler()
# Umgebung DREH=<Grad>: Kamera um die senkrechte Achse durch die Bildmitte schwenken (für die drehbare Ansicht)
import os, json
DREH = float(os.environ.get('DREH', '0'))
if DREH:
    ziel = Vector((1.50, 0, 0.52)); v = Vector(k.location) - ziel; wa = math.radians(DREH)
    k.location = ziel + Vector((v.x * math.cos(wa) - v.y * math.sin(wa), v.x * math.sin(wa) + v.y * math.cos(wa), v.z))
    k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()

if len(arg) > 4 and arg[4] == 'nah':
    kd.lens = 200
    k.rotation_euler = (Vector((0.0, 0, 0.55)) - k.location).to_track_quat('-Z', 'Y').to_euler()
    lam = [o for o in bpy.data.objects if o.name.startswith('lamelle')]
    print('INFO Lamellen', len(lam), [round(o.location.z, 3) for o in lam][:6], [tuple(round(x, 3) for x in o.dimensions) for o in lam][:2])
sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN; sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPTIX'
except Exception: pass
sc.render.film_transparent = True
sc.render.resolution_x = B; sc.render.resolution_y = H; sc.render.resolution_percentage = 100
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.render.filepath = AUS
# Umgebung PUNKTE=<Datei>: Lage der Ankerpunkte im Bild (Pixel) für die Zahlen an den Rohren
if os.environ.get('PUNKTE'):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    def bildpunkt(x, y, z):
        c = world_to_camera_view(sc, k, Vector((x, y, z))); return [round(c.x * B, 1), round((1 - c.y) * H, 1)]
    json.dump({'vor_von': bildpunkt(RX, 0, ZV), 'vor_bis': bildpunkt(HKX - 0.42, 0, ZV), 'rue_von': bildpunkt(RX, 0, ZR), 'rue_bis': bildpunkt(HKX - 0.42, 0, ZR),
               'geraet_unten': bildpunkt(-BR / 2, -T / 2, 0), 'hk_unten': bildpunkt(HKX, 0, 0)}, open(os.environ['PUNKTE'], 'w'))
bpy.ops.render.render(write_still=True)
print('INFO fertig', AUS)
