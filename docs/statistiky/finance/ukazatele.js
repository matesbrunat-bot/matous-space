'use strict';

const observationFlags = StatJazyk.L({p:'předběžný údaj', e:'odhad', b:'zlom v řadě', m:'údaj nedostupný', c:'důvěrný údaj',
  d:'odlišná definice', f:'prognóza', i:'viz metadata', n:'nevýznamná hodnota', r:'revidovaný údaj',
  s:'odhad Eurostatu', u:'nízká spolehlivost', x:'nesouhlasí s příjmy minus výdaji', z:'nepoužije se'},
{p:'provisional', e:'estimate', b:'break in series', m:'not available', c:'confidential',
  d:'definition differs', f:'forecast', i:'see metadata', n:'not significant', r:'revised',
  s:'Eurostat estimate', u:'low reliability', x:'does not equal revenue minus expenditure', z:'not applicable'});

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
    const L = StatJazyk.L;
    if (kind === 'april') return L('duben ', 'April ') + year + L(' – březen ', ' – March ') + (Number(year) + 1);
    if (kind === 'july') return L('červenec ', 'July ') + (Number(year) - 1) + L(' – červen ', ' – June ') + year;
    if (kind === 'october') return L('říjen ', 'October ') + (Number(year) - 1) + L(' – září ', ' – September ') + year;
    if (kind === 'afghan-solar' && Number(year) <= 2020) return String(year);
    if (kind === 'solar' || kind === 'afghan-solar') return L('21. března ', '21 March ') + year + L(' – 20. března ', ' – 20 March ') + (Number(year) + 1);
    if (kind === 'nepal') return L('16. července ', '16 July ') + (Number(year) - 1) + L(' – 15. července ', ' – 15 July ') + year;
    if (kind === 'myanmar') return L('fiskální rok ', 'fiscal year ') + (Number(year) - 1) + '/' + String(year).slice(-2);
    if (kind === 'weo-year') return L('fiskální období označené MMF ', 'fiscal period labelled by the IMF as ') + year;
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
      basis === 'AC' ? StatJazyk.L('akruálně', 'accrual basis') : basis === 'CA' ? StatJazyk.L('hotovostně', 'cash basis') : ''].filter(Boolean).join(' · ');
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
    if (d == null) return new Intl.NumberFormat(StatJazyk.locale, {maximumFractionDigits:2}).format(value).replace('-', '−');
    const shown = d < 0 ? Math.round(value / 10 ** -d) * 10 ** -d : value;
    const text = new Intl.NumberFormat(StatJazyk.locale, {minimumFractionDigits:Math.max(0, d), maximumFractionDigits:Math.max(0, d)}).format(shown);
    return (/^-0([.,]0*)?$/.test(text) ? text.slice(1) : text).replace('-', '−');
  },

  withUnit(row, value) {
    if (value == null) return '—';
    const unit = row.unit || '%', cesky = StatJazyk.jednotkaCs(row) || '%';
    // Česky jen „44,2 %“, anglicky celá jednotka: „44.2% of GDP“.
    if (cesky.startsWith('%')) return this.format(row, value) + StatJazyk.L(' %', unit);
    // Miliardy od tisíce výš v bilionech (30 770 mld. USD = 30,77 bil. USD).
    if (cesky.startsWith('mld.') && Math.abs(value) >= 1000) return this.format({decimals:2}, value / 1000) + '\u00a0' + StatJazyk.L('bil.' + unit.slice(4), unit.replace(/\bbn\b/, 'tn').replace('billion', 'trillion'));
    return this.format(row, value) + (/^(bezrozměrný|index )/.test(cesky) ? '' : '\u00a0' + unit);
  },

  // Proč údaj chybí: zdroj stát nepokrývá, údaj ještě nevyšel, nebo se v daném roce neměřilo.
  missing(db, country, year, row) {
    const cell = db.indicatorData[year]?.[country.code]?.[row.code];
    if (cell && /[mz]/.test(cell[1] || '')) return {kind:'nevykazuje', text:StatJazyk.L('Zdroj za tento stát nevykazuje', 'Not reported by the source for this country')};
    const known = row.years.filter((y) => Number.isFinite(db.indicatorData[y]?.[country.code]?.[row.code]?.[0]));
    if (!known.length) return {kind:'nepokryva', text:StatJazyk.L('Zdroj stát nepokrývá', 'Country not covered by the source')};
    const last = known.filter((y) => y < year).at(-1);
    const lastHistorical = db.indicators.weo?.[country.code]?.[row.code]?.lastHistorical;
    const lastText = last ? StatJazyk.L(', poslední údaj ', ', latest figure ') + last + ': ' + this.withUnit(row, db.indicatorData[last][country.code][row.code][0]) : '';
    if (year > known.at(-1) || (lastHistorical && Number(year) > lastHistorical)) {
      return {kind:'nezverejneno', text:StatJazyk.L('Zatím nezveřejněno', 'Not published yet') + lastText, lastYear:last};
    }
    return {kind:'nemereno', text:StatJazyk.L('V tomto roce se neměřilo', 'Not measured in this year') + lastText, lastYear:last};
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
    return StatJazyk.L(/^(pouze )?ústřední vláda( podle metodické poznámky MMF)?$/, /^central government( only, according to the IMF methodological note)?$/).test(scope || '');
  },

  date(text) {
    const [y, m, d] = String(text || '').slice(0, 10).split('-');
    if (!d) return '';
    return StatJazyk.english ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(StatJazyk.locale, {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'})
      : Number(d) + '. ' + Number(m) + '. ' + y;
  }
};

// Vysvětlení příznaků pro legendu pod tabulkami.
const observationFlagHelp = StatJazyk.L({
  p:'Předběžný údaj: zdroj ho může ještě opravit.',
  e:'Odhad: zdroj hodnotu dopočítal, nezměřil ji přímo.',
  b:'Zlom v řadě: zdroj změnil metodiku, hodnoty před zlomem a po něm nejsou přímo srovnatelné.',
  u:'Nízká spolehlivost: zdroj upozorňuje na malý vzorek nebo velkou nejistotu.',
  x:'Saldo OECD nesouhlasí s rozdílem příjmů a výdajů.',
  s:'Odhad Eurostatu.', d:'Odlišná definice než u ostatních států.', r:'Revidovaný údaj.'
}, {
  p:'Provisional: the source may still revise the figure.',
  e:'Estimate: the source calculated the value rather than measuring it directly.',
  b:'Break in series: the source changed its methodology, so values before and after the break are not directly comparable.',
  u:'Low reliability: the source warns of a small sample or high uncertainty.',
  x:'The OECD balance does not equal revenue minus expenditure.',
  s:'Eurostat estimate.', d:'Definition differs from other countries.', r:'Revised figure.'
});
