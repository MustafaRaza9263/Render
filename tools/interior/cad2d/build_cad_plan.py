"""Build public/models/seven/interior/cad/T3.json (schema v2) for Imperial.

Coordinates are integer centimetres in the tower frame: CAD metres plus CAD_FIT.
"""

import gzip
import json
import math
from pathlib import Path

from shapely import Point, Polygon, box, make_valid, unary_union
from shapely.ops import orient

import cad2d

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
DATA = HERE / 'imperial_cad_entities.json'
T3_PATH = ROOT / 'public' / 'models' / 'seven' / 'interior' / 'T3.json'
OUT_JSON = ROOT / 'public' / 'models' / 'seven' / 'interior' / 'cad' / 'T3.json'
SUMMARY = HERE / 'out' / 'T3_cad_summary.json'
PLANS = ('typ', 'f6', 'conn', 'gnd')

SILL = {
    'door': 0.0, 'doorway': 0.0, 'slider': 0.0, 'lift': 0.0,
    'window': 0.90, 'vent': 1.50, 'glass': 0.0,
}
HEAD = {
    'door': 2.13, 'doorway': 2.13, 'slider': 2.29, 'lift': 2.13,
    'window': 2.29, 'vent': 2.13, 'glass': 2.29,
}


def cm_pair(u, v):
    return [
        int(round((u + cad2d.CAD_FIT[0]) * 100)),
        int(round((v + cad2d.CAD_FIT[1]) * 100)),
    ]


def _dedup(pts):
    out = []
    for p in pts:
        if not out or out[-1] != p:
            out.append(p)
    if len(out) >= 2 and out[0] == out[-1]:
        out.pop()
    return out


def ring_of(coords):
    """Closed-ring coordinates (metres, CAD space) to a flat cm ring, or None."""
    pts = _dedup([cm_pair(x, y) for x, y in coords])
    if len(pts) < 3:
        return None
    area = 0.0
    for i, (x, y) in enumerate(pts):
        x2, y2 = pts[(i + 1) % len(pts)]
        area += x * y2 - x2 * y
    if area == 0:
        return None
    flat = []
    for u, v in pts:
        flat.extend((u, v))
    return flat


def poly_of(poly):
    """A shapely polygon to [outer, ...holes] in cm, dropping empty rings."""
    g = orient(poly, 1)
    outer = ring_of(list(g.exterior.coords))
    if not outer:
        return None
    holes = []
    for hole in g.interiors:
        ring = ring_of(list(hole.coords))
        if ring:
            holes.append(ring)
    return [outer, *holes]


def explode(geom):
    if geom is None or geom.is_empty:
        return []
    return [g for g in cad2d._polys_of(make_valid(geom)) if g.area > 1e-4]


def shaft_box(stair, landing=True):
    """Stair shaft in CAD metres (T3.json is already in the fitted frame).

    landing=False leaves out landing A (the dA run on the enter side): in the CAD the stair opens straight onto the
    corridor, so the CAD floor carries that landing and stairs.js does not draw it on CAD levels."""
    r = [c / 100.0 for c in stair['box']]
    ax = stair['ax']
    dA = stair['dA'] if landing else 0
    lo = (dA if stair['enter'] < 0 else stair['dB']) / 100.0
    hi = (stair['dB'] if stair['enter'] < 0 else dA) / 100.0
    r[ax] -= lo
    r[2 + ax] += hi
    fx, fy = cad2d.CAD_FIT
    return box(r[0] - fx, r[1] - fy, r[2] - fx, r[3] - fy)


def _unit(dx, dy):
    L = math.hypot(dx, dy) or 1.0
    return dx / L, dy / L, L


def _side_points(op, dist=0.4):
    dx, dy = op['b'][0] - op['a'][0], op['b'][1] - op['a'][1]
    ux, uy, L = _unit(dx, dy)
    nx, ny = -uy, ux
    mx = (op['a'][0] + op['b'][0]) / 2
    my = (op['a'][1] + op['b'][1]) / 2
    return (mx + nx * dist, my + ny * dist), (mx - nx * dist, my - ny * dist), (nx, ny)


def _room_at(rooms, pt, slack=0.2):
    p = Point(pt)
    for room in rooms:
        if room['poly'].covers(p):
            return room
    best, bd = None, slack
    for room in rooms:
        d = room['poly'].distance(p)
        if d <= bd:
            bd = d
            best = room
    return best


def _foyer_stair(room):
    if room is None:
        return False
    text = f"{room.get('label') or ''} {room.get('name') or ''}"
    return room['kind'] == 'stair' or ('Foyer' in text and 'Stair' in text)


def glass_flag(op, rooms, slab):
    if op['kind'] not in ('window', 'vent', 'glass'):
        return 0
    left, right, _n = _side_points(op)
    kl = _room_at(rooms, left, 0.05)
    kr = _room_at(rooms, right, 0.05)
    sides = [(left, kl), (right, kr)]
    inner = [s for s in sides if s[1] is not None and s[1]['kind'] in ('flat', 'wet', 'hall')]
    if len(inner) == 1:
        outer = sides[0] if sides[1] is inner[0] else sides[1]
    else:
        outer = sides[0]
        for s in sides:
            pt, room = s
            if room is not None and room['kind'] == 'balcony':
                outer = s
                break
            if not slab.covers(Point(pt)):
                outer = s
                break
    _pt, room = outer
    if room is not None and room['kind'] in ('flat', 'wet', 'hall', 'void'):
        return 1
    return 0


def opening_quad(op, edges):
    """Four corners of the opening, from the jamb caps when they exist."""
    dx, dy = op['b'][0] - op['a'][0], op['b'][1] - op['a'][1]
    ux, uy, _L = _unit(dx, dy)
    nx, ny = -uy, ux
    pts = []
    for end in (op['a'], op['b']):
        best, best_d = None, 0.16
        for edge in edges:
            d = cad2d._point_seg_dist(end, edge['a'], edge['b'])
            if d < best_d:
                best_d = d
                best = edge
        if best is not None:
            pts.append(best['a'])
            pts.append(best['b'])
        else:
            t = op['t'] or 0.15
            pts.append((end[0] + nx * t / 2, end[1] + ny * t / 2))
            pts.append((end[0] - nx * t / 2, end[1] - ny * t / 2))
    c = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
    pts.sort(key=lambda p: math.atan2(p[1] - c[1], p[0] - c[0]))
    return pts


def _return_wall(pt, axis, solids):
    for poly in solids:
        coords = list(poly.exterior.coords)
        for i in range(len(coords) - 1):
            a, b = coords[i], coords[i + 1]
            L = cad2d._dist(a, b)
            if L < 0.20:
                continue
            if cad2d._point_seg_dist(pt, a, b) > 0.30:
                continue
            dx, dy, _ = _unit(b[0] - a[0], b[1] - a[1])
            if abs(dx * axis[0] + dy * axis[1]) < 0.25:
                return True
    return False


def leaf_for(op, rooms, entrances, solids):
    """v1 leaf [hinge, side, type, open] or None for a lift."""
    if op['kind'] == 'lift':
        return None
    dx, dy = op['b'][0] - op['a'][0], op['b'][1] - op['a'][1]
    ux, uy, _L = _unit(dx, dy)
    left_pt, right_pt, _n = _side_points(op)
    left = _room_at(rooms, left_pt)
    right = _room_at(rooms, right_pt)
    mx = (op['a'][0] + op['b'][0]) / 2
    my = (op['a'][1] + op['b'][1]) / 2
    near_ent = any(math.hypot(mx - e['p'][0], my - e['p'][1]) <= 1.6 for e in entrances)
    wet = any(r is not None and r['kind'] == 'wet' for r in (left, right))
    if near_ent:
        kind = 'entry'
    elif wet or op['w'] <= 0.86:
        kind = 'bath'
    elif any(_foyer_stair(r) for r in (left, right)):
        kind = 'stair'
    else:
        kind = 'room'
    if op['kind'] == 'slider':
        hinge_kind = 'slider'
        open_deg = 0
    else:
        hinge_kind = kind
        open_deg = {'entry': 0, 'bath': 0, 'stair': 0, 'room': 70}[kind]
    # Hinge end. Wide non-sliders are a pair.
    if op['kind'] != 'slider' and op['w'] >= 1.40:
        hinge = 2
    else:
        ha = _return_wall(op['a'], (ux, uy), solids)
        hb = _return_wall(op['b'], (ux, uy), solids)
        hinge = 0 if ha == hb else (0 if ha else 1)
    swing = _swing(hinge_kind if op['kind'] != 'slider' else 'room', left, right)
    # +1 when the swing room is on the left of a → b.
    if swing is left:
        side = 1
    elif swing is right:
        side = -1
    else:
        side = 1
    if op['kind'] == 'slider':
        return [hinge, side, 'slider', 0]
    return [hinge, side, kind, open_deg]


def _swing(kind, left, right):
    pair = [r for r in (left, right) if r is not None]
    if kind == 'entry':
        hits = [r for r in pair if r['kind'] == 'flat']
        return hits[0] if hits else (pair[0] if pair else None)
    if kind == 'bath':
        hits = [r for r in pair if r['kind'] == 'wet']
        return hits[0] if hits else (pair[0] if pair else None)
    if kind == 'stair':
        hits = [r for r in pair if _foyer_stair(r)]
        return hits[0] if hits else (pair[0] if pair else None)
    nonhall = [r for r in pair if r['kind'] != 'hall']
    if len(nonhall) == 1:
        return nonhall[0]
    beds = [r for r in pair if 'Bed' in (r.get('name') or '')]
    if len(beds) == 1:
        return beds[0]
    if not pair:
        return None
    return min(pair, key=lambda r: r['poly'].area)


def build_plan(model, stairs):
    walls = model['walls']
    struct = model['struct_items']
    rooms = model['rooms']
    slab = model['slab']
    solids_out = []
    for poly in walls:
        ring = ring_of(list(orient(poly, 1).exterior.coords))
        if ring:
            solids_out.append({'r': ring, 'k': 'wall'})
    for item in struct:
        ring = ring_of(list(orient(item['poly'], 1).exterior.coords))
        if ring:
            solids_out.append({'r': ring, 'k': item['kind']})

    solid_geoms = [p for p in walls] + [it['poly'] for it in struct]
    void_geoms = [r['poly'] for r in rooms if r['kind'] == 'void']
    lift_geoms = [r['poly'] for r in rooms if r['kind'] == 'lift']
    hall_geoms = [r['poly'] for r in rooms if r['kind'] == 'hall']
    floor_all = slab
    for group in (void_geoms, solid_geoms, lift_geoms, stairs):
        if not group:
            continue
        cut = unary_union(group)
        if cut is not None and not cut.is_empty:
            floor_all = make_valid(floor_all.difference(cut))
    hall_u = unary_union(hall_geoms) if hall_geoms else None
    if hall_u is not None and not hall_u.is_empty:
        hall = make_valid(floor_all.intersection(hall_u))
        flat = make_valid(floor_all.difference(hall_u))
    else:
        hall = None
        flat = floor_all
    floors = {
        'flat': [p for g in explode(flat) if (p := poly_of(g))],
        'hall': [p for g in explode(hall) if (p := poly_of(g))],
    }

    edges = cad2d._cap_edges(model['span_walls'] + [it['poly'] for it in struct])
    solids_for_hinge = model['span_walls'] + [it['poly'] for it in struct]
    openings = []
    order = {'door': 0, 'doorway': 1, 'slider': 2, 'lift': 3, 'window': 4, 'vent': 5, 'glass': 6}
    ops = sorted(model['openings'], key=lambda op: (order.get(op['kind'], 9), op['a'][0], op['a'][1]))
    for op in ops:
        quad = opening_quad(op, edges)
        au, av = cm_pair(*op['a'])
        bu, bv = cm_pair(*op['b'])
        openings.append({
            'k': op['kind'],
            'a': [au, av],
            'b': [bu, bv],
            't': int(round(op['t'] * 100)),
            'sill': int(round(SILL[op['kind']] * 100)),
            'head': int(round(HEAD[op['kind']] * 100)),
            'glass': glass_flag(op, rooms, slab),
            'quad': ring_of(quad) or ring_of(quad + [quad[0]]),
            '_op': op,
        })

    door_ops = [op for op in openings if op['k'] in ('door', 'doorway', 'slider', 'lift')]
    win_ops = [op for op in openings if op['k'] in ('window', 'vent', 'glass')]
    doors = [[*op['a'], *op['b']] for op in door_ops]
    wins = [[*op['a'], *op['b']] for op in win_ops]
    leaves = [
        leaf_for(op['_op'], rooms, model['entrances'], solids_for_hinge)
        if op['k'] != 'lift' else None
        for op in door_ops
    ]
    # leaf_for already returns None for lifts; the branch above is the same.
    room_pts = []
    for room in rooms:
        for lab in room['labels']:
            u, v = cm_pair(*lab['p'])
            room_pts.append([lab['name'] or room['name'] or room['kind'], u, v])
    for op in openings:
        op.pop('_op', None)
        if not op.get('quad'):
            op['quad'] = [*op['a'], op['b'][0], op['a'][1], *op['b'], op['a'][0], op['b'][1]]
    return {
        'solids': solids_out,
        'floors': floors,
        'openings': openings,
        'solid': 1,
        'walls': [s['r'] for s in solids_out],
        'lines': [],
        'cols': [],
        'wins': wins,
        'doors': doors,
        'leaves': leaves,
        'rooms': room_pts,
    }


# Ground entrance (Imperial). The v1 street passage runs +u from the lobby through the CAD lobby wall (solid 1, u 2.94..3.10)
# onto the podium ground, which is street level (1.22 m, 0.61 m above the lobby floor). The CAD draws that podium ground as
# one hall face with the lobby, so on the ground plan everything beyond the wall is left to the street (GLB ground and
# street collision), the wall is opened over the passage width with a lintel at the passage ceiling, and the two short
# open runs of the wall line (past the end columns to the slab edge) are closed so the lobby has no open edge onto a floor
# 0.61 m higher. The passage is narrowed from v1's v -6.71..-3.71 to stop 6 cm short of shear wall 22 (v -4.79..-2.78).
ENTRY_RECT_CM = [150, -671, 300, -485]


def ground_entry(plan, model, t3):
    fx, fy = cad2d.CAD_FIT
    gy = next(l['y'] for l in t3['levels'] if str(l['n']) == 'G')
    head = int(round((t3['consts']['passTop'] - gy) * 100))
    e = [c / 100.0 for c in ENTRY_RECT_CM]
    e = box(e[0] - fx, e[1] - fy, e[2] - fx, e[3] - fy)
    polys = [make_valid(Polygon([(r[i] / 100.0 - fx, r[i + 1] / 100.0 - fy) for i in range(0, len(r), 2)])) for r in (sd['r'] for sd in plan['solids'])]
    # the lobby wall: the solid the passage's outer end line crosses
    end = box(e.bounds[2] - 0.01, e.bounds[1], e.bounds[2] + 0.01, e.bounds[3])
    hits = [i for i, pg in enumerate(polys) if pg.intersects(end)]
    if not hits:
        raise SystemExit('ground entry: no CAD wall across the passage end')
    wi = max(hits, key=lambda i: polys[i].intersection(end).area)
    w0, _, w1, _ = polys[wi].bounds
    cut = box(e.bounds[0], e.bounds[1], w1 + 0.005, e.bounds[3])
    solids = []
    for sd, pg in zip(plan['solids'], polys):
        if not pg.intersects(cut):
            solids.append(sd)
            continue
        for piece in explode(pg.difference(cut)):
            if piece.area > 0.002 and (ring := ring_of(list(orient(piece, 1).exterior.coords))):
                solids.append({'r': ring, 'k': sd['k']})
    # close the wall line past the end columns up to the slab edge
    solid_u = unary_union(polys)
    line = box(w0, -1e3, w1, 1e3).intersection(model['slab']).difference(solid_u).difference(cut)
    closed = 0
    for piece in explode(line):
        if piece.area > 0.01 and (ring := ring_of(list(orient(piece, 1).exterior.coords))):
            solids.append({'r': ring, 'k': 'wall'})
            closed += 1
    plan['solids'] = solids
    plan['walls'] = [sd['r'] for sd in solids]
    # floors: nothing beyond the wall line (street) and nothing under the passage (stairs-up floor boxes, cadplan.js)
    street = box(w0, -1e3, 1e3, 1e3).union(e)
    for key in ('flat', 'hall'):
        keep = []
        for poly in plan['floors'][key]:
            rings = [[(r[i] / 100.0 - fx, r[i + 1] / 100.0 - fy) for i in range(0, len(r), 2)] for r in poly]
            g = make_valid(Polygon(rings[0], rings[1:])).difference(street)
            keep.extend(p for g2 in explode(g) if g2.area > 0.01 and (p := poly_of(g2)))
        plan['floors'][key] = keep
    # the opening: a lintel from the passage ceiling up, no frame, no leaf (not a door)
    q = box(w0, e.bounds[1], w1, e.bounds[3])
    um = (w0 + w1) / 2
    plan['openings'].append({
        'k': 'portal',
        'a': cm_pair(um, e.bounds[1]), 'b': cm_pair(um, e.bounds[3]),
        't': int(round((w1 - w0) * 100)), 'sill': 0, 'head': head, 'glass': 0,
        'quad': ring_of(list(orient(q, 1).exterior.coords)),
    })
    return {'wall_cut': [round(w0 + fx, 2), round(w1 + fx, 2)], 'closures': closed, 'head_cm': head}


def level_plan():
    out = [['G', 'gnd'], [6, 'f6']]
    out.extend([n, 'typ'] for n in range(7, 20))
    out.append([20, 'conn'])
    out.extend([n, 'typ'] for n in range(21, 36))
    return out


def validate(doc):
    bad = []
    for name, plan in doc['plans'].items():
        for solid in plan['solids']:
            ring = solid['r']
            if len(ring) < 6 or len(ring) % 2:
                bad.append(f'{name} solid ring')
                continue
            if _area(ring) == 0:
                bad.append(f'{name} zero solid')
        for key in ('flat', 'hall'):
            for poly in plan['floors'][key]:
                for ring in poly:
                    if len(ring) < 6 or _area(ring) == 0:
                        bad.append(f'{name} floor {key}')
        if len(plan['doors']) != len(plan['leaves']):
            bad.append(f'{name} leaves')
    return bad


def _area(ring):
    area = 0.0
    n = len(ring) // 2
    for i in range(n):
        x, y = ring[2 * i], ring[2 * i + 1]
        x2, y2 = ring[2 * ((i + 1) % n)], ring[2 * ((i + 1) % n) + 1]
        area += x * y2 - x2 * y
    return area


def main():
    t3 = json.loads(T3_PATH.read_text(encoding='utf-8'))
    stairs = [shaft_box(s, landing=False) for s in t3['stairs']]
    lifts = t3['plans']['typ']['lifts']
    plans = {}
    summary = {}
    for name in PLANS:
        model = cad2d.prepare(DATA, name)
        model['struct_items'] = cad2d.struct_items(model['ents'])
        plan = build_plan(model, stairs)
        plan['lifts'] = lifts
        if name == 'gnd':
            print('ground entry', ground_entry(plan, model, t3))
        if name == 'conn':
            # the Connect GLB slab top is at level + 13 mm (typical floors: +-3 mm), 7 mm under the default 2 cm floor
            # finish, which z-fights; lift the CAD floor to 4 cm (cadplan.js floorGeom)
            plan['fin'] = 4
        ops = {}
        for op in plan['openings']:
            ops[op['k']] = ops.get(op['k'], 0) + 1
        summary[name] = {
            'solids': len(plan['solids']),
            'walls': sum(1 for s in plan['solids'] if s['k'] == 'wall'),
            'cols': sum(1 for s in plan['solids'] if s['k'] == 'col'),
            'shear': sum(1 for s in plan['solids'] if s['k'] == 'shear'),
            'floors_flat': len(plan['floors']['flat']),
            'floors_hall': len(plan['floors']['hall']),
            'openings': ops,
            'doors': len(plan['doors']),
            'wins': len(plan['wins']),
            'rooms': len(plan['rooms']),
            'wall_solids': model['report']['wall_solids'],
            'caps': model['report']['caps'],
            'dangling_m': model['report']['dangling_m'],
        }
        plans[name] = plan
        print(name, summary[name])
    doc = {
        'v': 2,
        'id': 'T3',
        'name': 'Imperial',
        'cadFit': [2.5, 12.5],
        'levelPlan': level_plan(),
        'entry': {'rect': ENTRY_RECT_CM},
        'plans': plans,
    }
    bad = validate(doc)
    if bad:
        raise SystemExit('invalid rings: ' + ', '.join(bad[:12]))
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(doc, separators=(',', ':')).encode('utf-8')
    gz = len(gzip.compress(raw, mtime=0))
    OUT_JSON.write_bytes(raw)
    summary['_gzip'] = gz
    summary['_bytes'] = len(raw)
    SUMMARY.parent.mkdir(parents=True, exist_ok=True)
    SUMMARY.write_text(json.dumps(summary, indent=2), encoding='utf-8')
    print(f'wrote {OUT_JSON} ({len(raw)} bytes, gzip {gz})')
    if gz >= 400 * 1024:
        raise SystemExit(f'gzip {gz} exceeds 400 KB')
    # Round-trip.
    json.loads(OUT_JSON.read_text(encoding='utf-8'))


if __name__ == '__main__':
    main()
