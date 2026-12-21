Před prací přečti [CLAUDE.md](CLAUDE.md) v této složce. Jeho aktuální znění má při rozdílech přednost. Změny pravidel zapisuj nejprve tam a pak je přenes do `AGENTS.md`.

# Standardy Vesmíru

Platí pro atlas oblohy v `docs/vesmir` a související služby. Složka slouží jen pro tyto standardy, protože soubory v `docs/` se zveřejňují. Společná pravidla projektu jsou v kořenovém `CLAUDE.md` pracovního prostoru.

Zvláštní pravidla zatím nejsou, platí kořenový CLAUDE.md. Před prací se seznam s existujícími podklady:

- Nahrávání fotografií návštěvníků: [planning/UPLOAD_ARCHITEKTURA.md](../planning/UPLOAD_ARCHITEKTURA.md) a služba [upload-worker](../upload-worker/README.md).
- Tajné hodnoty Workeru (`TURNSTILE_SECRET`, `IP_HASH_SALT`, `ADMIN_TOKEN`, `.dev.vars`) do repozitáře nepatří. Do `docs/assets/upload-config.js` patří jen veřejný klíč Turnstile.
- Testy: [test](../test/) (`atlas.test.cjs`, `browser.test.cjs`), postup v README služby upload-worker.
