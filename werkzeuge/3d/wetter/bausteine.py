# Bausteine für die Ansicht „Wetter“ der Tablet-Anzeige: je Lauf ein Wolkenhaufen oder die Mondsichel als Bild mit Alpha.
# Aufruf: TEIL=wolke0|…|wolke5|mond blender -b --python bausteine.py -- <ausgabe.png> [breite] [hoehe] [proben]
#   (ausgeliefert: Wolken 512 × 384, Mond 256 × 256; Umwandlung nach WebP siehe LIESMICH.md)
# Die Kopfzeilen der Probe-Szene, aus der diese Datei entstand, nannten WETTER, WIND, DREH, NEIG, ROTOR: für die Bausteine ohne Wirkung.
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


VBLAU = stoff('blau', (0.008, 0.33, 0.68), rau=0.36, klar=0.5)
PLAST = stoff('kunststoff', (0.035, 0.036, 0.040), rau=0.55)
SCHILD = stoff('schild', (0.008, 0.008, 0.010), rau=0.2, klar=0.6)
KABEL = stoff('kabel', (0.012, 0.012, 0.013), rau=0.45)
WANDH = stoff('hauswand', (0.30, 0.31, 0.32), rau=0.7)
DACH = stoff('dach', (0.020, 0.021, 0.024), rau=0.55)
SOCKEL = stoff('sockel', (0.06, 0.062, 0.066), rau=0.7)
L_WARM = stoff('fenster', (0.02, 0.02, 0.02), leucht=(1.0, 0.58, 0.20), staerke=1.6)
L_NIMMT = stoff('licht_orange', (0.02, 0.02, 0.02), leucht=ORANGE, staerke=1.7)


import random
WETTER = os.environ.get('WETTER', 'bedeckt'); WIND = float(os.environ.get('WIND', '4'))
random.seed(5)
def wolke(mitte, groesse, dichte, farbe=(0.85, 0.87, 0.9), flach=0.45, seed=0.0):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=1, location=mitte, subdivisions=3); o = bpy.context.object; o.scale = (groesse, groesse * 0.8, groesse * flach)
    m = bpy.data.materials.new('wolke'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    aus_ = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (*farbe, 1); vol.inputs['Anisotropy'].default_value = 0.3
    tk = nt.nodes.new('ShaderNodeTexCoord'); ab = nt.nodes.new('ShaderNodeVectorMath'); ab.operation = 'LENGTH'
    rauschen = nt.nodes.new('ShaderNodeTexNoise')
    try: rauschen.noise_dimensions = '4D'
    except Exception: pass
    rauschen.inputs['Scale'].default_value = 2.2; rauschen.inputs['Detail'].default_value = 6
    if 'W' in rauschen.inputs: rauschen.inputs['W'].default_value = seed
    f2 = nt.nodes.new('ShaderNodeMath'); f2.operation = 'SUBTRACT'; f2.inputs[0].default_value = 1.0
    f3 = nt.nodes.new('ShaderNodeMath'); f3.operation = 'ADD'
    f4 = nt.nodes.new('ShaderNodeMath'); f4.operation = 'SUBTRACT'; f4.inputs[1].default_value = 0.55; f4.use_clamp = True
    f5 = nt.nodes.new('ShaderNodeMath'); f5.operation = 'MULTIPLY'; f5.inputs[1].default_value = dichte
    nt.links.new(tk.outputs['Object'], ab.inputs[0]); nt.links.new(ab.outputs['Value'], f2.inputs[1])
    nt.links.new(tk.outputs['Object'], rauschen.inputs['Vector'])
    nt.links.new(f2.outputs[0], f3.inputs[0]); nt.links.new(rauschen.outputs['Fac'], f3.inputs[1])
    nt.links.new(f3.outputs[0], f4.inputs[0]); nt.links.new(f4.outputs[0], f5.inputs[0]); nt.links.new(f5.outputs[0], vol.inputs['Density'])
    nt.links.new(vol.outputs['Volume'], aus_.inputs['Volume']); o.data.materials.append(m); o.select_set(False); return o


# ---------- Bausteine für die Echtzeit-Ansicht: einzelne Wolkenhaufen (weiß, Licht von links oben vorn, Gegenlicht von hinten) und
# eine Mondsichel, je als Bild mit Alpha. Die Seite färbt die Wolken je Wetterlage (hell bis gewittergrau) und bewegt sie.
TEIL = os.environ.get('TEIL', 'wolke0')
M0 = Vector((0, 0, 0))
if TEIL.startswith('wolke'):
    random.seed(int(TEIL[5:]) * 7 + 3)
    n = 6 + int(TEIL[5:]) % 4; breite = 1.4
    for i in range(n):
        dx = (random.random() - 0.5) * breite; dz = (random.random() - 0.35) * breite * 0.2; dy = (random.random() - 0.5) * 0.3
        g = breite * (0.17 + 0.1 * random.random()) * (1.3 - abs(dx) / breite)
        wolke(M0 + Vector((dx, dy, dz)), g, 12, (0.97, 0.97, 0.98), flach=0.78, seed=int(TEIL[5:]) * 10 + i * 1.3)
else:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.45, location=(0, 0, 0), segments=96, ring_count=48); o = bpy.context.object
    fertig(o, stoff('mond', (0.9, 0.88, 0.8), rau=0.9, leucht=(0.78, 0.8, 0.9), staerke=0.8), 60)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.43, location=(0.2, -0.25, 0.12), segments=96, ring_count=48); d = bpy.context.object
    b_ = o.modifiers.new('sichel', 'BOOLEAN'); b_.object = d; b_.operation = 'DIFFERENCE'; b_.solver = 'EXACT'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='sichel'); bpy.data.objects.remove(d)
def flaeche(name, ort, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = farbe
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort
    o.rotation_euler = (M0 - Vector(ort)).to_track_quat('-Z', 'Y').to_euler()
flaeche('haupt', (-1.5, -3.0, 2.5), 4, 170, (1, 0.98, 0.95)); flaeche('kante', (1.0, 3.0, 1.5), 3, 330, (0.9, 0.93, 1.0)); flaeche('unten', (0.0, -2.5, -1.5), 3, 45)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.022, 0.026, 1)
kd = bpy.data.cameras.new('k'); kd.type = 'ORTHO'; kd.ortho_scale = 1.9 if TEIL.startswith('wolke') else 1.0
k = bpy.data.objects.new('k', kd); sc.collection.objects.link(k); sc.camera = k; k.location = (0, -5, 0.05); k.rotation_euler = (math.pi / 2, 0, 0)
sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN; sc.cycles.use_denoising = True; sc.cycles.volume_bounces = 3
sc.render.film_transparent = True; sc.render.resolution_x = B; sc.render.resolution_y = H
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = AUS
bpy.ops.render.render(write_still=True)
print('INFO fertig', AUS)
