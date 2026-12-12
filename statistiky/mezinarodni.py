"""Annual general-government accounts outside Eurostat's coverage."""

import csv
import gzip
import io
import json
import math
import time
from http.client import IncompleteRead
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from eurostat import API, START_YEAR, Cube
from kanada import CANADA_SOURCE, add_canada
from mmf import COUNTRIES as IMF_COUNTRIES, add_imf
from pokryti import add_population
from polozky import REVENUE, SPENDING, TAXES, TAX_TOTAL
from svet import COUNTRIES as WORLD_COUNTRIES
from weo import COUNTRIES as WEO_COUNTRIES, add_weo
from ukazatele import add_indicators


COUNTRIES = {
    'GBR': ('GB', 'Spojené království', 'GBP'), 'USA': ('US', 'USA', 'USD'),
    'JPN': ('JP', 'Japonsko', 'JPY'), 'CAN': ('CA', 'Kanada', 'CAD'),
    'AUS': ('AU', 'Austrálie', 'AUD'), 'KOR': ('KR', 'Jižní Korea', 'KRW'),
    'MEX': ('MX', 'Mexiko', 'MXN'),
    'NZL': ('NZ', 'Nový Zéland', 'NZD'), 'ISR': ('IL', 'Izrael', 'ILS'),
    'CHL': ('CL', 'Chile', 'CLP'), 'COL': ('CO', 'Kolumbie', 'COP'),
    'CRI': ('CR', 'Kostarika', 'CRC'),
}
INTERNATIONAL = {**COUNTRIES, **IMF_COUNTRIES, **WEO_COUNTRIES}
OECD_SITE = 'https://www.oecd.org/en/data/datasets/government-finances-and-public-sector-debt.html'
OECD_API = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD,DSD_NASEC10@'
FLOWS = {
    'prijmy': ('DF_TABLE12_REV', 'C', 'TR'), 'vydaje': ('DF_TABLE12_EXP', 'D', 'TE'),
    'dane': ('DF_TABLE10', 'C', TAX_TOTAL), 'ucel': ('DF_TABLE11', 'D', 'TOTAL'),
    'bilance': ('DF_TABLE12_BAL', 'B', 'B9'),
}
RATES_URL = API + 'ert_bil_eur_a?' + urlencode({'freq':'A', 'statinfo':'AVG', 'sinceTimePeriod':START_YEAR})


def source_bytes(name, url, read_from=None, save_to=None, *, accept='*/*'):
    if read_from:
        return (Path(read_from) / name).read_bytes()
    request = Request(url, headers={'User-Agent':'Mozilla/5.0 (compatible; MatousSpace/1.0; +https://matous.space/)',
                                    'Accept':accept, 'Accept-Encoding':'gzip'})
    for attempt in range(4):
        wait = 2 ** (attempt + 1)
        try:
            with urlopen(request, timeout=100) as response:
                body = response.read()
                if response.headers.get('Content-Encoding', '').lower() == 'gzip':
                    body = gzip.decompress(body)
            break
        except HTTPError as exc:
            if attempt == 3 or exc.code not in (429, 500, 502, 503, 504):
                raise
            if exc.code == 429:
                retry = exc.headers.get('Retry-After', '')
                wait = min(int(retry), 300) if retry.isdecimal() else 65
        except (URLError, TimeoutError, ConnectionError, IncompleteRead, EOFError) as exc:
            if attempt == 3:
                raise RuntimeError(f'{name}: {exc}') from exc
        time.sleep(wait)
    if save_to:
        folder = Path(save_to)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(body)
    return body


def oecd_url(section):
    flow, entry, _ = FLOWS[section]
    trans = {'ucel':'OTE', 'bilance':'B9'}.get(section, '')
    function = '' if section == 'ucel' else '_Z'
    key = '.'.join(['A', '+'.join(COUNTRIES), 'S13', '_Z', entry, trans, '_Z',
                    function, 'XDC', 'S', 'V', 'N', ''])
    return f'{OECD_API}{flow},/{key}?startPeriod={START_YEAR}&format=csvfile'


def code_map(rows, suffix, aliases):
    # Match only transaction concepts represented in the existing Czech catalogue.
    mapping = {code.removesuffix(suffix) if suffix else code:code for code, _, _ in rows}
    mapping.update(aliases)
    return mapping


MAPPINGS = {
    'prijmy': code_map(REVENUE, 'REC', {'OTR':'TR', 'P1O':'P11_P12_P131',
                            'D51M':'D51A_C1REC', 'D51O':'D51B_C2REC'}),
    'vydaje': code_map(SPENDING, 'PAY', {'OTE':'TE', 'D6M':'D62_D632PAY', 'P5L':'OP5ANP',
                                        'P5M':'P52_P53', 'D4N':'D42_TO_D45PAY'}),
    'dane': code_map(TAXES, '', {'ODC':TAX_TOTAL, 'ODA':'D2_D5_D91',
                                 'D51M':'D51A_C1', 'D51O':'D51B_C2'}),
    'bilance': {'B9':'B9'},
}


def observation(value, currency, year, rates, flags=''):
    rate, rate_flag = (1, '') if currency == 'EUR' else rates.observation(currency=currency, time=year)
    if not math.isfinite(value) or (rate is not None and rate <= 0):
        raise ValueError(f'Invalid observation for {currency}/{year}')
    euros = round(value / rate, 6) if rate else None
    result = [euros, value]
    if flags or rate_flag:
        result.extend([''.join(sorted(set(flags + rate_flag))), flags])
    return result


def finalize_reporting_periods(meta, data, indicators):
    # An indicator may be the first source to report a new year.
    for year in sorted(indicators.keys() - data.keys()):
        data[year] = {c['code']: {} for c in meta['countries']}
    meta['years'] = sorted(data)
    for source, info in meta['sources'].items():
        key = info['coverageIndicator']
        info['coverage'] = {year:sum((record.get(source, {}).get(key) or [None, None])[1] is not None
                                    for record in data[year].values()) for year in meta['years']}


UNRECONCILED = 'x'


def flag_unreconciled_accounts(data):
    # OECD sometimes revises one table of a year before the others (MX 2015-2018 in December 2026).
    # Such a year stays published, but its balance carries a flag instead of stopping the daily refresh.
    accounts = (FLOWS['prijmy'], FLOWS['vydaje'], FLOWS['bilance'])
    flagged = []
    for geo, _, _ in COUNTRIES.values():
        complete = False
        for year, records in sorted(data.items()):
            record = records.get(geo, {})
            amounts = [(record.get(flow, {}).get(root) or [None,None])[1] for flow, _, root in accounts]
            if None in amounts:
                continue
            revenue, expense, balance = amounts
            # Published precision differs by currency. Allow five parts per million of the flows.
            if abs(revenue - expense - balance) > max(1, max(abs(revenue), abs(expense)) * 0.000005):
                flow, _, root = FLOWS['bilance']
                cell = record[flow][root]
                eur_flags, national_flags = (cell[2:] + ['', ''])[:2]
                record[flow][root] = cell[:2] + [''.join(sorted(set(f + UNRECONCILED)))
                                                 for f in (eur_flags, national_flags)]
                flagged.append((geo, year))
                print(f'::warning::{geo}/{year}: OECD revenue, expenditure and balance do not reconcile '
                      f'(difference {revenue - expense - balance:.1f} mil. national currency); balance flagged',
                      flush=True)
            complete = True
        if not complete:
            raise ValueError(f'{geo}: no complete general-government accounts')
    if len(flagged) > 2 * len(COUNTRIES):
        raise ValueError(f'Too many OECD years do not reconcile: {flagged}')
    return flagged


def add_international(meta, data, read_from=None, save_to=None):
    def read(name, url, *, accept='*/*'):
        return source_bytes(name, url, read_from, save_to, accept=accept)

    rates = Cube(json.loads(read('svet-kurzy.json', RATES_URL)))
    required_currencies = {c[2] for iso,c in INTERNATIONAL.items() if iso not in WORLD_COUNTRIES}
    if (not required_currencies <= rates.indices['currency'].keys()
            or set(rates.indices['statinfo']) != {'AVG'} or set(rates.indices['unit']) != {'NAC'}):
        raise ValueError('Unexpected exchange-rate series')
    countries = meta['countries']
    countries.extend({'code':geo, 'name':name, 'currency':currency, 'eu':False,
                      'profile':'oecd', 'balanceSource':'DF_TABLE12_BAL'} for geo,name,currency in COUNTRIES.values())
    meta['sourceProfiles'] = {'oecd':{section:flow for section,(flow, _, _) in FLOWS.items()}}
    meta['exchangeRates'] = {'url':'https://ec.europa.eu/eurostat/databrowser/view/ert_bil_eur_a/default/table?lang=en',
                             'query':RATES_URL, 'updated':rates.updated}
    cofog = {r['code'] for s in meta['sections'] if s['id'] == 'ucel' for r in s['rows']}
    for section, (flow, entry, root) in FLOWS.items():
        query = oecd_url(section)
        rows = csv.DictReader(io.StringIO(read(flow + '.csv', query).decode('utf-8-sig')))
        seen = set()
        for row in rows:
            year, reporter = row['TIME_PERIOD'], row['REF_AREA']
            if (reporter not in COUNTRIES or not year.isdecimal() or len(year) != 4 or int(year) < START_YEAR
                    or row['SECTOR'] != 'S13' or row['UNIT_MEASURE'] != 'XDC' or row['ACCOUNTING_ENTRY'] != entry
                    or row['FREQ'] != 'A' or row['PRICE_BASE'] != 'V' or row['TRANSFORMATION'] != 'N'
                    or row['COUNTERPART_SECTOR'] != '_Z' or row['VALUATION'] != 'S'):
                raise ValueError(f'{flow}: unexpected series {reporter}/{year}')
            geo, _, currency = COUNTRIES[reporter]
            if row['CURRENCY'] != currency:
                raise ValueError(f'{flow}: unexpected currency for {geo}')
            if section == 'ucel':
                code = 'TOTAL' if row['EXPENDITURE'] == '_T' else row['EXPENDITURE']
                if code not in cofog:
                    continue
            else:
                code = MAPPINGS[section].get(row['TRANSACTION'])
            if not code:
                continue
            status = row['OBS_STATUS']
            flags = '' if status == 'A' else status.lower()
            if not row['OBS_VALUE'] and not flags:
                continue
            cells = data.setdefault(year, {}).setdefault(geo, {}).setdefault(flow, {})
            if code in cells:
                raise ValueError(f'{flow}: duplicate cell for {geo}/{year}/{code}')
            if row['OBS_VALUE']:
                value = float(row['OBS_VALUE']) * 10 ** (int(row['UNIT_MULT']) - 6)
                cells[code] = observation(value, currency, year, rates, flags)
                seen.add(geo)
            else:
                cells[code] = [None, None, flags, flags]
        required = {c[0] for c in COUNTRIES.values()}
        if section == 'ucel':
            required -= {'MX','CA','NZ'}
        elif section == 'dane':
            required -= {'CL'}
        if not required <= seen:
            raise ValueError(f'{flow}: missing reporters {required - seen}')
        meta['sources'][flow] = {'provider':'OECD', 'url':'https://data-explorer.oecd.org/vis?' + urlencode({
            'df[ag]':'OECD.SDD.NAD','df[ds]':'dsDisseminateFinalDMZ','df[id]':'DSD_NASEC10@' + flow}),
            'metadata':OECD_SITE, 'query':query, 'coverageIndicator':root}
    add_canada(meta, data, read('10100005-eng.zip', CANADA_SOURCE), rates, observation)
    add_imf(meta, data, read, rates, observation)
    add_weo(meta, data, read, rates, observation)
    population_rows = add_population(meta, data, read)
    for year, records in data.items():
        for c in countries:
            records.setdefault(c['code'], {})
        for geo, _, _ in INTERNATIONAL.values():
            record = records[geo]
            for source, cells in record.items():
                record[source] = dict(sorted(cells.items()))
    flag_unreconciled_accounts(data)
    reporters = {iso:entry[0] for iso,entry in INTERNATIONAL.items()}
    indicators = add_indicators(meta, data, read, {**reporters, 'ISL':'IS', 'NOR':'NO', 'CHE':'CH'}, population_rows)
    finalize_reporting_periods(meta, data, indicators)
    return indicators
