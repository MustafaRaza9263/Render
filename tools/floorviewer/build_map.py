#!/usr/bin/env python3
"""Floor viewer data: public/models/seven/types/map.json (flat -> type mapping, tower hulls, floor levels).

Run from the repo root: python3 tools/floorviewer/build_map.py [unit_map.json]

Inputs
  public/models/seven/interior/Tn.json   frame, slab outline, levels, plans.typ (flats = [[door index, flat no]], hall, lifts)
  unit_map.json                          /workspace/seven/floorplans/unit_map.json: one polygon per flat design (web x/z metres)
                                         with its brochure type, mirror flag and confidence (analysis ALL_TOWERS_SUMMARY.md)
Each CAD flat (plans.typ.flats) is assigned to the unit polygon on its flat side of the entrance door. A unit polygon that
holds several flats (Nexus 6-bed C: two doors on the +u side) is split between them by distance to the door. The flat region
drawn in the plan card is the unit polygon clipped to the slab outline, minus the common hall, lifts and stair cores.
Types / confidences live in the data: correct them here (or in map.json) and nothing else changes.
"""
import json, math, sys, os
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
UNIT_MAP = sys.argv[1] if len(sys.argv) > 1 else '/workspace/seven/floorplans/unit_map.json'
OUT = os.path.join(ROOT, 'public/models/seven/types')
NAMES = {1: 'Elite', 2: 'Oasis', 3: 'Imperial', 4: 'Alpha', 5: 'Harmony', 6: 'Cove', 7: 'Nexus'}
CONF_RANK = {'low': 0, 'medium-low': 1, 'medium': 2, 'medium-high': 3, 'high': 4}


def rects(lst):
    return [box(min(r[0], r[2]), min(r[1], r[3]), max(r[0], r[2]), max(r[1], r[3])) for r in lst]


def polys_of(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [x for x in getattr(g, 'geoms', []) if x.geom_type == 'Polygon']


def ring(p, nd=0):
    return [[round(x, nd), round(y, nd)] for x, y in list(p.exterior.coords)[:-1]]


unit_map = json.load(open(UNIT_MAP))['towers']
manifest = json.load(open(os.path.join(OUT, 'manifest.json')))
out = {'v': 1, 'doc': 'tools/floorviewer/build_map.py. Coordinates: tower-local cm (u, v) like the interior JSON, hull in metres.', 'towers': {}}
low = []

for i in range(1, 8):
    tid = f'T{i}'
    d = json.load(open(os.path.join(ROOT, f'public/models/seven/interior/{tid}.json')))
    f = d['frame']; a = math.radians(f['a']); c, s = math.cos(a), math.sin(a)
    typ = d['plans']['typ']
    slab = d['slab']
    slab_poly = Polygon([(slab[k], slab[k + 1]) for k in range(0, len(slab), 2)]).buffer(0)
    hall = unary_union(rects(typ.get('hall', [])) + rects([[l[0], l[1], l[2], l[3]] for l in typ.get('lifts', [])]) + rects(d.get('open', [])))
    name = NAMES[i]
    units = []
    for un in unit_map[tid]['units']:
        loc = [((x - f['cx']) * c + (z - f['cz']) * s, -(x - f['cx']) * s + (z - f['cz']) * c) for x, z in un['poly_web_xz']]
        units.append((un, Polygon([(u * 100, v * 100) for u, v in loc])))
    # door -> unit
    assign = []
    for di, no in typ['flats']:
        ua, va, ub, vb = typ['doors'][di]
        mx, my = (ua + ub) / 2, (va + vb) / 2
        L = math.hypot(ub - ua, vb - va); nx, ny = -(vb - va) / L, (ub - ua) / L
        best = None
        for dist in (80, 150, 250, 400):
            for sg in (1, -1):
                P = Point(mx + sg * nx * dist, my + sg * ny * dist)
                for un, pg in units:
                    if pg.contains(P): best = best or (un, pg, f'side {sg:+d} @ {dist} cm')
            if best: break
        if not best:
            un, pg = min(units, key=lambda t: t[1].distance(Point(mx, my)))
            best = (un, pg, 'nearest unit polygon')
        assign.append((di, no, (mx, my), best))
    # split shared units
    shared = {}
    for di, no, mid, (un, pg, how) in assign: shared.setdefault(un['id'], []).append(no)
    flats = []
    for di, no, mid, (un, pg, how) in assign:
        reg = pg.intersection(slab_poly).difference(hall)
        if len(shared[un['id']]) > 1:
            others = [m for d2, n2, m, b2 in assign if b2[0]['id'] == un['id'] and n2 != no]
            vor = box(*pg.bounds)
            # clip to the half-plane closer to this door than any other door of the unit
            for om in others:
                mx, my = mid; ox, oy = om
                cx_, cy_ = (mx + ox) / 2, (my + oy) / 2
                dx, dy = ox - mx, oy - my; Ln = math.hypot(dx, dy) or 1
                big = 1e5
                tx, ty = -dy / Ln, dx / Ln
                half = Polygon([(cx_ + tx * big, cy_ + ty * big), (cx_ - tx * big, cy_ - ty * big), (cx_ - tx * big - dx / Ln * big, cy_ - ty * big - dy / Ln * big), (cx_ + tx * big - dx / Ln * big, cy_ + ty * big - dy / Ln * big)])
                reg = reg.intersection(half)
        parts = sorted(polys_of(reg), key=lambda p: -p.area)
        parts = [p for p in parts if p.area > 4e4]  # > 4 m2
        t = un['type']
        key = f'{name.lower()}-{t.lower()}'
        if key not in manifest: raise SystemExit(f'no image for {key}')
        fl = {'no': no, 'type': t, 'unit': un['id'], 'conf': un['confidence'], 'mirror': bool(un.get('mirror')) if un.get('mirror') is not None else False,
              'door': [round(mid[0]), round(mid[1])], 'match': how, 'poly': [ring(p) for p in parts], 'areaM2': round(sum(p.area for p in parts) / 1e4, 1)}
        if un.get('note'): fl['note'] = un['note']
        flats.append(fl)
        if CONF_RANK.get(un['confidence'], 0) <= 2: low.append((name, no, t, un['confidence'], how))
    types = {}
    for fl in flats:
        t = fl['type']; key = f'{name.lower()}-{t.lower()}'; m = manifest[key]
        types.setdefault(t, {'key': key, 'beds': m['beds'], 'title': m['title'], 'conf': fl['conf'], 'count': 0})['count'] += 1
    levels = [{'n': l['n'], 'y': l['y']} for l in d['levels'] if isinstance(l['n'], int) and 6 <= l['n'] <= 35]
    out['towers'][tid] = {
        'name': name, 'slug': name.lower(), 'frame': f,
        'hull': [[round(x / 100, 2), round(y / 100, 2)] for x, y in list(slab_poly.exterior.coords)[:-1]] if slab_poly.geom_type == 'Polygon' else [[round(slab[k] / 100, 2), round(slab[k + 1] / 100, 2)] for k in range(0, len(slab), 2)],
        'levels': levels, 'pitch': 3.048, 'connect': 20, 'types': types, 'flats': flats,
    }
    print(name, 'flats', [(x['no'], x['type'], x['areaM2'], x['match'], len(x['poly'])) for x in flats], 'types', {k: v['count'] for k, v in types.items()})

json.dump(out, open(os.path.join(OUT, 'map.json'), 'w'), separators=(',', ':'))
print('size', os.path.getsize(os.path.join(OUT, 'map.json')))
print('LOW', low)
