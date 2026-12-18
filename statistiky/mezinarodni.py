"""Annual general-government accounts outside Eurostat's coverage."""

import copy
import csv
import gzip
import io
import json
import math
import time
import zlib
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from eurostat import API, START_YEAR, Cube
from kanada import CANADA_SOURCE, SOURCE as CANADA_FLOW, add_canada
from mmf import CASH, COUNTRIES as IMF_COUNTRIES, FUNCTIONS, OPERATIONS, add_imf
from pokryti import add_population
from polozky import REVENUE, SOCIAL_BENEFIT_FUNCTIONS, SOCIAL_BENEFIT_PARENT, SPENDING, TAXES, TAX_TOTAL
from svet import COUNTRIES as WORLD_COUNTRIES
from weo import COUNTRIES as WEO_COUNTRIES, SOURCE as WEO_FLOW, add_weo
from ukazatele import add_indicators
from zaloha import Previous, download_allowed, download_failed, failing_slowly, fallback, merge_budget, pause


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
    started = time.monotonic()
    for attempt in range(4):
        download_allowed(url)
        wait = 2 ** (attempt + 1)
        try:
            with urlopen(request, timeout=100) as response:
                body = response.read()
                if response.headers.get('Content-Encoding', '').lower() == 'gzip':
                    body = gzip.decompress(body)
            break
        except HTTPError as exc:
            if attempt == 3 or exc.code not in (429, 500, 502, 503, 504) or failing_slowly(started):
                download_failed(url, started, exc)
                raise
            if exc.code == 429:
                retry = exc.headers.get('Retry-After', '')
                wait = min(int(retry), 300) if retry.isdecimal() else 65
        except (OSError, HTTPException, EOFError, zlib.error) as exc:
            if attempt == 3 or failing_slowly(started):
                download_failed(url, started, exc)
                raise RuntimeError(f'{name}: {exc}') from exc
        pause(wait)
    if save_to:
        folder = Path(save_to)
        folder.mkdir(parents=True, exist_ok=True)
        (folder / name).write_bytes(body)
    return body


# Social benefits (D62) by COFOG function in OECD table 11, beside the expenditure total.
BENEFITS_SECTION = 'davky'
# Main D62PAY and the table 11 total may come from different vintages (Australia differs by up to 15 %).
BENEFITS_MAX_GAP = 0.05


def oecd_url(section):
    flow, entry, _ = FLOWS.get(section) or FLOWS['ucel']
    trans = {'ucel':'OTE', 'bilance':'B9', BENEFITS_SECTION:'D62'}.get(section, '')
    function = '' if section in ('ucel', BENEFITS_SECTION) else '_Z'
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


def add_oecd_benefits(meta, data, read, rates):
    """Social benefits by purpose for OECD reporters with complete COFOG groups (the group 'ucel' under D62PAY)."""
    flow, expenses = FLOWS['ucel'][0], FLOWS['vydaje'][0]
    query = oecd_url(BENEFITS_SECTION)
    values = {}
    for row in csv.DictReader(io.StringIO(read(flow + '_D62.csv', query).decode('utf-8-sig'))):
        year, reporter = row['TIME_PERIOD'], row['REF_AREA']
        if (reporter not in COUNTRIES or row['TRANSACTION'] != 'D62' or row['SECTOR'] != 'S13'
                or row['UNIT_MEASURE'] != 'XDC' or row['ACCOUNTING_ENTRY'] != 'D'):
            raise ValueError(f'{flow}: unexpected social benefit series {reporter}/{year}')
        if not year.isdecimal() or int(year) < START_YEAR or not row['OBS_VALUE']:
            continue
        values.setdefault((COUNTRIES[reporter][0], year), {})[row['EXPENDITURE']] = (
            float(row['OBS_VALUE']) * 10 ** (int(row['UNIT_MULT']) - 6))
    currencies = {geo:currency for geo, _, currency in COUNTRIES.values()}
    published = 0
    for (geo, year), cofog in sorted(values.items()):
        total = cofog.get('_T')
        cells = data.get(year, {}).get(geo, {}).get(expenses)
        main = (cells or {}).get(SOCIAL_BENEFIT_PARENT, [None, None])[1]
        rows = {code:sum(cofog[c] for c in parts if c in cofog) for code, parts, _ in SOCIAL_BENEFIT_FUNCTIONS
                if any(c in cofog for c in parts)}
        # Only a complete breakdown is published: Chile and Korea report division 10 without its groups,
        # and a table 11 total far from D62PAY in table 12 would not describe the same benefits.
        if (not total or not main or abs(sum(rows.values()) - total) > max(1, abs(total) * 1e-4)
                or abs(total / main - 1) > BENEFITS_MAX_GAP):
            continue
        for code, value in rows.items():
            cells[code] = observation(value, currencies[geo], year, rates)
        published += 1
    if not published:
        raise ValueError(f'{flow}: no complete social benefit breakdown')
    for section in meta['sections']:
        for group in section.get('groups', []):
            if group['id'] == 'ucel' and group['parent'] == SOCIAL_BENEFIT_PARENT:
                group.setdefault('sources', {})[expenses] = flow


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


def exchange_rates(meta, read):
    rates = Cube(json.loads(read('svet-kurzy.json', RATES_URL)))
    required_currencies = {c[2] for iso,c in INTERNATIONAL.items() if iso not in WORLD_COUNTRIES}
    if (not required_currencies <= rates.indices['currency'].keys()
            or set(rates.indices['statinfo']) != {'AVG'} or set(rates.indices['unit']) != {'NAC'}):
        raise ValueError('Unexpected exchange-rate series')
    meta['exchangeRates'] = {'url':'https://ec.europa.eu/eurostat/databrowser/view/ert_bil_eur_a/default/table?lang=en',
                             'query':RATES_URL, 'updated':rates.updated}
    return rates


def add_oecd(meta, data, read, rates):
    meta['countries'].extend({'code':geo, 'name':name, 'currency':currency, 'eu':False,
                              'profile':'oecd', 'balanceSource':'DF_TABLE12_BAL'} for geo,name,currency in COUNTRIES.values())
    meta['sourceProfiles']['oecd'] = {section:flow for section,(flow, _, _) in FLOWS.items()}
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
    add_oecd_benefits(meta, data, read, rates)
    flag_unreconciled_accounts(data)


# What each budget source adds to the shared catalogue. A source that fails keeps exactly these parts
# from the previous export (zaloha.py), so the other sources still refresh.
OECD_PARTS = dict(countries=[c[0] for c in COUNTRIES.values()], flows=[f for f, _, _ in FLOWS.values()],
                  profiles=['oecd'], group_sources=[FLOWS['vydaje'][0]])
CANADA_PARTS = dict(flows=[CANADA_FLOW], sections=['ca_ucel'])
IMF_PARTS = dict(countries=[c[0] for c in IMF_COUNTRIES.values()], flows=[OPERATIONS, FUNCTIONS, CASH],
                 sections=['gfs_prijmy', 'gfs_vydaje'], profiles=['gfs'])
WEO_PARTS = dict(countries=[c[0] for c in WEO_COUNTRIES.values()], flows=[WEO_FLOW], profiles=['weo'])


def budget_source(meta, data, name, add, parts, previous):
    """Run one budget source on a copy of the catalogue. Only a complete, verified result is merged.
    When it fails, its countries, sections and amounts come from the previous export instead."""
    staged_meta, staged_data = copy.deepcopy(meta), {}
    try:
        add(staged_meta, staged_data)
    except Exception as error:  # noqa: BLE001  One source must not stop the daily refresh.
        fallback(name, error)
        previous.restore_budget(meta, data, **parts)
        return False
    meta.update(staged_meta)
    merge_budget(data, staged_data)
    return True


def add_international(meta, data, read_from=None, save_to=None, previous=None):
    previous = previous or Previous()

    def read(name, url, *, accept='*/*'):
        return source_bytes(name, url, read_from, save_to, accept=accept)

    meta['sourceProfiles'] = {}
    try:
        rates = exchange_rates(meta, read)
    except Exception as error:  # noqa: BLE001
        fallback('Eurostat: směnné kurzy (ert_bil_eur_a)', error)
        rates = None
        if 'exchangeRates' in previous.meta:
            meta['exchangeRates'] = copy.deepcopy(previous.meta['exchangeRates'])

    def converted(add):
        def run(staged_meta, staged_data):
            if rates is None:
                raise RuntimeError('chybí směnné kurzy Eurostatu pro přepočet na eura')
            add(staged_meta, staged_data)
        return run

    budget_source(meta, data, 'OECD: účty vládních institucí (DF_TABLE10, 11, 12)',
                  converted(lambda m, d: add_oecd(m, d, read, rates)), OECD_PARTS, previous)
    budget_source(meta, data, 'Statistics Canada: výdaje podle účelu (10-10-0005-01)',
                  converted(lambda m, d: add_canada(m, d, read('10100005-eng.zip', CANADA_SOURCE), rates, observation)),
                  CANADA_PARTS, previous)
    budget_source(meta, data, 'MMF: GFS (GFS_SOO, GFS_COFOG, GFS_SSUC)',
                  converted(lambda m, d: add_imf(m, d, read, rates, observation)), IMF_PARTS, previous)
    budget_source(meta, data, 'MMF: World Economic Outlook, rozpočtové souhrny',
                  converted(lambda m, d: add_weo(m, d, read, rates, observation)), WEO_PARTS, previous)
    try:
        population_rows = add_population(meta, data, read)
    except Exception as error:  # noqa: BLE001
        fallback('Světová banka: počet obyvatel (SP.POP.TOTL)', error)
        population_rows = None
        if 'populationCoverage' in previous.meta:
            meta['populationCoverage'] = copy.deepcopy(previous.meta['populationCoverage'])
    for year, records in data.items():
        for c in meta['countries']:
            records.setdefault(c['code'], {})
        for geo, _, _ in INTERNATIONAL.values():
            record = records.get(geo)
            if record is None:
                continue
            for source, cells in record.items():
                record[source] = dict(sorted(cells.items()))
    reporters = {iso:entry[0] for iso,entry in INTERNATIONAL.items()}
    indicators = add_indicators(meta, data, read, {**reporters, 'ISL':'IS', 'NOR':'NO', 'CHE':'CH'},
                                population_rows, previous)
    finalize_reporting_periods(meta, data, indicators)
    return indicators
