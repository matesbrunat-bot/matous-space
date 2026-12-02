"""Statistics Canada's domestic functional accounts (different perimeter from OECD COFOG)."""

import csv
import io
import re
import zipfile

from eurostat import START_YEAR

CANADA_SOURCE = 'https://www150.statcan.gc.ca/n1/tbl/csv/10100005-eng.zip'
SOURCE = 'statcan_10100005'
CANADA_NOTES = ('Kanadské třídění CCOFOG vynechává pořízení nefinančních aktiv, spotřebu fixního kapitálu '
                'a důchodové plány CPP a QPP. Podíl z celku používá součet deseti hlavních oblastí této tabulky. '
                'Rok označuje fiskální období podle Statistics Canada.')
CANADA_NAMES = {
    '7015, 7016, 7018':'Ostatní všeobecné veřejné služby', '7024, 7025':'Ostatní záležitosti obrany',
    '7035, 7036':'Ostatní záležitosti veřejného pořádku a bezpečnosti',
    '7046, 7047, 7048, 7049':'Ostatní ekonomické záležitosti', '7055, 7056':'Ostatní ochrana životního prostředí',
    '7061, 7062':'Rozvoj bydlení a obcí', '7065, 7066':'Ostatní bydlení a společenská infrastruktura',
    '7075, 7076':'Ostatní zdravotnictví', '7084, 7085, 7086':'Ostatní rekreace, kultura a náboženství',
    '7092':'Primární a sekundární vzdělávání', '7093':'Vzdělávání na kanadských colleges',
    '7094':'Univerzitní vzdělávání', '7095, 7096, 7097, 7098':'Ostatní vzdělávání',
    '7101, 7103':'Nemoc a zdravotní postižení', '7107':'Sociální vyloučení', '7108, 7109':'Ostatní sociální ochrana',
}


def add_canada(meta, data, raw, rates, observation):
    labels = {row['code']:row['name'] for s in meta['sections'] if s['id'] == 'ucel' for row in s['rows']}
    catalogue = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as archive, archive.open('10100005.csv') as table:
        for r in csv.DictReader(io.TextIOWrapper(table, encoding='utf-8-sig', newline='')):
            year = r['REF_DATE']
            if (r['GEO'] != 'Canada' or r['Public sector components'] != 'Consolidated Canadian general government'
                    or int(year) < START_YEAR):
                continue
            if r['UOM'] != 'Dollars' or r['SCALAR_FACTOR'] != 'millions':
                raise ValueError(f'Statistics Canada: unexpected units for {year}')
            name, code = re.fullmatch(r'(.+) \[([\d, ]+)\]', r['Canadian Classification of Functions of Government (CCOFOG)']).groups()
            parent = 'TOTAL' if len(code) == 3 else code[:3]
            canonical = 'GF' + code[1:3] + ('0' + code[3] if len(code) == 4 else '')
            translated = CANADA_NAMES.get(code) or (labels.get(canonical) if ',' not in code else None)
            catalogue[code] = {'code':code, 'parent':parent, 'name':translated or name}
            cells = data.setdefault(year, {}).setdefault('CA', {}).setdefault(SOURCE, {})
            if code in cells:
                raise ValueError(f'Statistics Canada: duplicate {year}/{code}')
            flags = r['SYMBOL'].strip()
            if r['VALUE']:
                cells[code] = observation(float(r['VALUE']), 'CAD', year, rates, flags)
            elif flags:
                cells[code] = [None, None, flags, flags]
    divisions = [str(n) for n in range(701, 711)]
    if set(divisions) != {code for code,r in catalogue.items() if r['parent'] == 'TOTAL'}:
        raise ValueError('Statistics Canada: unexpected functional divisions')
    for year, countries in data.items():
        cells = countries.get('CA', {}).get(SOURCE, {})
        if all((cells.get(code) or [None, None])[1] is not None for code in divisions):
            total = sum(cells[code][1] for code in divisions)
            flags = ''.join(sorted({f for code in divisions for f in (cells[code][3] if len(cells[code]) > 3 else '')}))
            cells['TOTAL'] = observation(total, 'CAD', year, rates, flags)
    if not any('TOTAL' in rec.get('CA', {}).get(SOURCE, {}) for rec in data.values()):
        raise ValueError('Statistics Canada: no year with all ten spending divisions')
    meta['sections'].append({'id':'ca_ucel', 'name':'Výdaje podle účelu v Kanadě (CCOFOG)',
                             'source':SOURCE, 'country':'CA', 'description':CANADA_NOTES, 'root':'TOTAL',
                             'rows':[{'code':'TOTAL','parent':None,'name':'Výdaje v kanadském členění celkem'},
                                     *(catalogue[k] for k in sorted(catalogue))]})
    meta['sources'][SOURCE] = {'provider':'Statistics Canada',
        'url':'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010000501',
        'metadata':'https://www23.statcan.gc.ca/imdb/p2SV.pl?Function=getSurvey&SDDS=5218',
        'query':CANADA_SOURCE, 'coverageIndicator':'TOTAL'}
