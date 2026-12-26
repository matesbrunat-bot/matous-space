Před prací přečti [CLAUDE.md](CLAUDE.md) v této složce. Jeho aktuální znění má při rozdílech přednost. Změny pravidel zapisuj nejprve tam a pak je přenes do `AGENTS.md`.

# Standardy Statistik

Platí pro import dat v této složce a pro stránky v `docs/statistiky`. Společná pravidla projektu jsou v kořenovém `CLAUDE.md` pracovního prostoru.

Kromě kořenového CLAUDE.md platí:

- **Jen prohlížeč statistik.** Žádné příběhy, zajímavosti, prohlídky ani jiné články.
- **Červená znamená víc, modrá méně.** Platí pro vyšší a nižší hodnotu i růst a pokles ve všech grafech, mapách a legendách. Příjmy (modře) a výdaje (červeně) v rozpočtu jsou druhy položek, ne stupnice.
- **Změna nastavení nesmí posunout stránku.** Každé překreslení obal do `StatNavigace.drzPosun` (`navigace.js`).
- **Každý nový text píš česky i anglicky.** Anglická verze je v `docs/en/statistiky` nad stejnými skripty, styly a daty:
  - text ve skriptu: `StatJazyk.L('český', 'English')` z `finance/jazyk.js` (počty `mnozne`, čísla a data `locale`, procenta `procento`),
  - text z importu (název, definice, jednotka, stát): překlad do `finance/preklad-dat-en.js`; podle jednotky se kód rozhoduje přes `jednotkaCs(row)`,
  - pojem ve slovníku: `finance/pojmy.js` a `finance/pojmy-en.js`,
  - HTML: každou změnu udělej v české i anglické stránce, `id`, `data-*` a skripty musí být shodné; text v CSS `content:` má variantu `:lang(en)`.
  Shodu a zbylou češtinu hlídá `test/jazyk.test.cjs`.

Před prací se seznam s existujícími podklady:

- Uložení dat, soubory, tok dat a zdroje: [STRUKTURA_DAT.md](STRUKTURA_DAT.md). Přečti před každou změnou dat, importu nebo stránek statistik a po změně struktury nebo zdrojů ho aktualizuj.
- Metodika jednotlivých zdrojů a výpočtů: [README.md](README.md).
- Denní obnovu dat spouští úloha [eurostat.yml](../.github/workflows/eurostat.yml) v 11.37 pražského času a commituje do `main`. Proto před prací spusť `git pull`.
- Jeden selhaný zdroj nesmí zastavit denní obnovu. Nový zdroj nebo řadu napoj přes zálohu v [zaloha.py](zaloha.py) (převzetí z předchozího `finance-eu.json`, `RangeCheck` pro věrohodný rozsah), viz [Výpadek zdroje](STRUKTURA_DAT.md#výpadek-zdroje).
- Testy: [test](../test/) (`test_svetove_zdroje.py`, `test_wdi_osn.py`, `test_uloziste.py`, `test_zaloha.py` pro zálohu zdrojů při výpadku, `finance-tabulky.test.cjs`, `navigace.test.cjs`, `jazyk.test.cjs` pro obě jazykové verze, `browser.test.cjs`).

## Zdroje dat

Import čte 42 sad a tabulek od sedmi vydavatelů, data od roku 2015. Úplný seznam s odkazy je v [struktuře dat](STRUKTURA_DAT.md#zdroje-dat).

- **Eurostat:** rozpočty EU27, Islandu, Norska a Švýcarska (`gov_10a_main`, `gov_10a_taxag`, `gov_10a_exp`), deficit a dluh EDP včetně nástrojů dluhu (`gov_10dd_edpt1`), pro Rozpočtovou knihu vládní úrovně (`gov_10a_main` S1311 až S1314), držitelé dluhu (`gov_10dd_ggd`), finanční aktiva (`gov_10a_ggfa`) a záruky (`gov_cl_guar`) podle [podrobnosti.py](podrobnosti.py), osm sad dávek ESSPROS (`spr_exp_*`) a kurzy měn (`ert_bil_eur_a`). Dále čistá mzda (`earn_nt_net`), změna cen bydlení (`prc_hpi_a`) a důchod v poměru k výdělku (`ilc_pnp3`).
- **OECD:** pět tabulek veřejných financí pro 12 zemí mimo EU (`DF_TABLE10`, `DF_TABLE11`, `DF_TABLE12_REV`, `_EXP`, `_BAL`).
- **MMF:** GFS pro 10 zemí (`GFS_SOO`, `GFS_COFOG`, `GFS_SSUC` pro Čínu) a historické souhrny WEO pro ostatní státy; z WEO také běžný účet, úspory, HDP na obyvatele v USD, primární a strukturální saldo a čistý dluh pro všechny státy.
- **Statistics Canada:** výdaje podle účelu v Kanadě (tabulka 10-10-0005-01).
- **Světová banka:** 44 řad World Development Indicators (ekonomika, demografie, zdraví, životní podmínky, vzdělávání a výzkum, energie a životní prostředí, společnost).
- **ILOSTAT:** osm tabulek trhu práce (zaměstnanost, ekonomická aktivita, nezaměstnanost mladých, NEET, neformální zaměstnanost, odpracované hodiny, ženy v řízení, podíl práce na HDP).
- **OSN:** věkové pyramidy a demografické ukazatele (medián věku, porodnost, úmrtnost, migrace, věk matek, naděje dožití v 65 letech) z World Population Prospects 2024; index lidského rozvoje, index upravený o nerovnosti, index genderové nerovnosti a délka vzdělávání ze Zprávy o lidském rozvoji UNDP.
