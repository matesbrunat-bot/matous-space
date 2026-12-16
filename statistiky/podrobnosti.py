"""Doplňkové tabulky Eurostatu pro Rozpočtovou knihu: vládní úrovně.

Každá sada má vlastní klíč zdroje v `data[rok][stát]`. Kód položky skládá souřadnice tabulky
do jednoho řetězce (například `S1311.TR`), aby buňka měla stejný tvar jako ostatní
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


def _subsector_items():
    return [(f'{s}.{code}', {'sector': s, 'na_item': code}, f'{level}: {name}')
            for s, level in SUBSECTORS.items() for code, name in SUBSECTOR_ITEMS]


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
}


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
