# Probe „Zimmer eingefroren“: Eisblock mit Schneekante und Eiszapfen als Bild mit durchsichtigem Grund, für eine Zelle der Raumzeile.
# Aufruf: blender -b --python eis.py -- <ausgabe.png> [breite] [hoehe] [proben]
import bpy, sys, math, random
from mathutils import Vector

arg = sys.argv[sys.argv.index('--') + 1:]
AUS = arg[0]
B = int(arg[1]) if len(arg) > 1 else 660
H = int(arg[2]) if len(arg) > 2 else 660
PROBEN = int(arg[3]) if len(arg) > 3 else 256
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def eis_stoff():
    m = bpy.data.materials.new('eis'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; aus = nt.nodes['Material Output']
    b.inputs['Base Color'].default_value = (0.62, 0.85, 1.0, 1)
    b.inputs['Transmission Weight'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.08
    b.inputs['IOR'].default_value = 1.31
    # unruhige Oberfläche: feines und grobes Rauschen als Relief
    n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 9.0; n1.inputs['Detail'].default_value = 6.0
    n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 55.0; n2.inputs['Detail'].default_value = 3.0
    mi = nt.nodes.new('ShaderNodeMath'); mi.operation = 'ADD'
    nt.links.new(n1.outputs['Fac'], mi.inputs[0]); nt.links.new(n2.outputs['Fac'], mi.inputs[1])
    bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = 0.4; bu.inputs['Distance'].default_value = 0.025
    nt.links.new(mi.outputs['Value'], bu.inputs['Height']); nt.links.new(bu.outputs['Normal'], b.inputs['Normal'])
    # milchig blaues Inneres
    vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (0.22, 0.58, 1.0, 1); vol.inputs['Density'].default_value = 1.6
    vol.inputs['Anisotropy'].default_value = 0.3
    vol.inputs['Absorption Color'].default_value = (0.10, 0.40, 1.0, 1)
    nt.links.new(vol.outputs['Volume'], aus.inputs['Volume'])
    return m

def schnee_stoff():
    m = bpy.data.materials.new('schnee'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.90, 0.95, 1.0, 1)
    b.inputs['Roughness'].default_value = 0.85
    b.inputs['Subsurface Weight'].default_value = 0.6
    b.inputs['Subsurface Radius'].default_value = (0.05, 0.07, 0.10)
    return m

EIS = eis_stoff(); SCHNEE = schnee_stoff()

def rauh(o, staerke, groesse, stufen=3, einfach=False):
    s = o.modifiers.new('fein', 'SUBSURF'); s.levels = stufen; s.render_levels = stufen
    if einfach: s.subdivision_type = 'SIMPLE'
    t = bpy.data.textures.new('wolken' + o.name, 'CLOUDS'); t.noise_scale = groesse
    d = o.modifiers.new('rauh', 'DISPLACE'); d.texture = t; d.strength = staerke; d.mid_level = 0.5
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth()

# Eisblock: x Breite 1,10, y Tiefe 0,22, z Höhe 0,80
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
block = bpy.context.object; block.name = 'block'; block.scale = (1.10, 0.22, 0.80)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bv = block.modifiers.new('fase', 'BEVEL'); bv.width = 0.09; bv.segments = 5
rauh(block, 0.06, 0.30)
block.data.materials.append(EIS)

# Schneekante oben
bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, 0.415), segments=48, ring_count=24)
sn = bpy.context.object; sn.name = 'schnee'; sn.scale = (0.57, 0.14, 0.075)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
rauh(sn, 0.05, 0.16, 2)
sn.data.materials.append(SCHNEE)

# Eiszapfen an der Unterkante
for i, (x, laenge, dick) in enumerate([(-0.44, 0.12, 0.034), (-0.30, 0.20, 0.048), (-0.14, 0.10, 0.03), (0.02, 0.23, 0.052), (0.17, 0.13, 0.036), (0.30, 0.18, 0.044), (0.43, 0.09, 0.03)]):
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=dick, radius2=0.004, depth=laenge, location=(x, random.uniform(-0.03, 0.03), -0.345 - laenge / 2), rotation=(math.pi, 0, 0))
    z = bpy.context.object; z.name = 'zapfen%d' % i
    rauh(z, 0.014, 0.07, 3, einfach=True)
    z.data.materials.append(EIS)

# Licht: von oben vorn, kräftig von hinten (Eis leuchtet durch), kühle Aufhellung von unten
def flaeche(name, ort, ziel, groesse, watt, farbe=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = farbe
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = ort
    o.rotation_euler = (Vector(ziel) - Vector(ort)).to_track_quat('-Z', 'Y').to_euler()
flaeche('vorn', (-1.2, -2.6, 1.9), (0, 0, 0.2), 2.0, 48, (0.85, 0.94, 1.0))
flaeche('hinten', (0.4, 2.4, 1.2), (0, 0, 0), 2.5, 260, (0.55, 0.8, 1.0))
flaeche('links', (-2.4, 0.8, 0.2), (0, 0, 0), 1.5, 120, (0.5, 0.78, 1.0))
flaeche('rechts', (2.4, 0.8, -0.2), (0, 0, 0), 1.5, 120, (0.5, 0.78, 1.0))
flaeche('unten', (1.0, -1.6, -1.6), (0, 0, -0.2), 2.0, 16, (0.6, 0.8, 1.0))
# blaues Leuchten hinter dem Eis: für die Kamera unsichtbar, durch das Eis hindurch zu sehen
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.9, -0.1), rotation=(math.pi / 2, 0, 0))
hg = bpy.context.object; hg.scale = (3.2, 2.6, 1); hg.visible_camera = False
mh = bpy.data.materials.new('hinterlicht'); mh.use_nodes = True
nt = mh.node_tree; e = nt.nodes.new('ShaderNodeEmission'); gr = nt.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'
ko = nt.nodes.new('ShaderNodeTexCoord'); ma = nt.nodes.new('ShaderNodeMapping'); ma.inputs['Location'].default_value = (-0.5, -0.5, 0); 
ra = nt.nodes.new('ShaderNodeValToRGB'); ra.color_ramp.elements[0].color = (0.005, 0.03, 0.10, 1); ra.color_ramp.elements[1].color = (0.10, 0.50, 1.0, 1)
nt.links.new(ko.outputs['UV'], ma.inputs['Vector']); nt.links.new(ma.outputs['Vector'], gr.inputs['Vector']); nt.links.new(gr.outputs['Fac'], ra.inputs['Fac'])
nt.links.new(ra.outputs['Color'], e.inputs['Color']); e.inputs['Strength'].default_value = 0.38
nt.links.new(e.outputs['Emission'], nt.nodes['Material Output'].inputs['Surface'])
hg.data.materials.append(mh)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.06, 0.13, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0

kd = bpy.data.cameras.new('kamera'); kd.type = 'ORTHO'; kd.ortho_scale = 1.42
k = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(k); sc.camera = k
k.location = (0, -5, -0.13); k.rotation_euler = (math.pi / 2, 0, 0)

sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN; sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPTIX'
except Exception: pass
sc.cycles.max_bounces = 16; sc.cycles.transmission_bounces = 12; sc.cycles.volume_bounces = 4
sc.render.film_transparent = True
sc.cycles.film_transparent_glass = False
sc.render.resolution_x = B; sc.render.resolution_y = H; sc.render.resolution_percentage = 100
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.render.filepath = AUS
bpy.ops.render.render(write_still=True)
print('INFO fertig', AUS)
