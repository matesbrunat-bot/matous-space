# NASA C3X – chlazená rozváděcí lopatka, měření 158

Podklady pro stacionární 2D model ve středním řezu lopatky. Cílem je předpovědět povrchovou teplotu oceli při obtékání horkým vzduchem. Experiment Hyltona a kol. má číslo **158** a kód **4321**. Numerickou referencí je část práce Wlassowa a kol. věnovaná C3X, zejména obrázek 8 s naměřenou teplotou a součinitelem přestupu tepla.

## Sestavení a výpočet

Teploty z plně turbulentního SST se v 75 místech s termočlánky liší od měření v průměru o 16,9 K v absolutní hodnotě. SST s přechodem předpovídá v každém z těchto míst nižší teplotu než experiment a jeho průměrná absolutní odchylka dosahuje 37,3 K. Na 28 tlakových odběrech mají obě varianty podobnou odchylku v poměru statického a vstupního celkového tlaku, přibližně 0,013. [Studie a grafy](https://matous.space/portfolio/nasa-c3x/) · [Oba vypočtené modely pro COMSOL 6.4](https://github.com/matesbrunat-bot/matous-space/releases/tag/nasa-c3x-158-v2) · [Výsledky v sondách](results/probes.csv) · [Odchylky podle stran](results/validation.csv) · [Změny po zjemnění sítě](results/mesh-convergence.csv)

Skript [run.py](model/run.py) sestavuje nativní model z [definice pro COMSOL Java API](model/C3X.java.in) a tabulek ve složce `data`. Na Windows vyžaduje COMSOL Multiphysics 6.4 s CFD Modulem, Python 3 a JDK 17 nebo 21 s `javac` na cestě PATH. Umístění jiné instalace určuje přepínač `--comsol`. Příkazy se spouštějí z této složky.

```powershell
python model/run.py --variant adiabatic --mesh coarse
python model/run.py --variant sst --mesh coarse
python model/run.py --variant sst --mesh medium
python model/run.py --variant sst --mesh fine --seed results/sst-coarse/solved.mph
python model/run.py --variant transition --mesh fine --seed results/sst-fine/solved.mph --warmup
python model/run.py --variant sst --mesh fine --mode archive
python model/run.py --variant transition --mesh fine --mode archive
python validate.py --mesh fine
```

Každý běh vytvoří ve vlastní složce pod `results` zasíťovaný `model.mph`, po konvergenci `solved.mph`, export sond a kontrolu bilancí. Režim `--mode build` uloží model k otevření v grafickém rozhraní. Režim `--mode post` znovu vyhodnotí uložené řešení a `--mode archive` připraví soubor MPH s grafy teploty a Machova čísla. Přechodový model obsahuje také pole intermitence. Grafy pro web vyžadují Matplotlib a NumPy.

Při výpočtu od počátku stacionární řešič postupně zvyšuje tlakový rozdíl. SST na jemné síti začíná konvergovaným hrubým řešením. Vzdálenost od stěny se počítá znovu. Všechny sítě mají v plynu vrstvy podél lopatky. Vzduch je ideální plyn s konstantním měrným teplem 1004,675 J/(kg·K), viskozita a tepelná vodivost závisejí na teplotě podle Sutherlandova zákona. Model předpokládá axiální přítok.

Přechodová varianta vychází z řešení SST na téže jemné síti při plném zatížení. Časový rozběh v délce 2 ms připraví počáteční pole pro stacionární výpočet. Po 327 segregovaných iteracích činily odhady chyby řešení 0,00019 pro skupinu proudění a teploty a 0,00099 pro turbulentní proměnné při toleranci 0,001. Intermitence v plynu dosahuje 0,0200 až 1,0012. Rozdíl mezi tokem do oceli a odvodem deseti kanály odpovídá 0,61 % pro SST a 0,65 % pro SST s přechodem. Přechodová varianta byla spočítaná na jemné síti, studie tří sítí se vztahuje k plně turbulentnímu SST. [Bilance SST](results/sst-fine/checks.json) · [Bilance přechodové varianty](results/transition-fine/checks.json)

Pro mapu rozdílu teplot odečítá skript hodnoty v uzlech totožných 9 055 trojúhelníků oceli. Vypočtený rozdíl SST minus SST s přechodem v těchto uzlech je 6,8 až 83,8 K.

```powershell
python model/temperature_figure.py results/sst-fine/metal-field.csv ../../docs/portfolio/nasa-c3x/rozdil-modelu.webp --subtract results/transition-fine/metal-field.csv
```

Kontrolní přechodový výpočet použil po stejném časovém rozběhu plně sdružený Newtonův řešič. Po 81 iteracích vyšla průměrná absolutní změna oproti segregovanému řešení v 75 teplotních sondách 0,055 K. Největší rozdíl 0,46 K leží na sací straně v 59,23 % axiální tětivy. Na 28 tlakových odběrech činí průměrný rozdíl poměru tlaků 0,0000038. [Sondy Newtonova řešiče](results/transition-fine/newton-probes.csv) · [Bilance Newtonova řešiče](results/transition-fine/newton-checks.json)

```powershell
python model/run.py --variant transition --mesh fine --seed results/sst-fine/solved.mph --warmup --newton --output "$env:TEMP/nasa-c3x-newton"
```

Sondy leží na hranách skutečné výpočetní sítě v axiálních souřadnicích publikovaných pro příslušnou stranu lopatky. Součinitel přestupu na vnějším povrchu se počítá z normálové složky toku do kovu a z teplotního rozdílu `811[K] - T`; stejnou referenční teplotu použili Wlassow a kol. Obě bilance tepla jsou uváděné na metr rozpětí. Vstupní a výstupní hmotnostní průtoky jsou v kg/(m·s).

## Soubory pro model

| Soubor | Obsah a použití |
| --- | --- |
| [Profil v milimetrech](data/profile-xy-mm.txt) | 78 bodů obrysu v pořadí podle tabulky III NASA. V 2D geometrii nastav jednotku mm a načti soubor do *Interpolation Curve* jako *Solid* s datovým formátem *Spreadsheet*. Soubor má dva číselné sloupce X, Y. |
| [Chladicí kanály](data/run158-cooling.csv) | Pro každý z deseti kanálů uvádí původní střed U, V v cm, digitální střed X, Y v mm, průměr, střední teplotu chladiva, součinitel přestupu tepla a změřený hmotnostní průtok. Číslo kanálu odpovídá obrázku 7 NASA a tabulce 4 Wlassowa. |
| [Parametry pro COMSOL](data/run158-parameters.txt) | Dva sloupce pro *Global Definitions → Parameters → Load from File*. Obsahují rozteč kaskády, provozní bod, vlastnosti oceli a referenční veličiny. Význam modelových odhadů je uveden níže. |
| [Teplota povrchu a přestup tepla](data/run158-wall.csv) | Všech 75 řádků přílohy A pro měření 158. Obsahují polohu, původní normalizovanou teplotu a přestup, spolu s hodnotami přepočtenými na K a W/(m²·K). Teploty pocházejí z termočlánků, součinitele NASA vyhodnotila z teplotního pole. |
| [Statický tlak na povrchu](data/run158-pressure.csv) | Všech 28 tlakových odběrů, z toho 13 na tlakové a 15 na sací straně. Sloupec `p_static_over_p0_in` je poměr místního statického tlaku ke vstupnímu celkovému tlaku. |
| [Nejistota přestupu tepla](data/h-uncertainty-table-vi.csv) | Přepis tabulky VI NASA pro C3X. Každý řádek udává horní hranici úseku v poměrné délce příslušné strany a procentní nejistotu součinitele přestupu. |

## Geometrie a původ souřadnic

NASA udává profil v soustavě X, Y v tabulce III a na obrázku 5. Středy kanálů udává v jiné soustavě U, V na obrázku 7. Obě geometrie, rozměry kaskády a měřicí místa jsou na stranách **19–25 souboru PDF**. Původní hodnoty U, V a průměry v tabulce kanálů jsou přepsané z obrázku 7. [Zpráva NASA](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=19)

Souřadnice X, Y pro přímé umístění kanálů pocházejí z digitální geometrie Flexcompute pro stejnou lopatku. V jejich příkladu je provozní bod 157. Pro náš případ jsme převzali jen geometrii. Všechny kružnice jsou uvnitř profilu. Po nejlepším tuhém sesazení obou sad středů činí největší rozdíl mezi digitálními souřadnicemi a výkresem NASA **0,90 mm u kanálu 2**. Tento rozdíl lze využít při posouzení citlivosti teploty na polohu kanálů. [Původní CSV profilu](sources/Flexcompute-C3X_vane_coordinates.csv) · [Původní CSV středů](sources/Flexcompute-c3x_hole_centers_radii_xy.csv) · [Popis a datové soubory Flexcompute](https://simcloud-public-1.s3.amazonaws.com/benchmarks/C3X_CHT/notebook.html)

**Bod 29 u odtokové hrany.** V tabulce III NASA je pro Y vytištěno současně 0,4115 cm a 0,0162 in. Digitální tabulka Flexcompute obsahuje 0,0415 cm. Pro importní soubor jsme použili původní palcový rozměr, tedy **0,41148 mm**. Tato hodnota navazuje na sousední body profilu. [Tabulka III v původním skenu](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=19)

## Okrajové podmínky a materiál

- Vstup má celkovou teplotu **808 K**, celkový absolutní tlak **243 700 Pa** a intenzitu turbulence **8,3 %**. Referenční Machova čísla jsou 0,17 na vstupu a 0,91 na výstupu. Rozteč pro periodickou dvojici hran je **117,73 mm**. Tlak přebíráme z tabulky 3 Wlassowa. Hodnota 35,31 psia v tabulce IX NASA odpovídá přibližně 243,45 kPa. [Wlassow, tabulky 1–3](https://cerfacs.fr/~cfdbib/repository/TR_CFD_10_105.pdf#page=3) · [NASA, tabulka IX](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=37)
- NASA definuje výstupní Machovo číslo pomocí vstupního celkového tlaku a středního výstupního statického tlaku. Parametr `p_out_est` dává pro ideální plyn s konstantním γ = 1,4 počáteční odhad výstupního absolutního tlaku **142,53 kPa**. Při použití teplotně závislých vlastností vzduchu zkontroluj výsledné výstupní Machovo číslo. [Definice provozního bodu v NASA, PDF str. 35](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=35)
- Pro ocel ASTM 310 nastav `rho_310`, `cp_310` a tepelnou vodivost `k0_310+k1_310*T`, kde T je absolutní teplota. Na vnějším rozhraní vzduch–kov spoj teplotu i tepelný tok. Na obvodu každého kanálu použij jeho vlastní `T_bulk_K` a `h_W_m2K` pro konvekční podmínku. Teplota představuje střední teplotu chladiva a součinitel přestupu pochází z korelace použité autory. Kanály vedou kolmo k rovině řezu. [Wlassow, tabulka 4 a popis podmínky](https://cerfacs.fr/~cfdbib/repository/TR_CFD_10_105.pdf#page=4)
- Pro výpočet v COMSOLu je zvoleno *High Mach Number Flow, SST* s vedením tepla v oceli. Wlassow použil model turbulence k–l a při druhém výpočtu korelaci přechodu podle Abu-Ghannama a Shawa. Vstupní délkovou škálu turbulence experiment neurčil. Hodnota `Lt_in_trial = 1,524 mm` je proto pracovní předpoklad. Pro studii citlivosti lze použít také 3,81 mm a 15,24 mm z práce Banaśe a Badura na stejné lopatce při jiném provozním bodě 4311. [Studie citlivosti](https://www.imp.gda.pl/assets/transactions_of_iffm/vol-138/138_02.pdf) · [Příručka COMSOL 6.4, rozhraní na str. 396](https://doc.comsol.com/6.4/doc/com.comsol.help.cfd/CFDModuleUsersGuide.pdf#page=396)

## Porovnání s měřením

Původní měření 158 začíná na straně **201 souboru PDF** (tištěná str. 194). Na následující straně jsou tlaky a průtoky jednotlivými kanály. NASA normalizovala teplotu stěny hodnotou **811 K** a součinitel přestupu hodnotou **1 135 W/(m²·K)**. Přepočtené sloupce jsou zaokrouhlené na dvě desetinná místa. Vstupní teplota 808 K patří do okrajové podmínky. [Normalizace v příloze A](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=132) · [Originální tabulky měření 158](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=201)

Pro porovnání obou stran zvlášť použij `side` a `x_over_axial_chord`. Pro společný graf podle obrázku 8 Wlassowa vynásob `s_over_L_side` délkou odpovídající strany. Tlakovou stranu vynes do záporných poloh, sací do kladných. Bod s `x_over_axial_chord = 0` je v CSV označen `leading_edge` a v grafu patří do počátku. Nejistoty měření popisují tabulky VI a VII NASA. [Referenční graf](https://cerfacs.fr/~cfdbib/repository/TR_CFD_10_105.pdf#page=8) · [Nejistoty měření](https://ntrs.nasa.gov/api/citations/19830020105/downloads/19830020105.pdf#page=34)

Původní soubory ve složce `sources` mají [kontrolní součty SHA-256](sources/SHA256SUMS.txt). Obě zdrojová CSV lze získat samostatně a příručka je dostupná i od výrobce. [CSV profilu](https://simcloud-public-1.s3.amazonaws.com/benchmarks/C3X_CHT/ref_data/C3X_vane_coordinates.csv) · [CSV středů kanálů](https://simcloud-public-1.s3.amazonaws.com/benchmarks/C3X_CHT/ref_data/c3x_hole_centers_radii_xy.csv) · [Příručka CFD Module](https://doc.comsol.com/6.4/doc/com.comsol.help.cfd/CFDModuleUsersGuide.pdf)
