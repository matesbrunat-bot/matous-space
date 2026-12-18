import contextlib
import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
import zaloha
from cekajici import MIN_COUNTRIES, pending_indicators
from mezinarodni import budget_source
from zaloha import Previous, RangeCheck, download_allowed, download_failed, merge_series


def quiet():
    return contextlib.redirect_stdout(io.StringIO())


class RangeCheckTest(unittest.TestCase):
    def test_isolated_outliers_are_left_out_and_many_reject_the_series(self):
        check = RangeCheck('WDI X', 0, 100)
        values = [check.accepts(v, f'C{i}') for i, v in enumerate([5.0] * 300 + [1e10, float('nan')])]
        self.assertEqual(values.count(False), 2)
        with quiet() as out:
            check.close()
        self.assertIn('C300 value 10000000000.0 outside 0–100', out.getvalue())
        few = RangeCheck('WDI X', 0, 100)
        for value in [5.0] * 50 + [500.0]:
            few.accepts(value, 'CZ/2024')
        with self.assertRaisesRegex(ValueError, '1 values outside'):
            few.close()
        many = RangeCheck('WDI X', 0, 100)
        for value in [5.0] * 10000 + [-1.0] * 4:
            many.accepts(value, 'CZ/2024')
        with self.assertRaisesRegex(ValueError, '4 values outside'):
            many.close()

    def test_exclusive_range_rejects_the_bounds(self):
        check = RangeCheck('hodiny', 0, 100, inclusive=False)
        self.assertFalse(check.accepts(0.0, 'CZ'))
        self.assertTrue(check.accepts(37.5, 'CZ'))


class PreviousExportTest(unittest.TestCase):
    SNAPSHOT = {
        'countries':[{'code':'CZ'}, {'code':'US'}, {'code':'CN'}],
        'sources':{'gov_10a_main':{'provider':'Eurostat'}, 'GFS_SOO':{'provider':'MMF', 'coverageIndicator':'TR'}},
        'sections':[{'id':'vydaje', 'groups':[{'id':'ucel', 'sources':{'DF_TABLE12_EXP':'DF_TABLE11'}}]},
                    {'id':'gfs_prijmy', 'rows':[]}],
        'sourceProfiles':{'gfs':{'prijmy':'GFS_SOO'}},
        'indicators':{'sources':{'NY.GDP':{'updated':'2026-11-11'}, 'WEO_GDP':{}},
                      'weo':{'US':{'dluh-hdp':{'period':'calendar'}, 'saldo-hdp':{'period':'calendar'}}}},
        'data':{'2024':{'CZ':{'gov_10a_main':{'TR':[1, 25]}}, 'CN':{'GFS_SOO':{'TR':[2, 16]}}}},
        'indicatorData':{'2024':{'CZ':{'hdp':[300.0], 'dluh-hdp':[43.1, 'p']}, 'US':{'dluh-hdp':[120.0]}}},
    }

    def test_series_sources_and_periods_are_copies_of_the_previous_export(self):
        previous = Previous(json.loads(json.dumps(self.SNAPSHOT)))
        self.assertEqual(previous.series(['dluh-hdp'], {'CZ'}), {'2024':{'CZ':{'dluh-hdp':[43.1, 'p']}}})
        self.assertEqual(previous.indicator_sources(['NY.GDP', 'missing']), {'NY.GDP':{'updated':'2026-11-11'}})
        self.assertEqual(previous.periods(['dluh-hdp']), {'US':{'dluh-hdp':{'period':'calendar'}}})
        restored = previous.series(['hdp'])
        restored['2024']['CZ']['hdp'][0] = 0
        self.assertEqual(previous.indicators['2024']['CZ']['hdp'], [300.0])

    def test_missing_previous_export_gives_an_empty_fallback(self):
        with quiet() as out:
            previous = Previous.load(Path('/neexistuje/finance-eu.json'))
        self.assertIn('Chybí předchozí export', out.getvalue())
        self.assertEqual((previous.series(['hdp']), previous.data), ({}, {}))

    def test_merge_refuses_duplicate_observations(self):
        series = {'2024':{'CZ':{'hdp':[1]}}}
        merge_series(series, {'2024':{'CZ':{'dluh-hdp':[2]}, 'SK':{'hdp':[3]}}})
        self.assertEqual(series, {'2024':{'CZ':{'hdp':[1], 'dluh-hdp':[2]}, 'SK':{'hdp':[3]}}})
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            merge_series(series, {'2024':{'CZ':{'hdp':[4]}}})

    def test_failed_budget_source_restores_its_part_and_leaves_no_partial_result(self):
        previous = Previous(json.loads(json.dumps(self.SNAPSHOT)))
        meta = {'countries':[{'code':'CZ'}], 'sources':{'gov_10a_main':{'provider':'Eurostat'}},
                'sections':[{'id':'vydaje', 'groups':[{'id':'ucel'}]}], 'sourceProfiles':{}}
        data = {'2024':{'CZ':{'gov_10a_main':{'TR':[1, 25]}}}}

        def broken(staged_meta, staged_data):
            staged_meta['countries'].append({'code':'XX'})
            staged_data.setdefault('2024', {})['XX'] = {'GFS_SOO':{'TR':[0, 0]}}
            raise RuntimeError('HTTP Error 503')

        parts = dict(countries=['CN'], flows=['GFS_SOO'], sections=['gfs_prijmy'], profiles=['gfs'])
        with quiet() as out:
            self.assertFalse(budget_source(meta, data, 'MMF: GFS', broken, parts, previous))
        self.assertIn('::warning title=Zdroj zůstává z předchozího vydání::MMF: GFS: RuntimeError: HTTP Error 503',
                      out.getvalue())
        self.assertEqual([c['code'] for c in meta['countries']], ['CZ', 'CN'])
        self.assertEqual(meta['sources']['GFS_SOO'], {'provider':'MMF', 'coverageIndicator':'TR'})
        self.assertEqual([s['id'] for s in meta['sections']], ['vydaje', 'gfs_prijmy'])
        self.assertEqual(meta['sourceProfiles'], {'gfs':{'prijmy':'GFS_SOO'}})
        self.assertEqual(data, {'2024':{'CZ':{'gov_10a_main':{'TR':[1, 25]}}, 'CN':{'GFS_SOO':{'TR':[2, 16]}}}})

        def working(staged_meta, staged_data):
            staged_meta['countries'].append({'code':'CN'})
            staged_data['2025'] = {'CN':{'GFS_SOO':{'TR':[3, 20]}}}

        meta = {'countries':[{'code':'CZ'}], 'sources':{}, 'sections':[], 'sourceProfiles':{}}
        data = {'2024':{'CZ':{}}}
        self.assertTrue(budget_source(meta, data, 'MMF: GFS', working, parts, previous))
        self.assertEqual([c['code'] for c in meta['countries']], ['CZ', 'CN'])
        self.assertEqual(data['2025'], {'CN':{'GFS_SOO':{'TR':[3, 20]}}})

    def test_published_pending_indicator_keeps_its_previous_data(self):
        geos = {f'X{i}' for i in range(MIN_COUNTRIES)}
        snapshot = {'indicators':{'sources':{'ilc_pnp3':{'provider':'Eurostat', 'updated':'2026-11-01'}}},
                    'indicatorData':{'2023':{geo:{'nahradovy-pomer':[58.0, 'p']} for geo in geos}}}

        def read(name, url):
            raise OSError('HTTP Error 503: Service Unavailable')

        sources = {}
        with quiet(), contextlib.redirect_stderr(io.StringIO()):
            cells, enabled = pending_indicators(sources, geos, read, Previous(snapshot))
        self.assertEqual(sorted(cells), sorted(('2023', geo, 'nahradovy-pomer', 58.0, 'p') for geo in geos))
        self.assertEqual([row[0] for row in enabled['prace']], ['nahradovy-pomer'])
        self.assertEqual(sources, {'ilc_pnp3':{'provider':'Eurostat', 'updated':'2026-11-01'}})


class DownloadGuardTest(unittest.TestCase):
    def setUp(self):
        patcher = patch.multiple(zaloha, _clock=[], _slow={}, _unreachable={})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_a_host_where_two_downloads_failed_slowly_is_not_tried_again(self):
        with patch.object(zaloha.time, 'monotonic', return_value=1000.0):
            download_allowed('https://api.worldbank.org/v2/a')
            download_failed('https://api.worldbank.org/v2/a', 1000.0 - 30, 'HTTP Error 502')
            download_failed('https://api.worldbank.org/v2/b', 1000.0 - 400, 'timed out')
            download_allowed('https://api.worldbank.org/v2/c')
            download_failed('https://api.worldbank.org/v2/c', 1000.0 - 400, 'timed out')
            with self.assertRaisesRegex(RuntimeError, 'api.worldbank.org'):
                download_allowed('https://api.worldbank.org/v2/d')
            download_allowed('https://ec.europa.eu/eurostat/api')
            self.assertTrue(zaloha.failing_slowly(1000.0 - zaloha.SLOW_FAILURE - 1))
            self.assertFalse(zaloha.failing_slowly(1000.0 - 10))

    def test_downloads_stop_when_the_time_budget_is_spent(self):
        with patch.object(zaloha.time, 'monotonic', return_value=0.0):
            download_allowed('https://ec.europa.eu/a')
        with patch.object(zaloha.time, 'monotonic', return_value=zaloha.DOWNLOAD_BUDGET + 1.0), \
                self.assertRaisesRegex(RuntimeError, 'čas na stahování'):
            download_allowed('https://ec.europa.eu/b')
        with patch.object(zaloha.time, 'monotonic', return_value=zaloha.DOWNLOAD_BUDGET - 5.0), \
                patch.object(zaloha.time, 'sleep') as sleep:
            zaloha.pause(60)
        sleep.assert_called_once_with(5.0)


if __name__ == '__main__':
    unittest.main()
