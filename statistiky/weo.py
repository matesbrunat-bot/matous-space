"""Historical fiscal totals from the IMF's latest World Economic Outlook release."""

import csv
import io
import math
import re

from eurostat import START_YEAR

COUNTRIES = {
    'IND':('IN', 'Indie', 'INR'), 'PAK':('PK', 'Pákistán', 'PKR'),
    'VNM':('VN', 'Vietnam', 'VND'), 'MYS':('MY', 'Malajsie', 'MYR'),
}
SOURCE = 'WEO'
URL = 'https://data.imf.org/en/datasets/IMF.RES:WEO'
FAQ = 'https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions'
ITEMS = {'GGR':'TR', 'GGX':'TE', 'GGXCNL':'B9', 'NGDP_FY':'GDP_FY'}
QUERY = ('https://api.imf.org/external/sdmx/2.1/data/IMF.RES,WEO,/' + '+'.join(COUNTRIES)
         + '.' + '+'.join(ITEMS) + '.A?startPeriod=' + str(START_YEAR))
# WEO assigns India's April–March FY to its starting year and Pakistan's July–June FY to its ending year.
FISCAL = {'IND':('April/March', 0), 'PAK':('July/June', 1)}
SCOPE_NAMES = {'Central Government':'ústřední vláda', 'State Government':'regionální vlády',
               'Local Government':'místní vlády', 'Social Security Funds':'fondy sociálního zabezpečení'}
CURRENCY_NAMES = {'INR':'Indian rupee', 'PKR':'Pakistan rupee', 'VND':'Vietnamese dong', 'MYR':'Malaysian ringgit'}


def actual_limit(text, iso):
    if not text or text == '0':
        return None  # The source provides no historical cutoff.
    if re.fullmatch(r'\d{4}', text):
        return int(text)
    match = re.fullmatch(r'FY\s*(\d{4})/(\d{2}|\d{4})', text)
    # Thailand labels October–September by its ending year. South Africa
    # calendarises its April–March accounts; the last complete calendar year is the starting year.
    offsets = {**{k:v[1] for k,v in FISCAL.items()}, 'THA':1, 'ZAF':0}
    if match and iso in offsets:
        start = int(match[1])
        if match[2] in (str(start + 1), str(start + 1)[-2:]):
            return start + offsets[iso]
    raise ValueError(f'{iso}: unrecognised WEO actual-data cutoff {text!r}')


def add_weo(meta, data, read, rates, observation):
    meta['sourceProfiles']['weo'] = dict.fromkeys(('prijmy','vydaje','bilance'), SOURCE)
    countries = {iso:{'code':geo, 'name':name, 'currency':currency, 'profile':'weo',
                      'balanceSource':SOURCE, 'eu':False} for iso,(geo,name,currency) in COUNTRIES.items()}
    meta['countries'].extend(countries.values())
    raw = read('WEO.csv', QUERY, accept='application/vnd.sdmx.data+csv;version=2.0.0')
    releases = set()
    for row in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
        if not row['OBS_VALUE']:
            continue
        iso, indicator, year = row['COUNTRY'], row['INDICATOR'], row['TIME_PERIOD']
        if (iso not in countries or indicator not in ITEMS or not re.fullmatch(r'\d{4}', year)
                or int(year) < START_YEAR or row['FREQUENCY'] != 'A' or row['UNIT'] != 'XDC'
                or (indicator != 'NGDP_FY' and row['SECTOR'] != 'S13')):
            raise ValueError(f'Unexpected WEO series {iso}/{indicator}/{year}')
        cutoff = actual_limit(row['LATEST_ACTUAL_ANNUAL_DATA'].strip(), iso)
        if cutoff is None or int(year) > cutoff:
            continue
        country = countries[iso]
        if row['PRIMARY_DOMESTIC_CURRENCY'] != CURRENCY_NAMES[country['currency']]:
            raise ValueError(f'{iso}: unexpected WEO currency')
        months = row['START_END_MONTHS_OF_REPORTING_YEAR']
        if months != FISCAL.get(iso, ('January/December', 0))[0]:
            raise ValueError(f'{iso}: review WEO reporting period {months}')
        if indicator != 'NGDP_FY':
            composition = [s.strip() for s in row['FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION'].split(';')]
            if ('Central Government' not in composition or not {'State Government','Local Government'}.intersection(composition)
                    or not set(composition) <= SCOPE_NAMES.keys()):
                raise ValueError(f'{iso}: review WEO government coverage {composition}')
            scope = ', '.join(SCOPE_NAMES[s] for s in composition)
            if country.setdefault('scope', scope) != scope:
                raise ValueError(f'{iso}: incompatible coverage in WEO fiscal totals')
            if iso in FISCAL:
                country['fiscalPeriod'] = 'april' if iso == 'IND' else 'july'
        cells = data.setdefault(year, {}).setdefault(country['code'], {}).setdefault(SOURCE, {})
        code = ITEMS[indicator]
        if code in cells:
            raise ValueError(f'Duplicate WEO observation {iso}/{year}/{indicator}')
        # WEO transmits full currency units. SCALE is a presentation attribute.
        # India's general-government series combines state and central returns using IMF staff estimates.
        flags = 'e' if iso == 'IND' and indicator != 'NGDP_FY' else ''
        cells[code] = observation(float(row['OBS_VALUE']) / 1_000_000, country['currency'], year, rates, flags)
        releases.add(row['PUBLICATION_DATE'][:10])
    if len(releases) != 1:
        raise ValueError(f'Inconsistent WEO release dates {releases}')
    for country in countries.values():
        complete = False
        geo = country['code']
        for year, records in data.items():
            cells = records.get(geo, {}).get(SOURCE, {})
            if all(code in cells for code in ('TR','TE','B9')):
                revenue, expense, balance = (cells[k][1] for k in ('TR','TE','B9'))
                if not math.isclose(revenue - expense, balance, abs_tol=max(0.01, abs(expense) * 0.000001)):
                    raise ValueError(f'{geo}/{year}: WEO fiscal balance does not reconcile')
                complete = True
        if not complete:
            raise ValueError(f'{geo}: no complete historical WEO accounts')
    meta['sources'][SOURCE] = {'provider':'MMF', 'url':URL, 'metadata':FAQ, 'query':QUERY,
                               'coverageIndicator':'TR', 'updated':releases.pop()}
