"""Historical fiscal totals from the IMF's latest World Economic Outlook release."""

import csv
import io
import math
import re

from eurostat import START_YEAR
from svet import COUNTRIES as WORLD_COUNTRIES

COUNTRIES = {
    'IND':('IN', 'Indie', 'INR'), 'PAK':('PK', 'Pákistán', 'PKR'),
    'VNM':('VN', 'Vietnam', 'VND'), 'MYS':('MY', 'Malajsie', 'MYR'),
    **WORLD_COUNTRIES,
}
SOURCE = 'WEO'
URL = 'https://data.imf.org/en/datasets/IMF.RES:WEO'
FAQ = 'https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions'
ITEMS = {'GGR':'TR', 'GGX':'TE', 'GGXCNL':'B9', 'NGDP_FY':'GDP_FY'}
QUERY = ('https://api.imf.org/external/sdmx/2.1/data/IMF.RES,WEO,/' + '+'.join(COUNTRIES)
         + '.' + '+'.join(ITEMS) + '.A?startPeriod=' + str(START_YEAR))
# Months as returned by the API, WEO year offset from FY start, display convention.
FISCAL = {
    **dict.fromkeys(('IND','BWA','LSO','SWZ'), ('April/March', 0, 'april')),
    **dict.fromkeys(('PAK','BGD','BTN','EGY','ETH'), ('July/June', 1, 'july')),
    'AFG':('April/March', 0, 'afghan-solar'), 'IRN':('April/March', 0, 'solar'),
    'MMR':('April/March', 1, 'myanmar'), 'NPL':('August/July', 1, 'nepal'),
    # Rwanda's WEO metadata do not specify which calendar year labels a two-year FY.
    # Keep only years through its first component and display the source label verbatim.
    'RWA':('June/May', 0, 'weo-year'), 'THA':('October/September', 1, 'october'),
}
# The current edition supplies no historical fiscal series for these countries.
# All are still requested on every refresh so new observations can appear.
NO_HISTORY = {'MCO', 'PRK', 'SYR'}
SCOPE_NAMES = {'Central Government':'ústřední vláda', 'State Government':'regionální vlády',
               'Local Government':'místní vlády', 'Social Security Funds':'fondy sociálního zabezpečení',
               'Nonfinancial Public Corporation':'nefinanční veřejné podniky', 'Other':'ostatní instituce',
               'Nonmonetary Financial Public Corporations':'nemonetární veřejné finanční společnosti',
               'Monetary Public Corporations, incl. central bank':'měnové veřejné společnosti včetně centrální banky'}
CURRENCY_NAMES = {
    'AFN':'Afghan afghani', 'AMD':'Armenian dram', 'AOA':'Angolan kwanza', 'ARS':'Argentine peso',
    'AZN':'Azerbaijan manat', 'BAM':'Bosnian convertible marka', 'BDT':'Bangladesh taka', 'BIF':'Burundi franc',
    'BOB':'Bolivian boliviano', 'BRL':'Brazilian real', 'BTN':'Bhutanese ngultrum', 'BWP':'Botswana pula',
    'BYN':'Belarusian ruble', 'BZD':'Belize dollar', 'CDF':'Congolese franc', 'CHF':'Swiss franc',
    'DJF':'Djibouti franc', 'DZD':'Algerian dinar', 'EGP':'Egyptian pound', 'ERN':'Eritrean nakfa',
    'ETB':'Ethiopian birr', 'EUR':'Euro', 'GEL':'Georgian lari', 'GHS':'Ghanaian cedi',
    'GMD':'Gambian dalasi', 'GNF':'Guinean franc', 'GTQ':'Guatemalan quetzal', 'GYD':'Guyanese dollar',
    'HNL':'Honduran lempira', 'INR':'Indian rupee', 'IQD':'Iraqi dinar', 'IRR':'Iranian rial',
    'JOD':'Jordanian dinar', 'KES':'Kenyan shilling', 'KGS':'Kyrgyz som', 'KHR':'Cambodian riel',
    'KPW':'North Korean won', 'KWD':'Kuwaiti dinar', 'KZT':'Kazakhstani tenge', 'LAK':'Lao kip',
    'LBP':'Lebanese pound', 'LSL':'Lesotho loti', 'LYD':'Libyan dinar', 'MAD':'Moroccan dirham',
    'MDL':'Moldovan leu', 'MKD':'Macedonian denar', 'MMK':'Myanmar kyat', 'MNT':'Mongolian tögrög',
    'MRU':'New Mauritanian ouguiya', 'MWK':'Malawian kwacha', 'MYR':'Malaysian ringgit', 'MZN':'Mozambican metical',
    'NAD':'Namibian dollar', 'NGN':'Nigerian naira', 'NIO':'Nicaraguan córdoba', 'NPR':'Nepalese rupee',
    'OMR':'Omani rial', 'PEN':'Peruvian sol', 'PKR':'Pakistan rupee', 'PYG':'Paraguayan guaraní',
    'QAR':'Qatari riyal', 'RSD':'Serbian dinar', 'RUB':'Russian ruble', 'RWF':'Rwandan franc',
    'SDG':'Sudanese pound', 'SLE':'Sierra Leonean leone', 'SRD':'Surinamese dollar', 'SSP':'South Sudanese pound',
    'SYP':'Syrian pound', 'SZL':'Swazi lilangeni', 'TJS':'Tajik somoni', 'TMT':'New Turkmen manat',
    'TND':'Tunisian dinar', 'TZS':'Tanzanian shilling', 'UAH':'Ukrainian hryvnia', 'UGX':'Ugandan shilling',
    'USD':'US dollar', 'UYU':'Uruguayan peso', 'VES':'Venezuelan bolívar', 'VND':'Vietnamese dong',
    'XAF':'CFA franc', 'XOF':'CFA franc', 'YER':'Yemeni rial', 'ZMW':'Zambian kwacha', 'ZWG':'Zimbabwe gold',
}


# Sierra Leone redenominated on 1 July 2022 (1 SLE = 1 000 SLL). WEO labels the series
# in new leones but still transmits amounts of old leones: GDP in the order of 10^14
# instead of 10^11 units, which made the budget the ninth largest in the world in euros.
# The factor is applied only while the transmitted GDP is still at the old scale.
REDENOMINATED = {'SLE':(1000, 1e13)}


def redenomination(rows):
    factors = {}
    for iso, (factor, old_scale) in REDENOMINATED.items():
        gdp = [float(r['OBS_VALUE']) for r in rows
               if r['COUNTRY'] == iso and r['INDICATOR'] == 'NGDP_FY' and r['OBS_VALUE']]
        if gdp and max(gdp) > old_scale:
            factors[iso] = factor
    return factors


def reporting_period(iso, months):
    expected, _, label = FISCAL.get(iso, ('January/December', 0, 'calendar'))
    if months != expected:
        raise ValueError(f'{iso}: review WEO reporting period {months}')
    return label


def government_scope(row):
    iso = row['COUNTRY']
    if iso == 'AGO' and not row['FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION']:
        return 'ústřední a provinční vlády podle metodické poznámky MMF'
    if iso == 'VEN':
        return 'ústřední vláda, veřejné podniky, sociální pojišťovna a fond pojištění vkladů'
    groups = [s.strip() for s in row['FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION'].split(';') if s.strip()]
    return ', '.join(SCOPE_NAMES.get(s, s) for s in groups) or 'rozsah institucí MMF neupřesňuje'


def actual_limit(text, iso):
    if not text or text == '0':
        return None  # The source provides no historical cutoff.
    if re.fullmatch(r'\d{4}', text):
        return int(text)
    match = re.fullmatch(r'FY\s*(\d{4})/(\d{2}|\d{4})', text)
    # Thailand labels October–September by its ending year. South Africa
    # calendarises its April–March accounts; the last complete calendar year is the starting year.
    offsets = {**{k:v[1] for k,v in FISCAL.items()}, 'ZAF':0}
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
    rows = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    factors = redenomination(rows)
    for row in rows:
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
        if indicator == 'NGDP_FY' and months != FISCAL.get(iso, ('January/December',))[0]:
            continue  # A calendar-year GDP cannot be presented as a fiscal-year denominator.
        period = reporting_period(iso, months)
        if indicator != 'NGDP_FY':
            if iso not in WORLD_COUNTRIES:
                groups = {s.strip() for s in row['FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION'].split(';')}
                if 'Central Government' not in groups or not groups & {'State Government', 'Local Government'}:
                    raise ValueError(f'{iso}: review WEO government coverage {groups}')
            scope = government_scope(row)
            if country.setdefault('scope', scope) != scope:
                raise ValueError(f'{iso}: incompatible coverage in WEO fiscal totals')
            if period != 'calendar':
                country['fiscalPeriod'] = period
        cells = data.setdefault(year, {}).setdefault(country['code'], {}).setdefault(SOURCE, {})
        code = ITEMS[indicator]
        if code in cells:
            raise ValueError(f'Duplicate WEO observation {iso}/{year}/{indicator}')
        # WEO transmits full currency units. SCALE is a presentation attribute.
        # India's general-government series combines state and central returns using IMF staff estimates.
        flags = 'e' if (iso == 'IND' and indicator != 'NGDP_FY') or row['HISTORICAL_DATA_SOURCE'].strip() == 'IMF Staff Estimates' else ''
        value = float(row['OBS_VALUE']) / factors.get(iso, 1) / 1_000_000
        cells[code] = observation(value, country['currency'], year, rates, flags)
        releases.add(row['PUBLICATION_DATE'][:10])
    if len(releases) != 1:
        raise ValueError(f'Inconsistent WEO release dates {releases}')
    for iso, country in countries.items():
        complete = False
        geo = country['code']
        for year, records in data.items():
            cells = records.get(geo, {}).get(SOURCE, {})
            if all(code in cells for code in ('TR','TE','B9')):
                revenue, expense, balance = (cells[k][1] for k in ('TR','TE','B9'))
                if not math.isclose(revenue - expense, balance, abs_tol=max(0.01, abs(expense) * 0.000001)):
                    raise ValueError(f'{geo}/{year}: WEO fiscal balance does not reconcile')
                complete = True
        if not complete and iso not in NO_HISTORY and iso != 'VEN':
            raise ValueError(f'{geo}: no complete historical WEO accounts')
        if not any(set(states.get(geo, {}).get(SOURCE, {})) & {'TR','TE','B9'} for states in data.values()):
            country['hasBudget'] = False
    meta['sources'][SOURCE] = {'provider':'MMF', 'url':URL, 'metadata':FAQ, 'query':QUERY,
                               'coverageIndicator':'TR', 'updated':releases.pop()}
