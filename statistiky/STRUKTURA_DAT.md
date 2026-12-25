# Struktura dat statistik

Popis toho, jak jsou uložená data statistik na matous.space, jak vznikají a odkud pocházejí. Stav k 16. 12. 2026 (doplněny sady pro Rozpočtovou knihu: vládní úrovně, dluh podle nástrojů a držitelů, finanční majetek, záruky, toky s EU; dříve doplněna přesnost ukazatelů, společné příznaky a datum sestavení; srozumitelnější názvy a jednotky, pole `unitNote`, stránka O datech; doplněna daňová kvóta, připraveny mzdy, ceny bydlení a důchody). Metodika jednotlivých zdrojů a výpočtů je v [README.md](README.md).

## Shrnutí

- Do datových souborů se nic nepíše ručně ani postupně. Každý den se všechna data stáhnou ze zdrojů znovu a celá se sestaví od začátku.
- Vznikne jeden úplný export `finance-eu.json` a z něj dvě sady malých souborů: **po státech** (stát × téma) a **po ukazatelích** (ukazatel × všechny státy).
- Stejná hodnota tak leží dvakrát. Obě kopie vznikají ze stejného exportu stejným skriptem, takže se nemohou rozejít.
- Soubor `index.json` určuje, které soubory jsou aktuální. Každý soubor má v názvu otisk obsahu.

## Tok dat

```
zdroje (Eurostat, OECD, MMF, Statistics Canada, Světová banka, ILOSTAT, OSN)
   │  statistiky/import_finance.py  (stáhne, zkontroluje, převede)
   ▼
docs/statistiky/finance/finance-eu.json      úplný export, jeden soubor
   │  statistiky/uloziste.py  (rozdělí, pojmenuje otiskem, přepne index)
   ▼
docs/statistiky/data/v1/
   ├─ index.json              rozcestník aktuálního vydání
   ├─ predchozi.json          rozcestník předchozího vydání
   ├─ katalog.<otisk>.json    společné definice
   ├─ seznam-statu.<otisk>.json  jen kódy a názvy států (pro úvod)
   ├─ staty/<kód>/<téma>.<otisk>.json         po státech
   ├─ srovnani/<ukazatel>.<otisk>.json        po ukazatelích
   └─ srovnani/rozpocty/<rok>.<otisk>.json    rozpočty všech států za rok
```

### Denní obnova

Úloha [eurostat.yml](../.github/workflows/eurostat.yml) běží každý den v 11.37 pražského času a dělá postupně:

1. `python3 statistiky/import_finance.py` stáhne všechna období od roku 2015, takže zachytí i revize starších let. Zkontroluje rozměry, jednotky, příznaky a součty. Jeden selhaný zdroj běh nezastaví, viz [Výpadek zdroje](#výpadek-zdroje).
2. `python3 statistiky/uloziste.py --check` ověří, že listy na disku přesně odpovídají exportu. Pak proběhnou testy v Pythonu ve složce [test](../test/).
3. Do `docs/statistiky/finance/overeni.sha256` se zapíše kontrolní součet SHA-256 exportu.
4. Pokud se něco změnilo, bot commitne `finance-eu.json`, `overeni.sha256` a `data/v1` do `main` a pushne. Když mezitím do `main` přibyl jiný commit, bot svůj commit přesune na něj a push zopakuje (nejvýš pětkrát). Změnil-li ten commit přímo data, bot je nepřepíše a obnoví je další běh.
5. Úloha spustí nasazení GitHub Pages a porovná soubory na matous.space s ověřenými soubory (index, katalog, rozpočet Česka, naděje dožití, nezaměstnanost mladých, pitná voda a pyramida Toga). Čeká nejvýš deset minut a v polovině o nasazení požádá znovu.

### Výpadek zdroje

Import stahuje desítky sad od sedmi vydavatelů. Každý zdroj se obnovuje samostatně ([zaloha.py](zaloha.py)). Když zdroj selže, převezme import jeho poslední ověřená data z dosavadního `finance-eu.json` a ostatní zdroje obnoví normálně. Převzatá data nesou původní datum vydání zdroje. Selháním se myslí nedostupný server, poškozená nebo nečekaná odpověď, změna definice řady, nesouhlasící součty nebo příliš mnoho hodnot mimo věrohodný rozsah.

| Část | Co při selhání zůstane z předchozího vydání |
|---|---|
| Tabulka Eurostatu (`gov_10a_main`, `gov_10dd_edpt1`, `gov_10a_taxag`, `gov_10a_exp`, `spr_exp_*`, `gov_10a_exp_d62` a čtyři doplňkové sady) | Celá tabulka: její oddíly, částky a údaje o zdroji. Hlavní účty `gov_10a_main` plní dva oddíly, při chybě zůstanou oba. |
| Stát a rok, jehož součty v tabulce Eurostatu nesouhlasí | Jen částky této tabulky za stát a rok. Když je předchozí vydání nemělo, stát a rok v tabulce chybí. |
| Kurzy Eurostatu | Kurzy a všechny rozpočty mimo Eurostat, které je potřebují. |
| OECD, Statistics Canada, MMF GFS, MMF WEO (rozpočty) | Celý zdroj: jeho státy, oddíly, profily a částky. Výsledek zdroje se použije jen celý, nikdy z poloviny. |
| Počet obyvatel Světové banky | Pokrytí světové populace a ukazatel počtu obyvatel. Kódy států pro ostatní zdroje pak určí katalog ISO kódů. |
| Řada nebo téma ukazatelů (Eurostat v % HDP, WEO, každé téma WDI, každá řada WDI, každá tabulka ILOSTAT, pyramidy a ukazatele WPP, UNDP, čekající řady Eurostatu) | Data a údaje o zdroji jen této řady nebo tématu. |

Ojedinělou hodnotu mimo věrohodný rozsah import vynechá s varováním, když jde nejvýš o tři hodnoty a nejvýš 1 % hodnot řady (například výdaje Venezuely na výzkum ve vydání WDI z prosince 2026). Víc takových hodnot znamená selhání řady. Stahování má dohromady 20 minut. Server, u kterého jedno stažení selhávalo déle než dvě minuty, se v tom běhu už nezkouší. Zdroje, na které nezbyl čas, zůstanou z předchozího vydání. Úloha má limit 45 minut.

Každé převzetí a každou vynechanou hodnotu úloha vypíše jako varování GitHub Actions s průběhem chyby a na konci je shrne v souhrnu běhu. Import skončí chybou jen tehdy, když chybí i předchozí vydání, nebo při chybě v samotném programu. Saldo OECD, které nesouhlasí s příjmy minus výdaji, zůstane zveřejněné s příznakem `x` a úloha vypíše varování.

Ručně lze listy znovu sestavit z existujícího exportu příkazem `python statistiky/uloziste.py` v kořeni repozitáře. Přepínač `--check` soubory jen ověří.

### Výměna vydání

Skript [uloziste.py](uloziste.py) nejdřív zapíše všechny nové listy a teprve potom přepíše `index.json`. Prohlížeč proto nikdy nenačte poloviční vydání. Dosavadní `index.json` se přesune do `predchozi.json`. Soubory, na které neodkazuje současné ani předchozí vydání, skript smaže. Na disku tak zůstávají právě dvě vydání.

Otisk v názvu souboru je prvních 24 znaků SHA-256 obsahu. Změněný soubor dostane nový název, nezměněný si ponechá starý. Díky tomu nevadí mezipaměť prohlížeče.

## Soubory

### `index.json` a `predchozi.json`

Rozcestník s cestami relativními ke složce `data/v1/`:

| Klíč | Obsah | Příklad |
|---|---|---|
| `schemaVersion` | Verze formátu, nyní 1. | `1` |
| `catalog` | Název souboru katalogu. | `katalog.617ab6….json` |
| `countryList` | Název malého seznamu států. Starší vydání ho nemají, stránky pak čtou katalog. | `seznam-statu.477d4a….json` |
| `countries.<kód>.<téma>` | List jednoho státu a tématu. 156 států. | `countries.CZ.zdravi` → `staty/CZ/zdravi.6981….json` |
| `indicators.<ukazatel>` | Srovnávací soubor jednoho ukazatele. 122 ukazatelů. | `indicators.doziti` → `srovnani/doziti.f9f7….json` |
| `budgetYears.<rok>` | Rozpočty všech států za jeden rok. Roky 2015 až 2026. | `budgetYears.2024` → `srovnani/rozpocty/2024.cbcf….json` |
| `generated` | Datum sestavení vydání (stejné jako v katalogu). Úvod ho ukazuje jako „Data sestavena“. | `2026-12-14` |

### Seznam států `seznam-statu.<otisk>.json`

Pole 156 států v pořadí katalogu: `code` (kód), `name` (český název) a `hasBudget: false` u států bez historických rozpočtových souhrnů. Má asi 5 kB. Úvod `/statistiky/` z něj plní výběr „Začít u státu“, takže nemusí stahovat celý katalog (asi 270 kB). Témata, ke kterým stát má data, se berou z `index.json` (`countries.<kód>`). Vzniká v `uloziste.py` (`build_files`) ze stejného exportu jako katalog.

### Katalog `katalog.<otisk>.json`

Společné definice pro celé vydání. Obsahuje všechna metadata úplného exportu kromě samotných hodnot.

| Klíč | Obsah |
|---|---|
| `countries` | Seznam 156 států: kód, český název, měna, členství v EU, zdroj salda (`balanceSource`), u některých profil zdroje (`profile`: `oecd`, `gfs`, `weo`) a rozsah vlády (`scope`). |
| `years`, `defaultYear` | Dostupné roky (2015 až 2026) a výchozí rok přehledu (2024), tedy poslední rok s úplným členěním. Rozpočtová kniha se bez zadaného roku otevírá na nejnovějším roce se souhrny příjmů a výdajů státu. |
| `units`, `observationFields` | Jednotky rozpočtových částek `MIO_EUR` a `MIO_NAC` a pořadí polí v buňce rozpočtu. |
| `sections` | Stromy rozpočtových položek (příjmy, výdaje, daně, účel výdajů, dávky): kód, český název, nadřazená položka a základ procent. |
| `sources` | 26 rozpočtových sad: vydavatel, odkaz na data a metodiku, přesný dotaz a počty států s vykázaným celkem. Doplňkové sady pro Rozpočtovou knihu (viz [níže](#doplňkové-sady-pro-rozpočtovou-knihu)) mají navíc `shortName`, `name`, `note` (rozsah a výhrady), `table` (tabulka Eurostatu) a `items` (český název každého kódu). |
| `sourceProfiles` | Která tabulka OECD, MMF GFS nebo WEO slouží pro příjmy, výdaje, saldo, daně a účel. |
| `exchangeRates` | Kurzová tabulka Eurostatu použitá pro převod do eur. |
| `populationCoverage` | Za každý rok počet obyvatel světa, sledovaných zemí a zemí s úplnými fiskálními souhrny. |
| `indicators.items` | 122 ukazatelů: kód, český název, jednotka, téma, definice, zdrojový kód a dostupné roky. Dále `decimals` (počet zobrazených desetinných míst, záporné číslo zaokrouhlí na desítky či stovky; CSV má plnou přesnost) a u řad, kde mají stejný příznak všechny hodnoty, `commonFlags` a `flagNote` (například modelový odhad MOP). Web takový příznak vysvětlí jednou u ukazatele, ne u každého státu. U jednotek, kterým laik nemusí rozumět (indexy, parita kupní síly, úroky v % příjmů), také `unitNote` s vysvětlením jednotky ze `UNIT_NOTES` v `ukazatele_katalog.py`. |
| `generated` | Datum sestavení vydání v pražském čase. Mění se jen tehdy, když se data změnila. Stránky ho ukazují u zdrojů jako „Data sestavena“. |
| `indicators.sources` | Zdroje ukazatelů: vydavatel, sada, odkaz, dotaz, datum vydání. |
| `indicators.topics` | Deset témat a jejich české názvy. |
| `indicators.weo` | Fiskální období, rozsah vlády a poslední historický rok řad MMF WEO po státech. U nových řad WEO jen tam, kde se období liší od kalendářního roku, nebo jde o veřejné finance. |

### Listy států `staty/<kód>/<téma>.<otisk>.json`

Jeden soubor pro každou dvojici stát × téma, celkem 1 706 souborů. Kód státu je dvoupísmenný, u Řecka `EL` podle Eurostatu. Stát má soubor jen pro témata, ke kterým existují data, proto mají některé složky méně než jedenáct souborů.

```json
{"country": "CZ", "topic": "zdravi",
 "years": {"2023": {"doziti": [79.83], "ockovani": [90.0]}}}
```

Témata a jejich ukazatele:

| Téma (soubor) | Ukazatele | Počet |
|---|---|---|
| `dluh` – Dluh a veřejné finance | dluh, saldo, příjmy a výdaje v % HDP, úroky placené státem v % příjmů; z MMF WEO pro všechny státy primární saldo a čistý dluh v % HDP a strukturální saldo v % potenciálního HDP; daňová kvóta v % HDP dopočtená z daní a příjmů Eurostatu nebo OECD pro 40 států (EU, Island, Norsko, Švýcarsko a 10 zemí OECD) | 9 |
| `ekonomika` – Ekonomika | HDP na obyvatele v mezinárodních $ (jednotka `mezinárodní $`), HDP v mld. USD, růst HDP v %, inflace v %, investice, vývoz, dovoz a zpracovatelský průmysl v % HDP; z MMF WEO HDP na obyvatele v USD, saldo běžného účtu a hrubé národní úspory v % HDP | 11 |
| `demografie` – Demografie | počet obyvatel v mil., růst v %, podíly věkových skupin v % obyvatel, senioři na 100 osob 15–64 let, plodnost v dětech na ženu, městské obyvatelstvo v %, hustota v os./km²; z OSN WPP medián věku a průměrný věk matky při porodu v letech, hrubá míra porodnosti a úmrtnosti, přirozený přírůstek a čistá migrace na 1 000 obyvatel | 15 |
| `zdravi` – Zdraví | naděje dožití celkem, žen a mužů v letech, úmrtnost do 5 let a kojenecká na 1 000 narozených, výdaje na zdraví v % HDP, přímé platby domácností v % výdajů na zdraví, očkování v % dětí; z OSN WPP naděje dožití v 65 letech | 9 |
| `podminky` – Životní podmínky | elektřina, pitná voda a internet v % obyvatel | 3 |
| `prace` – Trh práce | míra nezaměstnanosti v % pracovní síly (WDI, do 24. 12. 2026 v tématu `ekonomika`, starší odkazy se přesměrují), zaměstnanost od 15 let celkem, žen a mužů, zaměstnanost, nezaměstnanost a NEET mladých 15–24 let, míra ekonomické aktivity od 15 let celkem a žen, neformální zaměstnanost, ženy v řídicích pozicích a podíl práce na HDP, vše v %; skutečně odpracované hodiny v h/týden | 13 |
| `vzdelavani` – Vzdělávání a výzkum | veřejné výdaje na vzdělávání a výdaje na výzkum a vývoj v % HDP, hrubá míra zápisu do sekundárního a terciárního vzdělávání a dokončení primárního vzdělávání v % věkové skupiny, gramotnost v % osob 15+ (WDI); očekávaná délka vzdělávání a průměrná délka vzdělání dospělých v letech (UNDP) | 8 |
| `prostredi` – Energie a životní prostředí | emise CO₂ v t CO₂ na obyvatele, obnovitelné zdroje v % konečné spotřeby energie, lesy v % rozlohy souše, expozice PM2,5 v µg/m³ (WDI) | 4 |
| `spolecnost` – Společnost a rozvoj | index lidského rozvoje, index upravený o nerovnosti a index genderové nerovnosti, jednotka `index 0–1` (UNDP); Giniho koeficient, jednotka `index 0–100`, extrémní chudoba v % obyvatel, úmyslné vraždy na 100 000 obyvatel, ženy v % křesel parlamentu, vojenské výdaje v % HDP (WDI) | 8 |
| `vek` – Věková pyramida | počet mužů a žen v 21 pětiletých skupinách od 0–4 do 100+ let, v osobách | 42 |
| `rozpocet` – Rozpočet | původní rozpočtové položky podle zdrojové sady (viz níže) | – |

**Buňka ukazatele** je pole `[hodnota]` nebo `[hodnota, příznak]`. Hodnota je v jednotce z katalogu. Příznak značí kvalitu, například `e` je odhad. Chybějící pozorování v souboru není, číselná nula je vykázaná hodnota.

**List rozpočtu** má pod rokem další úroveň podle zdrojové sady a v ní kódy položek:

```json
{"country": "CZ", "topic": "rozpocet",
 "years": {"2023": {"gov_10a_main": {"B9": [-11782.0, -282814.0]}}}}
```

Buňka rozpočtu má pole v pořadí `observationFields`: částka v milionech EUR, částka v milionech národní měny a případné příznaky obou částek. Pro státy mimo Eurostat jsou místo `gov_10a_*` klíče `DF_TABLE*` (OECD), `GFS_*` nebo `WEO` (MMF) a `statcan_10100005` (Kanada).

#### Doplňkové sady pro Rozpočtovou knihu

Sady z modulu [podrobnosti.py](podrobnosti.py) nejsou ve stromech `sections`, kniha je čte přímo z listu `rozpocet` (nebo z `srovnani/rozpocty/<rok>`) jako `years[rok][sada][kód]`, v úplném exportu `data[rok][stát][sada][kód]`. Buňka má stejný tvar jako ostatní rozpočtové sady (miliony EUR, miliony národní měny, příznaky). Kód skládá souřadnice tabulky tečkou. České názvy kódů jsou v katalogu v `sources[sada].items`, výhrady v `sources[sada].note`.

| Sada (klíč) | Tabulka Eurostatu | Kódy | Státy a roky |
|---|---|---|---|
| `gov_10a_main_sub` | `gov_10a_main`, sektory S1311 až S1314 | `<úroveň>.<položka>`: úroveň `S1311` ústřední vláda, `S1312` spolkové země, `S1313` místní vláda, `S1314` fondy sociálního zabezpečení; položky `TR`, `D2REC`, `D5REC`, `D61REC`, `D7REC`, `D73REC`, `TE`, `D1PAY`, `D62PAY`, `P51G`, `D41PAY`, `D7PAY`, `D73PAY`, `B9`. Příklad `data["2025"]["CZ"]["gov_10a_main_sub"]["S1313.B9"]`. | EU27, Island, Norsko, Švýcarsko od 2015. Úroveň, kterou stát nemá (S1312 mají jen Belgie, Německo, Rakousko, Španělsko a Švýcarsko; S1314 nemají Malta a Norsko), v datech chybí celá. |
| `gov_10dd_edpt1` (rozšířená sada salda EDP) | `gov_10dd_edpt1`, S13 | Vedle `B9` také konsolidovaný hrubý dluh v nominální hodnotě ke konci roku: `GD` celkem, `GD_F2` oběživo a vklady, `GD_F3` dluhové cenné papíry (`GD_F31` krátkodobé, `GD_F32` dlouhodobé), `GD_F4` úvěry (`GD_F41`, `GD_F42`). Import kontroluje `GD = F2 + F3 + F4` a obě podskupiny. | EU27 od 2015 |
| `gov_10dd_ggd` | `gov_10dd_ggd`, S13, `GD`, všechny splatnosti | Držitelé dluhu podle sektoru `sector2`: `S1_S2` celkem, `S1` tuzemsko, `S12` finanční instituce (`S121` centrální banka, `S122_S123` banky, `S124-S129` ostatní finanční instituce), `S11_S14_S15` podniky a domácnosti (`S11`, `S14_S15`), `S2` zahraničí. Kontrolují se čtyři součty, chybějící část kontrolu přeskočí. | EU27 a Norsko; všichni od 2022, 2020 jen 18 a 2015–2019 jen 7 států |
| `gov_10a_ggfa` | `gov_10a_ggfa`, S13, konsolidovaně, stavy (`STK`) | `BF90` čisté finanční jmění, `ASS.<nástroj>` finanční aktiva a `LIAB.<nástroj>` závazky pro `F` celkem a `F1` až `F8`. Kontroly `ASS.F` a `LIAB.F` jako součty nástrojů (nevykázaný nástroj s příznakem `m` = 0) a `BF90 = ASS.F − LIAB.F`. | EU27 a Norsko od 2015 |
| `gov_10a_main` (doplňkové kódy) | `gov_10a_main`, S13 | Toky s rozpočtem EU (protistrana S212, instituce EU): `D3REC_S212` dotace, `D7REC_S212` běžné transfery (z toho `D74REC_S212` mezinárodní spolupráce), `D9REC_S212` kapitálové transfery od EU; `D74PAY_S212` a `D9PAY_S212` platby EU. Odvod vlastních zdrojů `D76PAY` je ve stromu výdajů. Názvy v `sources.gov_10a_main.items`. Zachycují jen toky přes vládní instituce v okamžiku vzniku nároku, proto se liší od čisté pozice podle Ministerstva financí nebo Evropské komise (cla a přímé platby příjemcům mimo vládu tu nejsou). | EU27 od 2015 (mimo EU většinou `m`) |
| `gov_cl_guar` | `gov_cl_guar`, S13 a S1311 až S1313 | Stav záruk: `FGT` celkem, `FGO_T` jednorázové, `FGO_PC` z toho za veřejné podniky, `FGST` standardizované; `S1311.FGT`, `S1312.FGT`, `S1313.FGT` podle úrovně. Kontrola `FGT = FGO_T + FGST`. Eurostat sadu vydává jen v národní měně; eura import přepočte kurzem ke konci roku, který Eurostat použil u dluhu `GD` (poměr EUR a národní měny v `gov_10dd_edpt1`). | EU27, 2015–2024 (rok 2025 vyjde později) |

Každá úroveň je konsolidovaná jen uvnitř sebe. Součet úrovní proto není roven celku S13 ze `gov_10a_main`: převody mezi úrovněmi (běžné `D73REC`/`D73PAY`, kapitálové transfery) se v celku vyruší. U Česka 2024 dostaly kraje a obce od jiných úrovní 785,7 mld. Kč, tj. 76 % svých příjmů. Import u každé úrovně kontroluje, že `B9 = TR − TE`.

Kontrolní čísla Česka (mld. Kč): dluh 2025 `GD` 3 787,3, z toho `GD_F3` 3 432,4 (`GD_F31` 163,4), `GD_F4` 320,8, `GD_F2` 34,0. Držitelé dluhu 2024 (celkem 3 488,5): banky 1 605,3, ostatní finanční instituce 779,2, zahraničí 869,2, domácnosti 130,9, podniky 103,9, ČNB 0. Finanční aktiva 2024 2 629,2, závazky 3 954,8, čisté finanční jmění −1 325,7. Záruky 2024 29,3 (ústřední vláda 28,4, obce 1,0).

Česko, toky s EU (mld. Kč): 2025 kapitálové transfery od EU 76,9, mezinárodní spolupráce od EU 28,2, odvod vlastních zdrojů 59,2, platby EU 1,5; 2024 60,3, 18,8, 51,5 a 5,9.

**Sociální dávky podle účelu za nejnovější rok.** `gov_10a_main` obsahuje jen tři řádky dávek podle účelu (`D62PAY_GF1002` stáří, `D62PAY_GF1003` pozůstalí, `D62PAY_GF1005` nezaměstnanost; Česko 2025: 603,6, 43,0 a 14,9 mld. Kč), ostatních sedm v této tabulce není vůbec. Import je proto úmyslně zahazuje a rozpad `D62PAY_GF…` bere jen z úplné tabulky COFOG, kde řádky dávají součet D62. COFOG za rok 2025 Eurostat k 16. 12. 2026 ještě nezveřejnil (časový rozměr je prázdný), rozpad se objeví sám s jeho vydáním.

Součty kontroluje import stejně jako u ostatních sad (`check_sum`). Protože některé státy vykazují finanční účty a dluh zaokrouhlené na celé miliony, je tolerance u těchto sad 0,51 mil. EUR na každou sčítanou položku.

### Srovnání `srovnani/<ukazatel>.<otisk>.json`

Jeden soubor na ukazatel s hodnotami všech států, celkem 122 souborů. Buňka má stejný tvar jako v listu státu a obsahuje totožné pozorování.

```json
{"indicator": "doziti",
 "years": {"2023": {"CZ": [79.83], "AL": [79.6]}}}
```

Z těchto souborů čtou žebříčky, mapy, histogramy, bodové grafy a časové řady.

### Rozpočty za rok `srovnani/rozpocty/<rok>.<otisk>.json`

Úplný rozpočtový průřez všech států za jeden rok, 12 souborů pro roky 2015 až 2026. Tvar je `{"year": …, "countries": {<kód>: {<sada>: {<položka>: buňka}}}}`. Slouží pro srovnání států a rozpočtové tabulky.

### Úplný export `docs/statistiky/finance/finance-eu.json`

Jeden soubor o velikosti přibližně 6,7 MB se všemi daty a metadaty. Vedle katalogových klíčů obsahuje:

- `data[rok][stát][sada][kód]`: rozpočtové částky. Například české příjmy z DPH za rok 2025 jsou v `data["2025"]["CZ"]["gov_10a_taxag"]["D211"]`.
- `indicatorData[rok][stát][ukazatel]`: hodnoty 122 ukazatelů.

Stránky čtou malé listy z `data/v1/`. Úplný export slouží ke stažení na stránce Veřejné finance, pro přenosný prohlížeč a jako vstup pro `uloziste.py`.

### Ostatní soubory

| Soubor | Obsah |
|---|---|
| `docs/statistiky/finance/overeni.sha256` | Měsíc ověření a SHA-256 souboru `finance-eu.json`. |
| `docs/statistiky/finance/mapa.json` | Obrysy států pro mapy, připravené skriptem [mapa/priprav_mapu.py](mapa/priprav_mapu.py) z [Natural Earth 5.1.1](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1/geojson). |
| `docs/statistiky/data/.gitattributes`, `finance/.gitattributes` | Konce řádků LF, aby otisky souborů vycházely stejně na každém systému. |

## Kód

Směr ukazatelů („vyšší hodnota je obvykle lepší / horší“) a referenční hranice a cíle (Maastricht 60 % a −3 % HDP, inflační cíl 2 %, NATO 2 % HDP, cíle OSN, WHO) nejsou v datech. Jsou jen na webu v jediném souboru `docs/statistiky/finance/hranice.js` (`StatHranice`), ze kterého čte mapa (střed divergentní stupnice), časové řady a žebříček (čárkovaná čára), popis jednotky ve srovnání a graf Vzdálenost od cíle.

### Import (`statistiky/`)

| Soubor | Úloha |
|---|---|
| `import_finance.py` | Hlavní skript. Spustí všechny importy, sestaví `finance-eu.json` a zavolá `uloziste.py`. Přepínače `--save-cache` a `--read-cache` uloží nebo použijí stažené odpovědi bez sítě. |
| `eurostat.py` | Rozpočtové sady Eurostatu a EDP. |
| `polozky.py` | Stromy rozpočtových položek a jejich české názvy. |
| `mezinarodni.py` | OECD, převod měn kurzy Eurostatu. |
| `mmf.py` | MMF GFS (operace, COFOG, hotovostní bilance Číny). |
| `weo.py` | Historické souhrny MMF WEO. |
| `kanada.py` | Statistics Canada, účel výdajů. |
| `svet.py` | Seznam 156 sledovaných států a převod kódů. |
| `pokryti.py` | Populační pokrytí. |
| `ukazatele_katalog.py` | Definice 122 ukazatelů: názvy, jednotky, témata, zdrojové kódy. |
| `ukazatele.py` | Načtení řad ukazatelů a výpočet odvozených (úroky v % příjmů, daňová kvóta). |
| `ukazatele_presnost.py` | Zobrazená přesnost (`decimals`) a příznaky společné celé řadě (`commonFlags`, `flagNote`). |
| `cekajici.py` | Čekající ukazatele Eurostatu: čistý výdělek (`earn_nt_net`), meziroční změna cen bydlení (`prc_hpi_a`) a náhradový poměr důchodů (`ilc_pnp3`). Do katalogu se zapnou samy, až je denní import stáhne a ověří. Viz [Čekající ukazatele](#čekající-ukazatele). |
| `zivotni_podminky.py` | Životní podmínky (WDI) a trh práce (ILOSTAT). U každé tabulky ILOSTAT určuje `ILO_OPTIONS` přijaté typy zdrojů, jednotku a poznámky. |
| `weo_makro.py` | Další historické řady MMF WEO pro všech 156 států: běžný účet, úspory, HDP na obyvatele v USD, primární a strukturální saldo, čistý dluh. |
| `wpp.py` | Věkové pyramidy a demografické ukazatele OSN WPP (tabulka `Demographic_Indicators`). |
| `ukazatele_svet.py` | Definice ukazatelů Světové banky a OSN přidaných 8. 12. 2026: tři nová témata a řádky do Demografie a Zdraví. `ukazatele_katalog.py` je na konci připojí. |
| `svetova_banka.py` | Řady WDI pro nová témata z exportů CSV, kontrola názvu řady a rozsahu hodnot. |
| `undp.py` | Index lidského rozvoje a další indexy UNDP ze Zprávy o lidském rozvoji. |
| `uloziste.py` | Rozdělení exportu na listy, otisky, výměna vydání a ověření. |

### Stránky (`docs/statistiky/`)

| Stránka | Soubory | Co čte |
|---|---|---|
| Přehled `/statistiky/` | `index.html`, `prehled.css`, `dluh.js`, `uvod.js`, `finance/hledani.js` | Živou řadu českého dluhu přímo z API Eurostatu, při výpadku uložený graf. Výběr „Začít u státu“ čte `index.json` a seznam států. Pro hledání ukazatele a státu katalog, a to až při prvním použití pole. |
| O datech `/statistiky/o-datech/` | `o-datech/index.html`, `o-datech.js`, `o-datech.css` | `index.json` a katalog: počty států a ukazatelů, počet sad a poslední datum vydání (`updated`) po vydavatelích. |
| Karty států `/statistiky/staty/` | `staty/index.html`, `karty.js`, `karty.css`, `finance/kde-jsem.js` | `index.json`, katalog a listy vybraných států. |
| Veřejné finance `/statistiky/finance/` | `finance/index.html` a moduly `finance.js`, `grafy.js`, `grafy-zaklad.js`, `grafy-moduly.js`, `tabulky.js`, `pohledy.js`, `pojmy.js`, `pyramida.js`, `ukazatele.js`, `uloziste.js`, `hledani.js`, `kde-jsem.js`, `pristupnost.js` (s `pristupnost.css`); typy grafů v `finance/grafy/` | Katalog, srovnávací soubory, rozpočty za rok a listy států. `uloziste.js` načítá soubory podle indexu. |

**Anglická verze** `/en/statistiky/` má vlastní jen čtyři HTML stránky v `docs/en/statistiky/`. Skripty, styly a data čte z `docs/statistiky/`, datové soubory proto zůstávají jen české. Texty skriptů vybírá `finance/jazyk.js` (`StatJazyk.L`), názvy a popisy z katalogu a seznamu států překládá po načtení `finance/preklad-dat-en.js` (klíčem je český text, u států kód) a slovník pojmů je v `finance/pojmy-en.js`. Nový nebo změněný text v importu potřebuje překlad v `preklad-dat-en.js`, jinak zůstane na anglické stránce česky.

Skripty a styly grafů ve složce `finance/grafy/` se nestahují se stránkou. Jejich seznam je v `finance/index.html` (JSON s `id="grafy-moduly"`): u každého modulu skripty, styly a typy grafů s druhem `rok` (Jeden rok), `rada` (Vývoj v čase) nebo `mapa` (rodina map). Moduly mapy tvoří jeden celek, protože se navzájem rozšiřují. `grafy-moduly.js` stáhne modul až pro graf, který se má zobrazit. Ostatní moduly téhož zobrazení stáhne na pozadí, aby nabídka „Další grafy“ byla úplná. Kniha a tabulky nestáhnou žádný. Nový typ grafu se přidává do tohoto seznamu, ne jako `<script>`. Test ve `finance-tabulky.test.cjs` hlídá, že seznam odpovídá přihlášeným typům. Přenosná verze (`import_finance.py --portable`) vloží všechny moduly přímo do stránky.

Společnou navigaci všech tří stránek obsluhuje `finance/navigace.js` (s `navigace.css`): naposledy zvolený stát v prohlížeči (`localStorage`, klíč `stat-posledni`; stát v adrese má vždy přednost, při první návštěvě platí Česko), tlačítko Kopírovat odkaz a upozornění na neplatný odkaz. Neznámý stát, téma, ukazatel nebo pohled v adrese se nahradí výchozím a adresa se opraví bez nového kroku v historii. Obrázek pro náhled při sdílení odkazu (`og:image`) je `nahled.jpg`.

## Zdroje dat

Import čte 39 datových sad nebo tabulek od sedmi vydavatelů (pod OSN patří WPP i Program OSN pro rozvoj, UNDP). Data jsou od roku 2015.

### Rozpočty a veřejné finance (26 sad)

| Vydavatel | Sada | Obsah | Státy |
|---|---|---|---|
| Eurostat | [gov_10a_main](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Hlavní účty vládních institucí: příjmy, výdaje, saldo | EU27, Island, Norsko, Švýcarsko |
| Eurostat | [gov_10a_taxag](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_taxag/default/table?lang=en) | Daně a sociální příspěvky | totéž |
| Eurostat | [gov_10a_exp](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en) | Výdaje podle účelu (COFOG); druhým dotazem také sociální dávky D62 podle účelu, uložené v `gov_10a_main` jako řádky `D62PAY_GF…` se skupinou `ucel` | totéž |
| Eurostat | [gov_10dd_edpt1](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en) | Deficit a dluh v oznámení EDP: saldo B9 a dluh GD podle nástrojů | EU27 |
| Eurostat | [gov_10a_main](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en), sektory S1311 až S1314 (`gov_10a_main_sub`) | Vládní úrovně: hlavní položky příjmů a výdajů a saldo ústřední, regionální a místní vlády a fondů sociálního zabezpečení | EU27, Island, Norsko, Švýcarsko |
| Eurostat | [gov_10dd_ggd](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_ggd/default/table?lang=en) | Kdo drží vládní dluh (sektor držitele) | EU27, Norsko |
| Eurostat | [gov_10a_ggfa](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_ggfa/default/table?lang=en) | Finanční aktiva, závazky a čisté finanční jmění vládních institucí | EU27, Norsko |
| Eurostat | [gov_cl_guar](https://ec.europa.eu/eurostat/databrowser/view/gov_cl_guar/default/table?lang=en) | Záruky vládních institucí | EU27 |
| Eurostat | [spr_exp_fdi, fex, ffa, fho, fol, fsi, fsu, fun](https://ec.europa.eu/eurostat/web/social-protection/information-data) | ESSPROS, dávky v osmi oblastech (8 sad) | EU27, Island, Norsko, Švýcarsko |
| OECD | [DF_TABLE12_REV, _EXP, _BAL](https://www.oecd.org/en/data/datasets/government-finances-and-public-sector-debt.html) | Příjmy, výdaje, saldo (3 sady) | Austrálie, Chile, Izrael, Japonsko, Jižní Korea, Kanada, Kolumbie, Kostarika, Mexiko, Nový Zéland, Spojené království, USA |
| OECD | DF_TABLE10 | Daně | totéž |
| OECD | DF_TABLE11 (transakce D62) | Sociální dávky podle účelu, uložené v `DF_TABLE12_EXP` jako řádky `D62PAY_GF…` | Spojené království, Japonsko, Izrael, Kolumbie, Kostarika, Austrálie (jen úplné roky) |
| OECD | DF_TABLE11 | Výdaje podle účelu (COFOG) | totéž |
| MMF | [GFS_SOO](https://data.imf.org/en/datasets/IMF.STA:GFS_SOO) | Vládní operace: příjmy, výdaje, saldo | Albánie, Čína, Filipíny, Indonésie, JAR, Saúdská Arábie, SAE, Thajsko, Turecko, Uzbekistán |
| MMF | [GFS_COFOG](https://data.imf.org/en/datasets/IMF.STA:GFS_COFOG) | Výdaje podle účelu | totéž |
| MMF | [GFS_SSUC](https://data.imf.org/en/datasets/IMF.STA:GFS_SSUC) | Hotovostní bilance | Čína |
| MMF | [WEO](https://data.imf.org/en/datasets/IMF.RES:WEO) | Historické souhrny: příjmy, výdaje, saldo, HDP za fiskální rok; také dluh, saldo, příjmy a výdaje v % HDP pro téma Dluh | Indie, Malajsie, Pákistán, Vietnam a nově pokryté země |
| MMF | [WEO](https://data.imf.org/en/datasets/IMF.RES:WEO), řady `GGXONLB_NGDP`, `GGXWDN_NGDP`, `GGSB_NPGDP`, `NGDPDPC`, `BCA_NGDPD`, `NGSD_NGDP` | Primární saldo, čistý dluh, strukturální saldo, HDP na obyvatele v USD, běžný účet, národní úspory. Jen historické roky do `LATEST_ACTUAL_ANNUAL_DATA`, prognózy se nepřebírají. U neznámého fiskálního roku `FY rrrr/rr` se bere jen první kalendářní rok. | všech 156 států, podle dostupnosti 76 až 153 |
| Statistics Canada | [10-10-0005-01](https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1010000501) | Výdaje podle účelu v Kanadě | Kanada |

### Ostatní zdroje (13 sad)

| Vydavatel | Sada | Obsah |
|---|---|---|
| Eurostat | [ert_bil_eur_a](https://ec.europa.eu/eurostat/databrowser/view/ert_bil_eur_a/default/table?lang=en) | Roční kurzy pro převod národních měn na eura |
| Světová banka | [World Development Indicators](https://data.worldbank.org/) | 44 řad: ekonomika, demografie, zdraví, životní podmínky, populace pro pokrytí (například [SP.POP.TOTL](https://data.worldbank.org/indicator/SP.POP.TOTL)); od 8. 12. 2026 také vzdělávání (`SE.XPD.TOTL.GD.ZS`, `SE.SEC.ENRR`, `SE.TER.ENRR`, `SE.PRM.CMPT.ZS`, `SE.ADT.LITR.ZS`, `GB.XPD.RSDV.GD.ZS`), prostředí (`EN.GHG.CO2.PC.CE.AR5`, `EG.FEC.RNEW.ZS`, `AG.LND.FRST.ZS`, `EN.ATM.PM25.MC.M3`) a společnost (`SI.POV.GINI`, `SI.POV.DDAY`, `VC.IHR.PSRC.P5`, `SG.GEN.PARL.ZS`, `MS.MIL.XPND.GD.ZS`) |
| ILOSTAT (Mezinárodní organizace práce) | [EMP_DWAP_SEX_AGE_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=EMP_DWAP_SEX_AGE_RT_A) | Míra zaměstnanosti podle pohlaví a věku |
| ILOSTAT | [SDG_0852_SEX_AGE_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=SDG_0852_SEX_AGE_RT_A) | Nezaměstnanost mladých 15–24 let |
| ILOSTAT | [SDG_0861_SEX_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=SDG_0861_SEX_RT_A) | Mladí mimo práci a vzdělávání (NEET) |
| ILOSTAT | [EAP_DWAP_SEX_AGE_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=EAP_DWAP_SEX_AGE_RT_A) | Míra ekonomické aktivity od 15 let, celkem a ženy (šetření pracovních sil, zlom v řadě označen `b`) |
| ILOSTAT | [SDG_0831_SEX_ECO_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=SDG_0831_SEX_ECO_RT_A) | Neformální zaměstnanost (šetření pracovních sil, u části států šetření příjmů domácností, například EU-SILC) |
| ILOSTAT | [HOW_TEMP_SEX_NB](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=HOW_TEMP_SEX_NB_A) | Skutečně odpracované hodiny týdně na zaměstnanou osobu v hlavním zaměstnání |
| ILOSTAT | [SDG_T552_NOC_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=SDG_T552_NOC_RT_A) | Podíl žen v řídicích pozicích |
| ILOSTAT | [SDG_1041_NOC_RT](https://rshiny.ilo.org/dataexplorer4/?lang=en&id=SDG_1041_NOC_RT_A) | Podíl práce na HDP, modelový odhad MOP (všechny hodnoty `e`, extrapolace se stavem `M` se nepřebírají) |
| OSN | [World Population Prospects 2024](https://population.un.org/wpp/) | Počet mužů a žen v pětiletých věkových skupinách |
| OSN | [World Population Prospects 2024](https://population.un.org/wpp/), tabulka `Demographic_Indicators` | Medián věku, porodnost, úmrtnost, přirozený přírůstek, čistá migrace, průměrný věk matky, naděje dožití v 65 letech; historické odhady do roku 2023 |
| OSN (UNDP) | [Zpráva o lidském rozvoji](https://hdr.undp.org/data-center/documentation-and-downloads), soubor `HDR*_Composite_indices_complete_time_series.csv` | Index lidského rozvoje, index upravený o nerovnosti, index genderové nerovnosti, očekávaná a průměrná délka vzdělávání |

Dluh, saldo, příjmy a výdaje v % HDP u členů EU pocházejí z Eurostatu (EDP a národní účty), u ostatních států z MMF WEO. Úroky v % příjmů se počítají jako \(\frac{\text{úroky}}{\text{celkové příjmy}} \cdot 100\ \%\) ze dvou položek ve stejné národní měně. Daňová kvóta se počítá jako \(\frac{\text{daně a sociální příspěvky}}{\text{celkové příjmy}} \cdot \text{příjmy v \% HDP}\). Čitatel i jmenovatel jsou z rozpočtových tabulek Eurostatu (`gov_10a_taxag`, `gov_10a_main`) nebo OECD (`DF_TABLE10`, `DF_TABLE12_REV`), příjmy v % HDP z Eurostatu, mimo EU z MMF WEO. Žádná nová sada se kvůli ní nestahuje.

Mimo denní import čte přehled `/statistiky/` při otevření živou řadu dluhu Česka z [API Eurostatu](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en) a mapy používají obrysy z Natural Earth.

### Čekající ukazatele

Tyto ukazatele jsou připravené v [cekajici.py](cekajici.py), ale v datech zatím nejsou. Při přípravě 15. 12. 2026 nebyl Eurostat z pracovního prostředí dostupný. Denní import je zkusí stáhnout. Ukazatel se objeví v katalogu, srovnáních i na kartách států sám, jakmile sada projde kontrolou dimenzí a rozsahu hodnot a obsahuje data aspoň za deset států. Do té doby import jen vypíše varování a ostatní data zveřejní beze změny.

| Ukazatel | Téma | Sada Eurostatu | Výběr | Jednotka |
|---|---|---|---|---|
| `mzda-cista` Roční čistá mzda při průměrném výdělku | `ekonomika` | [earn_nt_net](https://ec.europa.eu/eurostat/databrowser/view/earn_nt_net/default/table?lang=en) | `currency=EUR`, `estruct=NET`, `ecase=P1_NCH_AW100` (svobodný bez dětí, 100 % průměrné mzdy) | EUR/rok |
| `ceny-bydleni` Meziroční změna cen bydlení | `ekonomika` | [prc_hpi_a](https://ec.europa.eu/eurostat/databrowser/view/prc_hpi_a/default/table?lang=en) | `purchase=TOTAL`, `unit=RCH_A_AVG` | % |
| `nahradovy-pomer` Důchod v poměru k výdělku | `prace` | [ilc_pnp3](https://ec.europa.eu/eurostat/databrowser/view/ilc_pnp3/default/table?lang=en) | `sex=T`, poměr převeden na procenta | % výdělku |

Kódy výběru nebyly ověřeny na živém rozhraní. Když Eurostat vrátí jiné dimenze, varování v protokolu úlohy je vypíše a stačí upravit výběr v `PENDING`. Mimo Evropu tyto sady data nemají. Pro ostatní státy by bylo potřeba doplnit OECD (Average annual wages, Analytical house prices, Pensions at a Glance).
