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
from ukazatele_katalog import AGE_BANDS
from wpp import population_pyramids
from zivotni_podminky import ILO_FILTERS, labour_surveys


def csv_bytes(rows):
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


class InternationalSourcesTest(unittest.TestCase):
    def test_population_release_uses_catalogue_cutoff_and_interim_correction(self):
        prefix = 'WPP2028_PopulationByAge5GroupSex_'
        member = prefix + 'Medium_Update.csv'
        items = [{'File':[{'Path':'data/' + prefix + 'Medium.csv.gz'},
                           {'Path':'data/' + prefix + 'OtherVariants.csv.gz', 'Title':'2027-2100, other scenarios'}]},
                 {'File':[{'Path':'data/correction.zip'}], 'Description':member}]
        catalog = {'Folders':[{'MajorGroup':[{'SubGroup':[{'Item':items}]}]}]}

        def rows(year, count):
            return [dict(ISO3_code='TGO', Time=year, AgeGrpStart=a, AgeGrpSpan=5 if a < 100 else -1,
                         AgeGrp=f'{a}-{a+4}' if a < 100 else '100+', LocTypeName='Country/Area',
                         Variant='Medium', MidPeriod=year + '.5', PopMale=count, PopFemale=1.5, PopTotal=count + 1.5)
                    for a in AGE_BANDS]

        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w') as archive:
            archive.writestr(member, csv_bytes(rows('2026', 0)))
        responses = {'WPP-katalog.json':json.dumps(catalog).encode(), 'WPP2028-revize-0.zip':buffer.getvalue(),
                     'WPP2028-vek.csv.gz':gzip.compress(csv_bytes(rows('2026', 0.9) + rows('2027', 1)))}
        sources = {}
        read = lambda name, url: responses[name]
        observations = list(population_pyramids(sources, {'TGO':'TG'}, read))
        self.assertEqual(len(observations), 42)
        self.assertEqual({row[0] for row in observations}, {'2026'})
        self.assertIn(('2026', 'TG', 'vek-muzi-0', 0, 'e'), observations)
        self.assertIn(('2026', 'TG', 'vek-zeny-100', 1500, 'e'), observations)
        self.assertEqual(sources['WPP_AGE5']['lastHistorical'], 2026)
        responses['WPP2028-vek.csv.gz'] = gzip.compress(csv_bytes(rows('2026', 1)[:-1]))
        with self.assertRaisesRegex(ValueError, 'Incomplete WPP'):
            list(population_pyramids({}, {'TGO':'TG'}, read))

    def test_survey_denominator_status_and_catalogue_size(self):
        key = 'SDG_0852_SEX_AGE_RT'
        survey = dict(indicator=key, ref_area='CZE', time='2025', sex='SEX_T', source='BA:149',
                      classif1='AGE_YTHADULT_Y15-24', obs_value='0', obs_status='B', note_classif='')
        rows = [survey, dict(survey, time='2026'), dict(survey, note_classif='C6:1059'),
                dict(survey, source='XA:1990'), dict(survey, classif1='AGE_YTHADULT_YGE15')]
        info = dict(id=key + '_A', indicator=key, freq='A', unit_measure='PT', unit_mult='0', database='ILOSDG',
                    **{'n.records':str(len(rows)), 'last.update':'29/11/2026 07:41:05'})
        responses = {'ILOSTAT-katalog.csv':csv_bytes([info]), key + '_A.csv.gz':gzip.compress(csv_bytes(rows))}
        read = lambda name, url: responses[name]
        with patch.dict(ILO_FILTERS, {key:ILO_FILTERS[key]}, clear=True):
            self.assertEqual(list(labour_surveys({}, {'CZE':'CZ'}, read, 2025)),
                             [('2025', 'CZ', 'nezamestnanost-mladych', 0, 'b')])
            responses[key + '_A.csv.gz'] = csv_bytes(rows[:-1])
            with self.assertRaisesRegex(ValueError, 'incomplete ILOSTAT'):
                list(labour_surveys({}, {'CZE':'CZ'}, read, 2025))
