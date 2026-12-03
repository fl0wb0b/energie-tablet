# Probe für die Ansicht „Netz“ der Tablet-Anzeige: Windrad, Gaskraftwerk und Freileitungsmast auf einer dunklen Scheibe.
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

# ---------- Boden: dunkle runde Scheibe mit leichter Kante
walze('scheibe', (0, 0, -0.03), 0.03, 1.36, 1.38, BODEN, ecken=128, fase=0.006)

# ---------- Windrad (links hinten): Turm, Gondel, Nabe, drei Blätter
WX, WY = -0.78, 0.32; TH = 1.18; RR = 0.56
walze('sockel', (WX, WY, 0), 0.02, 0.075, 0.07, MITTEL, ecken=48)
walze('turm', (WX, WY, 0.02), TH - 0.02, 0.040, 0.022, WEISS, ecken=48)
gier = math.radians(-24)   # Rotor schaut leicht zur Kamera
vor = Vector((math.sin(gier), -math.cos(gier), 0)); quer = Vector((math.cos(gier), math.sin(gier), 0)); hoch = Vector((0, 0, 1))
gm = Vector((WX, WY, TH + 0.022))
bpy.ops.mesh.primitive_cube_add(size=1, location=gm - vor * 0.02); gon = bpy.context.object; gon.name = 'gondel'; gon.scale = (0.062, 0.17, 0.058)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
b = gon.modifiers.new('f', 'BEVEL'); b.width = 0.02; b.segments = 5; bpy.ops.object.modifier_apply(modifier='f')
gon.rotation_euler = (0, 0, gier); gon.select_set(False); fertig(gon, WEISS, 60)
nabe = gm + vor * 0.085
walze('nabe', nabe - vor * 0.02, 0.05, 0.034, 0.034, WEISS, ecken=40, achse=vor)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.034, location=nabe + vor * 0.03, segments=40, ring_count=20); sp = bpy.context.object; sp.name = 'haube'
sp.scale = (1, 1, 1.5); sp.rotation_euler = Vector((0, 0, 1)).rotation_difference(vor).to_euler(); sp.select_set(False); fertig(sp, WEISS, 60)
# grüner Lichtring an der Gondel hinter der Nabe (Zustand: Wind liefert)
bpy.ops.mesh.primitive_torus_add(location=nabe - vor * 0.024, major_radius=0.036, minor_radius=0.0035, major_segments=64, minor_segments=10); ri = bpy.context.object; ri.name = 'windring'
ri.rotation_euler = Vector((0, 0, 1)).rotation_difference(vor).to_euler(); ri.select_set(False); fertig(ri, L_GRUEN, 60)

def blatt(winkel):
    # Schnitte entlang des Blatts: (Abstand von der Nabe, Tiefe, Dicke, Verwindung in Grad, Versatz der Vorderkante)
    S = [(0.030, 0.026, 0.026, 0), (0.060, 0.030, 0.024, 16), (0.105, 0.064, 0.016, 13), (0.16, 0.070, 0.012, 10), (0.26, 0.056, 0.008, 6),
         (0.38, 0.041, 0.0055, 3), (0.48, 0.028, 0.004, 1), (0.535, 0.017, 0.003, 0), (RR, 0.004, 0.0015, 0)]
    N = 14; bm = bmesh.new(); ringe = []
    for (r, tiefe, dicke, verw) in S:
        ring = []
        for k in range(N):
            t = 2 * math.pi * k / N; c = math.cos(t); s = math.sin(t)
            # Profil: vorn rund, hinten spitz (Tropfen); bei der Wurzel ein Kreis
            rund = max(0.0, 1 - (r - 0.03) / 0.05)
            x = (c * 0.5 - 0.18 * (1 - rund)) * tiefe; y = s * 0.5 * dicke * (1 if rund > 0 else (0.35 + 0.65 * (0.5 + 0.5 * c)) * 1.5)
            w = math.radians(verw); x2 = x * math.cos(w) - y * math.sin(w); y2 = x * math.sin(w) + y * math.cos(w)
            ring.append(bm.verts.new((x2, y2, r)))   # Blattachse z, Tiefe x (Drehrichtung), Dicke y (Windrichtung)
        ringe.append(ring)
    for a0, b0 in zip(ringe, ringe[1:]):
        for k in range(N): bm.faces.new((a0[k], a0[(k + 1) % N], b0[(k + 1) % N], b0[k]))
    bm.faces.new(ringe[0][::-1]); bm.faces.new(ringe[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('blatt'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('blatt', me); sc.collection.objects.link(o)
    su = o.modifiers.new('fein', 'SUBSURF'); su.levels = 1; su.render_levels = 1
    # lokales Blatt (x Tiefe, y Dicke, z Länge) → Welt: Länge in der Rotorebene, Dicke entlang der Achse
    wa = math.radians(winkel); laenge = quer * math.sin(wa) + hoch * math.cos(wa); tiefe_r = quer * math.cos(wa) - hoch * math.sin(wa)
    M = Matrix((tiefe_r, -vor, laenge)).transposed().to_4x4(); M.translation = nabe + vor * 0.012
    o.matrix_world = M; return fertig(o, WEISS, 60)
for i in range(3): blatt(ROTOR + 120 * i)

# ---------- Gaskraftwerk (rechts): Maschinenhalle, Abhitzekessel, Schornstein, Ansaughaus, Kühlzellen, Gasleitung, Tanks
PX, PY = 0.42, 0.18
kasten('halle', (PX - 0.12, PY, 0.105), (0.50, 0.30, 0.21), MITTEL, fase=0.006)
kasten('halle_dach', (PX - 0.12, PY, 0.218), (0.44, 0.24, 0.016), DUNKEL, fase=0.004)
kasten('anbau', (PX - 0.44, PY + 0.03, 0.07), (0.16, 0.22, 0.14), HELL, fase=0.005)
for i in range(7): kasten('fenster', (PX - 0.33 + i * 0.07, PY - 0.151, 0.150), (0.045, 0.004, 0.030), L_FENSTER)
kasten('tor', (PX - 0.30, PY - 0.151, 0.045), (0.07, 0.004, 0.09), DUNKEL)
# Abhitzekessel: hoher gerippter Kasten hinter der Halle, mit Übergang
kasten('kessel', (PX + 0.27, PY + 0.02, 0.19), (0.20, 0.22, 0.38), HELL, fase=0.006)
for i in range(6): kasten('rippe', (PX + 0.27, PY + 0.02, 0.05 + i * 0.058), (0.212, 0.232, 0.010), MITTEL)
kasten('kanal', (PX + 0.15, PY + 0.02, 0.13), (0.07, 0.15, 0.13), MITTEL, fase=0.005)
walze('schornstein', (PX + 0.27, PY + 0.02, 0.38), 0.50, 0.040, 0.030, WEISS, ecken=48)
walze('schornstein_band', (PX + 0.27, PY + 0.02, 0.80), 0.045, 0.0318, 0.0306, L_ORANGE, ecken=48)
walze('schornstein_rand', (PX + 0.27, PY + 0.02, 0.878), 0.008, 0.033, 0.033, DUNKEL, ecken=48)
# Ansaughaus der Gasturbine auf Stützen mit Kanal in die Halle
kasten('ansaug', (PX - 0.10, PY - 0.25, 0.20), (0.17, 0.10, 0.10), HELL, fase=0.005)
for i in range(5): kasten('lamelle', (PX - 0.10, PY - 0.302, 0.165 + i * 0.017), (0.15, 0.004, 0.008), DUNKEL)
for sx in (-1, 1):
    for sy in (-1, 1): kasten('stuetze', (PX - 0.10 + sx * 0.07, PY - 0.25 + sy * 0.035, 0.075), (0.008, 0.008, 0.15), STAHL)
kasten('ansaugkanal', (PX - 0.10, PY - 0.175, 0.19), (0.09, 0.06, 0.07), MITTEL, fase=0.004)
# Kühlzellen rechts vorn: vier Kästen mit Lüfterstutzen
for i in range(4):
    kx = PX + 0.20 + i * 0.105; ky = PY - 0.36
    kasten('kuehlzelle', (kx, ky, 0.055), (0.095, 0.12, 0.11), MITTEL, fase=0.004)
    for j in range(4): kasten('kuehlgitter', (kx, ky - 0.061, 0.022 + j * 0.022), (0.08, 0.003, 0.010), DUNKEL)
    walze('kuehlstutzen', (kx, ky, 0.11), 0.035, 0.036, 0.042, HELL, ecken=32)
# Gasleitung: gelbes Rohr von vorn rechts über Stützen in die Halle, mit Schieber
gas = [(PX + 0.80, PY - 0.60, 0.035), (PX + 0.30, PY - 0.56, 0.035), (PX + 0.06, PY - 0.56, 0.035), (PX + 0.06, PY - 0.42, 0.035), (PX + 0.06, PY - 0.34, 0.075), (PX + 0.06, PY - 0.20, 0.075), (PX + 0.06, PY - 0.15, 0.075)]
staebe('gasrohr', list(zip(gas, gas[1:])), 0.011, GELB)
for q in gas[1:-1]:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.011, location=q, segments=16, ring_count=8); o = bpy.context.object; o.select_set(False); fertig(o, GELB, 60)
for q in (gas[1], gas[2], (PX + 0.55, PY - 0.58, 0.035)): kasten('rohrstuetze', (q[0], q[1], 0.012), (0.03, 0.02, 0.024), STAHL)
walze('schieber', (PX + 0.42, PY - 0.57, 0.035), 0.045, 0.004, 0.004, STAHL, ecken=12)
bpy.ops.mesh.primitive_torus_add(location=(PX + 0.42, PY - 0.57, 0.082), major_radius=0.016, minor_radius=0.003, major_segments=24, minor_segments=6); o = bpy.context.object; o.select_set(False); fertig(o, L_ORANGE, 60)
# zwei liegende Tanks
for i in range(2):
    ty = PY + 0.30 + i * 0.085
    walze('tank', (PX - 0.50, ty, 0.045), 0.20, 0.032, 0.032, WEISS, ecken=32, achse=(1, 0, 0), fase=0.012)
    for sx in (0.04, 0.16): kasten('tankfuss', (PX - 0.50 + sx, ty, 0.012), (0.012, 0.05, 0.024), STAHL)

# ---------- Dampf über den Kühlzellen und dem Schornstein (in der Echtzeit-Ansicht später als weiche Schwaden)
def dampf(mitte, r, dichte):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=r, location=mitte, subdivisions=3); o = bpy.context.object; o.select_set(False)
    m = bpy.data.materials.new('dampf'); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    aus = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); vol = nt.nodes.new('ShaderNodeVolumePrincipled')
    vol.inputs['Color'].default_value = (0.9, 0.92, 0.95, 1)
    # weiche Schwade: Dichte fällt zum Rand der Kugel auf null
    tk = nt.nodes.new('ShaderNodeTexCoord'); ab = nt.nodes.new('ShaderNodeVectorMath'); ab.operation = 'LENGTH'
    f1 = nt.nodes.new('ShaderNodeMath'); f1.operation = 'DIVIDE'; f1.inputs[1].default_value = r
    f2 = nt.nodes.new('ShaderNodeMath'); f2.operation = 'SUBTRACT'; f2.inputs[0].default_value = 1.0; f2.use_clamp = True
    f3 = nt.nodes.new('ShaderNodeMath'); f3.operation = 'POWER'; f3.inputs[1].default_value = 1.6
    f4 = nt.nodes.new('ShaderNodeMath'); f4.operation = 'MULTIPLY'; f4.inputs[1].default_value = dichte
    nt.links.new(tk.outputs['Object'], ab.inputs[0]); nt.links.new(ab.outputs['Value'], f1.inputs[0]); nt.links.new(f1.outputs[0], f2.inputs[1])
    nt.links.new(f2.outputs[0], f3.inputs[0]); nt.links.new(f3.outputs[0], f4.inputs[0]); nt.links.new(f4.outputs[0], vol.inputs['Density'])
    nt.links.new(vol.outputs['Volume'], aus.inputs['Volume']); o.data.materials.append(m)
for i in range(4):
    kx = PX + 0.20 + i * 0.105; ky = PY - 0.36
    for j, (dz, r, d) in enumerate(((0.17, 0.060, 22), (0.24, 0.080, 14), (0.33, 0.105, 8), (0.45, 0.13, 4.5), (0.59, 0.15, 2.2))):
        dampf((kx + 0.022 * j + 0.012 * math.sin(i * 2.1 + j), ky + 0.012 * j, dz), r, d)
for j, (dz, r, d) in enumerate(((0.92, 0.055, 12), (0.99, 0.075, 7), (1.08, 0.10, 4), (1.19, 0.125, 2.0), (1.31, 0.15, 1.0))):
    dampf((PX + 0.27 + 0.035 * j, PY + 0.02 + 0.01 * j, dz), r, d)

# ---------- Freileitungsmast (vorn Mitte) mit Leitungen vom Kraftwerk, vom Windrad und nach vorn zum Haus
MX, MY = -0.08, -0.62; MH = 0.62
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
            for p in eck(t)[::1]: K.append((p, e))
            K.append((Vector((mx, my, z + 0.05)), e))
    staebe('mast', K, 0.0032, STAHL); return enden, spitze
enden, spitze = mast(MX, MY, MH)
SEILE = []   # für die Echtzeit-Ansicht: Mittellinie je Seil, Punkte in Flussrichtung „zum Haus“
def seil(a, b2, durchhang, mat, rolle, dick=0.0022):
    a = Vector(a); b2 = Vector(b2); m = (a + b2) / 2 - Vector((0, 0, durchhang))
    pk = [a, (a + m) / 2 - Vector((0, 0, durchhang * 0.25)), m, (b2 + m) / 2 - Vector((0, 0, durchhang * 0.25)), b2]
    SEILE.append((rolle, pk))
    return rohr('seil', pk, dick, mat, seiten=1, teile=8)
SEIL = stoff('seil', (0.05, 0.052, 0.056), rau=0.4, metall=0.6)
# Schaltfeld am Kraftwerk (Portal) und kleiner Trafo am Windrad
portal = [Vector((PX - 0.36, PY - 0.42, 0.20)), Vector((PX - 0.24, PY - 0.42, 0.20))]
staebe('portal', [(Vector((p.x, p.y, 0)), p) for p in portal] + [(portal[0], portal[1])] + [(Vector((p.x, p.y, 0.10)), Vector((2 * PX - 0.60 - p.x, p.y, 0.20))) for p in portal], 0.004, STAHL)
kasten('trafo', (PX - 0.30, PY - 0.30, 0.04), (0.10, 0.07, 0.08), HELL, fase=0.004)
kasten('trafo_w', (WX + 0.10, WY - 0.02, 0.025), (0.06, 0.05, 0.05), HELL, fase=0.004)
for e in enden:
    rechts = e.x > MX
    if rechts: seil(e, portal[0] if e.z < MH * 0.7 else portal[1], 0.05, SEIL, 'kraftwerk')
    else: seil(e, (WX + 0.10, WY - 0.02, 0.055), 0.07, SEIL, 'wind')
    seil(e, (e.x * 1.7 - 0.10, -1.42, 0.30 + (e.z - 0.4) * 0.5), 0.07, SEIL, 'haus')
# Lichtstücke auf den Leitungen nach vorn (Strom fließt zum Haus): kurze leuchtende Stücke
for e in enden:
    a = Vector(e); b2 = Vector((e.x * 1.7 - 0.10, -1.42, 0.30 + (e.z - 0.4) * 0.5))
    for t in (0.22, 0.52, 0.82):
        def pkt(u): return a.lerp(b2, u) - Vector((0, 0, 0.07 * 4 * u * (1 - u) * 1.1))
        rohr('licht', [pkt(t - 0.035), pkt(t), pkt(t + 0.035)], 0.004, L_ORANGE, seiten=2, teile=4)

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
ziel = Vector((-0.05, 0.0, 0.56)); r = 5.9; az = math.radians(-78 + DREH); el = math.radians(13 + NEIG)
k.location = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- Umgebung EXPORT_BIN=<pfad ohne Endung>: Modell für die Echtzeit-Ansicht ausgeben statt zu rendern.
# Format wie bei Wärmepumpe und Wallbox: je Ecke 10 Bytes (Lage in mm als Int16 ×3, Normale als Int8 ×3 mit 127 = 1, Stoffnummer Uint8),
# Dreiecke ohne Index; erst die Gruppe „fest“, dann „rotor“ (Nabe, Haube, drei Blätter; dreht um die Achse der Nabe).
if os.environ.get('EXPORT_BIN'):
    ZIELDATEI = os.environ['EXPORT_BIN']
    STOFFE = ['weiss', 'hell', 'mittel', 'dunkel', 'boden', 'stahl', 'gas', 'licht_orange', 'licht_gruen', 'fenster', 'seil']
    deps = bpy.context.evaluated_depsgraph_get()
    gruppen = {'fest': bytearray(), 'rotor': bytearray()}; zahl = {}
    for o in list(sc.objects):
        if o.type not in ('MESH', 'CURVE'): continue
        mats = o.data.materials
        if not len(mats) or mats[0].name.startswith('dampf') or o.name.startswith('licht'): continue
        si = STOFFE.index(mats[0].name.split('.')[0])
        gr = 'rotor' if o.name.split('.')[0] in ('blatt', 'nabe', 'haube') else 'fest'
        oe = o.evaluated_get(deps); me = oe.to_mesh(); me.calc_loop_triangles()
        mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed(); buf = gruppen[gr]
        glatt = o.type == 'CURVE'
        for tr in me.loop_triangles:
            for kk in range(3):
                pp = mw @ me.vertices[tr.vertices[kk]].co
                nn = (nm @ Vector(tr.split_normals[kk] if (tr.use_smooth or glatt) else tr.normal)).normalized()
                buf += struct.pack('<3h3bB', *(max(-32767, min(32767, round(v * 1000))) for v in pp), *(max(-127, min(127, round(v * 127))) for v in nn), si)
        nme = o.name.split('.')[0]; zahl[nme] = zahl.get(nme, 0) + len(me.loop_triangles); oe.to_mesh_clear()
    open(ZIELDATEI + '.bin', 'wb').write(bytes(gruppen['fest']) + bytes(gruppen['rotor']))
    seile = []
    for rolle, pk in SEILE:
        li = rohr('linie', pk, 0.0, SEIL, seiten=0, teile=8); bpy.context.view_layer.update()
        lm = li.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); pts = [[round(v.co.x, 4), round(v.co.y, 4), round(v.co.z, 4)] for v in lm.vertices]
        if rolle != 'haus': pts.reverse()   # Fluss zum Haus: vom Kraftwerk bzw. Windrad zum Mast, vom Mast nach vorn
        seile.append({'rolle': rolle, 'punkte': pts}); bpy.data.objects.remove(li)
    rd = lambda v: [round(x, 4) for x in v]
    dampf = [{'ort': [round(PX + 0.20 + i * 0.105, 4), round(PY - 0.36, 4), 0.145], 'radius': 0.04, 'quelle': 'kuehlzelle'} for i in range(4)]
    dampf.append({'ort': [round(PX + 0.27, 4), round(PY + 0.02, 4), 0.886], 'radius': 0.03, 'quelle': 'schornstein'})
    kam = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
    kopf = {'stoffe': STOFFE,
            'format': {'bytes_je_ecke': 10, 'lage': 'Int16 x3, Millimeter, Versatz 0', 'normale': 'Int8 x3, 127 = 1, Versatz 6', 'stoff': 'Uint8, Versatz 9', 'reihenfolge': ['fest', 'rotor'],
                       'ecken': {kk: len(v) // 10 for kk, v in gruppen.items()}, 'bytes': sum(len(v) for v in gruppen.values())},
            'rotor': {'nabe': rd(nabe), 'achse': rd(vor), 'radius': RR, 'stellung_grad': ROTOR, 'drehsinn': 'im Uhrzeigersinn von vorn (Blick entgegen der Achse)'},
            'windring': {'mitte': rd(nabe - vor * 0.024), 'radius': 0.036, 'achse': rd(vor)},
            'seile': seile, 'dampf': dampf, 'mast': {'fuss': [MX, MY, 0], 'hoehe': MH},
            'scheibe': {'radius': 1.38, 'oben': 0.0}, 'ziel': rd(ziel), 'kamera': rd(kam), 'brennweite': 70}
    json.dump(kopf, open(ZIELDATEI + '.json', 'w'), ensure_ascii=False, indent=1)
    print('INFO ausgegeben', kopf['format']['ecken'], kopf['format']['bytes'], 'Bytes,', len(seile), 'Seile')
    for kk, v in sorted(zahl.items(), key=lambda x: -x[1])[:16]: print('  %6d  %s' % (v, kk))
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
