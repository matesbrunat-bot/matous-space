import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
from mezinarodni import COUNTRIES, flag_unreconciled_accounts, finalize_reporting_periods
from uloziste import DATA_DIR, SNAPSHOT, build_files, publish, references
from weo import actual_limit, reporting_period


class CountryStorageTest(unittest.TestCase):
    def test_indicator_can_open_a_year_before_any_budget(self):
        meta = {'countries':[{'code':'BR'}, {'code':'CZ'}], 'years':['2024'], 'defaultYear':'2024',
                'sources':{'accounts':{'coverageIndicator':'TR'}},
                'indicators':{'topics':{'dluh':'Dluh'}, 'items':[{'code':'dluh-hdp', 'topic':'dluh'}]}}
        budgets = {'2024':{'BR':{}, 'CZ':{'accounts':{'TR':[0,0]}}}}
        observations = {'2025':{'BR':{'dluh-hdp':[72, 'p']}}}
        finalize_reporting_periods(meta, budgets, observations)
        index, files = build_files(meta, budgets, observations)
        self.assertEqual(meta['years'], ['2024','2025'])
        self.assertEqual(meta['defaultYear'], '2024')
        self.assertEqual(meta['sources']['accounts']['coverage'], {'2024':1, '2025':0})
        self.assertEqual(json.loads(files[index['budgetYears']['2025']])['countries'], {'BR':{}, 'CZ':{}})
        country = json.loads(files[index['countries']['BR']['dluh']])
        comparison = json.loads(files[index['indicators']['dluh-hdp']])
        self.assertEqual(country['years']['2025']['dluh-hdp'], [72, 'p'])
        # Úvod potřebuje jen malý seznam států, ne celý katalog.
        self.assertEqual(json.loads(files[index['countryList']]), [{'code':'BR', 'name':'BR'}, {'code':'CZ', 'name':'CZ'}])
        self.assertIn(index['countryList'], references(index))
        self.assertEqual(comparison['years']['2025'], {'BR':[72, 'p']})

    def test_world_fiscal_labels_and_historical_cutoffs(self):
        for geo, months, label, cutoff in [
                ('BGD', 'July/June', 'july', 2025), ('BWA', 'April/March', 'april', 2024),
                ('MMR', 'April/March', 'myanmar', 2025), ('NPL', 'August/July', 'nepal', 2025),
                ('AFG', 'April/March', 'afghan-solar', 2024), ('RWA', 'June/May', 'weo-year', 2024)]:
            with self.subTest(country=geo):
                self.assertEqual(reporting_period(geo, months), label)
                self.assertEqual(actual_limit('FY2024/25', geo), cutoff)
                self.assertIsNone(actual_limit('0', geo))

    def test_published_profiles_and_comparisons_reconstruct_the_snapshot(self):
        source = json.loads(SNAPSHOT.read_bytes())
        index = json.loads((DATA_DIR / 'index.json').read_bytes())

        def read(name):
            body = (DATA_DIR / name).read_bytes()
            self.assertEqual(name.split('.')[-2], hashlib.sha256(body).hexdigest()[:24])
            return json.loads(body)

        budgets = source.pop('data')
        indicators = source.pop('indicatorData')
        self.assertEqual(read(index['catalog']), source)
        expected = {(year, geo, code): cell for year, states in indicators.items()
                    for geo, cells in states.items() for code, cell in cells.items()}
        observed = {}
        self.assertEqual(set(index['countries']), {c['code'] for c in source['countries']})
        topic_for = {r['code']: r['topic'] for r in source['indicators']['items']}
        for geo, topics in index['countries'].items():
            for topic, name in topics.items():
                sheet = read(name)
                self.assertEqual((sheet['country'], sheet['topic']), (geo, topic))
                if topic == 'rozpocet':
                    self.assertEqual(sheet['years'], {y: states[geo] for y, states in budgets.items() if geo in states})
                    continue
                for year, cells in sheet['years'].items():
                    for code, cell in cells.items():
                        self.assertEqual(topic_for[code], topic)
                        observed[year, geo, code] = cell
        self.assertEqual(observed, expected)
        compared = {}
        for code, name in index['indicators'].items():
            shared = read(name)
            self.assertEqual(shared['indicator'], code)
            for year, cells in shared['years'].items():
                compared.update({(year, geo, code): cell for geo, cell in cells.items()})
        self.assertEqual(compared, expected)
        self.assertEqual({y: read(name)['countries'] for y, name in index['budgetYears'].items()}, budgets)

    def test_revision_and_withdrawal_keep_one_previous_release(self):
        meta = {'countries':[{'code':'CZ'}, {'code':'IN'}], 'years':['2023'],
                'indicators':{'topics':{'zdravi':'Zdraví'}, 'items':[{'code':'podil', 'topic':'zdravi'}]}}
        budgets = {'2023':{'CZ':{}, 'IN':{}}}
        values = {'2023':{'CZ':{'podil':[0, 'p']}, 'IN':{'podil':[42]}}}
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)

            def release():
                index, assets = build_files(meta, budgets, values)
                publish(root, index, assets)
                return index

            first = release()
            unchanged = first['countries']['IN']['zdravi']
            self.assertEqual(release(), first)
            self.assertFalse((root / 'predchozi.json').exists())
            values['2023']['CZ']['podil'] = [0, 'r']
            second = release()
            self.assertEqual(json.loads((root / 'predchozi.json').read_bytes()), first)
            self.assertEqual(second['countries']['IN']['zdravi'], unchanged)
            self.assertNotEqual(first['indicators']['podil'], second['indicators']['podil'])
            self.assertTrue(all((root / name).exists() for name in references(first)))
            values['2023']['CZ'].clear()
            third = release()
            self.assertNotIn('zdravi', third['countries']['CZ'])
            self.assertNotIn('CZ', json.loads((root / third['indicators']['podil']).read_bytes())['years']['2023'])
            self.assertTrue(all((root / name).exists() for name in references(second)))
            self.assertFalse((root / first['countries']['CZ']['zdravi']).exists())
            values['2023']['CZ']['unknown'] = [1]
            with self.assertRaises(KeyError):
                release()
            self.assertEqual(json.loads((root / 'index.json').read_bytes()), third)


class OecdReconciliationTest(unittest.TestCase):
    def test_unreconciled_year_stays_with_flagged_balance(self):
        def accounts(revenue, expense, balance):
            return {'DF_TABLE12_REV':{'TR':[0, revenue]}, 'DF_TABLE12_EXP':{'TE':[0, expense]},
                    'DF_TABLE12_BAL':{'B9':[0, balance]}}
        data = {year:{geo:accounts(100, 120, -20) for geo, _, _ in COUNTRIES.values()} for year in ('2015', '2016')}
        data['2015']['MX'] = accounts(4299188.588, 5297291.18, -1008126.555)
        data['2015']['MX']['DF_TABLE12_BAL']['B9'] = [-1, -1008126.555, 'p', 'p']
        self.assertEqual(flag_unreconciled_accounts(data), [('MX', '2015')])
        self.assertEqual(data['2015']['MX']['DF_TABLE12_BAL']['B9'], [-1, -1008126.555, 'px', 'px'])
        self.assertEqual(data['2015']['MX']['DF_TABLE12_EXP']['TE'], [0, 5297291.18])
        self.assertEqual(data['2016']['MX']['DF_TABLE12_BAL']['B9'], [0, -20])

    def test_country_without_any_complete_year_still_fails(self):
        data = {'2015':{geo:{'DF_TABLE12_REV':{'TR':[0, 100]}, 'DF_TABLE12_EXP':{'TE':[0, 120]}}
                        for geo, _, _ in COUNTRIES.values()}}
        with self.assertRaisesRegex(ValueError, 'no complete'):
            flag_unreconciled_accounts(data)


if __name__ == '__main__':
    unittest.main()
