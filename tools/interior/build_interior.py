#!/usr/bin/env python3
"""Build per-tower interior data for Walk mode (walk-shell PR).

Inputs (on the box, not in the repo):
  /workspace/cad/data/index.json, /workspace/cad/data/towers/U-Tn_<plan>.json  (DWG extraction, GLB tower-local u,v metres)
  /workspace/seven/structure_spec.json   (GLB slab outlines in the same u,v frame)
  repo public/models/seven/transform.json (site centre/angle per tower, web frame)
  repo src/data/walk_grid.js              (ground walk grid, for the street entrance passage)
  repo public/models/seven/interior/podium.bin  (podium walk layers from tools/podium/build_podium.mjs; the podium
                                          ground hall counts as street for the entrance passage, so run that tool first)
  bridges_tris.json                       (decoded bridges.glb triangles, web frame)
  repo tools/interior/glb_solids.json     (GLB vertical solids per plan, from tools/interior/glb_solids.mjs)
Outputs: public/models/seven/interior/T1..T7.json and bridges.json (integer centimetres).
"""
import json, math, re, base64, sys, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import walls_solid
# Phase 3: towers whose typ and pod (floors 1-5) walls come from walls_solid.solidify (rolled out tower by tower)
SOLID = set(os.environ.get('SOLID_TOWERS', 'T1,T2,T3,T4,T5,T6,T7').split(',')) - {''}   # T7 held back: reach 0.936 with solid walls (PHASE3-NOTES)
SOLID_STATS = []
GLB_GAPS = {}
RESTORED = {}   # id(plan) -> (CAD wall union before the restore, restored GLB-gap solids)
WARDROBES = {}  # run 7: id(plan) -> wardrobe blocks built from trimmed fronts
POCKETS = {}    # Phase 3 run 4: per tower, the closed pockets found and what open_pockets did   # Phase 3 run 3: per tower, the GLB-only partitions restored as CAD solids (walls_solid.glb_gaps)

CAD = '/workspace/cad/data'
REPO = sys.argv[1] if len(sys.argv) > 1 else '/workspace/walkshell/repo-src'
OUT = sys.argv[2] if len(sys.argv) > 2 else '/workspace/walkshell/repo-files/public/models/seven/interior'
GEN = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)

NAMES = {1: 'Elite', 2: 'Oasis', 3: 'Imperial', 4: 'Alpha', 5: 'Harmony', 6: 'Cove', 7: 'Nexus'}
G_Y = 0.612            # ground floor finish (walk grid SPAWN.ground)
TYP0 = 31.408          # floor 6 slab top (GLB slab bottom 31.255 + 0.152)
FH = 3.048             # floor to floor
CONN_Y = 74.080        # floor 20 (Connect) slab top
UP0 = 78.956           # floor 21 slab top
ROOF_Y = 124.676       # roof slab top
SLAB = 0.152
LOBBY_TOP = 7.30       # ground lobby ceiling (GLB podium L1 slab band starts 7.32)
PASS_TOP = 3.66        # entrance passage ceiling
PASS_W = 3.0
# Stair up-ends from the DWG (PR-B): every plan sheet (ground, 6, 7-12, 13-18, 19, 20, 21, 30-35, roof) has an "Up" and
# a "Dn" text on each stair's floor landing, in front of the flight that climbs from it and the one that comes down to it.
# STAIR_FLIP: stairs whose inferred floor-landing end is the wrong one (T5/T7 main were found in the stage-3 connectivity
# check; T6 main from the DWG texts). STAIR_UP: stairs whose up flight is in the upper cross-axis lane (up = 1).
# T3 emg (PR-3): the DWG puts its floor landing at the +u end, reached from the lift lobby; the stair foyer is re-opened
# (CORE_ACROSS) and the GLB core wall across it is cut (FOYER_CUTS), so it is flipped to that end with up = 1.
STAIR_FLIP = {'T3': ['emg'], 'T5': ['main'], 'T6': ['main'], 'T7': ['main']}
STAIR_UP = {'T1': ['main'], 'T3': ['emg'], 'T4': ['emg'], 'T6': ['emg']}
# PR-3: extra GLB cut boxes (id, tower-local metres rect, y0, y1) where the GLB closes a way the DWG opens.
# T3 foyer1: the T3 emg floor landing is now the DWG +u end (STAIR_FLIP), reached from the lift lobby through the foyer
#   at u 0.3..2.55, v -8.0..-6.2; the GLB core wall across it (v -6.7..-7.0) is not drawn there (floors 6 to roof).
# T2 wing20: on the Connect floor the north-east wing (where the T2-T1 bridge lands) is reached the way the typical
#   floors reach that flat: past the cargo lift at u 4.6..5.55 (the flat entrance, DWG ENT at u 5.5, v 8.2); the GLB
#   planter rails there (u 4.9..5.3, v 5.8..9.1) are not drawn on that floor. The rail along the void (u 5.6) stays.
# T1 wedge20: the sloped grey wedge on the Connect floor is a lone GLB facade_grey_panel triangle (its partner is missing)
#   in the plane v 1.37, u 2.67..8.07, y 73.93..78.8; it is not drawn (the wall end at u 2.67 stays).
# T3/T4 wingN, wingS: the Connect -u wing doorways (EXTRA_DOORS) go through the GLB passage walls (v +-0.9..1.5).
EXTRA_CUTS = {
    'T1': [('wedge20', [2.75, 1.29, 8.15, 1.45], (73.80, 78.85))],
    'T2': [('wing20', [4.62, 6.15, 5.55, 9.20], 'conn')],
    'T3': [('foyer1', [0.30, -8.00, 2.55, -6.20], 'typ'), ('wingN', [-6.58, 0.80, -5.22, 1.30], 'conn'), ('wingS', [-6.58, -1.60, -5.22, -0.80], 'conn')],
    'T4': [('wingN', [-6.58, 0.80, -5.22, 1.30], 'conn'), ('wingS', [-6.58, -1.60, -5.22, -0.80], 'conn')],
}
# PR-3: doorways the DWG does not draw (integer cm door lines in the final tower frame, one per opening, 1.4 m). On the
# Connect floor of T3 and T4 the -u wing (the open sky deck round the glazed 6'-6" passage) has no opening in the passage
# glazing; the +u wing is reached past the core. One doorway each side of the passage, just outside the core, as on the
# other towers' Connect floors.
EXTRA_DOORS = {
    'T3': {'conn': [[-660, 99, -520, 99], [-660, -99, -520, -99]]},
    'T4': {'conn': [[-660, 95, -520, 95], [-660, -103, -520, -103]]},
}
DECK_INSIDE = 1.0   # PR-3 bridge doorway: open floor this far inside the deck end ...
DECK_REACH = 1.6    # ... and this far out over the deck
CELL = 0.1

def cm(x): return int(round(x * 100))

transform = json.load(open(f'{REPO}/public/models/seven/transform.json'))['tower_ids']
spec = {t['user_label']: t for t in json.load(open('/workspace/seven/structure_spec.json'))['towers']}

# Per-tower shift (metres, tower-local u, v) that lines the DWG typical / Connect plans up with the GLB. Robust rigid fit of
# the plan walls to GLB LOD0 sections at floors 14 and 26 (rotation and scale came out at <= 0.1 deg and 0.6 %, so only the
# shift is applied); checked on floors 8 and 32 and on the Connect floor. The ground plan gets the same shift (the stair and
# lift core runs straight through every level).
CAD_FIT = {'T1': (0.0, -0.225), 'T2': (0.05, 0.125), 'T3': (0.025, 0.125), 'T4': (0.025, 0.15),
           'T5': (-0.1, 0.0), 'T6': (0.05, 0.1), 'T7': (0.15, 0.0)}
FIT_PLANS = ('typical_07-12', 'floor20_connect', 'ground')

def _shift_plan(d, du, dv):
    P = lambda p: [p[0] + du, p[1] + dv]
    B = lambda b: [b[0] + du, b[1] + dv, b[2] + du, b[3] + dv]
    for w in d['walls']:
        for k in ('poly', 'line'):
            if k in w: w[k] = [P(q) for q in w[k]]
    for k in ('columns', 'lifts', 'stairs'):
        for e in d.get(k, []): e['bbox'] = B(e['bbox'])
    for e in d['doors']: e['a'], e['b'] = P(e['a']), P(e['b'])
    d['windows_segments'] = [[P(q) for q in seg] for seg in d['windows_segments']]
    for e in d['labels']: e['uv'] = P(e['uv'])
    d['door_entries_ENT'] = [P(e) for e in d.get('door_entries_ENT', [])]
    return d

def load(t, plan, fit=None, mirror_u=False):
    """DWG plan of tower t, shifted by CAD_FIT of tower `fit` (default t). mirror_u: the caller mirrors the plan in u
    afterwards (extract_plan(mirror_u=True)), so the u shift is applied with the opposite sign."""
    d = json.load(open(f'{CAD}/towers/U-T{t}_{plan}.json'))
    if plan in FIT_PLANS:
        du, dv = CAD_FIT[f'T{fit or t}']
        _shift_plan(d, -du if mirror_u else du, dv)
    return d

GLB_SOLIDS = json.load(open(f'{REPO}/tools/interior/glb_solids.json'))['towers']
CUT_INSET = 0.3   # lobby/legacy cut inset (m) from the GLB slab outline, so the facade, balconies and rails are never cut
STAIR_CUT_INSET = 0.05  # stair cut boxes: the whole shaft rect (PR-B), kept only this far inside the slab outline. The strips
                        # the 0.3 m inset left were GLB slab edges inside the stair well (no GLB solids or rails there).

def clip_cut(r, slab, core_open, inset=None):
    """Shrink rect r (metres) side by side until it lies inside the floor outline (GLB slab outline plus the re-opened
    stair-well notches) inset by CUT_INSET."""
    from shapely.geometry import Polygon, box
    from shapely.ops import unary_union
    inner = unary_union([Polygon(slab).buffer(0)] + [box(*b) for b in core_open]).buffer(-(CUT_INSET if inset is None else inset), join_style=2)
    r = list(r)
    for _ in range(200):
        b = box(*r)
        if inner.contains(b) or r[2] - r[0] < 1 or r[3] - r[1] < 1: break
        out = b.difference(inner)
        # edge strips in r order (u0, v0, u1, v1 side); move the side whose strip has the most area outside
        strips = [box(r[0], r[1], r[0] + 0.05, r[3]), box(r[0], r[1], r[2], r[1] + 0.05), box(r[2] - 0.05, r[1], r[2], r[3]), box(r[0], r[3] - 0.05, r[2], r[3])]
        k = max(range(4), key=lambda i: strips[i].intersection(out).area)
        if strips[k].intersection(out).area < 1e-6: break
        r[k] += 0.05 if k < 2 else -0.05
    return r

# ---------- geometry helpers ----------
def poly_area(p):
    p = np.asarray(p); x, y = p[:, 0], p[:, 1]
    return 0.5 * (np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))

def dedupe_segments(segs, tol=0.35):
    """DWG draws doors/windows as 2-3 parallel lines. Keep one (the middle) per cluster."""
    out = []
    used = [False] * len(segs)
    for i, (a, b) in enumerate(segs):
        if used[i]: continue
        L = math.dist(a, b)
        mi = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        group = [i]
        for j in range(i + 1, len(segs)):
            if used[j]: continue
            c, d = segs[j]
            if abs(math.dist(c, d) - L) > 0.08: continue
            mj = ((c[0] + d[0]) / 2, (c[1] + d[1]) / 2)
            if math.dist(mi, mj) < tol: group.append(j)
        for j in group: used[j] = True
        ms = [((segs[j][0][0] + segs[j][1][0]) / 2, (segs[j][0][1] + segs[j][1][1]) / 2) for j in group]
        cx = sum(m[0] for m in ms) / len(ms); cy = sum(m[1] for m in ms) / len(ms)
        k = min(group, key=lambda j: math.dist(((segs[j][0][0] + segs[j][1][0]) / 2, (segs[j][0][1] + segs[j][1][1]) / 2), (cx, cy)))
        out.append(segs[k])
    return out

def flat(p): return [v for q in p for v in (cm(q[0]), cm(q[1]))]

def in_box(p, box, pad=0.0):
    return box[0] - pad <= p[0] <= box[2] + pad and box[1] - pad <= p[1] <= box[3] + pad

# ---------- plan extraction ----------
def extract_plan(d, keep=None, mirror_u=False, solid=False, outer=None, core=()):
    """keep(pt) -> bool filters elements by their centre. Returns runtime plan dict (cm ints).
    Phase 3: solid=True builds the walls with walls_solid.solidify (paired lines, thin rings kept, single lines 0.115 /
    0.23 m, unioned and hole-free): every wall is a polygon in 'walls' and 'lines' is empty."""
    mu = (lambda p: [-p[0], p[1]]) if mirror_u else (lambda p: [p[0], p[1]])
    k = keep or (lambda p: True)
    walls, lines = [], []
    if solid:
        rings, segs = [], []
        for w in d['walls']:
            p = [mu(q) for q in (w.get('poly') or w['line'])]
            closed = len(p) > 3 and math.dist(p[0], p[-1]) < 1e-3
            if 'poly' in w or closed:
                pp = p[:-1] if math.dist(p[0], p[-1]) < 1e-3 else p
                # run 3: a self-intersecting ring's signed area can cancel out; test the repaired area instead
                if len(pp) >= 3 and walls_solid.make_valid(walls_solid.Polygon(pp)).area >= 0.01 and k(np.mean(pp, axis=0)): rings.append([tuple(q) for q in pp])
            else:
                for a, b in zip(p[:-1], p[1:]):
                    if math.dist(a, b) >= 0.05 and k(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)): segs.append((tuple(a), tuple(b)))
        st = {}
        polys = walls_solid.solidify(rings, segs, outer=outer, core=core, stats=st)
        walls = [flat(list(p.exterior.coords)[:-1]) for p in polys]
        SOLID_STATS.append(st)
    for w in ([] if solid else d['walls']):
        if 'poly' in w:
            p = [mu(q) for q in w['poly']]
            if len(p) > 2 and math.dist(p[0], p[-1]) < 1e-3: p = p[:-1]
            if len(p) < 3 or abs(poly_area(p)) < 0.01: continue
            c = np.mean(p, axis=0)
            if not k(c): continue
            walls.append(flat(p))
        else:
            if solid: continue
            p = [mu(q) for q in w['line']]
            closed = len(p) > 3 and math.dist(p[0], p[-1]) < 1e-3
            if closed:
                pp = p[:-1]
                a = abs(poly_area(pp))
                if a < 0.01: continue
                bb = np.ptp(np.asarray(pp), axis=0)
                if min(bb) > 0.8: continue   # big closed rings are hatch/outline, not walls
                if not k(np.mean(pp, axis=0)): continue
                walls.append(flat(pp))
            else:
                for a, b in zip(p[:-1], p[1:]):
                    if math.dist(a, b) < 0.05: continue
                    if not k(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)): continue
                    lines.append(flat([a, b]))
    cols = []
    for c in d['columns']:
        b = c['bbox']
        if min(b[2] - b[0], b[3] - b[1]) > 0.9: continue  # C-shaped shear-wall cores come through as their bbox; the WALL polygons carry them
        b = [-b[2], b[1], -b[0], b[3]] if mirror_u else b
        if not k(((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)): continue
        cols.append([cm(b[0]), cm(b[1]), cm(b[2]), cm(b[3])])
    lifts = []
    for l in d['lifts']:
        b = l['bbox']
        b = [-b[2], b[1], -b[0], b[3]] if mirror_u else b
        if not k(((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)): continue
        lifts.append([cm(b[0]), cm(b[1]), cm(b[2]), cm(b[3])])
    doors = dedupe_segments([(mu(x['a']), mu(x['b'])) for x in d['doors']])
    doors = [flat([a, b]) for a, b in doors if k(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) and 0.5 < math.dist(a, b) < 2.6]
    wins = dedupe_segments([(mu(s[0]), mu(s[1])) for s in d['windows_segments']])
    wins = [flat([a, b]) for a, b in wins if k(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) and math.dist(a, b) > 0.2]
    rooms = []
    for l in d['labels']:
        n = l['name'].strip()
        if not re.match(r'^(Bed ?Room|Master Bed|Lounge|Kitchen|Bath ?Room|Bath|W/R|Dress|Balcony|Ser\.? ?Balcony|Terrace|Dining|Drawing|Store|Powder|Foyer|Lift Lobby|Passage|Open|Prayer)', n, re.I):
            continue
        p = mu(l['uv'])
        if not k(p): continue
        rooms.append([re.sub(r'\s+', ' ', n.split("  ")[0])[:24], cm(p[0]), cm(p[1])])
    out = {'walls': walls, 'lines': lines, 'cols': cols, 'lifts': lifts, 'doors': doors, 'wins': wins, 'rooms': rooms}
    if solid: out['solid'] = 1   # Phase 3: CAD solids own the interior walls (runtime strips the GLB partitions, gstrip.js)
    return out


DOOR_T = 0.40     # PR-3: a DWG door line clears walls, wall lines and window spans this deep across it (9" walls are 0.23 m)
DOOR_END = 0.02   # ... except this much at each end, so the jambs stay

def open_doorways(plan):
    """PR-3: every DWG door opening is a clear doorway. Wall polygons, open wall lines and window spans that run through
    a door line (DOOR_T across it, DOOR_END short of each jamb) are cut back, so the drawn walls and the collision raster
    both leave the opening free. Returns the number of pieces changed."""
    from shapely.geometry import Polygon, LineString, box
    from shapely.ops import unary_union
    from shapely import affinity
    # run 5: solid plans keep the uncut walls for the part above the door head (runtime: one solid over every door)
    if plan.get('solid'): plan['wallsHead'] = [list(w) for w in plan['walls']]
    rs = []
    for d in plan['doors']:
        a = (d[0] / 100, d[1] / 100); b = (d[2] / 100, d[3] / 100)
        L = math.dist(a, b)
        if L < 0.3: continue
        ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        r = box(-(L / 2 - DOOR_END), -DOOR_T / 2, L / 2 - DOOR_END, DOOR_T / 2)
        rs.append(affinity.translate(affinity.rotate(r, ang, origin=(0, 0)), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
    if not rs: return 0
    cut = unary_union(rs); n = 0
    walls = []
    for w in plan['walls']:
        P = Polygon([(w[i] / 100, w[i + 1] / 100) for i in range(0, len(w), 2)]).buffer(0)
        if not P.intersects(cut) or P.intersection(cut).area < 0.002: walls.append(w); continue
        n += 1
        rest = P.difference(cut)
        for g in getattr(rest, 'geoms', [rest]):
            if g.geom_type != 'Polygon' or g.area < 0.01: continue
            g = g.simplify(0.005)
            walls.append(flat(list(g.exterior.coords)[:-1]))
    plan['walls'] = walls
    for key, t in (('lines', 0.12), ('wins', 0.2)):
        out = []
        for l in plan[key]:
            S = LineString([(l[0] / 100, l[1] / 100), (l[2] / 100, l[3] / 100)])
            if not S.intersects(cut) or S.intersection(cut).length < 0.03: out.append(l); continue
            n += 1
            rest = S.difference(cut)
            for g in getattr(rest, 'geoms', [rest]):
                if g.geom_type == 'LineString' and g.length >= 0.05: out.append(flat(list(g.coords)))
        plan[key] = out
    return n


CORE_ACROSS = 1.5   # PR-3: stair core rects reach this far across the flights (was 0.15), inside the slab box less 0.3 m

def restore_glb_gaps(plan, glb_rects_cm, slab_poly):
    """Phase 3 run 3: the runtime strips the GLB interior partitions on solid floors (gstrip.js). Where the GLB had a
    partition with no CAD wall within 0.3 m that spans between walls (or closes a bath / kitchen), add it to plan['walls']
    as a CAD-style solid (its GLB thickness, at least 0.115 m, extended 0.35 m into the walls it meets). Returns stats."""
    from shapely.geometry import Polygon as _P
    walls = [_P([(w[i] / 100, w[i + 1] / 100) for i in range(0, len(w), 2)]).buffer(0) for w in plan['walls']]
    cols = [[x / 100 for x in c[:4]] for c in plan['cols']]
    doors = [[(x[0] / 100, x[1] / 100), (x[2] / 100, x[3] / 100)] for x in plan['doors']]
    rooms = [[r[0], r[1] / 100, r[2] / 100] for r in plan['rooms']]
    glb = [[x / 100 for x in r] for r in glb_rects_cm]
    pcs, clo = walls_solid.glb_gaps(walls, cols, doors, rooms, glb, slab_poly.buffer(-1.0, join_style=2), slab_poly.boundary)
    add = [d['solid'] for d in pcs if d['real']]
    RESTORED[id(plan)] = (walls_solid.unary_union(walls), add)
    if add:
        U = walls_solid.unary_union(walls + add)
        plan['walls'] = [flat(list(q.simplify(0.005).exterior.coords)[:-1]) for g in walls_solid._polys(U) for q in walls_solid._split_holes(g) if q.area > 0.004]
    return {'pieces': len(pcs), 'restored': len(add), 'restored_m': round(sum(d['L'] for d in pcs if d['real']), 1),
            'left_m': round(sum(d['L'] for d in pcs if not d['real']), 1), 'rooms_closed': clo,
            'why': {k: sum(1 for d in pcs if d['why'] == k) for k in sorted(set(d['why'] for d in pcs))}}

def open_pockets(plan, glb_rects_cm, slab_poly, cores, rail_cm=()):
    """Phase 3 run 4: free floor (doors open, walker radius 0.25 m) that the plan walls cut off from the main floor.
    For each pocket of at least 1 m2 (eroded) that is not a lift / stair core: drop a restored GLB-gap partition that
    separates it from the main floor; else cut a 0.9 m door (a new plan['doors'] line, so open_doorways, doorT and the
    leaves treat it like a DWG door) in the separating wall where the GLB section has an opening (no GLB solid over
    >= 0.75 m); else leave it closed (shafts, ducts). Returns a list of [action, area m2, centre u, v]."""
    from shapely.geometry import Polygon as _P, LineString as _L, box as _b, Point as _Pt
    from shapely import affinity as _af
    U_ = walls_solid.unary_union
    cad0, restored = RESTORED.get(id(plan), (None, []))
    restored = list(restored)
    glb = U_([_b(*[x / 100 for x in r]) for r in glb_rects_cm]).buffer(0.05)
    coreU = U_([_b(*c).buffer(0.3) for c in cores]) if cores else None
    log = []
    def door_rect(d):
        a, b = (d[0] / 100, d[1] / 100), (d[2] / 100, d[3] / 100)
        L = math.dist(a, b)
        if L < 0.3: return None
        ang = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        r = _b(-(L / 2 - DOOR_END), -DOOR_T / 2, L / 2 - DOOR_END, DOOR_T / 2)
        return _af.translate(_af.rotate(r, ang, origin=(0, 0)), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    blocks0 = [_b(*[x / 100 for x in c[:4]]) for c in plan['cols']] + [_b(*[x / 100 for x in l[:4]]) for l in plan['lifts']]
    # the runtime raster also blocks on the GLB solids and rails within FACADE_ZONE (1.0 m) of the outline, except across
    # DWG door lines (rasterPlan): balconies and terraces are reached only through a door line
    band = slab_poly.boundary.buffer(1.0)
    glbF = U_([_b(*[x / 100 for x in r]) for r in list(glb_rects_cm) + list(rail_cm)]).intersection(band)
    # free-standing thin wall pieces (wardrobe fronts / screens drawn as closed WALL rings) that crowd a doorway: the walk
    # needs 0.5 m, so a piece closer than 0.45 m to a door opening is trimmed back 0.7 m from it (T6 / T5 bedrooms)
    drs = [r for r in (door_rect(d) for d in plan['doors']) if r is not None]
    if drs:
        DU = U_(drs)
        W = U_([_P([(w[i] / 100, w[i + 1] / 100) for i in range(0, len(w), 2)]).buffer(0) for w in plan['walls']])
        keep_, n_ = [], 0
        for g in walls_solid._polys(W):
            if g.area < 0.6 and walls_solid._rect_dims(g)[1] <= 0.2 and g.distance(DU) < 0.45:
                # run 7: the piece is a wardrobe front; build the wardrobe as a 0.6 m deep full-height block backed onto the
                # nearest wall parallel to it (within 0.8 m behind the front), ending 0.15 m clear of the door jamb; no such
                # wall -> the piece is dropped
                n_ += 1
                L_, T_, rr_, ax_ = walls_solid._rect_dims(g)
                (x0, y0), (x1, y1) = ax_; ux, uy = (x1 - x0) / L_, (y1 - y0) / L_; nx, ny = -uy, ux
                cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
                others = U_([q for q in walls_solid._polys(W) if not q.equals(g)])
                back = None
                for s_ in (1, -1):
                    for t_ in [i_ * 0.02 for i_ in range(3, 41)]:
                        if sum(others.contains(_Pt(cx + ux * a_ * L_ * 0.35 + s_ * nx * t_, cy + uy * a_ * L_ * 0.35 + s_ * ny * t_)) for a_ in (-1, 0, 1)) >= 2:
                            if back is None or t_ < back[1]: back = (s_, t_)
                            break
                if back is None:
                    log.append(['drop free-standing', round(g.area, 2), round(g.centroid.x, 1), round(g.centroid.y, 1)]); continue
                s_, t_ = back; ex_ = 0.02   # into the back wall
                f_, b_ = t_ - 0.6, t_ + ex_
                blk = _P([(x0 + s_ * nx * f_, y0 + s_ * ny * f_), (x1 + s_ * nx * f_, y1 + s_ * ny * f_), (x1 + s_ * nx * b_, y1 + s_ * ny * b_), (x0 + s_ * nx * b_, y0 + s_ * ny * b_)])
                blk = blk.difference(DU.buffer(0.15, join_style=2))
                keep_ += [q for q in walls_solid._polys(blk) if q.area > 0.05]
                WARDROBES.setdefault(id(plan), []).extend([q for q in walls_solid._polys(blk) if q.area > 0.05])
                log.append(['wardrobe block', round(blk.area, 2), round(g.centroid.x, 1), round(g.centroid.y, 1)])
            else: keep_.append(g)
        if n_: plan['walls'] = [flat(list(q.simplify(0.005).exterior.coords)[:-1]) for g in keep_ for q in walls_solid._split_holes(g) if q.area > 0.004]
    for it in range(6):
        W = U_([_P([(w[i] / 100, w[i + 1] / 100) for i in range(0, len(w), 2)]).buffer(0) for w in plan['walls']])
        cuts = U_([r for r in (door_rect(d) for d in plan['doors']) if r is not None])
        Wo = W.difference(cuts)
        free = slab_poly.buffer(-0.05).difference(U_([Wo, glbF.difference(cuts)] + blocks0)).buffer(-0.25)
        comps = sorted(walls_solid._polys(free), key=lambda g: -g.area)
        if len(comps) < 2: break
        main = comps[0].buffer(0.25)
        pockets = [c for c in comps[1:] if c.area >= 1.0 and not (coreU is not None and c.intersection(coreU).area > 0.3 * c.area)]
        todo = [p for p in pockets if not any(l_[2:] == [round(p.centroid.x, 1), round(p.centroid.y, 1)] for l_ in log)]
        if not todo: break
        p = todo[0]; pe = p.buffer(0.25); c = [round(p.centroid.x, 1), round(p.centroid.y, 1)]
        area = round(pe.area, 1)
        sep = [r for r in restored if r.distance(pe) < 0.3 and r.distance(main) < 0.3]
        if sep:
            r = max(sep, key=lambda r: r.area); restored.remove(r)
            W2 = W.difference(r.difference(cad0.buffer(0.01)))
            plan['walls'] = [flat(list(q.simplify(0.005).exterior.coords)[:-1]) for g in walls_solid._polys(W2) for q in walls_solid._split_holes(g) if q.area > 0.004]
            log.append(['trim restored', area] + c); continue
        S = Wo.intersection(pe.buffer(0.5)).intersection(main.buffer(0.5))
        best = None
        for s in walls_solid._polys(S):
            for g in walls_solid._polys(s.difference(glb)):
                L, T, rr, ax = walls_solid._rect_dims(g)
                if L >= 0.75 and L > T and (best is None or L > best[0]): best = (L, rr, ax)
        if not best:
            # a CAD window span between the two (a balcony / terrace slider the DWG drew as a window): make it a door line
            for w in plan['wins']:
                ln = _L([(w[0] / 100, w[1] / 100), (w[2] / 100, w[3] / 100)])
                if ln.length >= 0.75 and ln.distance(pe) < 0.45 and ln.distance(main) < 0.45 and (best is None or ln.length > best[0]):
                    best = ('win', ln.length, w)
        if best and best[0] == 'win':
            plan['doors'].append(list(best[2][:4]))
            log.append(['door (CAD window span)', area] + c); continue
        if best:
            L, rr, ax = best
            (x0, y0), (x1, y1) = ax; ux, uy = (x1 - x0) / L, (y1 - y0) / L
            cx, cy = rr.centroid.x, rr.centroid.y; h = min(L, 0.9) / 2
            plan['doors'].append([cm(cx - ux * h), cm(cy - uy * h), cm(cx + ux * h), cm(cy + uy * h)])
            log.append(['door (GLB opening)', area] + c); continue
        log.append(['closed', area] + c)
    return log

def door_thickness(plan):
    """Phase 3: host wall thickness (cm) of each plan['doors'] line, measured across the wall just beyond each jamb
    (0.12 m past the end, along the door normal through the unioned wall polygons); the mean of the jambs that hit a
    wall, clamped 8..45 cm, and the wall centre's offset from the door line along its left normal (cm, doorO); 16 (the old fixed lintel) when neither end touches a wall (lift fronts, free-standing)."""
    from shapely.geometry import Polygon, LineString, Point
    from shapely.ops import unary_union
    U = unary_union([Polygon([(w[i] / 100, w[i + 1] / 100) for i in range(0, len(w), 2)]).buffer(0) for w in plan['walls']])
    out, off = [], []
    for d in plan['doors']:
        a, b = (d[0] / 100, d[1] / 100), (d[2] / 100, d[3] / 100)
        L = math.dist(a, b)
        if L < 1e-3: out.append(16); off.append(0); continue
        t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L); n = (-t[1], t[0])
        ts, os_ = [], []
        for p, s in ((a, -1), (b, 1)):
            c = (p[0] + s * t[0] * 0.12, p[1] + s * t[1] * 0.12)
            probe = LineString([(c[0] - n[0] * 0.5, c[1] - n[1] * 0.5), (c[0] + n[0] * 0.5, c[1] + n[1] * 0.5)])
            x = probe.intersection(U)
            segs = [g for g in getattr(x, 'geoms', [x]) if g.geom_type == 'LineString' and g.length > 0.02]
            if not segs: continue
            g = min(segs, key=lambda g: g.distance(Point(c)))   # the piece through (or nearest) the jamb line
            if g.distance(Point(c)) < 0.06:
                ts.append(g.length); m = g.interpolate(0.5, normalized=True)
                os_.append((m.x - c[0]) * n[0] + (m.y - c[1]) * n[1])
        # run 3: 0.1 cm precision, so the lintel faces are flush with the wall faces (no seam above the frame)
        out.append(round(min(0.45, max(0.08, sum(ts) / len(ts))) * 100, 1) if ts else 16)
        off.append(round(max(-0.2, min(0.2, sum(os_) / len(os_))) * 100, 1) if os_ else 0)
    return out, off

def core_rects(stairs, lifts_b, sbox=None):
    """Rects (metres, as polygons) that are forced open before walls are drawn: each stair tread box
    padded 1.8 m along travel (landings) and CORE_ACROSS across (the stair foyers, which the GLB slab outline notches out
    where its own stair wells are; kept 0.3 m inside the slab bounding box), and the lift cluster padded 1.6 m."""
    out = []
    for s in stairs:
        b = list(s['bbox']); ax = 0 if s['travel'] == 'along_u' else 1
        b[ax] -= 1.8; b[2 + ax] += 1.8
        lo, hi = b[1 - ax] - CORE_ACROSS, b[3 - ax] + CORE_ACROSS
        if sbox is not None: lo, hi = max(lo, sbox[1 - ax] + 0.3), min(hi, sbox[3 - ax] - 0.3)
        b[1 - ax] = min(b[1 - ax] - 0.15, lo); b[3 - ax] = max(b[3 - ax] + 0.15, hi)
        out.append(b)
    lb = [min(b[0] for b in lifts_b) - 1.6, min(b[1] for b in lifts_b) - 1.6, max(b[2] for b in lifts_b) + 1.6, max(b[3] for b in lifts_b) + 1.6]
    out.append(lb)
    return out

NOTCH_CLOSE = 1.5   # PR-3: GLB slab-outline notches narrower than 2x this ...
NOTCH_NEAR = 1.6    # ... and within this of a stair tread box are floor (the stair foyers in front of the flights)

def stair_notches(slab, stairs):
    """PR-3: the GLB slab outline has notches where the GLB stair wells are; where they fall in front of a DWG stair (the
    foyer between the corridor and the flights, e.g. T5/T6/T7 main) they cut the stair off from the corridor. Return the
    bounding rects (metres) of the parts of the closed-minus-open outline that lie near each stair, so they are re-opened
    (the DWG walls decide there, like the rest of the core)."""
    from shapely.geometry import Polygon, box
    P = Polygon(slab).buffer(0)
    gap = P.buffer(NOTCH_CLOSE, join_style=2).buffer(-NOTCH_CLOSE, join_style=2).difference(P)
    out = []
    for s in stairs:
        b = s['bbox']
        near = gap.intersection(box(b[0] - NOTCH_NEAR, b[1] - NOTCH_NEAR, b[2] + NOTCH_NEAR, b[3] + NOTCH_NEAR))
        for g in getattr(near, 'geoms', [near]):
            if g.is_empty or g.area < 0.05: continue
            out.append(list(g.bounds))
    return out

def rect_poly(b): return [(b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3])]

# ---------- rasteriser (same algorithm the runtime uses; see PLAN.md "Collision grid") ----------
def grid_for(bbox):
    u0, v0 = math.floor(bbox[0] * 10) / 10 - 0.5, math.floor(bbox[1] * 10) / 10 - 0.5
    nu = int(math.ceil((bbox[2] - u0 + 0.5) / CELL)); nv = int(math.ceil((bbox[3] - v0 + 0.5) / CELL))
    return {'u0': u0, 'v0': v0, 'nu': nu, 'nv': nv}

def fill_poly(G, A, pts, val):
    """Even-odd scanline fill at cell centres. pts in metres."""
    u0, v0, nu, nv = G['u0'], G['v0'], G['nu'], G['nv']
    pts = np.asarray(pts, float)
    vmin, vmax = pts[:, 1].min(), pts[:, 1].max()
    j0 = max(0, int(math.floor((vmin - v0) / CELL))); j1 = min(nv - 1, int(math.ceil((vmax - v0) / CELL)))
    n = len(pts)
    for j in range(j0, j1 + 1):
        y = v0 + (j + 0.5) * CELL
        xs = []
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]
            if (a[1] <= y) != (b[1] <= y):
                xs.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
        xs.sort()
        for k in range(0, len(xs) - 1, 2):
            i0 = max(0, int(math.ceil((xs[k] - u0) / CELL - 0.5))); i1 = min(nu - 1, int(math.floor((xs[k + 1] - u0) / CELL - 0.5)))
            if i1 >= i0: A[j, i0:i1 + 1] = val

def seg_rect(a, b, t):
    dx, dy = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dy) or 1
    nx, ny = -dy / L * t / 2, dx / L * t / 2
    return [(a[0] + nx, a[1] + ny), (b[0] + nx, b[1] + ny), (b[0] - nx, b[1] - ny), (a[0] - nx, a[1] - ny)]

def raster_plan(plan, slab, extra_open=None):
    """1 = blocked, 0 = open. Slab outline (metres) limits the open area."""
    pts = np.asarray(slab)
    bb = [pts[:, 0].min(), pts[:, 1].min(), pts[:, 0].max(), pts[:, 1].max()]
    if plan.get('xr'):   # PR-E: the lobby-kind plans' extra region rects (emg stair, basement corridor) widen the grid
        for r in extra_open or []: bb = [min(bb[0], r[0]), min(bb[1], r[1]), max(bb[2], r[2]), max(bb[3], r[3])]
    G = grid_for(bb)
    A = np.ones((G['nv'], G['nu']), np.uint8)
    fill_poly(G, A, slab, 0)
    for r in (extra_open or []): fill_poly(G, A, rect_poly(r), 0)
    m = lambda f: [(f[i] / 100, f[i + 1] / 100) for i in range(0, len(f), 2)]
    for w in plan['walls']: fill_poly(G, A, m(w), 1)
    for l in plan['lines']: q = m(l); fill_poly(G, A, seg_rect(q[0], q[1], 0.12), 1)
    for w in plan['wins']: q = m(w); fill_poly(G, A, seg_rect(q[0], q[1], 0.2), 1)
    for c in plan['cols'] + plan['lifts']:
        b = [x / 100 for x in c]; fill_poly(G, A, [(b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3])], 1)
    return G, A

def cell(G, u, v):
    return int((v - G['v0']) / CELL), int((u - G['u0']) / CELL)

def flood(A, seeds):
    from collections import deque
    R = np.zeros_like(A); q = deque()
    for (j, i) in seeds:
        if 0 <= j < A.shape[0] and 0 <= i < A.shape[1] and A[j, i] == 0 and not R[j, i]: R[j, i] = 1; q.append((j, i))
    while q:
        j, i = q.popleft()
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = j + dj, i + di
            if 0 <= a < A.shape[0] and 0 <= b < A.shape[1] and A[a, b] == 0 and not R[a, b]: R[a, b] = 1; q.append((a, b))
    return R

# ---------- stairs ----------
def stair_spec(s, G, A, R, lifts_c):
    b = s['bbox']; ax = 0 if s['travel'] == 'along_u' else 1
    L = b[2 + ax] - b[ax]; W = b[3 - ax] - b[1 - ax]
    def free_depth(end):
        # walk outward from the bbox end until a blocked cell row across the middle 60% of the width
        for k in range(1, 21):
            d = k * CELL
            pos = (b[2 + ax] + d) if end > 0 else (b[ax] - d)
            blocked = 0; tot = 0
            for f in np.linspace(0.2, 0.8, 7):
                c = b[1 - ax] + f * W
                u, v = (pos, c) if ax == 0 else (c, pos)
                j, i = cell(G, u, v)
                if not (0 <= j < A.shape[0] and 0 <= i < A.shape[1]) or A[j, i]: blocked += 1
                tot += 1
            if blocked >= 3: return d - CELL
        return 2.0
    def reach(end):
        pos = (b[2 + ax] + 0.4) if end > 0 else (b[ax] - 0.4)
        hits = 0
        for f in np.linspace(0.15, 0.85, 8):
            c = b[1 - ax] + f * W
            u, v = (pos, c) if ax == 0 else (c, pos)
            j, i = cell(G, u, v)
            if 0 <= j < R.shape[0] and 0 <= i < R.shape[1] and R[j, i]: hits += 1
        return hits
    dmin, dmax = free_depth(-1), free_depth(+1)
    rmin, rmax = reach(-1), reach(+1)
    # floor landing ("enter") = the end the corridor reaches; tie -> end nearer the lifts
    if rmin != rmax: enter = -1 if rmin > rmax else +1
    else:
        cmid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
        lo = list(cmid); hi = list(cmid); lo[ax] = b[ax]; hi[ax] = b[2 + ax]
        enter = -1 if math.dist(lo, lifts_c) < math.dist(hi, lifts_c) else +1
    dA = dmin if enter < 0 else dmax
    dB = dmax if enter < 0 else dmin
    lane = W / 2
    dA = float(np.clip(dA, 0.9, max(0.9, min(1.6, lane + 0.2))))
    dB = float(np.clip(dB, 0.9, max(0.9, min(1.6, lane + 0.2))))
    return {'box': [cm(x) for x in b], 'ax': ax, 'enter': enter, 'dA': cm(dA), 'dB': cm(dB),
            'up': 0, 'debug': {'free_min': round(dmin, 2), 'free_max': round(dmax, 2), 'reach_min': rmin, 'reach_max': rmax}}

def shaft_rect(st):
    b = [x / 100 for x in st['box']]; ax = st['ax']; dA = st['dA'] / 100; dB = st['dB'] / 100
    lo = dA if st['enter'] < 0 else dB; hi = dB if st['enter'] < 0 else dA
    r = list(b); r[ax] -= lo; r[2 + ax] += hi
    return r

# ---------- PR-4: door leaves ----------
# The DWG draws every door as 2-3 parallel lines across the opening, with no swing arc (checked: the DOOR layer of the
# plan sheets has only LWPOLYLINE pairs; the arcs of the DOOR &WINDOW layer belong to the elevations). So hinge side,
# swing side and type are inferred from the plan: corridor reach with every doorway closed, room labels and the free
# floor next to each jamb.
LEAF_FAR = 0.45      # side sample points this far either side of the door line
LEAF_STAIR = 0.6     # a side point within this of a stair shaft rect = stair door
LIFT_NEAR = 0.7      # door lines this close to a lift box face are lift doors (drawn by liftDoor, no leaf)
LEAF_MIN_OPEN = 60   # degrees
LEAF_MAX_OPEN = 95
ENT_NEAR = 2.5      # m, ENT. text point to its flat's entrance door line
BATH_W = 0.88       # door lines narrower than this are bathroom doors (DWG: 2'-9\" bath, 3'-3\" rooms, 3'-6\" entrances)
WET = re.compile(r'^(Bath|W/R|Powder|Toilet)', re.I)
OUTSIDE = re.compile(r'^(Balcony|Ser\.? ?Balcony|Terrace|Open)', re.I)

LEAF_DBG = []

def door_leaves(plan, slab, extra_open, stairs, lifts, extra, ent=()):
    """One entry per plan['doors'] line: None (lift door / glazed passage opening) or
    [hinge, side, type, open]: hinge 0 = end a, 1 = end b, 2 = a pair of leaves hinged at both ends; for a slider the end it
    slides towards. side = +1 / -1: the leaf swings (or a slider runs) on the left-normal side of a->b, n = (-(bv-av), bu-au)/L,
    or the other one. type 'entry' | 'room' | 'bath' | 'stair' | 'slide'. open = largest free swing in degrees.
    ent: the DWG "ENT." text points (one per flat); the door line nearest each (within ENT_NEAR) is that flat's entrance."""
    from scipy import ndimage
    m = lambda f: [(f[i] / 100, f[i + 1] / 100) for i in range(0, len(f), 2)]
    G, Aopen = raster_plan(plan, slab, extra_open)
    shafts = [shaft_rect(st) for st in stairs]
    for r in shafts: fill_poly(G, Aopen, rect_poly(r), 1)
    Ac = Aopen.copy()
    for d in plan['doors']:
        q = m(d); fill_poly(G, Ac, seg_rect(q[0], q[1], 0.5), 1)
    lab, nl = ndimage.label(Ac == 0)
    area = np.bincount(lab.ravel(), minlength=nl + 1) * CELL * CELL
    seeds = []
    for c in lifts:
        b = [x / 100 for x in c[:4]]
        for side in ((b[0] - 0.6, (b[1] + b[3]) / 2), (b[2] + 0.6, (b[1] + b[3]) / 2), ((b[0] + b[2]) / 2, b[1] - 0.6), ((b[0] + b[2]) / 2, b[3] + 0.6)):
            seeds.append(cell(G, *side))
    corr = set()
    for j, i in seeds:
        if 0 <= j < lab.shape[0] and 0 <= i < lab.shape[1] and lab[j, i]: corr.add(int(lab[j, i]))
    rl = {}
    for name, u, v in plan['rooms']:
        j, i = cell(G, u / 100, v / 100)
        if 0 <= j < lab.shape[0] and 0 <= i < lab.shape[1] and lab[j, i]: rl.setdefault(int(lab[j, i]), []).append(name)
    def at(A, u, v):
        j, i = cell(G, u, v)
        return int(A[j, i]) if 0 <= j < A.shape[0] and 0 <= i < A.shape[1] else 1
    def region(u, v):
        # nearest labelled cell within 0.3 m (the sample can fall on a wall line)
        for r in (0, 0.1, 0.2, 0.3):
            for du, dv in ((0, 0), (r, 0), (-r, 0), (0, r), (0, -r)):
                j, i = cell(G, u + du, v + dv)
                if 0 <= j < lab.shape[0] and 0 <= i < lab.shape[1] and lab[j, i]: return int(lab[j, i])
        return 0
    def near_shaft(u, v):
        return any(r[0] - LEAF_STAIR < u < r[2] + LEAF_STAIR and r[1] - LEAF_STAIR < v < r[3] + LEAF_STAIR for r in shafts)
    def swing_free(h, t, n, w, deg):
        a = math.radians(deg); du, dv = math.cos(a) * t[0] + math.sin(a) * n[0], math.cos(a) * t[1] + math.sin(a) * n[1]
        for s in np.arange(0.15, w - 0.02, 0.05):
            if at(Aopen, h[0] + du * s, h[1] + dv * s): return False
        return True
    def best_open(h, t, n, w):
        o = 0
        for deg in range(10, LEAF_MAX_OPEN + 1, 5):
            if not swing_free(h, t, n, w, deg): break
            o = deg
        return o
    def rest_score(h, t, n, w):
        # wall cells beside the opened leaf (behind the hinge jamb): the leaf folds back against a wall there
        return sum(at(Aopen, h[0] - t[0] * 0.18 + n[0] * s, h[1] - t[1] * 0.18 + n[1] * s) for s in np.arange(0.2, w, 0.1))
    # PR-6: walking distance (cells) from the lift fronts with every doorway closed
    from collections import deque
    LD = np.full(Ac.shape, 1e9); dq = deque()
    for j, i in seeds:
        if 0 <= j < Ac.shape[0] and 0 <= i < Ac.shape[1] and Ac[j, i] == 0 and LD[j, i] > 0: LD[j, i] = 0; dq.append((j, i))
    while dq:
        j, i = dq.popleft()
        for dj, dk in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = j + dj, i + dk
            if 0 <= a < Ac.shape[0] and 0 <= b < Ac.shape[1] and Ac[a, b] == 0 and LD[a, b] > LD[j, i] + 1: LD[a, b] = LD[j, i] + 1; dq.append((a, b))
    def lift_d(u, v):
        best = 1e9
        for r in (0, 0.1, 0.2, 0.3):
            for du, dv in ((0, 0), (r, 0), (-r, 0), (0, r), (0, -r)):
                j, i = cell(G, u + du, v + dv)
                if 0 <= j < LD.shape[0] and 0 <= i < LD.shape[1]: best = min(best, LD[j, i])
            if best < 1e9: return best
        return best
    ent_door = set()
    mids = [((d[0] + d[2]) / 200, (d[1] + d[3]) / 200) for d in plan['doors']]
    for e in ent:
        cand = [(math.dist(e, mp), i) for i, mp in enumerate(mids)]
        if cand and min(cand)[0] < ENT_NEAR: ent_door.add(min(cand)[1])
    out = []
    if os.environ.get('LEAF_DBG'): LEAF_DBG.append({'ent': list(ent), 'G': G, 'corr': np.isin(lab, list(corr)), 'open': Aopen == 0, 'plan': plan, 'shafts': shafts})
    for di, d in enumerate(plan['doors']):
        (au, av), (bu, bv) = m(d)
        L = math.dist((au, av), (bu, bv)); t = ((bu - au) / L, (bv - av) / L); nrm = (-t[1], t[0])
        mu_, mv_ = (au + bu) / 2, (av + bv) / 2
        if list(d) in extra or any(b[0] / 100 - LIFT_NEAR < mu_ < b[2] / 100 + LIFT_NEAR and b[1] / 100 - LIFT_NEAR < mv_ < b[3] / 100 + LIFT_NEAR for b in lifts):
            out.append(None); continue
        P = (mu_ + nrm[0] * LEAF_FAR, mv_ + nrm[1] * LEAF_FAR); N = (mu_ - nrm[0] * LEAF_FAR, mv_ - nrm[1] * LEAF_FAR)
        rp, rn = region(*P), region(*N)
        names = lambda r: ' '.join(rl.get(r, []))
        typ, side = 'room', 1
        if di in ent_door:
            typ = 'entry'
            if (rp in corr) != (rn in corr): side = -1 if rp in corr else 1
            elif rp in corr and rn in corr and min(lift_d(*P), lift_d(*N)) < 1e8:
                # PR-6: the lobby flood leaked into the flat, so both sides are lobby region: the corridor side is the one the
                # walk from the lift fronts reaches first (the flat side only through the leak)
                side = -1 if lift_d(*P) < lift_d(*N) else 1
            else: side = 1 if (area[rp] if rp else 0) >= (area[rn] if rn else 0) else -1   # into the flat (the larger side)
        elif near_shaft(*P) or near_shaft(*N):
            typ = 'stair'; side = 1 if near_shaft(*P) and not near_shaft(*N) else -1 if near_shaft(*N) and not near_shaft(*P) else (1 if rn in corr else -1)
        elif (rp in corr) != (rn in corr):
            # the lobby flood leaks into flats through openings the DWG draws without a door, so only the ENT. doors are
            # entrances; any other door off the lobby region swings away from it
            side = -1 if rp in corr else 1
            if L < BATH_W: typ = 'bath'
        else:
            outP = rp == 0 or bool(OUTSIDE.search(names(rp))) and not names(rp).count('Lounge')
            outN = rn == 0 or bool(OUTSIDE.search(names(rn))) and not names(rn).count('Lounge')
            if outP != outN and L >= 1.0:
                typ = 'slide'; side = -1 if outP else 1   # the slider runs on the room side
            else:
                ap = area[rp] if rp else 1e9; an = area[rn] if rn else 1e9
                side = 1 if ap <= an else -1
                small = rp if side > 0 else rn
                if L < BATH_W or (WET.search(names(small)) and area[small] < 8): typ = 'bath'
        n = (nrm[0] * side, nrm[1] * side)
        if typ == 'slide':
            # slide towards the end with wall behind it
            sa = sum(at(Aopen, au - t[0] * s, av - t[1] * s) for s in np.arange(0.1, L / 2, 0.1))
            sb = sum(at(Aopen, bu + t[0] * s, bv + t[1] * s) for s in np.arange(0.1, L / 2, 0.1))
            out.append([0 if sa >= sb else 1, side, typ, 0]); continue
        if L >= 1.4 and typ in ('room', 'entry', 'stair'):
            o = min(best_open((au, av), t, n, L / 2), best_open((bu, bv), (-t[0], -t[1]), n, L / 2))
            out.append([2, side, typ, max(o, LEAF_MIN_OPEN)]); continue
        cand = []
        for hinge, h, tt in ((0, (au, av), t), (1, (bu, bv), (-t[0], -t[1]))):
            o = best_open(h, tt, n, L)
            cand.append((min(o, 90) * 10 + rest_score(h, tt, n, L), hinge, o))
        sc, hinge, o = max(cand)
        out.append([hinge, side, typ, max(o, LEAF_MIN_OPEN)])
    hall_and_flats(plan, G, Ac, lab, corr, lifts, out, m)
    return out

HALL_LABEL = re.compile(r'(Lobby|Passage|Corridor|Stair)', re.I)
FLAT_LABEL = re.compile(r'^(Bed|Lounge|Kitchen|Bath|W/R|Dining|Drawing|Terrace|Balcony|Ser|Powder|Toilet|Dress|Store|Family|Maid)', re.I)
HALL_MIN = 1.0      # m2: smaller hall pieces (slivers between seeds) are dropped
HALL_LEAD = 2.5     # m
HALL_POCKET = 8.0   # m2

def rect_cover(M):
    """Greedy cover of a boolean mask by rects (j0, i0, j1, i1) inclusive: row runs grown downwards while the run repeats."""
    M = M.copy(); out = []
    nv, nu = M.shape
    for j in range(nv):
        i = 0
        while i < nu:
            if not M[j, i]: i += 1; continue
            i1 = i
            while i1 + 1 < nu and M[j, i1 + 1]: i1 += 1
            j1 = j
            while j1 + 1 < nv and M[j1 + 1, i:i1 + 1].all(): j1 += 1
            M[j:j1 + 1, i:i1 + 1] = False
            out.append((j, i, j1, i1)); i = i1 + 1
    return out

def hall_and_flats(plan, G, Ac, lab, corr, lifts, leaves, m):
    """PR-6: plan['hall'] = the common corridor / lift lobby as cm rects on the 0.1 m lattice, plan['flats'] = [[door index,
    flat number], ...] for the entrance doors. The hall is the lobby flood region (doorways closed, the same one door_leaves
    uses) split by a geodesic Voronoi between hall seeds (lift fronts, the corridor side of every entrance door, lobby /
    passage labels) and flat seeds (the flat side of every entrance door, flat room labels): the flood leaks into flats through
    openings the DWG draws without a door, and the split cuts those leaks off about half way. Nothing of the hall lies past an
    entrance door (its flat side is cut out 2 m deep) and pieces under HALL_MIN are dropped. Flats are numbered 1.. clockwise
    round the main lift bank's lobby (see below)."""
    from collections import deque
    from scipy import ndimage
    region = np.isin(lab, list(corr)) & (Ac == 0)
    nv, nu = region.shape
    seeds = {1: [], 2: []}
    def seed(u, v, who):
        j, i = cell(G, u, v)
        if 0 <= j < nv and 0 <= i < nu and region[j, i]: seeds[who].append((j, i))
    FO = ((-1, 0), (1, 0), (0, -1), (0, 1))
    fronts, ents = [], []
    for c in lifts:
        b = [x / 100 for x in c[:4]]; f = FO[c[4]] if len(c) > 4 else (0, 0)
        cu, cv = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        hu, hv = (b[2] - b[0]) / 2, (b[3] - b[1]) / 2
        p = (cu + f[0] * (hu + 0.6), cv + f[1] * (hv + 0.6)); fronts.append((p, f, c))
        seed(*p, 1)
    jj, ii = np.mgrid[0:nv, 0:nu]
    cu_ = G['u0'] + (ii + 0.5) * CELL; cv_ = G['v0'] + (jj + 0.5) * CELL
    cut = np.zeros_like(region)
    for di, (d, lf) in enumerate(zip(plan['doors'], leaves)):
        if not lf or lf[2] != 'entry': continue
        (au, av), (bu, bv) = m(d)
        L = math.dist((au, av), (bu, bv)); t = ((bu - au) / L, (bv - av) / L); n = (-t[1] * lf[1], t[0] * lf[1])
        mu, mv = (au + bu) / 2, (av + bv) / 2
        hp = (mu - n[0] * LEAF_FAR, mv - n[1] * LEAF_FAR)
        ents.append((di, hp)); seed(*hp, 1)
        seed(mu + n[0] * LEAF_FAR, mv + n[1] * LEAF_FAR, 2)
        du, dv = cu_ - mu, cv_ - mv
        along = du * t[0] + dv * t[1]; across = du * n[0] + dv * n[1]
        cut |= (np.abs(along) < L / 2 + 0.3) & (across > 0.05) & (across < 2.0)
    for name, u, v in plan['rooms']:
        if HALL_LABEL.search(name): seed(u / 100, v / 100, 1)
        elif FLAT_LABEL.search(name): seed(u / 100, v / 100, 2)
    def walk(src):
        D = np.full(region.shape, 1 << 30, np.int64); q = deque()
        for j, i in src:
            if D[j, i]: D[j, i] = 0; q.append((j, i))
        while q:
            j, i = q.popleft()
            for dj, dk in FO:
                a, b = j + dj, i + dk
                if 0 <= a < nv and 0 <= b < nu and region[a, b] and D[a, b] > D[j, i] + 1: D[a, b] = D[j, i] + 1; q.append((a, b))
        return D
    Dh, Df = walk(seeds[1]), walk(seeds[2])
    # the hall seeds get a HALL_LEAD head start, so a doorless flat opening right on the corridor does not split the corridor
    # itself (the hall then reaches up to about HALL_LEAD / 2 into such an opening)
    owner = np.where(region & (Dh < (1 << 30)) & (Dh <= Df + int(HALL_LEAD / CELL)), 1, 0)
    hall = (owner == 1) & ~cut
    # a corridor end closed off from the lobby flood by the 0.5 m door bands of the entrances round it
    for di, hp in ents:
        j, i = cell(G, *hp)
        if 0 <= j < nv and 0 <= i < nu and lab[j, i] and int(lab[j, i]) not in corr:
            pocket = lab == lab[j, i]
            if pocket.sum() * CELL * CELL < HALL_POCKET: hall |= pocket & ~cut
    hl, hn = ndimage.label(hall)
    if hn:
        sizes = np.bincount(hl.ravel(), minlength=hn + 1) * CELL * CELL
        hall &= np.isin(hl, [k for k in range(1, hn + 1) if sizes[k] >= HALL_MIN])
    plan['hall'] = [[cm(G['u0'] + i0 * CELL), cm(G['v0'] + j0 * CELL), cm(G['u0'] + (i1 + 1) * CELL), cm(G['v0'] + (j1 + 1) * CELL)]
                    for j0, i0, j1, i1 in rect_cover(hall)]
    plan['flats'] = []
    if not ents or not fronts: return
    # clockwise = walking round the hall outline with the hall on the right... seen from above that is the ring with positive
    # signed area in (u, v) (v points down the plan, like the screen). Start at the main lift bank, number the doors in the
    # order the ring passes their corridor-side points.
    from shapely.geometry import box as sbox, Point
    from shapely.ops import unary_union
    from shapely.geometry.polygon import orient
    shp = unary_union([sbox(r[0] / 100, r[1] / 100, r[2] / 100, r[3] / 100) for r in plan['hall']]).buffer(0.06).buffer(-0.06)
    polys = list(getattr(shp, 'geoms', [shp]))
    banks = {}
    for p, f, c in fronts: banks.setdefault(f, []).append((p, c))
    f, bk = max(banks.items(), key=lambda kv: len(kv[1]))
    bc = (sum(p[0] for p, c in bk) / len(bk), sum(p[1] for p, c in bk) / len(bk))
    main = min(polys, key=lambda g: g.distance(Point(bc)))
    ring = orient(main, 1.0).exterior
    s0 = ring.project(Point(bc[0] - f[0] * 0.6, bc[1] - f[1] * 0.6))   # the bank front itself
    def key(e):
        pt = Point(e[1])
        if main.distance(pt) > 3.0:   # a door on another hall piece: after the main ring, by angle (doors on a stair foyer
            # next to the corridor end project onto the ring there)
            return 1e6 + (math.atan2(pt.y - bc[1], pt.x - bc[0]) % (2 * math.pi))
        return (ring.project(pt) - s0) % ring.length
    plan['flats'] = [[e[0], k + 1] for k, e in enumerate(sorted(ents, key=key))]

# ---------- ground grid (street) ----------
src = open(f'{REPO}/src/data/walk_grid.js').read()
def gnum(k): return float(re.search(k + r':\s*([-\d.]+)', src).group(1))
gx0, gz0, gcell, gnx, gnz, ghB, ghS, ghb, gfb = [gnum(k) for k in ['x0', 'z0', 'cell', 'nx', 'nz', 'hBase', 'hStep', 'heightBytes', 'flagBytes']]
gnx, gnz, ghb, gfb = int(gnx), int(gnz), int(ghb), int(gfb)
gb = base64.b64decode(re.search(r"data:\s*'([^']+)'", src).group(1))
def unrle(bs):
    out = bytearray()
    for i in range(0, len(bs), 2): out += bytes([bs[i + 1]]) * bs[i]
    return np.frombuffer(bytes(out), np.uint8)
GH = unrle(gb[:ghb]).reshape(gnz, gnx)
GF = unrle(gb[ghb:ghb + gfb]).reshape(gnz, gnx)
# cells the walker can actually reach from SPAWN with the city off (INSIDE flag, |dh| <= STEP_UP 0.45)
def _reach_ground():
    from collections import deque
    sp = re.search(r'SPAWN = \{ x: ([-\d.]+), z: ([-\d.]+)', open(f'{REPO}/src/data/walk_data.js').read())
    sx, sz = float(sp.group(1)), float(sp.group(2))
    R = np.zeros(GH.shape, bool); q = deque()
    i0 = (int((sz - gz0) / gcell), int((sx - gx0) / gcell)); R[i0] = True; q.append(i0)
    while q:
        j, i = q.popleft(); h = GH[j, i]
        for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = j + dj, i + di
            if 0 <= a < gnz and 0 <= b < gnx and not R[a, b] and GH[a, b] != 255 and (GF[a, b] & 1) and abs(int(GH[a, b]) - int(h)) * ghS <= 0.45:
                R[a, b] = True; q.append((a, b))
    return R
GR = _reach_ground()
def _podium():
    import struct
    p = f'{REPO}/public/models/seven/interior/podium.bin'
    if not os.path.exists(p): return None
    b = open(p, 'rb').read()
    _, x0, z0, cell, nx, nz, nl, _ = struct.unpack('<Ifffiiii', b[:32])
    cnt = np.frombuffer(b, np.uint8, nx * nz, 32)
    o = 32 + nx * nz; o += o & 1
    H = np.frombuffer(b, np.int16, nl, o) / 100.0
    C = np.frombuffer(b, np.uint8, nl, o + 2 * nl) / 100.0
    start = np.concatenate([[0], np.cumsum(cnt)]).astype(np.int64)
    return dict(x0=x0, z0=z0, cell=cell, nx=nx, nz=nz, cnt=cnt, start=start, H=H, C=C)
POD = _podium()
def podium_h(x, z):
    """Podium layer at ground level (|h - G_Y| < 0.65, standing head room) under (x, z), or None."""
    if POD is None: return None
    ix = int((x - POD['x0']) / POD['cell']); iz = int((z - POD['z0']) / POD['cell'])
    if ix < 0 or iz < 0 or ix >= POD['nx'] or iz >= POD['nz']: return None
    c = iz * POD['nx'] + ix
    for i in range(POD['start'][c], POD['start'][c] + POD['cnt'][c]):
        if abs(POD['H'][i] - G_Y) < 0.65 and POD['C'][i] >= 1.9: return float(POD['H'][i])
    return None
def ground_h(x, z):
    h = podium_h(x, z)
    if h is not None: return h
    ix = int((x - gx0) / gcell); iz = int((z - gz0) / gcell)
    if ix < 0 or iz < 0 or ix >= gnx or iz >= gnz: return None
    if not GR[iz, ix]: return None
    q = GH[iz, ix]; return None if q == 255 else ghB + q * ghS

def to_web(fr, u, v):
    a = math.radians(fr['a'])
    return fr['cx'] + u * math.cos(a) - v * math.sin(a), fr['cz'] + u * math.sin(a) + v * math.cos(a)

def entrance(fr, lobby, avoid):
    """Shortest straight passage (PASS_W wide) along +-u/+-v from the lobby edge to street cells at ~ground height."""
    best = None
    cu, cv = (lobby[0] + lobby[2]) / 2, (lobby[1] + lobby[3]) / 2
    for ax in (0, 1):
        for sgn in (-1, 1):
            # slide the passage centre line across the lobby edge to find the shortest exit
            span = (lobby[1], lobby[3]) if ax == 0 else (lobby[0], lobby[2])
            for c in np.linspace(span[0] + PASS_W / 2, span[1] - PASS_W / 2, max(1, int((span[1] - span[0] - PASS_W) / 0.5) + 1)):
                start = (lobby[2] if sgn > 0 else lobby[0]) if ax == 0 else (lobby[3] if sgn > 0 else lobby[1])
                # the passage must open onto the part of the lobby the main stair reaches
                inner = start - sgn * 0.35
                pts_in = [((inner, c + f) if ax == 0 else (c + f, inner)) for f in (-0.9, 0, 0.9)]
                if avoid and not all(avoid(*p) for p in pts_in): continue
                def street_at(pos):
                    hs = []
                    for f in (-PASS_W / 2 + 0.3, 0, PASS_W / 2 - 0.3):
                        u, v = (pos, c + f) if ax == 0 else (c + f, pos)
                        x, z = to_web(fr, u, v)
                        h = ground_h(x, z)
                        if h is not None and abs(h - G_Y) < 0.65: hs.append(h)
                    return hs
                for k in range(1, 400):
                    d = k * 0.25
                    pos = start + sgn * d
                    hs = street_at(pos)
                    # the hand-over apron (0.5 m past the outer end, 1 m further out) and a body width beyond it must be street too
                    if len(hs) == 3 and all(len(street_at(pos + sgn * e)) == 3 for e in (0.5, 1.0, 1.25, 1.5, 1.75)):
                        L = d + 1.0  # run 1 m into the street so the hand-over cell is solidly walkable
                        if best is None or L < best[0]:
                            best = (L, ax, sgn, c, start, round(float(np.median(hs)), 2))
                        break
                    if d > 20: break
    if not best: return None
    L, ax, sgn, c, start, hs = best
    end = start + sgn * L
    if ax == 0:
        r = [min(start, end), c - PASS_W / 2, max(start, end), c + PASS_W / 2]
    else:
        r = [c - PASS_W / 2, min(start, end), c + PASS_W / 2, max(start, end)]
    return {'rect': [cm(x) for x in r], 'ax': ax, 'dir': sgn, 'len': round(L, 2), 'hs': hs}


def _hulls():
    wd = open(f'{REPO}/src/data/walk_data.js').read()
    return {m.group(1): json.loads(m.group(2)) for m in re.finditer(r"(T\d): \{ name: '\w+', pts: (\[\[.*?\]\]) \}", wd)}
HULLS = _hulls()

def _in_poly(p, x, z):
    ins = False
    for i in range(len(p)):
        a = p[i - 1]; b = p[i]
        if (b[1] > z) != (a[1] > z) and x < (a[0] - b[0]) * (z - b[1]) / (a[1] - b[1]) + b[0]: ins = not ins
    return ins

def entrance_legs(fr, lobby, avoid, self_id):
    """Two-leg arcade (PASS_W wide) for a tower with no straight street exit: leg 1 leaves the lobby edge, leg 2 turns 90 deg.
    The cheapest L whose legs stay out of the other towers' plan hulls and whose outer end reaches street cells at ~ground height."""
    def clear(u, v):
        x, z = to_web(fr, u, v)
        return not any(k != self_id and _in_poly(p, x, z) for k, p in HULLS.items())
    def rect_clear(r):
        n = max(2, int(max(r[2] - r[0], r[3] - r[1])))
        return all(clear(r[0] + (r[2] - r[0]) * i / n, r[1] + (r[3] - r[1]) * j / 2) for i in range(n + 1) for j in range(3))
    cands = []
    for ax in (0, 1):
        for sgn in (-1, 1):
            span = (lobby[1], lobby[3]) if ax == 0 else (lobby[0], lobby[2])
            start = (lobby[2] if sgn > 0 else lobby[0]) if ax == 0 else (lobby[3] if sgn > 0 else lobby[1])
            for c in np.linspace(span[0] + PASS_W / 2, span[1] - PASS_W / 2, max(1, int((span[1] - span[0] - PASS_W) / 0.5) + 1)):
                inner = start - sgn * 0.35
                if avoid and not all(avoid(*((inner, c + f) if ax == 0 else (c + f, inner))) for f in (-0.9, 0, 0.9)): continue
                for L1 in np.arange(4.5, 60, 1.0):
                    end = start + sgn * L1
                    for s2 in (-1, 1):
                        for k in range(18, 300):
                            d = k * 0.25
                            op = c + s2 * d
                            hs = []
                            for f in (-PASS_W / 2 + 0.3, 0, PASS_W / 2 - 0.3):
                                a = end - sgn * PASS_W / 2 + f
                                u, v = (a, op) if ax == 0 else (op, a)
                                x, z = to_web(fr, u, v); h = ground_h(x, z)
                                if h is not None and abs(h - G_Y) < 0.65: hs.append(h)
                            if len(hs) == 3:
                                cands.append((L1 + d + 1.0, ax, sgn, float(c), L1, s2, d + 1.0, start, end, round(float(np.median(hs)), 2)))
                                break
    cands.sort(key=lambda t: t[0])
    for tot, ax, sgn, c, L1, s2, L2, start, end, hs in cands:
        a0, a1 = sorted((start, end))
        r1 = [a0, c - PASS_W / 2, a1, c + PASS_W / 2] if ax == 0 else [c - PASS_W / 2, a0, c + PASS_W / 2, a1]
        b0, b1 = sorted((c, c + s2 * L2)); e0, e1 = sorted((end - sgn * PASS_W, end))
        r2 = [e0, b0, e1, b1] if ax == 0 else [b0, e0, b1, e1]
        if rect_clear(r1) and rect_clear(r2):
            return {'rect': [cm(x) for x in r1], 'ax': ax, 'dir': sgn, 'len': round(tot, 2), 'hs': hs, 'arcade': True,
                    'legs': [{'rect': [cm(x) for x in r1], 'ax': ax, 'dir': sgn}, {'rect': [cm(x) for x in r2], 'ax': 1 - ax, 'dir': s2}]}
    return None

# PR-E: basements (no GLB geometry below the street: CAD storeys, B1 13' and B2 25' below G) and podium floors 1-5 (the GLB
# parking deck tops P1-P5 from podium.bin; the CAD's 19'/29'/39'/49'/62' do not match the GLB's 7.32 m ground storey)
EMG_TO_B2 = ('T1', 'T2')
EMG_PAD, EMG_LAND = 0.15, 1.6    # PR-E emg region below floor 6: shaft rect + this round it, + EMG_LAND on its floor-landing end
BAS_Y = {'B2': round(G_Y - 25 * 0.3048, 3), 'B1': round(G_Y - 13 * 0.3048, 3)}
POD_Y = [8.08, 12.96, 17.83, 22.71, 27.59]

def levels():
    out = [{'n': 'B2', 'y': BAS_Y['B2'], 'plan': 'bas'}, {'n': 'B1', 'y': BAS_Y['B1'], 'plan': 'bas'}]
    out.append({'n': 'G', 'y': G_Y, 'plan': 'gnd', 'top': LOBBY_TOP})
    for i, y in enumerate(POD_Y): out.append({'n': 1 + i, 'y': y, 'plan': 'pod'})
    for i in range(14): out.append({'n': 6 + i, 'y': round(TYP0 + i * FH, 3), 'plan': 'typ'})
    out.append({'n': 20, 'y': CONN_Y, 'plan': 'conn'})
    for i in range(15): out.append({'n': 21 + i, 'y': round(UP0 + i * FH, 3), 'plan': 'typ'})
    out.append({'n': 'R', 'y': ROOF_Y, 'plan': None})
    return out

# ---------- bridges ----------
def compute_decks():
    br = json.load(open(f'{GEN}/bridges_tris.json'))
    pts = []
    for o in br:
        if o['mat'] != 'concrete': continue
        T = np.array(o['tris']).reshape(-1, 3, 3)
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); Ln = np.linalg.norm(n, axis=1); ny = n[:, 1] / np.maximum(Ln, 1e-9)
        cy = T[:, :, 1].mean(1); m = (ny > 0.98) & (cy > 74.0) & (cy < 74.2)
        pts.append(T[m])
    D = np.concatenate(pts)
    # cluster deck triangles into strips by centroid connectivity (1.5 m)
    C = D[:, :, [0, 2]].mean(1)
    lab = -np.ones(len(C), int); k = 0
    for i in range(len(C)):
        if lab[i] >= 0: continue
        stack = [i]; lab[i] = k
        while stack:
            j = stack.pop()
            near = np.where((lab < 0) & (np.hypot(*(C - C[j]).T) < 3.0))[0]
            lab[near] = k; stack.extend(near.tolist())
        k += 1
    decks = []
    for c in range(k):
        P = D[lab == c][:, :, [0, 2]].reshape(-1, 2)
        area = 0
        for tri in D[lab == c]:
            a, b, d = tri[:, [0, 2]]; area += abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) / 2
        if area < 50: continue
        best = None
        for ang in np.radians(np.arange(0, 180, 0.25)):
            cth, sth = math.cos(ang), math.sin(ang)
            q = P @ np.array([[cth, -sth], [sth, cth]])
            ext = np.ptp(q, axis=0); ar = ext[0] * ext[1]
            if best is None or ar < best[0]: best = (ar, ang, q.min(0), q.max(0))
        ar, ang, mn, mx = best
        cth, sth = math.cos(ang), math.sin(ang)
        # long axis = x' if longer
        L0, W0 = mx - mn
        ctr = np.array([(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2]) @ np.array([[cth, sth], [-sth, cth]])
        if L0 >= W0: axis = (cth, sth); L, Wd = L0, W0
        else: axis = (-sth, cth); L, Wd = W0, L0
        a = ctr - np.array(axis) * L / 2; b = ctr + np.array(axis) * L / 2
        # which towers do the ends touch
        def nearest(p):
            return min(transform, key=lambda t: math.dist(p, transform[t]['site_center_xz']))
        decks.append({'a': [round(a[0], 2), round(a[1], 2)], 'b': [round(b[0], 2), round(b[1], 2)], 'w': round(Wd, 2),
                      'y': 74.08, 'fill': round(area / (L * Wd), 3), 'link': [nearest(a), nearest(b)]})
    uniq = []
    for dk in decks:
        if not any(math.dist(dk['a'], u['a']) < 1 and math.dist(dk['b'], u['b']) < 1 for u in uniq): uniq.append(dk)
    decks = uniq
    return decks

DECKS = compute_decks()

report = {}
for t in range(1, 8):
    tid = f'T{t}'
    tr = transform[tid]
    fr = {'cx': tr['site_center_xz'][0], 'cz': tr['site_center_xz'][1], 'a': tr['site_angle_deg']}
    slab = spec[tid]['slab_outline_uv']['vertices_uv']
    typ_d = load(t, 'typical_07-12'); conn_d = load(t, 'floor20_connect')
    sb = np.asarray(slab); sbox = [sb[:, 0].min(), sb[:, 1].min(), sb[:, 0].max(), sb[:, 1].max()]
    keep_slab = lambda p: in_box(p, sbox, 0.6)
    from shapely.geometry import Polygon as _SP
    typ = extract_plan(typ_d, keep_slab, solid=tid in SOLID, outer=_SP(slab).buffer(0), core=[l['bbox'] for l in typ_d['lifts']])
    if tid in SOLID: GLB_GAPS[tid] = restore_glb_gaps(typ, GLB_SOLIDS[tid]['typ']['solid'], _SP(slab).buffer(0))
    if tid in SOLID: POCKETS[tid] = open_pockets(typ, GLB_SOLIDS[tid]['typ']['solid'], _SP(slab).buffer(0), [l['bbox'] for l in typ_d['lifts']] + [s_['box'] if 'box' in s_ else s_.get('bbox') for s_ in typ_d['stairs']], GLB_SOLIDS[tid]['typ'].get('rail', []))
    if tid in SOLID: print(tid, 'typ solid', SOLID_STATS[-1], 'glb gaps', GLB_GAPS.get(tid), 'pockets', POCKETS.get(tid))
    conn = extract_plan(conn_d, keep_slab)
    for kind, pl in (('typ', typ), ('conn', conn)):
        pl['doors'] += [list(x) for x in EXTRA_DOORS.get(tid, {}).get(kind, ())]
    door_cuts = {'typ': open_doorways(typ), 'conn': open_doorways(conn)}
    # stairs from the typical plan
    lifts_b = [l['bbox'] for l in typ_d['lifts']]
    # The GLB slab outline has the GLB stair-well notches cut out of it; re-open the core so the DWG walls decide.
    core_open = core_rects(typ_d['stairs'], lifts_b, sbox) + stair_notches(slab, typ_d['stairs'])
    G, A = raster_plan(typ, slab, core_open)
    lc = np.mean([[(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] for b in lifts_b], axis=0)
    ent = typ_d['door_entries_ENT']
    # corridor seed: lift lobby fronts + ENT points (flat entrances sit on the corridor)
    seeds = []
    for e in ent:
        for du in (-0.3, 0, 0.3):
            for dv in (-0.3, 0, 0.3): seeds.append(cell(G, e[0] + du, e[1] + dv))
    for b in lifts_b:
        for side in ((b[0] - 0.6, (b[1] + b[3]) / 2), (b[2] + 0.6, (b[1] + b[3]) / 2), ((b[0] + b[2]) / 2, b[1] - 0.6), ((b[0] + b[2]) / 2, b[3] + 0.6)):
            seeds.append(cell(G, *side))
    # clear the stair tread zones first so they do not block the flood
    A2 = A.copy()
    for s in typ_d['stairs']:
        b = s['bbox']; fill_poly(G, A2, [(b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3])], 1)
    R = flood(A2, seeds)
    stairs = [stair_spec(s, G, A2, R, lc) for s in typ_d['stairs']]
    # lift door face (0:-u 1:+u 2:-v 3:+v) = the side whose outside strip the corridor flood reaches most
    def lift_face(c, plan):
        b = [x / 100 for x in c[:4]]
        # DWG lift doors are drawn as door lines just outside one face: prefer that face
        cand = []
        for dseg in plan['doors']:
            mu_, mv_ = (dseg[0] + dseg[2]) / 200, (dseg[1] + dseg[3]) / 200
            dd = [abs(mu_ - b[0]) if b[1] - 0.2 < mv_ < b[3] + 0.2 else 9, abs(mu_ - b[2]) if b[1] - 0.2 < mv_ < b[3] + 0.2 else 9,
                  abs(mv_ - b[1]) if b[0] - 0.2 < mu_ < b[2] + 0.2 else 9, abs(mv_ - b[3]) if b[0] - 0.2 < mu_ < b[2] + 0.2 else 9]
            f = int(np.argmin(dd))
            if dd[f] < 0.6: cand.append((dd[f], f))
        if cand: return min(cand)[1]
        best, bf = -1, 0
        for f in range(4):
            hits = 0
            for t_ in np.linspace(0.2, 0.8, 7):
                if f < 2: u, v = (b[0] - 0.4 if f == 0 else b[2] + 0.4), b[1] + t_ * (b[3] - b[1])
                else: u, v = b[0] + t_ * (b[2] - b[0]), (b[1] - 0.4 if f == 2 else b[3] + 0.4)
                j, i = cell(G, u, v)
                if 0 <= j < R.shape[0] and 0 <= i < R.shape[1] and R[j, i]: hits += 1
            if hits > best: best, bf = hits, f
        return bf
    for plan in (typ, conn):
        plan['lifts'] = [c[:4] + [lift_face(c, plan)] for c in plan['lifts']]
        # PR-5: a lift between two bank neighbours (side by side, same face line, < 0.8 m apart) that both face one way takes that
        # face (T6: the second car has no DWG door line and the flood fallback picked its back)
        ls = plan['lifts']
        for i, c in enumerate(ls):
            nb = [o for j, o in enumerate(ls) if j != i and (
                (abs(o[0] - c[0]) < 30 and abs(o[2] - c[2]) < 30 and min(abs(o[1] - c[3]), abs(c[1] - o[3])) < 80) or
                (abs(o[1] - c[1]) < 30 and abs(o[3] - c[3]) < 30 and min(abs(o[0] - c[2]), abs(c[0] - o[2])) < 80))]
            if len(nb) >= 2 and len({o[4] for o in nb}) == 1 and nb[0][4] != c[4]:
                c[4] = nb[0][4]
    # debug/test spawn on residential floors: reachable corridor cell nearest the lifts with 0.5 m clearance
    from scipy.ndimage import distance_transform_edt
    clear = distance_transform_edt(A2 == 0) * CELL
    js, is_ = np.where((R == 1) & (clear >= 0.5))
    uu = G['u0'] + (is_ + 0.5) * CELL; vv = G['v0'] + (js + 0.5) * CELL
    k_ = int(np.argmin(np.hypot(uu - lc[0], vv - lc[1])))
    spawn = [cm(uu[k_]), cm(vv[k_])]
    # main stair = nearest the lift cluster; it alone runs down to the ground lobby
    dist = [math.dist([(st['box'][0] + st['box'][2]) / 200, (st['box'][1] + st['box'][3]) / 200], lc) for st in stairs]
    main = int(np.argmin(dist))
    for i, st in enumerate(stairs):
        # PR-E: the main stair runs on down through the podium floors to B2; the emergency stair to G, and on to B2 where the
        # CAD has it on the basement / podium sheets in the same shaft (T1, T2: PR-E-NOTES.md stair table)
        st['from'] = 'B2' if i == main or tid in EMG_TO_B2 else 'G'
        st['to'] = 'R'
        st['id'] = 'main' if i == main else 'emg'
    # ground lobby: hull of lifts + main stair shaft, padded
    ms = shaft_rect(stairs[main])
    allb = lifts_b + [ms]
    lobby = [min(b[0] for b in allb) - 1.5, min(b[1] for b in allb) - 1.5, max(b[2] for b in allb) + 1.5, max(b[3] for b in allb) + 1.5]
    if t == 4:
        gnd_d = load(3, 'ground', fit=4, mirror_u=True); gnd = extract_plan(gnd_d, lambda p: in_box(p, lobby, -0.05), mirror_u=True)
        gnd_src = 'U-T3 ground mirrored u->-u (Alpha ground core missing in the DWG; T4 typical = T3 typical mirrored in u)'
    else:
        gnd_d = load(t, 'ground'); gnd = extract_plan(gnd_d, lambda p: in_box(p, lobby, -0.05))
        gnd_src = f'U-T{t} ground'
    # ground lifts: use the typical lift boxes (same core all the way up)
    gnd['lifts'] = [list(c) for c in typ['lifts']]
    gnd['cols'] = [c for c in gnd['cols'] if in_box(((c[0] + c[2]) / 200, (c[1] + c[3]) / 200), lobby, -0.05)]
    # ground lobby reachability: raster the ground plan inside the lobby rect, flood from the main stair's floor landing
    lobby_poly = rect_poly(lobby)
    Gg, Ag = raster_plan(gnd, lobby_poly, [])
    stm = stairs[main]; bm = [x / 100 for x in stm['box']]; axm = stm['ax']
    la = [(bm[0] + bm[2]) / 2, (bm[1] + bm[3]) / 2]
    sh = shaft_rect(stm); fill_poly(Gg, Ag, rect_poly(sh), 1)
    la[axm] = (sh[axm] - 0.7) if stm['enter'] < 0 else (sh[2 + axm] + 0.7)
    seeds_g = [cell(Gg, la[0] + du, la[1] + dv) for du in (-0.6, -0.3, 0, 0.3, 0.6) for dv in (-0.6, -0.3, 0, 0.3, 0.6)]
    Rg = flood(Ag, seeds_g)
    def lobby_ok(u, v):
        j, i = cell(Gg, u, v)
        return 0 <= j < Rg.shape[0] and 0 <= i < Rg.shape[1] and bool(Rg[j, i])
    ent_p = entrance(fr, lobby, lobby_ok)
    if ent_p is None:
        ent_p = entrance(fr, lobby, None)
        if ent_p: ent_p['forced'] = True
    if ent_p is None:
        ent_p = entrance_legs(fr, lobby, lobby_ok, tid)
    if ent_p:
        # open a doorway: drop ground walls/lines that cross the passage mouth (passage rect pushed 1.2 m into the lobby)
        r = [x / 100 for x in ent_p['rect']]; ax_, sg_ = ent_p['ax'], ent_p['dir']
        mouth = list(r)
        if sg_ > 0: mouth[ax_] -= 1.2
        else: mouth[2 + ax_] += 1.2
        def hits(f):
            us = f[0::2]; vs = f[1::2]
            return not (max(us) / 100 < mouth[0] or min(us) / 100 > mouth[2] or max(vs) / 100 < mouth[1] or min(vs) / 100 > mouth[3])
        gnd['walls'] = [w for w in gnd['walls'] if not hits(w)]
        gnd['lines'] = [w for w in gnd['lines'] if not hits(w)]
    # Hand fixes after the stage-3 connectivity check: the inferred floor-landing end of these stairs was a dead-end
    # pocket on the typical floors, so flip it (and its landing depths). Shaft rects and cut boxes stay the same.
    for sid in STAIR_FLIP.get(tid, ()):
        for st in stairs:
            if st['id'] == sid:
                st['enter'] = -st['enter']; st['dA'], st['dB'] = st['dB'], st['dA']
    for st in stairs:
        st['up'] = 1 if st['id'] in STAIR_UP.get(tid, ()) else 0
    lobby_cm = [cm(x) for x in lobby]
    # PR-3: sky bridge doorways. A deck end that meets this tower square to its frame gets a conn plan open rect from 1.0 m
    # inside the facade to DECK_REACH out over the deck (the walker hands over to the tower within 1.3 m of the deck end and
    # its edge probes need floor 0.25 m further), and a GLB cut box matching the runtime doorway box (manager.js
    # cutMatrices: 1.6 m deep, deck width less 0.4 m each side, floor + 0.05..2.6 m), so the GLB facade there no longer
    # blocks the raster either (the T5-T6 and T6-T7 decks stopped at the tower end).
    deck_cuts, deck_open = [], []
    for di, dk in enumerate(DECKS):
        if tid not in dk['link']: continue
        end = dk['link'].index(tid)
        a_, b_ = (dk['a'], dk['b']) if end == 0 else (dk['b'], dk['a'])
        ang = math.degrees(math.atan2(b_[1] - a_[1], b_[0] - a_[0])) - fr['a']
        rel = ang % 90
        if min(rel, 90 - rel) > 1.0: continue
        # deck axis in tower-local coords (unit, pointing out of the tower along the deck from this end) and the end point
        A = math.radians(fr['a'])
        def loc(x, z):
            dx, dz = x - fr['cx'], z - fr['cz']; return (dx * math.cos(A) + dz * math.sin(A), -dx * math.sin(A) + dz * math.cos(A))
        e0 = loc(*a_); e1 = loc(*b_); L = math.dist(e0, e1); t_ = ((e1[0] - e0[0]) / L, (e1[1] - e0[1]) / L)
        ax_ = 0 if abs(t_[0]) > abs(t_[1]) else 1; sg = 1 if t_[ax_] > 0 else -1; half = dk['w'] / 2
        def rect(s0, s1, hw):
            lo, hi = sorted((e0[ax_] + sg * s0, e0[ax_] + sg * s1)); c = e0[1 - ax_]
            return [lo, c - hw, hi, c + hw] if ax_ == 0 else [c - hw, lo, c + hw, hi]
        deck_open.append(rect(-DECK_INSIDE, DECK_REACH, half - 0.6))
        deck_cuts.append({'id': f'deck{di}', 'rect': [cm(x) for x in rect(-0.8, 0.8, half - 0.4)], 'y0': round(dk['y'] + 0.05, 3), 'y1': round(dk['y'] + 2.6, 3)})
    cuts = [
        {'id': 'main', 'rect': [cm(x) for x in clip_cut(ms, slab, core_open, STAIR_CUT_INSET)], 'y0': 0.3, 'y1': ROOF_Y + 0.2},
        {'id': 'emg', 'rect': [cm(x) for x in clip_cut(shaft_rect(stairs[1 - main]), slab, core_open, STAIR_CUT_INSET)], 'y0': TYP0 - 0.4, 'y1': ROOF_Y + 0.2},
        # PR-E: the podium floors 1-5 are interior levels now, so the lobby cut runs up to under the floor-6 slab
        {'id': 'lobby', 'rect': lobby_cm, 'y0': 0.3, 'y1': round(TYP0 - SLAB - 0.05, 3)},
    ]
    cuts += deck_cuts
    for cid, r, span in EXTRA_CUTS.get(tid, ()):
        y0, y1 = span if isinstance(span, tuple) else (TYP0 - 0.4, ROOF_Y + 0.2) if span == 'typ' else (CONN_Y - 0.3, UP0 - SLAB - 0.05)
        cuts.append({'id': cid, 'rect': [cm(x) for x in r], 'y0': round(y0, 3), 'y1': round(y1, 3)})
    if ent_p:
        for li, leg in enumerate(ent_p.get('legs') or [{'rect': ent_p['rect']}]):
            cuts.append({'id': 'entry' if li == 0 else f'entry{li + 1}', 'rect': leg['rect'], 'y0': 0.3, 'y1': PASS_TOP + 0.05})
    for kind, pl in (('typ', typ), ('conn', conn)):
        pl['glb'] = GLB_SOLIDS[tid][kind]
    if deck_open: conn['open'] = [[cm(x) for x in r] for r in deck_open]   # floor 20 only (plan-level extra open rects)
    # PR-4: door leaves (hinge, swing side, type, free swing) for every DWG door line
    extra_d = {k: [list(x) for x in EXTRA_DOORS.get(tid, {}).get(k, ())] for k in ('typ', 'conn')}
    typ['leaves'] = door_leaves(typ, slab, core_open, stairs, typ['lifts'], extra_d['typ'], typ_d['door_entries_ENT'])
    conn['leaves'] = door_leaves(conn, slab, core_open + (deck_open or []), stairs, conn['lifts'], extra_d['conn'], conn_d['door_entries_ENT'])
    gnd['leaves'] = door_leaves(gnd, lobby_poly, [], [st for st in stairs if st['id'] == 'main'], gnd['lifts'], [])
    # ---- PR-E: B2/B1 ('bas', CAD basement1 sheet) and floors 1-5 ('pod', CAD floor03 sheet): the tower core inside the lobby
    # rect, same pipeline as the ground (extract, doorways, leaves). The DWG core is the same on every podium sheet (lift
    # centres within 0.1 m). Nothing of the DWG is kept inside the main stair shaft: in T5-T7 the walk's main stair (PR-B)
    # has no CAD stair below floor 6, so the DWG draws walls / columns where its flights run.
    msr = shaft_rect(stairs[main])
    # PR-E leftover: the emergency stair below floor 6 gets its own region (extra lobby rect `xr` of the lobby-kind plans): the
    # shaft + EMG_PAD, + EMG_LAND on the floor-landing end. On B2/B1 (T1/T2 only) a corridor joins it to the core when the
    # two are apart (no GLB below the street); on G..5 it stands alone (floors 1-4 open onto the parking deck through exits).
    est = stairs[1 - main]; esr = shaft_rect(est); eax = est['ax']
    ebox = [esr[0] - EMG_PAD, esr[1] - EMG_PAD, esr[2] + EMG_PAD, esr[3] + EMG_PAD]
    if est['enter'] < 0: ebox[eax] = esr[eax] - EMG_LAND
    else: ebox[2 + eax] = esr[2 + eax] + EMG_LAND
    eland = [(esr[0] + esr[2]) / 2, (esr[1] + esr[3]) / 2]; eland[eax] = (esr[eax] - 0.7) if est['enter'] < 0 else (esr[2 + eax] + 0.7)
    def overlaps(a, b): return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]
    xr = {'gnd': [ebox], 'pod': [ebox], 'bas': [ebox] if tid in EMG_TO_B2 else []}
    if tid in EMG_TO_B2 and not overlaps(ebox, lobby):
        # corridor along the separating axis, across the overlap of the two cross ranges (at least 1.4 m wide)
        sep = 0 if (ebox[2] < lobby[0] or ebox[0] > lobby[2]) else 1; c = 1 - sep
        lo_, hi_ = max(ebox[c], lobby[c]), min(ebox[2 + c], lobby[2 + c])
        if hi_ - lo_ < 1.4: mid = (lo_ + hi_) / 2; lo_, hi_ = mid - 0.7, mid + 0.7
        cor = [0, 0, 0, 0]; cor[c], cor[2 + c] = lo_, hi_
        cor[sep], cor[2 + sep] = (ebox[2 + sep] - 0.05, lobby[sep] + 0.05) if ebox[2 + sep] < lobby[sep] else (lobby[2 + sep] - 0.05, ebox[sep] + 0.05)
        xr['bas'].append(cor)
    def in_shaft(f, r=msr):
        us = [x / 100 for x in f[0::2]]; vs = [x / 100 for x in f[1::2]]
        return not (max(us) < r[0] + 0.05 or min(us) > r[2] - 0.05 or max(vs) < r[1] + 0.05 or min(vs) > r[3] - 0.05)
    def in_region(p, kind): return in_box(p, lobby, -0.05) or any(in_box(p, r, -0.05) for r in xr[kind])
    # the ground plan gains the emg region (the ground sheet inside it, nothing in the emg shaft) and its GLB cut box
    gx = extract_plan(gnd_d, lambda p: in_box(p, ebox, -0.05) and not in_box(p, lobby, -0.05), mirror_u=(t == 4))
    # (T3-T7: the CAD has no emergency stair below floor 6, so nothing of the DWG is kept in the whole region)
    gdrop = esr if tid in EMG_TO_B2 else ebox
    for key in ('walls', 'lines', 'doors', 'wins'): gnd[key] = [f for f in gnd[key] + gx[key] if not in_shaft(f, gdrop)]
    gnd['cols'] = [c for c in gnd['cols'] + gx['cols'] if not in_shaft(c, gdrop)]
    gnd['xr'] = [[cm(x) for x in ebox]]
    gnd['leaves'] = door_leaves(gnd, lobby_poly, [ebox], stairs, gnd['lifts'], [])
    cuts.append({'id': 'emgx', 'rect': [cm(x) for x in ebox], 'y0': 0.3, 'y1': round(TYP0 - SLAB - 0.05, 3)})
    core = {}; pr_emg = {}
    for kind, sheet in (('bas', 'basement1'), ('pod', 'floor03')):
        d_ = load(t, sheet, fit=t)
        if sheet not in FIT_PLANS:
            du_, dv_ = CAD_FIT[tid]; _shift_plan(d_, du_, dv_)
        pl = extract_plan(d_, lambda p, kind=kind: in_region(p, kind), solid=(tid in SOLID and kind == 'pod'))
        if tid in SOLID and kind == 'pod': print(tid, 'pod solid', SOLID_STATS[-1])
        pl['lifts'] = [list(c) for c in typ['lifts']]
        emg_here = bool(xr[kind])
        drop = [msr] + ([esr if tid in EMG_TO_B2 else ebox] if emg_here else []) + xr[kind][1:]
        for key in ('walls', 'lines', 'doors', 'wins'): pl[key] = [f for f in pl[key] if not any(in_shaft(f, r) for r in drop)]
        pl['cols'] = [c for c in pl['cols'] if not any(in_shaft(c, r) for r in drop)]
        pl['rooms'] = []
        if xr[kind]: pl['xr'] = [[cm(x) for x in r] for r in xr[kind]]
        open_doorways(pl)
        st_here = [st for st in stairs if st['id'] == 'main' or (emg_here and st['id'] == 'emg')]
        pl['leaves'] = door_leaves(pl, lobby_poly, xr[kind], st_here, pl['lifts'], [])
        # reachability inside the core: flood from the main stair landing and the lift fronts (+ the emg landing)
        Gc, Ac = raster_plan(pl, lobby_poly, xr[kind]); fill_poly(Gc, Ac, rect_poly(sh), 1)
        if emg_here: fill_poly(Gc, Ac, rect_poly(esr), 1)
        sd = list(seeds_g)
        for c in pl['lifts']:
            b = [x / 100 for x in c]
            sd += [cell(Gc, b[0] - 0.6, (b[1] + b[3]) / 2), cell(Gc, b[2] + 0.6, (b[1] + b[3]) / 2), cell(Gc, (b[0] + b[2]) / 2, b[1] - 0.6), cell(Gc, (b[0] + b[2]) / 2, b[3] + 0.6)]
        Rc0 = flood(Ac, sd)
        if emg_here:
            je, ie = cell(Gc, *eland); pr_emg[kind] = bool(0 <= je < Rc0.shape[0] and 0 <= ie < Rc0.shape[1] and Rc0[je, ie])
            sd += [cell(Gc, eland[0] + du, eland[1] + dv) for du in (-0.3, 0, 0.3) for dv in (-0.3, 0, 0.3)]
        Rc = flood(Ac, sd)
        core[kind] = (pl, Gc, Ac, Rc)
    bas, pod = core['bas'][0], core['pod'][0]
    # floors 1-5: deck exits = runs (>= 1.0 m) of the lobby rect edge with a reachable core cell just inside and a podium.bin
    # parking-deck layer (level height +-0.25 m, >= 1.9 m head room) just outside; per level (P5 lies inside the solid tower hull)
    def deck_h(x, z, y):
        if POD is None: return False
        ix = int((x - POD['x0']) / POD['cell']); iz = int((z - POD['z0']) / POD['cell'])
        if ix < 0 or iz < 0 or ix >= POD['nx'] or iz >= POD['nz']: return False
        c = iz * POD['nx'] + ix
        return any(abs(POD['H'][i] - y) < 0.25 and POD['C'][i] >= 1.9 for i in range(POD['start'][c], POD['start'][c] + POD['cnt'][c]))
    _, Gp, Ap, Rp = core['pod']
    def reach_p(u, v):
        j, i = cell(Gp, u, v); return 0 <= j < Rp.shape[0] and 0 <= i < Rp.shape[1] and bool(Rp[j, i])
    exits = {}
    regs = [lobby] + xr['pod']
    def in_regs(u, v): return any(r[0] < u < r[2] and r[1] < v < r[3] for r in regs)
    for li_, y in enumerate(POD_Y):
        rs = []
        for rg in regs:
          for ax_, at_, sg_ in ((1, rg[1], -1), (1, rg[3], 1), (0, rg[0], -1), (0, rg[2], 1)):
            lo_, hi_ = (rg[0], rg[2]) if ax_ == 1 else (rg[1], rg[3])
            run = []
            for q in list(np.arange(lo_ + 0.1, hi_ - 0.05, 0.1)) + [None]:
                ok = False
                if q is not None:
                    ui, vi = (q, at_ - sg_ * 0.3) if ax_ == 1 else (at_ - sg_ * 0.3, q)
                    uo, vo = (q, at_ + sg_ * 0.45) if ax_ == 1 else (at_ + sg_ * 0.45, q)
                    ok = reach_p(ui, vi) and not in_regs(uo, vo) and deck_h(*to_web(fr, uo, vo), y) and deck_h(*to_web(fr, (uo + ui) / 2 if ax_ == 0 else uo, (vo + vi) / 2 if ax_ == 1 else vo), y)
                if ok: run.append(q)
                elif run:
                    if run[-1] - run[0] >= 1.0:
                        a_, b_ = run[0] - 0.05, run[-1] + 0.05
                        r_ = [a_, min(at_, at_ - sg_ * 0.4), b_, max(at_, at_ - sg_ * 0.4)] if ax_ == 1 else [min(at_, at_ - sg_ * 0.4), a_, max(at_, at_ - sg_ * 0.4), b_]
                        r_ = [min(r_[0], r_[2]), min(r_[1], r_[3]), max(r_[0], r_[2]), max(r_[1], r_[3])]
                        if ax_ == 1: r_[1], r_[3] = (at_ - 0.4, at_ + 0.6) if sg_ > 0 else (at_ - 0.6, at_ + 0.4)
                        else: r_[0], r_[2] = (at_ - 0.4, at_ + 0.6) if sg_ > 0 else (at_ - 0.6, at_ + 0.4)
                        rs.append([cm(x) for x in r_] + [ax_, sg_])
                    run = []
        exits[str(1 + li_)] = rs
    pod['exits'] = exits
    pr_e = {k: {'reach_m2': round(float(core[k][3].sum()) * CELL * CELL, 1), 'open_m2': round(float((core[k][2] == 0).sum()) * CELL * CELL, 1)} for k in core}
    pr_e['exits'] = {k: len(v) for k, v in exits.items()}
    pr_e['emg_joined'] = pr_emg
    leaf_report = {k: [x[2] if x else None for x in p['leaves']] for k, p in (('typ', typ), ('conn', conn), ('gnd', gnd))}
    # PR-5: lift cars. The shaft is the DWG lift box of the typical plan (the core runs straight through every level; the ground
    # plan uses the same boxes), the door face is lift_face. 'cargo' where the DWG labels the box (or the nearest lift label to it)
    # "Cargo Lift", else 'pass' ("Pass. Lift", 9'-0" x 6'-0"). Stops: every level with a plan, bottom to top (the basements and
    # floors 1-5 join here once they are levels).
    lbl = [x for x in typ_d.get('labels', []) if re.match(r'^(Pass|Cargo)', x.get('name', ''), re.I) and 'uv' in x]
    def box_d(b, p): return math.hypot(max(b[0] - p[0], 0, p[0] - b[2]), max(b[1] - p[1], 0, p[1] - b[3]))
    cars = []
    for c in typ['lifts']:
        b = [x / 100 for x in c[:4]]
        src = min(typ_d['lifts'], key=lambda l: math.dist(((l['bbox'][0] + l['bbox'][2]) / 2, (l['bbox'][1] + l['bbox'][3]) / 2), ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)))
        cargo = any('cargo' in str(x).lower() for x in src.get('labels', []))
        if not cargo and lbl:
            near = min(lbl, key=lambda x: box_d(b, x['uv']))
            cargo = box_d(b, near['uv']) < 0.6 and near['name'].lower().startswith('cargo')
        cars.append({'rect': list(c[:4]), 'face': c[4], 'kind': 'cargo' if cargo else 'pass'})
    lift_data = {'cars': cars, 'stops': [l['n'] for l in levels() if l['plan']]}
    # one GLB cut box per lift bank (cars side by side on one face line, < 0.8 m apart): the shafts, their side / back walls and
    # the lobby wall in front (runtime liftspec.js FRONT_OUT 0.42, SIDE_T 0.15), from the ground lobby floor to under the roof
    # slab; the runtime draws the shaft walls, landing doors and cars there (the GLB core fills the shafts on the upper floors)
    bank = list(range(len(cars)))
    def root(i):
        while bank[i] != i: i = bank[i]
        return i
    for i, a in enumerate(cars):
        for j, b in enumerate(cars):
            if j <= i or a['face'] != b['face']: continue
            ra, rb = a['rect'], b['rect']; ax = 0 if a['face'] < 2 else 1   # ax: the face-normal axis
            line = abs((ra[ax] if a['face'] % 2 == 0 else ra[2 + ax]) - (rb[ax] if b['face'] % 2 == 0 else rb[2 + ax])) < 30
            gap = max(rb[1 - ax] - ra[3 - ax], ra[1 - ax] - rb[3 - ax])
            if line and gap < 80: bank[root(j)] = root(i)
    for bi, r in enumerate(sorted({root(i) for i in range(len(cars))})):
        mem = [c for i, c in enumerate(cars) if root(i) == r]
        f = mem[0]['face']; ax = 0 if f < 2 else 1
        bb = [min(c['rect'][0] for c in mem), min(c['rect'][1] for c in mem), max(c['rect'][2] for c in mem), max(c['rect'][3] for c in mem)]
        bb[1 - ax] -= 15; bb[3 - ax] += 15
        if f % 2 == 0: bb[ax] -= 42; bb[2 + ax] += 15
        else: bb[2 + ax] += 42; bb[ax] -= 15
        cuts.append({'id': 'lifts' if bi == 0 else f'lifts{bi + 1}', 'rect': bb, 'y0': 0.3, 'y1': round(ROOF_Y - SLAB - 0.02, 3)})
    for pl_ in (typ, conn, gnd, bas, pod):
        if pl_ and pl_.get('solid'): pl_['doorT'], pl_['doorO'] = door_thickness(pl_)
    data = {
        'v': 1, 'id': tid, 'name': NAMES[t],
        'frame': fr,
        'note': 'Local u,v in integer cm. web x = cx + u*cos(a) - v*sin(a); web z = cz + u*sin(a) + v*cos(a); a = frame.a degrees. Group: position (cx,0,cz), rotation.y = -a (radians).',
        'consts': {'slab': SLAB, 'lobbyTop': LOBBY_TOP, 'passTop': PASS_TOP, 'riser': 0.1524},
        'levels': levels(),
        'slab': flat(slab),
        'plans': {'typ': typ, 'conn': conn, 'gnd': gnd, 'bas': bas, 'pod': pod},
        'lobby': lobby_cm,
        'open': [[cm(x) for x in r] for r in core_open],
        'entry': ent_p,
        'spawn': spawn,
        'stairs': [{k: v for k, v in st.items() if k != 'debug'} for st in stairs],
        'cuts': cuts,
        'lifts': lift_data,
    }
    s = json.dumps(data, separators=(',', ':'))
    open(f'{OUT}/{tid}.json', 'w').write(s)
    np.save(f'{GEN}/_gnd_{tid}.npy', np.where(Rg == 1, 2, Ag)); json.dump({'G': Gg}, open(f'{GEN}/_gnd_{tid}.json', 'w'))
    report[tid] = {'bytes': len(s), 'gnd_src': gnd_src, 'stairs': [st['debug'] | {'enter': st['enter'], 'dA': st['dA'], 'dB': st['dB'], 'id': st['id']} for st in stairs],
                   'entry': ent_p, 'prE': pr_e,
        'spawn': spawn, 'lifts': [c['kind'] for c in cars], 'door_cuts': door_cuts, 'walls': len(typ['walls']), 'lines': len(typ['lines']), 'doors': len(typ['doors']), 'wins': len(typ['wins']), 'leaves': leaf_report}
    np.save(f'{GEN}/_grid_{tid}.npy', A2); json.dump({'G': G}, open(f'{GEN}/_grid_{tid}.json', 'w'))
    np.save(f'{GEN}/_reach_{tid}.npy', R)

decks = DECKS
bj = {'v': 1, 'note': 'Connect (floor 20) bridge decks from bridges.glb up-facing concrete at y 74.08-74.10, web frame metres. Each deck is a rectangle from a to b, width w. Walkable at y; the GLB glass rails run along both long sides.', 'decks': decks}
open(f'{OUT}/bridges.json', 'w').write(json.dumps(bj, separators=(',', ':')))
report['bridges'] = decks
json.dump(report, open(f'{GEN}/report.json', 'w'), indent=1)
if LEAF_DBG:
    import pickle; pickle.dump(LEAF_DBG, open(f'{GEN}/_leaves_dbg.pkl', 'wb'))
print(json.dumps(report, indent=1)[:6000])
