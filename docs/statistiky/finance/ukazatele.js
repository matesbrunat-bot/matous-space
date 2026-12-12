'use strict';

const observationFlags = {p:'předběžný údaj', e:'odhad', b:'zlom v řadě', m:'údaj nedostupný', c:'důvěrný údaj',
  d:'odlišná definice', f:'prognóza', i:'viz metadata', n:'nevýznamná hodnota', r:'revidovaný údaj',
  s:'odhad Eurostatu', u:'nízká spolehlivost', x:'nesouhlasí s příjmy minus výdaji', z:'nepoužije se'};

function observationNote(raw) {
  return Array.from(raw || '').filter((c) => c.trim()).map((c) => observationFlags[c] || c).join(', ');
}

const countryIndicators = {
  sections(data) {
    if (!data.indicators || !data.indicatorData) return [];
    return Object.entries(data.indicators.topics).map(([id, name]) => ({
      id, name, indicatorTopic:true, chartOnly:true, root:'', source:'',
      rows:data.indicators.items.filter((item) => item.topic === id).map((item) => ({...item, parent:'ukazatele'}))
    }));
  },

  period(kind, year) {
    if (kind === 'april') return 'duben ' + year + ' – březen ' + (Number(year) + 1);
    if (kind === 'july') return 'červenec ' + (Number(year) - 1) + ' – červen ' + year;
    if (kind === 'october') return 'říjen ' + (Number(year) - 1) + ' – září ' + year;
    if (kind === 'afghan-solar' && Number(year) <= 2020) return String(year);
    if (kind === 'solar' || kind === 'afghan-solar') return '21. března ' + year + ' – 20. března ' + (Number(year) + 1);
    if (kind === 'nepal') return '16. července ' + (Number(year) - 1) + ' – 15. července ' + year;
    if (kind === 'myanmar') return 'fiskální rok ' + (Number(year) - 1) + '/' + String(year).slice(-2);
    if (kind === 'weo-year') return 'fiskální období označené MMF ' + year;
    return String(year);
  },

  entry(db, country, year, row, flag) {
    const [value = null, flags = ''] = db.indicatorData[year]?.[country.code]?.[row.code] || [];
    const fiscal = db.indicators.weo[country.code]?.[row.code];
    const period = this.period(fiscal?.period, year);
    const basis = row.code === 'uroky-prijmy' && country.accountingBasis?.[year]?.G24_T;
    const note = [value == null ? 'Údaj nedostupný' : '', flag(flags), period !== year ? period : '',
      basis === 'AC' ? 'akruálně' : basis === 'CA' ? 'hotovostně' : ''].filter(Boolean).join(' · ');
    return {country, value, note, period, scope:fiscal?.scope, breakBefore:flags.includes('b')};
  },

  sourceKeys(country, row, budgetSource) {
    // Only the original debt metrics switch between Eurostat (EU) and WEO (other states).
    if (row.topic !== 'dluh' || !['dluh-hdp','saldo-hdp','prijmy-hdp','vydaje-hdp','uroky-prijmy'].includes(row.code)) return [row.sourceCode];
    if (row.code === 'uroky-prijmy') return ['vydaje','prijmy'].map((id) => budgetSource(country, {id, source:'gov_10a_main'}));
    if (country.eu === false) return ['WEO_GDP'];
    return [({'dluh-hdp':'gov_10dd_edpt1_GDP','saldo-hdp':'gov_10dd_edpt1_GDP'})[row.code] || 'gov_10a_main_GDP'];
  },

  years(row) {
    const start = Number(row.years[0]), end = Number(row.years.at(-1));
    return Array.from({length:end - start + 1}, (_, i) => String(start + i));
  },

  defaultYear(db, row, country, peer) {
    const years = [...row.years].reverse();
    const has = (year, geo) => Number.isFinite(db.indicatorData[year]?.[geo]?.[row.code]?.[0]);
    const peers = peer ? [peer] : db.countries.filter((c) => c.eu);
    return years.find((y) => has(y, country.code) && peers.some((c) => has(y, c.code))) ||
      years.find((y) => has(y, country.code)) || years.find((y) => peers.some((c) => has(y, c.code))) || years[0];
  }
};
