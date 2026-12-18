"""Published WDI indicator files and national labour force surveys from ILOSTAT."""

import csv
import gzip
import io
import zipfile
from datetime import date, datetime

from eurostat import START_YEAR
from ukazatele_katalog import CATALOG
from zaloha import RangeCheck


ILO_TOC = 'https://rplumber.ilo.org/metadata/toc/indicator/?lang=en'
ILO_METHODS = {
    'EMP_DWAP_SEX_AGE_RT': 'https://ilostat.ilo.org/databases/lfs/description/',
    'SDG_0852_SEX_AGE_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-08-05-02.pdf',
    'SDG_0861_SEX_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-08-06-01.pdf',
    'EAP_DWAP_SEX_AGE_RT': 'https://ilostat.ilo.org/databases/lfs/description/',
    'SDG_0831_SEX_ECO_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-08-03-01.pdf',
    'HOW_TEMP_SEX_NB': 'https://ilostat.ilo.org/methods/concepts-and-definitions/description-working-time-statistics/',
    'SDG_T552_NOC_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-05-05-02.pdf',
    'SDG_1041_NOC_RT': 'https://unstats.un.org/sdgs/metadata/files/Metadata-10-04-01.pdf',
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
    'EAP_DWAP_SEX_AGE_RT': {
        ('SEX_T', 'AGE_YTHADULT_YGE15'): 'aktivita',
        ('SEX_F', 'AGE_YTHADULT_YGE15'): 'aktivita-zen',
    },
    'SDG_0831_SEX_ECO_RT': {('SEX_T', 'ECO_SECTOR_TOTAL'): 'neformalni'},
    'HOW_TEMP_SEX_NB': {('SEX_T', ''): 'hodiny'},
    'SDG_T552_NOC_RT': {('', ''): 'manazerky'},
    'SDG_1041_NOC_RT': {('', ''): 'podil-prace'},
}
# Tables added in December 2026. The original three keep the strict defaults:
# labour force surveys (BA) in percent and no qualifying notes at all.
#   sources: accepted ILOSTAT source types (BB = household income and expenditure surveys
#            such as EU-SILC, XA = ILO modelled estimates, flagged as estimates);
#   notes: notes that only describe the standard definition and are therefore accepted;
#   breaks: a methodological revision is kept and marked as a break in series.
ILO_OPTIONS = {
    'EAP_DWAP_SEX_AGE_RT': {'breaks':True},
    'SDG_0831_SEX_ECO_RT': {'sources':('BA', 'BB'), 'breaks':True},
    'HOW_TEMP_SEX_NB': {'unit':'HR', 'notes':{'T11:142'}, 'breaks':True},  # T11:142 = main job currently held
    'SDG_T552_NOC_RT': {'breaks':True},
    'SDG_1041_NOC_RT': {'sources':('XA',)},
}
BREAK = 'I11:264'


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


def living_conditions(sources, countries, read, last_year):
    for code, _, _, key, _, _ in CATALOG['podminky']:
        yield from living_condition(sources, countries, read, last_year, code, key)


def living_condition(sources, countries, read, last_year, code, key):
    """Yield (year, country, indicator, value, flags) from the WDI export of one series in percent of population."""
    check = RangeCheck(f'WDI {key}', 0, 100)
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
                        value = float(row[year])
                        if check.accepts(value, f'{iso}/{year}'):
                            yield year, countries[iso], code, value, ''
            if not years or seen != countries.keys():
                raise ValueError(f'{key}: incomplete WDI country table')
    check.close()
    sources[key] = {'provider':'Světová banka', 'shortName':'WDI', 'updated':date.fromisoformat(updated).isoformat(),
                    'url':'https://data.worldbank.org/indicator/' + key, 'query':url,
                    'metadata':'https://databank.worldbank.org/metadataglossary/world-development-indicators/series/' + key}


def ilostat_catalogue(read):
    """ILOSTAT table of contents: table id -> definition, record count and release date."""
    return {row['id']:row for row in csv_records(read('ILOSTAT-katalog.csv', ILO_TOC))}


def labour_surveys(sources, countries, read, last_year):
    toc = ilostat_catalogue(read)
    for key, selections in ILO_FILTERS.items():
        yield from labour_survey(sources, countries, read, last_year, toc, key, selections)


def labour_survey(sources, countries, read, last_year, toc, key, selections):
    """Yield (year, country, indicator, value, flags) from one ILOSTAT table."""
    table = key + '_A'
    info = toc.get(table)
    if info is None:
        raise ValueError(f'{table}: missing from the ILOSTAT catalogue')
    options = ILO_OPTIONS.get(key, {})
    unit = options.get('unit', 'PT')
    allowed, accepted = options.get('sources', ('BA',)), options.get('notes', set())
    if (info['indicator'] != key or info['freq'] != 'A' or info['unit_measure'] != unit
            or info['unit_mult'] != '0' or info['database'] not in ('LFS', 'ILOSDG', 'COND')):
        raise ValueError(f'{table}: unexpected ILOSTAT definition')
    # Percentages lie within 0–100, usual weekly hours strictly between 0 and 100.
    check = RangeCheck(f'ILOSTAT {table}', 0, 100, inclusive=unit != 'HR')
    url = 'https://rplumber.ilo.org/data/indicator/?id=' + table
    count = 0
    for row in csv_records(read(table + '.csv.gz', url)):
        count += 1
        if row['indicator'] != key:
            raise ValueError(f'{table}: unexpected indicator')
        geo = countries.get(row['ref_area'])
        year = row['time']
        code = selections.get((row.get('sex', ''), row.get('classif1', '')))
        notes = {n for field in ('note_classif', 'note_indicator') for n in row.get(field, '').split('_') if n}
        breaks = options.get('breaks') and BREAK in notes
        # BA refers to labour force surveys. Restrict to the specified population and age definition.
        if (not geo or not code or not START_YEAR <= int(year) <= last_year
                or row['source'].partition(':')[0] not in allowed
                or notes - accepted - ({BREAK} if breaks else set()) or row['obs_value'] == ''):
            continue
        status = row.get('obs_status', '')
        if status == 'M':
            continue  # Model-based extrapolation beyond the observed data, comparable to a projection.
        if status not in ('', 'A', 'B', 'U', 'E', 'P', 'I', 'R'):
            raise ValueError(f'{table}: unknown survey status {status}')
        # A = adjusted, R = real value. I = ILO imputation, shown as an estimate.
        flags = set({'A':'', 'R':'', 'I':'e'}.get(status, status.lower()))
        if breaks:
            flags.add('b')
        if row['source'].startswith('XA:'):
            flags.add('e')
        value = float(row['obs_value'])
        if check.accepts(value, f'{row["ref_area"]}/{year}/{code}'):
            yield year, geo, code, value, ''.join(sorted(flags))
    if count != int(info['n.records']):
        raise ValueError(f'{table}: incomplete ILOSTAT download ({count} rows)')
    check.close()
    sources[key] = {'provider':'Mezinárodní organizace práce', 'shortName':'ILOSTAT', 'query':url,
                    'url':f'https://rshiny.ilo.org/dataexplorer4/?lang=en&id={table}',
                    'metadata':ILO_METHODS[key],
                    'updated':datetime.strptime(info['last.update'], '%d/%m/%Y %H:%M:%S').date().isoformat()}
