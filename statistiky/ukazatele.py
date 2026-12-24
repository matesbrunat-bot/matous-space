"""Observed country indicators for the same atomic snapshot as the budget book."""

import copy
import csv
import io
import json
import math
import re
import time
from datetime import datetime, timezone
from urllib.parse import urlencode

from cekajici import pending_indicators
from eurostat import API, ISO3, START_YEAR, Cube
from polozky import TAX_TOTAL
from ukazatele_katalog import CATALOG, TOPICS, UNIT_NOTES
from ukazatele_presnost import annotate
from weo_makro import SERIES as WEO_MACRO, weo_macro
from weo import FAQ, NO_HISTORY, URL as WEO_SITE, actual_limit, government_scope, reporting_period
from svetova_banka import wdi_file, wdi_rows
from undp import human_development
from wpp import demographic_indicators, population_pyramids
from zaloha import Previous, RangeCheck, fallback, merge_series
from zivotni_podminky import ILO_FILTERS, country_codes, ilostat_catalogue, labour_survey, living_condition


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


WDI_TOPICS = ('ekonomika', 'demografie', 'zdravi', 'prace')
POPULATION = 'SP.POP.TOTL'


def wdi_metrics(topic, population=True):
    """WDI series of one topic read through the indicator API. The population row comes from pokryti.py."""
    metrics = {row[3]:row[0] for row in CATALOG[topic] if row[3] not in WEO_MACRO and '.' in row[3]}
    if not population:
        metrics.pop(POPULATION, None)
    return metrics


def wdi_indicators(series, sources, countries, population_rows, read):
    for topic in WDI_TOPICS:
        wdi_topic(series, sources, countries, population_rows, read, topic)


def wdi_topic(series, sources, countries, population_rows, read, topic):
    # WDI includes demographic and ILO estimates. Use completed calendar years.
    last = datetime.now(timezone.utc).year - 1
    names = {('GR' if c['code'] == 'EL' else c['code']):c['code'] for c in countries}
    metrics = wdi_metrics(topic, population_rows is not None)
    requested = [key for key in metrics if key != POPULATION]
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
    if POPULATION in metrics:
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
    cells = []  # Written only after the whole calculation succeeded.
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
                    cells.append((year, geo, 'uroky-prijmy', 100 * interest[1] / receipt[1], flags))
    for cell in cells:
        put(series, *cell)


def tax_burden(series, meta, data):
    """Daňová kvóta: daně a čisté sociální příspěvky / celkové příjmy × příjmy v % HDP.
    Stejný výpočet jako volba Procento HDP u daní na stránce. Jen státy s tabulkou daní (Eurostat, OECD).
    Kvóta mimo 5–60 % HDP je chyba dat: ojedinělá hodnota se vynechá, víc takových zastaví výpočet."""
    check = RangeCheck('danova-kvota', 5, 60, inclusive=False)
    cells = []  # Written only after the whole calculation succeeded.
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
                value = round(level[0] * taxes[1] / receipt[1], 1)
                if check.accepts(value, f'{geo}/{year}'):
                    cells.append((year, geo, 'danova-kvota', value, ''.join(sorted(flags))))
    check.close()
    for cell in cells:
        put(series, *cell)


def catalogue_codes(prefix):
    """Catalogue rows whose source series starts with the prefix: {code: source series}."""
    return {row[0]:row[3] for rows in CATALOG.values() for row in rows if row[3].startswith(prefix)}


def add_indicators(meta, data, read, reporters, population_rows, previous=None):
    """Each source is refreshed on its own. A source that fails keeps its series from the previous export."""
    previous = previous or Previous()
    series, sources, periods = {}, {}, {}
    known = {c['code'] for c in meta['countries']}
    eu = {c['code'] for c in meta['countries'] if c['eu']}
    reporters = {iso:geo for iso, geo in reporters.items() if geo in known}

    def refresh(name, fill, codes, keys, geos=None):
        staged, found = {}, {}
        try:
            fill(staged, found)
        except Exception as error:  # noqa: BLE001  One source must not stop the daily refresh.
            fallback(name, error)
            staged = previous.series(codes, known if geos is None else geos & known)
            found = previous.indicator_sources(keys)
            ok = False
        else:
            ok = True
        merge_series(series, staged)
        sources.update(found)
        return ok

    def observations(produce):
        def fill(staged, found):
            for cell in produce(found):
                put(staged, *cell)
        return fill

    refresh('Eurostat: dluh, saldo, příjmy a výdaje v % HDP', lambda s, f: eurostat_indicators(s, f, eu, read),
            [*EDP.values(), *ACCOUNTS.values()], ['gov_10dd_edpt1_GDP', 'gov_10a_main_GDP'], eu)
    if not refresh('MMF WEO: dluh, saldo, příjmy a výdaje v % HDP',
                   lambda s, f: periods.update(weo_indicators(s, f, reporters, read)),
                   WEO.values(), ['WEO_GDP'], set(reporters.values())):
        periods.update(previous.periods(WEO.values()))
    for topic in WDI_TOPICS:
        metrics = wdi_metrics(topic, population_rows is not None)
        refresh(f'Světová banka WDI: téma {topic}',
                lambda s, f, topic=topic: wdi_topic(s, f, meta['countries'], population_rows, read, topic),
                metrics.values(), metrics)
    if population_rows is None:
        # The population download failed and was reported: its indicator keeps the previous data.
        merge_series(series, previous.series([CATALOG['demografie'][1][0]], known))
        sources.update(previous.indicator_sources([POPULATION]))
        countries = None
    else:
        try:
            countries = country_codes(meta['countries'], population_rows)
        except Exception as error:  # noqa: BLE001
            fallback('Světová banka: kódy států z odpovědi o počtu obyvatel (použity kódy ISO z katalogu)', error)
            countries = None
    if countries is None:
        countries = {iso:geo for iso, geo in {**ISO3, **reporters}.items() if geo in known}
    last_year = datetime.now(timezone.utc).year - 1
    staged_periods = copy.deepcopy(periods)
    if refresh('MMF WEO: běžný účet, úspory, HDP na obyvatele v USD, primární a strukturální saldo, čistý dluh',
               observations(lambda f: weo_macro(f, staged_periods, countries, MACRO, read)), MACRO.values(), MACRO):
        periods.clear()
        periods.update(staged_periods)
    else:
        for geo, entries in previous.periods(MACRO.values()).items():
            periods.setdefault(geo, {}).update(entries)
    for code, _, _, key, _, _ in CATALOG['podminky']:
        refresh(f'Světová banka WDI: {key}',
                observations(lambda f, code=code, key=key: living_condition(f, countries, read, last_year, code, key)),
                [code], [key])
    try:
        toc = ilostat_catalogue(read)
    except Exception as error:  # noqa: BLE001
        fallback('ILOSTAT: katalog tabulek (všech osm tabulek trhu práce)', error)
        toc = None
    for key, selections in ILO_FILTERS.items():
        if toc is None:
            merge_series(series, previous.series(selections.values(), known))
            sources.update(previous.indicator_sources([key]))
            continue
        refresh(f'ILOSTAT: {key}',
                observations(lambda f, key=key, selections=selections:
                             labour_survey(f, countries, read, last_year, toc, key, selections)),
                selections.values(), [key])
    refresh('OSN WPP: věkové pyramidy', observations(lambda f: population_pyramids(f, countries, read)),
            [row[0] for row in CATALOG['vek']], ['WPP_AGE5'])
    for code, key in wdi_rows():
        refresh(f'Světová banka WDI: {key}',
                observations(lambda f, code=code, key=key: wdi_file(f, countries, read, last_year, code, key)),
                [code], [key])
    development = catalogue_codes('HDR_')
    refresh('UNDP: Zpráva o lidském rozvoji', observations(lambda f: human_development(f, countries, read, last_year)),
            development, development.values())
    demography = {code:key for code, key in catalogue_codes('WPP_').items() if key != 'WPP_AGE5'}
    refresh('OSN WPP: demografické ukazatele', observations(lambda f: demographic_indicators(f, countries, read)),
            demography, demography.values())
    for name, compute, code in (('Úroky v % příjmů (výpočet z rozpočtů)', interest_burden, 'uroky-prijmy'),
                                ('Daňová kvóta (výpočet z rozpočtů)', tax_burden, 'danova-kvota')):
        try:
            compute(series, meta, data)
        except Exception as error:  # noqa: BLE001  The calculation writes nothing until it has succeeded.
            fallback(name, error)
            merge_series(series, previous.series([code], known))
    # Mzdy, ceny bydlení a důchody: v katalogu jen tehdy, když je zdroj opravdu vrátil (viz cekajici.py).
    pending, enabled = pending_indicators(sources, known, read, previous)
    for cell in pending:
        put(series, *cell)
    items = []
    for topic, rows in CATALOG.items():
        for code, name, unit, source, definition, detail in rows + enabled.get(topic, []):
            years = sorted(year for year, countries in series.items() if any(code in cells for cells in countries.values()))
            try:
                if not years:
                    raise ValueError(f'No observations for {topic}/{code}')
                text = definition.format_map(sources.get(source, {}))
            except Exception as error:  # noqa: BLE001  A missing series leaves out only its own row.
                fallback(f'Ukazatel {code} vynechán z katalogu', error)
                continue
            items.append(dict(topic=topic, code=code, name=name, unit=unit, sourceCode=source, years=years,
                              definition=text, detail=detail))
            if code in UNIT_NOTES:
                items[-1]['unitNote'] = UNIT_NOTES[code]
    annotate(items, series)
    meta['indicators'] = {'topics':TOPICS, 'items':items, 'sources':sources, 'weo':periods}
    return series
