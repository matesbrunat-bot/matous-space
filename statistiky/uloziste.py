"""Build country sheets and comparison files from one verified finance snapshot."""

import argparse
import hashlib
import json
import os
import re
import tempfile
from contextlib import contextmanager
from pathlib import Path


SITE = Path(__file__).resolve().parents[1] / 'docs' / 'statistiky'
DATA_DIR = SITE / 'data' / 'v1'
SNAPSHOT = SITE / 'finance' / 'finance-eu.json'
KEY = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]*')
ASSET = re.compile(r'(?:katalog|seznam-statu|staty/[\w-]+/[\w-]+|srovnani/(?:rozpocty/)?[\w-]+)\.[0-9a-f]{24}\.json', re.ASCII)


def json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False) + '\n').encode('utf-8')


def write_changed(path, content):
    if path.is_file() and path.read_bytes() == content:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        temporary = Path(handle.name)
    try:
        temporary.write_bytes(content)
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


@contextmanager
def release_lock(directory):
    # Serialize the manifest switch and retirement of older files across local importers.
    key = hashlib.sha256(os.fsencode(os.path.normcase(str(directory.resolve())))).hexdigest()
    with (Path(tempfile.gettempdir()) / ('matous-statistiky-' + key + '.lock')).open('a+b') as lock:
        if os.name == 'nt':
            import msvcrt
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def build_files(meta, budgets, observations):
    countries = [c['code'] for c in meta['countries']]
    topics = meta['indicators']['topics']
    items = meta['indicators']['items']
    topic_for = {item['code']: item['topic'] for item in items}
    if len(set(countries)) != len(countries) or len(topic_for) != len(items) or 'rozpocet' in topics:
        raise ValueError('Duplicate country, indicator or budget topic')
    if not set(topic_for.values()) <= topics.keys():
        raise ValueError('Unknown indicator topic')
    years = set(meta['years'])
    if not all(KEY.fullmatch(key) for key in [*countries, *topics, *topic_for]) or not all(re.fullmatch(r'[0-9]{4}', y) for y in years):
        raise ValueError('Invalid country, topic, indicator or year')
    if budgets.keys() - years or observations.keys() - years:
        raise ValueError('Observation outside the catalogue periods')

    assets = {}

    def asset(stem, value):
        body = json_bytes(value)
        name = f'{stem}.{hashlib.sha256(body).hexdigest()[:24]}.json'
        assets[name] = body
        return name

    profiles = {geo: {} for geo in countries}
    series = {code: {} for code in topic_for}
    budget_years = {}
    with_budget_data = {geo for states in budgets.values() for geo, values in states.items() if values}
    for year, states in budgets.items():
        budget_years[year] = asset(f'srovnani/rozpocty/{year}', {'year': year, 'countries': states})
        for geo, values in states.items():
            if geo in with_budget_data:
                profiles[geo].setdefault('rozpocet', {})[year] = values
    for year, states in observations.items():
        for geo, values in states.items():
            for code, cell in values.items():
                profiles[geo].setdefault(topic_for[code], {}).setdefault(year, {})[code] = cell
                series[code].setdefault(year, {})[geo] = cell

    country_files = {}
    for geo, profile in profiles.items():
        country_files[geo] = {
            topic: asset(f'staty/{geo}/{topic}', {'country': geo, 'topic': topic, 'years': values})
            for topic, values in profile.items()
        }
    comparison_files = {
        code: asset(f'srovnani/{code}', {'indicator': code, 'years': values}) for code, values in series.items()
    }
    # Malý seznam států pro úvod a rychlý výběr státu, aby nemusely stahovat celý katalog.
    country_list = [{'code': c['code'], 'name': c.get('name', c['code']),
                     **({'hasBudget': False} if c.get('hasBudget') is False else {})} for c in meta['countries']]
    index = {'schemaVersion': 1, 'catalog': asset('katalog', meta), 'countryList': asset('seznam-statu', country_list),
             'countries': country_files, 'indicators': comparison_files, 'budgetYears': budget_years}
    if meta.get('generated'):
        index['generated'] = meta['generated']
    return index, assets


def references(index):
    if not index:
        return set()
    return {index['catalog'], *([index['countryList']] if 'countryList' in index else []), *index['indicators'].values(), *index['budgetYears'].values(),
            *(path for topics in index['countries'].values() for path in topics.values())}


def publish(directory, index, assets):
    """Caller holds release_lock. Readers see complete immutable files before the new index."""
    for name, body in assets.items():
        write_changed(directory / name, body)
    current = directory / 'index.json'
    previous = directory / 'predchozi.json'
    body = json_bytes(index)
    old = current.read_bytes() if current.exists() else None
    if old == body:
        return
    retired = references(json.loads(previous.read_bytes())) if previous.exists() else set()
    keep = set(assets)
    if old is not None:
        keep.update(references(json.loads(old)))
        write_changed(previous, old)
    write_changed(current, body)
    for name in retired - keep:
        path = directory / name
        if ASSET.fullmatch(name) and path.resolve().is_relative_to(directory.resolve()):
            path.unlink(missing_ok=True)


def verify(directory, index, assets):
    if json.loads((directory / 'index.json').read_bytes()) != index or references(index) != assets.keys():
        raise ValueError('Index does not match the verified snapshot')
    for name, content in assets.items():
        if (directory / name).read_bytes() != content:
            raise ValueError(f'Country storage differs from the verified snapshot: {name}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', type=Path, default=SNAPSHOT)
    parser.add_argument('--directory', type=Path, default=DATA_DIR)
    parser.add_argument('--check', action='store_true', help='Compare every published file with the snapshot')
    args = parser.parse_args()
    with release_lock(args.directory):
        meta = json.loads(args.snapshot.read_bytes())
        budgets, observations = meta.pop('data'), meta.pop('indicatorData')
        index, assets = build_files(meta, budgets, observations)
        if not args.check:
            publish(args.directory, index, assets)
        verify(args.directory, index, assets)
    print(f'{len(index["countries"])} countries, {len(index["indicators"])} indicators, {len(assets)} verified files.')


if __name__ == '__main__':
    main()
