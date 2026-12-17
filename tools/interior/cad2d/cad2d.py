"""CAD plan geometry for the Imperial tower (internal id T3).

Pure functions. Coordinates in are tower-local metres, before CAD_FIT.
Distances and areas are metres and square metres.
"""

import json
import math
import re
from statistics import median

from shapely import (
    Point,
    LineString,
    Polygon,
    box,
    get_parts,
    make_valid,
    maximum_inscribed_circle,
    node,
    set_precision,
    unary_union,
)
from shapely.ops import nearest_points, orient, polygonize, split

SNAP = 0.005
WALL_MIC = 0.20
CAP_MAX = 0.31
EXT = 0.04
DOORWAY = (0.60, 1.30)
THIN = 0.12
LABEL_NEAR = 1.0
SLIVER = 0.002
CAD_FIT = (0.025, 0.125)

_LIFT_CHAIN = 'hjgjklkijuljkl'
_SKIP = re.compile(r'^(C-?\d+|\d?SW\d+[A-Z]?|Up|Dn|W/R|[DW]\.\d+|W\.\d+|V)$')
_ENT = re.compile(r'^ENT\.?$')
_BRIDGE = re.compile(r'PEDESTAL\s+BRIDGE', re.I)
_DIM_PAIR = re.compile(
    r"""(\d+\s*'\s*-?\s*\d+\s*"?)\s*[xX×]\s*(\d+\s*'\s*-?\s*\d+\s*"?)"""
)
_DIM = re.compile(r"""\d+\s*'\s*-?\s*\d+\s*"?""")
_PASSAGE4 = re.compile(r"""4\s*'\s*-?\s*0\s*"?\s*WIDE\s*PASSAGE""", re.I)

_DOC = None  # (path, parsed json)


def load(path, plan):
    """Entity dicts for one plan sheet. Caches the file for region / GLB slab."""
    global _DOC
    path = str(path)
    if _DOC is None or _DOC[0] != path:
        with open(path, encoding='utf-8') as f:
            _DOC = (path, json.load(f))
    return list(_DOC[1]['sheets'][plan]['entities'])


def _region_box():
    (u0, v0), (u1, v1) = _DOC[1]['region']
    return box(u0, v0, u1, v1)


def _lines_of(geom):
    out = []
    if geom is None or geom.is_empty:
        return out
    for g in get_parts(geom):
        if g.geom_type == 'LineString' and g.length > 1e-9:
            out.append(g)
        elif g.geom_type == 'LinearRing' and g.length > 1e-9:
            out.append(LineString(g.coords))
    return out


def _polys_of(geom):
    out = []
    if geom is None:
        return out
    # polygonize() yields a GeometrySequence, which is iterable but not a geometry.
    if not hasattr(geom, 'geom_type'):
        for g in geom:
            out.extend(_polys_of(g))
        return out
    if geom.is_empty:
        return out
    if geom.geom_type == 'Polygon':
        if geom.area > 0:
            out.append(geom)
        return out
    if geom.geom_type == 'MultiPolygon':
        return [g for g in geom.geoms if g.area > 0]
    for g in get_parts(geom):
        if g.geom_type == 'Polygon' and not g.is_empty and g.area > 0:
            out.append(g)
        elif g.geom_type == 'MultiPolygon':
            out.extend(p for p in g.geoms if p.area > 0)
    return out


def lines(ents, layers, clip_region=True):
    """Every pts ring with at least two points on `layers`, as LineStrings.

    Entities with crosses=True are intersected with the tower region box
    (shrunk by 0) and only the LineString parts are kept.
    """
    region = _region_box() if clip_region else None
    out = []
    for e in ents:
        if e.get('layer') not in layers or e.get('type') == 'HATCH':
            continue
        for ring in e.get('pts') or []:
            if len(ring) < 2:
                continue
            ls = LineString(ring)
            if ls.is_empty or ls.length <= 1e-9:
                continue
            if clip_region and e.get('crosses'):
                out.extend(_lines_of(ls.intersection(region)))
            else:
                out.append(ls)
    return out


def _snap_lines(segs):
    out = []
    for ls in segs:
        if ls.is_empty or ls.length <= 1e-9:
            continue
        out.extend(_lines_of(set_precision(ls, SNAP)))
    return out


def _layer_kind(layer):
    if layer in ('COLUMNS HATCH', 'COLUMNS'):
        return 'col'
    if layer in ('SHEAR WALLS HATCH', 'SHEAR WALL'):
        return 'shear'
    return None


def struct_items(ents):
    """Shear and column solids tagged 'shear' or 'col'. Hatches are not unioned."""
    items = []
    for e in ents:
        if e.get('type') != 'HATCH':
            continue
        kind = _layer_kind(e.get('layer'))
        if kind is None:
            continue
        for path in e.get('paths') or []:
            if not path or len(path) < 3:
                continue
            for p in _polys_of(make_valid(Polygon(path))):
                if p.area > 0.02:
                    items.append({'poly': p, 'kind': kind})
    cover = unary_union([it['poly'] for it in items]) if items else None
    for e in ents:
        if e.get('type') != 'LWPOLYLINE' or not e.get('closed'):
            continue
        kind = _layer_kind(e.get('layer'))
        if kind is None or e.get('layer') not in ('SHEAR WALL', 'COLUMNS'):
            continue
        ring = (e.get('pts') or [[]])[0]
        if len(ring) < 4:
            continue
        for p in _polys_of(make_valid(Polygon(ring))):
            if p.area <= 0.02:
                continue
            if cover is not None and not cover.is_empty:
                if cover.intersection(p).area >= 0.95 * p.area:
                    continue
            items.append({'poly': p, 'kind': kind})
    return items


def struct_polys(ents):
    """Shear-wall and column polygons. Hatches are not unioned.

    Closed SHEAR WALL / COLUMNS rings are added only when a hatch does not
    already cover at least 95% of them.
    """
    return [it['poly'] for it in struct_items(ents)]


def _key(pt):
    return (round(float(pt[0]), 5), round(float(pt[1]), 5))


def _node_lines(segs):
    segs = [ls for ls in segs if ls is not None and not ls.is_empty and ls.length > 1e-9]
    if not segs:
        return []
    return _lines_of(node(unary_union(segs)))


def _mic(poly):
    try:
        g = maximum_inscribed_circle(poly, 0.002)
    except Exception:
        return 1e9
    if g is None or g.is_empty:
        return 0.0
    return float(g.length)


def _free_ends(parts):
    deg = {}
    for ls in parts:
        a = _key(ls.coords[0])
        b = _key(ls.coords[-1])
        if a == b:
            continue
        deg[a] = deg.get(a, 0) + 1
        deg[b] = deg.get(b, 0) + 1
    return [pt for pt, d in deg.items() if d == 1]


def _sig(poly):
    c = poly.centroid
    return (round(c.x, 3), round(c.y, 3), round(poly.area, 4))


def _dangling_parts(wl, walls, struct):
    bounds = [w.boundary for w in walls if w is not None and not w.is_empty]
    wb = unary_union(bounds) if bounds else None
    structs = [s for s in struct if s is not None and not s.is_empty]
    sb = unary_union(structs) if structs else None
    out = []
    for ln in wl:
        far = ln
        if wb is not None and not wb.is_empty:
            far = far.difference(wb.buffer(0.0075))
        # 15 mm, not 10: the Connect stub sits 11.9 mm off the shear after the 5 mm snap,
        # and the buffer has to clear the whole segment, corners included.
        if sb is not None and not sb.is_empty:
            far = far.difference(sb.buffer(0.018))
        out.extend(_lines_of(far))
    return out


def _remove_holes(poly):
    """Split a polygon on the vertical line through each hole centroid."""
    pending = [poly]
    out = []
    guard = 0
    while pending:
        g = pending.pop()
        guard += 1
        if guard > 10000:
            break
        if g.geom_type == 'MultiPolygon':
            pending.extend(list(g.geoms))
            continue
        if g.geom_type != 'Polygon' or g.is_empty or g.area < SLIVER:
            continue
        if not g.interiors:
            out.append(g)
            continue
        hole = g.interiors[0]
        c = Polygon(hole).centroid
        minx, miny, maxx, maxy = g.bounds
        cutter = LineString([(c.x, miny - 1.0), (c.x, maxy + 1.0)])
        parts = split(g, cutter)
        pieces = [p for p in getattr(parts, 'geoms', [parts]) if p.geom_type == 'Polygon' and p.area >= SLIVER]
        if len(pieces) <= 1:
            cutter = LineString([(minx - 1.0, c.y), (maxx + 1.0, c.y)])
            parts = split(g, cutter)
            pieces = [p for p in getattr(parts, 'geoms', [parts]) if p.geom_type == 'Polygon' and p.area >= SLIVER]
        if len(pieces) <= 1:
            # Give up on this hole rather than loop: drop interiors.
            out.append(Polygon(g.exterior))
            continue
        pending.extend(pieces)
    return out


def build_walls(ents, struct):
    """Wall solids, the end caps that closed them, and the count report.

    wall_solids is the polygonize count after the end caps and before the
    struct closure and the struct difference.
    """
    WL = _snap_lines(lines(ents, {'WALL'}))
    parts = _node_lines(WL)
    ends = _free_ends(parts)
    noded_u = unary_union(parts) if parts else LineString()
    pairs = []
    for i in range(len(ends)):
        for j in range(i + 1, len(ends)):
            d = math.hypot(ends[i][0] - ends[j][0], ends[i][1] - ends[j][1])
            if 1e-4 < d <= CAP_MAX:
                pairs.append((d, i, j))
    pairs.sort()
    used = set()
    caps = []
    for _d, i, j in pairs:
        if i in used or j in used:
            continue
        seg = LineString([ends[i], ends[j]])
        inter = seg.intersection(noded_u)
        length = 0.0 if inter.is_empty else float(inter.length)
        if length <= 1e-3:
            caps.append(seg)
            used.add(i)
            used.add(j)
    faces = _polys_of(polygonize(_node_lines(parts + caps)))
    walls = [f for f in faces if f.area > SLIVER and _mic(f) <= WALL_MIC]
    # 55 on the typical floor: the polygonize count, before struct closure and the struct difference.
    wall_solids = len(walls)
    core_walls = [orient(w, 1) for w in walls]
    thick = [2.0 * _mic(w) for w in walls]
    dangling = _dangling_parts(WL, walls, struct)
    dang_u = unary_union(dangling) if dangling else None
    if dang_u is not None and not dang_u.is_empty:
        struct_b = [s.boundary for s in struct if not s.is_empty]
        wall_b = [w.boundary for w in walls]
        seen = {_sig(w) for w in walls}
        struct_u = unary_union(struct) if struct else None
        wall_u = unary_union(walls) if walls else None
        for ln in WL:
            if ln.distance(dang_u) > 1e-6:
                continue
            # Free ends that stop a few millimetres short of a shear face still
            # belong to that face. A short connector lets polygonize close the loop.
            connectors = []
            for xy in (ln.coords[0], ln.coords[-1]):
                p = Point(xy)
                best = None
                best_d = 0.02
                for b in struct_b:
                    d = p.distance(b)
                    if 1e-6 < d < best_d:
                        best_d = d
                        best = b
                if best is not None:
                    q = nearest_points(p, best)[1]
                    connectors.append(LineString([xy, (q.x, q.y)]))
            geoms = [ln] + connectors + struct_b + wall_b
            for f in _polys_of(polygonize(_node_lines(geoms))):
                if f.area <= 0.005 or _mic(f) > WALL_MIC:
                    continue
                if f.distance(dang_u) > 1e-4:
                    continue
                rp = f.representative_point()
                if struct_u is not None and not struct_u.is_empty and struct_u.covers(rp):
                    continue
                if wall_u is not None and not wall_u.is_empty and wall_u.covers(rp):
                    continue
                sig = _sig(f)
                if sig in seen:
                    continue
                seen.add(sig)
                walls.append(f)
                wall_u = unary_union(walls)
    # Room topology uses these solids, before the shear/column difference removes
    # partitions that sit on a shear wall and would otherwise open a gap.
    span_walls = [orient(w, 1) for w in walls]
    struct_u = unary_union([s for s in struct if not s.is_empty]) if struct else None
    final = []
    for w in walls:
        diff = w if struct_u is None or struct_u.is_empty else w.difference(struct_u)
        for p in _polys_of(make_valid(diff)):
            if p.area < SLIVER:
                continue
            final.extend(_remove_holes(p))
    # Drop anything the difference reduced to a non-wall sliver.
    final = [orient(p, 1) for p in final if p.area >= SLIVER and _mic(p) <= WALL_MIC + 0.02]
    dangling_m = sum(g.length for g in _dangling_parts(WL, final, struct))
    report = {
        'wall_solids': wall_solids,
        'caps': len(caps),
        'dangling_m': round(dangling_m, 6),
        'thickness_median': round(float(median(thick)), 4) if thick else 0.0,
        'span_walls': span_walls,
        'core_walls': core_walls,
    }
    return final, caps, report


def prepare(path, plan):
    """Full extraction for one plan: solids, openings, rooms, slab."""
    ents = load(path, plan)
    struct = struct_polys(ents)
    walls, caps, report = build_walls(ents, struct)
    span = report.pop('span_walls')
    core = report.pop('core_walls')
    # Openings are measured on the same solids the rooms are cut against, so a
    # doorway cap pair lands on the boundary that polygonize uses.
    ops = openings(ents, span, struct)
    rms = rooms(ents, span, struct, ops)
    return {
        'ents': ents,
        'struct': struct,
        'walls': walls,
        'span_walls': span,
        'core_walls': core,
        'caps': caps,
        'report': report,
        'openings': ops,
        'rooms': rms,
        'slab': slab(ents),
        'entrances': entrance_points(ents),
        'bridges': bridge_points(ents),
        'plan': plan,
    }


def _unit(dx, dy):
    L = math.hypot(dx, dy)
    if L < 1e-12:
        return (1.0, 0.0), 0.0
    return (dx / L, dy / L), L


def _dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _point_seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy
    if L2 < 1e-18:
        return _dist(p, a)
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2))
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def _proj(pt, axis):
    return pt[0] * axis[0] + pt[1] * axis[1]


def _overlap_frac(axis, a, b):
    a0, a1 = sorted((_proj(a.coords[0], axis), _proj(a.coords[-1], axis)))
    b0, b1 = sorted((_proj(b.coords[0], axis), _proj(b.coords[-1], axis)))
    ov = min(a1, b1) - max(a0, b0)
    short = min(a1 - a0, b1 - b0)
    if ov <= 0 or short <= 1e-9:
        return 0.0
    return ov / short


def _signed_offset(axis, origin, pt):
    # Perpendicular offset of pt from the infinite line through origin along axis.
    return (pt[0] - origin[0]) * -axis[1] + (pt[1] - origin[1]) * axis[0]


def _segments(ents, layer):
    """LineStrings of one layer, each tagged with its source entity."""
    out = []
    for e in ents:
        if e.get('layer') != layer or e.get('type') == 'HATCH':
            continue
        for ls in lines([e], {layer}):
            a, b = ls.coords[0], ls.coords[-1]
            if _dist(a, b) < 1e-6:
                continue
            out.append((ls, e))
    return out


def _group(segs, max_offset):
    """Union-find of parallel, overlapping segments. Returns lists of indices."""
    n = len(segs)
    parent = list(range(n))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(i, j):
        a, b = find(i), find(j)
        if a != b:
            parent[a] = b

    dirs = []
    for ls, _e in segs:
        d, _L = _unit(ls.coords[-1][0] - ls.coords[0][0], ls.coords[-1][1] - ls.coords[0][1])
        dirs.append(d)
    for i in range(n):
        di = dirs[i]
        oi = segs[i][0].coords[0]
        for j in range(i + 1, n):
            if abs(di[0] * dirs[j][0] + di[1] * dirs[j][1]) <= 0.99:
                continue
            lj = segs[j][0]
            off = abs(_signed_offset(di, oi, lj.coords[0]))
            off2 = abs(_signed_offset(di, oi, lj.coords[-1]))
            if max(off, off2) > max_offset:
                continue
            if _overlap_frac(di, segs[i][0], lj) <= 0.10:
                continue
            union(i, j)
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def _chain_hit(ent):
    chain = ent.get('chain') or []
    if isinstance(chain, str):
        chain = [chain]
    return any(_LIFT_CHAIN in (c or '') for c in chain)


def _mid_span(members, axis_hint=None):
    """(a, b, axis) extreme points on the mean-offset line."""
    first = members[0][0]
    if axis_hint is None:
        axis, _ = _unit(first.coords[-1][0] - first.coords[0][0], first.coords[-1][1] - first.coords[0][1])
    else:
        axis = axis_hint
    origin = first.coords[0]
    offsets = []
    projs = []
    for ls, _e in members:
        for pt in (ls.coords[0], ls.coords[-1]):
            offsets.append(_signed_offset(axis, origin, pt))
            projs.append(_proj(pt, axis))
    mid = sum(offsets) / len(offsets)
    # Offsets are relative to `origin`; projections are absolute (dot with axis).
    ox, oy = -axis[1], axis[0]
    origin_s = _proj(origin, axis)
    s0, s1 = min(projs), max(projs)

    def at(s_abs):
        s = s_abs - origin_s
        return (origin[0] + axis[0] * s + ox * mid, origin[1] + axis[1] * s + oy * mid)

    return at(s0), at(s1), axis


def _cap_edges(solids):
    edges = []
    for poly in solids:
        if poly is None or poly.is_empty:
            continue
        g = orient(poly, 1)
        coords = list(g.exterior.coords)
        for i in range(len(coords) - 1):
            a, b = coords[i], coords[i + 1]
            L = _dist(a, b)
            if L < 0.09 or L > 0.31:
                continue
            dx, dy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            # CCW exterior: outward normal points right of the edge.
            edges.append({
                'a': a, 'b': b, 'L': L,
                'mid': ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2),
                'n': (dy, -dx),
                'poly': g,
            })
    return edges


def _thickness_at(a, b, edges):
    found = []
    for pt in (a, b):
        best = None
        best_d = 0.12
        for e in edges:
            d = _point_seg_dist(pt, e['a'], e['b'])
            if d < best_d:
                best_d = d
                best = e['L']
        if best is not None:
            found.append(best)
    if not found:
        return 0.15
    return sum(found) / len(found)


def _lift_rects(ents):
    rects = []
    for e in ents:
        if e.get('layer') != 'LIFT':
            continue
        ring = (e.get('pts') or [[]])[0]
        if len(ring) < 4:
            continue
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        rects.append(box(min(xs), min(ys), max(xs), max(ys)))
    return rects


def _glass_polys(ents):
    polys = []
    for e in ents:
        if e.get('layer') != 'GLASS':
            continue
        ring = (e.get('pts') or [[]])[0]
        if len(ring) < 3:
            continue
        closed = bool(e.get('closed')) or _dist(ring[0], ring[-1]) < 1e-6
        if closed:
            for p in _polys_of(make_valid(Polygon(ring))):
                if p.area > 1e-4:
                    polys.append(p)
        else:
            ls = LineString(ring)
            for p in _polys_of(ls.buffer(0.01)):
                if p.area > 1e-4:
                    polys.append(p)
    return polys


def _nearest_glass(pt, glasses, tol):
    return any(g.distance(Point(pt)) <= tol for g in glasses)


def _make_unit(kind, members, edges, src, axis_hint=None):
    a, b, axis = _mid_span(members, axis_hint)
    w = _dist(a, b)
    t = _thickness_at(a, b, edges)
    return {
        'kind': kind,
        'a': a,
        'b': b,
        't': t,
        'w': w,
        'lines': [ls for ls, _e in members],
        'src': src,
        'ents': [e for _ls, e in members],
        'axis': axis,
    }


def openings(ents, walls, struct):
    """Door, window, glass and undrawn-doorway openings.

    Each dict is {kind, a, b, t, w, lines, src}.
    """
    solids = [p for p in list(walls) + list(struct) if p is not None and not p.is_empty]
    edges = _cap_edges(solids)
    glasses = _glass_polys(ents)
    lifts = _lift_rects(ents)
    out = []

    door_segs = _segments(ents, 'DOOR')
    for idxs in _group(door_segs, 0.20):
        members = [door_segs[i] for i in idxs]
        # Stable axis: the earliest entity in the unit.
        members.sort(key=lambda pair: id(pair[1]))
        unit = _make_unit('door', members, edges, 'DOOR')
        chained = any(_chain_hit(e) for e in unit['ents'])
        near_lift = False
        if lifts:
            mid = Point((unit['a'][0] + unit['b'][0]) / 2, (unit['a'][1] + unit['b'][1]) / 2)
            near_lift = any(r.distance(mid) <= 0.7 for r in lifts)
        if chained and len(members) == 3 and near_lift:
            unit['kind'] = 'lift'
        elif unit['w'] >= 1.40 and (
            _nearest_glass(unit['a'], glasses, 0.02) or _nearest_glass(unit['b'], glasses, 0.02)
        ):
            unit['kind'] = 'slider'
        out.append(unit)

    win_segs = _segments(ents, 'WINDOW')
    for idxs in _group(win_segs, 0.35):
        members = [win_segs[i] for i in idxs]
        if len(members) == 6:
            axis, _ = _unit(
                members[0][0].coords[-1][0] - members[0][0].coords[0][0],
                members[0][0].coords[-1][1] - members[0][0].coords[0][1],
            )
            scored = []
            for pair in members:
                ls = pair[0]
                mid = ((ls.coords[0][0] + ls.coords[-1][0]) / 2, (ls.coords[0][1] + ls.coords[-1][1]) / 2)
                scored.append((_proj(mid, axis), pair))
            scored.sort(key=lambda x: x[0])
            gap_i = max(range(len(scored) - 1), key=lambda i: scored[i + 1][0] - scored[i][0])
            chunks = [
                [p for _s, p in scored[:gap_i + 1]],
                [p for _s, p in scored[gap_i + 1:]],
            ]
        else:
            chunks = [members]
        for chunk in chunks:
            if not chunk:
                continue
            unit = _make_unit('window', chunk, edges, 'WINDOW')
            if unit['w'] <= 0.50:
                unit['kind'] = 'vent'
            out.append(unit)

    for gpoly in glasses:
        coords = list(orient(gpoly, 1).exterior.coords)
        edges_g = []
        for i in range(len(coords) - 1):
            a, b = coords[i], coords[i + 1]
            L = _dist(a, b)
            if L > 1e-4:
                edges_g.append((L, a, b))
        if not edges_g:
            continue
        edges_g.sort(reverse=True)
        axis, _ = _unit(edges_g[0][2][0] - edges_g[0][1][0], edges_g[0][2][1] - edges_g[0][1][1])
        ring = coords[:-1] if _dist(coords[0], coords[-1]) < 1e-9 else coords
        # Synthetic members so _mid_span can run: the two longest edges, else the ring bbox.
        members = []
        for L, a, b in edges_g[:2]:
            members.append((LineString([a, b]), {'layer': 'GLASS'}))
        if len(members) < 2:
            members = members * 2
        unit = _make_unit('glass', members, edges, 'GLASS', axis)
        unit['lines'] = [LineString([a, b]) for _L, a, b in edges_g]
        unit['glass_poly'] = gpoly
        out.append(unit)

    # Undrawn doorways: facing wall-end caps with a clear gap and no drawn opening.
    mids = []
    for unit in out:
        for ls in unit['lines']:
            mids.append(Point((ls.coords[0][0] + ls.coords[-1][0]) / 2, (ls.coords[0][1] + ls.coords[-1][1]) / 2))
    solid_u = unary_union(solids) if solids else None
    cands = []
    for i in range(len(edges)):
        ei = edges[i]
        for j in range(i + 1, len(edges)):
            ej = edges[j]
            if ei['n'][0] * ej['n'][0] + ei['n'][1] * ej['n'][1] >= -0.999:
                continue
            du = ej['mid'][0] - ei['mid'][0]
            dv = ej['mid'][1] - ei['mid'][1]
            gap = du * ei['n'][0] + dv * ei['n'][1]
            if gap < DOORWAY[0] or gap > DOORWAY[1]:
                continue
            lat = abs(du * -ei['n'][1] + dv * ei['n'][0])
            if lat > 0.03 or abs(ei['L'] - ej['L']) > 0.08:
                continue
            join = LineString([ei['mid'], ej['mid']])
            if solid_u is not None:
                hit = join.intersection(solid_u)
                if not hit.is_empty and float(hit.length) > 1e-3:
                    continue
            band = join.buffer(0.03)
            if any(band.covers(m) or band.contains(m) for m in mids):
                continue
            cands.append((gap, i, j))
    cands.sort()
    taken = set()
    for _gap, i, j in cands:
        if i in taken or j in taken:
            continue
        taken.add(i)
        taken.add(j)
        a, b = edges[i]['mid'], edges[j]['mid']
        out.append({
            'kind': 'doorway',
            'a': a,
            'b': b,
            't': (edges[i]['L'] + edges[j]['L']) / 2,
            'w': _dist(a, b),
            'lines': [LineString([a, b])],
            'src': 'cap',
            'ents': [],
            'axis': _unit(b[0] - a[0], b[1] - a[1])[0],
            'caps': (edges[i], edges[j]),
        })
    return out


def _extend(ls, dist):
    a, b = ls.coords[0], ls.coords[-1]
    (ux, uy), L = _unit(b[0] - a[0], b[1] - a[1])
    if L < 1e-9:
        return ls
    return LineString([(a[0] - ux * dist, a[1] - uy * dist), (b[0] + ux * dist, b[1] + uy * dist)])


def _norm_text(text):
    raw = (text or '').replace('\r', '\n').replace('\n', ' ')
    raw = raw.replace('“', '"').replace('”', '"').replace('″', '"')
    return re.sub(r'\s+', ' ', raw).strip()


def _name_dims(raw):
    m = _DIM.search(raw)
    if not m:
        return raw, ''
    name = raw[:m.start()].strip(' -|/')
    if not name:
        name = raw[m.end():].strip(' -|/') or raw
    pair = _DIM_PAIR.search(raw)
    dims = pair.group(0) if pair else m.group(0)
    return name, dims


def _kind_of(raw):
    if _PASSAGE4.search(raw):
        return 'flat'
    if re.search(r'Passage|Lobby|Foyer|Corridor', raw, re.I):
        return 'hall'
    if re.search(r'Bath|W/R', raw, re.I):
        return 'wet'
    if re.search(r'Balcony|Terrace', raw, re.I):
        return 'balcony'
    if re.match(r'^Open\b', raw, re.I):
        return 'void'
    if re.search(r'Lift', raw, re.I):
        return 'lift'
    if re.search(r'Stair', raw, re.I):
        return 'stair'
    # Service rooms and shafts on the lift lobby are not dwellings.
    if re.search(r'Meter|Cable Room|Electric|Chhute|Chute|Duct|Fire Hose', raw, re.I):
        return 'service'
    return 'flat'


_FT_IN = re.compile(r"""(\d+)\s*'\s*-?\s*(\d+)?""")


def dims_area(dims):
    """Floor area (m2) written in a room label's 'W x L' feet-inch pair, or None."""
    if not dims:
        return None
    parts = re.split(r'[xX×]', dims)
    if len(parts) != 2:
        return None
    out = []
    for part in parts:
        m = _FT_IN.search(part)
        if not m:
            return None
        out.append((int(m.group(1)) * 12 + int(m.group(2) or 0)) * 0.0254)
    return out[0] * out[1]


def room_labels(ents):
    """Room labels and entrance markers.

    Skipped texts match the column / shear / up / down / W/R pattern.
    ENT. texts are entrance markers, not room names.
    """
    labels = []
    entrances = []
    for e in ents:
        if e.get('layer') not in ('TEXT', 'TEXT -1'):
            continue
        if e.get('type') not in ('TEXT', 'MTEXT', None) and 'text' not in e:
            continue
        if 'text' not in e or 'p' not in e:
            continue
        raw = _norm_text(e.get('text'))
        if not raw:
            continue
        if _ENT.match(raw):
            entrances.append({'text': raw, 'p': tuple(e['p'])})
            continue
        if _SKIP.match(raw) or _BRIDGE.search(raw):
            continue
        name, dims = _name_dims(raw)
        labels.append({
            'text': raw,
            'name': name,
            'dims': dims,
            'p': tuple(e['p']),
            'kind': _kind_of(raw),
        })
    return labels, entrances


def rooms(ents, walls, struct, ops):
    """Room faces {poly, name, dims, kind} labelled from TEXT / TEXT -1."""
    segs = []
    for layer in ('DOOR', 'WINDOW', 'GLASS'):
        for ls in lines(ents, {layer}):
            segs.append(_extend(ls, EXT))
    for op in ops:
        if op['kind'] == 'doorway':
            segs.append(LineString([op['a'], op['b']]))
    segs.extend(lines(ents, {'TERRACE', 'SLAB', 'RAILING'}))
    # Ground has no SLAB ring (GLB plate) and Connect has two open SLAB chains broken at the
    # bridge attachments: close the rooms against the slab outline in both cases.
    if not has_closed_slab(ents):
        segs.extend(_lines_of(slab(ents).boundary))
    for poly in list(walls) + list(struct):
        if poly is not None and not poly.is_empty:
            segs.extend(_lines_of(poly.boundary))
    faces = []
    solid_parts = [p for p in list(walls) + list(struct) if p is not None and not p.is_empty]
    solid = unary_union(solid_parts).buffer(0) if solid_parts else None
    solid_b = solid.buffer(0.003) if solid is not None else None
    for f in _polys_of(polygonize(_node_lines(_snap_lines(segs)))):
        if f.area < SLIVER:
            continue
        rp = f.representative_point()
        if solid_b is not None and (solid_b.covers(rp) or solid.intersection(f).area > 0.85 * f.area):
            continue
        if _mic(f) <= THIN:
            continue
        faces.append(orient(f, 1))
    labels, _entrances = room_labels(ents)
    buckets = [[] for _ in faces]
    prepared = faces
    for lab in labels:
        pt = Point(lab['p'])
        hit = None
        for i, f in enumerate(prepared):
            if f.covers(pt):
                hit = i
                break
        if hit is None:
            best, bd = None, LABEL_NEAR
            for i, f in enumerate(prepared):
                d = f.distance(pt)
                if d <= bd:
                    bd = d
                    best = i
            hit = best
        # A label whose written size fits a neighbouring room far better than the room its
        # insertion point fell in names the neighbour: the sheet sets small-room labels (baths,
        # OPD cabins) just past the room's own wall.
        want = dims_area(lab.get('dims'))
        if want and hit is not None:
            fit = lambda a: max(a, want) / max(min(a, want), 1e-6)
            if fit(prepared[hit].area) > 2.0:
                best, bf = None, None
                for i, f in enumerate(prepared):
                    if i == hit or f.distance(pt) > LABEL_NEAR:
                        continue
                    ff = fit(f.area)
                    if ff <= 1.45 and (bf is None or ff < bf):
                        best, bf = i, ff
                if best is not None:
                    hit = best
        if hit is not None:
            buckets[hit].append(lab)
            lab['face'] = hit
        else:
            lab['face'] = None
    rooms_out = []
    for i, f in enumerate(faces):
        labs = buckets[i]
        # The label that names the face. A Passage / Lobby / Foyer label wins over a
        # stray text that shares the corridor (the chute note, a glass callout).
        first = next((lab for lab in labs if lab['kind'] == 'hall'), None)
        if first is None and labs:
            first = labs[0]
        rooms_out.append({
            'poly': f,
            'name': first['name'] if first else '',
            'dims': first['dims'] if first else '',
            'kind': first['kind'] if first else None,
            'label': first['text'] if first else '',
            'labels': labs,
        })
    # Shared-edge lengths for the unlabelled-small inheritance.
    bounds = [r['poly'].boundary for r in rooms_out]
    n = len(rooms_out)
    shared = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            inter = bounds[i].intersection(bounds[j])
            L = 0.0 if inter.is_empty else float(inter.length)
            if L > 0.02:
                shared[i][j] = shared[j][i] = L
    plate = slab(ents)
    plate_edge = plate.boundary.buffer(0.05)
    for r in rooms_out:
        if r['kind'] is None and r['poly'].area >= 6.0:
            poly = r['poly']
            if not plate.covers(poly.representative_point()):
                r['kind'] = 'void'      # beyond the slab edge: bridge deck or podium, not this floor
            elif poly.boundary.intersection(plate_edge).length >= 0.25 * poly.length:
                r['kind'] = 'terrace'   # open slab edge outside the glazing, no label: outdoor terrace
            else:
                r['kind'] = 'flat'
        # Service notes and glass callouts are not dwellings.
        if r['label'] and re.match(r'^(Fire Hose|FULL GLASS|GLASS DOOR|G\.?\s*Chhute)\b', r['label'], re.I):
            r['kind'] = 'void'
        # The open deck round a Connect core: a large face named only by service notes.
        if r['poly'].area >= 150.0 and all(lab['kind'] in ('void', 'service') for lab in r['labels']) \
                and r['kind'] in (None, 'void', 'service', 'flat'):
            r['kind'] = 'hall'
            r['name'] = 'Open deck'
    changed = True
    while changed:
        changed = False
        for i, r in enumerate(rooms_out):
            if r['kind'] is not None or r['poly'].area >= 6.0:
                continue
            best, bk = 0.0, None
            for j, o in enumerate(rooms_out):
                if o['kind'] and shared[i][j] > best:
                    best = shared[i][j]
                    bk = o['kind']
            if bk:
                r['kind'] = bk
                changed = True
    for r in rooms_out:
        # No shared edge with a labelled room: a light well or a shaft, not a flat.
        if r['kind'] is None:
            r['kind'] = 'void' if r['poly'].area < 6.0 else 'flat'
    return rooms_out


def _slab_rings(ents):
    """SLAB polylines with at least 10 points: (closed rings, open chains)."""
    closed, open_ = [], []
    for e in ents:
        if e.get('layer') != 'SLAB':
            continue
        ring = (e.get('pts') or [[]])[0]
        if len(ring) < 10:
            continue
        if e.get('closed') or _dist(ring[0], ring[-1]) <= 1e-4:
            closed.append(ring)
        else:
            open_.append([tuple(p) for p in ring])
    return closed, open_


def _join_open(chains, max_gap=6.0):
    """Chain open SLAB polylines end to start (either direction) into one ring, closing the
    short gaps where the M.S. bridges attach (Connect). None when they do not close up."""
    if not chains:
        return None
    rest = [list(c) for c in chains]
    ring = rest.pop(0)
    while rest:
        end = ring[-1]
        best = None
        for i, c in enumerate(rest):
            for rev in (False, True):
                head = c[-1] if rev else c[0]
                d = _dist(end, head)
                if best is None or d < best[0]:
                    best = (d, i, rev)
        if best[0] > max_gap:
            return None
        c = rest.pop(best[1])
        ring.extend(reversed(c) if best[2] else c)
    if _dist(ring[0], ring[-1]) > max_gap:
        return None
    parts = _polys_of(make_valid(Polygon(ring)))
    if not parts:
        return None
    return max(parts, key=lambda p: p.area)


def has_closed_slab(ents):
    closed, _open = _slab_rings(ents)
    return bool(closed)


def slab(ents):
    """Closed SLAB ring with at least 10 points; else the open SLAB chains joined across their
    bridge gaps; ground (no SLAB) falls back to the GLB slab."""
    best = None
    best_area = -1.0
    closed, open_ = _slab_rings(ents)
    for ring in closed:
        for p in _polys_of(make_valid(Polygon(ring))):
            if p.area > best_area:
                best = p
                best_area = p.area
    if best is None and open_:
        joined = _join_open(open_)
        if joined is not None and joined.area > 100.0:
            best = joined
    if best is not None:
        return orient(best, 1)
    ring = _DOC[1]['glb_slab']
    poly = orient(make_valid(Polygon(ring)), 1)
    parts = _polys_of(poly)
    return max(parts, key=lambda p: p.area)


def bridge_points(ents):
    """Insertion points of the 'M.S. PEDESTAL BRIDGE' notes (Connect): where a bridge lands
    on the slab. They mark access, not rooms, and sit outside the slab."""
    out = []
    for e in ents:
        if e.get('layer') in ('TEXT', 'TEXT -1') and 'p' in e and _BRIDGE.search(_norm_text(e.get('text'))):
            out.append({'text': _norm_text(e.get('text')), 'p': tuple(e['p'])})
    return out


def entrance_points(ents):
    _labels, entrances = room_labels(ents)
    return entrances
