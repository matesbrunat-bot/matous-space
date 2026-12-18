"""Read annual EU government finance and social protection data from Eurostat."""

import gzip
import json
import math
import time
import zlib
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from podrobnosti import DEBT_ITEMS, DETAILS, units_for
from zaloha import download_allowed, download_failed, failing_slowly, pause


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
# ISO alpha-3 kódy pro mezinárodní zdroje, když nejsou k dispozici z odpovědi Světové banky.
ISO3 = {
    'BEL': 'BE', 'BGR': 'BG', 'CZE': 'CZ', 'DNK': 'DK', 'EST': 'EE', 'FIN': 'FI', 'FRA': 'FR',
    'HRV': 'HR', 'IRL': 'IE', 'ITA': 'IT', 'CYP': 'CY', 'LTU': 'LT', 'LVA': 'LV', 'LUX': 'LU',
    'HUN': 'HU', 'MLT': 'MT', 'DEU': 'DE', 'NLD': 'NL', 'POL': 'PL', 'PRT': 'PT', 'AUT': 'AT',
    'ROU': 'RO', 'GRC': 'EL', 'SVK': 'SK', 'SVN': 'SI', 'ESP': 'ES', 'SWE': 'SE',
    'ISL': 'IS', 'NOR': 'NO', 'CHE': 'CH',
}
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
    url = source_url(dataset)
    request = Request(url, headers={
        'Accept': 'application/json', 'Accept-Encoding': 'gzip',
        'User-Agent': 'matous.space/1.0 (Eurostat public finance importer)',
    })
    started = time.monotonic()
    for attempt in range(4):
        download_allowed(url)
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
        except (OSError, HTTPException, EOFError, zlib.error) as error:
            problem = str(error) or type(error).__name__
        if attempt == 3 or failing_slowly(started):
            break
        pause(wait)
    download_failed(url, started, problem)
    raise RuntimeError(f'{dataset}: {problem}')


def load_sources(read_from=None, save_to=None, failed=None):
    """Read all tables. With a `failed` dict, a table that cannot be read is recorded there instead of stopping the import."""
    def load(name):
        try:
            if read_from:
                raw = json.loads((Path(read_from) / (name + '.json')).read_bytes())
            else:
                raw = download(name)
            cube = Cube(raw)
        except Exception as error:  # noqa: BLE001  The caller decides which tables may fail.
            if failed is None:
                raise
            failed[name] = error
            return name, None
        if save_to:
            folder = Path(save_to)
            folder.mkdir(parents=True, exist_ok=True)
            (folder / (name + '.json')).write_text(json.dumps(raw, separators=(',', ':')), encoding='utf-8')
        return name, cube

    with ThreadPoolExecutor(max_workers=3) as executor:
        return {name: cube for name, cube in executor.map(load, FILTERS) if cube is not None}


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
