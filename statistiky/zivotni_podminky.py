"""Published WDI indicator files and national labour force surveys from ILOSTAT."""

import csv
import gzip
import io
import zipfile
from datetime import date, datetime

from eurostat import START_YEAR
from ukazatele_katalog import CATALOG


ILO_TOC = 'https://rplumber.ilo.org/metadata/toc/indicator/?lang=en'
ILO_METHODS = {
    'EMP_DWAP_SEX_AGE_RT': 'https://ilostat.ilo.org/databases/lfs/description/',
    'SDG_0852_SEX_AGE_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-08-05-02.pdf',
    'SDG_0861_SEX_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-08-06-01.pdf',
}
ILO_FILTERS = {
    'EMP_DWAP_SEX_AGE_RT': {
        ('SEX_T', 'AGE_YTHADULT_YGE15'): 'zamestnanost',
        ('SEX_F', 'AGE_YTHADULT_YGE15'): 'zamestnanost-zen',
        ('SEX_M', 'AGE_YTHADULT_YGE15'): 'zamestnanost-muzu',
        ('SEX_T', 'AGE_YTHADULT_Y15-24'): 'zamestnanost-mladych',
    },
    'SDG_0852_SEX_AGE_RT': {('SEX_T', 'AGE_YTHADULT_Y15-24'): 'nezamestnanost-mladych'},
    'SDG_0861_SEX_RT': {('SEX_T', ''): 'neet'},
}


def csv_text(stream):
    return io.TextIOWrapper(stream, encoding='utf-8-sig', newline='')


def csv_records(blob):
    stream = io.BytesIO(blob)
    if blob.startswith(b'\x1f\x8b'):
        stream = gzip.GzipFile(fileobj=stream)
    with csv_text(stream) as text:
        yield from csv.DictReader(text)


def country_codes(countries, population):
    codes = {c['code'] for c in countries}
    pairs = {(r['countryiso3code'], 'EL' if r['country']['id'] == 'GR' else r['country']['id']) for r in population}
    pairs = {(iso, geo) for iso, geo in pairs if geo in codes}
    if ({geo for _, geo in pairs} != codes or len(dict(pairs)) != len(pairs) or len(pairs) != len(codes)
            or any(len(iso) != 3 for iso, _ in pairs)):
        raise ValueError('Country mappings disagree for international indicators')
    return dict(pairs)


def percentage(raw):
    value = float(raw)
    if not 0 <= value <= 100:
        raise ValueError(f'Percentage outside the interval 0–100: {raw}')
    return value


def living_conditions(sources, countries, read, last_year):
    for code, _, _, key, _, _ in CATALOG['podminky']:
        url = f'https://api.worldbank.org/v2/en/indicator/{key}?downloadformat=csv'
        with zipfile.ZipFile(io.BytesIO(read(f'WDI-{key}.zip', url))) as archive:
            path, = [name for name in archive.namelist() if name.startswith(f'API_{key}_DS2_') and name.endswith('.csv')]
            with csv_text(archive.open(path)) as csv_file:
                lines = csv.reader(csv_file)
                if next(lines)[:2] != ['Data Source', 'World Development Indicators']:
                    raise ValueError(f'{key}: expected WDI export')
                next(lines)
                label, updated, *_ = next(lines)
                if label != 'Last Updated Date':
                    raise ValueError(f'{key}: missing release date')
                next(lines)
                rows = csv.DictReader(csv_file)
                years = [y for y in rows.fieldnames if y.isdecimal() and START_YEAR <= int(y) <= last_year]
                seen = set()
                for row in rows:
                    iso = row['Country Code']
                    if iso not in countries:
                        continue
                    if (iso in seen or row['Indicator Code'] != key or '(% of population)' not in row['Indicator Name']):
                        raise ValueError(f'{key}: unexpected WDI series for {iso}')
                    seen.add(iso)
                    for year in years:
                        if row[year] != '':
                            yield year, countries[iso], code, percentage(row[year]), ''
                if not years or seen != countries.keys():
                    raise ValueError(f'{key}: incomplete WDI country table')
        sources[key] = {'provider':'Světová banka', 'shortName':'WDI', 'updated':date.fromisoformat(updated).isoformat(),
                        'url':'https://data.worldbank.org/indicator/' + key, 'query':url,
                        'metadata':'https://databank.worldbank.org/metadataglossary/world-development-indicators/series/' + key}


def labour_surveys(sources, countries, read, last_year):
    toc = {row['id']:row for row in csv_records(read('ILOSTAT-katalog.csv', ILO_TOC))}
    for key, selections in ILO_FILTERS.items():
        table = key + '_A'
        info = toc[table]
        if (info['indicator'] != key or info['freq'] != 'A' or info['unit_measure'] != 'PT'
                or info['unit_mult'] != '0' or info['database'] not in ('LFS', 'ILOSDG')):
            raise ValueError(f'{table}: unexpected ILOSTAT definition')
        url = 'https://rplumber.ilo.org/data/indicator/?id=' + table
        count = 0
        for row in csv_records(read(table + '.csv.gz', url)):
            count += 1
            if row['indicator'] != key:
                raise ValueError(f'{table}: unexpected indicator')
            geo = countries.get(row['ref_area'])
            year = row['time']
            code = selections.get((row['sex'], row.get('classif1', '')))
            # BA refers to labour force surveys. Restrict to the specified population and age definition.
            if (not geo or not code or not START_YEAR <= int(year) <= last_year or not row['source'].startswith('BA:')
                    or row.get('note_classif') or row.get('note_indicator') or row['obs_value'] == ''):
                continue
            status = row.get('obs_status', '')
            if status not in ('', 'A', 'B', 'U', 'E', 'P'):
                raise ValueError(f'{table}: unknown survey status {status}')
            yield year, geo, code, percentage(row['obs_value']), '' if status == 'A' else status.lower()
        if count != int(info['n.records']):
            raise ValueError(f'{table}: incomplete ILOSTAT download ({count} rows)')
        sources[key] = {'provider':'Mezinárodní organizace práce', 'shortName':'ILOSTAT', 'query':url,
                        'url':f'https://rshiny.ilo.org/dataexplorer4/?lang=en&id={table}',
                        'metadata':ILO_METHODS[key],
                        'updated':datetime.strptime(info['last.update'], '%d/%m/%Y %H:%M:%S').date().isoformat()}
