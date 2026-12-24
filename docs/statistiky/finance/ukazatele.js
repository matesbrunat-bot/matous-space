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
    // Příznak, který mají všechny hodnoty řady (např. modelový odhad), se vysvětluje jednou u ukazatele.
    const own = Array.from(flags).filter((c) => !(row.commonFlags || '').includes(c)).join('');
    const missing = value == null ? this.missing(db, country, year, row) : null;
    const note = [missing?.text || '', flag(own), period !== year ? period : '',
      basis === 'AC' ? 'akruálně' : basis === 'CA' ? 'hotovostně' : ''].filter(Boolean).join(' · ');
    return {country, value, note, period, scope:fiscal?.scope, breakBefore:flags.includes('b'), missing};
  },

  sourceKeys(country, row, budgetSource) {
    // Only the original debt metrics switch between Eurostat (EU) and WEO (other states).
    if (row.topic !== 'dluh' || !['dluh-hdp','saldo-hdp','prijmy-hdp','vydaje-hdp','uroky-prijmy','danova-kvota'].includes(row.code)) return [row.sourceCode];
    if (row.code === 'uroky-prijmy') return ['vydaje','prijmy'].map((id) => budgetSource(country, {id, source:'gov_10a_main'}));
    if (row.code === 'danova-kvota') return [budgetSource(country, {id:'dane', source:'gov_10a_taxag'}),
      budgetSource(country, {id:'prijmy', source:'gov_10a_main'}), country.eu === false ? 'WEO_GDP' : 'gov_10a_main_GDP'];
    if (country.eu === false) return ['WEO_GDP'];
    return [({'dluh-hdp':'gov_10dd_edpt1_GDP','saldo-hdp':'gov_10dd_edpt1_GDP'})[row.code] || 'gov_10a_main_GDP'];
  },

  years(row) {
    const start = Number(row.years[0]), end = Number(row.years.at(-1));
    return Array.from({length:end - start + 1}, (_, i) => String(start + i));
  },

  // Počet států s údajem v každém roce ukazatele.
  coverage(db, row) {
    return Object.fromEntries(row.years.map((y) => [y, db.countries.filter((c) => Number.isFinite(db.indicatorData[y]?.[c.code]?.[row.code]?.[0])).length]));
  },

  // Výchozí rok: nejnovější rok, který pokrývá aspoň 80 % nejvyššího počtu států (stejný práh jako mapa).
  // Mezi takovými roky má přednost ten, kde má údaj vybraný stát (a stát ke srovnání).
  defaultYear(db, row, country, peer) {
    const years = [...row.years].reverse();
    const has = (year, geo) => Number.isFinite(db.indicatorData[year]?.[geo]?.[row.code]?.[0]);
    const counts = this.coverage(db, row), most = Math.max(0, ...Object.values(counts));
    const dense = years.filter((y) => most && counts[y] >= .8 * most);
    const found = dense.find((y) => has(y, country.code) && (!peer || has(y, peer.code))) || dense.find((y) => has(y, country.code)) || dense[0];
    if (found) return found;
    const peers = peer ? [peer] : db.countries.filter((c) => c.eu);
    return years.find((y) => has(y, country.code) && peers.some((c) => has(y, c.code))) ||
      years.find((y) => has(y, country.code)) || years.find((y) => peers.some((c) => has(y, c.code))) || years[0];
  },

  // Zobrazená přesnost podle ukazatele (katalog: decimals). Záporná hodnota zaokrouhlí na desítky, stovky…
  format(row, value) {
    if (value == null || !Number.isFinite(value)) return '—';
    const d = Number.isInteger(row?.decimals) ? row.decimals : null;
    if (d == null) return new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:2}).format(value).replace('-', '−');
    const shown = d < 0 ? Math.round(value / 10 ** -d) * 10 ** -d : value;
    const text = new Intl.NumberFormat('cs-CZ', {minimumFractionDigits:Math.max(0, d), maximumFractionDigits:Math.max(0, d)}).format(shown);
    return (/^-0(,0*)?$/.test(text) ? text.slice(1) : text).replace('-', '−');
  },

  withUnit(row, value) {
    if (value == null) return '—';
    const unit = row.unit || '%';
    if (unit.startsWith('%')) return this.format(row, value) + ' %';
    // Miliardy od tisíce výš v bilionech (30 770 mld. USD = 30,77 bil. USD).
    if (unit.startsWith('mld.') && Math.abs(value) >= 1000) return this.format({decimals:2}, value / 1000) + '\u00a0bil.' + unit.slice(4);
    return this.format(row, value) + (/^(bezrozměrný|index )/.test(unit) ? '' : '\u00a0' + unit);
  },

  // Proč údaj chybí: zdroj stát nepokrývá, údaj ještě nevyšel, nebo se v daném roce neměřilo.
  missing(db, country, year, row) {
    const cell = db.indicatorData[year]?.[country.code]?.[row.code];
    if (cell && /[mz]/.test(cell[1] || '')) return {kind:'nevykazuje', text:'Zdroj za tento stát nevykazuje'};
    const known = row.years.filter((y) => Number.isFinite(db.indicatorData[y]?.[country.code]?.[row.code]?.[0]));
    if (!known.length) return {kind:'nepokryva', text:'Zdroj stát nepokrývá'};
    const last = known.filter((y) => y < year).at(-1);
    const lastHistorical = db.indicators.weo?.[country.code]?.[row.code]?.lastHistorical;
    const lastText = last ? ', poslední údaj ' + last + ': ' + this.withUnit(row, db.indicatorData[last][country.code][row.code][0]) : '';
    if (year > known.at(-1) || (lastHistorical && Number(year) > lastHistorical)) {
      return {kind:'nezverejneno', text:'Zatím nezveřejněno' + lastText, lastYear:last};
    }
    return {kind:'nemereno', text:'V tomto roce se neměřilo' + lastText, lastYear:last};
  },

  // Poslední dostupná hodnota nejvýše o `limit` let starší než zvolený rok.
  fallback(db, country, year, row, limit) {
    for (let back = 1; back <= limit; back++) {
      const y = String(Number(year) - back), cell = db.indicatorData[y]?.[country.code]?.[row.code];
      if (Number.isFinite(cell?.[0])) return {year:y, value:cell[0], flags:cell[1] || ''};
    }
    return null;
  },

  // Rozsah vládního sektoru: jen ústřední vláda je se souhrnem všech vládních institucí špatně srovnatelná.
  centralOnly(scope) {
    return /^(pouze )?ústřední vláda( podle metodické poznámky MMF)?$/.test(scope || '');
  },

  date(text) {
    const [y, m, d] = String(text || '').slice(0, 10).split('-');
    return d ? Number(d) + '. ' + Number(m) + '. ' + y : '';
  }
};

// Vysvětlení příznaků pro legendu pod tabulkami.
const observationFlagHelp = {
  p:'Předběžný údaj: zdroj ho může ještě opravit.',
  e:'Odhad: zdroj hodnotu dopočítal, nezměřil ji přímo.',
  b:'Zlom v řadě: zdroj změnil metodiku, hodnoty před zlomem a po něm nejsou přímo srovnatelné.',
  u:'Nízká spolehlivost: zdroj upozorňuje na malý vzorek nebo velkou nejistotu.',
  x:'Saldo OECD nesouhlasí s rozdílem příjmů a výdajů.',
  s:'Odhad Eurostatu.', d:'Odlišná definice než u ostatních států.', r:'Revidovaný údaj.'
};
