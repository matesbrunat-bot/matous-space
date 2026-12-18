"""Záloha zdrojů denní obnovy: jeden selhaný zdroj nesmí zastavit celý import.

Import čte desítky sad od sedmi vydavatelů. Když jedna z nich selže (nedostupný server, nečekaný tvar
dat, hodnota mimo věrohodný rozsah, nesouhlasící součty), převezme import pro tento zdroj jeho poslední
ověřená data z dosavadního exportu finance-eu.json. Vypíše varování pro GitHub Actions a na konci běhu
shrnutí. Ostatní zdroje se obnoví normálně. Převzatá data nesou původní datum vydání zdroje.

Modul drží také společná pravidla stahování: časový rozpočet celého běhu a seznam serverů, které
přestaly odpovídat. Jeden pomalý server tak nevyčerpá časový limit úlohy na úkor ostatních zdrojů.
"""

import copy
import json
import os
import sys
import time
import traceback
from pathlib import Path
from urllib.parse import urlsplit


FALLBACKS = []  # (zdroj, důvod) převzaté z předchozího exportu v tomto běhu
OMITTED = []    # (řada, hodnota) jednotlivé nevěrohodné hodnoty vynechané z jinak platné řady


def _command(text):
    return str(text).replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')


def _reason(error):
    text = ' '.join(f'{type(error).__name__}: {error}'.split())
    return text if len(text) <= 400 else text[:397] + '...'


def fallback(name, error):
    """Zapíše zdroj, který zůstane z předchozího exportu, a vypíše varování s průběhem chyby."""
    reason = _reason(error)
    FALLBACKS.append((name, reason))
    print(f'::warning title=Zdroj zůstává z předchozího vydání::{_command(name)}: {_command(reason)}', flush=True)
    print(f'::group::Průběh chyby: {_command(name)}', flush=True)
    traceback.print_exception(error, file=sys.stdout)
    print('::endgroup::', flush=True)


def omitted(series, detail):
    OMITTED.append((series, detail))
    print(f'::warning title=Vynechaná nevěrohodná hodnota::{_command(series)}: {_command(detail)}', flush=True)


def summary():
    """Shrnutí běhu do protokolu a do souhrnu úlohy GitHub Actions."""
    if not FALLBACKS and not OMITTED:
        print('Všechny zdroje se obnovily z aktuálních dat.', flush=True)
        return
    lines = []
    if FALLBACKS:
        lines += ['### Zdroje ponechané z předchozího ověřeného vydání', '',
                  'Tyto zdroje se dnes nepodařilo obnovit. Web dál ukazuje jejich poslední ověřená data. '
                  'Ostatní zdroje se obnovily.', '', '| Zdroj | Důvod |', '|---|---|']
        lines += [f'| {name} | {reason.replace("|", "/")} |' for name, reason in FALLBACKS]
        lines.append('')
    if OMITTED:
        lines += ['### Vynechané nevěrohodné hodnoty', '']
        lines += [f'- {series}: {detail}' for series, detail in OMITTED]
        lines.append('')
    text = '\n'.join(lines)
    print(text, flush=True)
    target = os.environ.get('GITHUB_STEP_SUMMARY')
    if target:
        with open(target, 'a', encoding='utf-8') as handle:
            handle.write(text + '\n')


# Řada s věrohodným rozsahem hodnot. Několik osamocených hodnot mimo rozsah se vynechá s varováním
# (výdaje Venezuely na výzkum za rok 2015 ve vydání WDI z prosince 2026: 13,7 miliardy % HDP).
# Víc takových hodnot ukazuje na změnu definice řady: zdroj pak selže a zůstanou jeho předchozí data.
MAX_OUTLIERS = 3
MAX_OUTLIER_SHARE = 0.01


class RangeCheck:
    def __init__(self, series, low, high, *, inclusive=True):
        self.series, self.low, self.high, self.inclusive = series, low, high, inclusive
        self.accepted, self.rejected = 0, []

    def accepts(self, value, where):
        """True for a plausible value. NaN and infinity are never plausible."""
        inside = self.low <= value <= self.high if self.inclusive else self.low < value < self.high
        if inside:
            self.accepted += 1
        else:
            self.rejected.append(f'{where} value {value} outside {self.low}–{self.high}')
        return inside

    def close(self):
        """Call after the whole series was read: too many implausible values reject the series."""
        if len(self.rejected) > min(MAX_OUTLIERS, self.accepted * MAX_OUTLIER_SHARE):
            shown = '; '.join(self.rejected[:5]) + ('; …' if len(self.rejected) > 5 else '')
            raise ValueError(f'{self.series}: {len(self.rejected)} values outside the plausible range: {shown}')
        for detail in self.rejected:
            omitted(self.series, detail + ', value left out')


class Previous:
    """Dosavadní ověřený export, ze kterého se berou data selhaných zdrojů."""

    def __init__(self, snapshot=None):
        snapshot = dict(snapshot or {})
        self.data = snapshot.pop('data', {})
        self.indicators = snapshot.pop('indicatorData', {})
        self.meta = snapshot

    @classmethod
    def load(cls, path):
        try:
            return cls(json.loads(Path(path).read_bytes()))
        except (OSError, ValueError) as error:
            print(f'::warning title=Chybí předchozí export::{_command(path)}: {_command(_reason(error))}', flush=True)
            return cls()

    # Ukazatele států: indicatorData[rok][stát][kód] a meta.indicators.

    def series(self, codes, geos=None):
        codes = set(codes)
        found = {}
        for year, states in self.indicators.items():
            for geo, cells in states.items():
                if geos is not None and geo not in geos:
                    continue
                for code, cell in cells.items():
                    if code in codes:
                        found.setdefault(year, {}).setdefault(geo, {})[code] = copy.deepcopy(cell)
        return found

    def indicator_sources(self, keys):
        keys = set(keys)
        known = self.meta.get('indicators', {}).get('sources', {})
        return {key: copy.deepcopy(value) for key, value in known.items() if key in keys}

    def periods(self, codes):
        codes = set(codes)
        found = {}
        for geo, entries in self.meta.get('indicators', {}).get('weo', {}).items():
            for code, detail in entries.items():
                if code in codes:
                    found.setdefault(geo, {})[code] = copy.deepcopy(detail)
        return found

    # Rozpočtové sady: data[rok][stát][sada] a části meta, které sada zakládá.

    def restore_budget(self, meta, data, *, countries=(), flows=(), sections=(), profiles=(), group_sources=()):
        """Doplní do meta a data vše, co rozpočtový zdroj zakládá, v podobě z předchozího exportu."""
        countries, flows, sections = set(countries), set(flows), set(sections)
        present = {c['code'] for c in meta['countries']}
        meta['countries'].extend(copy.deepcopy(c) for c in self.meta.get('countries', [])
                                 if c['code'] in countries and c['code'] not in present)
        for name in profiles:
            if name in self.meta.get('sourceProfiles', {}):
                meta.setdefault('sourceProfiles', {})[name] = copy.deepcopy(self.meta['sourceProfiles'][name])
        known = {s['id'] for s in meta['sections']}
        meta['sections'].extend(copy.deepcopy(s) for s in self.meta.get('sections', [])
                                if s['id'] in sections and s['id'] not in known)
        for flow, info in self.meta.get('sources', {}).items():
            if flow in flows:
                meta['sources'][flow] = copy.deepcopy(info)
        if group_sources:
            old = {(s['id'], g['id']): g for s in self.meta.get('sections', []) for g in s.get('groups', [])}
            for section in meta['sections']:
                for group in section.get('groups', []):
                    for key, value in old.get((section['id'], group['id']), {}).get('sources', {}).items():
                        if key in group_sources:
                            group.setdefault('sources', {})[key] = value
        for year, states in self.data.items():
            for geo, record in states.items():
                for flow, cells in record.items():
                    if flow in flows:
                        data.setdefault(year, {}).setdefault(geo, {})[flow] = copy.deepcopy(cells)


def merge_budget(data, staged):
    for year, states in staged.items():
        for geo, record in states.items():
            data.setdefault(year, {}).setdefault(geo, {}).update(record)


def merge_series(series, staged):
    for year, states in staged.items():
        for geo, cells in states.items():
            target = series.setdefault(year, {}).setdefault(geo, {})
            for code, cell in cells.items():
                if code in target:
                    raise ValueError(f'Duplicate indicator {geo}/{year}/{code}')
                target[code] = cell


# Stahování. Úloha má 45 minut. Po vyčerpání rozpočtu se další stažení už nezkouší a zbylé zdroje
# zůstanou z předchozího vydání. Soubor, jehož stahování selhává déle než dvě minuty (časové limity,
# dlouhé čekání na Retry-After), se dál nezkouší. Server, u kterého se to stalo u dvou souborů,
# se v tomto běhu už nezkouší vůbec.
DOWNLOAD_BUDGET = 20 * 60
SLOW_FAILURE = 120
SLOW_FAILURES_PER_HOST = 2
_clock = []
_slow = {}
_unreachable = {}


def _host(url):
    return urlsplit(url).hostname or url


def download_allowed(url):
    now = time.monotonic()
    if not _clock:
        _clock.append(now)
    host = _host(url)
    if host in _unreachable:
        raise RuntimeError(f'server {host} v tomto běhu neodpovídá: {_unreachable[host]}')
    if now - _clock[0] > DOWNLOAD_BUDGET:
        raise RuntimeError(f'vypršel čas na stahování ({DOWNLOAD_BUDGET // 60} min)')


def pause(seconds):
    left = DOWNLOAD_BUDGET - (time.monotonic() - _clock[0]) if _clock else seconds
    time.sleep(max(0, min(seconds, left)))


def failing_slowly(started):
    """Stažení selhává déle než SLOW_FAILURE: další pokusy o tentýž soubor už nemají smysl."""
    return time.monotonic() - started > SLOW_FAILURE


def download_failed(url, started, problem):
    """Po neúspěšném stažení: server, u kterého dlouho selhávala dvě stažení, se v tomto běhu už nezkouší."""
    if failing_slowly(started):
        host = _host(url)
        _slow[host] = _slow.get(host, 0) + 1
        if _slow[host] >= SLOW_FAILURES_PER_HOST:
            _unreachable[host] = ' '.join(str(problem).split())[:200]
