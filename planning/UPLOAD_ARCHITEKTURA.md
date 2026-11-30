# Veřejný upload fotografií

## Stav

Veřejný atlas se publikuje z adresáře `docs/` na GitHub Pages. Tlačítko pro nahrání snímku se zobrazí po nastavení adresy Workeru a veřejného klíče Turnstile v `docs/assets/upload-config.js`.

## Tok dat

1. `matous.space` zůstává na GitHub Pages.
2. `docs/assets/public-upload.js` zmenší fotografii v prohlížeči, vytvoří náhled a odešle oba soubory s metadaty. K hlavnímu cíli lze přidat další katalogové objekty ze stejného snímku.
3. Cloudflare Worker ověří Origin, jednorázový Turnstile token, velikost, binární signaturu, rozměry, metadata a kvóty.
4. Worker přidělí UUID a uloží plný obrázek i náhled do R2.
5. Metadata jsou u plného R2 objektu; není potřeba katalogová databáze fotografií.
6. Nový snímek má stav `pending`. Worker zpřístupní snímek i náhled návštěvníkům po schválení. Správce může rozpracovanou kontrolu otevřít s administračním tokenem.
7. Atlas načte místní fotografie z `docs/data/objects.json` a po odpovědi veřejného API doplní schválené snímky do mapy a galerie.

## Limity

- vstup v prohlížeči: 8 MiB,
- plný zpracovaný obrázek: 4 MiB a nejvýše 4096 px na delší straně,
- náhled: 512 KiB a nejvýše 900 px,
- nejvýše 40 milionů pixelů,
- 1 upload za 60 sekund z jedné IP,
- 10 uploadů denně z jedné IP,
- 25 uploadů a 100 MiB denně globálně,
- 2000 uploadů a 2 GiB celkem.

Kvóty se rezervují před zápisem do R2 a potvrzují až po úspěšném uložení obou souborů. Durable Object serializuje souběžné požadavky, takže paralelní uploady nemohou stejný limit obejít.

## Bezpečnostní vlastnosti

- povolené jsou pouze JPEG, PNG a WebP; SVG ani HTML se nepřijímají,
- MIME typ se porovnává s binární signaturou,
- rozměry se čtou z hlavičky skutečného obrázku,
- uživatel neurčuje R2 cestu ani ID,
- obrázky se servírují z odděleného originu s `nosniff`,
- metadata mají serverové délkové a rozsahové kontroly,
- RA je 0 až méně než 24 hodin, Dec −90 až +90 stupňů,
- veřejné API nemá PUT ani DELETE cestu,
- administrační cesty bez správného tokenu odpovídají 404,
- IP se pro kvóty ukládá pouze jako solený SHA-256 otisk,
- Turnstile token se ověřuje na serveru.

## Produkční prostředky

- Worker: `matous-space-uploads`,
- R2 bucket: `matous-space-photos`,
- preview bucket: `matous-space-photos-preview`,
- Durable Object: `UploadQuota`,
- secrets: `TURNSTILE_SECRET`, `IP_HASH_SALT`, `ADMIN_TOKEN`,
- vars: `ALLOWED_ORIGINS`, `TURNSTILE_HOSTNAMES`, `REQUIRE_APPROVAL`.

Secret hodnoty nepatří do Gitu. Lokální `.dev.vars` je ignorovaný.

## Publikování webu

Nastav `apiBase` a `turnstileSiteKey` v `docs/assets/upload-config.js`. Při změně konfigurace aktualizuj verzi tohoto souboru v `docs/index.html`. GitHub Pages publikuje web z větve `main` a složky `/docs`. Lokální náhled spustíš z kořene repozitáře příkazem `python -m http.server 8033 --directory docs`.

Příkazy pro spuštění testů, vytvoření úložiště a nasazení Workeru jsou v [návodu uploadovací služby](../upload-worker/README.md).

## Kontrola snímků

Správce používá `upload-worker/tools/admin.mjs` přes příkazy `list`, `update`, `approve` a `delete`. Skript čte `UPLOAD_API_URL` a `ADMIN_TOKEN` z prostředí procesu.
