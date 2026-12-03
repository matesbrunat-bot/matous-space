"""Historical population pyramids from the UN World Population Prospects download catalogue."""

import csv
import io
import json
import re
import zipfile
from pathlib import PurePosixPath
from urllib.parse import quote

from eurostat import START_YEAR
from ukazatele_katalog import AGE_BANDS, age_code
from zivotni_podminky import csv_records, csv_text


SITE = 'https://population.un.org/wpp/'
CATALOG_URL = SITE + 'assets/downloads.json'


def published_files(catalog):
    items = [item for folder in catalog['Folders'] for group in folder['MajorGroup']
             for subgroup in group.get('SubGroup', []) for item in subgroup.get('Item', [])]
    editions = {}
    for item in items:
        for file in item['File']:
            match = re.fullmatch(r'WPP(\d{4})_PopulationByAge5GroupSex_Medium\.csv\.gz', PurePosixPath(file['Path']).name)
            if match:
                edition = match[1]
                projections, = [f for f in item['File'] if f['Path'].endswith('_OtherVariants.csv.gz')]
                start = re.fullmatch(r'(\d{4})[-–]\d{4}, other scenarios', projections['Title'])
                if not start or edition in editions:
                    raise ValueError(f'Cannot identify historical years in WPP {edition}')
                editions[edition] = (file['Path'], int(start[1]) - 1)
    if not editions:
        raise ValueError('Missing WPP age table in the current download catalogue')
    edition = max(editions)
    path, last = editions[edition]
    member = f'WPP{edition}_PopulationByAge5GroupSex_Medium_Update.csv'
    updates = [f['Path'] for item in items if member in item.get('Description', '')
               for f in item['File'] if f['Path'].lower().endswith('.zip')]
    return edition, last, SITE + quote(path, safe='/()'), member, [SITE + quote(p, safe='/()') for p in updates]


def age_counts(rows, countries, last):
    cells = {}
    for row in rows:
        geo = countries.get(row['ISO3_code'])
        if not geo or not START_YEAR <= int(row['Time']) <= last:
            continue
        year, age = row['Time'], int(row['AgeGrpStart'])
        band = f'{age}-{age + 4}' if age < 100 else '100+'
        if (row['LocTypeName'] != 'Country/Area' or row['Variant'] != 'Medium' or age not in AGE_BANDS
                or row['AgeGrp'] != band or int(row['AgeGrpSpan']) != (5 if age < 100 else -1)
                or row['MidPeriod'] != year + '.5'):
            raise ValueError(f'Unexpected WPP dimensions for {geo}/{year}/{age}')
        # Source values are thousands of persons to three decimals (one person).
        male, female, total = (round(float(row[k]) * 1000) for k in ('PopMale', 'PopFemale', 'PopTotal'))
        bands = cells.setdefault((year, geo), {})
        if min(male, female, total) < 0 or abs(male + female - total) > 1 or age in bands:
            raise ValueError(f'Invalid WPP age cell for {geo}/{year}/{age}')
        bands[age] = male, female
    for key, bands in cells.items():
        if bands.keys() != set(AGE_BANDS):
            raise ValueError(f'Incomplete WPP pyramid for {key}')
    return cells


def population_pyramids(sources, countries, read):
    info = json.loads(read('WPP-katalog.json', CATALOG_URL))
    edition, last, url, member, updates = published_files(info)
    cells = age_counts(csv_records(read(f'WPP{edition}-vek.csv.gz', url)), countries, last)
    if not cells:
        raise ValueError('No historical population estimates in WPP file')
    revised = set()
    for i, patch_url in enumerate(updates):
        with zipfile.ZipFile(io.BytesIO(read(f'WPP{edition}-revize-{i}.zip', patch_url))) as archive:
            path, = [p for p in archive.namelist() if PurePosixPath(p).name == member]
            with csv_text(archive.open(path)) as text:
                correction = age_counts(csv.DictReader(text), countries, last)
        if correction.keys() - cells.keys() or revised.intersection(correction):
            raise ValueError('Ambiguous WPP interim update')
        cells.update(correction)
        revised.update(correction)
    for (year, geo), bands in cells.items():
        for age, (male, female) in bands.items():
            yield year, geo, age_code(age, 'muzi'), male, 'e'
            yield year, geo, age_code(age, 'zeny'), female, 'e'
    sources['WPP_AGE5'] = {'provider':'OSN', 'shortName':'WPP ' + edition, 'url':SITE, 'metadata':SITE,
                           'catalog':CATALOG_URL, 'query':url, 'updates':updates, 'lastHistorical':last}
