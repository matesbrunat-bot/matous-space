// Rozbalovací rozcestník pod logem matous.space. Bez JavaScriptu logo vede na úvodní stránku.
(() => {
  // Přepínač jazyka: anglická verze webu žije pod /en/. Má-li stránka protějšek v druhém jazyce,
  // uvádí ho v <link rel="alternate" hreflang>; jinak přepínač vede na úvodní rozcestník v tom jazyce.
  const LANG = document.documentElement.lang.startsWith("en") ? "en" : "cs";

  // Cesty jsou vůči kořeni webu. Statistiky anglickou verzi nemají a vedou na českou.
  const SEKCE = LANG === "en" ? [
    ["vesmir", "astronomy", "en/vesmir/"],
    ["portfolio", "portfolio", "en/portfolio/"],
    ["statistiky", "statistics", "statistiky/"],
  ] : [
    ["vesmir", "astronomie", "vesmir/"],
    ["portfolio", "portfolio", "portfolio/"],
    ["statistiky", "statistiky", "statistiky/"],
  ];
  const alternate = (lang) => document.querySelector(`link[rel="alternate"][hreflang="${lang}"]`)?.href;

  // Přepnutí na tutéž stránku v druhém jazyce zachová místo v adrese (#podminky).
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.(".lang-switch a, .site-menu-jazyk a");
    const target = link && alternate(link.hreflang);
    if (target && link.pathname === new URL(target).pathname) link.hash = location.hash;
  }, true);

  document.querySelectorAll(".site-logo").forEach((logo, index) => {
    const root = new URL(logo.getAttribute("href"), document.baseURI);
    // Logo anglické stránky vede na /en/; kořen webu je o úroveň výš.
    const siteRoot = LANG === "en" ? new URL("../", root) : root;
    const current = logo.dataset.sekce;
    const menu = document.createElement("nav");
    menu.className = "site-menu";
    menu.id = `site-menu-${index}`;
    menu.dataset.sekce = current;
    menu.setAttribute("aria-label", LANG === "en" ? "matous.space sections" : "Rozcestník matous.space");
    menu.hidden = true;

    const home = document.createElement("a");
    home.className = "site-menu-domov";
    home.href = root.href;
    home.innerHTML = "matous<span>.</span>space";
    const list = document.createElement("div");
    list.className = "site-menu-sekce";
    for (const [key, label, path] of SEKCE) {
      const link = document.createElement("a");
      link.href = new URL(path, siteRoot).href;
      link.textContent = label;
      if (key === current) link.setAttribute("aria-current", "true");
      list.append(link);
    }
    const langs = document.createElement("div");
    langs.className = "site-menu-jazyk";
    langs.setAttribute("role", "group");
    langs.setAttribute("aria-label", LANG === "en" ? "Language" : "Jazyk");
    for (const [lang, label, name] of [["cs", "CZ", "Česky"], ["en", "EN", "English"]]) {
      const link = document.createElement("a");
      link.lang = lang;
      link.hreflang = lang;
      link.textContent = label;
      link.title = name;
      if (lang === LANG) {
        link.href = location.href;
        link.setAttribute("aria-current", "true");
      } else {
        link.href = alternate(lang) || new URL(lang === "en" ? "en/" : "", siteRoot).href;
      }
      langs.append(link);
    }
    menu.append(home, list, langs);
    document.body.append(menu);

    logo.setAttribute("role", "button");
    logo.setAttribute("aria-haspopup", "true");
    logo.setAttribute("aria-expanded", "false");
    logo.setAttribute("aria-controls", menu.id);

    const place = () => {
      const box = logo.getBoundingClientRect();
      const width = menu.offsetWidth;
      const left = Math.min(Math.max(8, box.left), window.innerWidth - width - 8);
      menu.style.left = `${Math.max(8, left)}px`;
      menu.style.top = `${box.bottom + 8}px`;
    };
    const close = (focus) => {
      if (menu.hidden) return;
      menu.hidden = true;
      logo.setAttribute("aria-expanded", "false");
      if (focus) logo.focus();
    };
    const open = () => {
      menu.hidden = false;
      logo.setAttribute("aria-expanded", "true");
      place();
    };

    logo.addEventListener("click", (event) => {
      event.preventDefault();
      if (menu.hidden) open(); else close(false);
    });
    logo.addEventListener("keydown", (event) => {
      if (event.key === " ") { event.preventDefault(); logo.click(); }
    });
    document.addEventListener("click", (event) => {
      if (!menu.contains(event.target) && !logo.contains(event.target)) close(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") close(true);
    });
    window.addEventListener("resize", () => { if (!menu.hidden) place(); });
    window.addEventListener("scroll", () => { if (!menu.hidden) place(); }, { passive: true, capture: true });
  });
})();
