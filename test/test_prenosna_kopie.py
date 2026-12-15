import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
from import_finance import OUTPUT, portable_view


class PortableViewTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / 'finance.html'
            portable_view(target, OUTPUT)
            cls.page = target.read_text(encoding='utf-8')

    def embedded(self, ident):
        match = re.search(r'<script type="application/json" id="' + ident + r'">(.*?)</script>', self.page, re.S)
        self.assertIsNotNone(match, ident)
        return json.loads(match[1])

    def test_map_and_globe_data_are_embedded(self):
        self.assertIn('features', self.embedded('globus-snapshot'))
        self.assertTrue(self.embedded('map-snapshot'))

    def test_page_loads_no_local_files(self):
        # Ze souboru file:// nejde nic dočíst: skripty i styly musí být vložené.
        self.assertEqual(re.findall(r'<script src="(?!https:)[^"]*"', self.page), [])
        self.assertEqual(re.findall(r'<link rel="stylesheet" href="(?!https:)[^"]*"', self.page), [])

    def test_lazy_chart_modules_are_embedded(self):
        # Online se moduly grafů stahují až podle potřeby; přenosná verze je musí mít všechny vložené.
        manifest = self.embedded('grafy-moduly')
        self.assertTrue(manifest['vlozeno'])
        names = [name.split('?')[0] for module in manifest['moduly'] for name in module['skripty']]
        self.assertIn('grafy/mapa.js', names)
        for name in names:
            source = (OUTPUT.parent / name).read_text(encoding='utf-8').replace('</script', '<\\/script')
            self.assertTrue(source[:400] in self.page, name)
        self.assertFalse('<meta name="grafy-styly">' in self.page)

    def test_logo_link_exists_for_offline_rewrite(self):
        self.assertIn('id="brand"', self.page)


if __name__ == '__main__':
    unittest.main()
