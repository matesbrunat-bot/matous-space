"""Annual general-government operations and COFOG from IMF Government Finance Statistics."""

import csv
import io
import re
from math import isclose

from eurostat import START_YEAR


COUNTRIES = {
    'TUR': ('TR', 'Turecko', 'TRY'), 'ZAF': ('ZA', 'Jihoafrická republika', 'ZAR'),
    'THA': ('TH', 'Thajsko', 'THB'), 'ARE': ('AE', 'Spojené arabské emiráty', 'AED'),
    'ALB': ('AL', 'Albánie', 'ALL'),
    'CHN': ('CN', 'Čína', 'CNY'), 'IDN': ('ID', 'Indonésie', 'IDR'),
    'PHL': ('PH', 'Filipíny', 'PHP'), 'UZB': ('UZ', 'Uzbekistán', 'UZS'),
    'SAU': ('SA', 'Saúdská Arábie', 'SAR'),
}
OPERATIONS = 'GFS_SOO'
FUNCTIONS = 'GFS_COFOG'
CASH = 'GFS_SSUC'
CASH_ITEMS = {'G1_TCB_CAB':('G1','TR'), 'G2M_TCB_CAB':('G2M','TE')}
MANUAL = 'https://www.imf.org/external/Pubs/FT/GFS/Manual/2014/gfsfinal.pdf'

# The first code is the published GFS indicator. Keep native classifications for
# concepts without an equivalent in the book's national-accounts catalogue.
REVENUE = [
    ('G1_T', None, 'Příjmy celkem', 'Transakce, které zvyšují čisté jmění vládních institucí. Patří sem daně, sociální příspěvky, přijaté granty a ostatní příjmy.'),
    ('G11_T', 'G1_T', 'Daně', 'Povinné platby vládním institucím bez přímého protiplnění. Sociální příspěvky mají vlastní položku.'),
    ('G111_T', 'G11_T', 'Daně z příjmů, zisku a kapitálových výnosů', 'Daně placené z příjmů osob, ze zisku podniků a ze zdanitelných kapitálových výnosů.'),
    ('G112_T', 'G11_T', 'Daně z mezd a pracovní síly', 'Daně vyměřované podle objemu mezd nebo počtu zaměstnanců.'),
    ('G113_T', 'G11_T', 'Majetkové daně', 'Daně z vlastnictví, užívání nebo převodu majetku.'),
    ('G114_T', 'G11_T', 'Daně ze zboží a služeb', 'Daně z výroby, prodeje nebo užívání zboží a poskytování služeb.'),
    ('G1141_T', 'G114_T', 'Obecné daně ze zboží a služeb', 'Plošné daně z prodeje a obratu včetně daně z přidané hodnoty.'),
    ('G11411_T', 'G1141_T', 'Daň z přidané hodnoty (DPH)', 'Daň z přidané hodnoty při prodeji zboží a služeb. Částka představuje vykázaný výnos této daně.'),
    ('G1142_T', 'G114_T', 'Spotřební daně', 'Daně z vybraných výrobků, například z pohonných hmot, tabáku nebo alkoholu.'),
    ('G115_T', 'G11_T', 'Daně z mezinárodního obchodu a transakcí', 'Cla a další daně spojené s dovozem, vývozem nebo mezinárodními transakcemi.'),
    ('G116_T', 'G11_T', 'Ostatní daně', 'Daně, které zdroj zařadil mimo předchozí daňové skupiny.'),
    ('G12_T', 'G1_T', 'Sociální příspěvky', 'Příspěvky zaměstnanců, zaměstnavatelů a dalších osob do systémů sociálního pojištění.'),
    ('G121_T', 'G12_T', 'Příspěvky na sociální zabezpečení', 'Příspěvky do systémů sociálního zabezpečení.'),
    ('G122_T', 'G12_T', 'Jiné sociální příspěvky', 'Příspěvky do ostatních systémů sociálního pojištění.'),
    ('G13_T', 'G1_T', 'Přijaté granty', 'Transfery přijaté od jiných vládních institucí, zahraničních vlád nebo mezinárodních organizací.'),
    ('G14_T', 'G1_T', 'Ostatní příjmy', 'Zahrnují například výnosy z vlastnictví, prodej zboží a služeb a přijaté pokuty.'),
    ('G141_T', 'G14_T', 'Výnosy z vlastnictví', 'Výnosy z přenechání finančních aktiv nebo přírodních zdrojů k užívání.'),
    ('G1411_T', 'G141_T', 'Přijaté úroky', 'Výnos vládních institucí z poskytnutých úvěrů a dalších úročených pohledávek.'),
    ('G142_T', 'G14_T', 'Prodej zboží a služeb', 'Příjmy vládních institucí z prodeje zboží a poskytování služeb včetně vybraných správních poplatků.'),
    ('G143_T', 'G14_T', 'Pokuty, penále a propadlé jistoty', 'Příjmy ze sankcí a propadlých jistot.'),
]
EXPENDITURE = [
    ('G2M_T', None, 'Výdaje celkem', 'Náklady plus čisté investice do nefinančních aktiv. Splácení jistiny úvěru patří mezi finanční transakce.'),
    ('G2_T', 'G2M_T', 'Náklady', 'Transakce, které snižují čisté jmění. Patří sem také spotřeba fixního kapitálu, pokud ji země vykazuje.'),
    ('G21_T', 'G2_T', 'Náhrady zaměstnancům', 'Mzdy a platy včetně sociálních příspěvků zaměstnavatele. GFSM v této položce vyjímá práci na investicích vytvářených vlastní činností.'),
    ('G211_T', 'G21_T', 'Mzdy a platy', 'Peněžní a naturální odměny za práci. GFSM zde vyjímá práci na investicích vytvářených vlastní činností.'),
    ('G212_T', 'G21_T', 'Sociální příspěvky zaměstnavatele', 'Sociální příspěvky vládních institucí za jejich zaměstnance. GFSM zde vyjímá práci na investicích vytvářených vlastní činností.'),
    ('G22_T', 'G2_T', 'Použití zboží a služeb', 'Zboží a služby spotřebované při činnosti vládních institucí.'),
    ('G23_T', 'G2_T', 'Spotřeba fixního kapitálu', 'Úbytek hodnoty dlouhodobých aktiv při jejich využívání nebo zastarávání.'),
    ('G24_T', 'G2_T', 'Úroky', 'Náklady na užívání vypůjčených finančních prostředků.'),
    ('G25_T', 'G2_T', 'Dotace výrobcům', 'Běžné transfery podnikům související s jejich výrobní činností.'),
    ('G26_T', 'G2_T', 'Poskytnuté granty', 'Transfery jiným vládním institucím, zahraničním vládám a mezinárodním organizacím.'),
    ('G27_T', 'G2_T', 'Sociální dávky', 'Peněžní nebo věcná plnění domácnostem na pokrytí sociálních rizik a potřeb.'),
    ('G271_T', 'G27_T', 'Dávky sociálního zabezpečení', 'Plnění poskytovaná prostřednictvím systému sociálního zabezpečení.'),
    ('G272_T', 'G27_T', 'Dávky sociální pomoci', 'Dávky poskytované domácnostem bez podmínky účasti v pojistném systému.'),
    ('G273_T', 'G27_T', 'Sociální dávky související se zaměstnáním', 'Plnění z nároků vzniklých v souvislosti se zaměstnáním.'),
    ('G28_T', 'G2_T', 'Ostatní náklady', 'Náklady, které zdroj zařadil mimo předchozí skupiny.'),
    ('G31_A_T', 'G2M_T', 'Čisté investice do nefinančních aktiv', 'Pořízení nefinančních aktiv po odečtení jejich prodeje a spotřeby fixního kapitálu.'),
]
CODES = {'G1_T':'TR', 'G2M_T':'TE', 'GNLB_T':'B9', 'G11411_T':'D211REC',
         'G21_T':'D1PAY', 'G211_T':'D11PAY', 'G212_T':'D12PAY'}
GROUPS = {**dict.fromkeys((r[0] for r in REVENUE), 'G1'),
          **dict.fromkeys((r[0] for r in EXPENDITURE), 'G2M'), 'GNLB_T':'BI'}


def section(side, title, rows):
    return {'id':'gfs_' + side, 'name':title + ' podle druhu (GFSM 2014)', 'source':OPERATIONS,
            'profile':'gfs', 'bookSide':side, 'root':CODES[rows[0][0]],
            'description':rows[0][3], 'rows':[
                {'code':CODES.get(raw, raw), 'sourceCode':raw, 'parent':CODES.get(parent, parent),
                 'name':name, 'definition':definition} for raw,parent,name,definition in rows]}


def imf_url(flow):
    groups, indicators = {OPERATIONS:('G1+G2M+BI', '+'.join(GROUPS)), FUNCTIONS:('G2MF', ''),
                          CASH:('G1+G2M', '+'.join(CASH_ITEMS))}[flow]
    reporters = 'CHN' if flow == CASH else '+'.join(COUNTRIES)
    key = '.'.join((reporters, 'S13', groups, indicators, 'XDC', 'A'))
    return f'https://api.imf.org/external/sdmx/2.1/data/IMF.STA,{flow},/{key}?startPeriod={START_YEAR}'


def add_imf(meta, data, read, rates, observation):
    profile = {'prijmy':OPERATIONS, 'vydaje':OPERATIONS, 'bilance':OPERATIONS, 'ucel':FUNCTIONS}
    meta['sourceProfiles']['gfs'] = profile
    meta['sections'].extend((section('prijmy', 'Příjmy', REVENUE), section('vydaje', 'Výdaje', EXPENDITURE)))
    countries = {iso:{'code':geo, 'name':name, 'currency':currency, 'eu':False,
                      'profile':'gfs', 'balanceSource':OPERATIONS, 'accountingBasis':{}}
                 for iso,(geo,name,currency) in COUNTRIES.items()}
    countries['ARE']['coverageNote'] = 'Některé vládní účty emirátů a penzijního fondu mají částečné pokrytí. Penzijní fond Abú Zabí je zahrnut od roku 2020.'
    countries['ARE']['coverageUrl'] = 'https://www.imf.org/-/media/files/publications/cr/2024/english/1areea2024001-print-pdf.pdf#page=41'
    countries['CHN'].update(balanceSource=CASH, sourceOverrides={'vydaje':CASH}, bookExpense='ucel',
                            coverageNote='Příjmy a výdaje se vykazují hotovostně. Saldo se počítá jako příjmy minus výdaje v témže hotovostním výkazu.',
                            coverageUrl='https://data.imf.org/en/datasets/IMF.STA:GFS_SSUC')
    meta['countries'].extend(countries.values())
    catalog = next(s for s in meta['sections'] if s['id'] == 'ucel')
    functions = {'TOTOUT_T':'TOTAL'}
    undivided = {}
    for row in catalog['rows']:
        code = row['code']
        if re.fullmatch(r'GF\d{2}', code):
            functions[code + '_T'] = code
        elif re.fullmatch(r'GF\d{2}0\d', code):
            group = code[:4] + code[-1]
            functions[group + '_T'] = code
            # In COFOG 1999, class xxx0 is the sole class of an undivided group.
            # A class such as 0712 covers only part of 071 and must stay separate.
            undivided[group + '0_T'] = code

    for flow in (OPERATIONS, FUNCTIONS, CASH):
        query = imf_url(flow)
        raw = read(flow + '.csv', query, accept='application/vnd.sdmx.data+csv;version=2.0.0')
        # Source order is unspecified. Compare bases for each series in chronological order.
        previous = {}
        seen = set()
        rows = csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
        for row in sorted(rows, key=lambda r:(r['TIME_PERIOD'], len(r['INDICATOR']))):
            iso, year, indicator = row['COUNTRY'], row['TIME_PERIOD'], row['INDICATOR']
            if not row['OBS_VALUE']:
                continue  # SDMX includes metadata-only rows and empty observations.
            if (iso not in countries or not re.fullmatch(r'\d{4}', year) or int(year) < START_YEAR
                    or row['SECTOR'] != 'S13' or row['TYPE_OF_TRANSFORMATION'] != 'XDC'
                    or row['FREQUENCY'] != 'A' or row['UNIT'] != 'XDC'):
                raise ValueError(f'{flow}: unexpected series {iso}/{year}/{indicator}')
            if flow == FUNCTIONS:
                code = functions.get(indicator) or undivided.get(indicator)
                if row['GFS_GRP'] != 'G2MF':
                    raise ValueError(f'{flow}: unexpected functional classification')
            elif flow == CASH:
                group, code = CASH_ITEMS[indicator]
                if iso != 'CHN' or row['GFS_GRP'] != group or row['BASES_OF_RECORDING_CASH_NON_CASH'] != 'CA':
                    raise ValueError(f'{flow}: unexpected cash statement {iso}/{year}/{indicator}')
            else:
                code = CODES.get(indicator, indicator) if GROUPS.get(indicator) == row['GFS_GRP'] else None
            status = row['STATUS'].strip()
            if not code or row['NATURE_OF_DATA'] not in ('A', 'P') or status in ('F', 'E'):
                continue
            country = countries[iso]
            cells = data.setdefault(year, {}).setdefault(country['code'], {}).setdefault(flow, {})
            if flow == FUNCTIONS and indicator in undivided and code in cells:
                continue  # The explicitly reported group takes precedence over its sole class.
            if code in cells or status not in ('', 'A', 'B', 'D', 'P'):
                raise ValueError(f'{flow}: duplicate or unrecognised status {iso}/{year}/{indicator}')
            basis = row['BASES_OF_RECORDING_CASH_NON_CASH']
            flags = (status.lower() if status in ('B', 'D', 'P') else '') + ('p' if row['NATURE_OF_DATA'] == 'P' else '')
            if indicator in ('G21_T', 'G211_T', 'G212_T'):
                flags += 'd'
            series = (iso, code)
            if basis in ('CA', 'AC'):
                if series in previous and previous[series] != basis:
                    flags += 'b'
                previous[series] = basis
                if code in ('TR', 'TE', 'TOTAL', 'G24_T'):
                    country['accountingBasis'].setdefault(year, {})[code] = basis
            # IMF SDMX supplies observations in single currency units. SCALE is a display hint.
            value = float(row['OBS_VALUE']) / 1_000_000
            cells[code] = observation(value, country['currency'], year, rates, ''.join(sorted(set(flags))))
            seen.add(iso)
        required = {'CHN'} if flow == CASH else set(countries)
        if flow == FUNCTIONS:
            required -= {'PHL','SAU'}  # Query their series too, so future releases appear automatically.
        if not required <= seen:
            raise ValueError(f'{flow}: missing reporters {required - seen}')
        meta['sources'][flow] = {'provider':'MMF', 'url':'https://data.imf.org/en/datasets/IMF.STA:' + flow,
                                'query':query, 'metadata':MANUAL,
                                'coverageIndicator':'TOTAL' if flow == FUNCTIONS else 'TR'}
    for country in countries.values():
        geo = country['code']
        complete = set()
        for year, records in data.items():
            cells = records.get(geo, {}).get(OPERATIONS, {})
            amounts = {code:obs[1] for code,obs in cells.items()}
            if country['balanceSource'] == CASH:
                statements = records.get(geo, {})
                cash = statements.get(CASH, {})
                if not {'TR','TE'} <= cash.keys():
                    continue
                revenue, expense = cash['TR'][1], cash['TE'][1]
                # The book uses the more detailed revenue and COFOG statements. Check their
                # published totals against the cash statement before showing the breakdowns.
                for published, expected in ((amounts.get('TR'), revenue),
                                            (statements.get(FUNCTIONS, {}).get('TOTAL', [None,None])[1], expense)):
                    if published is not None and not isclose(published, expected, rel_tol=0.000005, abs_tol=0.01):
                        raise ValueError(f'{geo}/{year}: cash and breakdown statements disagree')
                flags = ''.join(sorted({f for obs in (cash['TR'], cash['TE']) for f in (obs[3] if len(obs) > 3 else '')}))
                cash['B9'] = observation(round(revenue - expense, 6), country['currency'], year, rates, flags)
                if amounts.get('TR') is not None:
                    complete.add(year)
                continue
            if {'TR','TE','B9'} <= amounts.keys():
                tolerance = max(0.01, abs(amounts['TE']) * 0.000005)
                if not isclose(amounts['TR'] - amounts['TE'], amounts['B9'], abs_tol=tolerance):
                    raise ValueError(f'{geo}/{year}: GFS revenue, expenditure and balance do not reconcile')
                if {'G2_T','G31_A_T'} <= amounts.keys() and not isclose(
                        amounts['G2_T'] + amounts['G31_A_T'], amounts['TE'], abs_tol=tolerance):
                    raise ValueError(f'{geo}/{year}: GFS expenditure does not reconcile')
                complete.add(year)
        if not complete:
            raise ValueError(f'{geo}: no complete annual GFS accounts')
