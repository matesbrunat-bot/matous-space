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
from ukazatele import weo_indicators
from wpp import population_pyramids
from weo import redenomination
from weo_makro import last_actual, weo_macro
from zivotni_podminky import ILO_FILTERS, labour_surveys


def csv_bytes(rows):
    stream = io.StringIO(newline='')
    writer = csv.DictWriter(stream, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


class InternationalSourcesTest(unittest.TestCase):
    def test_weo_sierra_leone_old_leones_are_rescaled_only_at_old_scale(self):
        def row(value):
            return {'COUNTRY':'SLE', 'INDICATOR':'NGDP_FY', 'OBS_VALUE':value}
        self.assertEqual(redenomination([row('157220517159000000'), row('')]), {'SLE':1000})
        self.assertEqual(redenomination([row('157220517159')]), {})
        self.assertEqual(redenomination([]), {})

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

    def test_extra_ilostat_tables_accept_only_standard_notes_and_skip_extrapolations(self):
        key = 'HOW_TEMP_SEX_NB'
        base = dict(indicator=key, ref_area='CZE', time='2024', sex='SEX_T', source='BA:149', obs_value='37.95',
                    obs_status='', note_indicator='T11:142', note_source='R1:3513')
        rows = [base, dict(base, time='2023', note_indicator='T11:142_I11:264'),
                dict(base, time='2022', note_indicator='T11:142_I20:4077'), dict(base, time='2021', obs_status='M'),
                dict(base, time='2020', source='XA:1')]
        info = dict(id=key + '_A', indicator=key, freq='A', unit_measure='HR', unit_mult='0', database='COND',
                    **{'n.records':str(len(rows)), 'last.update':'29/11/2026 07:41:05'})
        responses = {'ILOSTAT-katalog.csv':csv_bytes([info]), key + '_A.csv.gz':csv_bytes(rows)}
        read = lambda name, url: responses[name]
        with patch.dict(ILO_FILTERS, {key:ILO_FILTERS[key]}, clear=True):
            self.assertEqual(list(labour_surveys({}, {'CZE':'CZ'}, read, 2025)),
                             [('2024', 'CZ', 'hodiny', 37.95, ''), ('2023', 'CZ', 'hodiny', 37.95, 'b')])
        key = 'SDG_1041_NOC_RT'
        rows = [dict(indicator=key, ref_area='CZE', time=t, source='XA:2137', obs_value='53.4', obs_status=s)
                for t, s in (('2023', 'I'), ('2024', 'M'))]
        info.update(id=key + '_A', indicator=key, unit_measure='PT', database='ILOSDG', **{'n.records':'2'})
        responses.update({'ILOSTAT-katalog.csv':csv_bytes([info]), key + '_A.csv.gz':csv_bytes(rows)})
        with patch.dict(ILO_FILTERS, {key:ILO_FILTERS[key]}, clear=True):
            self.assertEqual(list(labour_surveys({}, {'CZE':'CZ'}, read, 2025)), [('2023', 'CZ', 'podil-prace', 53.4, 'e')])

    def test_weo_macro_series_drop_projections_and_keep_fiscal_periods(self):
        self.assertEqual(last_actual('FY2024/25', 'SGP'), 2024)  # Unknown fiscal convention: keep the earlier year.
        self.assertEqual(last_actual('FY2024/25', 'PAK'), 2025)
        self.assertIsNone(last_actual('', 'CZE'))
        row = dict(COUNTRY='CZE', INDICATOR='BCA_NGDPD', FREQUENCY='A', TIME_PERIOD='2025', OBS_VALUE='1.5', UNIT='PT',
                   SECTOR='', SCALE='0', LATEST_ACTUAL_ANNUAL_DATA='2025', START_END_MONTHS_OF_REPORTING_YEAR='',
                   HISTORICAL_DATA_SOURCE='Central Bank', PUBLICATION_DATE='2026-10-14T00:00:00',
                   FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION='')
        rows = [row, dict(row, TIME_PERIOD='2026', OBS_VALUE='2'),
                dict(row, COUNTRY='PAK', OBS_VALUE='-0.5', LATEST_ACTUAL_ANNUAL_DATA='FY2024/25'),
                dict(row, COUNTRY='PAK', TIME_PERIOD='2026', LATEST_ACTUAL_ANNUAL_DATA='FY2024/25')]
        sources, periods = {}, {}
        read = lambda name, url, accept=None: csv_bytes(rows)
        cells = list(weo_macro(sources, periods, {'CZE':'CZ', 'PAK':'PK'}, {'BCA_NGDPD':'bezny-ucet'}, read))
        self.assertEqual(cells, [('2025', 'CZ', 'bezny-ucet', 1.5, ''), ('2025', 'PK', 'bezny-ucet', -0.5, '')])
        self.assertEqual(periods, {'PK':{'bezny-ucet':{'period':'july', 'lastHistorical':2025}}})
        self.assertEqual(sources['BCA_NGDPD']['updated'], '2026-10-14')

    def test_weo_projections_are_collected_separately_from_observations(self):
        macro = dict(COUNTRY='CZE', INDICATOR='BCA_NGDPD', FREQUENCY='A', TIME_PERIOD='2025', OBS_VALUE='1.5', UNIT='PT',
                     SECTOR='', SCALE='0', LATEST_ACTUAL_ANNUAL_DATA='2025', START_END_MONTHS_OF_REPORTING_YEAR='',
                     HISTORICAL_DATA_SOURCE='Central Bank', PUBLICATION_DATE='2026-10-14T00:00:00',
                     FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION='')
        rows = [macro, dict(macro, TIME_PERIOD='2026', OBS_VALUE='2'), dict(macro, TIME_PERIOD='2027', OBS_VALUE='2.5')]
        read = lambda name, url, accept=None: csv_bytes(rows)
        # Without a projections dict the import behaves exactly as before.
        self.assertEqual(list(weo_macro({}, {}, {'CZE':'CZ'}, {'BCA_NGDPD':'bezny-ucet'}, read)), [('2025', 'CZ', 'bezny-ucet', 1.5, '')])
        projections = {}
        cells = list(weo_macro({}, {}, {'CZE':'CZ'}, {'BCA_NGDPD':'bezny-ucet'}, read, projections))
        self.assertEqual(cells, [('2025', 'CZ', 'bezny-ucet', 1.5, '')])
        self.assertEqual(projections, {'bezny-ucet':{'2026':{'CZ':[2.0]}, '2027':{'CZ':[2.5]}}})

        fiscal = dict(COUNTRY='USA', INDICATOR='GGXWDG_NGDP', FREQUENCY='A', TIME_PERIOD='2025', OBS_VALUE='124.4', UNIT='PT',
                      SECTOR='S13', SCALE='0', LATEST_ACTUAL_ANNUAL_DATA='2025', START_END_MONTHS_OF_REPORTING_YEAR='January/December',
                      HISTORICAL_DATA_SOURCE='National Statistics Office', PUBLICATION_DATE='2026-10-14T00:00:00',
                      FISCAL_SECTOR_GENERAL_GOVERNMENT_COMPOSITION='Central Government; State Government; Local Government')
        rows = [fiscal, dict(fiscal, TIME_PERIOD='2026', OBS_VALUE='126'), dict(fiscal, TIME_PERIOD='2030', OBS_VALUE='131.5')]
        series, projections = {}, {}
        weo_indicators(series, {}, {'USA':'US'}, read, projections)
        self.assertEqual(series, {'2025':{'US':{'dluh-hdp':[124.4]}}})
        self.assertEqual(projections, {'dluh-hdp':{'2026':{'US':[126.0]}, '2030':{'US':[131.5]}}})
        series = {}
        weo_indicators(series, {}, {'USA':'US'}, read)
        self.assertEqual(series, {'2025':{'US':{'dluh-hdp':[124.4]}}})
