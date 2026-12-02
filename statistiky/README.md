# Veřejné finance 47 států

Tabulky v `docs/statistiky/finance/` čtou jeden statický soubor `finance-eu.json`. Od roku 2015 zahrnuje EU27, Island, Norsko a Švýcarsko z Eurostatu. Národní účty OECD pokrývají Austrálii, Chile, Izrael, Japonsko, Jižní Koreu, Kanadu, Kolumbii, Kostariku, Mexiko, Nový Zéland, Spojené království a USA. MMF poskytuje výkazy Albánie, Jihoafrické republiky, Spojených arabských emirátů, Thajska a Turecka. Vybírá se sektor vládních institucí S.13. Pro Řecko zůstává kód Eurostatu `EL`.

| Obsah | Zdroj | Základ procent |
|---|---|---|
| Příjmy a výdaje podle druhu | [Hlavní účty vládních institucí](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Celkové příjmy TR nebo celkové výdaje TE |
| Daně a pojistné | [Podrobné příjmy z daní a sociálních příspěvků](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_taxag/default/table?lang=en) | Daně a čisté sociální příspěvky včetně imputovaných příspěvků po odpočtu nedobytných částek |
| Výdaje podle účelu | [COFOG](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en) | Celkové výdaje ve stejném vydání COFOG |
| Dávky a služby v osmi oblastech | [ESSPROS](https://ec.europa.eu/eurostat/web/social-protection/information-data) | Všechny dávky dané oblasti ve stejné zemi a roce. Zahrnuty jsou rovněž některé kolektivně organizované nestátní systémy. |
| Saldo členských států EU | [Deficit a dluh v oznámení EDP](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en) | Publikované saldo B.9. |
| Účty 12 zemí OECD | [Government Finances and Public Sector Debt](https://www.oecd.org/en/data/datasets/government-finances-and-public-sector-debt.html) | Tabulky 12 (příjmy, výdaje, saldo), 10 (daně) a 11 (COFOG). Každý podíl používá publikovaný celek stejné tabulky. |
| Vládní operace pěti zemí MMF | [Statement of Operations](https://data.imf.org/en/datasets/IMF.STA:GFS_SOO) | Příjmy G1_T, výdaje G2M_T, saldo GNLB_T. Výdaje zahrnují náklady a čisté investice do nefinančních aktiv. |
| Výdaje podle účelu u pěti zemí MMF | [Government Expenditure by Function](https://data.imf.org/en/datasets/IMF.STA:GFS_COFOG) | Jmenovatelem je zveřejněný celek TOTOUT_T ve stejné tabulce. Přebírají se oddíly a skupiny COFOG. U skupiny s jedinou třídou odpovídá částka této třídy celé skupině. [Oficiální hierarchie OSN](https://unstats.un.org/unsd/classifications/Econ/Download/In%20Text/COFOG_english_structure.txt) |
| Účel výdajů v Kanadě | [Statistics Canada 10-10-0005-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010000501) | Vlastní tabulka CCOFOG. Základem je součet všech deseti kanadských oblastí. Rozsah vynechává nefinanční akvizice, spotřebu fixního kapitálu a důchodové plány CPP/QPP. |

Každý podíl používá částky ve stejné měně, ze stejné sady a téhož roku. Národní měna odpovídá jednotce MIO_NAC. U členů eurozóny Eurostat historické částky před přijetím eura vyjadřuje také v eurech při pevném přepočítacím kurzu. Mezi různými státy lze srovnávat sloupec MIO_EUR. Zobrazené podpoložky mohou představovat pouze část vyšší skupiny.

Částky OECD, MMF a Statistics Canada vstupují v národní měně. Částka v eurech se vypočítá z průměru za označený kalendářní rok. Chybějící kurz ponechá národní částku dostupnou. Referenční medián vychází z dnešních 27 členů EU s dostupným podílem v daném roce. [Roční kurzy Eurostatu](https://ec.europa.eu/eurostat/databrowser/view/ert_bil_eur_a/default/table?lang=en)

MMF rozlišuje akruální a hotovostní vykazování. Kniha uvádí bázi pro danou zemi, rok a součet. Přechod mezi známými bázemi přeruší příslušnou řadu. Import vybírá řádně vykázaná a předběžná roční pozorování. Hodnoty z API jsou v jednotkách národní měny, proto se při převodu na miliony dělí milionem. Nativní členění GFSM rozlišuje například daně, granty, příspěvky a náklady. Mezi společné ekonomické ukazatele se přebírá DPH a náhrady zaměstnancům včetně jejich dvou složek. U náhrad připomíná příznak odlišné definice vyloučení práce na investicích vytvářených vlastní činností. Porovnání účelu výdajů používá stejné kódy COFOG napříč zdroji. [Metodika GFSM 2014](https://www.imf.org/external/Pubs/FT/GFS/Manual/2014/gfsfinal.pdf)

Rozsah vykazování závisí na zemi a roce. Například OECD nemá pro Nový Zéland v použité tabulce údaje COFOG. Za Emiráty zveřejnil MMF k prosinci 2026 rozpis COFOG jen pro rok 2024. Některé účty emirátů mají částečné pokrytí a penzijní fond Abú Zabí je zahrnut od roku 2020. [Poznámka MMF k rozsahu údajů SAE, tabulka 3a](https://www.imf.org/-/media/files/publications/cr/2024/english/1areea2024001-print-pdf.pdf#page=41)

## Obnova dat

Veřejný web kontroluje všechny zdroje v 11.37 a 23.37 pražského času. Úloha načítá i starší roky, takže zachytí revize již publikovaných údajů. Při chybě stahování nebo nesouladu součtů zůstane dostupné předchozí vydání. Každý měsíc a při změně dat uloží úloha kontrolní součet JSON. Po nasazení porovná obsah na doméně s ověřeným souborem. Běh lze spustit ručně v GitHub Actions. [Historie aktualizací](https://github.com/matesbrunat-bot/matous-space/actions/workflows/eurostat.yml) · [Kontrolní součet veřejných dat](https://matous.space/statistiky/finance/overeni.sha256)

Import vyžaduje Python 3.10 nebo novější. Spouští se z kořenového adresáře repozitáře.

```sh
python statistiky/import_finance.py
```

Skript načte 12 finančních a sociálních sad Eurostatu, pět toků OECD, dvě sady MMF, kanadskou tabulku a roční směnné kurzy. Kontroluje rozměry, jednotky, vykazující země, příznaky a úplné součty. Pak v jediném kroku nahradí předchozí JSON. Nové roky získá přímo z odpovědí. Volba `--save-cache ADRESÁŘ` uloží původní odpovědi a `--read-cache ADRESÁŘ` umožní stejný výstup sestavit bez sítě. Volba `--portable finance-statu-eu.html` vytvoří přenositelný prohlížeč s vloženými daty.

## Struktura JSON

- `sources` obsahuje vydavatele, odkazy na metodiku, přesné dotazy a počty států s vykázaným celkem v národní měně za každý rok. `sourceProfiles` přiřazuje členění k tabulkám OECD nebo MMF. `balanceSource` určuje zdroj salda dané země. U MMF obsahuje `accountingBasis` zveřejněnou bázi po ukazatelích a letech.
- `sections` obsahuje české názvy výběru ukazatelů, původní kódy, kód nadřazené položky a ukazatel použitý jako základ procent.
- `data[rok][země][datová_sada][kód]` obsahuje částku v milionech EUR, částku v milionech národní měny a případné příznaky Eurostatu pro každou z těchto částek. Například české příjmy z DPH jsou v `data["2025"]["CZ"]["gov_10a_taxag"]["D211"]`.
- `null` nebo chybějící klíč znamená nedostupný údaj. Číselná nula je vykázaná hodnota. Součet neúplných dílčích položek se nepoužívá k náhradě nevykázaného celku.
- `defaultYear` je poslední rok s publikovanými souhrny výdajů podle účelu a všech osmi oblastí dávek pro všechny členy. Přehled nabízí také novější částečně zveřejněné roky.
