import contextlib
import io
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
from cekajici import MIN_COUNTRIES, PENDING, pending_indicators
from ukazatele import tax_burden
from ukazatele_katalog import CATALOG

ROOT = Path(__file__).resolve().parents[1]


def cube(dataset_dims, geos, years, value):
    """Minimal JSON-stat dataset in Eurostat's shape."""
    dims = {**dataset_dims, 'geo':geos, 'time':years}
    size = [len(v) for v in dims.values()]
    count = 1
    for n in size:
        count *= n
    return json.dumps({'class':'dataset', 'updated':'2026-12-01T11:00:00+0100', 'id':list(dims), 'size':size,
                       'dimension':{d:{'category':{'index':{k:i for i, k in enumerate(v)}}} for d, v in dims.items()},
                       'value':{str(i):value for i in range(count)}, 'status':{'0':'p'}}).encode()


class TaxBurdenTest(unittest.TestCase):
    def test_tax_quota_uses_taxes_share_of_revenue_times_revenue_ratio(self):
        meta = {'countries':[{'code':'CZ', 'eu':True}, {'code':'US', 'eu':False, 'profile':'oecd'},
                             {'code':'CN', 'eu':False, 'profile':'gfs'}],
                'sourceProfiles':{'oecd':{'prijmy':'DF_TABLE12_REV', 'dane':'DF_TABLE10'}, 'gfs':{'prijmy':'GFS_SOO'}}}
        data = {'2023':{'CZ':{'gov_10a_taxag':{'D2_D5_D91_D61_M_D995':[108861.6, 2613115.0]},
                              'gov_10a_main':{'TR':[128580.9, 3086456.0]}},
                        'US':{'DF_TABLE10':{'D2_D5_D91_D61_M_D995':[1, 6649772.7]},
                              'DF_TABLE12_REV':{'TR':[1, 8109276.3, '', 'p']}},
                        'CN':{'GFS_SOO':{'TR':[1, 100.0]}}}}
        series = {'2023':{'CZ':{'prijmy-hdp':[40.3]}, 'US':{'prijmy-hdp':[29.607188]}, 'CN':{'prijmy-hdp':[20.0]}}}
        tax_burden(series, meta, data)
        self.assertEqual(series['2023']['CZ']['danova-kvota'], [round(40.3 * 2613115.0 / 3086456.0, 1)])
        self.assertEqual(series['2023']['US']['danova-kvota'], [24.3, 'p'])
        self.assertNotIn('danova-kvota', series['2023']['CN'])

    def test_published_tax_quota_matches_budget_amounts(self):
        export = json.loads((ROOT / 'docs/statistiky/finance/finance-eu.json').read_text(encoding='utf-8'))
        item = next(i for i in export['indicators']['items'] if i['code'] == 'danova-kvota')
        self.assertEqual((item['topic'], item['unit']), ('dluh', '% HDP'))
        cz = export['data']['2023']['CZ']
        expected = export['indicatorData']['2023']['CZ']['prijmy-hdp'][0] * (
            cz['gov_10a_taxag']['D2_D5_D91_D61_M_D995'][1] / cz['gov_10a_main']['TR'][1])
        self.assertAlmostEqual(export['indicatorData']['2023']['CZ']['danova-kvota'][0], expected, delta=0.051)
        values = [c['danova-kvota'][0] for y in export['indicatorData'].values() for c in y.values() if 'danova-kvota' in c]
        self.assertGreater(len(values), 300)
        self.assertTrue(all(5 < v < 60 for v in values))


class PendingIndicatorsTest(unittest.TestCase):
    def test_blocked_source_stays_out_of_catalogue_without_stopping_import(self):
        def read(name, url):
            raise OSError('403 Forbidden')
        sources = {}
        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            cells, enabled = pending_indicators(sources, {'CZ'}, read)
        self.assertEqual((cells, enabled, sources), ([], {}, {}))
        self.assertIn('zůstává vypnutý', stderr.getvalue())

    def test_downloaded_series_is_enabled_and_scaled(self):
        geos = ['CZ', 'DE', 'AT', 'SK', 'PL', 'HU', 'FR', 'IT', 'ES', 'UK', 'EA20'][:MIN_COUNTRIES + 1]
        responses = {'cekajici-ilc_pnp3.json':cube({'freq':['A'], 'unit':['RAT'], 'sex':['T']}, geos, ['2023'], 0.58)}
        known = {'GB' if g == 'UK' else g for g in geos} - {'EA20'}
        with contextlib.redirect_stderr(io.StringIO()):
            cells, enabled = pending_indicators({}, known, lambda name, url: responses[name])
        self.assertEqual([row[0] for row in enabled['prace']], ['nahradovy-pomer'])
        self.assertIn(('2023', 'CZ', 'nahradovy-pomer', 58.0, 'p'), cells)
        self.assertIn('GB', {c[1] for c in cells})

    def test_unexpected_dimension_or_value_disables_series(self):
        geos = [f'X{i}' for i in range(MIN_COUNTRIES)]
        responses = {'cekajici-prc_hpi_a.json':cube({'freq':['A'], 'purchase':['TOTAL', 'DW_NEW'], 'unit':['RCH_A_AVG']}, geos, ['2023'], 5),
                     'cekajici-earn_nt_net.json':cube({'freq':['A'], 'currency':['EUR'], 'estruct':['NET'], 'ecase':['P1_NCH_AW100']},
                                                      geos, ['2023'], 1e9)}
        with contextlib.redirect_stderr(io.StringIO()):
            cells, enabled = pending_indicators({}, set(geos), lambda name, url: responses[name])
        self.assertEqual((cells, enabled), ([], {}))

    def test_pending_codes_do_not_clash_with_catalogue(self):
        published = {row[0] for rows in CATALOG.values() for row in rows}
        self.assertFalse({row[0] for row in PENDING} & published)
        self.assertTrue({row[1] for row in PENDING} <= CATALOG.keys())


if __name__ == '__main__':
    unittest.main()
