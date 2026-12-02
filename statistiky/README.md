# Veřejné finance 56 států

Tabulky v `docs/statistiky/finance/` čtou jeden statický soubor `finance-eu.json`. Od roku 2015 zahrnuje EU27, Island, Norsko a Švýcarsko z Eurostatu. Národní účty OECD pokrývají Austrálii, Chile, Izrael, Japonsko, Jižní Koreu, Kanadu, Kolumbii, Kostariku, Mexiko, Nový Zéland, Spojené království a USA. MMF poskytuje výkazy GFS pro Albánii, Čínu, Filipíny, Indonésii, Jihoafrickou republiku, Saúdskou Arábii, Spojené arabské emiráty, Thajsko, Turecko a Uzbekistán. Historické souhrny WEO pokrývají Indii, Malajsii, Pákistán a Vietnam. Vybírá se sektor vládních institucí S.13, u WEO se ověřuje i jeho skutečné institucionální pokrytí v metadatech. Pro Řecko zůstává kód Eurostatu `EL`.

Úvodní graf českého dluhu čte při otevření přehledu přímo roční řadu Eurostatu pro Česko, sektor S.13, ukazatel GD v procentech HDP. Při nedostupnosti zdroje zobrazí uložený graf s vyznačeným obdobím. [Řada českého dluhu od roku 2015](https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1?freq=A&sector=S13&na_item=GD&unit=PC_GDP&geo=CZ&sinceTimePeriod=2015)

| Obsah | Zdroj | Základ procent |
|---|---|---|
| Příjmy a výdaje podle druhu | [Hlavní účty vládních institucí](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Celkové příjmy TR nebo celkové výdaje TE |
| Daně a pojistné | [Podrobné příjmy z daní a sociálních příspěvků](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_taxag/default/table?lang=en) | Daně a čisté sociální příspěvky včetně imputovaných příspěvků po odpočtu nedobytných částek |
| Výdaje podle účelu | [COFOG](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en) | Celkové výdaje ve stejném vydání COFOG |
| Dávky a služby v osmi oblastech | [ESSPROS](https://ec.europa.eu/eurostat/web/social-protection/information-data) | Všechny dávky dané oblasti ve stejné zemi a roce. Zahrnuty jsou rovněž některé kolektivně organizované nestátní systémy. |
| Saldo členských států EU | [Deficit a dluh v oznámení EDP](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en) | Publikované saldo B.9. |
| Účty 12 zemí OECD | [Government Finances and Public Sector Debt](https://www.oecd.org/en/data/datasets/government-finances-and-public-sector-debt.html) | Tabulky 12 (příjmy, výdaje, saldo), 10 (daně) a 11 (COFOG). Každý podíl používá publikovaný celek stejné tabulky. |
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

WEO uvádí poslední historické období samostatně pro každou zemi a každý ukazatel (`LATEST_ACTUAL_ANNUAL_DATA`). Import hodnoty za pozdější období vynechá. Indie označuje fiskální rok počátečním rokem, takže 2024 představuje duben 2024 až březen 2025. MMF sestavuje indický souhrn ústřední vlády a indických států odhadem. Pákistán používá koncový rok, takže 2026 označuje červenec 2025 až červen 2026. U fiskálních roků používá orientační přepočet do eur kurz za označený kalendářní rok, zatímco podíly vycházejí z národní měny. Členění výdajů ani prognózy se z celkových částek nedopočítávají. [Metodika historických období WEO](https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions)

Krytí veřejných výdajů příjmy vyjadřuje poměr celkových příjmů k celkovým výdajům ve stejném období. Lze ho srovnat i u zemí s dostupnými pouze souhrnnými účty. U Číny pochází rozpis příjmů a výdajů podle účelu z výkazů zkontrolovaných proti hotovostním součtům.

## Obnova dat

Veřejný web kontroluje všechny zdroje v 11.37 a 23.37 pražského času. Úloha načítá i starší roky, takže zachytí revize již publikovaných údajů. Při chybě stahování nebo nesouladu součtů zůstane dostupné předchozí vydání. Každý měsíc a při změně dat uloží úloha kontrolní součet JSON. Po nasazení porovná obsah na doméně s ověřeným souborem. Běh lze spustit ručně v GitHub Actions. [Historie aktualizací](https://github.com/matesbrunat-bot/matous-space/actions/workflows/eurostat.yml) · [Kontrolní součet veřejných dat](https://matous.space/statistiky/finance/overeni.sha256)

### Ukazatele států

Katalog v `ukazatele_katalog.py` určuje názvy, jednotky a definice pro dluh a veřejné finance, ekonomiku, demografii a zdraví. `ukazatele.py` ukládá řady od roku 2015 do stejného ověřeného souboru jako rozpočty. `indicators.items` nese zdrojový kód a dostupné roky. `indicatorData[rok][stát][ukazatel]` obsahuje hodnotu v uvedené jednotce a případnou značku kvality. Chybějící pozorování se vynechává. Nula je platná hodnota.

Dluh a saldo členů EU přebíráme v procentech HDP přímo z EDP. Příjmy a výdaje vůči HDP pocházejí z národních účtů. U ostatních zemí se používají čtyři řady MMF WEO s jejich vlastními fiskálními obdobími a historickými uzávěrkami. Úroky v procentech příjmů počítáme ze dvou položek ve stejné národní měně. U GFS musí souhlasit také hotovostní či akruální báze. V bodovém grafu zahrnuje výchozí evropský výběr členy EU se zveřejněnými hodnotami na obou osách. Volba všech zdrojů páruje pozorování podle označení roku. Mimo EU se může lišit sektorové vymezení a účetní období mezi osami. [Eurostat EDP](https://ec.europa.eu/eurostat/cache/metadata/en/gov_10dd_esms.htm) · [MMF WEO](https://data.imf.org/Datasets/WEO/Frequently-Asked-Questions)

Ekonomické, demografické a zdravotní řady čteme z World Development Indicators za dokončené kalendářní roky. Paginaci, identifikátory a územní pokrytí kontrolujeme před zveřejněním. U každé položky odkazujeme na její definici u Světové banky. Celkové HDP převádíme z USD na miliardy USD a počet obyvatel na miliony. Národní odhady a modelované řady mohou být později revidovány. [Rozhraní indikátorů Světové banky](https://datahelpdesk.worldbank.org/knowledgebase/articles/898581-api-basic-call-structures)

Import vyžaduje Python 3.10 nebo novější. Spouští se z kořenového adresáře repozitáře.

```sh
python statistiky/import_finance.py
```

Skript načte 12 finančních a sociálních sad Eurostatu, pět toků OECD, čtyři sady MMF, kanadskou tabulku, roční směnné kurzy a populační řadu Světové banky. Kontroluje rozměry, jednotky, vykazující země, příznaky a úplné součty. Pak v jediném kroku nahradí předchozí JSON. Nové roky získá přímo z odpovědí. Volba `--save-cache ADRESÁŘ` uloží původní odpovědi a `--read-cache ADRESÁŘ` umožní stejný výstup sestavit bez sítě. Volba `--portable finance-statu-eu.html` vytvoří přenositelný prohlížeč s vloženými daty.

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
