"""Additional historical WEO series for every tracked country: external balance, savings and fiscal stance."""

import csv
import io
import re

from eurostat import START_YEAR
from weo import FAQ, FISCAL, URL, actual_limit, government_scope, reporting_period

API = 'https://api.imf.org/external/sdmx/2.1/data/IMF.RES,WEO,/'
# WEO code: (unit code, general government series).
SERIES = {
    'GGXONLB_NGDP': ('PT', True), 'GGXWDN_NGDP': ('PT', True), 'GGSB_NPGDP': ('PT', True),
    'NGDPDPC': ('USD', False), 'BCA_NGDPD': ('PT', False), 'NGSD_NGDP': ('PT', False),
}


def query(countries):
    return API + '+'.join(sorted(countries)) + '.' + '+'.join(SERIES) + '.A?startPeriod=' + str(START_YEAR)


def last_actual(text, iso):
    """Last historical WEO year. Unknown fiscal-year labels keep only the earlier calendar year."""
    if not text or text == '0':
        return None
    if iso in FISCAL or iso == 'ZAF' or re.fullmatch(r'\d{4}', text):
        return actual_limit(text, iso)
    match = re.fullmatch(r'FY\s*(\d{4})/(\d{2}|\d{4})', text)
    if not match:
        raise ValueError(f'{iso}: unrecognised WEO actual-data cutoff {text!r}')
    return int(match[1])


def period_kind(iso, months, cutoff_text):
    if months == 'January/December':
        return 'calendar'  # Some fiscal-year reporters publish national accounts by calendar year.
    if months:
        return reporting_period(iso, months)
    # Balance-of-payments rows carry no months. A fiscal cutoff label shows the WEO fiscal convention.
    if cutoff_text.startswith('FY') and iso in FISCAL:
        return FISCAL[iso][2]
    return 'calendar'


def weo_macro(sources, periods, countries, codes, read, projections=None):
    """Yield (year, geo, code, value, flags). countries maps ISO3 to site codes, codes maps WEO series to catalogue codes.
    A projections dict, when given, collects WEO projections separately as {code: {year: {geo: [value]}}}."""
    url = query(countries)
    raw = read('ukazatele-WEO-makro.csv', url, accept='application/vnd.sdmx.data+csv;version=2.0.0')
    releases, seen = set(), set()
    for row in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
        if not row['OBS_VALUE']:
            continue
        iso, key, year = row['COUNTRY'], row['INDICATOR'], row['TIME_PERIOD']
        unit, fiscal = SERIES.get(key, (None, False))
        if (iso not in countries or key not in codes or row['UNIT'] != unit or row['FREQUENCY'] != 'A'
                or row['SECTOR'] != ('S13' if fiscal else '') or row['SCALE'] not in ('', '0')
                or not re.fullmatch(r'\d{4}', year) or int(year) < START_YEAR):
            raise ValueError(f'Unexpected WEO series {iso}/{key}/{year}')
        text = row['LATEST_ACTUAL_ANNUAL_DATA'].strip()
        cutoff = last_actual(text, iso)
        if cutoff is not None and int(year) > cutoff and projections is not None:
            cells = projections.setdefault(codes[key], {}).setdefault(year, {})
            if countries[iso] in cells:
                raise ValueError(f'Duplicate WEO projection {iso}/{key}/{year}')
            cells[countries[iso]] = [float(row['OBS_VALUE'])]
        if cutoff is None or int(year) > cutoff:
            continue  # WEO projections are not published as observations.
        geo, code = countries[iso], codes[key]
        if (geo, code, year) in seen:
            raise ValueError(f'Duplicate WEO observation {iso}/{key}/{year}')
        seen.add((geo, code, year))
        kind = period_kind(iso, row['START_END_MONTHS_OF_REPORTING_YEAR'], text)
        detail = {'period': kind, 'lastHistorical': cutoff}
        if fiscal:
            detail['scope'] = government_scope(row)
        if kind != 'calendar' or fiscal:
            if periods.setdefault(geo, {}).setdefault(code, detail) != detail:
                raise ValueError(f'Inconsistent WEO metadata for {geo}/{code}')
        estimated = row['HISTORICAL_DATA_SOURCE'].strip() == 'IMF Staff Estimates'
        releases.add(row['PUBLICATION_DATE'][:10])
        yield year, geo, code, float(row['OBS_VALUE']), 'e' if estimated else ''
    if len(releases) != 1 or {code for _, code, _ in seen} != set(codes.values()):
        raise ValueError('Missing WEO macro series or inconsistent release')
    for key in codes:
        sources[key] = {'provider': 'MMF', 'shortName': 'World Economic Outlook', 'url': URL,
                        'metadata': FAQ, 'query': url, 'updated': next(iter(releases))}
