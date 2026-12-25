'use strict';

// Hledání ukazatele a státu: jedno pole s našeptávačem (vzor ARIA combobox).
// - Prohledává všechny položky z polí Téma a Položka (tematické ukazatele, rozpočty, sociální dávky)
//   a všechny státy. Diakritika ani velká písmena nehrají roli, stát najde i podle kódu ISO.
// - Na úvodu (prvek #uvod-hledani) si katalog načte až při prvním použití pole. Volba ukazatele
//   otevře Srovnání států, volba státu kartu státu.
// - Ve Srovnání, na Mapě a v Časových řadách se pole vloží nad pole Téma a Položka. Data převezme
//   z události statistiky:vykresleno (finance.js) a volba jen změní ukazatel nebo stát v adrese,
//   stejně jako výběrová pole. Jiný systém přechodů stránka nemá.
(() => {
  const {L, locale, english, mnozne} = StatJazyk;
  const bezDiakritiky = (s) => String(s).replace(/’/g, "'").normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Jiné běžné a anglické názvy států (bez diakritiky).
  const prezdivkyCs = {
    US:'usa spojene staty americke amerika united states of america', GB:'velka britanie anglie skotsko uk united kingdom great britain england',
    CZ:'ceska republika cesko ceske republice cr czech republic czechia', NL:'holandsko netherlands holland', KR:'jizni korea south korea',
    AE:'emiraty sae united arab emirates', CD:'kongo zair democratic republic of the congo', CG:'kongo republic of the congo',
    MK:'makedonie north macedonia', SZ:'svazijsko', MM:'barma burma', CF:'car central african republic', ZA:'jar jizni afrika south africa',
    BA:'bosna bosnia and herzegovina', CH:'svycarsko switzerland', EL:'recko greece', CN:'cina china', SK:'slovenska republika slovenske republice sr slovakia',
    KP:'kldr north korea', DE:'germany', AT:'austria', PL:'poland', FR:'france', BE:'belgium', BG:'bulgaria', DK:'denmark', EE:'estonia',
    FI:'finland', HR:'croatia', IE:'ireland', IT:'italy', CY:'cyprus', LT:'lithuania', LV:'latvia', LU:'luxembourg', HU:'hungary',
    PT:'portugal', RO:'romania', SI:'slovenia', ES:'spain', SE:'sweden', IS:'iceland', NO:'norway', JP:'japan', CA:'canada', AU:'australia',
    MX:'mexico', NZ:'new zealand', IL:'israel', CO:'colombia', CR:'costa rica', TR:'turkey', TH:'thailand', AL:'albania', ID:'indonesia',
    PH:'philippines', SA:'saudi arabia', IN:'india', AR:'argentina', AM:'armenia', AZ:'azerbaijan', BY:'belarus', BO:'bolivia', BR:'brazil',
    CI:'ivory coast', CM:'cameroon', DJ:'djibouti', DZ:'algeria', EC:'ecuador', ET:'ethiopia', GE:'georgia', GQ:'equatorial guinea', IR:'iran',
    IQ:'iraq', JO:'jordan', KZ:'kazakhstan', KE:'kenya', KG:'kyrgyzstan', KH:'cambodia', KW:'kuwait', LB:'lebanon', LR:'liberia', LY:'libya',
    MA:'morocco', MC:'monaco', MD:'moldova', ME:'montenegro', MN:'mongolia', MZ:'mozambique', MR:'mauritania', NA:'namibia', NG:'nigeria',
    NI:'nicaragua', QA:'qatar', RU:'russia', SD:'sudan', SM:'san marino', SO:'somalia', RS:'serbia', SS:'south sudan', SR:'suriname',
    SY:'syria', TD:'chad', TJ:'tajikistan', TN:'tunisia', TZ:'tanzania', UA:'ukraine', YE:'yemen', ZM:'zambia', PK:'pakistan', LI:'liechtenstein'
  };
  // Anglická verze: jiné názvy a přídavná jména („czech debt“). Základní název přidá seznam států.
  const prezdivkyEn = {
    US:'usa united states of america american america', GB:'uk great britain british england english scotland scottish wales welsh northern ireland',
    CZ:'czech republic czech', SK:'slovak republic slovak', NL:'holland dutch the netherlands', KR:'korea korean republic of korea', KP:'dprk',
    AE:'uae emirates', CD:'democratic republic of the congo congo drc zaire', CG:'congo congo-brazzaville', MK:'macedonia macedonian', SZ:'swaziland',
    MM:'burma burmese', CF:'car', CI:'ivory coast cote divoire', TR:'turkey turkish', BA:'bosnia bosnian herzegovina', ZA:'rsa south african',
    RU:'russian federation russian', DE:'german', AT:'austrian', PL:'polish', FR:'french', BE:'belgian', BG:'bulgarian', DK:'danish', EE:'estonian',
    FI:'finnish', HR:'croatian', IE:'irish republic of ireland', IT:'italian', CY:'cypriot', LT:'lithuanian', LV:'latvian', HU:'hungarian', MT:'maltese',
    PT:'portuguese', RO:'romanian', SI:'slovenian slovene', ES:'spanish', SE:'swedish', EL:'greek', IS:'icelandic', NO:'norwegian', CH:'swiss',
    JP:'japanese', CA:'canadian', AU:'australian', MX:'mexican', NZ:'nz', IL:'israeli', CL:'chilean', CO:'colombian', CN:'chinese prc', IN:'indian',
    ID:'indonesian', TH:'thai', PH:'philippine', VN:'viet nam vietnamese', MY:'malaysian', PK:'pakistani', SA:'ksa saudi', BR:'brazilian',
    AR:'argentine argentinian', UA:'ukrainian', RS:'serbian', AL:'albanian', EG:'egyptian', NG:'nigerian', IR:'iranian', SV:'salvador', SR:'surinam', GM:'the gambia',
    KG:'kyrgyz republic', LA:'lao', SY:'syrian', MD:'moldovan', BY:'belorussia', KZ:'kazakh'
  };
  const prezdivky = english ? prezdivkyEn : prezdivkyCs;
  // Běžná slova pro ukazatele, jejichž název je nemá. Přesná shoda stojí ve výsledcích nahoře.
  const synonymaCs = {
    'dluh.dluh-hdp':'státní dluh, dluh státu, zadlužení, zadluženost, dluhy',
    'dluh.saldo-hdp':'schodek, deficit, přebytek, státní rozpočet, rozpočet, hospodaření státu',
    'dluh.prijmy-hdp':'státní příjmy', 'dluh.vydaje-hdp':'státní výdaje', 'dluh.danova-kvota':'daně, zdanění, daňové zatížení',
    'ekonomika.hdp':'hrubý domácí produkt, velikost ekonomiky',
    'ekonomika.hdp-obyvatele':'životní úroveň, HDP na hlavu, bohatství',
    'ekonomika.rust-hdp':'ekonomický růst, hospodářský růst, růst ekonomiky, recese',
    'ekonomika.inflace':'spotřebitelská inflace, zdražování, růst cen, ceny',
    'prace.nezamestnanost':'lidé bez práce, nezaměstnaní',
    'ekonomika.investice':'investice, tvorba hrubého fixního kapitálu', 'ekonomika.vyvoz':'export', 'ekonomika.dovoz':'import', 'ekonomika.vyroba':'průmysl',
    'ekonomika.mzda-cista':'průměrná mzda, mzda, mzdy, čistá mzda, plat, platy, průměrný plat, výplata, čistý roční výdělek při průměrné mzdě',
    'ekonomika.ceny-bydleni':'ceny bytů, ceny nemovitostí, ceny domů, nemovitosti, byty',
    'demografie.obyvatele':'obyvatelstvo, obyvatelé, populace, lidé, počet lidí, lidnatost', 'demografie.seniori':'důchodci, stárnutí',
    'demografie.plodnost':'úhrnná plodnost, počet dětí na ženu', 'demografie.median-vek':'průměrný věk', 'demografie.migrace':'imigrace, přistěhovalci, stěhování',
    'zdravi.doziti':'délka života, střední délka života, průměrná délka života, dožití',
    'podminky.pitna-voda':'přístup k pitné vodě, pitná voda, alespoň základní služba pitné vody',
    'prace.nahradovy-pomer':'náhradový poměr důchodů, výše důchodu', 'prace.hodiny':'pracovní doba',
    'vzdelavani.vydaje-vzdelavani':'vzdělávání, školství, školy', 'vzdelavani.vyzkum':'věda',
    'vzdelavani.zapis-stredni':'střední školy, hrubá míra zápisu do sekundárního vzdělávání',
    'vzdelavani.zapis-terciarni':'vysoké školy, univerzity, vysokoškoláci, hrubá míra zápisu do terciárního vzdělávání',
    'vzdelavani.dokonceni-primarni':'základní školy, dokončení primárního vzdělávání',
    'prostredi.co2':'emise, klima, uhlíková stopa', 'prostredi.pm25':'znečištění ovzduší, kvalita ovzduší, smog',
    'spolecnost.vrazdy':'vraždy, kriminalita, zločinnost', 'spolecnost.gini':'nerovnost, příjmová nerovnost',
    'spolecnost.vojenske-vydaje':'armáda, obrana, zbrojení, výdaje na armádu',
    'vydaje.D62PAY_GF1002':'důchody, důchod, starobní důchody, penze', 'spr_exp_fol.CASH_P_OLD_PEN':'důchody, důchod, starobní důchody, penze',
    'spr_exp_ffa.CASH_P_MNTCHB':'mateřská', 'spr_exp_ffa.CASH_P_PARL':'rodičovská, rodičák', 'spr_exp_ffa.CASH_P_FAM_ALL':'přídavky na děti, dětské přídavky',
    'spr_exp_fun.CASH_P_UNE_FULL':'podpora v nezaměstnanosti', 'ucel.GF02':'armáda', 'ucel.GF0301':'policie', 'ucel.GF09':'školství'
  };
  const synonymaEn = {
    'dluh.dluh-hdp':'debt, public debt, national debt, government debt, sovereign debt, state debt, indebtedness, debt to gdp, debt-to-gdp ratio',
    'dluh.saldo-hdp':'deficit, surplus, budget, budget deficit, budget balance, budget surplus, government deficit, fiscal balance, net lending',
    'dluh.prijmy-hdp':'government revenue, public revenues, state revenue', 'dluh.vydaje-hdp':'government spending, public spending, state spending, government expenditure',
    'dluh.uroky-prijmy':'interest, interest payments, debt service', 'dluh.danova-kvota':'tax, taxes, taxation, tax burden, tax revenue',
    'ekonomika.hdp':'gdp, gross domestic product, size of the economy, nominal gdp',
    'ekonomika.hdp-obyvatele':'gdp per person, gdp per head, standard of living, living standards, wealth, income per person, purchasing power parity',
    'ekonomika.rust-hdp':'economic growth, gdp growth, growth, recession',
    'ekonomika.inflace':'consumer price inflation, cpi, rising prices, prices, cost of living',
    'prace.nezamestnanost':'unemployment, unemployed, jobless, joblessness, jobless rate, out of work',
    'prace.zamestnanost':'employment, employment rate, jobs', 'prace.nezamestnanost-mladych':'youth unemployment, young unemployed',
    'ekonomika.investice':'investment, gross fixed capital formation, gross capital formation', 'ekonomika.vyvoz':'export, exports', 'ekonomika.dovoz':'import, imports',
    'ekonomika.vyroba':'industry, manufacturing', 'ekonomika.bezny-ucet':'current account, balance of payments', 'ekonomika.uspory':'savings, saving',
    'ekonomika.mzda-cista':'wage, wages, average wage, net wage, salary, salaries, average salary, pay, take-home pay, earnings',
    'ekonomika.ceny-bydleni':'house prices, housing prices, property prices, real estate, home prices, flats',
    'demografie.obyvatele':'population, people, number of people, inhabitants', 'demografie.seniori':'elderly, seniors, pensioners, ageing, aging, old people, over 65',
    'demografie.deti':'children, under 15', 'demografie.plodnost':'fertility, fertility rate, total fertility rate, births per woman',
    'demografie.median-vek':'average age', 'demografie.migrace':'immigration, migration, migrants, emigration',
    'demografie.porodnost':'births, birth rate', 'demografie.umrtnost':'deaths, death rate, mortality',
    'zdravi.doziti':'life expectancy, lifespan, longevity, average lifespan', 'zdravi.vydaje-zdravi':'health spending, healthcare spending, healthcare',
    'zdravi.ockovani':'vaccination, vaccines', 'podminky.pitna-voda':'clean water, safe water, at least basic drinking water services',
    'podminky.elektrina':'electricity', 'podminky.internet':'internet, online', 'prace.nahradovy-pomer':'pension replacement ratio, aggregate replacement ratio, pension level',
    'prace.hodiny':'working time, working hours, working week', 'prace.aktivita':'participation rate, labor force participation',
    'vzdelavani.vydaje-vzdelavani':'education, education spending, schools', 'vzdelavani.vyzkum':'research, science, r&d, r and d',
    'vzdelavani.zapis-stredni':'secondary schools, high school', 'vzdelavani.zapis-terciarni':'universities, university, college, higher education, students',
    'vzdelavani.dokonceni-primarni':'primary schools, elementary school', 'vzdelavani.gramotnost':'literacy',
    'prostredi.co2':'emissions, carbon emissions, climate, carbon footprint, co2, greenhouse gases', 'prostredi.pm25':'air pollution, air quality, smog, pollution',
    'prostredi.obnovitelne':'renewables, renewable energy, green energy', 'prostredi.lesy':'forests, deforestation',
    'spolecnost.hdi':'hdi', 'spolecnost.vrazdy':'murder, murders, homicide, homicides, homicide rate, murder rate, crime', 'spolecnost.gini':'inequality, income inequality, gini index',
    'spolecnost.chudoba':'poverty', 'spolecnost.vojenske-vydaje':'army, defence, defense, defence spending, defense spending, military, military spending, arms',
    'vydaje.D62PAY_GF1002':'pension, pensions, old-age pensions, retirement', 'spr_exp_fol.CASH_P_OLD_PEN':'pension, pensions, old-age pensions, retirement',
    'spr_exp_ffa.CASH_P_MNTCHB':'maternity, maternity pay, maternity leave', 'spr_exp_ffa.CASH_P_PARL':'parental leave, parental allowance', 'spr_exp_ffa.CASH_P_FAM_ALL':'child benefit, child benefits, child allowance',
    'spr_exp_fun.CASH_P_UNE_FULL':'unemployment benefit, unemployment benefits', 'ucel.GF02':'army', 'ucel.GF0301':'police', 'ucel.GF09':'schools'
  };
  const synonyma = english ? synonymaEn : synonymaCs;
  const bezMetodiky = (name) => name.replace(/\s*\((?:COFOG|ESSPROS)\)/g, '');
  const NEJVIC = 12;
  let pocitadlo = 0;

  // Položky hledání: ukazatele ze všech témat (bez sekcí jen pro jeden stát) a státy.
  function polozky(sections, countries) {
    const vysledek = [];
    // Tematické ukazatele mají při stejné shodě přednost před rozpočtovými položkami.
    const poradi = [...sections].sort((a, b) => Boolean(b.indicatorTopic) - Boolean(a.indicatorTopic));
    for (const section of poradi) {
      if (section.country || section.profile) continue;
      const rows = section.rows.filter((row) => row.parent);
      const tema = bezMetodiky(section.name);
      const skupina = section.indicatorTopic ? '' : section.source?.startsWith('spr_') ? L('sociální dávky', 'social benefits') : L('rozpočet', 'budget');
      const kde = skupina ? tema + ' (' + skupina + ')' : tema;
      for (const row of rows) {
        const dvojnik = rows.some((o) => o.code !== row.code && o.name === row.name);
        const rodic = dvojnik && section.rows.find((o) => o.code === row.parent)?.name;
        const nazev = rodic ? row.name + ' · ' + rodic : row.name;
        vysledek.push({druh:'ukazatel', nazev, kde, klic:section.id + '.' + row.code,
          synonyma:bezDiakritiky(synonyma[section.id + '.' + row.code] || '').split(', ').filter(Boolean), rozpocet:!section.indicatorTopic,
          text:bezDiakritiky(nazev), okoli:bezDiakritiky(tema + ' ' + skupina + ' ' + row.code), vek:section.id === 'vek'});
      }
    }
    for (const c of countries) {
      vysledek.push({druh:'stat', nazev:c.name, kod:c.code, text:bezDiakritiky(c.name),
        okoli:bezDiakritiky(c.code + ' ' + (prezdivky[c.code] || '') + (c.code === 'EL' ? ' gr' : '') + (c.code === 'GB' ? ' uk' : ''))});
    }
    return vysledek;
  }

  const okoliSlov = (p) => ' ' + p.okoli + ' ' + (p.synonyma || []).join(' ') + ' ';

  // Nižší skóre = lepší shoda; null = položka neodpovídá všem slovům dotazu.
  function skore(p, dotaz, slova) {
    const okoli = okoliSlov(p);
    if (!slova.every((s) => p.text.includes(s) || okoli.includes((p.druh === 'stat' ? ' ' : '') + s))) return null;
    if (p.druh === 'stat' && (p.text === dotaz || okoli.includes(' ' + dotaz + ' '))) return -1;
    if (p.synonyma?.includes(dotaz)) return -.5;
    const s = p.text.startsWith(dotaz) ? 0 : p.text.split(/[\s·(),–-]+/).some((w) => w.startsWith(slova[0])) ? 1 : p.text.includes(dotaz) ? 2 : 3;
    // Rozpočtové položky a dávky jdou až za tematické ukazatele. Věkové skupiny pyramidy
    // (Muži · 0–4 let…) jsou dlouhý seznam, mají až za ostatními.
    return s + (p.vek ? 4 : 0) + (p.rozpocet ? 2 : 0) + (p.druh === 'stat' ? 0 : .5);
  }

  // Slovo s jedním překlepem (chybějící, přebytečné, zaměněné nebo přehozené písmeno) proti začátku slova v názvu.
  function preklep(w, t) {
    if (w.length < 5) return t.startsWith(w);
    let i = 0;
    while (i < w.length && w[i] === t[i]) i++;
    if (i === w.length) return true;
    return i > 0 && (t.startsWith(w.slice(i + 1), i + 1) || t.startsWith(w.slice(i), i + 1) || t.startsWith(w.slice(i + 1), i) ||
      (w[i] === t[i + 1] && w[i + 1] === t[i] && t.startsWith(w.slice(i + 2), i + 2)));
  }

  function shody(seznam, q) {
    const slova = q.split(' ');
    // Při stejném skóre rozhoduje pořadí v katalogu (hlavní ukazatel tématu bývá první).
    return seznam.map((p, i) => ({p, i, s:skore(p, q, slova)})).filter((x) => x.s != null)
      .sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.p);
  }
  function shodySPreklepem(seznam, q) {
    const slova = q.split(' ');
    return seznam.filter((p) => {
      const nazev = (p.text + okoliSlov(p)).split(/[\s·(),–-]+/);
      return slova.every((w) => nazev.some((t) => preklep(w, t)));
    });
  }

  // „inflace v Německu“: část dotazu, která je názvem státu (i skloňovaným), a zbytek pro ukazatel.
  const predlozky = new Set(english ? ['in', 'of', 'for', 'and', 'the', 'at', 'on', 'from', 'by', 'to', 'is', 'a', 's'] : ['v', 've', 'na', 'u', 'z', 'ze', 'do', 'a', 'pro', 'za']);
  // Samotné obecné slovo z názvu není stát („republic“, „united“).
  const obecna = new Set(english ? ['republic', 'united', 'states', 'south', 'north', 'northern', 'new', 'central', 'democratic', 'federation'] : ['republika']);
  function oddelStat(seznam, q) {
    const slova = q.split(' '), staty = seznam.filter((p) => p.druh === 'stat');
    const presne = (p, cast) => p.text === cast || (cast.length > 1 && (' ' + p.okoli + ' ').includes(' ' + cast + ' '));
    const sklonene = (p, cast) => cast.length > 3 && !cast.includes(' ') &&
      [p.text, ...p.okoli.split(' ')].some((t) => t.length > 3 && Math.abs(t.length - cast.length) < 2 && preklep(cast.padEnd(5), t.padEnd(5)));
    for (const shoda of [presne, sklonene]) {
      for (let delka = Math.min(4, slova.length - 1); delka; delka--) {
        for (let i = slova.length - delka; i >= 0; i--) {
          const cast = slova.slice(i, i + delka).join(' ');
          const zbytek = slova.filter((w, j) => (j < i || j >= i + delka) && !predlozky.has(w)).join(' ');
          const stat = zbytek && !predlozky.has(cast) && !obecna.has(cast) && staty.find((p) => shoda(p, cast));
          if (stat) return {stat, zbytek};
        }
      }
    }
    return null;
  }

  function hledej(seznam, dotaz) {
    let cely = bezDiakritiky(dotaz).trim().replace(/\s+/g, ' ');
    if (english) cely = cely.replace(/'s(?= |$)/g, '').replace(/ ?\?$/, '');
    // „inflace 2022“: rok v názvu žádné položky není, hledá se zbytek dotazu.
    const q = cely.replace(english ? /(^| )((in|for) )?(the )?(year )?20\d\d(?= |$)/g : /(^| )((v |za )?(roce|rok) )?20\d\d(?= |$)/g, '').trim() || cely;
    if (!q) return [];
    const presne = shody(seznam, q);
    if (presne.length) return presne;
    const cast = oddelStat(seznam, q);
    if (cast) {
      const ukazatele = seznam.filter((p) => p.druh !== 'stat');
      const nalezene = shody(ukazatele, cast.zbytek);
      return (nalezene.length ? nalezene : shodySPreklepem(ukazatele, cast.zbytek))
        .map((p) => ({...p, nazev:p.nazev + ' · ' + cast.stat.nazev, kod:cast.stat.kod}));
    }
    return shodySPreklepem(seznam, q);
  }

  function uzel(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  // Pole s našeptávačem. nacti() vrací seznam položek (může být asynchronní), vyber(p) provede volbu.
  function vytvorPole({popisek, napoveda, popisStatu, nacti, vyber}) {
    const cislo = ++pocitadlo;
    const obal = uzel('div', 'hledani');
    const label = uzel('label', 'hledani-popisek', popisek);
    const input = uzel('input', 'hledani-pole');
    const list = uzel('ul', 'hledani-nabidka');
    const stav = uzel('p', 'hledani-stav');
    input.id = 'hledani-pole-' + cislo;
    list.id = 'hledani-nabidka-' + cislo;
    label.htmlFor = input.id;
    Object.assign(input, {type:'search', autocomplete:'off', spellcheck:false, placeholder:napoveda});
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', list.id);
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', popisek);
    list.hidden = true;
    stav.setAttribute('role', 'status');
    stav.className = 'hledani-stav';
    const misto = uzel('div', 'hledani-misto');
    misto.append(input, list);
    obal.append(label, misto, stav);

    let seznam = null, vysledky = [], aktivni = -1, nacitani = null;

    async function data() {
      if (seznam) return seznam;
      nacitani ||= Promise.resolve(nacti()).then((s) => (seznam = s)).catch(() => { nacitani = null; return null; });
      return nacitani;
    }

    function zavri() {
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      aktivni = -1;
    }

    function zvyrazni(i) {
      aktivni = i;
      for (const [j, li] of [...list.children].entries()) li.setAttribute('aria-selected', String(j === i));
      const li = list.children[i];
      if (li) {
        input.setAttribute('aria-activedescendant', li.id);
        li.scrollIntoView({block:'nearest'});
      } else input.removeAttribute('aria-activedescendant');
    }

    async function ukaz() {
      const dotaz = input.value;
      const s = await data();
      if (dotaz !== input.value) return;
      if (!s) {
        stav.textContent = L('Seznam ukazatelů a států se nepodařilo načíst.', 'The list of indicators and countries could not be loaded.');
        return zavri();
      }
      const vse = hledej(s, dotaz);
      vysledky = vse.slice(0, NEJVIC);
      list.replaceChildren(...vysledky.map((p, i) => {
        const li = uzel('li', 'hledani-volba hledani-' + p.druh);
        li.id = list.id + '-' + i;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.append(uzel('span', 'hledani-nazev', p.nazev), uzel('span', 'hledani-kde', p.druh === 'stat' ? popisStatu : p.kde));
        return li;
      }));
      if (!dotaz.trim()) stav.textContent = '';
      else if (!vse.length) stav.textContent = L('Nic nenalezeno. Zkus jiné slovo nebo kratší část názvu.', 'Nothing found. Try another word or a shorter part of the name.');
      else stav.textContent = vse.length > NEJVIC ? L('Zobrazeno ' + NEJVIC + ' z ' + vse.length + ' výsledků, upřesni hledání.', 'Showing ' + NEJVIC + ' of ' + vse.length + ' results. Add another word to narrow the search.') :
        vse.length + ' ' + mnozne(vse.length, ['výsledek', 'výsledky', 'výsledků'], ['result', 'results']);
      const otevrit = vysledky.length > 0;
      list.hidden = !otevrit;
      input.setAttribute('aria-expanded', String(otevrit));
      zvyrazni(otevrit ? 0 : -1);
    }

    function zvol(i) {
      const p = vysledky[i];
      if (!p) return;
      zavri();
      input.value = '';
      stav.textContent = '';
      vyber(p);
    }

    input.addEventListener('focus', () => { data(); });
    input.addEventListener('input', ukaz);
    input.addEventListener('keydown', (e) => {
      const n = vysledky.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (list.hidden) { if (input.value.trim()) ukaz(); return; }
        if (!n) return;
        zvyrazni(e.key === 'ArrowDown' ? (aktivni + 1) % n : (aktivni - 1 + n) % n);
      } else if (e.key === 'Enter') {
        if (!list.hidden && aktivni >= 0) {
          e.preventDefault();
          zvol(aktivni);
        }
      } else if (e.key === 'Escape') {
        if (!list.hidden) {
          e.preventDefault();
          zavri();
        } else if (input.value) {
          e.preventDefault();
          input.value = '';
          stav.textContent = '';
        }
      } else if (e.key === 'Tab') zavri();
    });
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) zavri(); }, 0));
    // Kliknutí do nabídky nesmí vzít poli fokus dřív, než se volba provede.
    list.addEventListener('pointerdown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const li = e.target.closest('li[role=option]');
      if (li) zvol([...list.children].indexOf(li));
    });
    list.addEventListener('pointermove', (e) => {
      const li = e.target.closest('li[role=option]');
      if (li) {
        const i = [...list.children].indexOf(li);
        if (i !== aktivni) zvyrazni(i);
      }
    });
    return obal;
  }

  // ---------- Úvod ----------
  function uvod(misto) {
    const base = new URL('data/v1/', StatJazyk.koren);
    async function nacti() {
      const shared = window.statistikyIndex ||= fetch(new URL('index.json', base), {cache:'no-cache'})
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      const index = await shared.catch((e) => { window.statistikyIndex = null; throw e; });
      const odpoved = await fetch(new URL(index.catalog, base));
      if (!odpoved.ok) throw new Error('HTTP ' + odpoved.status);
      const katalog = StatJazyk.data(await odpoved.json());
      const temata = Object.entries(katalog.indicators?.topics || {}).map(([id, name]) => ({id, name, indicatorTopic:true,
        rows:katalog.indicators.items.filter((i) => i.topic === id).map((i) => ({...i, parent:'ukazatele'}))}));
      const kryti = {id:'kryti', name:L('Rozpočtová bilance', 'Budget balance'), source:'gov_10a_main',
        rows:[{code:'TE', parent:null, name:L('Výdaje celkem', 'Total expenditure')}, {code:'TR', parent:'TE', name:L('Krytí veřejných výdajů příjmy', 'Public expenditure covered by revenue')}]};
      const staty = katalog.countries.filter((c) => index.countries?.[c.code]).sort((a, b) => a.name.localeCompare(b.name, locale));
      return polozky([...katalog.sections, kryti, ...temata], staty);
    }
    misto.replaceChildren(vytvorPole({
      popisek:L('Najít ukazatel nebo stát', 'Find an indicator or country'), napoveda:L('Např. nezaměstnanost, dožití, Německo', 'E.g. unemployment, debt, Germany'), popisStatu:L('Stát · karta státu', 'Country · profile'), nacti,
      vyber(p) {
        location.href = p.druh === 'stat' ? 'staty/#' + new URLSearchParams({stat:p.kod}) :
          'finance/#' + new URLSearchParams({zobrazeni:'srovnani', ukazatel:p.klic, ...(p.kod && {stat:p.kod})});
      }
    }));
    misto.hidden = false;
  }

  // ---------- Srovnání, Mapa a Časové řady ----------
  function finance() {
    const filtry = document.querySelector('#comparison .comparison-filters');
    if (!filtry) return;
    let db = null, pole = null, pohled = 'srovnani';
    const pohledy = ['srovnani', 'mapa', 'vyvoj'];
    window.addEventListener('statistiky:vykresleno', (e) => {
      try { obnov(e); } catch (chyba) { console.warn('Hledání:', chyba); }
    });
    function obnov(e) {
      const view = e.detail?.view;
      if (view) pohled = view;
      if (e.detail?.db && e.detail.db !== db) {
        db = e.detail.db;
        pole?.remove();
        pole = null;
      }
      if (!db) return;
      if (!pole) {
        pole = vytvorPole({
          popisek:L('Najít ukazatel nebo stát', 'Find an indicator or country'), napoveda:L('Např. nezaměstnanost, dožití, Německo', 'E.g. unemployment, debt, Germany'), popisStatu:L('Vybrat stát', 'Choose country'),
          nacti:() => polozky(db.sections, db.countries),
          vyber(p) {
            const fragment = location.hash.slice(1);
            const params = new URLSearchParams(fragment.includes('=') ? fragment : '');
            params.delete('zobrazeni');
            if (p.kod) {
              params.set('stat', p.kod);
              if (params.get('porovnat') === p.kod) params.delete('porovnat');
            }
            if (p.klic) {
              params.set('ukazatel', p.klic);
              for (const k of ['poradi-od', 'poradi-do', 'poradi-hledat']) params.delete(k);
            }
            location.hash = 'zobrazeni=' + pohled + '&' + params;
          }
        });
        pole.classList.add('hledani-srovnani');
        filtry.before(pole);
      }
      pole.hidden = !pohledy.includes(view) || document.getElementById('comparison')?.classList.contains('table-mode');
    }
  }

  window.StatistikyHledani = window.StatHledani = {polozky, hledej, vytvorPole, prezdivky};
  const misto = document.getElementById('uvod-hledani');
  if (misto) uvod(misto);
  else finance();
})();
