"""Observed country indicators for the same atomic snapshot as the budget book."""

import csv
import io
import json
import math
import re
import time
from datetime import datetime, timezone
from urllib.parse import urlencode

from cekajici import pending_indicators
from eurostat import API, START_YEAR, Cube
from polozky import TAX_TOTAL
from ukazatele_katalog import CATALOG, TOPICS, UNIT_NOTES
from ukazatele_presnost import annotate
from weo_makro import SERIES as WEO_MACRO, weo_macro
from weo import FAQ, NO_HISTORY, URL as WEO_SITE, actual_limit, government_scope, reporting_period
from svetova_banka import wdi_files
from undp import human_development
from wpp import demographic_indicators, population_pyramids
from zivotni_podminky import country_codes, labour_surveys, living_conditions


EDP = {'GD':'dluh-hdp', 'B9':'saldo-hdp'}
ACCOUNTS = {'TR':'prijmy-hdp', 'TE':'vydaje-hdp'}
WEO = {row[3]:row[0] for row in CATALOG['dluh'][:4]}
DIVISORS = {'hdp':1e9, 'obyvatele':1e6}
MACRO = {row[3]:row[0] for rows in CATALOG.values() for row in rows if row[3] in WEO_MACRO}


def put(series, year, geo, code, value, flags=''):
    cells = series.setdefault(year, {}).setdefault(geo, {})
    if code in cells or not math.isfinite(value):
        raise ValueError(f'Invalid or duplicate indicator {geo}/{year}/{code}')
    cells[code] = [value, flags] if flags else [value]


def eurostat_indicators(series, sources, eu, read):
    for dataset, keys, metadata in [('gov_10dd_edpt1', EDP, 'gov_10dd'), ('gov_10a_main', ACCOUNTS, 'gov_10a_main')]:
        params = {'freq':'A', 'sector':'S13', 'unit':'PC_GDP', 'na_item':list(keys), 'geo':sorted(eu), 'sinceTimePeriod':START_YEAR}
        query = API + dataset + '?' + urlencode(params, doseq=True)
        cube = Cube(json.loads(read('ukazatele-' + dataset + '.json', query)))
        for dim, values in [('geo',eu), ('na_item',keys), ('freq',['A']), ('unit',['PC_GDP']), ('sector',['S13'])]:
            if set(cube.indices[dim]) != set(values):
                raise ValueError(f'{dataset}: unexpected indicator dimension {dim}')
        sources[dataset + '_GDP'] = {'provider':'Eurostat', 'shortName':'EDP' if keys == EDP else 'Národní účty',
            'url':f'https://ec.europa.eu/eurostat/databrowser/view/{dataset}/default/table?lang=en',
            'metadata':f'https://ec.europa.eu/eurostat/cache/metadata/en/{metadata}_esms.htm', 'query':query, 'updated':cube.updated}
        for year in cube.indices['time']:
            if not re.fullmatch(r'\d{4}', year) or int(year) < START_YEAR:
                raise ValueError(f'{dataset}: unexpected reference period {year}')
            for geo in eu:
                for item, code in keys.items():
                    value, flags = cube.observation(time=year, geo=geo, na_item=item)
                    if value is not None and 'f' not in flags:
                        put(series, year, geo, code, value, flags)


def weo_indicators(series, sources, reporters, read, projections=None):
    """Historical WEO fiscal ratios. When a projections dict is given, WEO projections
    (years after the latest actual year) are collected there separately as
    {code: {year: {geo: [value]}}} and never mixed into the observed series."""
    query = ('https://api.imf.org/external/sdmx/2.1/data/IMF.RES,WEO,/' + '+'.join(sorted(reporters)) + '.'
             + '+'.join(WEO) + '.A?startPeriod=' + str(START_YEAR))
    data = read('ukazatele-WEO.csv', query, accept='application/vnd.sdmx.data+csv;version=2.0.0')
    descriptions, releases = {}, set()
    for row in csv.DictReader(io.StringIO(data.decode('utf-8-sig'))):
        if not row['OBS_VALUE']:
            continue
        iso, key, year = row['COUNTRY'], row['INDICATOR'], row['TIME_PERIOD']
        if (iso not in reporters or key not in WEO or row['SECTOR'] != 'S13' or row['UNIT'] != 'PT'
                or row['FREQUENCY'] != 'A' or not re.fullmatch(r'\d{4}', year) or int(year) < START_YEAR):
            raise ValueError(f'Unexpected WEO fiscal indicator {iso}/{key}/{year}')
        cutoff = actual_limit(row['LATEST_ACTUAL_ANNUAL_DATA'].strip(), iso)
        if cutoff is not None and int(year) > cutoff and projections is not None:
            cells = projections.setdefault(WEO[key], {}).setdefault(year, {})
            if reporters[iso] in cells:
                raise ValueError(f'Duplicate WEO projection {iso}/{key}/{year}')
            cells[reporters[iso]] = [float(row['OBS_VALUE'])]
        if cutoff is None or int(year) > cutoff:
            continue
        geo, code = reporters[iso], WEO[key]
        period = reporting_period(iso, row['START_END_MONTHS_OF_REPORTING_YEAR'])
        scope = government_scope(row)
        if iso == 'ZAF' and code == 'dluh-hdp':
            scope = 'pouze ústřední vláda podle metodické poznámky MMF'
        if iso == 'THA' and code == 'dluh-hdp':
            scope = 'ústřední vláda, dluh nefinančních veřejných podniků a zaručený dluh finančních veřejných podniků'
        detail = {'period':period, 'scope':scope, 'lastHistorical':cutoff}
        entries = descriptions.setdefault(geo, {})
        if entries.setdefault(code, detail) != detail:
            raise ValueError(f'Inconsistent WEO metadata for {geo}/{code}')
        estimated = iso in ('IND', 'PHL') or row['HISTORICAL_DATA_SOURCE'].strip() == 'IMF Staff Estimates'
        put(series, year, geo, code, float(row['OBS_VALUE']), 'e' if estimated else '')
        releases.add(row['PUBLICATION_DATE'][:10])
    if not {geo for iso,geo in reporters.items() if iso not in NO_HISTORY} <= descriptions.keys() or len(releases) != 1:
        raise ValueError('Missing WEO reporters or inconsistent release')
    sources['WEO_GDP'] = {'provider':'MMF', 'shortName':'World Economic Outlook', 'url':WEO_SITE,
                          'metadata':FAQ, 'query':query, 'updated':releases.pop()}
    return descriptions


def wdi_pages(topic, query, read, attempts=3):
    # The World Bank publishes a new WDI release gradually. If the release changes between
    # pages of one download, start again from the first page so all rows come from one release.
    for attempt in range(attempts):
        rows = []
        number = 1
        release = None
        while True:
            page, batch = json.loads(read(f'ukazatele-WDI-{topic}-{number}.json', query + '&page=' + str(number)))
            if int(page['page']) != number or not isinstance(batch, list):
                raise ValueError(f'Unexpected WDI page {number} for {topic}: {page}')
            page_release = (page.get('lastupdated'), int(page['total']), int(page['pages']))
            if release is not None and release != page_release:
                print(f'::warning::WDI {topic}: release changed during download '
                      f'({release} -> {page_release}), attempt {attempt + 1}', flush=True)
                break
            release = page_release
            rows.extend(batch)
            if number >= int(page['pages']):
                return page, rows
            number += 1
        time.sleep(30)
    raise ValueError(f'WDI release for {topic} kept changing during download')


def wdi_indicators(series, sources, countries, population_rows, read):
    # WDI includes demographic and ILO estimates. Use completed calendar years.
    last = datetime.now(timezone.utc).year - 1
    names = {('GR' if c['code'] == 'EL' else c['code']):c['code'] for c in countries}
    for topic in ('ekonomika','demografie','zdravi'):
        metrics = {row[3]:row[0] for row in CATALOG[topic] if row[3] not in WEO_MACRO and '.' in row[3]}
        requested = [key for key in metrics if key != 'SP.POP.TOTL']
        query = ('https://api.worldbank.org/v2/country/all/indicator/' + ';'.join(requested) +
                 '?' + urlencode({'source':2,'date':f'{START_YEAR}:{last}','format':'json','per_page':18000}))
        page, rows = wdi_pages(topic, query, read)
        if len(rows) != int(page['total']):
            raise ValueError(f'Incomplete WDI response for {topic}')
        rows = [r for r in rows if r['country']['id'] in names]
        cells = {(r['country']['id'], r['indicator']['id'], r['date']) for r in rows}
        periods = {r['date'] for r in rows}
        if (not periods or len(cells) != len(rows) or len(cells) != len(names) * len(requested) * len(periods)
                or {r['indicator']['id'] for r in rows} != set(requested)):
            raise ValueError(f'Incomplete WDI response for {topic}')
        if 'SP.POP.TOTL' in metrics:
            rows.extend(r for r in population_rows if r['country']['id'] in names and START_YEAR <= int(r['date']) <= last)
        for row in rows:
            key, geo, year = row['indicator']['id'], row['country']['id'], row['date']
            if key not in metrics or geo not in names or not re.fullmatch(r'\d{4}', year) or not START_YEAR <= int(year) <= last:
                raise ValueError(f'Unexpected WDI cell {key}/{geo}/{year}')
            if row['value'] is None or row.get('obs_status') == 'F':
                continue
            code = metrics[key]
            flags = (row.get('obs_status') or '').lower()
            if key == 'SL.UEM.TOTL.ZS':
                flags = ''.join(sorted(set(flags + 'e')))
            put(series, year, names[geo], code, row['value'] / DIVISORS.get(code, 1), flags)
        for key in metrics:
            sources[key] = {'provider':'Světová banka','shortName':'WDI','url':'https://data.worldbank.org/indicator/' + key,
                'updated':page.get('lastupdated'), 'query':'https://api.worldbank.org/v2/country/all/indicator/' +
                key + '?' + urlencode({'source':2,'date':f'{START_YEAR}:{last}','format':'json'}),
                'metadata':'https://databank.worldbank.org/metadataglossary/world-development-indicators/series/' + key}
            if key == 'NY.GDP.PCAP.PP.KD':
                labels = {row['indicator']['value'] for row in rows if row['indicator']['id'] == key}
                match = re.search(r'constant (\d{4}) international', next(iter(labels))) if len(labels) == 1 else None
                if not match:
                    raise ValueError(f'Cannot identify the WDI purchasing-power price base in {labels}')
                sources[key]['priceBase'] = match[1]


def interest_burden(series, meta, data):
    for year, states in data.items():
        for country in meta['countries']:
            geo = country['code']
            sources = {**meta['sourceProfiles'].get(country.get('profile'), {}), **country.get('sourceOverrides', {})}
            receipt = states[geo].get(sources.get('prijmy','gov_10a_main'), {}).get('TR')
            expenses = states[geo].get(sources.get('vydaje','gov_10a_main'), {})
            if country.get('profile') == 'gfs':
                basis = country['accountingBasis'].get(year, {})
                if not basis.get('G24_T') or basis['G24_T'] != basis.get('TR'):
                    continue
                interest = expenses.get('G24_T')
            else:
                interest = expenses.get('D41PAY')
            if interest and interest[1] is not None and receipt and receipt[1] is not None and receipt[1] > 0:
                flags = ''.join(sorted({f for obs in (interest, receipt) for f in (obs[3] if len(obs) > 3 else '')}))
                if 'f' not in flags:
                    put(series, year, geo, 'uroky-prijmy', 100 * interest[1] / receipt[1], flags)


def tax_burden(series, meta, data):
    """Daňová kvóta: daně a čisté sociální příspěvky / celkové příjmy × příjmy v % HDP.
    Stejný výpočet jako volba Procento HDP u daní na stránce. Jen státy s tabulkou daní (Eurostat, OECD)."""
    for year, states in data.items():
        for country in meta['countries']:
            geo = country['code']
            if country.get('profile') not in (None, 'oecd'):
                continue
            profile = meta['sourceProfiles'].get(country.get('profile'), {})
            taxes = states.get(geo, {}).get(profile.get('dane', 'gov_10a_taxag'), {}).get(TAX_TOTAL)
            receipt = states.get(geo, {}).get(profile.get('prijmy', 'gov_10a_main'), {}).get('TR')
            level = series.get(year, {}).get(geo, {}).get('prijmy-hdp')
            if not (taxes and taxes[1] is not None and receipt and receipt[1] is not None and receipt[1] > 0 and level):
                continue
            flags = {f for obs in (taxes, receipt) for f in (obs[3] if len(obs) > 3 else '')} | set(level[1] if len(level) > 1 else '')
            if 'f' not in flags and 0 < taxes[1] <= receipt[1]:
                put(series, year, geo, 'danova-kvota', round(level[0] * taxes[1] / receipt[1], 1), ''.join(sorted(flags)))


def add_indicators(meta, data, read, reporters, population_rows):
    series, sources = {}, {}
    eu = {c['code'] for c in meta['countries'] if c['eu']}
    if set(reporters.values()) != {c['code'] for c in meta['countries'] if not c['eu']}:
        raise ValueError('Country mappings disagree for WEO indicators')
    eurostat_indicators(series, sources, eu, read)
    periods = weo_indicators(series, sources, reporters, read)
    wdi_indicators(series, sources, meta['countries'], population_rows, read)
    countries = country_codes(meta['countries'], population_rows)
    last_year = datetime.now(timezone.utc).year - 1
    for observations in (weo_macro(sources, periods, countries, MACRO, read),
                         living_conditions(sources, countries, read, last_year),
                         labour_surveys(sources, countries, read, last_year),
                         population_pyramids(sources, countries, read),
                         wdi_files(sources, countries, read, last_year),
                         human_development(sources, countries, read, last_year),
                         demographic_indicators(sources, countries, read)):
        for cell in observations:
            put(series, *cell)
    interest_burden(series, meta, data)
    tax_burden(series, meta, data)
    # Mzdy, ceny bydlení a důchody: v katalogu jen tehdy, když je zdroj opravdu vrátil (viz cekajici.py).
    pending, enabled = pending_indicators(sources, {c['code'] for c in meta['countries']}, read)
    for cell in pending:
        put(series, *cell)
    items = []
    for topic, rows in CATALOG.items():
        for code, name, unit, source, definition, detail in rows + enabled.get(topic, []):
            years = sorted(year for year, countries in series.items() if any(code in cells for cells in countries.values()))
            if not years:
                raise ValueError(f'No observations for {topic}/{code}')
            items.append(dict(topic=topic, code=code, name=name, unit=unit, sourceCode=source, years=years,
                              definition=definition.format_map(sources.get(source, {})), detail=detail))
            if code in UNIT_NOTES:
                items[-1]['unitNote'] = UNIT_NOTES[code]
    annotate(items, series)
    meta['indicators'] = {'topics':TOPICS, 'items':items, 'sources':sources, 'weo':periods}
    return series
