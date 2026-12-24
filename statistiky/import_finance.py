"""Refresh the static public finance database used by /statistiky/finance/."""

import argparse
import base64
import copy
import json
import re
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from eurostat import COUNTRIES, EU27, FILTERS, SOCIAL, START_YEAR, countries_for, load_sources, source_url
from mezinarodni import add_international
from podrobnosti import DEBT_CHECKS, DEBT_ITEMS, DETAILS, EU_FLOWS, check_cells, detail_cells, source_info, units_for
from polozky import (REVENUE, SOCIAL_BENEFIT_FUNCTIONS, SOCIAL_BENEFIT_PARENT, SOCIAL_BENEFIT_TOTAL,
                     SPENDING, TAXES, TAX_TOTAL)
from uloziste import DATA_DIR, build_files, publish, release_lock, write_changed
from zaloha import Previous, fallback, summary


HERE = Path(__file__).resolve().parent
OUTPUT = HERE.parent / 'docs' / 'statistiky' / 'finance' / 'finance-eu.json'
MAIN, TAX, COFOG, EDP = 'gov_10a_main', 'gov_10a_taxag', 'gov_10a_exp', 'gov_10dd_edpt1'
BENEFITS = 'gov_10a_exp_d62'
UNITS = ('MIO_EUR', 'MIO_NAC')
NATIONAL_CURRENCIES = {'CZ':'CZK', 'DK':'DKK', 'HU':'HUF', 'PL':'PLN', 'RO':'RON', 'SE':'SEK',
                       'IS':'ISK', 'NO':'NOK', 'CH':'CHF'}
TOTALS = {MAIN:'TE', TAX:TAX_TOTAL, COFOG:'TOTAL', EDP:'B9', BENEFITS:SOCIAL_BENEFIT_TOTAL, **dict.fromkeys(SOCIAL, 'SPR')}
# Tables with their own section or amounts, in download order. The benefit and supplementary tables come after them.
CORE = [source for source in FILTERS if source != BENEFITS and source not in DETAILS]


def item_dimension(source):
    if source in SOCIAL:
        return 'spdep'
    return 'cofog99' if source in (COFOG, BENEFITS) else 'na_item'


def catalog(cubes, failed, previous):
    """Sections of the budget book. A table missing from `cubes` keeps its sections from the previous export.
    A table whose categories do not form the expected tree moves from `cubes` to `failed`."""
    labels = json.loads((HERE / 'oblasti.json').read_text(encoding='utf-8'))

    def cofog_rows():
        cofog = [('TOTAL', None, 'Výdaje podle účelu celkem')]
        for code in sorted(cubes[COFOG].indices['cofog99']):
            if re.fullmatch(r'GF\d{2}(\d{2})?', code):
                parent = code[:4] if len(code) == 6 else 'TOTAL'
                cofog.append((code, parent, labels['cofog'].get(code) or cubes[COFOG].labels['cofog99'][code]))
        if len([code for code, parent, _ in cofog if parent == 'TOTAL']) != 10:
            raise ValueError('Unexpected COFOG divisions')
        return cofog

    group_labels = {
        'CASH':'Peněžní dávky', 'CASH_P':'Pravidelné peněžní dávky',
        'CASH_LUMP':'Jednorázové peněžní dávky', 'KND':'Věcná plnění a služby',
        'KND_RENT':'Podpora nájemního bydlení', 'KND_IN':'Lůžková péče',
        'KND_OUT':'Ambulantní péče', 'KND_OUT_DPR':'Přímo poskytnutá ambulantní péče',
        'KND_OUT_REMB':'Proplácené náklady na ambulantní péči',
    }

    def social_rows(source, function):
        items = cubes[source].indices['spdep']
        rows = [('SPR', None, 'Dávky a služby celkem – ' + function)]
        for code in sorted(items, key=items.get):
            if code == 'SPR':
                continue
            parent = code.rpartition('_')[0]
            while parent and parent not in items:
                parent = parent.rpartition('_')[0]
            name = labels['benefits'].get(code) or group_labels.get(code) or cubes[source].labels['spdep'][code]
            rows.append((code, parent or 'SPR', name))
        return rows

    specs = [
        ('prijmy', 'Příjmy podle druhu', MAIN, lambda: REVENUE),
        ('dane', 'Daně a sociální příspěvky', TAX, lambda: TAXES),
        ('vydaje', 'Výdaje podle druhu', MAIN, lambda: SPENDING),
        ('ucel', 'Výdaje podle účelu (COFOG)', COFOG, cofog_rows),
        *((source, 'Dávky: ' + function[0].lower() + function[1:], source, lambda source=source, function=function: social_rows(source, function))
          for source, function in SOCIAL.items()),
    ]
    built = {}
    for key, name, source, make in specs:
        if source not in cubes:
            continue
        try:
            rows = make()
            known = set()
            for code, parent, _ in rows:
                if code in known or (parent and parent not in known) or code not in cubes[source].indices[item_dimension(source)]:
                    raise ValueError(f'Invalid category hierarchy: {source}/{code}')
                known.add(code)
        except (KeyError, ValueError) as error:
            failed[source] = error
            del cubes[source]
            continue
        built[key] = {'id':key, 'name':name, 'source':source, 'root':rows[0][0],
                      'rows':[{'code':k,'parent':p,'name':n} for k,p,n in rows]}
    # The main accounts fill two sections: when one of them fails, both come from the previous export.
    built = {key:section for key, section in built.items() if section['source'] in cubes}
    if 'vydaje' in built:
        try:
            add_benefit_functions(built['vydaje'], cubes.get(BENEFITS))
        except ValueError as error:
            failed[BENEFITS] = error
            del cubes[BENEFITS]
            add_benefit_functions(built['vydaje'], None)
    earlier = {section['id']:section for section in previous.meta.get('sections', [])}
    result = []
    for key, _, source, _ in specs:
        if key in built:
            result.append(built[key])
        elif key in earlier:
            section = copy.deepcopy(earlier[key])
            for group in section.get('groups', []):
                group.pop('sources', None)  # Added again by the OECD accounts (mezinarodni.add_oecd_benefits).
            result.append(section)
        else:
            raise ValueError(f'{source}: section {key} has no current data and no previous export')
    return result


def add_benefit_functions(section, cube):
    # A second, parallel breakdown of D62PAY: the rows carry a group and add up to the COFOG total
    # of the same transaction, not necessarily to D62PAY from gov_10a_main (different vintages).
    # Without the table (cube None) the rows stay and their amounts come from the previous export.
    known = cube.indices['cofog99'] if cube is not None else None
    if known is not None and (SOCIAL_BENEFIT_TOTAL not in known
                              or any(c not in known for _, codes, _ in SOCIAL_BENEFIT_FUNCTIONS for c in codes)):
        raise ValueError('Unexpected COFOG codes for social benefits')
    rows = section['rows']
    position = max(i for i, r in enumerate(rows) if r['code'] == SOCIAL_BENEFIT_PARENT or r['parent'] == SOCIAL_BENEFIT_PARENT) + 1
    rows[position:position] = [{'code':code, 'parent':SOCIAL_BENEFIT_PARENT, 'name':name, 'group':'ucel'}
                               for code, _, name in SOCIAL_BENEFIT_FUNCTIONS]
    section['groups'] = [{'id':'ucel', 'parent':SOCIAL_BENEFIT_PARENT, 'source':COFOG,
                          'name':'Podle účelu', 'typeName':'Podle druhu dávky'}]


def benefit_cells(cube, year, geo):
    cells, parts = {}, {}
    for code, cofog, _ in SOCIAL_BENEFIT_FUNCTIONS:
        observations = [compact_observation(cube, {'time':year, 'geo':geo, 'cofog99':c}) for c in cofog]
        observations = [o for o in observations if o is not None]
        if not observations:
            continue
        # A division without a value (flag m) counts as zero here; the check against the total decides.
        amounts = [None if all(o[i] is None for o in observations) else round(sum(o[i] or 0 for o in observations), 6)
                   for i in (0, 1)]
        flags = [''.join(sorted(set(''.join(o[i] for o in observations if len(o) > 2)))) for i in (2, 3)]
        cells[code] = amounts + flags if any(flags) else amounts
        parts[code] = len(cofog)
    total = compact_observation(cube, {'time':year, 'geo':geo, 'cofog99':SOCIAL_BENEFIT_TOTAL})
    return cells, total, parts


def verify_dataset(source, cube):
    expected = {**FILTERS[source], 'freq':'A'}
    for dim, value in expected.items():
        found = set(cube.indices[dim])
        # A list filter may come back without codes that the table does not have at all.
        if not found or (found - set(value) if isinstance(value, list) else found != {value}):
            raise ValueError(f'{source}: unexpected filter {dim}')
    geo, requested = set(cube.indices['geo']), set(countries_for(source))
    # Supplementary tables cover all EU members, but not always Iceland, Norway or Switzerland.
    countries_ok = EU27.keys() <= geo <= requested if source in DETAILS else geo == requested
    if not countries_ok or set(cube.indices['unit']) != set(units_for(source)):
        raise ValueError(f'{source}: unexpected countries or units')
    if not cube.indices['time'] or any(not re.fullmatch(r'\d{4}', t) or int(t) < START_YEAR for t in cube.indices['time']):
        raise ValueError(f'{source}: invalid reference period')


def compact_observation(cube, coords):
    (eur, eur_flag), (national, national_flag) = [cube.observation(unit=u, **coords) for u in UNITS]
    if eur is None and national is None and not eur_flag and not national_flag:
        return None
    amounts = [eur, national]
    if eur_flag or national_flag:
        amounts.extend([eur_flag, national_flag])
    return amounts


def amount(cells, code):
    entry = cells.get(code)
    return entry[0] if entry else None


def check_sum(cells, total, parts, tolerance, context):
    actual = amount(cells, total)
    values = [amount(cells, k.lstrip('-')) for k in parts]
    if actual is None or None in values:
        return 0
    calculated = sum(-v if code.startswith('-') else v for code, v in zip(parts, values))
    if abs(actual - calculated) > tolerance:
        raise ValueError(f'{context} {total}: {actual} vs {calculated} million EUR')
    return 1


def consistency_checks(sections):
    checks = [
        (MAIN, 'B9', ['TR','-TE']),
        (TAX, TAX_TOTAL, ['D2_D5_D91','D61','-D995']),
        (TAX, 'D2_D5_D91', ['D2','D5','D91']),
        (TAX, 'D21', ['D211','D212','D214']),
        *((EDP, total, parts) for total, parts in DEBT_CHECKS),
    ]
    for section in sections:
        rows, src = section['rows'], section['source']
        if src in SOCIAL:
            parents = {r['parent'] for r in rows}
            checks.append((src, 'SPR', [r['code'] for r in rows if r['code'] not in parents]))
        elif src == COFOG:
            checks.extend((src, p['code'], [r['code'] for r in rows if r['parent'] == p['code']])
                          for p in rows if p['parent'] in (None, 'TOTAL'))
        elif src == MAIN:
            checks.append((src, section['root'], [r['code'] for r in rows if r['parent'] == section['root']]))
    return checks


def build(cubes, previous=None, failed=None, report=True):
    """Budget book from the Eurostat tables. A table that could not be read (listed in `failed`), has an unexpected
    shape or categories keeps all its data from the previous export. A country and year whose amounts do not add up
    keeps that table's previous amounts for the country and year, or has none. The other tables refresh."""
    previous = previous or Previous()
    failed = {} if failed is None else failed
    cubes = dict(cubes)
    for source in list(cubes):
        try:
            verify_dataset(source, cubes[source])
        except (KeyError, ValueError) as error:
            failed[source] = error
            del cubes[source]
    sections = catalog(cubes, failed, previous)
    if report:
        for source in FILTERS:
            if source not in cubes:
                fallback(f'Eurostat: {source}', failed.get(source) or RuntimeError('table was not read'))
    kept = previous.data

    def earlier(year, geo, source):
        return copy.deepcopy(kept.get(year, {}).get(geo, {}).get(source))

    benefits = cubes.pop(BENEFITS, None)
    details = {source:cubes.pop(source) for source in DETAILS if source in cubes}
    # Years of the main tables; a restored table brings the years it had in the previous export.
    years = sorted(set().union(*(c.indices['time'] for c in cubes.values()),
                               *({year for year, states in kept.items() if any(source in r for r in states.values())}
                                 for source in CORE if source not in cubes)))
    codes = {source:[] for source in cubes}
    for section in sections:
        if section['source'] in codes:
            codes[section['source']].extend(r['code'] for r in section['rows'])
    if MAIN in codes:
        codes[MAIN].extend(['B9', *(code for code, _ in EU_FLOWS)])
    if EDP in codes:
        codes[EDP].extend(['B9', *(code for code, _ in DEBT_ITEMS)])
    # Restored tables were verified when they were published.
    checks = [check for check in consistency_checks(sections) if check[0] in cubes]

    def restored_source(key):
        if key not in previous.meta.get('sources', {}):
            raise ValueError(f'{key}: no current data and no previous export')
        info = copy.deepcopy(previous.meta['sources'][key])
        info['coverage'] = dict.fromkeys(years, 0)
        return info

    sources = {}
    for key in CORE:
        if key not in cubes:
            sources[key] = restored_source(key)
            continue
        cube = cubes[key]
        meta = 'spr' if key in SOCIAL else 'gov_10dd' if key == EDP else key
        sources[key] = {
            'provider':'Eurostat', 'updated':cube.updated, 'url':f'https://ec.europa.eu/eurostat/databrowser/view/{key}/default/table?lang=en',
            'metadata':f'https://ec.europa.eu/eurostat/cache/metadata/en/{meta}_esms.htm',
            'query':source_url(key), 'coverage':dict.fromkeys(years, 0), 'coverageIndicator':TOTALS[key],
        }
    sources[EDP]['items'] = {'B9':'Saldo (čisté půjčky / výpůjčky)', **dict(DEBT_ITEMS)}
    # Codes stored outside the section trees.
    sources[MAIN]['items'] = {'B9':'Saldo (čisté půjčky / výpůjčky)', **dict(EU_FLOWS)}
    for key in DETAILS:
        if key not in details:
            # A supplementary table that was never published stays out of the book.
            if key in previous.meta.get('sources', {}):
                sources[key] = restored_source(key)
            continue
        cube = details[key]
        spec = DETAILS[key]
        sources[key] = {
            'provider':'Eurostat', 'updated':cube.updated,
            'url':f'https://ec.europa.eu/eurostat/databrowser/view/{spec["table"]}/default/table?lang=en',
            'metadata':f'https://ec.europa.eu/eurostat/cache/metadata/en/{spec["metadata"]}_esms.htm',
            'query':source_url(key), 'coverage':dict.fromkeys(years, 0), 'coverageIndicator':spec['total'],
            'shortName':spec['name'], **source_info(key),
        }
    benefit_codes = [code for code, _, _ in SOCIAL_BENEFIT_FUNCTIONS]
    data = {}
    verified = 0
    problems = {}  # table -> errors of the countries and years whose amounts did not add up

    def keep_earlier(country, year, geo, source, error):
        # The country and year keep the table's amounts from the previous export, which were verified then.
        problems.setdefault(source, []).append(error)
        cells = earlier(year, geo, source)
        if cells:
            country[source] = cells
        else:
            country.pop(source, None)

    for year in years:
        data[year] = {}
        for geo in COUNTRIES:
            country = {}
            for source in CORE:
                cube = cubes.get(source)
                if cube is None:
                    cells = earlier(year, geo, source) or {}
                elif year not in cube.indices['time']:
                    continue
                else:
                    dim = item_dimension(source)
                    cells = {}
                    for code in codes[source]:
                        item = compact_observation(cube, {'time':year, 'geo':geo, dim:code})
                        if item is not None:
                            cells[code] = item
                if cells:
                    country[source] = cells
                if amount(cells, TOTALS[source]) is not None:
                    sources[source]['coverage'][year] += 1
            failing = {}
            for source, total, parts in checks:
                # Eurostat amounts arrive rounded. Some national accounts are rounded to whole millions.
                tolerance = max(0.51, 0.051 * (1 + len(parts))) if source not in SOCIAL else 0.006 * (1 + len(parts))
                if source == EDP:
                    tolerance = detail_tolerance(parts)
                try:
                    verified += check_sum(country.get(source, {}), total, parts, tolerance, f'{geo}/{year}/{source}')
                except ValueError as error:
                    failing.setdefault(source, error)
            for source, error in failing.items():
                keep_earlier(country, year, geo, source, error)
            if MAIN in country and MAIN in cubes and MAIN not in failing:
                # gov_10a_main has three of these rows too (old age, survivors, unemployment), sooner than COFOG.
                # They alone would make a partial breakdown, so the rows come only from the complete COFOG table.
                for code in benefit_codes:
                    country[MAIN].pop(code, None)
                old = None
                if benefits is None:
                    old = earlier(year, geo, MAIN) or {}
                elif year in benefits.indices['time']:
                    cells, total, parts = benefit_cells(benefits, year, geo)
                    # Publish the breakdown only when it is complete: its rows must add up to the COFOG total.
                    # A missing row is fine when it stands for zero; a partial early release is left out.
                    if cells and total and total[0] is not None:
                        reported = [v[0] for v in cells.values() if v[0] is not None]
                        # Each row sums up to 8 COFOG divisions rounded to 0.1 million EUR.
                        tolerance = 0.051 * (1 + sum(parts.values()))
                        if abs(sum(reported) - total[0]) <= tolerance:
                            country[MAIN].update(cells)
                            verified += 1
                        elif len(reported) == len(SOCIAL_BENEFIT_FUNCTIONS):
                            problems.setdefault(BENEFITS, []).append(
                                ValueError(f'{geo}/{year}/{BENEFITS}: {total[0]} vs {sum(reported)} million EUR'))
                            old = earlier(year, geo, MAIN) or {}
                if old:
                    country[MAIN].update({code:old[code] for code in benefit_codes if code in old})
            for source in DETAILS:
                if source in details:
                    add_details(country, {source:details[source]}, year, geo, sources)
                    try:
                        verified += sum(check_sum(check_cells(source, country.get(source, {})), total, parts,
                                                  detail_tolerance(parts), f'{geo}/{year}/{source}')
                                        for total, parts in DETAILS[source]['checks'])
                    except ValueError as error:
                        keep_earlier(country, year, geo, source, error)
                elif source in sources:
                    cells = earlier(year, geo, source)
                    if cells:
                        country[source] = cells
                        if amount(cells, DETAILS[source]['total']) is not None:
                            sources[source]['coverage'][year] += 1
            data[year][geo] = country
    for source, errors in problems.items():
        shown = '; '.join(str(error) for error in errors[:5]) + (f' (a {len(errors) - 5} dalších)' if len(errors) > 5 else '')
        fallback(f'Eurostat: {source}, státy a roky s nesouhlasícími součty (zůstávají předchozí ověřené částky)',
                 ValueError(shown))
    # Default to the most recent year with functional and social detail for all members.
    # Individual cells (including deliberately withheld totals) may still be missing.
    shared = [year for year in years if all(amount(data[year][geo].get(k, {}), TOTALS[k]) is not None
              for geo in EU27 for k in [MAIN, COFOG, *SOCIAL])]
    if not shared or any(not any(s['coverage'].values()) for s in sources.values()):
        raise ValueError('Missing source or no common reference year')
    countries = [{'code':g, 'name':name, 'currency':NATIONAL_CURRENCIES.get(g, 'EUR'),
                  'eu':g in EU27, 'balanceSource':EDP if g in EU27 else MAIN} for g,name in COUNTRIES.items()]
    meta = {
        'schemaVersion':1, 'units':['MIO_EUR','MIO_NAC'], 'observationFields':['millionEUR','millionNational','statusEUR','statusNational'],
        'countries':countries, 'years':years, 'defaultYear':shared[-1], 'sources':sources, 'sections':sections,
    }
    return meta, data, verified


def detail_tolerance(parts):
    # Some states publish financial accounts rounded to whole millions: each amount may be off by half a million.
    return 0.51 * (1 + len(parts))


def add_details(country, details, year, geo, sources):
    for source, cube in details.items():
        if year not in cube.indices['time'] or geo not in cube.indices['geo']:
            continue
        rate = None
        if 'rateFrom' in DETAILS[source]:
            # Euro amount per unit of national currency, as Eurostat converted another stock at the same year end.
            other, code = DETAILS[source]['rateFrom']
            cell = country.get(other, {}).get(code)
            rate = cell[0] / cell[1] if cell and cell[0] is not None and cell[1] else None
        cells = detail_cells(source, cube, year, geo, rate)
        if cells:
            country[source] = cells
        if amount(cells, DETAILS[source]['total']) is not None:
            sources[source]['coverage'][year] += 1


def snapshot_bytes(metadata, data, indicators):
    # One atomic snapshot. Each country/year has its own line for legible revision diffs.
    header = json.dumps(metadata, ensure_ascii=False, indent=2, allow_nan=False)
    def format_years(records):
        blocks = []
        for year in sorted(records):
            lines = ['      ' + json.dumps(c['code']) + ':' +
                     json.dumps(records[year][c['code']], ensure_ascii=False, separators=(',', ':'), allow_nan=False)
                     for c in metadata['countries'] if c['code'] in records[year]]
            blocks.append('    "' + year + '":{\n' + ',\n'.join(lines) + '\n    }')
        return '{\n' + ',\n'.join(blocks) + '\n  }'
    return (header[:-2] + ',\n  "data":' + format_years(data) + ',\n  "indicatorData":' + format_years(indicators) + '\n}\n').encode()


def save(path, metadata, data, indicators):
    write_changed(path, snapshot_bytes(metadata, data, indicators))


def stamp_generated(path, metadata, data, indicators):
    """Date of the build that last changed the data; an unchanged daily refresh keeps the old date."""
    previous = json.loads(path.read_bytes()).get('generated') if path.is_file() else None
    if previous:
        metadata['generated'] = previous
        if snapshot_bytes(metadata, data, indicators) == path.read_bytes():
            return
    metadata['generated'] = datetime.now(ZoneInfo('Europe/Prague')).date().isoformat()


def portable_view(target, snapshot):
    template = (OUTPUT.parent / 'index.html').read_text(encoding='utf-8')
    styles = (OUTPUT.parent / 'finance.css').read_text(encoding='utf-8')
    fonts = OUTPUT.parents[2] / 'assets' / 'fonts'

    def embed_font(match):
        data = base64.b64encode((fonts / match[1]).read_bytes()).decode('ascii')
        return f'url("data:font/woff2;base64,{data}")'

    styles = re.sub(r'url\("\.\./\.\./assets/fonts/([\w-]+\.woff2)"\)', embed_font, styles)
    licenses = '\n'.join((fonts / (name + '-OFL.txt')).read_text(encoding='utf-8')
                         for name in ('INSTRUMENT-SERIF', 'DM-SANS', 'IBM-PLEX-MONO'))
    # Keep JSON text inert when embedding it into HTML.
    raw = snapshot.read_text(encoding='utf-8').replace('<', '\\u003c')
    page = template.replace('<!-- OFFLINE_DATA -->', '<script id="snapshot" type="application/json">' + raw + '</script>')
    page = re.sub(r'<link rel="stylesheet" href="finance\.css(?:\?[^"]*)?">',
                  lambda _: '<style>/*\n' + licenses + '\n*/\n' + styles + '</style>', page, count=1)
    menu_styles = (OUTPUT.parent / 'pohledy.css').read_text(encoding='utf-8')
    page = re.sub(r'<link rel="stylesheet" href="pohledy\.css(?:\?[^"]*)?">',
                  lambda _: '<style>' + menu_styles + '</style>', page, count=1)
    chart_styles = (OUTPUT.parent / 'grafy.css').read_text(encoding='utf-8')
    page = re.sub(r'<link rel="stylesheet" href="grafy\.css(?:\?[^"]*)?">', lambda _: '<style>' + chart_styles + '</style>', page, count=1)
    map_data = (OUTPUT.parent / 'mapa.json').read_text(encoding='utf-8').replace('<', '\\u003c')
    globe_data = (OUTPUT.parent / 'mapa-globus.json').read_text(encoding='utf-8').replace('<', '\\u003c')
    page = page.replace('</head>', '<script type="application/json" id="map-snapshot">' + map_data + '</script>'
                        '<script type="application/json" id="globus-snapshot">' + globe_data + '</script></head>', 1)
    # Další styly grafů (grafy-zaklad.css, grafy/*.css) a všechny místní skripty se vloží přímo do stránky.
    def embed_style(match):
        return '<style>' + (OUTPUT.parent / match[1]).read_text(encoding='utf-8') + '</style>'
    page = re.sub(r'<link rel="stylesheet" href="((?:grafy/)?[\w-]+\.css)(?:\?[^"]*)?">',
                  lambda m: embed_style(m) if (OUTPUT.parent / m[1]).exists() else m[0], page)

    def embed_script(match):
        script = (OUTPUT.parent / match[1]).read_text(encoding='utf-8').replace('</script', '<\\/script')
        return '<script>' + script + '</script>'
    # Moduly grafů se online načítají líně (grafy-moduly.js); přenosná verze je má všechny vložené
    # v pořadí seznamu: styly na místo <meta name="grafy-styly">, skripty hned za seznam.
    def embed_modules(match):
        manifest = json.loads(match[1])
        files = lambda kind: [re.sub(r'\?.*', '', name) for module in manifest['moduly'] for name in module[kind]]
        scripts = ''.join(embed_script([None, name]) for name in files('skripty'))
        return ('<script type="application/json" id="grafy-moduly">' + json.dumps({**manifest, 'vlozeno': True}, ensure_ascii=False)
                + '</script>' + scripts)
    manifest = re.search(r'<script type="application/json" id="grafy-moduly">(.*?)</script>', page, re.S)
    if manifest:
        module_styles = [re.sub(r'\?.*', '', name) for module in json.loads(manifest[1])['moduly'] for name in module['styly']]
        page = page.replace('<meta name="grafy-styly">', ''.join(embed_style([None, name]) for name in module_styles), 1)
        page = re.sub(r'<script type="application/json" id="grafy-moduly">(.*?)</script>', embed_modules, page, count=1, flags=re.S)
    page = re.sub(r'<script src="((?:grafy/)?[\w-]+\.js)(?:\?[^"]*)?" defer></script>',
                  lambda m: embed_script(m) if (OUTPUT.parent / m[1]).exists() else m[0], page)
    # Rozcestník pod logem (assets/site-menu.*) leží mimo složku statistik: vložit ho také.
    # Písma deklaruje už finance.css; skript v hlavičce se spustí až po načtení dokumentu.
    assets = OUTPUT.parents[2] / 'assets'
    site_styles = re.sub(r'@font-face\s*\{[^}]*\}\s*', '', (assets / 'site-menu.css').read_text(encoding='utf-8'))
    page = re.sub(r'<link rel="stylesheet" href="\.\./\.\./assets/site-menu\.css(?:\?[^"]*)?">',
                  lambda _: '<style>' + site_styles + '</style>', page, count=1)
    site_script = (assets / 'site-menu.js').read_text(encoding='utf-8').replace('</script', '<\\/script')
    page = re.sub(r'<script src="\.\./\.\./assets/site-menu\.js(?:\?[^"]*)?" defer></script>',
                  lambda _: "<script>document.addEventListener('DOMContentLoaded', () => {\n" + site_script + '\n});</script>',
                  page, count=1)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(page, encoding='utf-8')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    cache = parser.add_mutually_exclusive_group()
    cache.add_argument('--read-cache', type=Path, help='Read previously downloaded official source files')
    cache.add_argument('--save-cache', type=Path, help='Keep the original source files alongside a live refresh')
    parser.add_argument('--output', type=Path, default=OUTPUT)
    parser.add_argument('--data-dir', type=Path, help='Also publish country sheets and comparison files here (automatic for the site output)')
    parser.add_argument('--portable', type=Path, help='Also export a self-contained HTML reader for offline use')
    args = parser.parse_args()
    # Sources that fail today keep their last verified data from the current export (zaloha.py).
    previous = Previous.load(args.output if args.output.is_file() else OUTPUT)
    failed = {}
    cubes = load_sources(args.read_cache, args.save_cache, failed)
    try:
        meta, data, verified = build(cubes, previous, failed)
    except Exception as error:  # noqa: BLE001  The whole Eurostat book then stays as last published.
        fallback('Eurostat: celá rozpočtová kniha (všechny tabulky zůstávají z předchozího vydání)', error)
        meta, data, verified = build({}, previous, {}, report=False)
    indicators = add_international(meta, data, args.read_cache, args.save_cache, previous)
    stamp_generated(args.output, meta, data, indicators)
    directory = args.data_dir or (DATA_DIR if args.output.resolve() == OUTPUT else None)
    if directory is not None:
        index, assets = build_files(meta, data, indicators)
        with release_lock(directory):
            save(args.output, meta, data, indicators)
            publish(directory, index, assets)
    else:
        save(args.output, meta, data, indicators)
    if args.portable:
        portable_view(args.portable, args.output)
    print(f'{len(meta["countries"])} countries, {len(data)} years, {len(meta["sources"])} budget datasets, {verified} reconciled Eurostat totals.')
    print(f'{len(meta["indicators"]["items"])} indicators, {sum(len(c) for y in indicators.values() for c in y.values())} country-year observations.')
    print(f'Latest common breakdown: {meta["defaultYear"]}. Data: {args.output}')
    summary()


if __name__ == '__main__':
    main()
