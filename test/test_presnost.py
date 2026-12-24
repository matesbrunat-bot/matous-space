import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'statistiky'))
from ukazatele_presnost import UNIT_DECIMALS, annotate, decimals
from uloziste import SNAPSHOT


class IndicatorPrecisionTest(unittest.TestCase):
    def test_common_flag_is_kept_only_when_every_value_has_it(self):
        items = [{'code':'a', 'unit':'% HDP', 'sourceCode':'SL.UEM.TOTL.ZS'}, {'code':'b', 'unit':'mezinárodní $', 'sourceCode':'X'}]
        series = {'2024':{'CZ':{'a':[2.8, 'e'], 'b':[49292.49, 'e']}, 'IN':{'a':[4.2, 'ep'], 'b':[10000.0]}}}
        annotate(items, series)
        self.assertEqual(items[0]['commonFlags'], 'e')
        self.assertIn('Mezinárodní organizace práce', items[0]['flagNote'])
        self.assertNotIn('commonFlags', items[1])
        self.assertEqual([items[0]['decimals'], items[1]['decimals']], [1, -2])
        self.assertEqual(decimals('index 0–1'), 3)

    def test_snapshot_carries_precision_and_build_date(self):
        meta = json.loads(SNAPSHOT.read_bytes())
        self.assertRegex(meta['generated'], r'^\d{4}-\d{2}-\d{2}$')
        items = {item['code']: item for item in meta['indicators']['items']}
        self.assertTrue(all(isinstance(item.get('decimals'), int) for item in items.values()))
        # Přejmenovaná jednotka by jinak tiše spadla na výchozí jedno místo.
        self.assertLessEqual(UNIT_DECIMALS.keys(), {item['unit'] for item in items.values()})
        self.assertEqual(items['nezamestnanost'].get('commonFlags'), 'e')
        self.assertNotIn('commonFlags', items['dluh-hdp'])
        index = json.loads((SNAPSHOT.parents[1] / 'data' / 'v1' / 'index.json').read_bytes())
        self.assertEqual(index['generated'], meta['generated'])


if __name__ == '__main__':
    unittest.main()
