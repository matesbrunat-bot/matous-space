# Veřejné finance států EU

Tabulky v `docs/statistiky/finance/` čtou jeden statický soubor `finance-eu.json`. Obsahuje nynějších 27 členů EU od roku 2015. Pro Řecko používá Eurostat kód `EL`. Příjmy a výdaje jsou skutečně vykázané transakce celého sektoru vládních institucí (S.13) na akruální bázi ESA 2010. Zahrnují ústřední a místní vládní instituce, případně zemskou úroveň a fondy sociálního zabezpečení.

| Obsah | Zdroj | Základ procent |
|---|---|---|
| Příjmy a výdaje podle druhu | [Hlavní účty vládních institucí](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en) | Celkové příjmy TR nebo celkové výdaje TE |
| Daně a pojistné | [Podrobné příjmy z daní a sociálních příspěvků](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_taxag/default/table?lang=en) | Daně a čisté sociální příspěvky včetně imputovaných příspěvků po odpočtu nedobytných částek |
| Výdaje podle účelu | [COFOG](https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en) | Celkové výdaje ve stejném vydání COFOG |
| Dávky a služby v osmi oblastech | [ESSPROS](https://ec.europa.eu/eurostat/web/social-protection/information-data) | Všechny dávky dané oblasti ve stejné zemi a roce. Zahrnuty jsou rovněž některé kolektivně organizované nestátní systémy. |
| Saldo v přehledu států | [Deficit a dluh v oznámení EDP](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table?lang=en) | Saldo je publikovaná částka B.9. Kladné znaménko označuje přebytek. |

Každý podíl používá částky ve stejné měně, ze stejné sady a téhož roku. Národní měna odpovídá jednotce MIO_NAC. U členů eurozóny Eurostat historické částky před přijetím eura vyjadřuje také v eurech při pevném přepočítacím kurzu. Mezi různými státy lze srovnávat sloupec MIO_EUR. Zobrazené podpoložky mohou představovat pouze část vyšší skupiny.

## Obnova dat

Veřejný web kontroluje Eurostat v 11.37 a 23.37 pražského času. Úloha načítá i starší roky, takže zachytí revize již publikovaných údajů. Při chybě stahování nebo nesouladu součtů zůstane dostupné předchozí vydání. Každý měsíc a při změně dat uloží úloha kontrolní součet JSON. Po nasazení porovná obsah na doméně s ověřeným souborem. Běh lze spustit ručně v GitHub Actions. [Historie aktualizací](https://github.com/matesbrunat-bot/matous-space/actions/workflows/eurostat.yml) · [Kontrolní součet veřejných dat](https://matous.space/statistiky/finance/overeni.sha256)

Import vyžaduje Python 3.10 nebo novější. Spouští se z kořenového adresáře repozitáře.

```sh
python statistiky/import_finance.py
```

Skript stáhne všech 12 sad z veřejného API Eurostatu, zkontroluje rozměry dat, členění a úplné součty v mezích zaokrouhlení. Pak v jediném kroku nahradí předchozí JSON. Nové roky získá přímo z odpovědi. Volba `--save-cache ADRESÁŘ` uloží i původní odpovědi JSON-stat a `--read-cache ADRESÁŘ` umožní stejný výstup sestavit bez sítě. Volba `--portable finance-statu-eu.html` vytvoří přenositelný prohlížeč s vloženými daty.

## Struktura JSON

- `sources` obsahuje data aktualizací Eurostatu, odkazy na metodiku, přesné dotazy API a počty států se zveřejněnou hodnotou uvedeného ukazatele za rok.
- `sections` obsahuje české názvy výběru ukazatelů, původní kódy, kód nadřazené položky a ukazatel použitý jako základ procent.
- `data[rok][země][datová_sada][kód]` obsahuje částku v milionech EUR, částku v milionech národní měny a případné příznaky Eurostatu pro každou z těchto částek. Například české příjmy z DPH jsou v `data["2025"]["CZ"]["gov_10a_taxag"]["D211"]`.
- `null` nebo chybějící klíč znamená nedostupný údaj. Číselná nula je vykázaná hodnota. Součet neúplných dílčích položek se nepoužívá k náhradě nevykázaného celku.
- `defaultYear` je poslední rok s publikovanými souhrny výdajů podle účelu a všech osmi oblastí dávek pro všechny členy. Přehled nabízí také novější částečně zveřejněné roky.
