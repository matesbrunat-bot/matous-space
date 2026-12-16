"""Doplňkové tabulky Eurostatu pro Rozpočtovou knihu: vládní úrovně, dluh, finanční majetek, záruky a toky s EU.

Každá sada má vlastní klíč zdroje v `data[rok][stát]`. Kód položky skládá souřadnice tabulky
do jednoho řetězce (například `S1311.TR`, `ASS.F2`), aby buňka měla stejný tvar jako ostatní
rozpočtové sady: [miliony EUR, miliony národní měny, příznak EUR, příznak národní měny].
"""

SUBSECTORS = {
    'S1311': 'Ústřední vláda',
    'S1312': 'Spolkové země a regiony',
    'S1313': 'Místní vláda (kraje a obce)',
    'S1314': 'Fondy sociálního zabezpečení',
}
SUBSECTOR_ITEMS = [
    ('TR', 'Příjmy celkem'),
    ('D2REC', 'Daně z výroby a dovozu'),
    ('D5REC', 'Běžné daně z příjmů a jmění'),
    ('D61REC', 'Čisté sociální příspěvky'),
    ('D7REC', 'Ostatní přijaté běžné transfery'),
    ('D73REC', 'Běžné transfery od jiných vládních úrovní'),
    ('TE', 'Výdaje celkem'),
    ('D1PAY', 'Náhrady zaměstnancům'),
    ('D62PAY', 'Sociální dávky jiné než naturální sociální transfery'),
    ('P51G', 'Hrubá tvorba fixního kapitálu'),
    ('D41PAY', 'Placené úroky'),
    ('D7PAY', 'Ostatní vyplacené běžné transfery'),
    ('D73PAY', 'Běžné transfery jiným vládním úrovním'),
    ('B9', 'Saldo (čisté půjčky / výpůjčky)'),
]

# Konsolidovaný hrubý dluh podle nástrojů. Ukládá se do sady gov_10dd_edpt1 vedle salda B9.
DEBT_ITEMS = [
    ('GD', 'Konsolidovaný hrubý dluh (maastrichtský)'),
    ('GD_F2', 'Oběživo a vklady'),
    ('GD_F3', 'Dluhové cenné papíry'),
    ('GD_F31', 'Krátkodobé dluhové cenné papíry'),
    ('GD_F32', 'Dlouhodobé dluhové cenné papíry'),
    ('GD_F4', 'Úvěry'),
    ('GD_F41', 'Krátkodobé úvěry'),
    ('GD_F42', 'Dlouhodobé úvěry'),
]
DEBT_CHECKS = [('GD', ['GD_F2', 'GD_F3', 'GD_F4']), ('GD_F3', ['GD_F31', 'GD_F32']), ('GD_F4', ['GD_F41', 'GD_F42'])]

HOLDERS = [
    ('S1_S2', 'Dluh celkem'),
    ('S1', 'Tuzemští držitelé'),
    ('S12', 'Finanční instituce'),
    ('S121', 'Centrální banka'),
    ('S122_S123', 'Banky a ostatní instituce přijímající vklady'),
    ('S124-S129', 'Ostatní finanční instituce (fondy, pojišťovny, penzijní fondy)'),
    ('S11_S14_S15', 'Podniky, domácnosti a neziskové instituce'),
    ('S11', 'Nefinanční podniky'),
    ('S14_S15', 'Domácnosti a neziskové instituce'),
    ('S2', 'Zahraničí'),
]

INSTRUMENTS = [
    ('F', 'Celkem'),
    ('F1', 'Měnové zlato a zvláštní práva čerpání'),
    ('F2', 'Oběživo a vklady'),
    ('F3', 'Dluhové cenné papíry'),
    ('F4', 'Úvěry'),
    ('F5', 'Účasti a akcie či podíly investičních fondů'),
    ('F6', 'Pojištění, penzijní a standardizované záruky'),
    ('F7', 'Finanční deriváty a opce zaměstnanců'),
    ('F8', 'Ostatní pohledávky a závazky'),
]
POSITIONS = {'ASS': 'Finanční aktiva', 'LIAB': 'Finanční závazky'}

GUARANTEES = [
    ('FGT', 'Záruky celkem'),
    ('FGO_T', 'Jednorázové záruky'),
    ('FGO_PC', 'z toho za veřejné podniky'),
    ('FGST', 'Standardizované záruky'),
]
GUARANTEE_SUBSECTORS = ('S1311', 'S1312', 'S1313')


def _subsector_items():
    return [(f'{s}.{code}', {'sector': s, 'na_item': code}, f'{level}: {name}')
            for s, level in SUBSECTORS.items() for code, name in SUBSECTOR_ITEMS]


def _financial_items():
    items = [('BF90', {'finpos': 'LIAB', 'na_item': 'BF90'}, 'Čisté finanční jmění (aktiva minus závazky)')]
    for position, label in POSITIONS.items():
        items += [(f'{position}.{code}', {'finpos': position, 'na_item': code}, f'{label}: {name}')
                  for code, name in INSTRUMENTS]
    return items


def _financial_checks():
    checks = [('BF90', ['ASS.F', '-LIAB.F'])]
    for position in POSITIONS:
        checks.append((f'{position}.F', [f'{position}.{code}' for code, _ in INSTRUMENTS[1:]]))
    return checks


DETAILS = {
    'gov_10a_main_sub': {
        'table': 'gov_10a_main',
        'filters': {'na_item': [code for code, _ in SUBSECTOR_ITEMS], 'sector': list(SUBSECTORS)},
        'items': _subsector_items(),
        'levels': list(SUBSECTORS),
        'checks': [(f'{s}.B9', [f'{s}.TR', f'-{s}.TE']) for s in SUBSECTORS],
        'total': 'S1311.TE',
        'metadata': 'gov_10a_main',
        'name': 'Vládní úrovně',
        'note': ('Hlavní položky účtů za ústřední vládu (S1311), spolkové země (S1312), místní vládu (S1313) '
                 'a fondy sociálního zabezpečení (S1314). Každá úroveň je konsolidovaná jen uvnitř sebe, '
                 'proto součet úrovní není roven celku S13: převody mezi úrovněmi (D73 a kapitálové transfery) '
                 'se v celku vzájemně vyruší. Chybí-li stát celá úroveň (spolkové země mají jen federace), '
                 'její kódy se neuloží.'),
    },
    'gov_10dd_ggd': {
        'table': 'gov_10dd_ggd',
        'filters': {'na_item': 'GD', 'sector': 'S13', 'maturity': 'TOTAL', 'sector2': [code for code, _ in HOLDERS]},
        'items': [(code, {'sector2': code}, name) for code, name in HOLDERS],
        'checks': [('S1_S2', ['S1', 'S2']), ('S1', ['S12', 'S11_S14_S15']), ('S12', ['S121', 'S122_S123', 'S124-S129']),
                   ('S11_S14_S15', ['S11', 'S14_S15'])],
        'total': 'S1_S2',
        'metadata': 'gov_10dd_sgd',
        'name': 'Kdo drží vládní dluh',
        'note': ('Konsolidovaný hrubý dluh S13 v nominální hodnotě na konci roku podle sektoru držitele. '
                 'Všech 27 států EU a Norsko vykazují od roku 2022, dříve jen část států (2015 až 2019 sedm). '
                 'Některé státy (například Německo) uvádějí jen souhrn podniků a domácností S11_S14_S15 bez rozdělení.'),
    },
    'gov_10a_ggfa': {
        'table': 'gov_10a_ggfa',
        'filters': {'sector': 'S13', 'sector2': 'S1_S2', 'co_nco': 'CO', 'stk_flow': 'STK',
                    'na_item': ['BF90', *(code for code, _ in INSTRUMENTS)]},
        'items': _financial_items(),
        'checks': _financial_checks(),
        'zero_flags': 'm',
        'total': 'BF90',
        'metadata': 'gov_10q_ggfa',
        'name': 'Finanční aktiva a závazky',
        'note': ('Konsolidované stavy finančních aktiv a závazků S13 na konci roku v tržní hodnotě. '
                 'Závazky zahrnují i ostatní závazky (F8) a deriváty, proto se liší od maastrichtského dluhu '
                 '(nominální hodnota, jen F2, F3 a F4). Nástroj, který stát nevykazuje (příznak m), se v kontrole '
                 'součtu počítá jako nula.'),
    },
    'gov_cl_guar': {
        'table': 'gov_cl_guar',
        'filters': {'na_item': [code for code, _ in GUARANTEES], 'sector': ['S13', *GUARANTEE_SUBSECTORS]},
        'units': ['MIO_NAC'],
        'rateFrom': ('gov_10dd_edpt1', 'GD'),
        'items': [(code, {'sector': 'S13', 'na_item': code}, name) for code, name in GUARANTEES]
                 + [(f'{s}.FGT', {'sector': s, 'na_item': 'FGT'}, f'{SUBSECTORS[s]}: záruky celkem')
                    for s in GUARANTEE_SUBSECTORS],
        'levels': list(GUARANTEE_SUBSECTORS),
        'checks': [('FGT', ['FGO_T', 'FGST'])],
        'total': 'FGT',
        'metadata': 'gov_cl',
        'name': 'Záruky vládních institucí',
        'note': ('Stav poskytnutých záruk na konci roku (podmíněné závazky mimo dluh). Eurostat sadu vydává '
                 'jen v národní měně; částka v eurech je přepočtena stejným kurzem ke konci roku, jakým Eurostat '
                 'převedl dluh GD v gov_10dd_edpt1 téhož státu a roku (poměr MIO_EUR/MIO_NAC). Rok 2025 '
                 'Eurostat zveřejní později než dluh a saldo.'),
    },
}


# Toky z a do rozpočtu EU: řádky s protistranou S212 (instituce EU) v tabulce gov_10a_main za S13,
# kterou import už stahuje celou. Odvod vlastních zdrojů D76PAY je ve stromu výdajů.
EU_FLOWS = [
    ('D3REC_S212', 'Dotace přijaté od institucí EU'),
    ('D7REC_S212', 'Ostatní běžné transfery přijaté od institucí EU'),
    ('D74REC_S212', 'z toho běžná mezinárodní spolupráce od institucí EU'),
    ('D9REC_S212', 'Kapitálové transfery přijaté od institucí EU'),
    ('D74PAY_S212', 'Běžná mezinárodní spolupráce placená institucím EU'),
    ('D9PAY_S212', 'Kapitálové transfery placené institucím EU'),
]


def units_for(source):
    return DETAILS.get(source, {}).get('units', ['MIO_EUR', 'MIO_NAC'])


def observation(cube, source, coords, rate=None):
    """Buňka ve tvaru ostatních sad; sada jen v národní měně dostane eura přepočtená poměrem `rate`."""
    units = units_for(source)
    found = [cube.observation(unit=u, **coords) for u in units]
    if units == ['MIO_NAC']:
        national, national_flag = found[0]
        eur = round(national * rate, 6) if national is not None and rate else None
        found = [(eur, national_flag), (national, national_flag)]
    (eur, eur_flag), (national, national_flag) = found
    if eur is None and national is None and not eur_flag and not national_flag:
        return None
    cell = [eur, national]
    if eur_flag or national_flag:
        cell.extend([eur_flag, national_flag])
    return cell


def detail_cells(source, cube, year, geo, rate=None):
    spec = DETAILS[source]
    cells = {}
    for code, coords, _ in spec['items']:
        cell = observation(cube, source, {'time': year, 'geo': geo, **coords}, rate)
        if cell is not None:
            cells[code] = cell
    # Úroveň, kterou stát nemá (jen příznaky bez čísel), se vynechá celá.
    for level in spec.get('levels', ()):
        codes = [c for c in cells if c.startswith(level + '.')]
        if not any(cells[c][0] is not None or cells[c][1] is not None for c in codes):
            for c in codes:
                del cells[c]
    return cells


def check_cells(source, cells):
    """Buňky pro kontrolu součtů: položka, kterou stát nevykazuje (příznak m), se počítá jako nula."""
    zero = DETAILS[source].get('zero_flags', '')
    if not zero:
        return cells
    return {code: ([0, 0] if cell[0] is None and cell[1] is None and set(''.join(cell[2:])) <= set(zero) else cell)
            for code, cell in cells.items()}


def source_info(source):
    spec = DETAILS[source]
    return {'name': spec['name'], 'note': spec['note'], 'table': spec['table'],
            'items': {code: name for code, _, name in spec['items']}}
