#!/usr/bin/env python3
"""PR-7: furniture for one trial floor (Oasis T2, typical plan; shown on floors 9-11) -> public/models/seven/interior/furniture_T2.json

Inputs: repo public/models/seven/interior/T2.json (plan typ: walls, lines, cols, wins, doors, leaves, rooms, hall; tower-local
cm) and the DWG segments /workspace/cad/segs.pkl (layers FURNITURE and KITCHEN COUNTER on the 7th-12th floor sheet, mapped to
tower-local metres with data/index.json dwg_to_local plus CAD_FIT, as build_interior.py does).

The DWG has no furniture blocks (no INSERTs in the tower, checked with ezdxf): FURNITURE holds only wardrobe front lines
(1.52 m, in every W/R and Dress) and kitchen counter edge polylines; KITCHEN COUNTER two counter outlines. So:
  - wardrobes and kitchen counters come from those DWG lines (0.6 m deep on the wall side of each line);
  - the rest is placed by room label (Bed Room, Lounge, Kitchen, Bath, Powder, W/R, Dress): each label's room is flooded on a
    0.1 m raster of the plan (walls, wall lines, columns, windows and door lines block), and each piece goes where its
    footprint (plus its clearance in front) is free, its back against a wall, outside every door swing zone (the swing side
    of a leaf: a square the door's width; the other side 0.6 m), scored per type (bed head far from the door, sofa on the
    longest free wall, WC far from the door, ...).
Output items: {t: type, u, v (centre, cm), a (deg: the item's front faces (sin a, cos a) in (u, v)... see FORMAT.md), w, d (cm),
room, flat}.
"""
import json, math, pickle, sys, os
import numpy as np
from scipy import ndimage

REPO = sys.argv[1] if len(sys.argv) > 1 else '/workspace/walkshell/impl/repo'
CAD = '/workspace/cad'
T = 'T2'
FIT = (0.05, 0.125)   # CAD_FIT['T2'] (build_interior.py)
FLOORS = [9, 10, 11]
C = 0.1

d = json.load(open(f'{REPO}/public/models/seven/interior/{T}.json'))
P = d['plans']['typ']
M = lambda x: x / 100.0
slab = np.array(d['slab']).reshape(-1, 2) / 100.0
u0, v0 = slab.min(0) - 1; u1, v1 = slab.max(0) + 1
NU, NV = int((u1 - u0) / C) + 1, int((v1 - v0) / C) + 1
def ij(u, v): return int((u - u0) / C), int((v - v0) / C)
def cen(i, j): return u0 + (i + 0.5) * C, v0 + (j + 0.5) * C

from matplotlib.path import Path
UU, VV = np.meshgrid(u0 + (np.arange(NU) + 0.5) * C, v0 + (np.arange(NV) + 0.5) * C)
PTS = np.stack([UU.ravel(), VV.ravel()], 1)
def poly_mask(poly):
    poly = np.asarray(poly); lo = poly.min(0) - C; hi = poly.max(0) + C
    sel = (PTS[:, 0] > lo[0]) & (PTS[:, 0] < hi[0]) & (PTS[:, 1] > lo[1]) & (PTS[:, 1] < hi[1])
    m = np.zeros(len(PTS), bool)
    if sel.any(): m[sel] = Path(poly).contains_points(PTS[sel], radius=1e-9)
    return m.reshape(NV, NU)
def seg_poly(a, b, w):
    a = np.asarray(a, float); b = np.asarray(b, float); t = b - a; L = np.hypot(*t) or 1e-6; t /= L; n = np.array([-t[1], t[0]]) * w / 2
    a2 = a - t * w / 2; b2 = b + t * w / 2
    return [a2 + n, b2 + n, b2 - n, a2 - n]

wall = ~poly_mask(slab)
outside = ndimage.binary_dilation(wall, iterations=2)   # the facade band: the GLB glazing / sliders run along it
for w in P['walls']: wall |= poly_mask(np.array(w).reshape(-1, 2) / 100.0)
for l in P['lines']: wall |= poly_mask(seg_poly(np.array(l[:2]) / 100, np.array(l[2:]) / 100, 0.12))
win = np.zeros_like(wall)
for w in P['wins']: win |= poly_mask(seg_poly(np.array(w[:2]) / 100, np.array(w[2:]) / 100, 0.3))
wall |= win
for c in P['cols']: wall |= poly_mask([[M(c[0]), M(c[1])], [M(c[2]), M(c[1])], [M(c[2]), M(c[3])], [M(c[0]), M(c[3])]])
closed = wall.copy()
keep = np.zeros_like(wall)
for k, dr in enumerate(P['doors']):
    a = np.array(dr[:2]) / 100; b = np.array(dr[2:]) / 100
    closed |= poly_mask(seg_poly(a, b, 0.15))
    t = b - a; L = np.hypot(*t); n = np.array([-t[1], t[0]]) / L
    lf = P['leaves'][k] if k < len(P['leaves']) else None
    for s in (1, -1):
        depth = L + 0.15 if (lf is None or lf[1] == s) else 0.6
        if lf is None: depth = 0.9
        keep |= poly_mask([a, b, b + n * s * depth, a + n * s * depth])
    # the jambs: 0.15 m either end
    keep |= poly_mask(seg_poly(a, b, 0.3)) & ~closed

# ---- DWG furniture lines ----
D = pickle.load(open(f'{CAD}/segs.pkl', 'rb'))
TW = json.load(open(f'{CAD}/data/index.json'))['towers']['U-T2']['dwg_to_local']
c0 = np.array(TW['c0']); phi = TW['phi_rad']; off = np.array(TW['off'])
def loc(Pp):
    q = (Pp - c0) * 0.0254; u = q[:, 0] * math.cos(phi) + q[:, 1] * math.sin(phi); w = -q[:, 0] * math.sin(phi) + q[:, 1] * math.cos(phi)
    return np.stack([u, -w], 1) - off + np.array(FIT)
cad = []
for r in D['polys']:
    if r[0] not in ('FURNITURE', 'KITCHEN COUNTER'): continue
    m = r[4].mean(0)
    if not (92698 < m[0] < 99898 and 26036 < m[1] < 32744): continue
    L = loc(r[4]); cm = L.mean(0)
    if abs(cm[0]) > 22 or abs(cm[1]) > 26: continue
    cad.append((r[0], L))

# ---- rooms ----
lab, nlab = ndimage.label(~closed)
rooms = []
for name, ru, rv in P['rooms']:
    i, j = ij(M(ru), M(rv))
    if not (0 <= i < NU and 0 <= j < NV): continue
    k = lab[j, i]
    if k == 0:
        # label on a line: nearest open cell within 0.3 m
        sub = lab[max(0, j - 3):j + 4, max(0, i - 3):i + 4]; nz = sub[sub > 0]
        if not len(nz): continue
        k = np.bincount(nz).argmax()
    rooms.append(dict(name=name, u=M(ru), v=M(rv), k=int(k)))
# regions holding several labels (doorless openings: lounge + bedroom, bath + terrace) are split between the labels by
# nearest label point, so each piece stays in its own room
from collections import deque
def geo_dist(R_, i0, j0):
    D = np.full(R_.shape, np.inf); jlo_, ilo_ = np.argwhere(R_).min(0); jhi_, ihi_ = np.argwhere(R_).max(0)
    if not R_[j0, i0]:
        c_ = np.argwhere(R_[max(0, j0 - 3):j0 + 4, max(0, i0 - 3):i0 + 4])
        if not len(c_): return D
        j0, i0 = max(0, j0 - 3) + c_[0][0], max(0, i0 - 3) + c_[0][1]
    D[j0, i0] = 0; q = deque([(j0, i0)])
    while q:
        j, i = q.popleft(); d = D[j, i] + 1
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            y, x = j + dj, i + di
            if jlo_ <= y <= jhi_ and ilo_ <= x <= ihi_ and R_[y, x] and D[y, x] > d: D[y, x] = d; q.append((y, x))
    return D
_byk = {}
for r in rooms: _byk.setdefault(r['k'], []).append(r)
_jj, _ii = np.mgrid[0:NV, 0:NU]; _cu = u0 + (_ii + 0.5) * C; _cv = v0 + (_jj + 0.5) * C
for k_, rs in _byk.items():
    if len(rs) < 2: continue
    R_ = lab == k_
    # geodesic (walking) distance from each label inside the region: the split falls at the openings between rooms
    dd_ = np.stack([geo_dist(R_, *ij(r['u'], r['v'])) for r in rs])
    near_ = dd_.argmin(0)
    for x_, r in enumerate(rs):
        nlab += 1; lab[R_ & (near_ == x_)] = nlab; r['k'] = nlab
areas = ndimage.sum(np.ones_like(lab), lab, index=np.arange(nlab + 1)) * C * C
# flats: the entry doors (flats list) -> region of the flat side; rooms get the flat of the nearest entry door (geodesic is
# overkill here: plan distance to the door midpoint, the flats are compact)
entries = []
for di, fl in P['flats']:
    dr = P['doors'][di]; entries.append((fl, (M(dr[0]) + M(dr[2])) / 2, (M(dr[1]) + M(dr[3])) / 2))
# flats: every non-wall cell connected to the inside of an entry door with only the entry doors closed (the hall is the
# component holding the PR-6 hall rects); fallback the nearest entry door
ent_closed = wall.copy()
for di, fl in P['flats']:
    dr = P['doors'][di]; ent_closed |= poly_mask(seg_poly(np.array(dr[:2]) / 100, np.array(dr[2:]) / 100, 0.2))
flab, _ = ndimage.label(~ent_closed)
hallk = set()
for h in P['hall']:
    i, j = ij((M(h[0]) + M(h[2])) / 2, (M(h[1]) + M(h[3])) / 2)
    if 0 <= i < NU and 0 <= j < NV and flab[j, i]: hallk.add(flab[j, i])
comp2flat = {}
for di, fl in P['flats']:
    dr = P['doors'][di]; a_ = np.array(dr[:2]) / 100; b_ = np.array(dr[2:]) / 100; mid = (a_ + b_) / 2; t_ = (b_ - a_) / np.hypot(*(b_ - a_)); n_ = np.array([-t_[1], t_[0]])
    for s_ in (1, -1):
        i, j = ij(*(mid + n_ * s_ * 0.4)); k_ = flab[j, i]
        if k_ and k_ not in hallk: comp2flat.setdefault(k_, fl)
def flat_of(u, v):
    i, j = ij(u, v)
    for dj in (0, -1, 1, -2, 2):
        for di_ in (0, -1, 1, -2, 2):
            if 0 <= i + di_ < NU and 0 <= j + dj < NV:
                k_ = flab[j + dj, i + di_]
                if k_ in comp2flat: return comp2flat[k_]
    return min(entries, key=lambda e: (e[1] - u) ** 2 + (e[2] - v) ** 2)[0]

occ = np.zeros_like(wall)
items = []
unplaced = []
def free_mask(k): return (lab == k) & ~keep & ~occ

def place(k, t, w, dd, front=0.0, score=None, wall_back=True, room=None, extra=None, side_clear=0.0, near_to=None, maxd=4.0):
    """Best spot in region k for a w x dd piece (m) with `front` m of free floor ahead and side_clear on both ends."""
    F = free_mask(k); R = (lab == k)
    if not F.any(): return None
    ii = np.argwhere(R); jlo, ilo = ii.min(0); jhi, ihi = ii.max(0)
    best = None
    for a in (0, 90, 180, 270):
        # local x along width, z along depth; front = +z. a: front direction (sin a, cos a) in (u, v)
        fu, fv = math.sin(math.radians(a)), math.cos(math.radians(a))
        ex = (w + 2 * side_clear) if a in (0, 180) else (dd + front); ey = (dd + front) if a in (0, 180) else (w + 2 * side_clear)
        nx, ny = int(round(ex / C)), int(round(ey / C))
        if nx < 1 or ny < 1: continue
        S = np.pad(np.cumsum(np.cumsum(F.astype(np.int32), 0), 1), ((1, 0), (1, 0)))
        for j in range(jlo, jhi - ny + 2):
            for i in range(ilo, ihi - nx + 2):
                s = S[j + ny, i + nx] - S[j, i + nx] - S[j + ny, i] + S[j, i]
                if s < nx * ny: continue
                # body rect (without front clearance) back edge against a wall
                cu, cv = u0 + (i + nx / 2) * C, v0 + (j + ny / 2) * C
                # body centre: shift back by front/2 against the front direction
                bu, bv = cu - fu * front / 2, cv - fv * front / 2
                if near_to is not None and math.hypot(bu - near_to[0], bv - near_to[1]) > maxd: continue
                if wall_back:
                    # cells just behind the back edge
                    hu, hv = bu - fu * (dd / 2 + 0.06), bv - fv * (dd / 2 + 0.06)
                    tu, tv = fv, -fu   # along the width
                    n_b = 0; n_w = 0; n_g = 0
                    for q in np.linspace(-w / 2 + 0.05, w / 2 - 0.05, 7):
                        pi, pj = ij(hu + tu * q, hv + tv * q)
                        n_b += 1
                        if 0 <= pi < NU and 0 <= pj < NV: n_w += bool(closed[pj, pi]); n_g += bool(win[pj, pi] or outside[pj, pi])
                        else: n_w += 1
                    # the back on a solid wall, never on glazing (windows / balcony sliders)
                    if n_w < n_b or n_g > 1: continue
                sc = score(bu, bv, a) if score else 0
                if best is None or sc > best[0]: best = (sc, bu, bv, a, i, j, nx, ny)
    if best is None: return None
    sc, bu, bv, a, i, j, nx, ny = best
    occ[j:j + ny, i:i + nx] = True
    it = dict(t=t, u=round(bu * 100), v=round(bv * 100), a=a, w=round(w * 100), d=round(dd * 100), room=room)
    if extra: it.update(extra)
    items.append(it)
    return it

def doors_of(k):
    out = []
    R = ndimage.binary_dilation(lab == k, iterations=3)
    for dr in P['doors']:
        mu, mv = (M(dr[0]) + M(dr[2])) / 2, (M(dr[1]) + M(dr[3])) / 2
        i, j = ij(mu, mv)
        if 0 <= i < NU and 0 <= j < NV and R[j, i]: out.append((mu, mv))
    return out
def far_from(ds, wgt=1.0):
    return lambda u, v, a: wgt * (min((u - x) ** 2 + (v - y) ** 2 for x, y in ds) ** 0.5 if ds else 0)

# ---- 1. DWG lines: wardrobes and kitchen counters ----
def wall_side(a, b, depth):
    t = b - a; L = np.hypot(*t); n = np.array([-t[1], t[0]]) / L
    sc = []
    for s in (1, -1):
        m = poly_mask([a, b, b + n * s * (depth + 0.15), a + n * s * (depth + 0.15)]); sc.append(closed[m].mean() if m.any() else 1)
    # the side whose strip runs into more wall at depth + 0.15 (the piece sits between the line and that wall)
    s = 1 if sc[0] >= sc[1] else -1
    return n * s, L
cad_used = 0
for layer, L in cad:
    segs = list(zip(L[:-1], L[1:]))
    for a, b in segs:
        Ls = np.hypot(*(b - a))
        if Ls < 0.5: continue
        ax_u = abs(b[0] - a[0]) > abs(b[1] - a[1])
        mid = (a + b) / 2; i, j = ij(*mid)
        # which room is this line in (sample 0.3 m both sides)
        t = (b - a) / Ls; n = np.array([-t[1], t[0]])
        ks = [lab[ij(*(mid + n * s * 0.3))[1], ij(*(mid + n * s * 0.3))[0]] for s in (1, -1)]
        names = {}
        for r in rooms: names.setdefault(r['k'], r['name'])
        wr = any(names.get(k, '') in ('W/R', 'Dress') for k in ks)
        kit = layer == 'KITCHEN COUNTER' or any(names.get(k, '') == 'Kitchen' for k in ks) or Ls > 1.8
        depth = 0.6
        nn, _ = wall_side(a, b, depth)
        # the piece: between the line and the wall behind it; front faces -nn
        cu, cv = mid + nn * depth / 2
        fu, fv = -nn
        a_deg = int(round(math.degrees(math.atan2(fu, fv)) / 90.0)) * 90 % 360
        k = lab[ij(cu, cv)[1], ij(cu, cv)[0]]
        # FURNITURE lines up to 1.6 m are wardrobe fronts (W/R, Dress); longer ones and KITCHEN COUNTER are counter edges
        t_ = 'wardrobe' if (layer == 'FURNITURE' and Ls < 1.6) else 'counter'
        room = names.get(k) or next((names.get(x) for x in ks if names.get(x)), None)
        if t_ == 'counter' and room not in ('Kitchen', None) and layer != 'KITCHEN COUNTER': t_ = 'counter'
        items.append(dict(t=t_, u=round(cu * 100), v=round(cv * 100), a=a_deg, w=round(Ls * 100), d=60, room=room, src='dwg'))
        m = poly_mask([a, b, b + nn * depth, a + nn * depth]); occ |= m
        cad_used += 1

# ---- 2. by room label ----
by_k = {}
for r in rooms: by_k.setdefault(r['k'], r)
beds = [r for r in by_k.values() if r['name'] == 'Bed Room']
# master bedroom per flat: the largest
master = {}
for r in beds:
    f = flat_of(r['u'], r['v']); r['flat'] = f
    if f not in master or areas[r['k']] > areas[master[f]['k']]: master[f] = r
seen = set()
for r in rooms:
    k = r['k']
    if (k, r['name']) in seen: continue
    seen.add((k, r['name']))
    nm = r['name']; ds = doors_of(k); f = flat_of(r['u'], r['v']); A = areas[k]
    near = lambda wgt: (lambda u, v, a: -wgt * math.hypot(u - r['u'], v - r['v']))
    if A > 90 or A < 0.8: continue
    if nm == 'Bed Room':
        m = master.get(f) is r
        bw = 1.8 if m else 1.5
        # bed + two nightstands, 0.9 m clear at the foot
        it = place(k, 'bed', bw, 2.05, front=0.7, side_clear=0.5, score=far_from(ds), room=nm, extra=dict(flat=f, master=m, ns=1), near_to=(r['u'], r['v']))
        if not it: it = place(k, 'bed', bw, 2.05, front=0.6, score=far_from(ds), room=nm, extra=dict(flat=f, master=m))
        if not it: it = place(k, 'bed', 1.0, 2.0, front=0.6, score=far_from(ds), room=nm, extra=dict(flat=f, master=False))
        if it and it.get('ns'):
            # nightstands in the 0.5 m side clearances reserved with the bed
            a = it['a']; tu, tv = math.cos(math.radians(a)), -math.sin(math.radians(a)); fu, fv = math.sin(math.radians(a)), math.cos(math.radians(a))
            for s_ in (1, -1):
                cu = it['u'] / 100 + tu * s_ * (it['w'] / 200 + 0.26) - fu * (it['d'] / 200 - 0.23)
                cv = it['v'] / 100 + tv * s_ * (it['w'] / 200 + 0.26) - fv * (it['d'] / 200 - 0.23)
                items.append(dict(t='nightstand', u=round(cu * 100), v=round(cv * 100), a=a, w=45, d=42, room=nm, flat=f))
        if not it: unplaced.append((nm, 'bed', f))
        if not place(k, 'dresser', 1.0, 0.45, front=0.6, score=far_from(ds, -0.2), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=3.5): unplaced.append((nm, 'dresser', f))
    elif nm == 'Lounge':
        it = place(k, 'sofa', 2.2, 0.92, front=1.6, side_clear=0.5, score=lambda u, v, a: 0.3 * far_from(ds)(u, v, a) + near(1.0)(u, v, a), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']))
        if not it: it = place(k, 'sofa', 2.0, 0.9, front=1.2, score=near(1.0), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=4.5)
        if not it: it = place(k, 'sofa', 1.9, 0.88, front=1.0, score=near(1.0), room=nm, extra=dict(flat=f))
        if it:
            a = it['a']; fu, fv = math.sin(math.radians(a)), math.cos(math.radians(a))
            cu = it['u'] / 100 + fu * (0.46 + 0.45 + 0.3); cv = it['v'] / 100 + fv * (0.46 + 0.45 + 0.3)
            items.append(dict(t='coffee', u=round(cu * 100), v=round(cv * 100), a=a, w=110, d=60, room=nm, flat=f))
            occ |= poly_mask([[cu - 0.6, cv - 0.6], [cu + 0.6, cv - 0.6], [cu + 0.6, cv + 0.6], [cu - 0.6, cv + 0.6]])
            # armchair beside the coffee table, facing across it
            for s in (1, -1):
                tu, tv = math.cos(math.radians(a)), -math.sin(math.radians(a))
                au, av = cu + tu * s * 1.25, cv + tv * s * 1.25
                m_ = poly_mask([[au - 0.45, av - 0.45], [au + 0.45, av - 0.45], [au + 0.45, av + 0.45], [au - 0.45, av + 0.45]])
                if (m_ & (lab == k) & ~keep & ~occ).sum() == m_.sum():
                    occ |= m_; aa = int((a + (-90 if s > 0 else 90)) % 360)
                    items.append(dict(t='armchair', u=round(au * 100), v=round(av * 100), a=aa, w=85, d=85, room=nm, flat=f)); break
        else: unplaced.append((nm, 'sofa', f))
        # table 1.6 x 0.9 plus 0.7 m all round for the chairs (footprint 2.6 x 2.3 free, centred)
        dn = place(k, 'dining', 2.6, 2.3, wall_back=False, score=near(1.0), room=nm, extra=dict(flat=f, chairs=6), near_to=(r['u'], r['v']), maxd=4.5)
        if dn: dn['w'], dn['d'] = 160, 90
        if not dn:
            dn = place(k, 'dining', 2.2, 2.1, wall_back=False, score=near(1.0), room=nm, extra=dict(flat=f, chairs=4), near_to=(r['u'], r['v']), maxd=4.5)
            if dn: dn['w'], dn['d'] = 120, 80
            else: unplaced.append((nm, 'dining', f))
    elif nm in ('Bath', 'Powder'):
        if not place(k, 'wc', 0.4, 0.68, front=0.4, side_clear=0.1, score=far_from(ds, 0.5), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=2.2): unplaced.append((nm, 'wc', f))
        vw = 0.8 if nm == 'Bath' else 0.55
        if not place(k, 'vanity', vw, 0.5, front=0.5, score=far_from(ds, -0.3), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=2.2):
            if not place(k, 'vanity', 0.5, 0.42, front=0.4, room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=2.2): unplaced.append((nm, 'vanity', f))
        if nm == 'Bath' and A >= 2.6:
            if not place(k, 'shower', 0.9, 0.9, score=far_from(ds), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=2.2) and not place(k, 'shower', 0.8, 0.8, score=far_from(ds), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=2.2): unplaced.append((nm, 'shower', f))
    elif nm in ('W/R', 'Dress'):
        if not any(i_.get('src') == 'dwg' and i_['t'] == 'wardrobe' and lab[ij(i_['u'] / 100, i_['v'] / 100)[1], ij(i_['u'] / 100, i_['v'] / 100)[0]] == k for i_ in items):
            if not place(k, 'wardrobe', 1.5, 0.6, front=0.6, score=far_from(ds), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=2.5): unplaced.append((nm, 'wardrobe', f))
    elif nm == 'Kitchen':
        if not place(k, 'fridge', 0.7, 0.7, front=0.6, score=near(1.0), room=nm, extra=dict(flat=f), near_to=(r['u'], r['v']), maxd=3.0): unplaced.append((nm, 'fridge', f))

for it in items:
    if 'flat' not in it: it['flat'] = flat_of(it['u'] / 100, it['v'] / 100)
from collections import Counter
def foot(it, grow=0.0):
    a = math.radians(it['a']); sw = abs(math.sin(a)) > 0.5
    w = (it['d'] if sw else it['w']) / 200 + grow; dd = (it['w'] if sw else it['d']) / 200 + grow
    cu, cv = it['u'] / 100, it['v'] / 100
    return poly_mask([[cu - w, cv - dd], [cu + w, cv - dd], [cu + w, cv + dd], [cu - w, cv + dd]])
# DWG lines sit where the drawing puts them; where a 0.6 m deep piece runs into a wall, thin it (back moves toward the line)
for it in items:
    if it.get('src') != 'dwg': continue
    fu, fv = math.sin(math.radians(it['a'])), math.cos(math.radians(it['a']))
    for dnew in (50, 40, 30, 25):
        m_ = foot(it, -0.05)
        if not m_.any() or closed[m_].mean() <= 0.03: break
        sh = (it['d'] - dnew) / 200
        it['u'] = round(it['u'] + fu * sh * 100); it['v'] = round(it['v'] + fv * sh * 100); it['d'] = dnew
# two pieces never overlap: the later / non-drawn one is dropped
drop = set()
for x in range(len(items)):
    for y in range(x + 1, len(items)):
        if x in drop or y in drop: continue
        if (foot(items[x], -0.03) & foot(items[y], -0.03)).any():
            drop.add(y if items[x].get('src') == 'dwg' or items[y].get('src') != 'dwg' else x)
dropped = [(items[i]['t'], items[i]['u'], items[i]['v']) for i in sorted(drop)]
items = [it for i, it in enumerate(items) if i not in drop]
print('dropped overlapping', dropped, file=sys.stderr)
wall_hits = []
for it in items:
    m_ = foot(it, -0.05)
    if m_.any() and closed[m_].mean() > 0.05: wall_hits.append((it['t'], it['u'], it['v'], round(float(closed[m_].mean()), 2)))
cross = 0
fm = [foot(it, -0.03) for it in items]
for x in range(len(items)):
    for y in range(x + 1, len(items)):
        if (fm[x] & fm[y]).any(): cross += 1
print('verify: wall overlaps', len(wall_hits), wall_hits[:8], 'piece overlaps', cross, file=sys.stderr)
cnt = Counter(i['t'] for i in items)
out = dict(v=1, tower=T, plan='typ', floors=FLOORS, note='PR-7 furniture trial (tools/interior/build_furniture.py; FORMAT.md "furniture_T2.json"). Tower-local cm; a = the direction the front faces, (sin a, cos a) in (u, v).',
           counts=dict(cnt), dwg_lines=cad_used, verify=dict(wall_overlaps=len(wall_hits), piece_overlaps=cross), unplaced=[list(x) for x in unplaced], items=items)
os.makedirs(f'{REPO}/public/models/seven/interior', exist_ok=True)
# Phase 3: hand fixes checked with the walk reachability probe (tools/interior/p3reach.mjs): flat 6's dining table (chairs padded
# 0.35 m) closed off ~34 m2 of flat 6 on floors 9-11; 0.2 m along v reopens it (reach 0.942 -> 0.977)
# Phase 3 run 6: after the run 4 wall trims, two flat 1 pieces sealed rooms on floors 9-11 (walk probe, doors open): the fridge
# beside the pantry left 0.14 m to pass into the kitchen (4.1 m2 cut off) -> moved 0.53 m along its wall, in line with the counter
# run; the 0.61 m counter return stood in front of the bath door (1.8 m2) -> moved to the far end of the same run (a = 0, u + 1.6 m)
FIXES = {('T2', 'dining', 6): dict(v=20), ('T2', 'fridge', 1, -989, -1436): dict(v=53), ('T2', 'counter', 1, -898, -484): dict(u=160, a=-90, v=1)}
for it in out['items']:
    fx = FIXES.get((T, it['t'], it.get('flat'), it['u'], it['v'])) or FIXES.get((T, it['t'], it.get('flat')))
    if fx:
        for k_, dv_ in fx.items(): it[k_] += dv_
json.dump(out, open(f'{REPO}/public/models/seven/interior/furniture_{T}.json', 'w'), separators=(',', ':'))
print(dict(cnt), 'dwg', cad_used, 'unplaced', unplaced, file=sys.stderr)

if os.environ.get('PLOT'):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(16, 20))
    ax.imshow(np.where(closed, 0.2, np.where(keep, 0.75, 1.0)), origin='lower', extent=[u0, u0 + NU * C, v0, v0 + NV * C], cmap='gray', vmin=0, vmax=1)
    col = dict(bed='tab:blue', nightstand='tab:cyan', sofa='tab:red', coffee='tab:orange', armchair='tab:pink', dining='tab:brown', wc='tab:purple', vanity='tab:green', shower='tab:olive', wardrobe='k', counter='tab:gray', fridge='y', dresser='tab:cyan')
    for it in items:
        a = math.radians(it['a']); fu, fv = math.sin(a), math.cos(a); tu, tv = fv, -fu
        w, dd = it['w'] / 100, it['d'] / 100; cu, cv = it['u'] / 100, it['v'] / 100
        cs = [(cu + tu * x * w / 2 + fu * y * dd / 2, cv + tv * x * w / 2 + fv * y * dd / 2) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]
        ax.plot(*zip(*cs), color=col.get(it['t'], 'r'), lw=1.5)
        ax.plot([cu, cu + fu * dd / 2], [cv, cv + fv * dd / 2], color=col.get(it['t'], 'r'), lw=0.8)
    for r in rooms: ax.text(r['u'], r['v'], r['name'][:8], fontsize=6, color='purple')
    plt.savefig(os.environ['PLOT'], dpi=60, bbox_inches='tight')
