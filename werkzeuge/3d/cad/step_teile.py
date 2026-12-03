# STEP-Datei eines Herstellers (im Ursprung: Victron EV Charging Station NS) lesen und die Bauteile auflisten (Name, Farbe, Maße in mm).
# Aufruf (Python mit gmsh, siehe LIESMICH.md): python step_teile.py <eingabe.STEP> <teile.json>
# Im Arbeitsordner des Ursprungs hieß die Datei wallbox3d/lesen.py.
import gmsh, sys, json, time
t0 = time.time()
gmsh.initialize(); gmsh.option.setNumber('General.Terminal', 0)
gmsh.option.setNumber('Geometry.OCCImportLabels', 1)
gmsh.option.setString('Geometry.OCCTargetUnit', 'MM')
gmsh.model.occ.importShapes(sys.argv[1]); gmsh.model.occ.synchronize()
vol = gmsh.model.getEntities(3); fl = gmsh.model.getEntities(2)
bb = gmsh.model.getBoundingBox(-1, -1)
print('Zeit %.0f s, Körper %d, Flächen %d, Gesamt (mm): x %.0f..%.0f  y %.0f..%.0f  z %.0f..%.0f' % (time.time() - t0, len(vol), len(fl), bb[0], bb[3], bb[1], bb[4], bb[2], bb[5]))
teile = []
for d, t in vol:
    b = gmsh.model.getBoundingBox(d, t); n = gmsh.model.getEntityName(d, t)
    try: c = gmsh.model.getColor(d, t)
    except Exception: c = None
    teile.append({'tag': t, 'name': n, 'farbe': list(c) if c else None, 'kasten': [round(x, 1) for x in b], 'groesse': [round(b[3] - b[0], 1), round(b[4] - b[1], 1), round(b[5] - b[2], 1)]})
json.dump({'gesamt': bb, 'teile': teile}, open(sys.argv[2], 'w'), ensure_ascii=False, indent=0)
teile.sort(key=lambda x: -x['groesse'][0] * x['groesse'][1] * x['groesse'][2])
for x in teile[:28]: print('%4d  %-62s %s  %s' % (x['tag'], x['name'][-62:], x['groesse'], x['farbe']))
gmsh.finalize()
