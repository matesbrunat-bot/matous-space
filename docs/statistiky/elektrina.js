"use strict";

// Eurostat nrg_bal_peh: annual GEP, GWH. Each pair is [N900H, TOTAL] in GWh.
// https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nrg_bal_peh?freq=A&nrg_bal=GEP&unit=GWH&siec=N900H&siec=TOTAL&time=2023&time=2024
const countries = [
  { code: "AT", name: "Rakousko", 2023: [0, 74953.146], 2024: [0, 82406.732] },
  { code: "BE", name: "Belgie", 2023: [32927.9, 83663], 2024: [31254.6, 77156.8] },
  { code: "BG", name: "Bulharsko", 2023: [16163.276, 40255.508], 2024: [15777.075, 38535.175] },
  { code: "CY", name: "Kypr", 2023: [0, 5329.087], 2024: [0, 5763.191] },
  { code: "CZ", name: "Česko", 2023: [30410.464, 77004.256], 2024: [29696.397, 73900.393] },
  { code: "DE", name: "Německo", 2023: [7216, 522871], 2024: [0, 514009] },
  { code: "DK", name: "Dánsko", 2023: [0, 34068.992], 2024: [0, 35317.578] },
  { code: "EE", name: "Estonsko", 2023: [0, 5745.043], 2024: [0, 6367.833] },
  { code: "EL", name: "Řecko", 2023: [0, 49916.633], 2024: [0, 57924.399] },
  { code: "ES", name: "Španělsko", 2023: [56873, 285880.753], 2024: [54532.38, 287914.758] },
  { code: "FI", name: "Finsko", 2023: [34308, 81540.775], 2024: [32599, 83152.987] },
  { code: "FR", name: "Francie", 2023: [338202.283, 524900.932], 2024: [380451.093, 570904.315] },
  { code: "HR", name: "Chorvatsko", 2023: [0, 17541.3], 2024: [0, 15360.4] },
  { code: "HU", name: "Maďarsko", 2023: [15918, 35545.822], 2024: [16017, 37987.362] },
  { code: "IE", name: "Irsko", 2023: [0, 31852.979], 2024: [0, 31492.654] },
  { code: "IT", name: "Itálie", 2023: [0, 264716.393], 2024: [0, 271007.173] },
  { code: "LT", name: "Litva", 2023: [0, 5978.6], 2024: [0, 8091.9] },
  { code: "LU", name: "Lucembursko", 2023: [0, 2545.42], 2024: [0, 2742.34] },
  { code: "LV", name: "Lotyšsko", 2023: [0, 6387.576], 2024: [0, 6321.62] },
  { code: "MT", name: "Malta", 2023: [0, 2344.307], 2024: [0, 2185.877] },
  { code: "NL", name: "Nizozemsko", 2023: [3985.293, 121640.675], 2024: [3573.592, 123843.947] },
  { code: "PL", name: "Polsko", 2023: [0, 167362.01], 2024: [0, 172452.808] },
  { code: "PT", name: "Portugalsko", 2023: [0, 49043.35], 2024: [0, 51089.446] },
  { code: "RO", name: "Rumunsko", 2023: [11191.089, 57982.667], 2024: [10911.981, 53376.025] },
  { code: "SE", name: "Švédsko", 2023: [48470, 166093], 2024: [50665, 172366.999] },
  { code: "SI", name: "Slovinsko", 2023: [5603.006, 15878.619], 2024: [5835.725, 16992.689] },
  { code: "SK", name: "Slovensko", 2023: [18333, 29903], 2024: [18232, 30070] },
];
countries.sort((first, second) => first.name.localeCompare(second.name, "cs"));
const format = new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const selectors = [document.querySelector("#country-a"), document.querySelector("#country-b")];
const yearSelect = document.querySelector("#data-year");
const bars = Array.from(document.querySelectorAll(".bar-item"));
const tableBody = document.querySelector("#country-table");

function share([nuclear, total]) {
  return 100 * nuclear / total;
}

function updateComparison() {
  const year = yearSelect.value;
  const pair = selectors.map(select => countries.find(country => country.code === select.value));
  pair.forEach((country, i) => {
    const values = country[year];
    const percentage = share(values);
    bars[i].querySelector("[data-country]").textContent = country.name;
    bars[i].querySelector("[data-share]").textContent = format.format(percentage) + " %";
    bars[i].querySelector("[data-bar]").style.width = percentage + "%";
    bars[i].querySelector("[data-volume]").textContent =
      format.format(values[0] / 1000) + " z " + format.format(values[1] / 1000) + " TWh";
  });
  document.querySelector("#chart-year").textContent = year;
  const difference = Math.abs(share(pair[0][year]) - share(pair[1][year]));
  document.querySelector("#comparison-result").textContent =
    "Rozdíl mezi státy je " + format.format(difference) + " procentního bodu.";
}

function updateTable() {
  const year = yearSelect.value;
  document.querySelector("#table-year").textContent = year;
  const sorted = [...countries].sort((first, second) => share(second[year]) - share(first[year]));
  const rows = sorted.map(country => {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = country.name;
    row.append(heading);
    const [nuclear, total] = country[year];
    for (const value of [format.format(nuclear / 1000), format.format(total / 1000), format.format(share(country[year])) + " %"]) {
      row.insertCell().textContent = value;
    }
    return row;
  });
  tableBody.replaceChildren(...rows);
}

selectors.forEach((select, index) => {
  for (const country of countries) select.add(new Option(country.name, country.code));
  select.value = index === 0 ? "CZ" : "FR";
  select.addEventListener("change", updateComparison);
});
yearSelect.addEventListener("change", () => {
  updateComparison();
  updateTable();
});
updateComparison();
updateTable();
document.querySelector("#chart-controls").hidden = false;
document.querySelector("#all-data").hidden = false;
