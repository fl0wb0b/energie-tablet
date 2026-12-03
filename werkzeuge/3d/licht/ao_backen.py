# Umgebungsverdeckung (AO) für ein Modell der Tablet-Anzeige in Blender/Cycles backen: je Ecke der Binärdatei ein Byte (0 = ganz
# verdeckt, 255 = frei), in derselben Reihenfolge wie modell.bin. Bewegliche Gruppen (Rotor, Lüfter, Stecker, Gerät) eigens.
# Aufruf: blender -b --python ao_backen.py -- <modell.bin> <modell.json> <ausgabe-ordner> <name> [proben]
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector

arg = sys.argv[sys.argv.index('--') + 1:]
BIN, JS, AUS, NAME = arg[:4]; PROBEN = int(arg[4]) if len(arg) > 4 else 512
os.makedirs(AUS, exist_ok=True)
J = json.load(open(JS)); raw = open(BIN, 'rb').read()
a = np.frombuffer(raw, dtype=np.dtype([('p', '<i2', 3), ('n', 'i1', 3), ('s', 'u1')]))
reihe = J['format']['reihenfolge']; ecken = J['format']['ecken']
assert sum(ecken[g] for g in reihe) == len(a), 'Eckenzahl passt nicht zur Binärdatei'

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def netz(name, punkte, off=(0, 0, 0)):
    P = punkte.astype(np.float64) / 1000.0 + np.array(off); n = len(P) // 3
    me = bpy.data.meshes.new(name); me.from_pydata(P.tolist(), [], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(n)]); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

gruppen = {}; i0 = 0
for g in reihe:
    gruppen[g] = (i0, i0 + ecken[g]); i0 += ecken[g]
objekte = {}
for g, (v, b) in gruppen.items():
    off = (0, 0, 0)
    if NAME == 'haus' and g == 'geraet': off = J['geraete'][0]   # das Gerät wird an seinem ersten Ort gebacken
    objekte[g] = netz(g, a['p'][v:b], off)
# Haus: die beiden anderen Geräte nur als Verdecker
extra = []
if NAME == 'haus':
    v, b = gruppen['geraet']
    for k, ort in enumerate(J['geraete'][1:]): extra.append(netz('geraet_kopie%d' % k, a['p'][v:b], ort))

# Größe der Szene → Reichweite der Verdeckung
P = a['p'].astype(np.float64) / 1000.0; gross = float(np.max(P.max(axis=0) - P.min(axis=0)))
REICH = {'wallbox': 0.06, 'wp': 0.14, 'speicher': 0.22, 'pv': 0.25, 'netz': 0.18, 'haus': 0.16}.get(NAME, gross * 0.08)
w = bpy.data.worlds.new('welt'); sc.world = w; w.light_settings.distance = REICH
w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)

sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN

# Wer verdeckt wen: der Stecker der Wallbox fehlt im Zustand „aus“, er verdeckt die feste Gruppe deshalb nicht
def verdecker(ziel):
    if NAME == 'wallbox' and ziel == 'fest': return [o for g, o in objekte.items() if g != 'stecker'] + extra
    return list(objekte.values()) + extra

ao = np.zeros(len(a), dtype=np.uint8)
for g, (v, b) in gruppen.items():
    o = objekte[g]; dabei = set(verdecker(g)) | {o}
    for x in list(objekte.values()) + extra: x.hide_render = x not in dabei
    me = o.data
    if not me.color_attributes.get('ao'): me.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = me.color_attributes['ao']
    m = bpy.data.materials.new('m_' + g); m.use_nodes = True; me.materials.clear(); me.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    werte = np.zeros(len(me.loops) * 4, dtype=np.float32); me.color_attributes['ao'].data.foreach_get('color', werte)
    werte = werte.reshape(-1, 4)[:, 0]
    ecke = np.zeros(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', ecke)
    proecke = np.zeros(len(me.vertices), dtype=np.float32); proecke[ecke] = werte
    ao[v:b] = np.clip(np.round(proecke * 255), 0, 255).astype(np.uint8)
    print('INFO %-8s %6d Ecken, AO Mittel %.3f, Minimum %.3f' % (g, b - v, float(proecke.mean()), float(proecke.min())))
for x in list(objekte.values()) + extra: x.hide_render = False
# große ebene Flächen (Bodenscheibe, Wand) haben zu wenige Ecken für Werte je Ecke: dort 255, ihren Schatten trägt das Schattenbild
namen = J['stoffe']; flach = np.array([namen[i] in ('boden', 'wand') for i in range(len(namen))])
ao[flach[a['s']]] = 255
open(os.path.join(AUS, 'ao.bin'), 'wb').write(ao.tobytes())
json.dump({'name': NAME, 'ecken': int(len(a)), 'reichweite_m': REICH, 'proben': PROBEN, 'reihenfolge': reihe,
           'bedeutung': 'je Ecke ein Byte, 0 = ganz verdeckt, 255 = frei; gleiche Reihenfolge wie modell.bin'},
          open(os.path.join(AUS, 'ao.json'), 'w'), ensure_ascii=False, indent=1)

# ---------- Schattenbild der großen Fläche (Boden von oben, bei der Wallbox die Wand von vorn): eine weiße, matte Fläche unter
# gleichmäßigem Himmel, das Modell selbst unsichtbar für die Kamera, wirft aber Schatten → Helligkeit = freier Himmel (0 … 1)
schatten = None
namen_i = {n: i for i, n in enumerate(J['stoffe'])}
flaeche_stoff = 'wand' if NAME == 'wallbox' else ('boden' if 'boden' in namen_i else None)
if flaeche_stoff:
    sel = a['s'] == namen_i[flaeche_stoff]; Q = a['p'][sel].astype(np.float64) / 1000.0; lo = Q.min(axis=0); hi = Q.max(axis=0)
    for o in list(objekte.values()) + extra:
        o.visible_camera = False
        # die alte große Fläche selbst ausblenden: sie würde das Schattenbild verdecken
    bpy.ops.mesh.primitive_plane_add(size=1)
    fl = bpy.context.object; fl.name = 'schattenflaeche'
    weiss = bpy.data.materials.new('weiss'); weiss.use_nodes = True; bw = weiss.node_tree.nodes['Principled BSDF']
    bw.inputs['Base Color'].default_value = (1, 1, 1, 1); bw.inputs['Roughness'].default_value = 1.0; bw.inputs['Specular IOR Level'].default_value = 0.0
    fl.data.materials.append(weiss)
    kd2 = bpy.data.cameras.new('oben'); kd2.type = 'ORTHO'; kam2 = bpy.data.objects.new('oben', kd2); sc.collection.objects.link(kam2)
    if flaeche_stoff == 'boden':
        mx = (lo[0] + hi[0]) / 2; my = (lo[1] + hi[1]) / 2; groesse = float(max(hi[0] - lo[0], hi[1] - lo[1])) * 1.02
        fl.scale = (groesse, groesse, 1); fl.location = (mx, my, hi[2] + 0.0006)
        kam2.location = (mx, my, hi[2] + 10); kam2.rotation_euler = (0, 0, 0)
        schatten = {'ebene': 'z', 'hoehe': round(float(hi[2]), 4), 'mitte': [round(mx, 4), round(my, 4)], 'groesse': round(groesse, 4),
                    'achsen': 'u = (x − mitte.x) / groesse + 0,5 (nach rechts), v = (y − mitte.y) / groesse + 0,5 (nach hinten, Bild oben)'}
    else:
        mx = (lo[0] + hi[0]) / 2; mz = (lo[2] + hi[2]) / 2; groesse = float(max(hi[0] - lo[0], hi[2] - lo[2])) * 1.02
        fl.scale = (groesse, groesse, 1); fl.rotation_euler = (math.pi / 2, 0, 0); fl.location = (mx, lo[1] - 0.0006, mz)
        kam2.location = (mx, lo[1] - 10, mz); kam2.rotation_euler = (math.pi / 2, 0, 0)
        schatten = {'ebene': 'y', 'tiefe': round(float(lo[1]), 4), 'mitte': [round(mx, 4), round(mz, 4)], 'groesse': round(groesse, 4),
                    'achsen': 'u = (x − mitte.x) / groesse + 0,5 (nach rechts), v = (z − mitte.z) / groesse + 0,5 (nach oben, Bild oben)'}
    kd2.ortho_scale = groesse; kd2.clip_end = 30
    # die große Fläche des Modells für dieses Bild weglassen (Ecken mit dem Stoff aus dem Netz der Gruppe löschen)
    import bmesh
    for g, (v, b) in gruppen.items():
        o = objekte[g]; st = a['s'][v:b]
        if not (st == namen_i[flaeche_stoff]).any(): continue
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        weg = [f for f in bm.faces if st[f.verts[0].index] == namen_i[flaeche_stoff]]
        bmesh.ops.delete(bm, geom=weg, context='FACES'); bm.to_mesh(o.data); bm.free()
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    sc.camera = kam2; sc.cycles.samples = 512; sc.cycles.use_denoising = True
    sc.render.resolution_x = 1024; sc.render.resolution_y = 1024
    try: sc.view_settings.view_transform = 'Raw'; schatten['werte'] = 'linear (Raw)'
    except Exception: sc.view_settings.view_transform = 'Standard'; schatten['werte'] = 'sRGB'
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'BW'; sc.render.filepath = os.path.join(AUS, 'schatten.png')
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(fl); bpy.data.objects.remove(kam2)
    for o in list(objekte.values()) + extra: o.visible_camera = True
    print('INFO Schattenbild', schatten)
meta = json.load(open(os.path.join(AUS, 'ao.json'))); meta['schatten'] = schatten
json.dump(meta, open(os.path.join(AUS, 'ao.json'), 'w'), ensure_ascii=False, indent=1)

# ---------- Kontrollbild: nur die Verdeckung, grau, aus der Kamera der Ansicht
for o in list(objekte.values()) + extra:
    m = bpy.data.materials.new('k_' + o.name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'ao'; em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(ca.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs['Emission'], nt.nodes['Material Output'].inputs['Surface'])
    if not o.data.color_attributes.get('ao'):   # Kopien des Geräts: Werte des Originals
        o.data = objekte['geraet'].data
    o.data.materials.clear(); o.data.materials.append(m)
kd = bpy.data.cameras.new('k'); kd.lens = J.get('brennweite', 70); k = bpy.data.objects.new('k', kd); sc.collection.objects.link(k); sc.camera = k
k.location = Vector(J['kamera']); k.rotation_euler = (Vector(J['ziel']) - k.location).to_track_quat('-Z', 'Y').to_euler()
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
sc.cycles.samples = 8; sc.render.resolution_x = 1000; sc.render.resolution_y = 800
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
sc.render.image_settings.color_mode = 'RGB'; sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = os.path.join(AUS, 'kontrolle.png')
bpy.ops.render.render(write_still=True)
print('INFO fertig', NAME)
