#!/usr/bin/env python3
"""Phase 2 (b): re-extract the CAD ground sheet (sheet 3, "GROUND FLOOR / LEVEL +3'-0\"") for every tower.

Runs inside /workspace/cad (the DWG extraction workspace, see its NOTES.md) and rewrites
data/towers/U-Tn_ground.json; the first run keeps the old files as U-Tn_ground.orig.json.

Fix: elements.py matched column layers with a case-sensitive 'COLUM' / 'SHEAR', so the structural layers drawn as
'S-Column', 'S-Column Planted' and 'S-Wall' (T3, T4, T6, T7) were dropped. Ground columns before -> after:
T1 47 -> 47, T2 50 -> 50, T3 24 -> 32, T4 0 -> 36, T5 32 -> 32, T6 0 -> 21, T7 0 -> 31.
T4 (DWG TOWER 04): the ground sheet has only structure there (S-Column 32, S-Wall 4, STAIR 10, one WALL line), so no
CAD rooms or walls exist for its ground floor. build_interior.py keeps the T3 ground core mirrored in u for the T4 core,
and uses T4's own columns. Copies of the outputs are in tools/interior/cad_ground/.

usage: cd /workspace/cad && python3 /path/to/repo/tools/interior/extract_ground.py [outdir]
"""
import json, os, shutil, sys
from collections import Counter

src = open('elements.py').read()
old = "if ('COLUM' in l or 'SHEAR' in l) and len(L)>=4:"
assert old in src, 'elements.py changed: update the column-layer patch'
src = src.replace(old, "if ('COLUM' in l.upper() or 'SHEAR' in l.upper() or l=='S-Wall') and len(L)>=4:")
exec(src)
out = sys.argv[1] if len(sys.argv) > 1 else None
for ut in sorted(FR):
    p = f'data/towers/{ut}_ground.json'
    if os.path.exists(p) and not os.path.exists(p.replace('.json', '.orig.json')): shutil.copy(p, p.replace('.json', '.orig.json'))
    o, P, tx, V = extract(3, ut)
    json.dump(o, open(p, 'w'))
    if out: os.makedirs(out, exist_ok=True); shutil.copy(p, os.path.join(out, os.path.basename(p)))
    print(ut, 'columns', len(o['columns']), dict(Counter(c['layer'] for c in o['columns'])), 'walls', len(o['walls']), 'doors', len(o['doors']))
