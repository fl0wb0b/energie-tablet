# STEP-Datei eines Herstellers (Wallbox, Laderegler, Wechselrichter) in Dreiecke umrechnen: je Bauteil ein Objekt in einer OBJ-Datei
# (Name t<Nummer>_<Bauteil>), Farben und Dreieckszahlen in einer JSON. Im Arbeitsordner des Ursprungs hieß die Datei wallbox3d/netz.py.
# Aufruf (Python mit gmsh, siehe LIESMICH.md):
#   python step_zu_obj.py <eingabe.STEP> <ausgabe.obj> <ausgabe.json> [Winkel in Grad, Vorgabe 16] [Abweichung in mm, Vorgabe 0,5] [unbenutzt]
import gmsh, sys, json, time, re
t0 = time.time()
ein, obj, js = sys.argv[1:4]
kr = float(sys.argv[4]) if len(sys.argv) > 4 else 16; kmin = float(sys.argv[5]) if len(sys.argv) > 5 else 0.5; kmax = float(sys.argv[6]) if len(sys.argv) > 6 else 8
gmsh.initialize(); gmsh.option.setNumber('General.Terminal', 0)
gmsh.option.setNumber('Geometry.OCCImportLabels', 1); gmsh.option.setString('Geometry.OCCTargetUnit', 'MM')
gmsh.option.setNumber('General.NumThreads', 8)
gmsh.model.occ.importShapes(ein); gmsh.model.occ.synchronize()
# Dreiecke aus der Darstellung des CAD-Kerns (OpenCASCADE) übernehmen statt neu zu vernetzen: robust gegen heikle Flächen.
# kr = Winkelabweichung in Grad, kmin = größte Abweichung von der Fläche in mm (kmax unbenutzt)
gmsh.option.setNumber('Mesh.StlLinearDeflectionRelative', 0)
gmsh.option.setNumber('Mesh.StlLinearDeflection', kmin)
gmsh.option.setNumber('Mesh.StlAngularDeflection', kr * 3.14159265 / 180)
gmsh.model.mesh.importStl()
print('vernetzt nach %.0f s' % (time.time() - t0))
teile = []; versatz = 0; gesamt = 0
with open(obj, 'w') as f:
    for d, t in gmsh.model.getEntities(3):
        name = gmsh.model.getEntityName(d, t).split('/')[-1] or 'teil'
        kurz = 't%02d_' % t + re.sub(r'[^A-Za-z0-9]+', '_', name)[:40]
        try: farbe = list(gmsh.model.getColor(d, t))[:3]
        except Exception: farbe = None
        karte = {}; ecken = []; drei = []
        for _, s in gmsh.model.getBoundary([(d, t)], oriented=False, recursive=False):
            typen, _, knoten = gmsh.model.mesh.getElements(2, s)
            for ty, kn in zip(typen, knoten):
                if ty != 2: continue  # nur Dreiecke
                kn = [int(k) for k in kn]
                for i in range(0, len(kn), 3):
                    idx = []
                    for k in kn[i:i + 3]:
                        if k not in karte:
                            karte[k] = len(ecken); ecken.append(k)
                        idx.append(karte[k])
                    drei.append(idx)
        if not drei: continue
        f.write('o %s\n' % kurz)
        for k in ecken:
            c = gmsh.model.mesh.getNode(k)[0]; f.write('v %.3f %.3f %.3f\n' % (c[0], c[1], c[2]))
        for a, b, c in drei: f.write('f %d %d %d\n' % (a + 1 + versatz, b + 1 + versatz, c + 1 + versatz))
        versatz += len(ecken); gesamt += len(drei)
        teile.append({'objekt': kurz, 'name': name, 'farbe': farbe, 'dreiecke': len(drei)})
json.dump(teile, open(js, 'w'), ensure_ascii=False, indent=0)
print('fertig nach %.0f s: %d Bauteile, %d Dreiecke' % (time.time() - t0, len(teile), gesamt))
for x in sorted(teile, key=lambda x: -x['dreiecke'])[:12]: print('  %7d  %s' % (x['dreiecke'], x['objekt']))
gmsh.finalize()
