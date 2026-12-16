"""Read annual EU government finance and social protection data from Eurostat."""

import gzip
import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from http.client import IncompleteRead
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from podrobnosti import DEBT_ITEMS, DETAILS, units_for


START_YEAR = 2015
EU27 = {
    'BE': 'Belgie', 'BG': 'Bulharsko', 'CZ': 'Česko', 'DK': 'Dánsko',
    'EE': 'Estonsko', 'FI': 'Finsko', 'FR': 'Francie', 'HR': 'Chorvatsko',
    'IE': 'Irsko', 'IT': 'Itálie', 'CY': 'Kypr', 'LT': 'Litva',
    'LV': 'Lotyšsko', 'LU': 'Lucembursko', 'HU': 'Maďarsko', 'MT': 'Malta',
    'DE': 'Německo', 'NL': 'Nizozemsko', 'PL': 'Polsko', 'PT': 'Portugalsko',
    'AT': 'Rakousko', 'RO': 'Rumunsko', 'EL': 'Řecko', 'SK': 'Slovensko',
    'SI': 'Slovinsko', 'ES': 'Španělsko', 'SE': 'Švédsko',
}
COUNTRIES = {**EU27, 'IS': 'Island', 'NO': 'Norsko', 'CH': 'Švýcarsko'}
SOCIAL = {
    'spr_exp_ffa': 'Rodina a děti', 'spr_exp_fol': 'Stáří',
    'spr_exp_fdi': 'Zdravotní postižení', 'spr_exp_fsu': 'Pozůstalí',
    'spr_exp_fun': 'Nezaměstnanost', 'spr_exp_fho': 'Bydlení',
    'spr_exp_fex': 'Sociální vyloučení', 'spr_exp_fsi': 'Nemoc a zdravotní péče',
}
FILTERS = {
    'gov_10a_main': {'sector': 'S13'},
    'gov_10dd_edpt1': {'sector': 'S13', 'na_item': ['B9', *(code for code, _ in DEBT_ITEMS)]},
    'gov_10a_taxag': {'sector': 'S13'},
    'gov_10a_exp': {'sector': 'S13', 'na_item': 'TE'},
    **{k: {'spscheme': 'TOTAL', 'spdepm': 'TOTAL'} for k in SOCIAL},
    # Social benefits (D62) by COFOG function: a second query of the same table.
    'gov_10a_exp_d62': {'sector': 'S13', 'na_item': 'D62'},
    # Supplementary tables for the budget book (podrobnosti.py).
    **{k: spec['filters'] for k, spec in DETAILS.items()},
}
# Query key -> Eurostat table when one table is read with two different filters.
TABLES = {'gov_10a_exp_d62': 'gov_10a_exp', **{k: spec['table'] for k, spec in DETAILS.items() if spec['table'] != k}}
API = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/'


def source_url(dataset):
    params = {
        'lang': 'en', 'freq': 'A', 'sinceTimePeriod': str(START_YEAR),
        **FILTERS[dataset], 'unit': units_for(dataset), 'geo': list(countries_for(dataset)),
    }
    return API + TABLES.get(dataset, dataset) + '?' + urlencode(params, doseq=True)


def countries_for(dataset):
    return EU27 if dataset == 'gov_10dd_edpt1' else COUNTRIES


def download(dataset):
    request = Request(source_url(dataset), headers={
        'Accept': 'application/json', 'Accept-Encoding': 'gzip',
        'User-Agent': 'matous.space/1.0 (Eurostat public finance importer)',
    })
    for attempt in range(4):
        wait = 2 ** (attempt + 1)
        try:
            with urlopen(request, timeout=100) as response:
                body = response.read()
                if response.headers.get('Content-Encoding', '').lower() == 'gzip':
                    body = gzip.decompress(body)
                data = json.loads(body)
                if data.get('class') == 'dataset':
                    return data
                if response.status != 202 and 'warning' not in data:
                    raise ValueError(f'{dataset}: response is not a JSON-stat dataset')
                problem = 'Eurostat is still preparing the dataset'
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504):
                raise
            if error.code == 429:
                delay = error.headers.get('Retry-After', '')
                wait = min(int(delay), 300) if delay.isdecimal() else 60
            problem = str(error)
        except (URLError, TimeoutError, ConnectionError, IncompleteRead, EOFError) as error:
            problem = str(error)
        if attempt < 3:
            time.sleep(wait)
    raise RuntimeError(f'{dataset}: {problem}')


def load_sources(read_from=None, save_to=None):
    def load(name):
        if read_from:
            raw = json.loads((Path(read_from) / (name + '.json')).read_bytes())
        else:
            raw = download(name)
        cube = Cube(raw)
        if save_to:
            folder = Path(save_to)
            folder.mkdir(parents=True, exist_ok=True)
            (folder / (name + '.json')).write_text(json.dumps(raw, separators=(',', ':')), encoding='utf-8')
        return name, cube

    with ThreadPoolExecutor(max_workers=3) as executor:
        return dict(executor.map(load, FILTERS))


class Cube:
    """Translate labelled JSON-stat coordinates to observations, including status-only cells."""

    def __init__(self, data):
        self.updated = data['updated']
        self.labels = {}
        self.indices = {}
        self.steps = {}
        stride = 1
        for dim, size in reversed(list(zip(data['id'], data['size'], strict=True))):
            cat = data['dimension'][dim]['category']
            idx = cat['index']
            idx = dict(zip(idx, range(len(idx)))) if isinstance(idx, list) else idx
            if set(idx.values()) != set(range(size)):
                raise ValueError(f'Invalid index for dimension {dim}')
            self.indices[dim] = idx
            self.labels[dim] = cat.get('label', {})
            self.steps[dim] = stride
            stride *= size
        self.values = self.unpack(data['value'])
        self.flags = self.unpack(data.get('status', {}))
        if not self.values or any(not math.isfinite(v) for v in self.values.values() if v is not None):
            raise ValueError('Empty or non-numeric dataset')

    @staticmethod
    def unpack(data):
        if isinstance(data, list):
            return {i: v for i, v in enumerate(data) if v is not None}
        return {int(i): v for i, v in data.items()}

    def observation(self, **coords):
        offset = 0
        for dim, index in self.indices.items():
            if dim in coords:
                key = coords[dim]
                if key not in index:
                    return None, ''
                offset += index[key] * self.steps[dim]
            elif len(index) != 1:
                raise ValueError(f'Missing selection for dimension {dim}')
        return self.values.get(offset), self.flags.get(offset, '')
