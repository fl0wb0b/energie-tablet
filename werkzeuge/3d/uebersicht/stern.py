# Probe „Übersicht als 3D-Bühne“: Ringe als flache Scheiben (Pucks) mit leuchtendem Rand auf einem dunklen, glänzenden Boden,
# Speichen als feine Stäbe mit leuchtenden Perlen, Nabe als Metallkugel. Die Kamera schaut schräg von vorn oben; jedes Teil wird
# so gesetzt, dass es im Bild (1280 × 800) genau an der Stelle der 2D-Übersicht liegt – Symbole, Zahlen und Namen kommen als
# flache Ebene darüber (ueber.png) und bleiben dadurch gerade und lesbar.
# Aufruf: blender -b --python stern.py -- <ausgabe.png> [proben]    Umgebung: NEIG=<Grad von senkrecht>, BRENN=<mm>
import bpy, sys, math, os
from mathutils import Vector

arg = sys.argv[sys.argv.index('--') + 1:]
AUS = arg[0]; PROBEN = int(arg[1]) if len(arg) > 1 else 128
NEIG = math.radians(float(os.environ.get('NEIG', '38'))); BRENN = float(os.environ.get('BRENN', '120'))
W, H = 1280, 800
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def farbe(h):
    h = h.lstrip('#'); return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))
GRUEN, ORANGE, GRAU_RING, SPEICHE_AN, SPEICHE_AUS = farbe('69c350'), farbe('f5a93b'), farbe('4a4a4a'), farbe('8a8a8a'), farbe('333333')

def stoff(name, f, rau=0.5, metall=0.0, klar=0.0, leucht=None, staerke=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*f, 1); b.inputs['Roughness'].default_value = rau; b.inputs['Metallic'].default_value = metall
    if klar: b.inputs['Coat Weight'].default_value = klar; b.inputs['Coat Roughness'].default_value = 0.05
    if leucht: b.inputs['Emission Color'].default_value = (*leucht, 1); b.inputs['Emission Strength'].default_value = staerke
    return m

# ---------- Zustand wie in der Vorlage stand_tag (Ringfarbe, Speiche an/aus, Perlen: Farbe und Richtung zur Nabe hin oder weg)
M2 = (384, 440); R2 = 222; r2 = 54
KNOTEN = [  # id, Winkel, Ring, Speiche, Perlen (None = keine), zur Nabe
    ('pv', -90, GRUEN, True, GRUEN, True), ('akku', -30, GRUEN, True, GRUEN, False), ('netz', 30, None, False, None, None),
    ('wp', 90, ORANGE, True, ORANGE, False), ('wall', 150, ORANGE, True, ORANGE, False), ('haus', 210, ORANGE, True, ORANGE, False)]

# ---------- Kamera: schräg von vorn oben, lange Brennweite (wenig Verzerrung); Strahl durch ein Bildpixel → Punkt auf einer Höhe
kd = bpy.data.cameras.new('kamera'); kd.lens = BRENN; kd.sensor_width = 36; kd.sensor_fit = 'HORIZONTAL'
kam = bpy.data.objects.new('kamera', kd); sc.collection.objects.link(kam); sc.camera = kam
ZIEL = Vector((0, 0, 0)); ABST = 24.0
kam.location = ZIEL + Vector((0, -math.sin(NEIG), math.cos(NEIG))) * ABST
kam.rotation_euler = (ZIEL - kam.location).to_track_quat('-Z', 'Y').to_euler()
bpy.context.view_layer.update()
F_PX = BRENN / 36 * W
def strahl(px, py):
    d = Vector(((px - W / 2) / F_PX, -(py - H / 2) / F_PX, -1.0))
    return kam.location.copy(), (kam.matrix_world.to_3x3() @ d).normalized()
def auf_hoehe(px, py, z):
    o, d = strahl(px, py); t = (z - o.z) / d.z; return o + d * t
def massstab(p):  # Welt-Einheiten je Bildpixel an der Stelle p (Tiefe entlang der Blickrichtung)
    tiefe = -(kam.matrix_world.inverted() @ p).z; return tiefe / F_PX
# Nabe in der Bildmitte des Sterns, ein Bildpixel dort ≈ s Welt-Einheiten
S0 = massstab(auf_hoehe(*M2, 0.0))

# ---------- Boden: große Scheibe, dunkel und glänzend, zum Rand hin schwarz (die rechte Spalte bleibt frei)
BODEN = bpy.data.materials.new('boden'); BODEN.use_nodes = True; nt = BODEN.node_tree; bsdf = nt.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.010, 0.0105, 0.012, 1); bsdf.inputs['Roughness'].default_value = 0.16
bsdf.inputs['Coat Weight'].default_value = 0.4; bsdf.inputs['Coat Roughness'].default_value = 0.08
nabe0 = auf_hoehe(*M2, 0.0)
tk = nt.nodes.new('ShaderNodeTexCoord'); ab = nt.nodes.new('ShaderNodeVectorMath'); ab.operation = 'DISTANCE'; ab.inputs[1].default_value = (0, 0, 0) if os.environ.get('MITTIG') else nabe0   # MITTIG: Lichtfleck unter dem Stern (Objektkoordinaten der Scheibe)
rampe = nt.nodes.new('ShaderNodeMapRange'); rampe.inputs['From Min'].default_value = R2 * S0 * 1.25; rampe.inputs['From Max'].default_value = R2 * S0 * 1.75
rampe.inputs['To Min'].default_value = 1.0; rampe.inputs['To Max'].default_value = 0.0
mix = nt.nodes.new('ShaderNodeMixShader'); schwarz = nt.nodes.new('ShaderNodeBsdfDiffuse'); schwarz.inputs['Color'].default_value = (0, 0, 0, 1)
aus = nt.nodes['Material Output']
nt.links.new(tk.outputs['Object'], ab.inputs[0]); nt.links.new(ab.outputs['Value'], rampe.inputs['Value'])
nt.links.new(rampe.outputs['Result'], mix.inputs['Fac']); nt.links.new(schwarz.outputs['BSDF'], mix.inputs[1]); nt.links.new(bsdf.outputs['BSDF'], mix.inputs[2])
nt.links.new(mix.outputs['Shader'], aus.inputs['Surface'])
bpy.ops.mesh.primitive_circle_add(vertices=128, radius=R2 * S0 * 2.2, fill_type='NGON', location=(nabe0.x, nabe0.y, 0))
boden = bpy.context.object; boden.data.materials.append(BODEN)
if os.environ.get('STIL') == 'neon':
    g = 0.55 * R2 * S0 / 4
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tk.outputs['Object'], sep.inputs[0])
    def linie(achse):
        d = nt.nodes.new('ShaderNodeMath'); d.operation = 'DIVIDE'; d.inputs[1].default_value = g; nt.links.new(sep.outputs[achse], d.inputs[0])
        f = nt.nodes.new('ShaderNodeMath'); f.operation = 'PINGPONG'; f.inputs[1].default_value = 0.5; nt.links.new(d.outputs[0], f.inputs[0])
        l = nt.nodes.new('ShaderNodeMath'); l.operation = 'LESS_THAN'; l.inputs[1].default_value = 0.012; nt.links.new(f.outputs[0], l.inputs[0]); return l
    mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'; nt.links.new(linie('X').outputs[0], mx.inputs[0]); nt.links.new(linie('Y').outputs[0], mx.inputs[1])
    st_ = nt.nodes.new('ShaderNodeMath'); st_.operation = 'MULTIPLY'; nt.links.new(mx.outputs[0], st_.inputs[0]); nt.links.new(rampe.outputs['Result'], st_.inputs[1])
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (0.25, 0.32, 0.45, 1); em.inputs['Strength'].default_value = 0.35
    add = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(st_.outputs[0], add.inputs['Fac']); nt.links.new(mix.outputs['Shader'], add.inputs[1]); nt.links.new(em.outputs['Emission'], add.inputs[2])
    nt.links.new(add.outputs['Shader'], aus.inputs['Surface'])


def glatt(o):
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.shade_smooth(); o.select_set(False)

PUCK = stoff('puck', (0.016, 0.016, 0.018), rau=0.32, klar=0.35)
PUCK_SEITE = stoff('puck_seite', (0.03, 0.031, 0.034), rau=0.3, metall=0.6, klar=0.6)
RING_AUS = stoff('ring_aus', GRAU_RING, rau=0.35, metall=0.8)
NABE = stoff('nabe', (0.6, 0.62, 0.65), rau=0.18, metall=1.0)
STAB_AN = stoff('stab_an', SPEICHE_AN, rau=0.25, metall=0.9)
STAB_AUS = stoff('stab_aus', SPEICHE_AUS, rau=0.35, metall=0.8)

STIL = os.environ.get('STIL', 'puck')   # puck | ring | neon | glas | mini (Scheiben wie puck, darauf die kleinen 3D-Modelle)
HOEHE_PX = {'puck': 20, 'ring': 14, 'neon': 1, 'glas': 30, 'mini': 14, 'ringmini': 14}[STIL]
MIT_MODELL = STIL in ('mini', 'ringmini')
nabe_p = auf_hoehe(*M2, 0.0)
GLAS = bpy.data.materials.new('glas'); GLAS.use_nodes = True; gb = GLAS.node_tree.nodes['Principled BSDF']
gb.inputs['Base Color'].default_value = (0.75, 0.8, 0.85, 1); gb.inputs['Roughness'].default_value = 0.14; gb.inputs['Transmission Weight'].default_value = 1.0; gb.inputs['IOR'].default_value = 1.45
INNEN = stoff('innen', (0.012, 0.012, 0.014), rau=0.4, klar=0.3)
def rohr_von(a, e, radius, z, mat):
    lang = (e - a).length; mitte = (a + e) / 2; ri = (e - a).normalized()
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=lang, location=(mitte.x, mitte.y, z))
    st = bpy.context.object; st.rotation_euler = Vector((0, 0, 1)).rotation_difference(ri).to_euler(); glatt(st); st.data.materials.append(mat); return st
def torus(ort, R, rq, mat, seg=128):
    bpy.ops.mesh.primitive_torus_add(location=ort, major_radius=R, minor_radius=rq, major_segments=seg, minor_segments=16)
    t = bpy.context.object; glatt(t); t.data.materials.append(mat); return t

# ---------- kleine 3D-Modelle der Detailansichten (Binärdateien wie auf dem Tablet: je Ecke Lage in mm, Normale, Stoffnummer)
import json, struct, numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.join(HIER, '..', '..', '..')
# im Ursprung aus den Paketen des Arbeitsordners; hier die ausgelieferten Modelle und ihre Beschreibung aus dem Repo
MODELLE = {'pv': 'pv', 'akku': 'speicher', 'netz': 'netz', 'wp': 'wp', 'wall': 'wallbox', 'haus': 'haus'}
WEG = {'boden', 'wand', 'kabel', 'seil', 'vorlauf', 'ruecklauf'}
FARBEN = {'weiss': ((0.62, 0.64, 0.66), 0.35, 0, 0), 'hell': ((0.2, 0.21, 0.22), 0.5, 0, 0), 'mittel': ((0.075, 0.078, 0.083), 0.55, 0, 0),
          'dunkel': ((0.022, 0.023, 0.026), 0.6, 0, 0), 'stahl': ((0.16, 0.17, 0.18), 0.4, 0.7, 0), 'gas': ((0.85, 0.47, 0.03), 0.4, 0, 0),
          'licht_orange': (ORANGE, 0.4, 0, 1.2), 'licht_gruen': (GRUEN, 0.4, 0, 1.2), 'fenster': ((1.0, 0.55, 0.18), 0.5, 0, 1.0),
          'alu': ((0.42, 0.44, 0.46), 0.35, 0.9, 0), 'zelle': ((0.012, 0.03, 0.11), 0.16, 0.45, 0), 'rueckseite': ((0.01, 0.01, 0.012), 0.5, 0, 0),
          'blau': ((0.0, 0.2, 0.62), 0.35, 0, 0), 'schwarz': ((0.012, 0.012, 0.014), 0.5, 0, 0), 'klemme': ((0.03, 0.2, 0.06), 0.5, 0, 0),
          'metall': ((0.45, 0.46, 0.48), 0.3, 1.0, 0), 'dachblau': ((0.02, 0.15, 0.46), 0.35, 0.6, 0), 'modul': ((0.004, 0.009, 0.036), 0.15, 0.4, 0),
          'putz': ((0.42, 0.42, 0.41), 0.8, 0, 0), 'dach': ((0.02, 0.021, 0.024), 0.55, 0, 0), 'kunststoff': ((0.035, 0.036, 0.04), 0.55, 0, 0),
          'schild': ((0.008, 0.008, 0.01), 0.2, 0, 0), 'gehaeuse': ((0.045, 0.047, 0.052), 0.42, 0, 0), 'front': ((0.014, 0.015, 0.017), 0.25, 0, 0),
          'segment_aus': (GRUEN, 0.3, 0, 0.7), 'rot': ((0.55, 0.02, 0.02), 0.4, 0, 0), 'licht_soc': (GRUEN, 0.3, 0, 1.2),
          'ring': (GRUEN, 0.3, 0, 1.0), 'dose': ((0.03, 0.03, 0.033), 0.5, 0, 0), 'gummi': ((0.008, 0.008, 0.008), 0.6, 0, 0),
          'stecker': ((0.02, 0.02, 0.022), 0.4, 0, 0), 'anthrazit': ((0.06, 0.062, 0.068), 0.45, 0.3, 0), 'innen': ((0.01, 0.01, 0.011), 0.7, 0, 0),
          'fluegel': ((0.03, 0.03, 0.032), 0.5, 0, 0), 'silber': ((0.4, 0.41, 0.43), 0.35, 0.9, 0), 'vorlauf': (ORANGE, 0.4, 0, 0.8), 'ruecklauf': ((0.1, 0.35, 0.9), 0.4, 0, 0.8)}
MATS = {}
def mat(name):
    if name not in MATS:
        f, rau, met, em = FARBEN.get(name, ((0.1, 0.1, 0.1), 0.5, 0, 0))
        if not em: f = tuple(min(0.85, c * float(os.environ.get('HELL', '1.0'))) for c in f)
        MATS[name] = stoff('m_' + name, f, rau=rau, metall=met, leucht=f if em else None, staerke=em)
    return MATS[name]
def modell_auf(kid, fuss, rr):
    n_ = MODELLE[kid]
    J = json.load(open(os.path.join(REPO, 'test', 'vorlagen', n_ + '_modell.json'))); raw = open(os.path.join(REPO, 'seite', 'bild', n_, 'modell.bin'), 'rb').read()
    a = np.frombuffer(raw, dtype=np.dtype([('p', '<i2', 3), ('n', 'i1', 3), ('s', 'u1')]))
    teile = [(a, np.zeros(3))]
    if kid == 'haus':   # ein MultiPlus, dreimal an die Orte aus der JSON
        nf = J['format']['ecken']['fest']; teile = [(a[:nf], np.zeros(3))] + [(a[nf:], np.array(g) * 1000) for g in J['geraete']]
    P = []; S = []
    for t, off in teile:
        P.append(t['p'].astype(np.float64) + off); S.append(t['s'])
    P = np.concatenate(P) / 1000.0; S = np.concatenate(S)
    namen = J['stoffe']; behalten = np.array([namen[i] not in WEG for i in range(len(namen))])
    drei = behalten[S].reshape(-1, 3).all(axis=1)
    P = P.reshape(-1, 3, 3)[drei].reshape(-1, 3); S = S.reshape(-1, 3)[drei][:, 0]
    lo = P.min(axis=0); hi = P.max(axis=0)
    G = float(os.environ.get('GROESSE', '1.0'))
    k = G * min(rr * 1.55 / (hi[0] - lo[0]), rr * 1.55 / (hi[1] - lo[1]), rr * 0.95 / (hi[2] - lo[2]))   # Höhe begrenzt: die Namen über den Ringen bleiben frei
    P = (P - np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])) * k + np.array(fuss)
    me = bpy.data.meshes.new('mini_' + kid); n = len(P) // 3
    me.from_pydata(P.tolist(), [], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(n)])
    genutzt = sorted(set(S.tolist()))
    for i in genutzt: me.materials.append(mat(namen[i]))
    idx = {v: j for j, v in enumerate(genutzt)}; me.polygons.foreach_set('material_index', [idx[v] for v in S.tolist()])
    me.update(); o = bpy.data.objects.new('mini_' + kid, me); sc.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.remove_doubles(threshold=0.00001 * k * 1000)
    bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.shade_auto_smooth(angle=math.radians(40)); o.select_set(False)

for (kid, w, ring, an, perle, zur_nabe) in KNOTEN:
    px = M2[0] + R2 * math.cos(math.radians(w)); py = M2[1] + R2 * math.sin(math.radians(w))
    s = S0; h = HOEHE_PX * s
    oben = auf_hoehe(px, py, h)          # Mitte der Oberseite liegt genau auf der Stelle des 2D-Rings
    s = massstab(oben); rr = r2 * s; h = HOEHE_PX * s; oben = auf_hoehe(px, py, h)
    leucht = stoff('ring_' + kid, ring, rau=0.3, leucht=ring, staerke=0.95) if ring else RING_AUS
    if STIL in ('puck', 'glas', 'mini'):
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=rr, depth=h, location=(oben.x, oben.y, h / 2))
        c = bpy.context.object; c.name = 'puck_' + kid
        bv = c.modifiers.new('rund', 'BEVEL'); bv.width = h * (0.35 if STIL == 'puck' else 0.25); bv.segments = 5; bv.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier='rund'); glatt(c)
        if STIL in ('puck', 'mini'):
            c.data.materials.append(PUCK); c.data.materials.append(PUCK_SEITE)
            for poly in c.data.polygons: poly.material_index = 0 if poly.normal.z > 0.95 else 1
        else:
            c.data.materials.append(GLAS)
            # Glühen im Glas (farbig, gedämpft) und dunkler Boden darunter, damit das Symbol lesbar bleibt
            bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=rr * 0.86, depth=h * 0.08, location=(oben.x, oben.y, h * 0.12))
            k = bpy.context.object; glatt(k)
            k.data.materials.append(stoff('kern_' + kid, ring, leucht=ring, staerke=0.11) if ring else INNEN)
        torus((oben.x, oben.y, h * 1.02), rr * 0.955, rr * (0.035 if STIL == 'glas' else 0.05), leucht)
        if STIL == 'mini': modell_auf(kid, Vector((oben.x, oben.y, h * 1.01)), rr)
    elif STIL in ('ring', 'ringmini'):
        # dicker dunkler Metallring mit Loch, oben ein leuchtendes Band; innen eine flache dunkle Scheibe für das Symbol
        rq = rr * 0.12
        torus((oben.x, oben.y, rq), rr * 0.9, rq, stoff('metall_' + kid, (0.05, 0.052, 0.056), rau=0.22, metall=1.0))
        torus((oben.x, oben.y, rq * 1.95), rr * 0.9, rr * 0.035, leucht)
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=rr * 0.8, depth=0.004, location=(oben.x, oben.y, 0.002))
        k = bpy.context.object; k.data.materials.append(INNEN)
        if STIL == 'ringmini': modell_auf(kid, Vector((oben.x, oben.y, 0.004)), rr)
    else:  # neon: flache Leuchtringe auf dem Boden, dazu ein feiner Hof
        torus((oben.x, oben.y, rr * 0.04), rr * 0.95, rr * 0.035, stoff('neon_' + kid, ring or (0.35, 0.35, 0.37), leucht=ring or (0.35, 0.35, 0.37), staerke=1.4 if ring else 0.5))
        torus((oben.x, oben.y, rr * 0.02), rr * 1.13, rr * 0.012, stoff('hof_' + kid, ring or (0.2, 0.2, 0.2), leucht=ring or (0.2, 0.2, 0.2), staerke=0.45 if ring else 0.15))
        bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=rr * 0.9, depth=0.004, location=(oben.x, oben.y, 0.002))
        k = bpy.context.object; k.data.materials.append(INNEN)
    if ring and STIL != 'neon':
        L = bpy.data.lights.new('schein_' + kid, 'POINT'); L.energy = (2.2 if STIL == 'glas' else 9) * (s / S0) ** 2; L.color = ring; L.shadow_soft_size = rr * 0.6
        lo = bpy.data.objects.new('schein_' + kid, L); sc.collection.objects.link(lo); lo.location = (oben.x, oben.y, max(h, rr * 0.3) * 0.4)
    # Speiche
    a = Vector((oben.x, oben.y, 0)); e = Vector((nabe_p.x, nabe_p.y, 0)); ri = (e - a).normalized()
    a = a + ri * rr * 1.02; e = e - ri * 11 * S0
    if STIL in ('puck', 'mini'):
        rohr_von(a, e, 1.7 * S0, 2.2 * S0, STAB_AN if an else STAB_AUS)
    elif STIL in ('ring', 'glas', 'ringmini'):
        # Rohr mit leuchtendem Kern in der Flussfarbe
        if STIL == 'glas': rohr_von(a, e, 3.2 * S0, 3.4 * S0, GLAS)
        kern = stoff('kern_sp_' + kid, perle, leucht=perle, staerke=0.55) if perle else STAB_AUS
        rohr_von(a, e, (1.3 if STIL == 'glas' else 2.0) * S0, 3.4 * S0 if STIL == 'glas' else 2.4 * S0, kern)
    else:
        rohr_von(a, e, 1.1 * S0, 1.2 * S0, stoff('linie_' + kid, perle or (0.25, 0.25, 0.27), leucht=perle or (0.25, 0.25, 0.27), staerke=0.8 if perle else 0.25))
    if perle:
        pm = stoff('perle_' + kid, perle, rau=0.2, leucht=perle, staerke=1.05 if STIL != 'neon' else 1.6)
        for u in (0.22, 0.5, 0.78):
            q = a.lerp(e, u)
            bpy.ops.mesh.primitive_uv_sphere_add(radius=(5.2 if STIL != 'neon' else 4.2) * S0, location=(q.x, q.y, (2.6 if STIL != 'glas' else 3.4) * S0), segments=24, ring_count=12)
            pe = bpy.context.object; glatt(pe); pe.data.materials.append(pm)
# Nabe
bpy.ops.mesh.primitive_uv_sphere_add(radius=10 * S0, location=(nabe_p.x, nabe_p.y, 7 * S0), segments=48, ring_count=24)
nb = bpy.context.object; glatt(nb); nb.data.materials.append(NABE)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=13 * S0, depth=2 * S0, location=(nabe_p.x, nabe_p.y, 1 * S0))
nf = bpy.context.object; glatt(nf); nf.data.materials.append(PUCK_SEITE)

# ---------- Licht: weich von links oben, Kante von hinten, schwach von rechts
def flaeche(name, ort, groesse, watt, f=(1, 1, 1)):
    d = bpy.data.lights.new(name, 'AREA'); d.size = groesse; d.energy = watt; d.color = f
    o = bpy.data.objects.new(name, d); sc.collection.objects.link(o); o.location = nabe_p + Vector(ort)
    o.rotation_euler = (nabe_p - o.location).to_track_quat('-Z', 'Y').to_euler()
flaeche('haupt', (-5, -7, 11), float(os.environ.get('HAUPT_GROESSE', '14')), float(os.environ.get('HAUPT_W', '420')))
flaeche('kante', (2, 9, 5), 5, 700, (0.8, 0.88, 1.0))
flaeche('auf', (9, -3, 3), 4, 90)
if MIT_MODELL: flaeche('modelle', (1.5, -9, 6), 6, float(os.environ.get('MODELL_LICHT', '260')))
w = bpy.data.worlds.new('welt'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)

sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.refresh_devices()
for d in p.devices: d.use = (d.type == 'OPTIX')
sc.cycles.device = 'GPU'; sc.cycles.samples = PROBEN; sc.cycles.use_denoising = True
try: sc.cycles.denoiser = 'OPTIX'
except Exception: pass
sc.render.resolution_x = W; sc.render.resolution_y = H; sc.render.resolution_percentage = 100
try: sc.view_settings.view_transform = 'Standard'
except Exception: pass
# weicher Schein um alles Leuchtende (Ringe, Perlen) wie ein leichtes Überstrahlen
sc.use_nodes = True
try:
    ntc = sc.compositing_node_group if hasattr(sc, 'compositing_node_group') and sc.compositing_node_group else sc.node_tree
except Exception:
    ntc = None
if ntc is None:
    ntc = bpy.data.node_groups.new('stern_komp', 'CompositorNodeTree'); sc.compositing_node_group = ntc
for n in list(ntc.nodes): ntc.nodes.remove(n)
rl = ntc.nodes.new('CompositorNodeRLayers'); gl = ntc.nodes.new('CompositorNodeGlare')
try: gl.glare_type = 'FOG_GLOW'
except Exception: pass
for k, v in (('threshold', 0.45), ('size', 7), ('mix', 0.25)):
    try: setattr(gl, k, v)
    except Exception: pass
if 'Type' in gl.inputs: gl.inputs['Type'].default_value = 'Fog Glow'   # Blender 5: Art als Eingang
for nm, v in (('Threshold', 0.45), ('Size', 0.55), ('Strength', 0.7), ('Smoothness', 0.4)):
    if nm in gl.inputs: gl.inputs[nm].default_value = v
try:
    ko = ntc.nodes.new('CompositorNodeComposite')
except Exception:
    ko = ntc.nodes.new('NodeGroupOutput'); ntc.interface.new_socket('Bild', in_out='OUTPUT', socket_type='NodeSocketColor')
ntc.links.new(rl.outputs['Image'], gl.inputs['Image']); ntc.links.new(gl.outputs['Image'], ko.inputs[0])
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = AUS
bpy.ops.render.render(write_still=True)
print('INFO fertig', AUS, 'Massstab', round(S0, 5))
