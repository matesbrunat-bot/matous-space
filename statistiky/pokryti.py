"""Population coverage of the finance catalogue using the same WDI year for every country."""

import json
from datetime import datetime, timezone
from urllib.parse import urlencode

from eurostat import START_YEAR

SERIES = 'SP.POP.TOTL'
URL = 'https://data.worldbank.org/indicator/' + SERIES


def add_population(meta, data, read):
    countries = meta['countries']
    keys = {'GR' if c['code'] == 'EL' else c['code']:c for c in countries}
    last = datetime.now(timezone.utc).year - 1
    query = ('https://api.worldbank.org/v2/country/all/indicator/' + SERIES + '?' +
             urlencode({'source':2, 'date':f'{START_YEAR}:{last}', 'format':'json', 'per_page':10000}))
    page, rows = json.loads(read('SP.POP.TOTL.json', query))
    if int(page['pages']) != 1 or len(rows) != int(page['total']):
        raise ValueError('Incomplete World Bank population response')
    rows = [r for r in rows if r['country']['id'] in keys or r['countryiso3code'] == 'WLD']
    if {r['country']['id'] for r in rows} != {*keys, '1W'}:
        raise ValueError('Missing country in World Bank population response')
    populations = {}
    for row in rows:
        year, geo, value = row['date'], row['country']['id'], row['value']
        if int(year) < START_YEAR or value is None:
            continue
        values = populations.setdefault(year, {})
        if (row['indicator']['id'] != SERIES or (geo not in keys and geo != '1W')
                or not isinstance(value, int) or value <= 0 or geo in values):
            raise ValueError(f'Unexpected population {geo}/{year}/{value}')
        values[geo] = value
    result = {}
    for year, values in sorted(populations.items()):
        if '1W' not in values or not keys.keys() <= values.keys():
            continue
        reporting = []
        for geo, country in keys.items():
            record = data.get(year, {}).get(country['code'], {})
            sources = {**meta['sourceProfiles'].get(country.get('profile'), {}), **country.get('sourceOverrides', {})}
            totals = [(sources.get('prijmy','gov_10a_main'),'TR'), (sources.get('vydaje','gov_10a_main'),'TE'),
                      (country['balanceSource'],'B9')]
            if all((record.get(src, {}).get(item) or [None,None])[1] is not None for src,item in totals):
                reporting.append(geo)
        included = sum(values[c] for c in keys)
        if included > values['1W']:
            raise ValueError(f'Population coverage exceeds world total in {year}')
        result[year] = {'world':values['1W'], 'catalogue':included, 'reporting':sum(values[c] for c in reporting),
                        'reporters':len(reporting)}
    if not result:
        raise ValueError('No common population reference year')
    meta['populationCoverage'] = {'url':URL, 'query':query, 'years':result}
    return rows
