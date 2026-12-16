import sys
import unittest
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
from eurostat import Cube, source_url
from import_finance import EDP, add_details, check_sum, consistency_checks, detail_tolerance, verify_dataset
from podrobnosti import DETAILS, EU_FLOWS, check_cells, detail_cells
from polozky import REVENUE, SPENDING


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


class DebtAndAssetsTest(unittest.TestCase):
    def test_debt_by_instrument_is_read_with_the_edp_balance(self):
        url = source_url(EDP)
        for code in ('na_item=B9', 'na_item=GD&', 'na_item=GD_F31', 'na_item=GD_F42'):
            self.assertIn(code, url)
        self.assertIn((EDP, 'GD', ['GD_F2', 'GD_F3', 'GD_F4']), consistency_checks([]))

    def test_holders_add_up_to_the_debt(self):
        holders = ['S1_S2', 'S1', 'S12', 'S121', 'S122_S123', 'S124-S129', 'S11_S14_S15', 'S11', 'S14_S15', 'S2']
        values = {('S1_S2',):100, ('S1',):70, ('S12',):60, ('S121',):0, ('S122_S123',):40, ('S124-S129',):20,
                  ('S11_S14_S15',):10, ('S2',):30}
        cells = detail_cells('gov_10dd_ggd', cube({'sector2':holders}, values), '2025', 'CZ')
        self.assertEqual(cells['S2'], [30, 750])
        # Households and corporations reported only together: that check is skipped, the others hold.
        self.assertEqual(verify('gov_10dd_ggd', cells), 3)
        values[('S2',)] = 35
        with self.assertRaises(ValueError):
            verify('gov_10dd_ggd', detail_cells('gov_10dd_ggd', cube({'sector2':holders}, values), '2025', 'CZ'))

    def test_net_worth_and_unreported_instruments_count_as_zero(self):
        instruments = ['BF90', 'F', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8']
        values = {('ASS', 'F'):30, ('ASS', 'F2'):20, ('ASS', 'F5'):10, ('LIAB', 'F'):50, ('LIAB', 'F3'):50,
                  ('LIAB', 'BF90'):-20}
        values |= {(p, c):0 for p in ('ASS', 'LIAB') for c in ('F3', 'F4', 'F6', 'F7', 'F8', 'F2', 'F5') if (p, c) not in values}
        flags = {('ASS', 'F1'):'m', ('LIAB', 'F1'):'m'}
        data = cube({'finpos':['ASS', 'LIAB'], 'na_item':instruments}, values, flags)
        cells = detail_cells('gov_10a_ggfa', data, '2025', 'CZ')
        self.assertEqual(cells['BF90'], [-20, -500])
        self.assertEqual(cells['ASS.F1'], [None, None, 'm', 'm'])
        self.assertEqual(verify('gov_10a_ggfa', cells), 3)

    def test_guarantees_in_national_currency_get_the_year_end_debt_rate(self):
        self.assertIn('unit=MIO_NAC', source_url('gov_cl_guar'))
        self.assertNotIn('unit=MIO_EUR', source_url('gov_cl_guar'))
        values = {('S13', 'FGT'):4, ('S13', 'FGO_T'):4, ('S13', 'FGST'):0, ('S1311', 'FGT'):3, ('S1313', 'FGT'):1}
        flags = {('S1312', 'FGT'):'m'}
        data = cube({'sector':['S13', 'S1311', 'S1312', 'S1313'], 'na_item':['FGT', 'FGO_T', 'FGST']}, values, flags,
                    units=('MIO_NAC',))
        country = {EDP:{'GD':[10, 250]}}
        sources = {'gov_cl_guar':{'coverage':{'2025':0}}}
        add_details(country, {'gov_cl_guar':data}, '2025', 'CZ', sources)
        cells = country['gov_cl_guar']
        # The cube multiplies national amounts by 25; the debt gives 10 EUR for 250 national units.
        self.assertEqual(cells['FGT'], [4.0, 100])
        self.assertEqual(cells['S1311.FGT'], [3.0, 75])
        self.assertNotIn('S1312.FGT', cells)
        self.assertEqual(sources['gov_cl_guar']['coverage']['2025'], 1)
        self.assertEqual(verify('gov_cl_guar', cells), 1)


class EuFlowsTest(unittest.TestCase):
    def test_eu_rows_are_extra_codes_of_the_main_accounts(self):
        tree = {code for code, _, _ in REVENUE + SPENDING}
        for code, name in EU_FLOWS:
            self.assertTrue(code.endswith('_S212'), code)
            self.assertNotIn(code, tree)
            self.assertTrue(name)
        # The main accounts are read without an item filter, so the EU rows need no new query.
        self.assertNotIn('na_item', source_url('gov_10a_main'))


if __name__ == '__main__':
    unittest.main()
