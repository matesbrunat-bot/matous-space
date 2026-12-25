'use strict';

// Společný zdroj směru ukazatelů („víc je lépe / hůře“) a referenčních hranic a cílů
// (Maastricht, inflační cíl, NATO, cíle OSN …). Čtou ho mapa (střed divergentní stupnice),
// časové řady a žebříček (vodorovná nebo svislá čárkovaná čára), popis jednotky ve srovnání
// a graf Vzdálenost od cíle (grafy/cile.js). Hodnoty měň jen tady.
//
// Hranice: kod ukazatele, tema, hodnota, smer ('nejvyse' = hodnota má být nejvýše hranice,
// 'aspon' = aspoň hranice, 'kolem' = blízko hodnoty), druh ('hranice' | 'cíl' | 'reference'),
// kratce (popisek čáry), popis, zdroj, url, plati (komu je určena), clen(stát) → bool,
// pozn, mapa:{popis, kratce} = přirozený střed mapy, cile:false = nepatří do grafu Vzdálenost od cíle.
// Každou hranici jsme ověřili v uvedeném zdroji (prosinec 2026).
const StatHranice = (() => {
  const {L} = StatJazyk;
  const NATO = 'AL BE BG CA CZ DE DK EE EL ES FI FR GB HR HU IS IT LT LU LV ME MK NL NO PL PT RO SE SI SK TR US'.split(' ');
  const seznam = [
    {kod:'dluh-hdp', tema:'dluh', hodnota:60, smer:'nejvyse', druh:'hranice', kratce:L('Maastricht 60 % HDP', 'Maastricht 60% of GDP'),
      popis:L('Referenční hodnota hrubého veřejného dluhu 60 % HDP', 'Reference value for gross public debt of 60% of GDP'),
      zdroj:L('Čl. 126 odst. 2 SFEU a čl. 1 Protokolu č. 12 o postupu při nadměrném schodku', 'Article 126(2) TFEU and Article 1 of Protocol No 12 on the excessive deficit procedure'),
      url:'https://eur-lex.europa.eu/eli/treaty/tfeu_2016/pro_12/oj/eng', plati:L('členské státy EU', 'EU member states'), clen:(c) => c.eu === true,
      mapa:{popis:L('Maastricht 60 % HDP', 'Maastricht 60% of GDP'), kratce:L('Maastricht 60 %', 'Maastricht 60%')}},
    {kod:'saldo-hdp', tema:'dluh', hodnota:-3, smer:'aspon', druh:'hranice', kratce:L('Maastricht −3 % HDP', 'Maastricht −3% of GDP'),
      popis:L('Referenční hodnota schodku veřejných financí 3 % HDP', 'Reference value for the government deficit of 3% of GDP'),
      zdroj:L('Čl. 126 odst. 2 SFEU a čl. 1 Protokolu č. 12 o postupu při nadměrném schodku', 'Article 126(2) TFEU and Article 1 of Protocol No 12 on the excessive deficit procedure'),
      url:'https://eur-lex.europa.eu/eli/treaty/tfeu_2016/pro_12/oj/eng', plati:L('členské státy EU', 'EU member states'), clen:(c) => c.eu === true,
      mapa:{popis:L('Maastricht −3 % HDP', 'Maastricht −3% of GDP'), kratce:L('Maastricht −3 %', 'Maastricht −3%')}},
    {kod:'vojenske-vydaje', tema:'spolecnost', hodnota:2, smer:'aspon', druh:'cíl', kratce:L('NATO 2 % HDP (Wales 2014)', 'NATO 2% of GDP (Wales 2014)'),
      popis:L('Směrnice NATO vydávat na obranu aspoň 2 % HDP', 'NATO guideline to spend at least 2% of GDP on defence'),
      zdroj:L('Deklarace summitu NATO ve Walesu 2014, odst. 14', 'NATO Wales Summit Declaration 2014, paragraph 14'),
      url:'https://www.nato.int/cps/en/natohq/official_texts_112964.htm', plati:L('členové NATO', 'NATO members'), clen:(c) => NATO.includes(c.code),
      pozn:L('NATO počítá obranné výdaje podle vlastní definice, naše řada je ze SIPRI.', 'NATO uses its own definition of defence expenditure, our series comes from SIPRI.'),
      mapa:{popis:L('Cíl NATO 2 % HDP', 'NATO target 2% of GDP'), kratce:L('NATO 2 %', 'NATO 2%')}},
    {kod:'vojenske-vydaje', tema:'spolecnost', hodnota:3.5, smer:'aspon', druh:'cíl', kratce:L('NATO 3,5 % HDP do 2035 (Haag 2025)', 'NATO 3.5% of GDP by 2035 (The Hague 2025)'),
      popis:L('Závazek vydávat do roku 2035 aspoň 3,5 % HDP na základní obranné potřeby (součást cíle 5 % HDP)', 'Commitment to spend at least 3.5% of GDP on core defence requirements by 2035 (part of the 5% of GDP target)'),
      zdroj:L('Deklarace summitu NATO v Haagu 2025, odst. 2–3', 'NATO The Hague Summit Declaration 2025, paragraphs 2–3'),
      url:'https://www.nato.int/en/about-us/official-texts-and-resources/official-texts/2025/06/25/the-hague-summit-declaration', plati:L('členové NATO (termín 2035)', 'NATO members (by 2035)'),
      clen:(c) => NATO.includes(c.code), pozn:L('Termín je rok 2035. NATO počítá obranné výdaje podle vlastní definice, naše řada je ze SIPRI.', 'The deadline is 2035. NATO uses its own definition of defence expenditure, our series comes from SIPRI.')},
    {kod:'umrtnost-do-peti', tema:'zdravi', hodnota:25, smer:'nejvyse', druh:'cíl', kratce:L('SDG 3.2: nejvýše 25 na 1 000', 'SDG 3.2: at most 25 per 1,000'), jednotka:L('na 1 000', 'per 1,000'),
      popis:L('Úmrtnost do pěti let nejvýše 25 na 1 000 živě narozených do roku 2030', 'Under-five mortality of at most 25 per 1,000 live births by 2030'),
      zdroj:L('Cíl udržitelného rozvoje 3.2 (OSN, Agenda 2030)', 'Sustainable Development Goal target 3.2 (UN, 2030 Agenda)'),
      url:'https://data.unicef.org/topic/child-survival/child-survival-sdgs/', plati:L('všechny státy (do 2030)', 'all countries (by 2030)'), clen:() => true},
    {kod:'ockovani', tema:'zdravi', hodnota:90, smer:'aspon', druh:'cíl', kratce:L('IA2030: 90 % DTP3', 'IA2030: 90% DTP3'),
      popis:L('Globální cíl proočkovanosti 90 % (DTP3) do roku 2030', 'Global immunisation coverage target of 90% (DTP3) by 2030'),
      zdroj:L('WHO, Immunization Agenda 2030, ukazatel IG 3.1', 'WHO, Immunization Agenda 2030, indicator IG 3.1'),
      url:'https://www.who.int/data/gho/indicator-metadata-registry/imr-details/7791', plati:L('globální cíl (do 2030)', 'global target (by 2030)'), clen:() => true,
      pozn:L('Cíl je stanoven pro svět jako celek, ne pro jednotlivé státy.', 'The target is set for the world as a whole, not for individual countries.')},
    {kod:'elektrina', tema:'podminky', hodnota:100, smer:'aspon', druh:'cíl', kratce:L('SDG 7.1: 100 %', 'SDG 7.1: 100%'),
      popis:L('Všeobecný přístup k elektřině do roku 2030 (ukazatel SDG 7.1.1)', 'Universal access to electricity by 2030 (SDG indicator 7.1.1)'),
      zdroj:L('Cíl udržitelného rozvoje 7.1 (OSN, Agenda 2030)', 'Sustainable Development Goal target 7.1 (UN, 2030 Agenda)'),
      url:'https://unstats.un.org/sdgs/metadata/', plati:L('všechny státy (do 2030)', 'all countries (by 2030)'), clen:() => true},
    {kod:'pitna-voda', tema:'podminky', hodnota:100, smer:'aspon', druh:'cíl', kratce:L('SDG 1.4: 100 %', 'SDG 1.4: 100%'),
      popis:L('Přístup všech lidí k základním službám včetně základní služby pitné vody do roku 2030 (součást ukazatele SDG 1.4.1)', 'Access for everyone to basic services, including basic drinking water, by 2030 (part of SDG indicator 1.4.1)'),
      zdroj:L('Cíl udržitelného rozvoje 1.4, metadata ukazatele 1.4.1', 'Sustainable Development Goal target 1.4, metadata for indicator 1.4.1'),
      url:'https://worldbank.github.io/sdg-metadata/metadata/en/1-4-1', plati:L('všechny státy (do 2030)', 'all countries (by 2030)'), clen:() => true,
      pozn:L('Cíl 6.1 požaduje bezpečně spravovanou vodu, kterou naše řada neměří.', 'Target 6.1 calls for safely managed water, which our series does not measure.')},
    {kod:'chudoba', tema:'spolecnost', hodnota:0, smer:'nejvyse', druh:'cíl', kratce:L('SDG 1.1: vymýcení', 'SDG 1.1: eradication'),
      popis:L('Vymýtit extrémní chudobu do roku 2030', 'Eradicate extreme poverty by 2030'),
      zdroj:L('Cíl udržitelného rozvoje 1.1 (OSN, Agenda 2030)', 'Sustainable Development Goal target 1.1 (UN, 2030 Agenda)'),
      url:'https://unstats.un.org/sdgs/metadata/', plati:L('všechny státy (do 2030)', 'all countries (by 2030)'), clen:() => true},
    {kod:'vydaje-vzdelavani', tema:'vzdelavani', hodnota:4, smer:'aspon', druh:'cíl', kratce:L('Incheon: aspoň 4–6 % HDP', 'Incheon: at least 4–6% of GDP'),
      popis:L('Veřejné výdaje na vzdělávání aspoň 4–6 % HDP (graf ukazuje dolní mez 4 %)', 'Public expenditure on education of at least 4–6% of GDP (the chart shows the lower bound of 4%)'),
      zdroj:L('Incheonská deklarace a Rámec pro akci Vzdělávání 2030 (UNESCO 2015), potvrzeno na summitu OSN o proměně vzdělávání 2022', 'Incheon Declaration and Education 2030 Framework for Action (UNESCO 2015), reaffirmed at the UN Transforming Education Summit 2022'),
      url:'https://www.un.org/en/transforming-education-summit/financing-education', plati:L('všechny státy', 'all countries'), clen:() => true,
      pozn:L('Druhou mezí je 15–20 % veřejných výdajů, tu naše řada neměří.', 'The other benchmark is 15–20% of public expenditure, which our series does not measure.')},
    {kod:'vyzkum', tema:'vzdelavani', hodnota:3, smer:'aspon', druh:'cíl', kratce:L('EU: 3 % HDP', 'EU: 3% of GDP'),
      popis:L('Investovat 3 % HDP Unie do výzkumu a vývoje', 'Invest 3% of the Union’s GDP in research and development'),
      zdroj:L('Doporučení Rady (EU) 2021/2122 o Paktu pro výzkum a inovace v Evropě (cíl z Barcelony 2002)', 'Council Recommendation (EU) 2021/2122 on a Pact for Research and Innovation in Europe (target from Barcelona 2002)'),
      url:'https://eur-lex.europa.eu/eli/reco/2021/2122/oj', plati:L('EU jako celek', 'EU as a whole'), clen:(c) => c.eu === true,
      pozn:L('Cíl platí pro EU jako celek, k němuž státy přispívají.', 'The target applies to the EU as a whole, to which countries contribute.')},
    {kod:'pm25', tema:'prostredi', hodnota:5, smer:'nejvyse', druh:'hranice', kratce:'WHO 2021: 5 µg/m³',
      popis:L('Směrná hodnota WHO pro roční průměr PM2,5', 'WHO guideline value for the annual mean of PM2.5'),
      zdroj:'WHO global air quality guidelines (2021)',
      url:'https://www.who.int/publications/i/item/9789240034228', plati:L('doporučení pro všechny státy', 'recommendation for all countries'), clen:() => true},
    {kod:'inflace', tema:'ekonomika', hodnota:2, smer:'kolem', druh:'cíl', kratce:L('Inflační cíl 2 %', 'Inflation target 2%'),
      popis:L('Inflační cíl České národní banky i Evropské centrální banky: 2 % ročně', 'Inflation target of both the Czech National Bank and the European Central Bank: 2% a year'),
      zdroj:L('Česká národní banka, inflační cíl od roku 2010; ECB, měnová strategie 2021', 'Czech National Bank, inflation target since 2010; ECB, monetary policy strategy 2021'),
      url:L('https://www.cnb.cz/cs/menova-politika/inflacni-cil/', 'https://www.cnb.cz/en/monetary-policy/inflation-target/'), plati:L('Česko a eurozóna, podobný cíl má většina vyspělých zemí', 'Czechia and the euro area, most advanced economies have a similar target'),
      clen:(c) => c.eu === true, cile:false, mapa:{popis:L('Inflační cíl 2 %', 'Inflation target 2%'), kratce:L('Cíl 2 %', 'Target 2%')}},
    {kod:'plodnost', tema:'demografie', hodnota:2.1, smer:'kolem', druh:'reference', kratce:L('Hranice obnovy 2,1 dítěte', 'Replacement level 2.1 children'),
      popis:L('Úhrnná plodnost, při které se generace rodičů bez migrace nahradí generací dětí', 'Total fertility rate at which children replace their parents’ generation without migration'),
      zdroj:L('Demografická konvence, OSN World Population Prospects', 'Demographic convention, UN World Population Prospects'), url:'https://population.un.org/wpp/',
      plati:L('srovnávací hodnota pro všechny státy', 'benchmark for all countries'), clen:() => true, cile:false, mapa:{popis:L('Hranice obnovy 2,1', 'Replacement level 2.1'), kratce:L('Obnova 2,1', 'Replacement 2.1')}},
    {kod:'hdi', tema:'spolecnost', hodnota:.8, smer:'aspon', druh:'reference', kratce:L('Velmi vysoký rozvoj od 0,8', 'Very high development from 0.8'),
      popis:L('Hranice skupiny států s velmi vysokým lidským rozvojem', 'Threshold for the group of countries with very high human development'),
      zdroj:L('UNDP, Zpráva o lidském rozvoji', 'UNDP, Human Development Report'), url:'https://hdr.undp.org/data-center/human-development-index',
      plati:L('srovnávací hodnota pro všechny státy', 'benchmark for all countries'), clen:() => true, cile:false, mapa:{popis:L('Velmi vysoký HDI od 0,8', 'Very high HDI from 0.8'), kratce:L('HDI 0,8', 'HDI 0.8')}}
  ];

  // Směr: 1 = vyšší hodnota je obvykle lepší, -1 = obvykle horší, 'kolem' = nejlépe blízko cíle.
  // Ukazatele, které tu nejsou, jsou neutrální (například počet obyvatel nebo vývoz).
  const lepsi = 'hdp-obyvatele hdp-obyvatele-usd rust-hdp saldo-hdp primarni-saldo-hdp strukturalni-saldo doziti doziti-zeny ' +
    'doziti-muzi doziti-65 ockovani elektrina pitna-voda internet zamestnanost zamestnanost-zen zamestnanost-muzu ' +
    'zamestnanost-mladych aktivita aktivita-zen hdi hdi-nerovnost ocekavane-vzdelavani prumerne-vzdelani gramotnost ' +
    'dokonceni-primarni obnovitelne zeny-parlament manazerky vyzkum';
  const horsi = 'dluh-hdp cisty-dluh-hdp uroky-prijmy nezamestnanost nezamestnanost-mladych neet neformalni umrtnost-do-peti ' +
    'kojenecka-umrtnost platby-domacnosti gender-nerovnost gini chudoba vrazdy co2 pm25';
  const SMER = Object.fromEntries([...lepsi.split(' ').map((k) => [k, 1]), ...horsi.split(' ').map((k) => [k, -1]),
    ['inflace', 'kolem']]);
  const smer = (kod) => SMER[kod] ?? 0;
  function smerText(kod) {
    const s = smer(kod);
    if (s === 1) return L('Vyšší hodnota je obvykle lepší', 'A higher value is usually better');
    if (s === -1) return L('Vyšší hodnota je obvykle horší', 'A higher value is usually worse');
    if (s === 'kolem') {
      const h = pro(kod)[0];
      return h ? L('Nejlépe blízko hodnoty ', 'Best close to ') + h.kratce.replace(/^[^\d−-]*/, '') : '';
    }
    return '';
  }
  const pro = (kod) => seznam.filter((h) => h.kod === kod);
  // Přirozené středy divergentní stupnice mapy: {kod: {hodnota, popis, kratce}}.
  const stredyMapy = () => Object.fromEntries(seznam.filter((h) => h.mapa).map((h) => [h.kod, {hodnota:h.hodnota, ...h.mapa}]));
  return {seznam, NATO, smer, smerText, pro, stredyMapy};
})();
