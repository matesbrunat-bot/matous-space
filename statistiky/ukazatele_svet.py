"""Czech definitions of the World Bank (WDI) and United Nations (WPP, UNDP) indicators added in December 2026.

Rows have the same shape as ukazatele_katalog.CATALOG: code, name, unit, source series, definition, reading notes.
WDI series keep their dotted World Bank codes. UN series use the prefixes WPP_ (World Population Prospects)
and HDR_ (UNDP Human Development Report).
"""

TOPICS = {'vzdelavani':'Vzdělávání a výzkum', 'prostredi':'Energie a životní prostředí',
          'spolecnost':'Společnost a rozvoj'}

# Rows appended to existing topics.
EXTRA = {
    'demografie': [
        ('median-vek', 'Medián věku obyvatel', 'let', 'WPP_MedianAgePop',
         'Věk, který dělí obyvatele na dvě stejně početné poloviny.',
         'OSN počítá medián z odhadu počtu obyvatel k 1. červenci. Polovina obyvatel je mladší, polovina starší. Na rozdíl od podílu seniorů zachycuje celé věkové složení.'),
        ('porodnost', 'Hrubá míra porodnosti', 'na 1 000 obyvatel', 'WPP_CBR',
         'Počet živě narozených dětí za rok na 1 000 obyvatel.',
         'Hodnota závisí na plodnosti i na věkovém složení. Země s mnoha ženami v reprodukčním věku má vyšší porodnost i při stejné úhrnné plodnosti.'),
        ('umrtnost', 'Hrubá míra úmrtnosti', 'na 1 000 obyvatel', 'WPP_CDR',
         'Počet zemřelých za rok na 1 000 obyvatel.',
         'Hodnota silně závisí na věkovém složení. Stárnoucí země s dobrou zdravotní péčí proto mohou mít vyšší hrubou úmrtnost než mladé země. Pro srovnání zdraví slouží naděje dožití.'),
        ('prirozeny-prirustek', 'Přirozený přírůstek', 'na 1 000 obyvatel', 'WPP_NatChangeRT',
         'Rozdíl počtu živě narozených a zemřelých za rok na 1 000 obyvatel.',
         'Záporná hodnota znamená, že více lidí zemřelo, než se narodilo. Stěhování se do ukazatele nezapočítává.'),
        ('migrace', 'Čistá migrace', 'na 1 000 obyvatel', 'WPP_CNMR',
         'Rozdíl počtu přistěhovalých a vystěhovalých za rok na 1 000 obyvatel.',
         'Kladná hodnota znamená více přistěhovalých než vystěhovalých. OSN migraci odhaduje ze sčítání, registrů a bilance obyvatel a zahrnuje i uprchlíky.'),
        ('vek-matek', 'Průměrný věk matky při porodu', 'let', 'WPP_MAC',
         'Průměrný věk žen při narození dítěte v daném roce.',
         'Zahrnuje porody všech pořadí. Vychází z měr plodnosti podle věku, takže nezávisí na počtu žen v jednotlivých věkových skupinách.'),
    ],
    'zdravi': [
        ('doziti-65', 'Naděje dožití v 65 letech', 'let', 'WPP_LE65',
         'Kolik dalších let by v průměru prožil člověk ve věku 65 let při úmrtnosti daného roku.',
         'Na rozdíl od naděje dožití při narození hodnotu neovlivňuje úmrtnost dětí a mladých lidí. Zahrnuje obě pohlaví.'),
    ],
}

CATALOG = {
    'vzdelavani': [
        ('vydaje-vzdelavani', 'Veřejné výdaje na vzdělávání', '% HDP', 'SE.XPD.TOTL.GD.ZS',
         'Výdaje vlády všech úrovní na vzdělávání jako procento HDP.',
         'UNESCO zahrnuje běžné i investiční výdaje na školy, vysoké školy a správu vzdělávání včetně převodů domácnostem a soukromým školám. Soukromé platby domácností zahrnuty nejsou.'),
        ('ocekavane-vzdelavani', 'Očekávaná délka vzdělávání', 'let', 'HDR_eys',
         'Kolik let školní docházky může čekat dítě na začátku školního věku při současných mírách zápisu.',
         'Program OSN pro rozvoj (UNDP) přebírá odhady UNESCO. Opakovaný ročník se počítá jako další rok. Hodnota nevypovídá o kvalitě výuky.'),
        ('prumerne-vzdelani', 'Průměrná délka vzdělání dospělých', 'let', 'HDR_mys',
         'Průměrný počet let školní docházky lidí ve věku 25 a více let.',
         'Vychází ze sčítání a šetření vzdělanosti a z oficiální délky jednotlivých stupňů škol. Mezi roky šetření UNDP hodnoty dopočítává.'),
        ('zapis-stredni', 'Žáci druhého stupně a středních škol', '% věkové skupiny', 'SE.SEC.ENRR',
         'Hrubá míra zápisu do sekundárního vzdělávání: počet žáků tohoto stupně bez ohledu na věk jako procento populace v oficiálním věku pro tento stupeň.',
         'Hrubá míra započítává i starší a mladší žáky, proto může přesáhnout 100 %. Sekundární stupeň podle klasifikace ISCED zahrnuje v Česku druhý stupeň základní školy a střední školy.'),
        ('zapis-terciarni', 'Studenti vysokých a vyšších odborných škol', '% věkové skupiny', 'SE.TER.ENRR',
         'Hrubá míra zápisu do terciárního vzdělávání: počet studentů vysokých a vyšších odborných škol jako procento pětileté věkové skupiny navazující na střední školu.',
         'Zahrnuje i starší studenty, proto může přesáhnout 100 %. Ukazatel neříká, kolik lidí studium dokončí.'),
        ('dokonceni-primarni', 'Dokončení prvního stupně', '% věkové skupiny', 'SE.PRM.CMPT.ZS',
         'Dokončení primárního vzdělávání: noví žáci posledního ročníku primárního stupně jako procento populace v odpovídajícím věku.',
         'Primární stupeň odpovídá v Česku prvnímu stupni základní školy. Hrubý ukazatel zahrnuje i starší žáky, proto může přesáhnout 100 %.'),
        ('gramotnost', 'Gramotnost dospělých', '% osob 15+', 'SE.ADT.LITR.ZS',
         'Podíl lidí ve věku 15 a více let, kteří umějí přečíst a napsat krátkou jednoduchou větu o svém každodenním životě.',
         'UNESCO čerpá ze sčítání a šetření domácností. Vyspělé země údaj obvykle nevykazují, proto chybí například pro Česko.'),
        ('vyzkum', 'Výdaje na výzkum a vývoj', '% HDP', 'GB.XPD.RSDV.GD.ZS',
         'Hrubé domácí výdaje na výzkum a vývoj ze všech zdrojů jako procento HDP.',
         'Zahrnuje výzkum firem, státu, vysokých škol i neziskových organizací podle Frascatiho manuálu. Údaje sbírají UNESCO a OECD.'),
    ],
    'prostredi': [
        ('co2', 'Emise CO₂ na obyvatele', 't CO₂ na obyvatele', 'EN.GHG.CO2.PC.CE.AR5',
         'Roční emise oxidu uhličitého vzniklé na území země, bez změn ve využití půdy a lesnictví, na jednoho obyvatele.',
         'Světová banka přebírá data z databáze EDGAR Evropské komise. Emise se přiřazují zemi, kde vznikly, nikoli zemi, kde se spotřebuje vyrobené zboží.'),
        ('obnovitelne', 'Obnovitelné zdroje v konečné spotřebě energie', '% konečné spotřeby energie', 'EG.FEC.RNEW.ZS',
         'Podíl obnovitelné energie na veškeré energii spotřebované koncovými uživateli.',
         'Zahrnuje vodní, větrnou, sluneční a geotermální energii a biomasu včetně tradičního spalování dřeva. Chudé země proto mívají vysoký podíl i bez moderních elektráren.'),
        ('lesy', 'Rozloha lesů', '% rozlohy souše', 'AG.LND.FRST.ZS',
         'Podíl lesů na rozloze pevniny.',
         'FAO počítá jako les plochu větší než 0,5 ha se stromy vyššími než 5 m a zápojem korun nad 10 %. Ovocné sady a městské parky se nezapočítávají.'),
        ('pm25', 'Průměrná expozice prachovým částicím PM2,5', 'µg/m³', 'EN.ATM.PM25.MC.M3',
         'Průměrná roční koncentrace částic menších než 2,5 µm v ovzduší, které dýchají obyvatelé, vážená počtem obyvatel.',
         'Odhad kombinuje družicová měření, modely a pozemní stanice. Směrná hodnota WHO z roku 2021 je 5 µg/m³.'),
    ],
    'spolecnost': [
        ('hdi', 'Index lidského rozvoje', 'index 0–1', 'HDR_hdi',
         'Souhrnný index dlouhého a zdravého života, vzdělání a životní úrovně.',
         'Program OSN pro rozvoj (UNDP) spojuje naději dožití, délku vzdělávání a hrubý národní důchod na obyvatele v paritě kupní síly. Nejvyšší možná hodnota je 1. Celá řada se s každým vydáním přepočítává, proto se starší hodnoty mohou lišit od dřívějších zpráv.'),
        ('hdi-nerovnost', 'Index lidského rozvoje upravený o nerovnosti', 'index 0–1', 'HDR_ihdi',
         'Index lidského rozvoje snížený podle nerovnosti ve zdraví, vzdělání a příjmech uvnitř země.',
         'Při úplné rovnosti se rovná indexu lidského rozvoje. Čím větší je rozdíl obou indexů, tím víc rozvoje země ztrácí nerovným rozdělením.'),
        ('gender-nerovnost', 'Index genderové nerovnosti', 'index 0–1', 'HDR_gii',
         'Ztráta rozvoje způsobená nerovností mezi ženami a muži v reprodukčním zdraví, postavení ve společnosti a na trhu práce.',
         'Zahrnuje mateřskou úmrtnost, porody dospívajících dívek, podíl žen v parlamentu, středoškolské vzdělání a účast na trhu práce. Hodnota 0 znamená rovnost, vyšší hodnota větší nerovnost.'),
        ('gini', 'Giniho koeficient', 'index 0–100', 'SI.POV.GINI',
         'Míra nerovnosti v rozdělení příjmů nebo spotřeby mezi obyvateli.',
         'Hodnota 0 znamená, že všichni mají stejně, hodnota 100, že vše má jediný člověk. Některé země měří příjmy, jiné spotřebu. Šetření domácností neprobíhají každý rok.'),
        ('chudoba', 'Extrémní chudoba', '% obyvatel', 'SI.POV.DDAY',
         'Podíl lidí, kteří žijí za méně než 3,00 mezinárodního dolaru na den v cenách roku 2021.',
         'Hranice odpovídá mezinárodní hranici extrémní chudoby Světové banky. Údaje vycházejí z národních šetření domácností, která neprobíhají každý rok.'),
        ('vrazdy', 'Úmyslné vraždy', 'na 100 000 obyvatel', 'VC.IHR.PSRC.P5',
         'Počet obětí úmyslného zabití za rok na 100 000 obyvatel.',
         'Úřad OSN pro drogy a kriminalitu (UNODC) čerpá z policejních a zdravotnických statistik. Oběti válek se nezapočítávají.'),
        ('zeny-parlament', 'Ženy v parlamentu', '% křesel', 'SG.GEN.PARL.ZS',
         'Podíl křesel v dolní nebo jediné komoře národního parlamentu, které zastávají ženy.',
         'Meziparlamentní unie uvádí stav k začátku roku. Horní komory parlamentu se nezapočítávají.'),
        ('vojenske-vydaje', 'Vojenské výdaje', '% HDP', 'MS.MIL.XPND.GD.ZS',
         'Výdaje na ozbrojené síly jako procento HDP.',
         'Data pocházejí ze Stockholmského mezinárodního institutu pro výzkum míru (SIPRI). Zahrnují vojáky, výzbroj, vojenský výzkum, vojenské důchody i mírové operace.'),
    ],
}


def extend(catalog, topics):
    """Add the rows above to the shared catalogue and keep the age pyramid as the last topic."""
    for topic, rows in EXTRA.items():
        catalog[topic].extend(rows)
    catalog.update(CATALOG)
    topics.update(TOPICS)
    for mapping in (catalog, topics):
        mapping['vek'] = mapping.pop('vek')
