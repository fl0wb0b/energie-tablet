# CAD-Netz (OBJ aus step_zu_obj.py, je Bauteil ein Objekt) zur Ansicht rendern. Aufruf: blender -b --python schau.py -- <obj> <bild.png> [DREH] [NEIG]
# Die Drehung M und die Stoffe nach Teilenamen sind für den Laderegler (MPPT) eingestellt; für ein anderes Gerät anpassen.
import bpy, sys, math
import numpy as np
from mathutils import Vector, Matrix
arg = sys.argv[sys.argv.index('--') + 1:]
OBJ, AUS = arg[0], arg[1]; DREH = float(arg[2]) if len(arg) > 2 else 0; NEIG = float(arg[3]) if len(arg) > 3 else 0
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
bpy.ops.wm.obj_import(filepath=OBJ, forward_axis='Y', up_axis='Z')
alle = [o for o in sc.objects if o.type == 'MESH']
M = Matrix.Rotation(math.radians(180), 4, 'X') @ Matrix.Scale(0.001, 4)   # CAD: Front +y, Klemmen +z → Front −y, Klemmen unten, Meter
mi = np.array([1e9] * 3); ma = -mi
for o in alle:
    o.data.transform(M); o.matrix_world = Matrix.Identity(4)
    co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    mi = np.minimum(mi, co.min(axis=0)); ma = np.maximum(ma, co.max(axis=0))
def stoff(name, farbe, rau=0.4, klar=0.0, metall=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*farbe, 1); b.inputs['Roughness'].default_value = rau; b.inputs['Metallic'].default_value = metall
    if klar: b.inputs['Coat Weight'].default_value = klar
    return m
BLAU = stoff('blau', (0.0, 0.16, 0.55), 0.35, 0.5); SCHWARZ = stoff('schwarz', (0.012, 0.012, 0.014), 0.5); GRUEN = stoff('gruen', (0.03, 0.22, 0.06), 0.5); METALL = stoff('metall', (0.5, 0.5, 0.5), 0.3, 0, 1.0)
for o in alle:
    n = o.name.lower()
    m = BLAU if ('housin' in n or 't04_' in n) else SCHWARZ if ('heat' in n or 't05_' in n or 'black' in n or 'battery' in n or 't06_' in n or 'cap' in n) else GRUEN if 'tml' in n else METALL if ('t01_' in n or 't02_' in n or 't03_' in n) else SCHWARZ
    o.data.materials.append(m); bpy.context.view_layer.objects.active = o; o.select_set(True)
    try: bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
    except Exception: bpy.ops.object.shade_smooth()
    o.select_set(False)
print('INFO Grenzen', mi.round(3), ma.round(3))
mitte = Vector(((mi + ma) / 2).tolist()); gr = float((ma - mi).max())
def flaeche(name, ort, groesse, watt):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = mitte + Vector(ort) * gr
    o.rotation_euler = (mitte - o.location).to_track_quat('-Z', 'Y').to_euler()
flaeche('haupt', (-1.2, -2.2, 1.4), gr * 1.5, 60 * gr * gr); flaeche('auf', (1.6, -1.8, 0.3), gr * 1.5, 20 * gr * gr); flaeche('kante', (-1.4, 1.2, 1.2), gr, 60 * gr * gr); flaeche('oben', (0.4, 0.6, 2.0), gr, 40 * gr * gr)
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.012, 0.013, 0.015, 1)
kd = bpy.data.cameras.new('k'); kd.lens = 85; k = bpy.data.objects.new('k', kd); sc.collection.objects.link(k); sc.camera = k
r = gr * 3.3; az = math.radians(-65 + DREH); el = math.radians(14 + NEIG)
k.location = mitte + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
k.rotation_euler = (mitte - k.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
sc.render.resolution_x = 1400; sc.render.resolution_y = 700
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = AUS; bpy.ops.render.render(write_still=True)
