"""Build or solve one C3X realization with the local COMSOL 6.4 installation."""
import argparse
import csv
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

CASE = Path(__file__).resolve().parents[1]
DATA = CASE / "data"
LEVELS = {
    # Bulk and wall tangential size [m], first prism height [m], layers and growth
    "coarse": (0.006, 0.00135, 3.0e-6, 18, 1.27),
    "medium": (0.004, 0.00084, 2.0e-6, 23, 1.22),
    "fine": (0.0028, 0.00052, 1.4e-6, 28, 1.19),
}


def csv_rows(filename):
    with (DATA / filename).open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def array(rows):
    return "{" + ",\n".join("{" + ",".join(map(str, row)) + "}" for row in rows) + "}"


def probe_position(profile, side, fraction, chord):
    x = fraction * chord
    if side == "leading_edge" or x <= min(p[0] for p in profile):
        return min(profile, key=lambda pt: pt[0])
    crossings = []
    for (x1, y1), (x2, y2) in zip(profile, profile[1:] + profile[:1]):
        if x1 != x2 and min(x1, x2) <= x <= max(x1, x2):
            crossings.append(y1 + (x - x1) * (y2 - y1) / (x2 - x1))
    if not crossings:
        raise ValueError(f"Missing {side} location at x/c={fraction}")
    return x, (max if side == "suction" else min)(crossings)


def configuration(args, target):
    profile = [tuple(float(v) * 0.001 for v in line.split())
               for line in (DATA / "profile-xy-mm.txt").read_text().splitlines() if line.strip()]
    cooling = [[float(row[key]) * (0.001 if key.endswith("_mm") else 1.0)
                for key in ("x_flexcompute_mm", "y_flexcompute_mm", "diameter_mm", "T_bulk_K", "h_W_m2K")]
               for row in csv_rows("run158-cooling.csv")]
    params = [line.split(maxsplit=1) for line in (DATA / "run158-parameters.txt").read_text().splitlines() if line.strip()]
    chord = float(dict(params)["cax_c3x"].split("[")[0]) * 0.001
    probes = sorted({(r["side"], r["x_over_axial_chord"]) for name in ("run158-wall.csv", "run158-pressure.csv")
                     for r in csv_rows(name)})
    sides = {"pressure": -1, "leading_edge": 0, "suction": 1}
    coords = [[float(x) * chord, sides[side]] for side, x in probes]
    bulk, wall, first, count, growth = LEVELS[args.mesh]
    fields = [
        f"static final String VARIANT={json.dumps(args.variant)}, LEVEL={json.dumps(args.mesh)}, MODE={json.dumps(args.mode)};",
        f"static final String OUT={json.dumps(target.as_posix())};",
        f"static final String SEED={json.dumps(args.seed.resolve().as_posix() if args.seed else '')};",
        f"static final boolean WARMUP={str(args.warmup).lower()};",
        f"static final boolean NEWTON={str(args.newton).lower()};",
        f"static final boolean GAMMA_RAMP={str(args.gamma_continuation).lower()};",
        f"static final double BULK={bulk}, WALL={wall}, FIRST={first}, GROWTH={growth};",
        f"static final int LAYERS={count};",
        f"static final double[][] PROFILE={array(profile)}, HOLES={array(cooling)}, PROBES={array(coords)};",
        "static final String[][] PARAM=" + array([[json.dumps(k), json.dumps(v)] for k, v in params]) + ";",
    ]
    return "\n".join(fields), probes


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--variant", choices=("adiabatic", "sst", "transition"), default="sst")
    ap.add_argument("--mesh", choices=LEVELS, default="coarse")
    ap.add_argument("--mode", choices=("build", "solve", "post", "archive"), default="solve")
    ap.add_argument("--output", type=Path, default=CASE / "results")
    ap.add_argument("--comsol", type=Path, default=Path(os.environ.get("COMSOL_ROOT", r"C:\Program Files\COMSOL\COMSOL64\Multiphysics")))
    ap.add_argument("--cores", type=int, default=6)
    ap.add_argument("--seed", type=Path, help="converged coupled SST solved.mph for mesh refinement or transition initialization")
    ap.add_argument("--warmup", action="store_true", help="time-dependent initialization of the transition model before the steady solve")
    ap.add_argument("--newton", action="store_true", help="fully coupled damped Newton iteration for a seeded steady solve")
    ap.add_argument("--gamma-continuation", action="store_true", help="release an auxiliary intermittency source to zero for transition initialization")
    args = ap.parse_args()
    out = args.output.resolve() / f"{args.variant}-{args.mesh}"
    if args.seed and (not args.seed.is_file() or args.variant == "adiabatic" or args.seed.resolve().parent == out):
        ap.error("Choose an existing coupled solution from a different run directory.")
    if args.warmup and (not args.seed or args.variant != "transition"):
        ap.error("--warmup requires a coupled solution and the transition variant")
    if args.newton and not args.seed:
        ap.error("--newton requires a converged initial solution")
    if args.gamma_continuation and (not args.seed or args.variant != "transition"):
        ap.error("--gamma-continuation requires a coupled seed and the transition variant")
    out.mkdir(parents=True, exist_ok=True)
    build = out / "batch"
    build.mkdir(exist_ok=True)
    import msvcrt  # The local COMSOL launcher uses the Windows batch executable.
    with (build / "run.lock").open("a+b") as lock:
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise RuntimeError(f"Another COMSOL job is using {out}") from exc
        try:
            run_batch(args, out, build)
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


def run_batch(args, out, build):
    config, probes = configuration(args, out)
    template = (Path(__file__).parent / "C3X.java.in").read_text(encoding="utf-8")
    (build / "C3X.java").write_text(template.replace("// CASE_INPUTS", config), encoding="utf-8")
    javac = shutil.which("javac")
    if not javac:
        raise RuntimeError("Java JDK with javac is required (17 or 21)")
    subprocess.run([javac, "-proc:none", "--release", "17", "-encoding", "UTF-8", "-cp",
                    str(args.comsol / "apiplugins" / "*"), str(build / "C3X.java")], check=True)
    log = build / f"{args.mode}.log"
    console = build / f"{args.mode}-console.txt"
    prefs, tmp = build / "prefs", build / "tmp"
    prefs.mkdir(exist_ok=True)
    tmp.mkdir(exist_ok=True)
    cmd = [str(args.comsol / "bin" / "win64" / "comsolbatch.exe"), "-np", str(args.cores), "-prefsdir", str(prefs),
           "-tmpdir", str(tmp), "-inputfile", str(build / "C3X.class"), "-nosave", "-batchlog", str(log)]
    print(f"Starting {args.mode}: {args.variant}, {args.mesh}, {log}", flush=True)
    with console.open("w", encoding="utf-8") as stream:
        status = subprocess.run(cmd, stdout=stream, stderr=subprocess.STDOUT).returncode
    combined = console.read_text(encoding="utf-8", errors="replace") + "\n" + log.read_text(encoding="utf-8", errors="replace")
    if status or "C3X_DONE" not in combined:
        print(combined[-7000:], file=sys.stderr)
        raise SystemExit(status or 1)
    if args.mode in ("solve", "post"):
        matches = re.findall(r"^C3X_PROBE ([0-9]+) (\S+) (\S+) (\S+)$", combined, re.MULTILINE)
        readings = {int(idx): (float(t), float(p), float(h)) for idx, t, p, h in matches}
        if set(readings) != set(range(len(probes))) or not all(math.isfinite(v) for row in readings.values() for v in row):
            raise ValueError("COMSOL probe export is incomplete")
        with (build / "next-probes.csv").open("w", newline="", encoding="utf-8") as stream:
            w = csv.writer(stream)
            w.writerow(["variant", "mesh", "side", "x_over_axial_chord", "Tw_K", "p_static_over_p0_in", "h_W_m2K"])
            thermal = {(r["side"], r["x_over_axial_chord"]) for r in csv_rows("run158-wall.csv")}
            pressure = {(r["side"], r["x_over_axial_chord"]) for r in csv_rows("run158-pressure.csv")}
            for idx, (side, x) in enumerate(probes):
                t, p, h = readings[idx]
                tw = t if args.variant != "adiabatic" and (side, x) in thermal else ""
                ps = p if (side, x) in pressure else ""
                if tw != "" or ps != "":
                    w.writerow([args.variant, args.mesh, side, x, tw, ps, h if tw != "" else ""])
        balances = {}
        for line in combined.splitlines():
            if line.startswith(("C3X_BALANCE ", "C3X_HEAT ", "C3X_WALL ", "C3X_METAL ", "C3X_GAMMA ")):
                balances.update({key: float(value) for key, value in
                                 (item.split("=", 1) for item in line.split()[1:])})
        if (not all(math.isfinite(v) for v in balances.values()) or "massIn" not in balances
                or (args.variant != "adiabatic" and "cooling_W_per_m" not in balances)):
            raise ValueError("COMSOL balance export is incomplete")
        (build / "next-checks.json").write_text(json.dumps(balances, indent=2) + "\n", encoding="utf-8")
        (build / "next-checks.json").replace(out / "checks.json")
        (build / "next-probes.csv").replace(out / "probes.csv")
    for line in combined.splitlines():
        if line.startswith("C3X_") and not line.startswith("C3X_PROBE"):
            print(line)
    print(out)


if __name__ == "__main__":
    main()
