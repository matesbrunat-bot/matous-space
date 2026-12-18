"""World Development Indicators from the World Bank bulk CSV files for the education, environment and society topics."""

import csv
import io
import zipfile
from datetime import date

from eurostat import START_YEAR
from ukazatele_svet import CATALOG
from zaloha import RangeCheck
from zivotni_podminky import csv_text


# Expected English series name and the plausible value range. A renamed series stops the series, because the
# World Bank sometimes redefines a code (for example a new poverty line). A few isolated values outside the range
# are left out with a warning (zaloha.RangeCheck); more of them stop the series. A stopped series keeps its
# previous data (ukazatele.add_indicators).
SERIES = {
    'SE.XPD.TOTL.GD.ZS': ('Government expenditure on education, total (% of GDP)', 0, 100),
    'SE.SEC.ENRR': ('School enrollment, secondary (% gross)', 0, 250),
    'SE.TER.ENRR': ('School enrollment, tertiary (% gross)', 0, 250),
    'SE.PRM.CMPT.ZS': ('Primary completion rate, total (% of relevant age group)', 0, 250),
    'SE.ADT.LITR.ZS': ('Literacy rate, adult total (% of people ages 15 and above)', 0, 100),
    'GB.XPD.RSDV.GD.ZS': ('Research and development expenditure (% of GDP)', 0, 100),
    'EN.GHG.CO2.PC.CE.AR5': ('Carbon dioxide (CO2) emissions excluding LULUCF per capita (t CO2e/capita)', 0, 200),
    'EG.FEC.RNEW.ZS': ('Renewable energy consumption (% of total final energy consumption)', 0, 100),
    'AG.LND.FRST.ZS': ('Forest area (% of land area)', 0, 100),
    'EN.ATM.PM25.MC.M3': ('PM2.5 air pollution, mean annual exposure (micrograms per cubic meter)', 0, 500),
    'SI.POV.GINI': ('Gini index', 0, 100),
    'SI.POV.DDAY': ('Poverty headcount ratio at $3.00 a day (2021 PPP) (% of population)', 0, 100),
    'VC.IHR.PSRC.P5': ('Intentional homicides (per 100,000 people)', 0, 1000),
    'SG.GEN.PARL.ZS': ('Proportion of seats held by women in national parliaments (%)', 0, 100),
    'MS.MIL.XPND.GD.ZS': ('Military expenditure (% of GDP)', 0, 100),
}


def wdi_rows():
    return [(code, key) for rows in CATALOG.values() for code, _, _, key, _, _ in rows if '.' in key]


def wdi_files(sources, countries, read, last_year):
    """Yield (year, country, indicator, value, flags) from one bulk CSV per WDI series."""
    rows = wdi_rows()
    if {key for _, key in rows} != SERIES.keys():
        raise ValueError('WDI catalogue and expected series disagree')
    for code, key in rows:
        yield from wdi_file(sources, countries, read, last_year, code, key)


def wdi_file(sources, countries, read, last_year, code, key):
    """Yield (year, country, indicator, value, flags) from the bulk CSV of one WDI series."""
    if key not in SERIES:
        raise ValueError(f'{key}: WDI series without an expected name and range')
    name, low, high = SERIES[key]
    check = RangeCheck(f'WDI {key}', low, high)
    url = f'https://api.worldbank.org/v2/en/indicator/{key}?downloadformat=csv'
    with zipfile.ZipFile(io.BytesIO(read(f'WDI-{key}.zip', url))) as archive:
        path, = [p for p in archive.namelist() if p.startswith(f'API_{key}_DS2_') and p.endswith('.csv')]
        with csv_text(archive.open(path)) as text:
            lines = csv.reader(text)
            if next(lines)[:2] != ['Data Source', 'World Development Indicators']:
                raise ValueError(f'{key}: expected WDI export')
            next(lines)
            label, updated, *_ = next(lines)
            if label != 'Last Updated Date':
                raise ValueError(f'{key}: missing release date')
            next(lines)
            table = csv.DictReader(text)
            years = [y for y in table.fieldnames if y.isdecimal() and START_YEAR <= int(y) <= last_year]
            seen = set()
            for row in table:
                iso = row['Country Code']
                if iso not in countries:
                    continue
                if iso in seen or row['Indicator Code'] != key or row['Indicator Name'] != name:
                    raise ValueError(f'{key}: unexpected WDI series for {iso}: {row["Indicator Name"]}')
                seen.add(iso)
                for year in years:
                    if row[year] == '':
                        continue
                    value = float(row[year])
                    if check.accepts(value, f'{iso}/{year}'):
                        yield year, countries[iso], code, value, ''
            if not years or seen != countries.keys():
                raise ValueError(f'{key}: incomplete WDI country table')
    check.close()
    sources[key] = {'provider':'Světová banka', 'shortName':'WDI', 'updated':date.fromisoformat(updated).isoformat(),
                    'url':'https://data.worldbank.org/indicator/' + key, 'query':url,
                    'metadata':'https://databank.worldbank.org/metadataglossary/world-development-indicators/series/' + key}
