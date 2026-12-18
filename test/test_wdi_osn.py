import csv
import gzip
import io
import json
import sys
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'statistiky'))
import svetova_banka
from svetova_banka import SERIES, wdi_files
from ukazatele_katalog import CATALOG, TOPICS
from ukazatele_svet import CATALOG as NEW_TOPICS, EXTRA
from undp import human_development, latest_file
from wpp import INDICATORS, demographic_indicators


def csv_bytes(rows):
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


def wdi_zip(key, name, rows):
    stream = io.StringIO(newline='')
    writer = csv.writer(stream)
    writer.writerows([['Data Source', 'World Development Indicators'], [], ['Last Updated Date', '2026-11-11'], []])
    writer.writerow(['Country Name', 'Country Code', 'Indicator Name', 'Indicator Code', '2014', '2015', '2016'])
    writer.writerows([[iso, iso, name, key, *values] for iso, values in rows])
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as archive:
        archive.writestr(f'API_{key}_DS2_en_csv_v2_1.csv', stream.getvalue())
    return buffer.getvalue()


class WorldBankAndUnitedNationsTest(unittest.TestCase):
    def test_catalogue_adds_topics_with_unique_codes_and_units(self):
        self.assertEqual(list(TOPICS)[-1], 'vek')
        self.assertEqual(list(CATALOG)[-1], 'vek')
        for topic in NEW_TOPICS:
            self.assertIn(topic, TOPICS)
            self.assertIs(CATALOG[topic], NEW_TOPICS[topic])
        for topic, rows in EXTRA.items():
            for row in rows:
                self.assertIn(row, CATALOG[topic])
        codes = [row[0] for rows in CATALOG.values() for row in rows]
        self.assertEqual(len(codes), len(set(codes)))
        for rows in CATALOG.values():
            for code, name, unit, source, definition, detail in rows:
                self.assertTrue(unit and definition and detail, code)

    def test_wdi_files_check_series_name_range_and_countries(self):
        key = 'SI.POV.GINI'
        name = SERIES[key][0]
        responses = {f'WDI-{key}.zip':wdi_zip(key, name, [('CZE', ['26.0', '25.9', '']), ('WLD', ['', '38', '38'])])}
        read = lambda file, url: responses[file]
        with patch.object(svetova_banka, 'wdi_rows', return_value=[('gini', key)]), \
                patch.dict(SERIES, {key:SERIES[key]}, clear=True):
            sources = {}
            self.assertEqual(list(wdi_files(sources, {'CZE':'CZ'}, read, 2016)), [('2015', 'CZ', 'gini', 25.9, '')])
            self.assertEqual(sources[key]['updated'], '2026-11-11')
            responses[f'WDI-{key}.zip'] = wdi_zip(key, 'Gini index (World Bank estimate)', [('CZE', ['', '25.9', ''])])
            with self.assertRaisesRegex(ValueError, 'unexpected WDI series'):
                list(wdi_files({}, {'CZE':'CZ'}, read, 2016))
            responses[f'WDI-{key}.zip'] = wdi_zip(key, name, [('CZE', ['', '125', ''])])
            with self.assertRaisesRegex(ValueError, 'outside'):
                list(wdi_files({}, {'CZE':'CZ'}, read, 2016))
            # One implausible value in a long series (VEN 2015 R&D in December 2026) is left out with a warning.
            many = {f'C{i:02d}':f'C{i:02d}' for i in range(60)}
            responses[f'WDI-{key}.zip'] = wdi_zip(key, name, [(iso, ['', '30', '31']) for iso in many] +
                                                  [('VEN', ['', '13703115849', '30'])])
            with patch('builtins.print') as warn:
                rows = list(wdi_files({}, {**many, 'VEN':'VE'}, read, 2016))
            self.assertEqual(len(rows), 121)
            self.assertNotIn(('2015', 'VE', 'gini', 13703115849.0, ''), rows)
            self.assertIn('VEN/2015', warn.call_args.args[0])
            responses[f'WDI-{key}.zip'] = wdi_zip(key, name, [('CZE', ['', '25.9', ''])])
            with self.assertRaisesRegex(ValueError, 'incomplete'):
                list(wdi_files({}, {'CZE':'CZ', 'SVK':'SK'}, read, 2016))

    def test_undp_uses_newest_edition_and_catalogue_codes(self):
        page = ('<a href="https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv">'
                '<a href="https://hdr.undp.org/sites/default/files/2026_HDR/HDR26_Composite_indices_complete_time_series.csv">')
        edition, url = latest_file(page)
        self.assertEqual(edition, 2026)
        self.assertIn('HDR26_', url)
        row = {'iso3':'CZE', 'country':'Czechia'}
        for key in ('hdi', 'ihdi', 'gii', 'eys', 'mys'):
            row.update({f'{key}_2014':'0.5', f'{key}_2024':'0.9' if key != 'eys' else '16.2', f'{key}_2025':''})
        responses = {'HDR-stahovani.html':page.encode(), 'HDR2026-indexy.csv':csv_bytes([row, dict(row, iso3='ZZK.WORLD')])}
        sources = {}
        cells = list(human_development(sources, {'CZE':'CZ'}, lambda f, u: responses[f], 2025))
        self.assertEqual(len(cells), 5)
        self.assertIn(('2024', 'CZ', 'hdi', 0.9, ''), cells)
        self.assertIn(('2024', 'CZ', 'ocekavane-vzdelavani', 16.2, ''), cells)
        self.assertEqual(sources['HDR_gii']['provider'], 'OSN (UNDP)')
        with self.assertRaisesRegex(ValueError, 'only 1 of 2'):
            list(human_development({}, {'CZE':'CZ', 'SVK':'SK'}, lambda f, u: responses[f], 2025))

    def test_wpp_demographic_indicators_respect_cutoff_and_interim_update(self):
        prefix = 'WPP2028_Demographic_Indicators_'
        member = prefix + 'Medium_Update.csv'
        items = [{'File':[{'Path':'data/' + prefix + 'Medium.csv.gz'},
                           {'Path':'data/' + prefix + 'OtherVariants.csv.gz', 'Title':'2027-2100, other scenarios'}]},
                 {'File':[{'Path':'data/correction.zip'}], 'Description':member}]
        catalog = {'Folders':[{'MajorGroup':[{'SubGroup':[{'Item':items}]}]}]}

        def row(year, median):
            values = dict.fromkeys(INDICATORS, '20')
            values.update(MedianAgePop=median, NatChangeRT='-2.5', CNMR='')
            return dict(ISO3_code='CZE', Time=year, LocTypeName='Country/Area', Variant='Medium', **values)

        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr(member, csv_bytes([row('2026', '43.5')]))
        responses = {'WPP-katalog.json':json.dumps(catalog).encode(), 'WPP2028-ukazatele-revize-0.zip':buffer.getvalue(),
                     'WPP2028-ukazatele.csv.gz':gzip.compress(csv_bytes([row('2014', '40'), row('2026', '43'), row('2027', '44')]))}
        read = lambda name, url: responses[name]
        sources = {}
        cells = list(demographic_indicators(sources, {'CZE':'CZ'}, read))
        self.assertEqual({c[0] for c in cells}, {'2026'})
        self.assertIn(('2026', 'CZ', 'median-vek', 43.5, 'e'), cells)
        self.assertIn(('2026', 'CZ', 'prirozeny-prirustek', -2.5, 'e'), cells)
        self.assertNotIn('migrace', {c[2] for c in cells})
        self.assertEqual(sources['WPP_LE65']['lastHistorical'], 2026)
        responses['WPP2028-ukazatele.csv.gz'] = gzip.compress(csv_bytes([row('2026', '95')]))
        with self.assertRaisesRegex(ValueError, 'outside'):
            list(demographic_indicators({}, {'CZE':'CZ'}, read))


class WdiPagingTest(unittest.TestCase):
    def test_download_restarts_when_release_changes_between_pages(self):
        import ukazatele
        def page(number, updated):
            return json.dumps([{'page':number, 'pages':2, 'total':3, 'lastupdated':updated},
                               [{'n':number, 'u':updated}] * (2 if number == 1 else 1)]).encode()
        responses = iter([page(1, '2026-11-11'), page(2, '2026-12-16'), page(1, '2026-12-16'), page(2, '2026-12-16')])
        with patch.object(ukazatele.time, 'sleep'):
            meta, rows = ukazatele.wdi_pages('ekonomika', 'q', lambda name, url: next(responses))
        self.assertEqual(meta['lastupdated'], '2026-12-16')
        self.assertEqual({r['u'] for r in rows}, {'2026-12-16'})
        self.assertEqual(len(rows), 3)

    def test_download_fails_when_release_keeps_changing(self):
        import ukazatele
        counter = iter(range(100))
        def read(name, url):
            n = next(counter)
            number = 1 if n % 2 == 0 else 2
            return json.dumps([{'page':number, 'pages':2, 'total':2, 'lastupdated':str(n)}, [{}]]).encode()
        with patch.object(ukazatele.time, 'sleep'), self.assertRaisesRegex(ValueError, 'kept changing'):
            ukazatele.wdi_pages('ekonomika', 'q', read)


if __name__ == '__main__':
    unittest.main()
