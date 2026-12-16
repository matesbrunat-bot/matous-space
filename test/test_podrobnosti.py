import sys
import unittest
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
from eurostat import Cube, source_url
from import_finance import check_sum, detail_tolerance, verify_dataset
from podrobnosti import DETAILS, check_cells, detail_cells


def cube(dims, values, flags=None, geo=('CZ',), units=('MIO_EUR', 'MIO_NAC')):
    """JSON-stat cube for one year. `values` maps a tuple of codes in `dims` order to the amount in EUR;
    the national amount is 25 times larger."""
    names = [*dims, 'unit', 'geo', 'time', 'freq']
    codes = [*dims.values(), list(units), list(geo), ['2025'], ['A']]
    data = {'value':{}, 'status':{}}
    for i, combo in enumerate(product(*codes)):
        key, unit = combo[:len(dims)], combo[len(dims)]
        if key in values:
            data['value'][str(i)] = values[key] * (1 if unit == 'MIO_EUR' else 25)
        if key in (flags or {}):
            data['status'][str(i)] = flags[key]
    return Cube({'updated':'2026-12-16', 'id':names, 'size':[len(c) for c in codes],
                 'dimension':{n:{'category':{'index':c}} for n, c in zip(names, codes)}, **data})


def verify(source, cells):
    return sum(check_sum(check_cells(source, cells), total, parts, detail_tolerance(parts), source)
               for total, parts in DETAILS[source]['checks'])


class SubsectorTest(unittest.TestCase):
    SOURCE = 'gov_10a_main_sub'

    def subsectors(self, values, flags=None):
        return cube({'sector':['S1311', 'S1312', 'S1313', 'S1314'], 'na_item':['TR', 'TE', 'B9']}, values, flags)

    def test_query_reads_main_accounts_by_level(self):
        url = source_url(self.SOURCE)
        self.assertIn('/gov_10a_main?', url)
        for sector in ('S1311', 'S1312', 'S1313', 'S1314'):
            self.assertIn('sector=' + sector, url)
        self.assertNotIn('sector=S13&', url)

    def test_codes_join_level_and_item_and_missing_levels_are_dropped(self):
        values = {('S1311', 'TR'):100, ('S1311', 'TE'):120, ('S1311', 'B9'):-20,
                  ('S1313', 'TR'):50, ('S1313', 'TE'):45, ('S1313', 'B9'):5}
        flags = {('S1312', item):'m' for item in ('TR', 'TE', 'B9')} | {('S1314', 'TR'):'c'}
        cells = detail_cells(self.SOURCE, self.subsectors(values, flags), '2025', 'CZ')
        self.assertEqual(cells['S1311.TR'], [100, 2500])
        self.assertEqual(cells['S1313.B9'], [5, 125])
        # A state without regions has no S1312 codes at all; a confidential cell keeps its flag.
        self.assertFalse(any(code.startswith('S1312.') for code in cells))
        self.assertNotIn('S1314.TR', cells)
        self.assertEqual(verify(self.SOURCE, cells), 2)

    def test_balance_must_equal_revenue_minus_expenditure(self):
        values = {('S1311', 'TR'):100, ('S1311', 'TE'):120, ('S1311', 'B9'):-25}
        cells = detail_cells(self.SOURCE, self.subsectors(values), '2025', 'CZ')
        with self.assertRaises(ValueError):
            verify(self.SOURCE, cells)

    def test_supplementary_table_may_miss_non_eu_states(self):
        from eurostat import EU27
        values = {('S1311', 'TR'):1}
        dims = {'sector':['S1311', 'S1312', 'S1313', 'S1314'], 'na_item':['TR', 'TE', 'B9']}
        verify_dataset(self.SOURCE, cube(dims, values, geo=list(EU27)))
        with self.assertRaises(ValueError):
            verify_dataset(self.SOURCE, cube(dims, values, geo=['CZ', 'NO']))


if __name__ == '__main__':
    unittest.main()
