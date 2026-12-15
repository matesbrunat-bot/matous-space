"""Build the small Equal Earth basemap from Natural Earth v5.1.1, 1:50m.

Usage: python -I statistiky/mapa/priprav_mapu.py ne_50m_admin_0_countries.geojson
Source: https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1/geojson

Output docs/statistiky/finance/mapa.json:
  world, europe   default viewports [x, y, w, h] in map units (world is 1000 units wide)
  features        [{code, path, point, maly?}]; path is an absolute SVG path ("M x,y x,y …Z"
                  per ring, 2 decimals, rendered with fill-rule evenodd), point the label point.
                  maly:true marks states too small to see at world scale; the renderer draws a dot.

Borders follow the Czech (and EU) official position, not Natural Earth's default de-facto view:
  * Crimea: the default admin-0 layer puts it into Russia. Natural Earth's point-of-view layers
    (ne_50m_admin_0_countries_ukr …) are published only as shapefiles, so the Crimea polygon is
    moved from RUS to UA here (CRIMEA box below) and dissolved into mainland Ukraine.
  * Northern Cyprus (CYN) is part of Cyprus and Somaliland (SOL) part of Somalia (MERGE below):
    their polygons are dissolved into the parent state, so they take its colour and data.
  * Kosovo stays a separate shape (the Czech Republic recognises it); Western Sahara, Taiwan,
    Greenland etc. stay separate and are drawn as "not tracked" when the data have no such code.
"""

import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / 'docs/statistiky/finance/mapa.json'
TRACKED = ROOT / 'docs/statistiky/finance/finance-eu.json'

DECIMALS = 2          # 0.01 map unit ≈ 0.35 px even at the strongest (24×) zoom of the world view
TOLERANCE = .2        # Douglas–Peucker tolerance in map units (≈ 0.3 px at world scale)
SMALL_TOLERANCE = .03 # for small states, so that Andorra or Malta keep their shape when zoomed in
SMALL_AREA = 9        # projected area (map units²) below which a state gets maly:true
MERGE = {'CYN':'CYP', 'SOL':'SOM'}                    # ADM0_A3 of a breakaway region → parent state
CRIMEA = ('RUS', 'UKR', (32.2, 44.2, 36.8, 46.3))     # polygon of RUS inside this lon/lat box → UKR


def project(lon, lat):
    lon, lat = math.radians(lon), math.radians(lat)
    m = math.sqrt(3) / 2
    t = math.asin(m * math.sin(lat))
    a, b, c, d = 1.340264, -.081106, .000893, .003796
    x = lon * math.cos(t) / (m * (a + 3*b*t**2 + 7*c*t**6 + 9*d*t**8))
    y = t * (a + b*t**2 + c*t**6 + d*t**8)
    return 500 + 183*x, 230 - 183*y


def simplify(points, tolerance):
    """Douglas–Peucker simplification in projected screen coordinates."""
    ax, ay = points[0]
    bx, by = points[-1]
    dx, dy = bx - ax, by - ay
    length = dx*dx + dy*dy
    best, split = tolerance*tolerance, None
    for i, (x, y) in enumerate(points[1:-1], 1):
        k = max(0, min(1, ((x-ax)*dx + (y-ay)*dy) / length)) if length else 0
        dist = (x-ax-k*dx)**2 + (y-ay-k*dy)**2
        if dist > best:
            best, split = dist, i
    if split is None:
        return [points[0], points[-1]]
    return simplify(points[:split+1], tolerance)[:-1] + simplify(points[split:], tolerance)


def dissolve(rings):
    """Merge rings that share borders: drop edges used in both directions, chain the rest.

    Natural Earth neighbours share identical vertices, so the border between e.g. Cyprus and
    Northern Cyprus disappears. The output is a flat list of closed rings for fill-rule evenodd.
    """
    edges = defaultdict(int)
    for ring in rings:
        pts = [tuple(p[:2]) for p in ring]
        for a, b in zip(pts, pts[1:]):
            if a != b:
                edges[a, b] += 1
    for a, b in list(edges):
        common = min(edges[a, b], edges.get((b, a), 0))
        if common:
            edges[a, b] -= common
            edges[b, a] -= common
    outgoing = defaultdict(list)
    for (a, b), n in edges.items():
        outgoing[a].extend([b] * n)
    result = []
    for start in list(outgoing):
        while outgoing[start]:
            ring, here = [start], start
            while outgoing[here]:
                here = outgoing[here].pop()
                ring.append(here)
                if here == start:
                    break
            if len(ring) > 3:
                result.append(ring)
    return result


def ring_area(points):
    return abs(sum(x0*y1 - x1*y0 for (x0, y0), (x1, y1) in zip(points, points[1:]))) / 2


def path(ring, tolerance, keep):
    """One closed ring as "Mx,y x,y …Z"; '' when the ring is too small and `keep` is false."""
    projected = [project(*p[:2]) for p in ring]
    for tol in (tolerance, tolerance / 4, 0) if keep else (tolerance,):
        points = simplify(projected, tol) if tol else projected
        text = []
        for x, y in points[:-1]:
            pair = f'{x:.{DECIMALS}f},{y:.{DECIMALS}f}'
            if not text or text[-1] != pair:
                text.append(pair)
        if len(text) >= 3:
            return 'M' + ' '.join(text) + 'Z'
    return ''


def code_of(prop):
    code = prop['ISO_A2_EH']
    if code == 'GR':
        code = 'EL'
    if code == '-99' or prop['ADM0_A3'] in ('IOA', 'ATC'):
        code = prop['ADM0_A3']
    return code


def build(features, tracked=frozenset()):
    by_a3 = {}
    for feature in features:
        prop = feature['properties']
        if prop['ADM0_A3'] == 'ATA':
            continue
        geom = feature['geometry']
        polygons = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
        by_a3[prop['ADM0_A3']] = {'prop':prop, 'polygons':list(polygons), 'merged':False}

    source, target, (w, s, e, n) = CRIMEA
    inside = lambda poly: all(w <= x <= e and s <= y <= n for x, y, *_ in poly[0])
    crimea = [poly for poly in by_a3[source]['polygons'] if inside(poly)]
    assert len(crimea) == 1, 'Crimea polygon not found'
    by_a3[source]['polygons'].remove(crimea[0])
    by_a3[target]['polygons'] += crimea
    by_a3[target]['merged'] = True
    for child, parent in MERGE.items():
        by_a3[parent]['polygons'] += by_a3.pop(child)['polygons']
        by_a3[parent]['merged'] = True

    countries = []
    for item in by_a3.values():
        prop, code = item['prop'], code_of(item['prop'])
        rings = [ring for poly in item['polygons'] for ring in poly]
        if item['merged']:
            rings = dissolve(rings)
        area = sum(ring_area([project(*p[:2]) for p in poly[0]]) for poly in item['polygons'])
        small = area < SMALL_AREA
        keep = code in tracked or small
        d = ''.join(path(ring, SMALL_TOLERANCE if small else TOLERANCE, keep) for ring in rings)
        country = {'code':code, 'path':d, 'point':[round(v, 1) for v in project(prop['LABEL_X'], prop['LABEL_Y'])]}
        if small or not d:
            country['maly'] = True
        countries.append(country)
    return {'world':[0,-12,1000,444], 'europe':[445,0,154,114], 'features':countries}


def tracked_codes():
    try:
        return frozenset(c['code'] for c in json.loads(TRACKED.read_bytes())['countries'])
    except (OSError, KeyError, ValueError):
        return frozenset()


if __name__ == '__main__':
    source = json.loads(Path(sys.argv[1]).read_bytes())
    TARGET.write_bytes((json.dumps(build(source['features'], tracked_codes()), separators=(',',':')) + '\n').encode())
