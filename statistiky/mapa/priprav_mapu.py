"""Build the small Equal Earth basemap from Natural Earth v5.1.1, 1:50m.

Usage: python statistiky/mapa/priprav_mapu.py ne_50m_admin_0_countries.geojson
Source: https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1/geojson
"""

import json
import math
import sys
from pathlib import Path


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


def path(ring):
    points = simplify([project(*p[:2]) for p in ring], .22)
    if len(points) < 4:
        return ''
    return 'M' + ' '.join(f'{x:.1f},{y:.1f}' for x,y in points[:-1]) + 'Z'


def build(features):
    countries = []
    for feature in features:
        prop = feature['properties']
        if prop['ADM0_A3'] == 'ATA':
            continue
        geom = feature['geometry']
        polygons = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
        rings = ''.join(path(ring) for polygon in polygons for ring in polygon)
        code = prop['ISO_A2_EH']
        if code == 'GR':
            code = 'EL'
        if code == '-99' or prop['ADM0_A3'] in ('IOA','ATC'):
            code = prop['ADM0_A3']
        countries.append({'code':code, 'path':rings,
                          'point':[round(n,1) for n in project(prop['LABEL_X'], prop['LABEL_Y'])]})
    return {'world':[0,-12,1000,444], 'europe':[445,0,154,114], 'features':countries}


if __name__ == '__main__':
    source = json.loads(Path(sys.argv[1]).read_bytes())
    target = Path(__file__).resolve().parents[2] / 'docs/statistiky/finance/mapa.json'
    target.write_bytes((json.dumps(build(source['features']), separators=(',',':')) + '\n').encode())
