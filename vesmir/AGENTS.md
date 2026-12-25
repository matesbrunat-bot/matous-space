Před prací přečti [CLAUDE.md](CLAUDE.md) v této složce. Jeho aktuální znění má při rozdílech přednost. Změny pravidel zapisuj nejprve tam a pak je přenes do `AGENTS.md`.

# Standardy Vesmíru

Platí pro atlas oblohy v `docs/vesmir`. Složka slouží jen pro tyto standardy, protože soubory v `docs/` se zveřejňují. Společná pravidla projektu jsou v kořenovém `CLAUDE.md` pracovního prostoru.

## Dva jazyky

Atlas je česky v `docs/vesmir/index.html` a anglicky v `docs/en/vesmir/index.html`, skripty a styly mají společné. Každá změna textu nebo prvku se dělá v obou jazycích: v HTML dvakrát, v JS přes `L("česky", "English")` z `docs/assets/jazyk.js`, u fotek v poli `en`. `docs/data/catalog.json` zůstává česky, anglické názvy a popisy jsou v `docs/assets/catalog-names.js`.

## Fotky

Fotky se přidávají jen přes GitHub. Na webu není a nemá být žádné nahrávání. Rozhodnutí Jany z 25. 12. 2026. Dřívější nahrávací služba je v historii gitu před tímto datem.

Nová fotka znamená v jednom commitu:

1. Plný obrázek ve formátu WebP do `docs/photos/full/`, delší strana nejvýše 4096 px. Bez údajů EXIF, hlavně bez polohy.
2. Náhled ve formátu WebP do `docs/photos/thumbs/` pod stejným názvem, delší strana nejvýše 900 px.
3. Nový záznam v `docs/data/objects.json` podle ostatních: `id` jedinečné, `ra` a `dec` v J2000, `catalogTargetId` podle `targetId` v `docs/data/catalog.json` (další cíle ve snímku do `additionalCatalogTargetIds`). Za adresu obrázku patří `?v=` a prvních 10 znaků SHA-256 souboru.
4. V témže záznamu pole `en` s anglickými hodnotami, jen těmi, které se liší: `title`, `objectId`, `commonName`, `type`, `equipment`, `exposure`, `location`, `notes`. Typ pojmenuj stejně jako u ostatních fotek.

Potom spusť testy.

## Testy

Ve složce [test](../test/): `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm exec playwright install chromium`, `pnpm run test:browser`.
