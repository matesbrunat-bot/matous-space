"""Compare COMSOL probe exports with NASA C3X run 158.

Usage: python validate.py --input results/probes.csv --mesh fine
Input columns: variant, mesh, side, x_over_axial_chord, Tw_K, p_static_over_p0_in, h_W_m2K.
Use the side labels and x/c values from the measured CSVs. Leave unavailable
quantities blank. Each reported quantity must cover every one of its probes.
The CSV covers all meshes. The SVG figures show the selected mesh only.
Requires Python 3 and Matplotlib.
"""

import argparse
import csv
import math
import statistics
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.ticker import FuncFormatter, MaxNLocator


CASE = Path(__file__).resolve().parent
TEMPERATURE, PRESSURE = "Tw_K", "p_static_over_p0_in"
TRANSFER = "h_W_m2K"
REFERENCES = {TEMPERATURE: "run158-wall.csv", PRESSURE: "run158-pressure.csv", TRANSFER: "run158-wall.csv"}
FIGURES = {TEMPERATURE: "wall-temperature.svg", PRESSURE: "surface-pressure.svg", TRANSFER: "heat-transfer.svg"}
EXPECTED = {TEMPERATURE: {"pressure": 29, "leading_edge": 1, "suction": 45},
            PRESSURE: {"pressure": 13, "suction": 15}}
EXPECTED[TRANSFER] = EXPECTED[TEMPERATURE]
# Signed distances per Hylton et al., Table IV, with the convention in Wlassow, Fig. 8.
ARC_MM = {"pressure": -137.23, "leading_edge": 0.0, "suction": 177.82}
COLORS = ["#006da3", "#ac4709", "#007955", "#755299", "#8c4151"]
STYLES = ["-", "--", "-.", ":"]
LABELS = {"sst": "SST", "transition": "SST s přechodem", "adiabatic": "Adiabatická stěna"}
MESH_LABELS = {"coarse": "hrubá síť", "medium": "střední síť", "fine": "jemná síť"}


def number(raw):
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError(f"neplatné číslo {raw!r}")
    return value


def read_reference():
    reference = {}
    for field, filename in REFERENCES.items():
        stations = {}
        with (CASE / "data" / filename).open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                side = row["side"]
                key = (side, number(row["x_over_axial_chord"]))
                if key in stations:
                    raise ValueError(f"{filename}: opakovaná poloha {key}")
                s_mm = number(row["s_over_L_side"]) * ARC_MM[side]
                stations[key] = (s_mm, number(row[field]))
        if Counter(side for side, _ in stations) != EXPECTED[field]:
            raise ValueError(f"{filename}: počty měřicích míst neodpovídají měření 158")
        reference[field] = stations
    return reference


def heat_uncertainty(stations):
    bands = {"pressure": [], "suction": []}
    with (CASE / "data" / "h-uncertainty-table-vi.csv").open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            bands[row["side"]].append((float(row["upper_s_over_L"]), float(row["uncertainty_percent"])))
    limits = {}
    for key, (s_mm, measured) in stations.items():
        side = "pressure" if key[0] == "leading_edge" else key[0]
        fraction = abs(s_mm / ARC_MM[side])
        percent = next(value for upper, value in bands[side] if fraction <= upper + 1e-12)
        limits[key] = measured * percent / 100
    return limits


def read_predictions(path, reference):
    all_stations = set().union(*reference.values())
    runs = {}
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        required = {"variant", "mesh", "side", "x_over_axial_chord", *REFERENCES}
        missing = required.difference(reader.fieldnames or [])
        if missing:
            raise ValueError(f"{path}: chybějí sloupce {', '.join(sorted(missing))}")
        for row in reader:
            try:
                variant, mesh, side = (row[k].strip() for k in ("variant", "mesh", "side"))
                if not variant or not mesh or side not in ARC_MM:
                    raise ValueError("neplatná varianta, síť nebo strana")
                x = number(row["x_over_axial_chord"])
                # NASA quotes x/c to four decimal places. Permit representation
                # noise up to half that precision without interpolating sensors.
                matches = [key for key in all_stations
                           if key[0] == side and abs(x - key[1]) <= 0.0000500001]
                if len(matches) != 1:
                    raise ValueError(f"{side}, x/c={x}: chybí jednoznačná sonda NASA")
                key = matches[0]
                values = runs.setdefault((variant, mesh), {})
                found = False
                for field, stations in reference.items():
                    if key not in stations or not row[field].strip():
                        continue
                    field_values = values.setdefault(field, {})
                    if key in field_values:
                        raise ValueError(f"opakovaná předpověď {field} v místě {key}")
                    value = number(row[field])
                    if field != TRANSFER and value <= 0:
                        raise ValueError(f"{field} musí být kladné v místě {key}")
                    field_values[key] = value
                    found = True
                if not found:
                    raise ValueError(f"chybí hodnota veličiny měřené v místě {key}")
            except (ValueError, AttributeError, TypeError) as exc:
                raise ValueError(f"{path}, řádek {reader.line_num}: {exc}") from exc
    if not runs:
        raise ValueError(f"{path}: soubor neobsahuje žádné výsledky")
    for (variant, mesh), fields in runs.items():
        for field, values in fields.items():
            missing = reference[field].keys() - values.keys()
            if missing:
                raise ValueError(f"{variant}/{mesh}/{field}: chybí {len(missing)} sond, "
                                 f"například {min(missing)}")
    return runs


def write_metrics(path, runs, reference):
    with path.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(("variant", "mesh", "quantity", "side", "count", "mae",
                         "max_abs_error", "x_over_axial_chord_at_max", "s_mm_at_max",
                         "measured_at_max", "predicted_at_max", "max_predicted_on_probes",
                         "x_over_axial_chord_at_predicted_max", "s_mm_at_predicted_max"))
        for (variant, mesh), fields in sorted(runs.items()):
            for field, values in sorted(fields.items()):
                stations = reference[field]
                for side in EXPECTED[field]:
                    subset = sorted(key for key in values if key[0] == side)
                    errors = {key: abs(values[key] - stations[key][1]) for key in subset}
                    worst = max(subset, key=errors.get)
                    peak = max(subset, key=values.get)
                    mae = statistics.fmean(errors.values())
                    s_mm, measured = stations[worst]
                    writer.writerow((variant, mesh, field, side, len(subset), f"{mae:.10g}",
                                     f"{errors[worst]:.10g}", f"{worst[1]:.4f}", f"{s_mm:.5f}",
                                     f"{measured:.10g}", f"{values[worst]:.10g}", f"{values[peak]:.10g}",
                                     f"{peak[1]:.4f}", f"{stations[peak][0]:.5f}"))


def compare_meshes(path, runs):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(("variant", "from_mesh", "to_mesh", "field", "n", "mean_abs_change", "max_abs_change"))
        for variant in sorted({variant for variant, _ in runs}):
            for a, b in (("coarse", "medium"), ("medium", "fine")):
                if (variant, a) not in runs or (variant, b) not in runs:
                    continue
                first, second = runs[variant, a], runs[variant, b]
                for field in sorted(first.keys() & second.keys()):
                    delta = [abs(first[field][key] - second[field][key]) for key in sorted(first[field])]
                    writer.writerow((variant, a, b, field, len(delta), f"{statistics.fmean(delta):.10g}", f"{max(delta):.10g}"))


def collect_exports(target):
    exports = sorted((CASE / "results").glob("*/probes.csv"))
    if not exports:
        return CASE / "results" / "probes.csv"
    with target.open("w", newline="", encoding="utf-8") as stream:
        writer = None
        for path in exports:
            with path.open(encoding="utf-8-sig", newline="") as source:
                reader = csv.DictReader(source)
                if writer is None:
                    writer = csv.DictWriter(stream, fieldnames=reader.fieldnames)
                    writer.writeheader()
                writer.writerows(reader)
    return target


def tick(value, _position):
    return f"{value:g}".replace("-", "−").replace(".", ",")


def write_figure(path, field, series, stations, mesh):
    temperature = field == TEMPERATURE
    labels = {TEMPERATURE: ("Povrchová teplota", "Teplota povrchu [K]", "Výpočet − měření [K]"),
              PRESSURE: ("Povrchový statický tlak", "Poměr tlaků p / p₀", "Výpočet − měření p / p₀"),
              TRANSFER: ("Přestup tepla", "h [W/(m²·K)]", "Rozdíl h [W/(m²·K)]")}
    title, ylabel, error_label = labels[field]
    fig, (ax, err) = plt.subplots(2, 1, sharex=True, figsize=(9, 5.8), layout="constrained",
                                  gridspec_kw={"height_ratios": [2.7, 1]})
    measured_label = "Vyhodnocení NASA ± nejistota" if field == TRANSFER else "Měření NASA"
    handles = [Line2D([], [], marker="o", linestyle="none", markeredgecolor="#20292e",
                      markerfacecolor="white", markersize=5, label=measured_label)]
    for axis in (ax, err):
        axis.set_axisbelow(True)
        axis.grid(axis="y", color="#dce1e3", linewidth=0.7)
        axis.axvline(0, color="#abb5b7", linewidth=0.8)
        axis.spines[["top", "right"]].set_visible(False)
        axis.spines[["bottom", "left"]].set_color("#7d898e")
        axis.yaxis.set_major_formatter(FuncFormatter(tick))
    ax.set_ylabel(ylabel)
    mesh_label = MESH_LABELS.get(mesh, f"síť {mesh}")
    ax.set_title(f"NASA C3X · měření 158 · {title} · {mesh_label}",
                 loc="left", fontsize=14, weight="semibold")
    err.set_ylabel(error_label)
    err.axhline(0, color="#67757c", linewidth=0.8)
    err.yaxis.set_major_locator(MaxNLocator(nbins=4))
    err.set_xlabel("Poloha podél povrchu [mm]   ·   tlaková strana (−)   /   sací strana (+)")
    err.xaxis.set_major_formatter(FuncFormatter(tick))
    err.set_xlim(ARC_MM["pressure"] - 2, ARC_MM["suction"] + 2)

    for idx, variant, values in series:
        color, style = COLORS[idx % len(COLORS)], STYLES[idx % len(STYLES)]
        label = LABELS.get(variant.lower(), variant.replace("_", " "))
        handles.append(Line2D([], [], color=color, linestyle=style, label=label))
        for side in ("pressure", "suction"):
            keys = sorted((k for k in stations if k[0] in (side, "leading_edge")),
                          key=lambda k: stations[k][0])
            positions = [stations[k][0] for k in keys]
            ax.plot(positions, [values[k] for k in keys], color=color, linestyle=style,
                    linewidth=1.75)
            err.plot(positions, [values[k] - stations[k][1] for k in keys], color=color,
                     linestyle=style, linewidth=1.1, marker=".", markersize=3)
        worst = max(sorted(values), key=lambda k: abs(values[k] - stations[k][1]))
        err.scatter(stations[worst][0], values[worst] - stations[worst][1],
                    marker="D", s=30, color=color, edgecolors="white", linewidths=0.55, zorder=4)
    if field == TRANSFER:
        uncertainty = heat_uncertainty(stations)
        ax.errorbar([s[0] for s in stations.values()], [s[1] for s in stations.values()],
                    yerr=[uncertainty[k] for k in stations], fmt="none", ecolor="#657174",
                    elinewidth=.8, capsize=2, zorder=3)
    for (side, _), (s_mm, measured) in stations.items():
        ax.scatter(s_mm, measured, s=19, marker="s" if side == "leading_edge" else "o",
                   edgecolors="#20292e", facecolors="white", linewidths=0.8, zorder=4)
    if temperature:
        handles.append(Line2D([], [], color="#20292e", marker="s", linestyle="none", markersize=4,
                              markerfacecolor="white", label="Sonda na náběžné hraně"))
    handles.append(Line2D([], [], color="#65737a", marker="D", markersize=4, linestyle="none",
                          label="Největší absolutní chyba"))
    columns = 3 if len(handles) > 4 else len(handles)
    fig.legend(handles=handles, loc="outside lower center", ncol=columns,
               frameon=False, fontsize=9, handlelength=2)
    fig.savefig(path, metadata={"Title": f"NASA C3X – {title}", "Date": None,
                               "Description": f"Měření 158, síť {mesh}. Chyba = výpočet − měření. "
                               "Spojnice propojují vypočtené hodnoty v polohách měření."})
    plt.close(fig)
    svg = path.read_text(encoding="utf-8")
    path.write_text("\n".join(line.rstrip() for line in svg.splitlines()) + "\n", encoding="utf-8", newline="\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", type=Path, help="optional combined CSV; otherwise collect individual run exports")
    parser.add_argument("--output", type=Path, default=CASE / "results")
    parser.add_argument("--mesh", help="mesh used for the SVG figures (all meshes enter the CSV)")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    reference = read_reference()
    with TemporaryDirectory(prefix=".c3x-input-", dir=args.output) as folder:
        stage_input = Path(folder) / "probes.csv"
        input_path = args.input or collect_exports(stage_input)
        runs = read_predictions(input_path, reference)
        if input_path == stage_input:
            stage_input.replace(args.output / "probes.csv")
    meshes = sorted({mesh for _, mesh in runs})
    mesh = args.mesh
    if mesh is None:
        if len(meshes) == 1:
            mesh = meshes[0]
        elif "fine" in meshes:
            mesh = "fine"
    if mesh not in meshes:
        parser.error("Vyber síť pro grafy pomocí --mesh: " + ", ".join(meshes))
    plt.rcParams.update({"svg.fonttype": "none", "svg.hashsalt": "NASA-C3X-run158",
                         "font.family": "DejaVu Sans", "font.size": 10})
    with TemporaryDirectory(prefix=".c3x-validation-", dir=args.output) as folder:
        stage = Path(folder)
        write_metrics(stage / "validation.csv", runs, reference)
        compare_meshes(stage / "mesh-convergence.csv", runs)
        order = {variant: index for index, variant in enumerate(LABELS)}
        variants = sorted((variant for variant, grid in runs if grid == mesh),
                          key=lambda v: (order.get(v.lower(), len(order)), v))
        for field, filename in FIGURES.items():
            selected = [(i, variant, runs[variant, mesh][field]) for i, variant in enumerate(variants)
                        if field in runs[variant, mesh]]
            if selected:
                write_figure(stage / filename, field, selected, reference[field], mesh)
        for filename in ("validation.csv", "mesh-convergence.csv", *FIGURES.values()):
            target = args.output / filename
            if (stage / filename).exists():
                (stage / filename).replace(target)
                print(target)
            else:
                target.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
