#!/usr/bin/env python3
"""Phase 2 (c), part 1: the full CAD ground floor of one tower, as data plus a review plot. No runtime use yet.

Reads tools/interior/cad_ground/U-Tn_ground.json (from extract_ground.py) and the tower's interior JSON (slab outline,
lobby rect, stairs, lifts), then writes tools/interior/ground_plans/Tn_ground_full.json and a PNG next to it:
  cols   column / shear-wall rects [u0, v0, u1, v1] (cm)
  rings  closed CAD WALL rings (flat cm lists): drawn as solids
  lines  open CAD WALL lines (flat cm lists): mostly one face of a double-line wall (pairing is phase 3, see AUDIT_WALLS)
  doors  door openings [ua, va, ub, vb] (cm)
  glass  GLASS / WINDOW segments (cm), the entrance screens among them
  rooms  [name, u, v, area m2] named spaces (bank, shops, supermarket, guard, utility, hall, clinic, canteen ...)
  zone   bbox (cm) of everything kept: the slab outline grown by GROW m (shops along the podium edge stay out)
usage: python3 ground_plan.py 2 [repo]
"""
import json, os, re, sys
import numpy as np

t = int(sys.argv[1]); REPO = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', '..')
GEN = os.path.join(REPO, 'tools', 'interior'); GROW = 1.5
g = json.load(open(os.path.join(GEN, 'cad_ground', f'U-T{t}_ground.json')))
d = json.load(open(os.path.join(REPO, 'public', 'models', 'seven', 'interior', f'T{t}.json')))
slab = np.array(d['slab']).reshape(-1, 2) / 100
lo, hi = slab.min(0) - GROW, slab.max(0) + GROW
inz = lambda P: bool(np.all((P >= lo) & (P <= hi)))
cm = lambda P: [int(round(x * 100)) for x in np.asarray(P).ravel()]
out = {'tower': f'T{t}', 'zone': cm([lo, hi]), 'cols': [], 'rings': [], 'lines': [], 'doors': [], 'glass': [], 'rooms': []}
for c in g['columns']:
    b = np.array(c['bbox']).reshape(2, 2)
    if inz(b): out['cols'].append(cm(b))
for w in g['walls']:
    P = np.array(w.get('poly') or w.get('line'))
    if not inz(P): continue
    (out['rings'] if 'poly' in w else out['lines']).append(cm(P))
for dd in g['doors']:
    P = np.array([dd['a'], dd['b']])
    if inz(P): out['doors'].append(cm(P))
for s in g['windows_segments']:
    P = np.array(s)
    if inz(P): out['glass'].append(cm(P))
for l in g['labels']:
    n = re.sub(r'\s+', ' ', l.get('name', '')).strip()
    u, v = l['uv']
    if lo[0] <= u <= hi[0] and lo[1] <= v <= hi[1] and not n.upper().startswith('LEVEL'):
        out['rooms'].append([re.sub(r'\s*[\d,.]+\s*Sq-ft.*', '', n), round(u, 2), round(v, 2), l.get('area_m2')])
od = os.path.join(GEN, 'ground_plans'); os.makedirs(od, exist_ok=True)
json.dump(out, open(os.path.join(od, f'T{t}_ground_full.json'), 'w'))
print({k: len(v) for k, v in out.items() if isinstance(v, list)}, [r[0] for r in out['rooms']])
try:
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle, Polygon as MP
    fig, ax = plt.subplots(figsize=(10, 12))
    S = np.vstack([slab, slab[:1]]); ax.plot(S[:, 0], S[:, 1], c='#00bcd4', lw=1)
    L = np.array(d['lobby']) / 100; ax.add_patch(Rectangle(L[:2], L[2] - L[0], L[3] - L[1], fill=False, ec='#e6194b', ls='--', lw=1))
    for c in out['cols']: c = np.array(c) / 100; ax.add_patch(Rectangle(c[:2], c[2] - c[0], c[3] - c[1], color='#911eb4', alpha=.6))
    for r in out['rings']: ax.add_patch(MP(np.array(r).reshape(-1, 2) / 100, color='k', alpha=.8))
    for l in out['lines']: P = np.array(l).reshape(-1, 2) / 100; ax.plot(P[:, 0], P[:, 1], c='k', lw=1)
    for l in out['glass']: P = np.array(l).reshape(-1, 2) / 100; ax.plot(P[:, 0], P[:, 1], c='#4363d8', lw=1.5)
    for l in out['doors']: P = np.array(l).reshape(-1, 2) / 100; ax.plot(P[:, 0], P[:, 1], c='#f58231', lw=2.5)
    for s in d['stairs']: b = np.array(s['box']) / 100; ax.add_patch(Rectangle(b[:2], b[2] - b[0], b[3] - b[1], color='#e6194b', alpha=.2))
    for r in out['rooms']: ax.text(r[1], r[2], r[0], fontsize=7, color='#087f5b', ha='center')
    ax.set_aspect('equal'); ax.invert_yaxis(); ax.set_title(f'T{t} CAD ground floor (dashed red = current padded lobby rect)')
    fig.tight_layout(); fig.savefig(os.path.join(od, f'T{t}_ground_full.png'), dpi=80)
except ImportError:
    pass
