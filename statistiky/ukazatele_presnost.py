"""Display precision and shared quality flags of catalogue indicators.

Both are derived from the published values, so they always match the snapshot:
- ``decimals``: how many decimal places the site shows (negative = rounded to tens, hundreds...).
  CSV downloads keep full precision.
- ``commonFlags`` and ``flagNote``: flags carried by every observation of a series (for example
  ``e`` for the modelled ILO unemployment). The site explains them once with the indicator
  instead of on every row.
"""

# Units shown with a fixed number of decimal places. Percentages default to one place.
UNIT_DECIMALS = {
    'mezinárodní $': -2, 'USD': -2, 'EUR/rok': -2, 'mld. USD': 0, 'osob': 0, 'os./km²': 0,
    'index 0–1': 3, 'index 0–100': 1, 'dětí/ženu': 2, 'mil. lidí': 2, 't CO₂ na obyvatele': 2,
}

# Who produces the estimate when every value of a series is flagged as one.
ESTIMATE_NOTES = {
    'SL.UEM.TOTL.ZS': 'Modelový odhad Mezinárodní organizace práce. Odhad je i tam, kde stát vlastní šetření pracovních sil má.',
    'SDG_1041_NOC_RT': 'Modelový odhad Mezinárodní organizace práce.',
    'WPP': 'Odhad OSN, World Population Prospects 2024.',
}


def decimals(unit):
    return UNIT_DECIMALS.get(unit, 1)


def common_flags(code, series):
    shared = None
    for states in series.values():
        for cells in states.values():
            cell = cells.get(code)
            if cell is None:
                continue
            flags = set(cell[1]) if len(cell) > 1 else set()
            shared = flags if shared is None else shared & flags
            if not shared:
                return ''
    return ''.join(sorted(shared or ()))


def flag_note(source, flags):
    if 'e' not in flags:
        return ''
    return ESTIMATE_NOTES.get(source) or ESTIMATE_NOTES.get(source.split('_')[0]) or 'Všechny hodnoty jsou odhady zdroje.'


def annotate(items, series):
    for item in items:
        item['decimals'] = decimals(item['unit'])
        flags = common_flags(item['code'], series)
        if flags:
            item['commonFlags'] = flags
            item['flagNote'] = flag_note(item['sourceCode'], flags)
        else:
            item.pop('commonFlags', None)
            item.pop('flagNote', None)
    return items
