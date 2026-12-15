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
  const NATO = 'AL BE BG CA CZ DE DK EE EL ES FI FR GB HR HU IS IT LT LU LV ME MK NL NO PL PT RO SE SI SK TR US'.split(' ');
  const seznam = [
    {kod:'dluh-hdp', tema:'dluh', hodnota:60, smer:'nejvyse', druh:'hranice', kratce:'Maastricht 60 % HDP',
      popis:'Referenční hodnota hrubého veřejného dluhu 60 % HDP',
      zdroj:'Čl. 126 odst. 2 SFEU a čl. 1 Protokolu č. 12 o postupu při nadměrném schodku',
      url:'https://eur-lex.europa.eu/eli/treaty/tfeu_2016/pro_12/oj/eng', plati:'členské státy EU', clen:(c) => c.eu === true,
      mapa:{popis:'Maastricht 60 % HDP', kratce:'Maastricht 60 %'}},
    {kod:'saldo-hdp', tema:'dluh', hodnota:-3, smer:'aspon', druh:'hranice', kratce:'Maastricht −3 % HDP',
      popis:'Referenční hodnota schodku veřejných financí 3 % HDP',
      zdroj:'Čl. 126 odst. 2 SFEU a čl. 1 Protokolu č. 12 o postupu při nadměrném schodku',
      url:'https://eur-lex.europa.eu/eli/treaty/tfeu_2016/pro_12/oj/eng', plati:'členské státy EU', clen:(c) => c.eu === true,
      mapa:{popis:'Maastricht −3 % HDP', kratce:'Maastricht −3 %'}},
    {kod:'vojenske-vydaje', tema:'spolecnost', hodnota:2, smer:'aspon', druh:'cíl', kratce:'NATO 2 % HDP (Wales 2014)',
      popis:'Směrnice NATO vydávat na obranu aspoň 2 % HDP',
      zdroj:'Deklarace summitu NATO ve Walesu 2014, odst. 14',
      url:'https://www.nato.int/cps/en/natohq/official_texts_112964.htm', plati:'členové NATO', clen:(c) => NATO.includes(c.code),
      pozn:'NATO počítá obranné výdaje podle vlastní definice, naše řada je ze SIPRI.',
      mapa:{popis:'Cíl NATO 2 % HDP', kratce:'NATO 2 %'}},
    {kod:'vojenske-vydaje', tema:'spolecnost', hodnota:3.5, smer:'aspon', druh:'cíl', kratce:'NATO 3,5 % HDP do 2035 (Haag 2025)',
      popis:'Závazek vydávat do roku 2035 aspoň 3,5 % HDP na základní obranné potřeby (součást cíle 5 % HDP)',
      zdroj:'Deklarace summitu NATO v Haagu 2025, odst. 2–3',
      url:'https://www.nato.int/en/about-us/official-texts-and-resources/official-texts/2025/06/25/the-hague-summit-declaration', plati:'členové NATO (termín 2035)',
      clen:(c) => NATO.includes(c.code), pozn:'Termín je rok 2035. NATO počítá obranné výdaje podle vlastní definice, naše řada je ze SIPRI.'},
    {kod:'umrtnost-do-peti', tema:'zdravi', hodnota:25, smer:'nejvyse', druh:'cíl', kratce:'SDG 3.2: nejvýše 25 na 1 000', jednotka:'na 1 000',
      popis:'Úmrtnost do pěti let nejvýše 25 na 1 000 živě narozených do roku 2030',
      zdroj:'Cíl udržitelného rozvoje 3.2 (OSN, Agenda 2030)',
      url:'https://data.unicef.org/topic/child-survival/child-survival-sdgs/', plati:'všechny státy (do 2030)', clen:() => true},
    {kod:'ockovani', tema:'zdravi', hodnota:90, smer:'aspon', druh:'cíl', kratce:'IA2030: 90 % DTP3',
      popis:'Globální cíl proočkovanosti 90 % (DTP3) do roku 2030',
      zdroj:'WHO, Immunization Agenda 2030, ukazatel IG 3.1',
      url:'https://www.who.int/data/gho/indicator-metadata-registry/imr-details/7791', plati:'globální cíl (do 2030)', clen:() => true,
      pozn:'Cíl je stanoven pro svět jako celek, ne pro jednotlivé státy.'},
    {kod:'elektrina', tema:'podminky', hodnota:100, smer:'aspon', druh:'cíl', kratce:'SDG 7.1: 100 %',
      popis:'Všeobecný přístup k elektřině do roku 2030 (ukazatel SDG 7.1.1)',
      zdroj:'Cíl udržitelného rozvoje 7.1 (OSN, Agenda 2030)',
      url:'https://unstats.un.org/sdgs/metadata/', plati:'všechny státy (do 2030)', clen:() => true},
    {kod:'pitna-voda', tema:'podminky', hodnota:100, smer:'aspon', druh:'cíl', kratce:'SDG 1.4: 100 %',
      popis:'Přístup všech lidí k základním službám včetně základní služby pitné vody do roku 2030 (součást ukazatele SDG 1.4.1)',
      zdroj:'Cíl udržitelného rozvoje 1.4, metadata ukazatele 1.4.1',
      url:'https://worldbank.github.io/sdg-metadata/metadata/en/1-4-1', plati:'všechny státy (do 2030)', clen:() => true,
      pozn:'Cíl 6.1 požaduje bezpečně spravovanou vodu, kterou naše řada neměří.'},
    {kod:'chudoba', tema:'spolecnost', hodnota:0, smer:'nejvyse', druh:'cíl', kratce:'SDG 1.1: vymýcení',
      popis:'Vymýtit extrémní chudobu do roku 2030',
      zdroj:'Cíl udržitelného rozvoje 1.1 (OSN, Agenda 2030)',
      url:'https://unstats.un.org/sdgs/metadata/', plati:'všechny státy (do 2030)', clen:() => true},
    {kod:'vydaje-vzdelavani', tema:'vzdelavani', hodnota:4, smer:'aspon', druh:'cíl', kratce:'Incheon: aspoň 4–6 % HDP',
      popis:'Veřejné výdaje na vzdělávání aspoň 4–6 % HDP (graf ukazuje dolní mez 4 %)',
      zdroj:'Incheonská deklarace a Rámec pro akci Vzdělávání 2030 (UNESCO 2015), potvrzeno na summitu OSN o proměně vzdělávání 2022',
      url:'https://www.un.org/en/transforming-education-summit/financing-education', plati:'všechny státy', clen:() => true,
      pozn:'Druhou mezí je 15–20 % veřejných výdajů, tu naše řada neměří.'},
    {kod:'vyzkum', tema:'vzdelavani', hodnota:3, smer:'aspon', druh:'cíl', kratce:'EU: 3 % HDP',
      popis:'Investovat 3 % HDP Unie do výzkumu a vývoje',
      zdroj:'Doporučení Rady (EU) 2021/2122 o Paktu pro výzkum a inovace v Evropě (cíl z Barcelony 2002)',
      url:'https://eur-lex.europa.eu/eli/reco/2021/2122/oj', plati:'EU jako celek', clen:(c) => c.eu === true,
      pozn:'Cíl platí pro EU jako celek, k němuž státy přispívají.'},
    {kod:'pm25', tema:'prostredi', hodnota:5, smer:'nejvyse', druh:'hranice', kratce:'WHO 2021: 5 µg/m³',
      popis:'Směrná hodnota WHO pro roční průměr PM2,5',
      zdroj:'WHO global air quality guidelines (2021)',
      url:'https://www.who.int/publications/i/item/9789240034228', plati:'doporučení pro všechny státy', clen:() => true},
    {kod:'inflace', tema:'ekonomika', hodnota:2, smer:'kolem', druh:'cíl', kratce:'Inflační cíl 2 %',
      popis:'Inflační cíl České národní banky i Evropské centrální banky: 2 % ročně',
      zdroj:'Česká národní banka, inflační cíl od roku 2010; ECB, měnová strategie 2021',
      url:'https://www.cnb.cz/cs/menova-politika/inflacni-cil/', plati:'Česko a eurozóna, podobný cíl má většina vyspělých zemí',
      clen:(c) => c.eu === true, cile:false, mapa:{popis:'Inflační cíl 2 %', kratce:'Cíl 2 %'}},
    {kod:'plodnost', tema:'demografie', hodnota:2.1, smer:'kolem', druh:'reference', kratce:'Hranice obnovy 2,1 dítěte',
      popis:'Úhrnná plodnost, při které se generace rodičů bez migrace nahradí generací dětí',
      zdroj:'Demografická konvence, OSN World Population Prospects', url:'https://population.un.org/wpp/',
      plati:'srovnávací hodnota pro všechny státy', clen:() => true, cile:false, mapa:{popis:'Hranice obnovy 2,1', kratce:'Obnova 2,1'}},
    {kod:'hdi', tema:'spolecnost', hodnota:.8, smer:'aspon', druh:'reference', kratce:'Velmi vysoký rozvoj od 0,8',
      popis:'Hranice skupiny států s velmi vysokým lidským rozvojem',
      zdroj:'UNDP, Zpráva o lidském rozvoji', url:'https://hdr.undp.org/data-center/human-development-index',
      plati:'srovnávací hodnota pro všechny státy', clen:() => true, cile:false, mapa:{popis:'Velmi vysoký HDI od 0,8', kratce:'HDI 0,8'}}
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
    if (s === 1) return 'Vyšší hodnota je obvykle lepší';
    if (s === -1) return 'Vyšší hodnota je obvykle horší';
    if (s === 'kolem') {
      const h = pro(kod)[0];
      return h ? 'Nejlépe blízko hodnoty ' + h.kratce.replace(/^[^\d−-]*/, '') : '';
    }
    return '';
  }
  const pro = (kod) => seznam.filter((h) => h.kod === kod);
  // Přirozené středy divergentní stupnice mapy: {kod: {hodnota, popis, kratce}}.
  const stredyMapy = () => Object.fromEntries(seznam.filter((h) => h.mapa).map((h) => [h.kod, {hodnota:h.hodnota, ...h.mapa}]));
  return {seznam, NATO, smer, smerText, pro, stredyMapy};
})();
