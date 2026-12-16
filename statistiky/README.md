# Statistiky 156 států

Karty, tabulky a grafy čtou datové listy z `docs/statistiky/data/v1/`. Souhrnný export `finance-eu.json` obsahuje stejné hodnoty a slouží také přenosnému prohlížeči. Databáze od roku 2015 zahrnuje EU27, Island, Norsko a Švýcarsko z Eurostatu. Národní účty OECD pokrývají Austrálii, Chile, Izrael, Japonsko, Jižní Koreu, Kanadu, Kolumbii, Kostariku, Mexiko, Nový Zéland, Spojené království a USA. MMF poskytuje výkazy GFS pro Albánii, Čínu, Filipíny, Indonésii, Jihoafrickou republiku, Saúdskou Arábii, Spojené arabské emiráty, Thajsko, Turecko a Uzbekistán. Historické souhrny WEO tvoří základ rozpočtových knih pro Indii, Malajsii, Pákistán, Vietnam a nově pokryté země podle dostupnosti. Vybírá se sektor vládních institucí S.13, u WEO se ověřuje i jeho skutečné institucionální pokrytí v metadatech. Pro Řecko zůstává kód Eurostatu `EL`.

### Světové pokrytí

K původním 56 státům přibylo 100 členů OSN s územím na pevnině. Původní výběr zahrnuje také devět ostrovních členů OSN. Austrálie se počítá jako pevnina. Seznam nově sledovaných zemí v `svet.py` rozlišuje například obě Konga a vede každou zemi pod stálým kódem. Světové či regionální souhrny z API mají vlastní kódy. Světový počet obyvatel slouží jako jmenovatel při výpočtu pokrytí. [Členové OSN](https://www.un.org/about-us/member-states) · [Kódy území OSN](https://unstats.un.org/unsd/methodology/m49/overview/)

Ekonomické, demografické a zdravotní řady přebírá import ze světových tabulek WDI po stránkách. Ověřuje jejich úplnost i vydání a vybírá jednotlivé země. U veřejných financí se pro nové státy čtou skutečně vykázané historické roky podle uzávěrky každého ukazatele MMF. Rozpočtová kniha uvádí rozsah institucí a měnu výkazu. Například Libérie, Panama a Somálsko vykazují ve WEO částky v USD. U fiskálních roků zobrazuje karta období podle zdrojové metodiky. V případě rozdílného období jmenovatele se z částky a HDP podíl nepočítá. [World Development Indicators](https://data.worldbank.org/products/wdi) · [Metodika WEO](https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions)

Ve vydání z 3. prosince 2026 pokrývají ekonomika, demografie, zdraví, životní podmínky a věkové pyramidy všech 156 zemí. Alespoň jeden údaj z vybraných šetření trhu práce má 118 zemí. Historické rozpočtové částky jsou dostupné pro 153 zemí. Celkem je zveřejněno 1 204 tematických listů a 117 194 hodnot v 82 řadách ukazatelů. Monako, Severní Korea a Sýrie mají tematické karty a v tomto vydání postrádají historické rozpočtové souhrny WEO. Venezuela má pro sledované období jen neúplné rozpočtové údaje. Import se při každé aktualizaci ptá také na tyto čtyři země.

U Rwandy uvádí WEO fiskální uzávěrku dvojicí let, v metadatech řady však chybí přiřazení k jedinému kalendářnímu roku. Karta uvádí původní označení období MMF. Do historie přebíráme hodnoty nejvýše za první rok uvedené dvojice.

Úvodní graf českého dluhu čte při otevření přehledu přímo roční řadu Eurostatu pro Česko, sektor S.13, ukazatel GD v procentech HDP. Při nedostupnosti zdroje zobrazí uložený graf s vyznačeným obdobím. [Řada českého dluhu od roku 2015](https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1?freq=A&sector=S13&na_item=GD&unit=PC_GDP&geo=CZ&sinceTimePeriod=2015)

| Obsah | Zdroj | Základ procent |
|---|---|---|
| Příjmy a výdaje podle druhu | [Hlavní účty vládních institucí](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Celkové příjmy TR nebo celkové výdaje TE |
| Daně a pojistné | [Podrobné příjmy z daní a sociálních příspěvků](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_taxag/default/table?lang=en) | Daně a čisté sociální příspěvky včetně imputovaných příspěvků po odpočtu nedobytných částek |
| Výdaje podle účelu | [COFOG](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en) | Celkové výdaje ve stejném vydání COFOG |
| Sociální dávky podle účelu | [COFOG, ukazatel D62](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en) | Druhé členění položky D62PAY vedle členění podle druhu dávky (`groups` v oddílu `vydaje`). Řádky jsou skupiny 10.1 až 10.7 sociální ochrany, zdravotnictví (07), zbytek sociální ochrany (10.8 a 10.9) a ostatní oddíly dohromady. Základem procent je součet řádků, který import porovná s celkem D62 v COFOG; neúplný rok (dřívější zveřejnění jen části skupin) se vynechá. Ze stejného důvodu import zahazuje tři řádky dávek podle účelu, které má `gov_10a_main` dříve než COFOG (stáří, pozůstalí, nezaměstnanost): ostatních sedm skupin tato tabulka nemá. Tabulka COFOG se aktualizuje zvlášť, proto se součet může od D62PAY v hlavních účtech mírně lišit (u Česka 2024 o 0,7 mld. Kč, u Lucemburska až o 5 %) a stránka rozdíl uvede. Pro státy OECD import čte tabulku 11 (`DF_TABLE11`, transakce D62) a řádek uloží k D62PAY v `DF_TABLE12_EXP`, jen když součet sedí s celkem tabulky 11 a ten se od D62PAY v tabulce 12 liší nejvýše o 5 %. Úplné skupiny mají Spojené království, Japonsko, Izrael, Kolumbie, Kostarika (do 2022) a Austrálie (jen 2022, jinde rozdíl až 15 %). Chile a Jižní Korea vykazují jen oddíl 10 bez skupin, USA, Kanada, Mexiko a Nový Zéland dávky podle účelu nevykazují; MMF (GFS) má podle účelu jen celkové výdaje. |
| Dávky a služby v osmi oblastech | [ESSPROS](https://ec.europa.eu/eurostat/web/social-protection/information-data) | Všechny dávky dané oblasti ve stejné zemi a roce. Zahrnuty jsou rovněž některé kolektivně organizované nestátní systémy. |
| Vládní úrovně | [Hlavní účty vládních institucí, sektory S1311 až S1314](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Sada `gov_10a_main_sub` s kódy `S1311.TR` apod. Každá úroveň je konsolidovaná jen uvnitř sebe, součet úrovní je proto větší než celek S13 o převody mezi úrovněmi (`D73REC`/`D73PAY` a kapitálové transfery). Podíly počítat vůči `TR` nebo `TE` téže úrovně. |
| Saldo a dluh členských států EU | [Deficit a dluh v oznámení EDP](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en) | Publikované saldo B.9. Konsolidovaný hrubý dluh GD v nominální hodnotě a jeho nástroje (GD_F2 až GD_F42); součty nástrojů import kontroluje. |
| Držitelé dluhu | [General government debt](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_ggd/default/table?lang=en) | Sada `gov_10dd_ggd`: dluh GD podle sektoru držitele (banky, centrální banka, ostatní finanční instituce, podniky, domácnosti, zahraničí). Úplně od 2022, dříve jen část států. |
| Finanční majetek | [Finanční účty vládních institucí](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_ggfa/default/table?lang=en) | Sada `gov_10a_ggfa`: konsolidované stavy aktiv (`ASS.F…`) a závazků (`LIAB.F…`) v tržní hodnotě a čisté finanční jmění `BF90`. Závazky nejsou totéž co maastrichtský dluh. |
| Toky s rozpočtem EU | [Hlavní účty vládních institucí, protistrana S212](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Kódy `*_S212` v `gov_10a_main` (dotace, běžné a kapitálové transfery od institucí EU a platby jim) vedle odvodu `D76PAY`. Jen toky přes vládní instituce v akruálním pojetí, nejde o čistou pozici státu vůči EU. |
| Záruky | [Záruky vládních institucí](https://ec.europa.eu/eurostat/databrowser/view/gov_cl_guar/default/table?lang=en) | Sada `gov_cl_guar`: stav jednorázových a standardizovaných záruk. Eurostat ji vydává jen v národní měně, eura jsou přepočtena kurzem ke konci roku převzatým z dluhu GD téhož státu a roku. |
| Účty 12 zemí OECD | [Government Finances and Public Sector Debt](https://www.oecd.org/en/data/datasets/government-finances-and-public-sector-debt.html) | Tabulky 12 (příjmy, výdaje, saldo), 10 (daně) a 11 (COFOG). Každý podíl používá publikovaný celek stejné tabulky. Pokud v některém roce příjmy minus výdaje nedají saldo (s tolerancí pět milióntin), import údaje ponechá, saldo označí příznakem `x` („nesouhlasí s příjmy minus výdaji“) a vypíše varování. Týká se to Mexika 2015–2018, kde OECD v prosinci 2026 snížilo výdaje bez přepočtu salda. |
| Vládní operace MMF | [Statement of Operations](https://data.imf.org/en/datasets/IMF.STA:GFS_SOO) | Příjmy G1_T, výdaje G2M_T, saldo GNLB_T. Výdaje zahrnují náklady a čisté investice do nefinančních aktiv. Čína v této sadě vykazuje podrobné příjmy. |
| Výdaje podle účelu u zemí MMF | [Government Expenditure by Function](https://data.imf.org/en/datasets/IMF.STA:GFS_COFOG) | Jmenovatelem je zveřejněný celek TOTOUT_T ve stejné tabulce. Přebírají se oddíly a skupiny COFOG. U skupiny s jedinou třídou odpovídá částka této třídy celé skupině. [Oficiální hierarchie OSN](https://unstats.un.org/unsd/classifications/Econ/Download/In%20Text/COFOG_english_structure.txt) |
| Hotovostní bilance Číny | [Statement of Sources and Uses of Cash](https://data.imf.org/en/datasets/IMF.STA:GFS_SSUC) | Hotovostní saldo se počítá odečtením výdajů G2M_TCB_CAB od příjmů G1_TCB_CAB. Před zveřejněním se kontroluje shoda ročních příjmů s výkazem operací a výdajů s celkem COFOG. [Definice, tabulka 4.2](https://www.imf.org/external/Pubs/FT/GFS/Manual/2014/gfsfinal.pdf) |
| Historické souhrny MMF | [World Economic Outlook](https://data.imf.org/en/datasets/IMF.RES:WEO) | Příjmy GGR, výdaje GGX a saldo GGXCNL v národní měně. Podíl na HDP používá NGDP_FY za stejné účetní období. |
| Populační pokrytí | [World Development Indicators, SP.POP.TOTL](https://data.worldbank.org/indicator/SP.POP.TOTL) | Součet obyvatel jednotlivých zemí dělený údajem WLD za tentýž rok. Tabulka uvádí jak všechny sledované země, tak pouze země s dostupnými příjmy, výdaji i saldem v národní měně v daném roce. |
| Účel výdajů v Kanadě | [Statistics Canada 10-10-0005-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010000501) | Vlastní tabulka CCOFOG. Základem je součet všech deseti kanadských oblastí. Rozsah vynechává nefinanční akvizice, spotřebu fixního kapitálu a důchodové plány CPP/QPP. |

Kniha, grafy, tabulky i CSV počítají podíly z částek v národní měně za stejné období. U rozpisu pochází čitatel i jmenovatel ze stejné sady. Národní měna u Eurostatu odpovídá jednotce MIO_NAC. U členů eurozóny Eurostat historické částky před přijetím eura vyjadřuje také v eurech při pevném přepočítacím kurzu. Mezi různými státy lze srovnávat sloupec MIO_EUR. Zobrazené podpoložky mohou představovat pouze část vyšší skupiny.

Částky OECD, MMF a Statistics Canada vstupují v národní měně. Částka v eurech se vypočítá z průměru za označený kalendářní rok. Chybějící kurz ponechá národní částku dostupnou. Referenční medián vychází z dnešních 27 členů EU s dostupným podílem v daném roce. [Roční kurzy Eurostatu](https://ec.europa.eu/eurostat/databrowser/view/ert_bil_eur_a/default/table?lang=en)

MMF rozlišuje akruální a hotovostní vykazování. Kniha uvádí bázi pro danou zemi, rok a součet. Přechod mezi známými bázemi přeruší příslušnou řadu. Import vybírá řádně vykázaná a předběžná roční pozorování. Hodnoty z API jsou v jednotkách národní měny, proto se při převodu na miliony dělí milionem. Nativní členění GFSM rozlišuje například daně, granty, příspěvky a náklady. Mezi společné ekonomické ukazatele se přebírá DPH a náhrady zaměstnancům včetně jejich dvou složek. U náhrad připomíná příznak odlišné definice vyloučení práce na investicích vytvářených vlastní činností. Porovnání účelu výdajů používá stejné kódy COFOG napříč zdroji. [Metodika GFSM 2014](https://www.imf.org/external/Pubs/FT/GFS/Manual/2014/gfsfinal.pdf)

Rozsah vykazování závisí na zemi a roce. Například OECD nemá pro Nový Zéland v použité tabulce údaje COFOG. Za Emiráty zveřejnil MMF k prosinci 2026 rozpis COFOG jen pro rok 2024. Některé účty emirátů mají částečné pokrytí a penzijní fond Abú Zabí je zahrnut od roku 2020. [Poznámka MMF k rozsahu údajů SAE, tabulka 3a](https://www.imf.org/-/media/files/publications/cr/2024/english/1areea2024001-print-pdf.pdf#page=41)

WEO uvádí poslední historické období samostatně pro každou zemi a každý ukazatel (`LATEST_ACTUAL_ANNUAL_DATA`). Import hodnoty za pozdější období vynechá. Indie označuje fiskální rok počátečním rokem, takže 2024 představuje duben 2024 až březen 2025. MMF sestavuje indický souhrn ústřední vlády a indických států odhadem. Pákistán používá koncový rok, takže 2026 označuje červenec 2025 až červen 2026. U fiskálních roků používá orientační přepočet do eur kurz za označený kalendářní rok, zatímco podíly vycházejí z národní měny. Členění výdajů ani prognózy se z celkových částek nedopočítávají. Sierra Leone 1. července 2022 škrtla tři nuly (1 nový leone SLE = 1 000 starých SLL). WEO řadu označuje jako SLE, ale posílá částky ve starých leone, takže v eurech vycházel rozpočet asi tisíckrát větší. Import proto částky Sierry Leone dělí tisícem, dokud HDP ve WEO přesahuje 10¹³ jednotek; po opravě u MMF se přepočet sám vypne. Ve Srovnání států lze rozpočtové položky vyjádřit také v procentech HDP: podíl na celkových výdajích (u příjmů a daní na celkových příjmech) se násobí výdaji (příjmy) vládních institucí v procentech HDP za stejný rok. [Metodika historických období WEO](https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions)

Krytí veřejných výdajů příjmy vyjadřuje poměr celkových příjmů k celkovým výdajům ve stejném období. Lze ho srovnat i u zemí s dostupnými pouze souhrnnými účty. U Číny pochází rozpis příjmů a výdajů podle účelu z výkazů zkontrolovaných proti hotovostním součtům.

## Obnova dat

Pravidelná kontrola všech zdrojů je naplánovaná jednou denně v 11.37 pražského času. Úloha načítá i starší roky, takže zachytí revize již publikovaných údajů. Při chybě stahování nebo nesouladu součtů zůstane dostupné předchozí vydání. Každý měsíc a při změně dat uloží úloha kontrolní součet JSON. Po nasazení porovná obsah na doméně s ověřeným souborem. Běh lze spustit ručně v GitHub Actions. [Historie aktualizací](https://github.com/matesbrunat-bot/matous-space/actions/workflows/eurostat.yml) · [Kontrolní součet veřejných dat](https://matous.space/statistiky/finance/overeni.sha256)

Import čte 31 různých datových sad či tabulek od sedmi vydavatelů. Z 26 rozpočtových sad připadá 16 na Eurostat, pět na OECD, čtyři na MMF a jedna na Statistics Canada. Dále se načítá kurzová tabulka Eurostatu, databáze World Development Indicators Světové banky s 29 řadami, tři roční tabulky ILOSTAT a jedna tabulka World Population Prospects OSN. Opravy stejné tabulky se započítávají jednou. Nový rok může jako první doplnit kterýkoli ukazatel. Rozpočtové částky za takový rok zůstávají prázdné, dokud je zdroj nezveřejní.

### Ukazatele států

Katalog v `ukazatele_katalog.py` určuje názvy, jednotky a definice ukazatelů pro všechna témata. `ukazatele.py` ukládá řady od roku 2015 do stejného ověřeného souboru jako rozpočty. `indicators.items` nese zdrojový kód a dostupné roky. `indicatorData[rok][stát][ukazatel]` obsahuje hodnotu v uvedené jednotce a případnou značku kvality. Chybějící pozorování se vynechává. Nula je platná hodnota.

Dluh a saldo členů EU přebíráme v procentech HDP přímo z EDP. Příjmy a výdaje vůči HDP pocházejí z národních účtů. U ostatních zemí se používají čtyři řady MMF WEO s jejich vlastními fiskálními obdobími a historickými uzávěrkami. Úroky v procentech příjmů počítáme ze dvou položek ve stejné národní měně. U GFS musí souhlasit také hotovostní či akruální báze. V bodovém grafu zahrnuje výchozí evropský výběr členy EU se zveřejněnými hodnotami na obou osách. Volba všech zdrojů páruje pozorování podle označení roku. Mimo EU se může lišit sektorové vymezení a účetní období mezi osami. [Eurostat EDP](https://ec.europa.eu/eurostat/cache/metadata/en/gov_10dd_esms.htm) · [MMF WEO](https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions)

Daňovou kvótu počítáme stejně jako volbu Procento HDP u daní: podíl daní a čistých sociálních příspěvků (`D2_D5_D91_D61_M_D995`) na celkových příjmech `TR` téže tabulky a téhož roku vynásobíme příjmy v % HDP. Obě částky jsou ve stejné národní měně. Pro EU, Island, Norsko a Švýcarsko bereme daně z `gov_10a_taxag` a příjmy z `gov_10a_main`, pro země OECD tabulky `DF_TABLE10` a `DF_TABLE12_REV` (Austrálie a Chile tabulku daní nemají). Státy s profilem MMF GFS nebo WEO tabulku daní nemají, proto kvótu nedostanou. Příjmy v % HDP mají jedno desetinné místo, proto i kvótu zaokrouhlujeme na jedno desetinné místo. Příznaky všech tří vstupů se sloučí, hodnoty s příznakem `f` se vynechají.

Mzdy, ceny bydlení a náhradový poměr důchodů připravuje `cekajici.py` ze sad Eurostatu `earn_nt_net`, `prc_hpi_a` a `ilc_pnp3`. Ukazatel se do katalogu zapne, až když denní import sadu stáhne, ověří dimenze a rozsah hodnot a najde data aspoň za deset států. Jinak import vypíše varování a pokračuje bez něj.

Ekonomické, demografické a zdravotní řady čteme z World Development Indicators za dokončené kalendářní roky. Paginaci, identifikátory a územní pokrytí kontrolujeme před zveřejněním. U každé položky odkazujeme na její definici u Světové banky. Celkové HDP převádíme z USD na miliardy USD a počet obyvatel na miliony. Národní odhady a modelované řady mohou být později revidovány. [Rozhraní indikátorů Světové banky](https://datahelpdesk.worldbank.org/knowledgebase/articles/898581-api-basic-call-structures)

### Životní podmínky, práce a věkové pyramidy

| Téma | Obsah | Výběr dat a obnova |
|---|---|---|
| Životní podmínky | Přístup k elektřině, používání alespoň základní služby pitné vody a používání internetu v procentech obyvatel. | Oficiální exporty WDI za dokončené roky. Každý soubor obsahuje kód řady, jednotku a datum vydání. [Elektřina](https://data.worldbank.org/indicator/EG.ELC.ACCS.ZS) · [Pitná voda](https://data.worldbank.org/indicator/SH.H2O.BASW.ZS) · [Internet](https://data.worldbank.org/indicator/IT.NET.USER.ZS) |
| Trh práce | Zaměstnanost lidí od 15 let celkem, žen a mužů. Ve věku 15–24 let také zaměstnanost, nezaměstnanost a podíl mladých mimo práci a vzdělávání (NEET). | Roční národní výběrová šetření pracovních sil. Import vybírá zdroj typu `BA`, přesné věkové skupiny a dokončené roky. Vynechává pozorování s dodatečnou poznámkou ke členění nebo definici ukazatele. Zachovává označený zlom řady a nízkou spolehlivost. Počet stažených záznamů porovnává s katalogem vydavatele. [Šetření pracovních sil](https://ilostat.ilo.org/databases/lfs/description/) · [Katalog ILOSTAT](https://ilostat.ilo.org/data/bulk/) |
| Věková pyramida | Historický odhad počtu mužů a žen k 1. červenci ve 21 věkových skupinách od 0–4 do 100+ let. | Import hledá aktuální vydání v katalogu OSN. První rok projekcí přečte z popisu scénářů pro stejnou tabulku. Ověří všechny věkové skupiny, součty obou pohlaví a použije samostatné opravy odpovídající vydání. WPP 2024 má historické odhady do roku 2023 včetně. Lednová oprava z roku 2026 mění údaje pro Togo. [World Population Prospects](https://population.un.org/wpp/) · [Katalog vydání a oprav](https://population.un.org/wpp/assets/downloads.json) |

Na kartě i ve srovnání vybírá návštěvník společný rok. Při porovnání pyramid se šířka pruhu počítá jako podíl věkové skupiny jednoho pohlaví na všech obyvatelích dané země. Obě země používají společnou stupnici. Výběrem věku lze odečíst přesné počty osob a podíly. [Pyramidy Česka a Indie](https://matous.space/statistiky/staty/#stat=CZ&tema=vek&porovnat=IN)

Import vyžaduje Python 3.10 nebo novější. Spouští se z kořenového adresáře repozitáře.

```sh
python statistiky/import_finance.py
```

Skript načte výše uvedené zdroje, zkontroluje rozměry, jednotky, vykazující země, příznaky a úplné součty. Z ověřených hodnot sestaví úplný export, datové listy států a srovnávací řady. Nové roky získá přímo z odpovědí. Volba `--save-cache ADRESÁŘ` uloží původní odpovědi a `--read-cache ADRESÁŘ` umožní stejný výstup sestavit bez sítě. Volba `--portable finance-statu-eu.html` vytvoří přenositelný prohlížeč s vloženými daty.

### Vzdělávání, prostředí, společnost a další demografie

Od 8. 12. 2026 přibyla tři témata a sedm ukazatelů ve stávajících tématech (Demografie a Zdraví). Ukazatele jsou ze tří zdrojů.

| Zdroj | Ukazatele | Výběr dat a kontroly |
|---|---|---|
| Světová banka, [World Development Indicators](https://data.worldbank.org/) | Vzdělávání a výzkum: veřejné výdaje na vzdělávání, hrubá míra zápisu do sekundárního a terciárního vzdělávání, dokončení primárního vzdělávání, gramotnost dospělých, výdaje na výzkum a vývoj. Energie a životní prostředí: emise CO₂ na obyvatele, obnovitelné zdroje v konečné spotřebě energie, rozloha lesů, expozice částicím PM2,5. Společnost a rozvoj: Giniho koeficient, extrémní chudoba, úmyslné vraždy, ženy v parlamentu, vojenské výdaje. | Oficiální exporty CSV jedné řady ([svetova_banka.py](svetova_banka.py)), dokončené roky od 2015. Import porovná anglický název řady s očekávaným, takže změnu definice (například novou hranici chudoby) nepřevezme mlčky. Hodnota mimo věrohodný rozsah a chybějící stát import zastaví. |
| OSN, [World Population Prospects](https://population.un.org/wpp/) | Demografie: medián věku, hrubá míra porodnosti a úmrtnosti, přirozený přírůstek a čistá migrace na 1 000 obyvatel, průměrný věk matky při porodu. Zdraví: naděje dožití v 65 letech. | Tabulka `Demographic_Indicators` stejného vydání a se stejnou mezí historických odhadů jako věkové pyramidy, včetně samostatných oprav ([wpp.py](wpp.py)). Všechny hodnoty jsou modelové odhady OSN a nesou příznak `e`. |
| OSN, Program OSN pro rozvoj (UNDP), [Zpráva o lidském rozvoji](https://hdr.undp.org/data-center) | Společnost a rozvoj: index lidského rozvoje, index upravený o nerovnosti a index genderové nerovnosti (indexy 0–1). Vzdělávání: očekávaná délka vzdělávání a průměrná délka vzdělání dospělých v letech. | Import najde nejnovější soubor `HDR*_Composite_indices_complete_time_series.csv` na [stránce ke stažení](https://hdr.undp.org/data-center/documentation-and-downloads) ([undp.py](undp.py)). UNDP s každým vydáním přepočítává celou řadu, proto se starší hodnoty mohou změnit. Zpráva nepokrývá několik území, například Kosovo. |

Hrubé míry zápisu a dokončení počítají žáky bez ohledu na věk, proto mohou přesáhnout 100 %. Gramotnost a chudoba vycházejí z šetření, která neprobíhají každý rok a vyspělé země je často nevykazují.

## Varianty grafů

V ročním srovnání volí parametr `typ` žebříček (`poradi`), mapu (`mapa`), histogram (`histogram`), srovnávací osu (`osa`) nebo u ukazatelů států bodový graf (`body`). Výběr státu, jednotka a filtry používají stejné pozorování jako tabulka. Mapa kreslí u počtu obyvatel a celkového HDP kruhy s plochou úměrnou hodnotě. Ostatní ukazatele používají barevnou stupnici. Šrafy označují chybějící údaje. Geometrie vychází z Natural Earth 1:50m v projekci Equal Earth. Sestavuje se jednorázově skriptem `mapa/priprav_mapu.py` a načítá se při otevření mapy. [Mapový podklad](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/)

V bodovém grafu určuje `osa-y` druhý ukazatel. Bez zadaného roku se vybírá poslední společné období s dvojicí hodnot. Prstenec (`prstenec`) vyžaduje všech deset skupin COFOG a součet v toleranci 0,1 % vykázaného celku. Věková skladba (`skladba`) vyžaduje všechny tři podíly WDI od 0 do 14 let, od 15 do 64 let a od 65 let výše se součtem 100 % v toleranci 0,1 procentního bodu. Časové řady mají spojnice (`rada=cara`) a seskupené sloupce se společnou nulovou základnou (`rada=sloupce`). Přenosný prohlížeč obsahuje všechny varianty včetně mapového podkladu.

## Struktura JSON

- `sources` obsahuje vydavatele, odkazy na metodiku, přesné dotazy a počty států s vykázaným celkem v národní měně za každý rok. `sourceProfiles` přiřazuje členění k tabulkám OECD nebo MMF. `sourceOverrides` zachycuje odlišnou zdrojovou tabulku země a `balanceSource` určuje původ jejího salda. U GFS obsahuje `accountingBasis` zveřejněnou bázi po ukazatelích a letech.
- `populationCoverage.years` uvádí za každý rok s úplnými populačními údaji počet obyvatel světa, všech sledovaných zemí a zemí s dostupnými třemi fiskálními souhrny.
- `sections` obsahuje české názvy výběru ukazatelů, původní kódy, kód nadřazené položky a ukazatel použitý jako základ procent.
- `data[rok][země][datová_sada][kód]` obsahuje částku v milionech EUR, částku v milionech národní měny a případné příznaky Eurostatu pro každou z těchto částek. Například české příjmy z DPH jsou v `data["2025"]["CZ"]["gov_10a_taxag"]["D211"]`.
- `null` nebo chybějící klíč znamená nedostupný údaj. Číselná nula je vykázaná hodnota. Součet neúplných dílčích položek se nepoužívá k náhradě nevykázaného celku.
- `defaultYear` je poslední rok s publikovanými souhrny výdajů podle účelu a všech osmi oblastí dávek pro všechny členy. Přehled nabízí také novější částečně zveřejněné roky.

## Návrh datového katalogu

První verze ukládá tematické listy a srovnávací řady jako statické JSON. Fyzické úložiště pro pozdější růst lze rozšířit o SQLite nebo Parquet. Úplný export popisuje oddíl [Struktura JSON](#struktura-json).

### Co identifikuje jednu hodnotu

| Záznam | Obsah a příklad |
|---|---|
| Ukazatel | Trvalé ID, český název, definice, jednotky, témata a způsob agregace. „Naděje dožití při narození“ může patřit pod zdraví i demografii se stejným ID. |
| Členění | Číselníky zemí, pohlaví, věku, účelu výdaje nebo obchodního partnera. Každá datová sada určuje použitelné rozměry a jejich význam. Země má stabilní ID a převodník kódů jednotlivých poskytovatelů. Území a skupiny zemí mají vlastní typ a skupiny také časovou platnost svého složení. |
| Řada | Jedna kombinace ukazatele, území, členění, frekvence, jednotky a zdrojové metodiky. Například roční naděje dožití žen při narození v Česku podle WDI. U financí, kde ovlivňují význam částky, sem patří i měna, cenová báze, sektor a účetní postup. Souběžné zdroje mají vlastní řady. Katalog určuje, které se smějí společně porovnat a které se zobrazí jako výchozí. |
| Pozorování | ID řady, období, hodnota, příznak kvality a původ ve vydání zdroje. Období má frekvenci, začátek, konec i původní označení fiskálního roku. Ukládají se skutečně dodané kombinace, včetně výslovného označení nedostupnosti. Vykázaná nula zůstává číslem. |
| Vydání a revize | Identifikátor zdrojové sady, datum vydání, pokud ho poskytovatel uvádí, datum převzetí, otisk vstupu a verze importu i definic. Jedna řada má za období jednu aktuální hodnotu. Změny hodnot i příznaků mají dohledatelnou historii. |

Pro naději dožití by se tři současné kódy WDI mapovaly na členění „celkem“, „ženy“ a „muži“. Celkový údaj poskytuje zdroj jako samostatnou řadu. U výdajů by šlo účel vybírat z verzovaného stromu COFOG a u obchodu mezi zeměmi doplnit partnera. Procentní ukazatel musí mít určený jmenovatel. Odvozená řada má vzorec, verzi a odkazy na vstupní řady. Pro podíl výdajů na zdravotnictví musejí být výdaje na zdravotnictví i celkové výdaje ve stejné měně, za stejné období a stejný vládní sektor a podle stejné účetní báze. Při nulovém nebo nedostupném jmenovateli se podíl označí jako nedostupný. Takové členění odpovídá principu dimenzí a číselníků ve statistických datech. [Popis datových struktur Eurostatu](https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-getting-started/sdmx3.0)

### Kam ukládat data

- **Git** ponese importéry a malý katalog rozdělený podle témat. Definice ukazatele určí zdrojovou sadu a kódy, členění, převody jednotek a pravidla pro grafy. Identita ukazatele přežije změnu jeho názvu i zařazení v menu.
- **Archiv vstupů** uchová komprimované změněné odpovědi podle otisku. Pro začátek se hodí přílohy v GitHub Releases. Každé naše vydání bude mít seznam použitých vstupů a verzí kódu a katalogu, ze kterých ho lze sestavit. Tak zachytíme také zpětné revize, u nichž API Eurostatu poskytuje jen poslední verzi hodnoty. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases) · [Revize v API Eurostatu](https://ec.europa.eu/eurostat/en/web/user-guides/data-browser/api-data-access/api-detailed-guidelines/sdmx3-0/data-query)
- **SQLite při importu** spojí řady a pozorování ze všech zdrojů. Pro běžný dotaz stačí vyhledat řady podle ukazatele, území a členění a jejich hodnoty podle období. Dvojice ID řady a období označuje aktuální pozorování. Revize přibude po změně hodnoty, příznaku nebo dostupnosti. Pravidelný komprimovaný snímek databáze v archivu zrychlí příští sestavení.
- **Veřejný web** dostane v `/statistiky/data/v1/` malý rozcestník zemí a témat pro aktuální vydání. Po výběru země načte dostupná témata jejího profilu. Při výběru ukazatele pro srovnání načte dostupná členění a období tohoto ukazatele. U velkých souborů může katalog odkazovat na objektové úložiště s povoleným čtením z matous.space. GitHub Pages má pro publikovaný web limit 1 GB. [Limity GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

O dalším dělení rozhodnou velikost přenosu při otevření grafu a doba přepočtu změněné sady. Například u měsíčního obchodu členěného podle partnera a zboží může samotná detailní sada přerůst ostatní témata dohromady. V takovém případě lze její měření ukládat v objektovém úložišti ve sloupcových souborech Parquet po datové sadě a období. Import z nich připraví běžné souhrny pro web podle stejného katalogu. [Formát Apache Parquet](https://parquet.apache.org/docs/overview/)

### Profily států a srovnání

Na [kartě státu](https://matous.space/statistiky/staty/) vybereš zemi a téma. Volba druhé země načte ještě její list. Každý řádek automaticky vybere nejnovější rok s číselným údajem pro oba státy. Období můžeš také zvolit ručně. Pomlčka značí chybějící hodnotu, u fiskálních údajů se uvádí skutečné období každé země. Kliknutím na název ukazatele otevřeš graf a jeho definici. Odkaz pod tabulkou otevře přímo soubor JSON dané země a tématu.

[Index vydání](../docs/statistiky/data/v1/index.json) obsahuje cesty k souborům v těchto skupinách.

| Klíč v indexu | Co soubor obsahuje |
|---|---|
| `catalog` | Společné definice, jednotky, popisy zdrojů, dostupná období a metodiku jednotlivých zemí. |
| `countries.CZ.zdravi` | V `staty/CZ/` jsou všechny dostupné české zdravotní řady. Pod `years → 2023 → platby-domacnosti` najdeš hodnotu a případný příznak kvality. |
| `countries.CZ.rozpocet` | Původní rozpočtové položky Česka za jednotlivé roky, rozlišené podle zdrojové sady a měny. Z listu čte také rozpočtová kniha. |
| `indicators.platby-domacnosti` | Stejný ukazatel napříč zeměmi. Pod `years → 2023 → CZ` je totožné pozorování jako v českém listu. Odsud čerpají žebříčky, mapy i časové řady. |
| `budgetYears.2024` | Úplný rozpočtový průřez všech států za jeden rok pro meziroční grafy a celkové tabulky. |

Každý datový soubor má v názvu otisk obsahu. Po opravě údaje import nejdřív zapíše změněné listy a pak přepne index na nové vydání. Současné a předchozí vydání zůstávají čitelná. Novou řadu ze zavedené sady stačí doplnit do společného katalogu a případně jejího mapování ve zdroji. Import sám určí, do kterých států a srovnání řada patří.

Pro sestavení listů z existujícího úplného exportu spusť v kořeni repozitáře `python statistiky/uloziste.py`. Příkaz `python statistiky/uloziste.py --check` jen ověří soubory. Pravidelný import spouští sestavení automaticky. Vlastní výstupní adresář se zadává pomocí `--data-dir` u importu nebo `--directory` u samostatného sestavení.

Při zkušebním rozdělení současných dat obsahovalo české zdraví všech osm zdravotních řad za roky 2015–2024 v jediném souboru o 2 118 bajtech. Pro mapu naděje dožití za celou populaci měl srovnávací soubor s historií všech 56 zemí 11 384 bajtů. Sestavení mapy ze zdravotních profilů vyžadovalo 56 souborů o celkové velikosti 115 438 bajtů. Jde o kompaktní JSON před kompresí, bez katalogu a mapové geometrie. Hodnoty i příznaky se při obou způsobech načtení shodovaly.

### Přidávání a aktualizace

U zavedeného zdroje a způsobu měření obvykle stačí přidat definici ukazatele a mapování jeho kódů. Nové členění se popíše číselníkem, nový způsob získání dat importérem. Mapy, časové řady, tabulky i počty zemí s dostupnými údaji budou číst stejnou definici a stejné hodnoty.

Import vyhodnotí změny po zdrojových sadách včetně oprav starších období. Přepočítá dotčené odvozené ukazatele a připraví změněné veřejné soubory. Při výpadku zdroje může vydání odkázat na jeho poslední ověřenou sadu s uvedeným datem. Potvrzené stažení hodnoty vydavatelem se promítne i do grafů. Nové soubory se zveřejní pod adresami s otiskem obsahu a odkaz na vydání se přepne po kontrole jejich úplnosti. Předchozí balíky zůstanou dostupné po dobu platnosti odkazů v mezipaměti.

### Ověření a pořadí přechodu

Dne 2. 12. 2026 prošlo pokusným uložením do SQLite a zpětným načtením všech 18 314 hodnot současných 31 ukazatelů včetně příznaků. Tři varianty naděje dožití přitom použily společné ID ukazatele a členění podle pohlaví. Samostatná zkouška s umělými údaji pro 200 zemí, 1 000 ukazatelů a 50 let uložila 10 milionů hodnot do souboru o 254 746 624 bajtech. Model měl dvě tabulky pro řady a pozorování, jedno vydání, roční frekvenci a žádné další členění. Velikost nezahrnuje archiv vstupů, historii revizí ani soubory pro web.

První vydání obsahuje 56 států, 280 listů států a témat, 31 mezinárodních řad a 12 ročních rozpočtových průřezů. Kontrola skládá všechny hodnoty včetně příznaků zpět do původního uspořádání. Test revizí pokrývá také opravenou nulu a stažení dříve publikované hodnoty. Prohlížečové testy kontrolují společný rok karet, přenos potřebných souborů, grafy, měny, CSV i medián EU27.
