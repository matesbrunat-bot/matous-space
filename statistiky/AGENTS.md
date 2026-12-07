# Standardy Statistik

Platí pro import dat v této složce a pro stránky v `docs/statistiky`. Společná pravidla projektu jsou v kořenovém `AGENTS.md` pracovního prostoru.

Zvláštní pravidla zatím nejsou, platí kořenový AGENTS.md. Před prací se seznam s existujícími podklady:

- Metodika, zdroje a struktura dat: [README.md](README.md).
- Denní obnovu dat spouští úloha [eurostat.yml](../.github/workflows/eurostat.yml) v 11.37 pražského času a commituje do `main`. Proto před prací spusť `git pull`.
- Testy: [test](../test/) (`test_svetove_zdroje.py`, `test_uloziste.py`, `finance-tabulky.test.cjs`, `browser.test.cjs`).
