"""Human development indices of the United Nations Development Programme (UNDP), Human Development Report."""

import csv
import io
import re

from eurostat import START_YEAR
from ukazatele_svet import CATALOG
from zaloha import RangeCheck


SITE = 'https://hdr.undp.org/data-center'
DOWNLOADS = 'https://hdr.undp.org/data-center/documentation-and-downloads'
FILE = re.compile(r'https://hdr\.undp\.org/sites/default/files/(\d{4})_HDR/HDR(\d{2})_Composite_indices_complete_time_series\.csv')
# Column prefix: plausible value range.
SERIES = {'hdi':(0, 1), 'ihdi':(0, 1), 'gii':(0, 1), 'eys':(0, 30), 'mys':(0, 20)}


def latest_file(page):
    """Newest composite-indices time series linked from the download page."""
    found = {(int(m[1]), m[0]) for m in FILE.finditer(page) if int(m[1]) % 100 == int(m[2])}
    if not found:
        raise ValueError('UNDP download page lists no composite indices time series')
    return max(found)


def human_development(sources, countries, read, last_year):
    """Yield (year, country, indicator, value, flags) for the HDR_* rows of the catalogue."""
    edition, url = latest_file(read('HDR-stahovani.html', DOWNLOADS).decode('utf-8', 'replace'))
    raw = read(f'HDR{edition}-indexy.csv', url)
    try:
        text = raw.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw.decode('latin-1')
    table = csv.DictReader(io.StringIO(text))
    columns = {}
    for name in table.fieldnames:
        match = re.fullmatch(r'([a-z]+)_(\d{4})', name)
        if match and match[1] in SERIES and START_YEAR <= int(match[2]) <= last_year:
            columns.setdefault(match[1], []).append((match[2], name))
    if columns.keys() != SERIES.keys():
        raise ValueError(f'UNDP {edition}: missing series {SERIES.keys() - columns.keys()}')
    codes = {key[4:]:code for rows in CATALOG.values() for code, _, _, key, _, _ in rows if key.startswith('HDR_')}
    if codes.keys() != SERIES.keys():
        raise ValueError('UNDP catalogue and expected series disagree')
    checks = {key:RangeCheck(f'UNDP {edition} {key}', *SERIES[key]) for key in columns}
    seen = set()
    for row in table:
        iso = row['iso3']
        if iso not in countries:
            continue
        if iso in seen:
            raise ValueError(f'UNDP {edition}: duplicate country {iso}')
        seen.add(iso)
        for key, cells in columns.items():
            for year, column in cells:
                if row[column] == '':
                    continue
                value = float(row[column])
                if checks[key].accepts(value, f'{iso}/{year}'):
                    yield year, countries[iso], codes[key], value, ''
    # A few territories (for example Kosovo or Taiwan) are not part of the report.
    if len(seen) < 0.9 * len(countries):
        raise ValueError(f'UNDP {edition}: only {len(seen)} of {len(countries)} countries')
    for check in checks.values():
        check.close()
    for key in SERIES:
        sources['HDR_' + key] = {'provider':'OSN (UNDP)', 'shortName':f'Zpráva o lidském rozvoji {edition}',
                                 'url':SITE, 'metadata':DOWNLOADS, 'query':url, 'edition':edition}
