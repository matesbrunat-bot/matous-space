"""Čekající ukazatele Eurostatu: mzdy, ceny bydlení a důchody.

Řady zatím nejsou v datech, protože při přípravě (prosinec 2026) nebyl Eurostat ze sandboxu dostupný.
Denní import je zkusí stáhnout. Ukazatel se do katalogu zapne sám, až když zdroj vrátí ověřená data
alespoň za MIN_COUNTRIES států. Když stažení nebo kontrola selže, import vypíše varování a pokračuje.
Ukazatel, který už předchozí export měl, si ponechá svá předchozí data (zaloha.py). Nový ukazatel zůstane
vypnutý. Ostatní data tím nejsou dotčena.

Řádky mají stejný tvar jako ukazatele_katalog.CATALOG a navíc téma, dotaz a převod hodnoty.
"""

import json
import sys
from urllib.parse import urlencode

from eurostat import API, START_YEAR, Cube
from zaloha import RangeCheck, fallback


MIN_COUNTRIES = 10
# Eurostat používá pro Spojené království kód UK, my GB.
GEO = {'UK':'GB'}

# Kód, téma, název, jednotka, sada, výběr dimenzí, rozsah přípustných hodnot (ve zdrojové jednotce),
# násobitel na zobrazovanou jednotku, definice, poznámky ke čtení.
PENDING = [
    ('mzda-cista', 'ekonomika', 'Roční čistá mzda při průměrném výdělku', 'EUR/rok', 'earn_nt_net',
     {'currency':'EUR', 'estruct':'NET', 'ecase':'P1_NCH_AW100'}, (500, 200000), 1,
     'Čistý roční výdělek: kolik eur ročně dostane na ruku svobodný člověk bez dětí, který vydělává průměrnou mzdu.',
     'Eurostat a OECD počítají čistý výdělek z hrubé průměrné mzdy po odečtení daně z příjmů a sociálních příspěvků zaměstnance a po připočtení dávek, na které má nárok. '
     'Částka v eurech ovlivňuje i směnný kurz, ceny v zemi nezohledňuje.'),
    ('ceny-bydleni', 'ekonomika', 'Meziroční změna cen bydlení', '%', 'prc_hpi_a',
     {'purchase':'TOTAL', 'unit':'RCH_A_AVG'}, (-60, 250), 1,
     'O kolik procent se za rok změnily průměrné ceny bytů a domů, které kupují domácnosti.',
     'Index cen bydlení zahrnuje nové i starší byty a rodinné domy za tržní ceny včetně pozemku. Porovnává se průměr roku s průměrem předchozího roku. '
     'Nájemné index nesleduje.'),
    ('nahradovy-pomer', 'prace', 'Důchod v poměru k výdělku', '% výdělku', 'ilc_pnp3',
     {'sex':'T'}, (0.05, 2), 100,
     'Náhradový poměr důchodů: medián důchodů lidí ve věku 65 až 74 let jako procento mediánu výdělků lidí ve věku 50 až 59 let.',
     'Ukazatel ze šetření příjmů a životních podmínek EU-SILC. Hodnota 60 % znamená, že typický důchod je asi 60 % typického výdělku lidí krátce před důchodem. '
     'Zahrnuje starobní i další důchody, ostatní sociální dávky ne. Údaj za rok šetření popisuje příjmy předchozího roku.'),
]


def query(dataset, selection):
    return API + dataset + '?' + urlencode({'lang':'en', 'freq':'A', **selection, 'sinceTimePeriod':START_YEAR})


def series(row, geos, read):
    """Vrátí buňky (rok, stát, kód, hodnota, příznaky) a údaje o zdroji. Při nečekaném tvaru dat vyvolá chybu."""
    code, _, _, _, dataset, selection, (low, high), scale = row[:8]
    url = query(dataset, selection)
    cube = Cube(json.loads(read('cekajici-' + dataset + '.json', url)))
    for dim, index in cube.indices.items():
        if dim in ('geo', 'time'):
            continue
        wanted = selection.get(dim, 'A' if dim == 'freq' else None)
        if set(index) != ({wanted} if wanted else set(index)) or len(index) != 1:
            raise ValueError(f'{dataset}: dimenze {dim} má hodnoty {sorted(index)}, výběr {wanted}')
    cells = []
    check = RangeCheck(dataset, low, high)
    for year in cube.indices['time']:
        if not year.isdecimal() or len(year) != 4 or int(year) < START_YEAR:
            raise ValueError(f'{dataset}: nečekané období {year}')
        for source_geo in cube.indices['geo']:
            geo = GEO.get(source_geo, source_geo)
            if geo not in geos:
                continue
            value, flags = cube.observation(time=year, geo=source_geo)
            if value is None or 'f' in flags:
                continue
            if check.accepts(value, f'{geo}/{year}'):
                cells.append((year, geo, code, round(value * scale, 6), flags))
    check.close()
    if len({cell[1] for cell in cells}) < MIN_COUNTRIES:
        raise ValueError(f'{dataset}: data jen za {len({cell[1] for cell in cells})} států')
    source = {'provider':'Eurostat', 'shortName':dataset,
              'url':f'https://ec.europa.eu/eurostat/databrowser/view/{dataset}/default/table?lang=en',
              'metadata':f'https://ec.europa.eu/eurostat/cache/metadata/en/{dataset.split("_")[0]}_esms.htm',
              'query':url, 'updated':cube.updated}
    return cells, source


def pending_indicators(sources, geos, read, previous=None):
    """Stáhne čekající řady. Vrátí (buňky, zapnuté řádky katalogu podle témat). Chyba zdroje import nezastaví.
    Řada, kterou už předchozí export (zaloha.Previous) zveřejnil, si při chybě ponechá svá předchozí data."""
    cells, enabled = [], {}
    for row in PENDING:
        code, topic, name, unit, dataset = row[:5]
        try:
            found, source = series(row, geos, read)
        except Exception as error:  # noqa: BLE001  Čekající zdroj nesmí shodit denní obnovu.
            kept = previous.series([code], geos) if previous else {}
            source = (previous.indicator_sources([dataset]) if previous else {}).get(dataset)
            if not kept or not source:
                print(f'Varování: ukazatel {code} ({dataset}) zůstává vypnutý: {error}', file=sys.stderr)
                continue
            fallback(f'Eurostat: {name} ({dataset})', error)
            found = [(year, geo, code, cell[0], cell[1] if len(cell) > 1 else '')
                     for year, states in kept.items() for geo, values in states.items() for cell in values.values()]
        cells.extend(found)
        sources[dataset] = source
        enabled.setdefault(topic, []).append((code, name, unit, dataset, *row[8:]))
    return cells, enabled
