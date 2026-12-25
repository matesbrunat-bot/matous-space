import json
import os
import re
import unittest
import warnings
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1] / 'docs/statistiky'
DATA = DOCS / 'data/v1'
CZECH = re.compile('[ěščřžýáíéúůťďňó]', re.IGNORECASE)
# Pole, která čtenář vidí. U nich se kontrolují i texty bez diakritiky („osob“).
VISIBLE = {'name', 'unit', 'unitNote', 'definition', 'detail', 'flagNote', 'shortName', 'provider', 'description',
           'coverageNote', 'scope', 'typeName', 'note'}
VISIBLE_MAPS = {'topics', 'items'}
# Texty stejné v obou jazycích.
SHARED = {'%', 'USD', 'µg/m³', 'index 0–1', 'index 0–100', 'WDI', 'World Economic Outlook', 'ILOSTAT', 'EDP',
          'Eurostat', 'OECD', 'Statistics Canada'}
# Včetně kódů datových sad (earn_nt_net).
SHARED_PATTERN = re.compile(r'WPP \d{4}|[a-z0-9]+(_[a-z0-9]+)+')
SKIPPED = {'data', 'indicatorData', 'populationCoverage'}


def dictionary():
    source = (DOCS / 'finance/preklad-dat-en.js').read_text(encoding='utf-8')
    return json.loads(re.search(r'window\.StatPreklad = (\{.*\});\s*$', source, re.DOTALL).group(1))


def catalogs():
    index = json.loads((DATA / 'index.json').read_text(encoding='utf-8'))
    yield json.loads((DATA / index['catalog']).read_text(encoding='utf-8'))
    # Záložní cesta, když stránka nenačte rozdělená data.
    yield json.loads((DOCS / 'finance/finance-eu.json').read_text(encoding='utf-8'))


def country_names():
    index = json.loads((DATA / 'index.json').read_text(encoding='utf-8'))
    lists = [catalog['countries'] for catalog in catalogs()]
    if index.get('countryList'):
        lists.append(json.loads((DATA / index['countryList']).read_text(encoding='utf-8')))
    return {country['code']: country['name'] for countries in lists for country in countries}


def texts(value, key=None, parent=None):
    """Texty katalogu, které potřebují překlad: vše s diakritikou a viditelná pole kromě textů společných oběma jazykům."""
    if isinstance(value, dict):
        is_country = 'code' in value and 'currency' in value
        for name, item in value.items():
            if name not in SKIPPED and not (is_country and name == 'name'):
                yield from texts(item, name, key)
    elif isinstance(value, list):
        for item in value:
            # Klíč „items“ má i seznam ukazatelů, u jeho prvků už rozhodují jejich vlastní pole.
            yield from texts(item, key if isinstance(item, str) else None)
    elif isinstance(value, str):
        visible = (key in VISIBLE or parent in VISIBLE_MAPS) and value not in SHARED and not SHARED_PATTERN.fullmatch(value)
        if visible or CZECH.search(value):
            yield value


class TranslationTest(unittest.TestCase):
    def report(self, missing, what):
        if not missing:
            return
        message = f'preklad-dat-en.js: chybí {what} ({len(missing)}): ' + '; '.join(sorted(missing))
        # Denní aktualizace dat kvůli chybějícímu překladu nesmí spadnout, text zatím zůstane česky.
        if os.environ.get('GITHUB_ACTIONS'):
            print(f'::warning::{message}')
            warnings.warn(message)
        else:
            self.fail(message)

    def test_every_country_has_an_english_name(self):
        names = dictionary()['staty']
        self.report({f'{code} {name}' for code, name in country_names().items() if not names.get(code)}, 'anglický název státu')

    def test_every_czech_catalog_text_is_translated(self):
        translated = dictionary()['texty']
        self.report({text for catalog in catalogs() for text in texts(catalog) if not translated.get(text)}, 'překlad textu')

    def test_translations_keep_no_czech_text(self):
        content = dictionary()
        left = {text for text in content['texty'].values() if CZECH.search(text)}
        self.assertEqual(left, set())
        self.assertEqual(len(set(content['staty'].values())), len(content['staty']))


if __name__ == '__main__':
    unittest.main()
