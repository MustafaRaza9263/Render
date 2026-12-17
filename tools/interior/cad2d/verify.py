"""Pixel diff and room topology for the Imperial CAD plans.

Writes tools/interior/cad2d/out/imperial_report.json,
imperial_<plan>_diff.png and imperial_<plan>_rooms.png.
"""

import json
import math
import sys
from collections import Counter, deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely import Point

import cad2d
from shapely.ops import unary_union

HERE = Path(__file__).resolve().parent
DATA = HERE / 'imperial_cad_entities.json'
OUT = HERE / 'out'
PLANS = ('typ', 'f6', 'conn', 'gnd')
SCALE = 100  # 1 cm = 1 px
KIND_RGB = {
    'hall': (255, 214, 120),
    'flat': (186, 214, 236),
    'wet': (168, 216, 214),
    'balcony': (176, 214, 168),
    'void': (210, 210, 210),
    'lift': (230, 180, 120),
    'stair': (230, 180, 200),
}


def _px(u, v, u0, v1):
    return (int(round((u - u0) * SCALE)), int(round((v1 - v) * SCALE)))


def _draw_lines(draw, segs, u0, v1, fill=1):
    for ls in segs:
        coords = list(ls.coords)
        if len(coords) < 2:
            continue
        pts = [_px(x, y, u0, v1) for x, y in coords]
        draw.line(pts, fill=fill, width=1)


def _mask(im):
    return np.asarray(im, dtype=np.uint8) > 0


def _dilate(mask):
    h, w = mask.shape
    p = np.pad(mask, 1, constant_values=False)
    out = np.zeros((h, w), dtype=bool)
    for dy in range(3):
        for dx in range(3):
            out |= p[dy:dy + h, dx:dx + w]
    return out


def raster_diff(model, plan):
    """1 cm/px diff of WALL lines against the wall outlines.

    red = CAD minus dilate(OUT, 1 px); green = OUT minus dilate(CAD ∪ CAPS, 1 px).
    Returns percentages of the CAD and outline pixel counts.
    """
    cad_lines = cad2d.lines(model['ents'], {'WALL'})
    # Outlines of the solids straight from the wall lines and caps. The struct
    # difference cuts those solids back to the shear and column faces afterwards.
    outlines = []
    for poly in model['core_walls']:
        outlines.extend(cad2d._lines_of(poly.boundary))
    # Wall lines the caps have not turned into a face yet are closed against the
    # structure. Draw those CAD lines as outline too: they are the closure edge.
    outlines.extend(cad2d._dangling_parts(cad_lines, model['core_walls'], model['struct']))
    caps = model['caps']
    geoms = cad_lines + outlines + caps
    if not geoms:
        return {'red': 0.0, 'green': 0.0, 'cad_px': 0, 'out_px': 0}
    minx = min(g.bounds[0] for g in geoms) - 0.05
    miny = min(g.bounds[1] for g in geoms) - 0.05
    maxx = max(g.bounds[2] for g in geoms) + 0.05
    maxy = max(g.bounds[3] for g in geoms) + 0.05
    w = max(1, int(math.ceil((maxx - minx) * SCALE)) + 2)
    h = max(1, int(math.ceil((maxy - miny) * SCALE)) + 2)
    cad_im = Image.new('L', (w, h), 0)
    out_im = Image.new('L', (w, h), 0)
    cap_im = Image.new('L', (w, h), 0)
    _draw_lines(ImageDraw.Draw(cad_im), cad_lines, minx, maxy)
    _draw_lines(ImageDraw.Draw(out_im), outlines, minx, maxy)
    _draw_lines(ImageDraw.Draw(cap_im), caps, minx, maxy)
    cad = _mask(cad_im)
    out = _mask(out_im)
    cap = _mask(cap_im)
    red = cad & ~_dilate(out)
    green = out & ~_dilate(cad | cap)
    cad_n = int(cad.sum())
    out_n = int(out.sum())
    red_n = int(red.sum())
    green_n = int(green.sum())
    rgb = np.full((h, w, 3), 255, dtype=np.uint8)
    rgb[cad] = (170, 170, 170)
    rgb[red] = (220, 40, 40)
    rgb[green] = (30, 170, 60)
    rgb[cap] = (230, 140, 20)
    Image.fromarray(rgb, 'RGB').save(OUT / f'imperial_{plan}_diff.png')
    return {
        'red': round(100.0 * red_n / cad_n, 4) if cad_n else 0.0,
        'green': round(100.0 * green_n / out_n, 4) if out_n else 0.0,
        'cad_px': cad_n,
        'out_px': out_n,
        'red_px': red_n,
        'green_px': green_n,
    }


def _face_at(rooms, pt, slack=0.0):
    p = Point(pt)
    for i, room in enumerate(rooms):
        if room['poly'].covers(p):
            return i
    if slack <= 0:
        return None
    best, bd = None, slack
    for i, room in enumerate(rooms):
        d = room['poly'].distance(p)
        if d <= bd:
            bd = d
            best = i
    return best


def _sides(op, rooms, dist=0.4):
    a, b = op['a'], op['b']
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / L, dx / L
    mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    # 0.15 m slack: a sample that lands in the wall thickness still belongs to the room it touches.
    return (
        _face_at(rooms, (mx + nx * dist, my + ny * dist), 0.15),
        _face_at(rooms, (mx - nx * dist, my - ny * dist), 0.15),
    )


def _entry_ids(model):
    ents = model['entrances']
    ids = set()
    for i, op in enumerate(model['openings']):
        if op['kind'] not in ('door', 'doorway', 'slider'):
            continue
        mx = (op['a'][0] + op['b'][0]) / 2
        my = (op['a'][1] + op['b'][1]) / 2
        if any(math.hypot(mx - e['p'][0], my - e['p'][1]) <= 1.6 for e in ents):
            ids.add(i)
    return ids


def _street_faces(model, min_len=0.9, reach=1.5):
    """Ground faces with a street frontage: at least min_len of their edge runs within reach
    of the slab outline with no wall or column on it. A glazed shopfront (GLASS) counts: on the
    podium the shops open on the street through their glass fronts, not onto the tower lobby."""
    plate = model['slab']
    solid = unary_union([p for p in list(model['span_walls']) + list(model['struct']) if p is not None and not p.is_empty])
    near = plate.boundary.buffer(reach)
    out = []
    for i, room in enumerate(model['rooms']):
        if room['kind'] not in ('flat', 'hall'):
            continue
        front = room['poly'].boundary.intersection(near).difference(solid.buffer(0.03))
        if front.length >= min_len:
            out.append(i)
    return out


def topology(model):
    """Room, opening and reachability checks for one prepared plan."""
    rooms = model['rooms']
    errors = []
    labels, _entrances = cad2d.room_labels(model['ents'])
    placed = set()
    for room in rooms:
        for lab in room['labels']:
            placed.add((round(lab['p'][0], 4), round(lab['p'][1], 4), lab['text']))
    missing = [
        lab['text'] for lab in labels
        if (round(lab['p'][0], 4), round(lab['p'][1], 4), lab['text']) not in placed
    ]
    if missing:
        errors.append(f'{len(missing)} labels unassigned')

    plate = model['slab']
    links = []  # (i, j, opening index) for door-like openings that touch two faces
    for oi, op in enumerate(model['openings']):
        a, b = _sides(op, rooms)
        kind = op['kind']
        mid = ((op['a'][0] + op['b'][0]) / 2, (op['a'][1] + op['b'][1]) / 2)
        if kind in ('door', 'doorway', 'slider', 'lift'):
            if a is not None and b is not None and a != b:
                links.append((a, b, oi))
            elif a is not None and b is not None and a == b and kind == 'doorway':
                pass  # cased opening inside one open-plan face
            elif (a is None) != (b is None):
                # One sample missed every room: fine when that side is outside the slab.
                dx, dy = op['b'][0] - op['a'][0], op['b'][1] - op['a'][1]
                L = math.hypot(dx, dy) or 1.0
                nx, ny = -dy / L, dx / L
                out_pt = (mid[0] + nx * 0.4, mid[1] + ny * 0.4) if a is None else (mid[0] - nx * 0.4, mid[1] - ny * 0.4)
                if plate.covers(Point(out_pt)):
                    errors.append(f"{kind} at ({mid[0]:.2f}, {mid[1]:.2f}) does not touch 2 rooms")
            elif kind != 'lift':
                errors.append(f"{kind} at ({mid[0]:.2f}, {mid[1]:.2f}) does not touch 2 rooms")
        elif kind in ('window', 'vent', 'glass'):
            # Exterior glazing has the room on the inner side. Glass outside the
            # slab is the facade, which the tower shell already draws.
            hits = [x for x in (a, b) if x is not None]
            if not hits and plate.covers(Point(mid)):
                errors.append(f"{kind} has no room side")

    # BFS from the face with the most hall labels.
    hall_scores = [(sum(1 for lab in room['labels'] if lab['kind'] == 'hall'), i) for i, room in enumerate(rooms)]
    hall_scores.sort(reverse=True)
    start = hall_scores[0][1] if hall_scores and hall_scores[0][0] else None
    adj = [[] for _ in rooms]
    for a, b, oi in links:
        adj[a].append((b, oi))
        adj[b].append((a, oi))
    # Other ways in: the M.S. bridges landing on a Connect deck, and on the ground the
    # street frontage of a podium shop (an edge on the slab outline with no wall or glass on it).
    seeds = [start] if start is not None else []
    for br in model.get('bridges', []):
        best, bd = None, 3.0
        for i, room in enumerate(rooms):
            if room['kind'] not in ('hall', 'terrace'):
                continue
            d = room['poly'].distance(Point(br['p']))
            if d <= bd:
                best, bd = i, d
        if best is not None:
            seeds.append(best)
    street = []
    if model.get('plan') == 'gnd':
        street = _street_faces(model)
        seeds.extend(street)
    reach = set()
    if seeds:
        q = deque(seeds)
        reach.update(seeds)
        while q:
            i = q.popleft()
            for j, _oi in adj[i]:
                if j not in reach:
                    reach.add(j)
                    q.append(j)
    for i, room in enumerate(rooms):
        if room['kind'] in ('flat', 'wet', 'balcony') and i not in reach:
            errors.append(f"unreachable {room['kind']} {room['name']}")

    # Sealed flats: flat faces joined by openings that stay inside the flats.
    # A wet room, a lift or a light well is not a bridge from one apartment to the next,
    # and the hall and the entry doors are already out of the graph.
    entry = _entry_ids(model)
    parent = {i: i for i, room in enumerate(rooms) if room['kind'] == 'flat'}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b, oi in links:
        if oi in entry or a not in parent or b not in parent:
            continue
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    flats = len({find(i) for i in parent})

    ent_ok = True
    for ent in model['entrances']:
        best = None
        for oi, op in enumerate(model['openings']):
            if op['kind'] not in ('door', 'doorway'):
                continue
            mx = (op['a'][0] + op['b'][0]) / 2
            my = (op['a'][1] + op['b'][1]) / 2
            d = math.hypot(mx - ent['p'][0], my - ent['p'][1])
            if best is None or d < best[0]:
                best = (d, op)
        if best is None:
            ent_ok = False
            errors.append('ENT without a door')
            continue
        a, b = _sides(best[1], rooms)
        kinds = {rooms[i]['kind'] for i in (a, b) if i is not None}
        if kinds != {'hall', 'flat'}:
            ent_ok = False
            errors.append(f'ENT door between {sorted(kinds)}')

    return {
        'errors': errors,
        'ok': not errors,
        'flats': flats,
        'hall': rooms[start]['name'] if start is not None else '',
        'reachable': len(reach),
        'street': [rooms[i]['name'] or rooms[i]['kind'] for i in street],
        'bridges': len(model.get('bridges', [])),
        'labels': len(labels),
        'labels_assigned': len(labels) - len(missing),
        'ent_ok': ent_ok,
        'kinds': dict(Counter(r['kind'] for r in rooms)),
    }


def _rooms_png(model, plan):
    rooms = model['rooms']
    if not rooms:
        return
    minx = min(r['poly'].bounds[0] for r in rooms) - 0.3
    miny = min(r['poly'].bounds[1] for r in rooms) - 0.3
    maxx = max(r['poly'].bounds[2] for r in rooms) + 0.3
    maxy = max(r['poly'].bounds[3] for r in rooms) + 0.3
    w = max(1, int(math.ceil((maxx - minx) * SCALE)) + 2)
    h = max(1, int(math.ceil((maxy - miny) * SCALE)) + 2)
    img = Image.new('RGB', (w, h), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    for room in rooms:
        coords = list(room['poly'].exterior.coords)
        pts = [_px(x, y, minx, maxy) for x, y in coords]
        draw.polygon(pts, fill=KIND_RGB.get(room['kind'], (240, 240, 240)), outline=(40, 40, 40))
        c = room['poly'].centroid
        label = (room['name'] or room['kind'] or '')[:18]
        if label:
            draw.text(_px(c.x, c.y, minx, maxy), label, fill=(20, 20, 20))
    img.save(OUT / f'imperial_{plan}_rooms.png')


def _counts(model):
    ops = Counter(op['kind'] for op in model['openings'])
    return {
        'walls': model['report']['wall_solids'],
        'caps': model['report']['caps'],
        'dangling_m': model['report']['dangling_m'],
        'thickness_median': model['report']['thickness_median'],
        'final_walls': len(model['walls']),
        'door': ops.get('door', 0),
        'slider': ops.get('slider', 0),
        'lift': ops.get('lift', 0),
        'door_units': ops.get('door', 0) + ops.get('slider', 0) + ops.get('lift', 0),
        'doorway': ops.get('doorway', 0),
        'window': ops.get('window', 0),
        'vent': ops.get('vent', 0),
        'windows': ops.get('window', 0) + ops.get('vent', 0),
        'glass': ops.get('glass', 0),
        'rooms': len(model['rooms']),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = {}
    failed = False
    for plan in PLANS:
        model = cad2d.prepare(DATA, plan)
        diff = raster_diff(model, plan)
        topo = topology(model)
        counts = _counts(model)
        _rooms_png(model, plan)
        red_lim = 1.0 if plan == 'gnd' else 0.5
        green_lim = 0.05
        bars = {
            'dangling': counts['dangling_m'] == 0,
            'red': diff['red'] <= red_lim,
            'green': diff['green'] <= green_lim,
            'topology': topo['ok'],
        }
        if plan == 'typ':
            bars['wall_solids'] = counts['walls'] == 55
            bars['caps'] = counts['caps'] == 3
            bars['door_units'] = counts['door_units'] == 46
            bars['doorway'] = counts['doorway'] == 7
            bars['windows'] = counts['windows'] == 43
            bars['glass'] = counts['glass'] == 8
            bars['rooms'] = abs(counts['rooms'] - 57) <= 2
            bars['flats'] = topo['flats'] == 8
        if plan == 'conn':
            bars['flats'] = topo['flats'] == 0
        ok = all(bars.values())
        failed = failed or not ok
        report[plan] = {'counts': counts, 'raster': diff, 'topology': topo, 'bars': bars, 'ok': ok}
        print(f"{plan}: {'OK' if ok else 'FAIL'} walls {counts['walls']} caps {counts['caps']} "
              f"dangling {counts['dangling_m']} red {diff['red']}% green {diff['green']}% "
              f"doors {counts['door_units']} doorway {counts['doorway']} windows {counts['windows']} "
              f"glass {counts['glass']} rooms {counts['rooms']} flats {topo['flats']}")
        if not ok:
            print('  bars', {k: v for k, v in bars.items() if not v})
            for err in topo['errors'][:12]:
                print('  ', err)
    (OUT / 'imperial_report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
    print('wrote', OUT / 'imperial_report.json')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
