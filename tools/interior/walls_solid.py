"""Phase 3: solid walls from the CAD WALL layer (shared by build_interior.py and ground_plan.py).

The DWG draws most walls as two parallel open lines (the two faces) and some as closed rings. The old pipeline extruded
every open line as its own 0.12 m strip (two "cardboard" slabs with a hollow between) and dropped closed rings wider than
0.8 m as hatch. solidify() turns them into solid, hole-free wall polygons:
  1. rings: thin rings (2*area/perimeter <= RING_T or min rotated-rect side <= RING_T) are solid walls. A wider ring on the
     WALL layer is an outline drawn round a space, not a fill: its edges join the lines. (The CAD extraction carries no
     HATCH entities, so "clearly filled" is never assumed.)
  2. pairing: two lines within ANG deg, PAIR_GAP apart (perpendicular), overlapping >= PAIR_OVER along their direction
     become one rectangle of the real gap thickness over the overlapped part; the rest of each line stays free for the
     next pairing or rule 3 (closest gaps first).
  3. leftover single lines: SINGLE_T thick centred on the line (SINGLE_T_OUT on the outer boundary or in the core).
  4. union, close gaps < 2*SNAP (T-junctions, corners), simplify, and split any polygon with holes into hole-free pieces
     (the runtime extrudes outlines only).
Door openings are cut afterwards by build_interior.open_doorways (CAD door lines); glass stays separate (plan.wins).
"""
import math
import re
from shapely.geometry import Polygon, LineString, MultiPolygon, Point, box
from shapely.ops import unary_union, split
from shapely import affinity
from shapely.validation import make_valid

ANG = 2.0            # deg
PAIR_GAP = (0.08, 0.40)
PAIR_OVER = 0.30
RING_T = 0.5
SINGLE_T = 0.115
SINGLE_T_OUT = 0.23
SNAP = 0.03
MIN_SEG = 0.05


def _polys(g):
    if g.is_empty: return []
    if isinstance(g, Polygon): return [g]
    return [p for p in getattr(g, 'geoms', []) if isinstance(p, Polygon) and not p.is_empty]


def _min_side(P):
    r = P.minimum_rotated_rectangle
    if not isinstance(r, Polygon): return 0.0
    c = list(r.exterior.coords)
    return min(math.dist(c[0], c[1]), math.dist(c[1], c[2]))


def _split_holes(P, depth=0):
    if not P.interiors or depth > 12: return [P]
    h = Polygon(P.interiors[0]); x = h.representative_point().x
    y0, y1 = P.bounds[1] - 1, P.bounds[3] + 1
    out = []
    for q in _polys(split(P, LineString([(x, y0), (x, y1)]))):
        out += _split_holes(q, depth + 1)
    return out


def _intervals_sub(free, a, b):
    out = []
    for s, e in free:
        if e <= a or s >= b: out.append((s, e)); continue
        if s < a: out.append((s, a))
        if e > b: out.append((b, e))
    return [(s, e) for s, e in out if e - s > 1e-3]


def solidify(rings, lines, outer=None, core=(), stats=None):
    """rings: closed point lists [(u, v), ...]; lines: segments ((ua, va), (ub, vb)) in metres.
    outer: shapely geometry of the floor outline (single lines within 0.3 m of its boundary get SINGLE_T_OUT);
    core: rects [u0, v0, u1, v1] (likewise). Returns hole-free shapely Polygons."""
    st = stats if stats is not None else {}
    solids, segs = [], []
    st.update(rings_solid=0, rings_outline=0, pairs=0, paired_m=0.0, single_m=0.0, lines_in=0)
    for r in rings:
        # run 3: make_valid keeps every lobe of a self-intersecting ring (buffer(0) can drop one; T3 / T4 walls)
        P = make_valid(Polygon(r))
        for p in _polys(P):
            if p.area < 0.005: continue
            t = 2 * p.area / max(p.length, 1e-6)
            if t <= RING_T or _min_side(p) <= RING_T: solids.append(p); st['rings_solid'] += 1
            else:
                st['rings_outline'] += 1
                c = list(p.exterior.coords)
                segs += [(c[i], c[i + 1]) for i in range(len(c) - 1)]
    segs += [tuple(map(tuple, s)) for s in lines]
    S = []
    for a, b in segs:
        L = math.dist(a, b)
        if L < MIN_SEG: continue
        d = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        S.append({'a': a, 'd': d, 'L': L, 'free': [(0.0, L)]})
    st['lines_in'] = len(S)
    cands = []
    for i in range(len(S)):
        si = S[i]; ni = (-si['d'][1], si['d'][0])
        for j in range(i + 1, len(S)):
            sj = S[j]
            cosang = abs(si['d'][0] * sj['d'][0] + si['d'][1] * sj['d'][1])
            if cosang < math.cos(math.radians(ANG)): continue
            pa = ((sj['a'][0] - si['a'][0]) * ni[0] + (sj['a'][1] - si['a'][1]) * ni[1])
            eb = (sj['a'][0] + sj['d'][0] * sj['L'], sj['a'][1] + sj['d'][1] * sj['L'])
            pb = ((eb[0] - si['a'][0]) * ni[0] + (eb[1] - si['a'][1]) * ni[1])
            gap = (pa + pb) / 2
            if not (PAIR_GAP[0] <= abs(gap) <= PAIR_GAP[1]) or abs(pa - pb) > 0.03: continue
            ta = (sj['a'][0] - si['a'][0]) * si['d'][0] + (sj['a'][1] - si['a'][1]) * si['d'][1]
            tb = (eb[0] - si['a'][0]) * si['d'][0] + (eb[1] - si['a'][1]) * si['d'][1]
            lo, hi = max(0.0, min(ta, tb)), min(si['L'], max(ta, tb))
            if hi - lo < PAIR_OVER: continue
            cands.append((abs(gap), i, j, gap, ta, tb))
    cands.sort()
    for _, i, j, gap, ta, tb in cands:
        si, sj = S[i], S[j]
        sgn = 1 if tb >= ta else -1
        # j's free intervals in i's parameter
        jf = [tuple(sorted((ta + sgn * s, ta + sgn * e))) for s, e in sj['free']]
        for s, e in si['free']:
            for js, je in jf:
                lo, hi = max(s, js, 0.0), min(e, je, si['L'])
                if hi - lo < PAIR_OVER: continue
                ni = (-si['d'][1], si['d'][0])
                p0 = (si['a'][0] + si['d'][0] * lo, si['a'][1] + si['d'][1] * lo)
                p1 = (si['a'][0] + si['d'][0] * hi, si['a'][1] + si['d'][1] * hi)
                q1 = (p1[0] + ni[0] * gap, p1[1] + ni[1] * gap); q0 = (p0[0] + ni[0] * gap, p0[1] + ni[1] * gap)
                solids.append(Polygon([p0, p1, q1, q0]).buffer(0))
                st['pairs'] += 1; st['paired_m'] += hi - lo
                si['free'] = _intervals_sub(si['free'], lo, hi)
                jlo, jhi = sorted(((lo - ta) * sgn, (hi - ta) * sgn))
                sj['free'] = _intervals_sub(sj['free'], jlo, jhi)
                break
            else:
                continue
            break
    ob = outer.boundary if outer is not None else None
    cores = [box(*r) for r in core]
    for s in S:
        for lo, hi in s['free']:
            if hi - lo < MIN_SEG: continue
            p0 = (s['a'][0] + s['d'][0] * lo, s['a'][1] + s['d'][1] * lo)
            p1 = (s['a'][0] + s['d'][0] * hi, s['a'][1] + s['d'][1] * hi)
            ln = LineString([p0, p1])
            thick = (ob is not None and ln.distance(ob) < 0.3) or any(c.intersects(ln) for c in cores)
            solids.append(ln.buffer((SINGLE_T_OUT if thick else SINGLE_T) / 2, cap_style=2, join_style=2))
            st['single_m'] += hi - lo
    U = unary_union([p for p in solids if not p.is_empty])
    U = U.buffer(SNAP, join_style=2).buffer(-SNAP, join_style=2).simplify(0.005)
    out = []
    for p in _polys(U):
        if p.area < 0.004: continue
        out += [q for q in _split_holes(p) if q.area > 0.004]
    st['polys'] = len(out); st['area'] = round(sum(p.area for p in out), 2)
    st['paired_m'] = round(st['paired_m'], 2); st['single_m'] = round(st['single_m'], 2)
    return out


def wall_metres(polys):
    """Centre-line metres of wall polygons: area / mean thickness per piece (thin pieces: half the perimeter)."""
    m = 0.0
    for p in polys:
        r = p.minimum_rotated_rectangle
        c = list(r.exterior.coords) if isinstance(r, Polygon) else []
        if c:
            a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
            t = min(a, b)
            m += p.area / max(t, 0.05) if max(a, b) / max(t, 1e-6) > 3 else p.length / 2
    return round(m, 1)



# ---- Phase 3 run 3: GLB partitions that the runtime strips (gstrip.js) and that have no CAD wall within NEAR ----
NEAR = 0.3        # a GLB piece this close to a CAD wall / column is a duplicate of it
GAP_MIN_L = 0.6   # shorter pieces are trim / fins
GAP_MAX_T = 0.5   # thicker pieces are blocks (shafts, ducts), not partitions
TOUCH = 0.15      # an end this close to a wall / column / the outline counts as connected
FACADE_IN = 0.95  # region was inset by FACADE_ZONE; grow back (almost) to the outline for the room count


def _rect_dims(p):
    r = p.minimum_rotated_rectangle
    c = list(r.exterior.coords)
    a, b = math.dist(c[0], c[1]), math.dist(c[1], c[2])
    ax = (c[0], c[1]) if a >= b else (c[1], c[2])
    return max(a, b), min(a, b), r, ax


def _extend(rr, ax, L, by):
    """The rotated rect rr lengthened by 'by' at each end of its long axis ax (bridging the duplicate band to the walls)."""
    (x0, y0), (x1, y1) = ax
    ux, uy = (x1 - x0) / L, (y1 - y0) / L
    cx, cy = rr.centroid.x, rr.centroid.y
    out = []
    for x, y in list(rr.exterior.coords)[:-1]:
        s = 1 if (x - cx) * ux + (y - cy) * uy > 0 else -1
        out.append((x + s * ux * by, y + s * uy * by))
    return Polygon(out).buffer(0)


def glb_gaps(walls, cols, doors, rooms, glb_rects, region, edge):
    """walls: shapely Polygons of the plan's CAD walls; cols: column rects [u0, v0, u1, v1] m; doors: door lines
    [(ua, va), (ub, vb)] m; rooms: [name, u, v] (m); glb_rects: GLB solid section rects (m); region: where the runtime
    strips the GLB (slab outline inset by FACADE_ZONE, or the pod lobby rect inset 0.3); edge: the floor outline boundary.
    Returns (pieces, closure): pieces are dicts {poly, L, T, real, why, near_room, solid (real only: the piece's rotated
    rect extended NEAR at both ends)}; closure = enclosed free-space regions (doors closed) the real pieces add."""
    cad = unary_union(list(walls) + [box(*c) for c in cols])
    glb = unary_union([box(*r) for r in glb_rects])
    miss = glb.intersection(region).difference(cad.buffer(NEAR, join_style=2))
    anchor = unary_union([cad, edge])
    out = []
    for p in _polys(miss):
        if p.area < 0.02: continue
        L, T, rr, ax = _rect_dims(p)
        cx, cy = rr.centroid.x, rr.centroid.y
        nm = min(rooms, key=lambda r: math.dist((r[1], r[2]), (cx, cy))) if rooms else None
        d = dict(poly=p, L=round(L, 2), T=round(T, 3), real=False, why='', c=(round(cx, 2), round(cy, 2)),
                 near_room=nm[0] if nm and math.dist((nm[1], nm[2]), (cx, cy)) < 4 else '')
        if L < GAP_MIN_L: d['why'] = 'short'; out.append(d); continue
        if T > GAP_MAX_T: d['why'] = 'block'; out.append(d); continue
        (x0, y0), (x1, y1) = ax
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        ends = [Point(cx - ux * L / 2, cy - uy * L / 2), Point(cx + ux * L / 2, cy + uy * L / 2)]
        touch = [anchor.distance(e) <= TOUCH + NEAR for e in ends]   # the duplicate band was cut off each end
        if all(touch): d['real'] = True; d['why'] = 'spans'
        elif any(touch) and L >= 1.0 and re.search(r'bath|toilet|wash|kitch|wc|pwd|powder|store|laund', d['near_room'], re.I):
            d['real'] = True; d['why'] = 'wet/kitchen'
        else: d['why'] = 'free end' if any(touch) else 'free'
        if d['real']:
            sp = _extend(rr, ax, L, NEAR + 0.05)
            if T < SINGLE_T: sp = sp.buffer((SINGLE_T - T) / 2, join_style=2)   # CAD-style 0.115 m at least
            d['solid'] = sp
        out.append(d)

    def comps(extra):
        solid = unary_union([cad] + [LineString(dl).buffer(0.06) for dl in doors] + extra)
        free = region.buffer(FACADE_IN).difference(solid)
        return len([g for g in _polys(free) if g.area > 1.5])
    real = [d['solid'] for d in out if d['real']]
    return out, (comps(real) - comps([])) if real else 0
