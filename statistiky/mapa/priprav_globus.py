"""Připraví podklad glóbu (zeměpisné délky a šířky) z Natural Earth v5.1.1, 1:50m.

Použití: python -I statistiky/mapa/priprav_globus.py ne_50m_admin_0_countries.geojson
Zdroj: https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1/geojson

Na rozdíl od mapa.json (předpočítaná projekce Equal Earth) glóbus potřebuje
nepromítnuté souřadnice. Kódy států bere z priprav_mapu.build(), takže sedí
s plochou mapou (GR → EL, -99 → ADM0_A3 …). Antarktida (ATA), kterou plochá
mapa vynechává, je na glóbu jako podklad bez údaje.

Výstup docs/statistiky/finance/mapa-globus.json:
  {"q":100, "features":[{"code":"CZ", "point":[lon,lat], "rings":[[…], …]}]}
Každý prstenec je plochý seznam celých čísel: první dvojice je délka a šířka × q,
další dvojice jsou rozdíly proti předchozímu bodu (dobře se komprimuje).
Uzavírací bod se neukládá.
"""

import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import priprav_mapu  # noqa: E402  (sdílené mapování kódů s plochou mapou)

Q = 100              # kvantování: setina stupně
TOLERANCE = 0.0012   # Douglas–Peucker na kouli (tětiva v poloměrech Země) ≈ 0,07° ≈ 8 km
MIN_PLOCHA = 0.02    # menší ostrovy (čtvereční stupně × cos šířky) se vynechají …
VZDY = 4             # … ale z každého státu zůstanou alespoň VZDY největší prstence


def vektor(lon, lat):
    lo, la = math.radians(lon), math.radians(lat)
    return (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))


def zjednodus(body, vektory, tolerance):
    """Douglas–Peucker na jednotkové kouli: vzdálenost bodu od tětivy ve 3D.

    Pracuje na 3D vektorech, takže nevadí antimeridián ani póly."""
    keep = [False] * len(body)
    keep[0] = keep[-1] = True
    zasobnik = [(0, len(body) - 1)]
    t2 = tolerance * tolerance
    while zasobnik:
        i, j = zasobnik.pop()
        a, b = vektory[i], vektory[j]
        d = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
        dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2]
        nej, rozdel = t2, None
        for k in range(i + 1, j):
            p = vektory[k]
            ap = (p[0] - a[0], p[1] - a[1], p[2] - a[2])
            s = max(0.0, min(1.0, (ap[0] * d[0] + ap[1] * d[1] + ap[2] * d[2]) / dd)) if dd else 0.0
            e = (ap[0] - s * d[0], ap[1] - s * d[1], ap[2] - s * d[2])
            vz = e[0] * e[0] + e[1] * e[1] + e[2] * e[2]
            if vz > nej:
                nej, rozdel = vz, k
        if rozdel is not None:
            keep[rozdel] = True
            zasobnik.append((i, rozdel))
            zasobnik.append((rozdel, j))
    return [p for p, k in zip(body, keep) if k]


def plocha(ring):
    """Přibližná plocha prstence ve čtverečních stupních s opravou na šířku."""
    s = 0.0
    for (x0, y0), (x1, y1) in zip(ring, ring[1:] + ring[:1]):
        s += (x0 * y1 - x1 * y0)
    stred = sum(p[1] for p in ring) / len(ring)
    return abs(s) / 2 * math.cos(math.radians(stred))


def prstenec(ring):
    body = [(round(p[0], 4), round(p[1], 4)) for p in ring]
    if len(body) > 1 and body[0] == body[-1]:
        body = body[:-1]
    if len(body) < 3:
        return None
    # Uzavřít kvůli DP, rozdělit na dvě poloviny, aby začátek = konec nevadil.
    pul = len(body) // 2
    prvni = body[:pul + 1]
    druha = body[pul:] + [body[0]]
    vysledek = (zjednodus(prvni, [vektor(*p) for p in prvni], TOLERANCE)[:-1] +
                zjednodus(druha, [vektor(*p) for p in druha], TOLERANCE)[:-1])
    cela = []
    for lon, lat in vysledek:
        q = (round(lon * Q), round(lat * Q))
        if not cela or cela[-1] != q:
            cela.append(q)
    if len(cela) > 1 and cela[0] == cela[-1]:
        cela.pop()
    if len(cela) < 3:
        return None
    return cela


def zakoduj(cela):
    out = [cela[0][0], cela[0][1]]
    for (x0, y0), (x1, y1) in zip(cela, cela[1:]):
        out += [x1 - x0, y1 - y0]
    return out


def build(features):
    kody = iter(c['code'] for c in priprav_mapu.build(features)['features'])
    staty = []
    for feature in features:
        prop = feature['properties']
        code = 'ATA' if prop['ADM0_A3'] == 'ATA' else next(kody)
        geom = feature['geometry']
        polygons = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
        kandidati = []
        for polygon in polygons:
            for i, ring in enumerate(polygon):
                cela = prstenec(ring)
                if cela:
                    kandidati.append((plocha([(x / Q, y / Q) for x, y in cela]), i > 0, cela))
        kandidati.sort(key=lambda k: -k[0])
        # Díry (i > 0) se nechají vždy, aby nezmizely enklávy (Lesotho v JAR).
        rings = [zakoduj(c) for n, (a, dira, c) in enumerate(kandidati) if n < VZDY or a >= MIN_PLOCHA or dira]
        staty.append({'code': code, 'point': [round(prop['LABEL_X'], 2), round(prop['LABEL_Y'], 2)], 'rings': rings})
    return {'q': Q, 'features': staty}


if __name__ == '__main__':
    source = json.loads(Path(sys.argv[1]).read_bytes())
    target = Path(__file__).resolve().parents[2] / 'docs/statistiky/finance/mapa-globus.json'
    target.write_bytes((json.dumps(build(source['features']), separators=(',', ':')) + '\n').encode())
