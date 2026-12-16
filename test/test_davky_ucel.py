import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
from eurostat import Cube, source_url
from import_finance import BENEFITS, add_benefit_functions, benefit_cells
from mezinarodni import add_oecd_benefits
from polozky import SOCIAL_BENEFIT_FUNCTIONS


def cube(values, flags=None):
    """JSON-stat cube for one country and year with D62 by COFOG code in EUR and national currency."""
    codes = ['TOTAL'] + sorted({c for _, parts, _ in SOCIAL_BENEFIT_FUNCTIONS for c in parts})
    data = {'value':{}, 'status':{}}
    for i, code in enumerate(codes):
        for j in range(2):
            if code in values:
                data['value'][str(i * 2 + j)] = values[code] * (1 if j == 0 else 25)
            if code in (flags or {}):
                data['status'][str(i * 2 + j)] = flags[code]
    return Cube({
        'updated':'2026-12-01', 'id':['cofog99', 'unit', 'geo', 'time'], 'size':[len(codes), 2, 1, 1],
        'dimension':{'cofog99':{'category':{'index':codes}}, 'unit':{'category':{'index':['MIO_EUR', 'MIO_NAC']}},
                     'geo':{'category':{'index':['CZ']}}, 'time':{'category':{'index':['2024']}}},
        **data})


class SocialBenefitPurposeTest(unittest.TestCase):
    def test_second_query_reads_the_cofog_table(self):
        self.assertIn('/gov_10a_exp?', source_url(BENEFITS))
        self.assertIn('na_item=D62', source_url(BENEFITS))

    def test_rows_form_a_parallel_group_under_d62pay(self):
        section = {'rows':[{'code':'TE', 'parent':None}, {'code':'D62PAY', 'parent':'TE'},
                           {'code':'D621PAY', 'parent':'D62PAY'}, {'code':'D3PAY', 'parent':'TE'}]}
        add_benefit_functions(section, cube({'TOTAL':1}))
        codes = [r['code'] for r in section['rows']]
        self.assertEqual(codes[:3], ['TE', 'D62PAY', 'D621PAY'])
        self.assertEqual(codes[-1], 'D3PAY')
        self.assertTrue(all(r['group'] == 'ucel' and r['parent'] == 'D62PAY' for r in section['rows'][3:-1]))
        self.assertEqual(section['groups'][0]['parent'], 'D62PAY')

    def test_other_purposes_add_up_and_missing_divisions_count_as_zero(self):
        cells, total, parts = benefit_cells(cube({'TOTAL':100, 'GF1002':60, 'GF07':30, 'GF09':6, 'GF04':4},
                                                 {'GF01':'m'}), '2024', 'CZ')
        self.assertEqual(total, [100, 2500])
        self.assertEqual(cells['D62PAY_GF1002'], [60, 1500])
        self.assertEqual(cells['D62PAY_OST'][:2], [10, 250])
        self.assertEqual(cells['D62PAY_OST'][2:], ['m', 'm'])
        self.assertNotIn('D62PAY_GF1001', cells)
        self.assertEqual(parts['D62PAY_OST'], 8)


class Rates:
    def observation(self, **_):
        return 2, ''


def oecd_csv(rows):
    head = 'REF_AREA,TRANSACTION,SECTOR,UNIT_MEASURE,ACCOUNTING_ENTRY,EXPENDITURE,TIME_PERIOD,OBS_VALUE,UNIT_MULT'
    return '\n'.join([head] + [f'{a},D62,S13,XDC,D,{f},2024,{v},6' for a, f, v in rows]).encode()


class OecdSocialBenefitTest(unittest.TestCase):
    def test_only_complete_breakdowns_close_to_d62pay_are_published(self):
        rows = [('GBR', '_T', 100), ('GBR', 'GF1002', 60), ('GBR', 'GF1001', 30), ('GBR', 'GF09', 10),
                # Chile reports division 10 without its groups.
                ('CHL', '_T', 100), ('CHL', 'GF10', 95), ('CHL', 'GF07', 5),
                # Australia's table 11 total is far from D62PAY in table 12.
                ('AUS', '_T', 130), ('AUS', 'GF1002', 130)]
        data = {'2024':{geo:{'DF_TABLE12_EXP':{'D62PAY':[50, 100]}} for geo in ('GB', 'CL', 'AU')}}
        meta = {'sections':[{'id':'vydaje', 'groups':[{'id':'ucel', 'parent':'D62PAY'}]}]}
        add_oecd_benefits(meta, data, lambda name, url: oecd_csv(rows), Rates())
        gb = data['2024']['GB']['DF_TABLE12_EXP']
        self.assertEqual(gb['D62PAY_GF1002'], [30, 60])
        self.assertEqual(gb['D62PAY_OST'], [5, 10])
        self.assertEqual(list(data['2024']['CL']['DF_TABLE12_EXP']), ['D62PAY'])
        self.assertEqual(list(data['2024']['AU']['DF_TABLE12_EXP']), ['D62PAY'])
        self.assertEqual(meta['sections'][0]['groups'][0]['sources'], {'DF_TABLE12_EXP':'DF_TABLE11'})


if __name__ == '__main__':
    unittest.main()
