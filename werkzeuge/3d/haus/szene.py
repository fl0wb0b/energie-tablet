# Probe für die Ansicht „Haus“ der Tablet-Anzeige: ein Haus und drei Victron MultiPlus-II 48/5000 (CAD des Herstellers) an einer Wandscheibe.
# Aufruf: blender -b --python szene.py -- <ausgabe.png> [breite] [hoehe] [proben]
# Umgebung: DREH=<Grad> schwenkt die Kamera, NEIG=<Grad> hebt sie, ROTOR=<Grad> stellt den Rotor
#           ARBEIT=<Ordner> mit dach.json (Dachzeichnung aus dem Stand) und multiplus.obj (aus werkzeuge/3d/cad/step_zu_obj.py);
#           Vorgabe: aktueller Ordner
#           EXPORT_BIN=<pfad ohne Endung>: Modell für die Echtzeit-Ansicht (<pfad>.bin, <pfad>.json) statt eines Bildes (LIESMICH.md)
# FÜR DAS EIGENE HAUS ERSETZEN: dach.json, MITTE_PX (Mitte des Hauses im Bild der Dachzeichnung), Feld 9 als Anbau, Schuppen
# (Felder außerhalb des Umrisses), Lage von Fenstern und Tür, Zahl und Art der Geräte (hier drei MultiPlus-II) – siehe LIESMICH.md.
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

walze('scheibe', (0, 0, -0.03), 0.03, 1.36, 1.38, BODEN, ecken=128, fase=0.006)

# ---------- Haus nach der Dachzeichnung der PV-Felder (dach.json aus dem Stand der Anzeige: Umriss, First, Modulfelder in Bildpunkten
# des Luftbilds): flaches Satteldach mit 8° Neigung aus blauem Blech, darauf die Module; links der Anbau mit Feld 9
ARBEIT = os.environ.get('ARBEIT', os.getcwd())   # im Ursprung lagen dach.json und multiplus.obj neben dem Skript
ZD = json.load(open(os.path.join(ARBEIT, 'dach.json')))
KPX = 0.0037                      # Szene je Bildpunkt (ein Modul ist 20 × 29 Bildpunkte ≈ 1,13 × 1,72 m → 1 m ≈ 0,053)
MITTE_PX = Vector((482, 549)); HAUS_ORT = Vector((-0.42, 0.10)); F = KPX / 0.0031   # MITTE_PX: für das eigene Haus ersetzen
DACHBLAU = stoff('dachblau', (0.02, 0.16, 0.50), rau=0.35, metall=0.6, klar=0.3)
MODUL = stoff('modul', (0.008, 0.016, 0.060), rau=0.15, klar=1.0, metall=0.4)
PUTZ = stoff('putz', (0.42, 0.42, 0.41), rau=0.8)
umriss = next(u['punkte'] for u in ZD['umrisse'] if u['art'] == 'dach'); first = next(u['punkte'] for u in ZD['umrisse'] if u['art'] == 'first')
FA = Vector(first[0]); FB = Vector(first[1]); FR = (FB - FA).normalized()
NEIGUNG = math.tan(math.radians(8)); WANDHOEHE = 0.16 * F
def abst(p): q = Vector(p) - FA; return abs(FR.x * q.y - FR.y * q.x)          # Abstand vom First in Bildpunkten
GROESSTER = max(abst(p) for p in umriss)
Z_FIRST = WANDHOEHE + GROESSTER * KPX * NEIGUNG
def ort(p, dz=0.0):                                                             # Bildpunkt → Szene (Bild unten = vorn), Höhe auf der Dachfläche
    return Vector((HAUS_ORT.x + (p[0] - MITTE_PX.x) * KPX, HAUS_ORT.y - (p[1] - MITTE_PX.y) * KPX, Z_FIRST - abst(p) * KPX * NEIGUNG + dz))
def seite(p): q = Vector(p) - FA; return FR.x * q.y - FR.y * q.x               # > 0: vorn (im Bild unter dem First)
def mit_first(poly):                                                            # Schnittpunkte der Kanten mit dem First einfügen
    aus = []
    for i, p in enumerate(poly):
        q = poly[(i + 1) % len(poly)]; aus.append(list(p)); sp, sq = seite(p), seite(q)
        if sp * sq < 0 and abs(sp) > 2 and abs(sq) > 2: t = sp / (sp - sq); aus.append([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    return aus
dachpoly = mit_first(umriss)
bm = bmesh.new()
for vorn in (True, False):
    pk = [p for p in dachpoly if (seite(p) >= -2.5 if vorn else seite(p) <= 2.5)]
    vs = [bm.verts.new(ort(p)) for p in pk]
    if len(vs) >= 3: bm.faces.new(vs)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:
    if f.normal.z < 0: f.normal_flip()
me = bpy.data.meshes.new('dach'); bm.to_mesh(me); bm.free(); dach = bpy.data.objects.new('dach', me); sc.collection.objects.link(dach)
so = dach.modifiers.new('dick', 'SOLIDIFY'); so.thickness = 0.012; so.offset = -1
fertig(dach, DACHBLAU)
# Wände: Umriss um den Dachüberstand nach innen gerückt, oben bis unter das Dach
cx = sum(p[0] for p in umriss) / len(umriss); cy = sum(p[1] for p in umriss) / len(umriss)
innen = mit_first([[cx + (p[0] - cx) * 0.955, cy + (p[1] - cy) * 0.955] for p in umriss])
bm = bmesh.new()
for i, p in enumerate(innen):
    q = innen[(i + 1) % len(innen)]; a0 = ort(p, -0.006); b0 = ort(q, -0.006)
    bm.faces.new([bm.verts.new((a0.x, a0.y, 0)), bm.verts.new((b0.x, b0.y, 0)), bm.verts.new(b0), bm.verts.new(a0)])
me = bpy.data.meshes.new('wand'); bm.to_mesh(me); bm.free(); wd = bpy.data.objects.new('hauswand', me); sc.collection.objects.link(wd); fertig(wd, PUTZ)
# Module: je Feld ein Raster aus Rechtecken auf der Dachfläche
ZB, ZH, ZA = ZD['zelle']['b'], ZD['zelle']['h'], ZD['zelle']['abstand']
def innerhalb(p, poly):
    drin = False
    for i in range(len(poly)):
        a2, b2 = poly[i], poly[(i + 1) % len(poly)]
        if (a2[1] > p[1]) != (b2[1] > p[1]) and p[0] < (b2[0] - a2[0]) * (p[1] - a2[1]) / (b2[1] - a2[1]) + a2[0]: drin = not drin
    return drin
bm = bmesh.new(); anbau = []
for t in ZD['teile']:
    mb, mh = (ZB, ZH) if t['lage'] == 'hoch' else (ZH, ZB); w = math.radians(t['winkel']); cw, sw = math.cos(w), math.sin(w)
    for r_ in range(t['reihen']):
        for c_ in range(t['spalten']):
            ox = (c_ - (t['spalten'] - 1) / 2) * (mb + ZA); oy = (r_ - (t['reihen'] - 1) / 2) * (mh + ZA)
            eck = [[t['mitte'][0] + (ox + dx) * cw - (oy + dy) * sw, t['mitte'][1] + (ox + dx) * sw + (oy + dy) * cw] for dx, dy in ((-mb / 2, -mh / 2), (mb / 2, -mh / 2), (mb / 2, mh / 2), (-mb / 2, mh / 2))]
            mitte_m = [sum(e[0] for e in eck) / 4, sum(e[1] for e in eck) / 4]
            if innerhalb(mitte_m, umriss): f = bm.faces.new([bm.verts.new(ort(e, 0.004)) for e in eck][::-1])
            elif t['feld'] == 9: anbau.append(eck)   # Feld 9 liegt auf dem Anbau: für das eigene Haus ersetzen
            # Felder auf dem Schuppen im Garten gehören nicht zum Haus
ANBAU_Z = 0.125 * F
for eck in anbau: bm.faces.new([bm.verts.new((HAUS_ORT.x + (e[0] - MITTE_PX.x) * KPX, HAUS_ORT.y - (e[1] - MITTE_PX.y) * KPX, ANBAU_Z + 0.004)) for e in eck][::-1])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:
    if f.normal.z < 0: f.normal_flip()
me = bpy.data.meshes.new('module'); bm.to_mesh(me); bm.free(); mo = bpy.data.objects.new('module', me); sc.collection.objects.link(mo); fertig(mo, MODUL)
# Anbau links: flaches Dach auf vier Pfosten unter Feld 9
if anbau:
    xs = [HAUS_ORT.x + (e[0] - MITTE_PX.x) * KPX for q in anbau for e in q]; ys = [HAUS_ORT.y - (e[1] - MITTE_PX.y) * KPX for q in anbau for e in q]
    kasten('anbaudach', ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, ANBAU_Z - 0.004), (max(xs) - min(xs) + 0.02, max(ys) - min(ys) + 0.02, 0.008), DUNKEL)
    for px_ in (min(xs) + 0.01, max(xs) - 0.01):
        for py_ in (min(ys) + 0.01, max(ys) - 0.01): kasten('pfosten', (px_, py_, ANBAU_Z / 2 - 0.004), (0.008, 0.008, ANBAU_Z - 0.008), STAHL)
# Fenster und Tür: leuchten warm (Lage frei gewählt – die Fassade kennt die Zeichnung nicht)
def wandstelle(i, t, z, breit, hoch, mat, name='fenster'):
    p = Vector(innen[i]); q = Vector(innen[(i + 1) % len(innen)]); m2 = p.lerp(q, t); a0 = ort(m2); ri = (ort(q) - ort(p)); ri.z = 0; ri.normalize()
    aussen = Vector((ri.y, -ri.x, 0))
    if aussen.dot(Vector((a0.x, a0.y, 0)) - Vector((HAUS_ORT.x + (cx - MITTE_PX.x) * KPX, HAUS_ORT.y - (cy - MITTE_PX.y) * KPX, 0))) < 0: aussen = -aussen
    bpy.ops.mesh.primitive_cube_add(size=1, location=(a0.x + aussen.x * 0.003, a0.y + aussen.y * 0.003, z)); o = bpy.context.object; o.name = name; o.scale = (breit, 0.005, hoch)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.rotation_euler = (0, 0, math.atan2(ri.y, ri.x)); o.select_set(False); fertig(o, mat); return a0, aussen
kanten = sorted(range(len(innen)), key=lambda i: -(ort(innen[i]).y + ort(innen[(i + 1) % len(innen)]).y))   # hinten zuerst
vorn_i = kanten[-1]                                                               # vorderste Wand (zur Kamera)
for t in (0.12, 0.30, 0.70, 0.88): wandstelle(vorn_i, t, 0.085 * F, 0.085 * F, 0.07 * F, L_WARM)
wandstelle(vorn_i, 0.50, 0.062 * F, 0.05 * F, 0.115 * F, DACH, 'tuer'); wandstelle(vorn_i, 0.50, 0.10 * F, 0.022 * F, 0.022 * F, L_WARM, 'tuerlicht')
rechts_i = [i for i in range(len(innen)) if ort(innen[i]).x > HAUS_ORT.x + 0.2 and ort(innen[(i + 1) % len(innen)]).x > HAUS_ORT.x + 0.2]
for i in rechts_i:
    lang = (ort(innen[i]) - ort(innen[(i + 1) % len(innen)])).length
    if lang > 0.25:
        for t in ((0.25, 0.75) if lang < 0.5 else (0.2, 0.5, 0.8)): wandstelle(i, t, 0.085 * F, 0.075 * F, 0.07 * F, L_WARM)

# ---------- Drei MultiPlus-II 48/5000 aus der CAD-Datei des Herstellers (multiplus.obj aus netz.py) an einer Wandscheibe rechts vorn
vorher = set(sc.objects)
bpy.ops.wm.obj_import(filepath=os.path.join(ARBEIT, 'multiplus.obj'), forward_axis='Y', up_axis='Z')
cad = [o for o in sc.objects if o not in vorher and o.type == 'MESH']
METALL = stoff('metall', (0.42, 0.43, 0.45), rau=0.3, metall=1.0)
for o in cad:
    n = o.name.lower()
    m = VBLAU if ('front_cover' in n or n.endswith('_teil')) else SCHILD if 'sticker' in n else PLAST if ('corner' in n or 'service_cover' in n or 'gland' in n or 'strain' in n or 'switch' in n) else STAHL if 'wall_mount' in n else METALL
    o.data.materials.clear(); o.data.materials.append(m)
EXPORT = os.environ.get('EXPORT_BIN')
if EXPORT:
    # Echtzeit: Schrauben, Bolzen und Innenleben weglassen; unbenannte Teile nur behalten, wenn von außen etwas von ihnen zu sehen ist
    # (ganzes Teil bleibt oder fällt – es wird nichts aus einem Teil herausgeschnitten); dann ebene Flächen zusammenfassen und reduzieren
    from mathutils.bvhtree import BVHTree
    WEG = ('pan_cross', 'self_clinching', 'stud', 'hex_nut', 'afstandhouder', 'trafo', 'fan', 'ledpcb', 'isopcb', 'kabel_oog', 'dividerplate')
    for o in list(cad):
        if any(w in o.name.lower() for w in WEG): cad.remove(o); bpy.data.objects.remove(o)
    # Gehäuse, Frontdeckel, Servicedeckel und Schild als saubere Kästen genau nach den Grenzen der CAD-Teile (mm): die Teile selbst
    # haben zusammen über 300 000 Dreiecke und verziehen sich beim Reduzieren. Eckstücke, Verschraubungen, Wandhalter bleiben CAD.
    import numpy as np
    def grenzen(objs):
        mi = np.array([1e9] * 3); ma = -mi
        for o in objs:
            co = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            mi = np.minimum(mi, co.min(axis=0)); ma = np.maximum(ma, co.max(axis=0))
        return mi, ma
    def nachbau(name, teil, mat, fase, vor=0.0, mind=0.0, vorn=None, schmal=0.0, oben=0.0):
        objs = [o for o in cad if teil in o.name.lower()]; mi, ma = grenzen(objs)
        if vorn is not None: mi[1] = max(mi[1], vorn)   # vordere Ebene (y) begrenzen
        mi[0] += schmal; ma[0] -= schmal; ma[2] -= oben
        for o in objs: cad.remove(o); bpy.data.objects.remove(o)
        mass = [float(ma[i] - mi[i]) for i in range(3)]; mitte_ = [float(ma[i] + mi[i]) / 2 for i in range(3)]
        if mass[1] < mind: mass[1] = mind
        mitte_[1] -= vor
        print('INFO Nachbau %-14s Maße %s Mitte %s' % (name, [round(x, 1) for x in mass], [round(x, 1) for x in mitte_]))
        k = kasten(name, mitte_, mass, mat, fase=fase, teile=4); cad.append(k)
    # Die Grenzen des Frontdeckels reichen wegen der Wulst oben 7 mm vor seine Frontfläche; die Fläche liegt beim Schild (y −129,4).
    # Das Gehäuse dahinter endet vorn hinter dem Servicedeckel und ist seitlich etwas schmaler als die Deckel.
    nachbau('gehaeuse', '_teil', VBLAU, 3.0, vorn=-118.0, schmal=7.0, oben=5.0)
    nachbau('frontdeckel', 'front_cover', VBLAU, 9.0, vorn=-129.4, schmal=4.0, oben=4.0)   # Eckstücke stehen etwas über
    nachbau('servicedeckel', 'service_cover', PLAST, 4.0)
    nachbau('schild', 'sticker', SCHILD, 0.0, vor=0.4, mind=1.0)
    ZIELE = (('corner', 700), ('gland', 90), ('strain', 40), ('wall_mount', 160), ('switch', 30))
    summe = 0
    for o in cad:
        if o.name.split('.')[0] in ('gehaeuse', 'frontdeckel', 'servicedeckel', 'schild'): summe += len(o.data.polygons) * 2; continue
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.02); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
        d1 = o.modifiers.new('eben', 'DECIMATE'); d1.decimate_type = 'DISSOLVE'; d1.angle_limit = math.radians(2); bpy.ops.object.modifier_apply(modifier='eben')
        t3 = o.modifiers.new('drei', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='drei')
        n = len(o.data.polygons); zl = next((z for k, z in ZIELE if k in o.name.lower()), 100)
        if n > zl:
            d2 = o.modifiers.new('weniger', 'DECIMATE'); d2.ratio = zl / n; bpy.ops.object.modifier_apply(modifier='weniger')
        o.select_set(False); summe += len(o.data.polygons)
        print('INFO   %6d → %5d  %.2f  %s' % (n, len(o.data.polygons), o.get('anteil', -1), o.name[:44]))
    print('INFO MultiPlus vereinfacht:', len(cad), 'Teile,', summe, 'Dreiecke')
bpy.ops.object.select_all(action='DESELECT')
for o in cad: o.select_set(True)
bpy.context.view_layer.objects.active = cad[0]; bpy.ops.object.join(); mp = bpy.context.object; mp.name = 'multiplus'
bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
mp.select_set(False)
S = 0.78; WXm, WYm = 0.80, -0.30; ABST = 0.29
kasten('wandstueck', (WXm, WYm + 0.035, 0.33), (0.94, 0.05, 0.66), stoff('wand', (0.028, 0.029, 0.032), rau=0.8), fase=0.01)
# CAD (mm): Breite x −171…151, Rückseite y +8, Unterkante z −20
mp.data.transform(Matrix.Scale(0.001 * S, 4) @ Matrix.Translation((10, -8, 20)))
geraete = []
for i in range(3):
    o = mp if i == 0 else bpy.data.objects.new('multiplus', mp.data)
    if i: sc.collection.objects.link(o)
    o.matrix_world = Matrix.Translation((WXm + (i - 1) * ABST, WYm + 0.010, 0.15)); geraete.append(o)
    # Lampe „Inverter an“ im Schild
    walze('lampe', (WXm + (i - 1) * ABST - 0.075 * S, WYm + 0.010 - 0.1385 * S, 0.15 + 0.240 * S), 0.003, 0.005, 0.005, L_GRUEN, ecken=16, achse=(0, -1, 0))

# ---------- Leitungen: von jedem Gerät unten heraus, gebündelt zum Haus (Lichtstücke: Strom fließt ins Haus)
ek = ort(innen[(vorn_i) % len(innen)]) if ort(innen[vorn_i]).x > ort(innen[(vorn_i + 1) % len(innen)]).x else ort(innen[(vorn_i + 1) % len(innen)])
ecke = Vector((ek.x + 0.004, ek.y + 0.10, 0.05))
KABELLISTE = []   # Mittellinien in Flussrichtung: Gerät → Haus; Speicher → Gerät
for i in range(3):
    gx = WXm + (i - 1) * ABST
    a = Vector((gx - 0.04 * S, WYm - 0.06, 0.14))
    pk = [a, a + Vector((0, 0, -0.07)), Vector((gx - 0.06, WYm - 0.12, 0.02)), Vector((0.50 - 0.03 * i, -0.56 - 0.04 * i, 0.018)), Vector((ecke.x + 0.10, ecke.y - 0.03 * i, 0.018)), Vector((ecke.x + 0.03, ecke.y - 0.03 * i, 0.03)), ecke + Vector((0, -0.03 * i, 0))]
    rohr('hauskabel', pk, 0.008, KABEL, seiten=2, teile=10); KABELLISTE.append(('haus', pk, 0.008))
    aa = Vector(pk[2]); bb = Vector(pk[3]); t0 = 0.25 + 0.18 * i
    rohr('licht', [aa.lerp(bb, t0), aa.lerp(bb, t0 + 0.09), aa.lerp(bb, t0 + 0.18)], 0.011, L_NIMMT, seiten=2, teile=4)
    # dickes Batteriekabel nach vorn aus dem Bild
    b0 = Vector((gx + 0.05 * S, WYm - 0.06, 0.14))
    pb = [b0, b0 + Vector((0, 0, -0.07)), Vector((gx + 0.05, WYm - 0.20, 0.02)), Vector((gx * 0.85 + 0.12, -0.80, 0.02)), Vector((gx * 0.7 + 0.12, -1.30, 0.02))]
    rohr('batteriekabel', pb, 0.010, KABEL, seiten=2, teile=10); KABELLISTE.append(('speicher', pb[::-1], 0.010))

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
ziel = Vector((0.0, 0.0, 0.20)); r = 5.1; az = math.radians(-76 + DREH); el = math.radians(28 + NEIG)
k.location = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
k.rotation_euler = (ziel - k.location).to_track_quat('-Z', 'Y').to_euler()

# ---------- Umgebung EXPORT_BIN=<pfad ohne Endung>: Modell für die Echtzeit-Ansicht (Format wie bei den anderen 3D-Ansichten).
# Gruppe „fest“: Scheibe, Haus, Wandscheibe, Kabel, Lampen. Gruppe „geraet“: ein MultiPlus im eigenen Ursprung (Unterkante hinten Mitte),
# er wird dreimal gezeichnet (Orte in der JSON).
if EXPORT:
    STOFFE = ['boden', 'dachblau', 'modul', 'putz', 'dunkel', 'stahl', 'fenster', 'dach', 'wand', 'blau', 'kunststoff', 'schild', 'metall', 'kabel', 'licht_gruen']
    deps = bpy.context.evaluated_depsgraph_get(); gruppen = {'fest': bytearray(), 'geraet': bytearray()}; zahl = {}
    for o in list(sc.objects):
        if o.type not in ('MESH', 'CURVE') or o.name.startswith('licht'): continue
        if o in geraete and o is not geraete[0]: continue
        istg = o is geraete[0]; buf = gruppen['geraet' if istg else 'fest']
        oe = o.evaluated_get(deps); me = oe.to_mesh(); me.calc_loop_triangles()
        mw = Matrix.Identity(4) if istg else o.matrix_world; nm = mw.to_3x3().inverted().transposed(); glatt = o.type == 'CURVE'
        mats = [m.name.split('.')[0] for m in o.data.materials]
        for tr in me.loop_triangles:
            si = STOFFE.index(mats[tr.material_index] if tr.material_index < len(mats) else mats[0])
            for kk in range(3):
                pp = mw @ me.vertices[tr.vertices[kk]].co
                nn = (nm @ Vector(tr.split_normals[kk] if (tr.use_smooth or glatt) else tr.normal)).normalized()
                buf += struct.pack('<3h3bB', *(max(-32767, min(32767, round(v * 1000))) for v in pp), *(max(-127, min(127, round(v * 127))) for v in nn), si)
        nme = o.name.split('.')[0][:14]; zahl[nme] = zahl.get(nme, 0) + len(me.loop_triangles); oe.to_mesh_clear()
    open(EXPORT + '.bin', 'wb').write(bytes(gruppen['fest']) + bytes(gruppen['geraet']))
    rd = lambda v: [round(x, 4) for x in v]
    kabel = []
    for rolle, pk, dick in KABELLISTE:
        li = rohr('linie', pk, 0.0, KABEL, seiten=0, teile=10); bpy.context.view_layer.update()
        lm = li.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        kabel.append({'rolle': rolle, 'dicke': dick, 'punkte': [rd(v.co) for v in lm.vertices]}); bpy.data.objects.remove(li)
    kam = ziel + Vector((r * math.cos(el) * math.cos(az), r * math.cos(el) * math.sin(az), r * math.sin(el)))
    kopf = {'stoffe': STOFFE,
            'format': {'bytes_je_ecke': 10, 'lage': 'Int16 x3, Millimeter, Versatz 0', 'normale': 'Int8 x3, 127 = 1, Versatz 6', 'stoff': 'Uint8, Versatz 9', 'reihenfolge': ['fest', 'geraet'],
                       'ecken': {kk: len(v) // 10 for kk, v in gruppen.items()}, 'bytes': sum(len(v) for v in gruppen.values())},
            'geraete': [rd(g.matrix_world.translation) for g in geraete], 'geraet': {'massstab': S, 'breite': round(0.322 * S, 4), 'hoehe': round(0.565 * S, 4), 'tiefe': round(0.149 * S, 4)},
            'lampen': [[round(WXm + (i - 1) * ABST - 0.075 * S, 4), round(WYm + 0.010 - 0.1385 * S, 4), round(0.15 + 0.240 * S, 4)] for i in range(3)],
            'kabel': kabel, 'haus': {'first_hoehe': round(Z_FIRST, 4), 'wandhoehe': round(WANDHOEHE, 4), 'mitte': rd(ort([cx, cy]))},
            'wand': {'mitte': [WXm, round(WYm + 0.035, 4), 0.33], 'breite': 0.94, 'hoehe': 0.66, 'tiefe': 0.05},
            'scheibe': {'radius': 1.38, 'oben': 0.0}, 'ziel': rd(ziel), 'kamera': rd(kam), 'brennweite': 70}
    json.dump(kopf, open(EXPORT + '.json', 'w'), ensure_ascii=False, indent=1)
    print('INFO ausgegeben', kopf['format']['ecken'], kopf['format']['bytes'], 'Bytes,', len(kabel), 'Kabel')
    for kk, v in sorted(zahl.items(), key=lambda x: -x[1])[:14]: print('  %6d  %s' % (v, kk))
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
