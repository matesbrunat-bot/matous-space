"""Render the experimental cross section in the blade coordinate system."""
import argparse
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import Circle, Polygon
from matplotlib.colors import Normalize
from matplotlib.cm import ScalarMappable

from run import DATA, probe_position


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    p = np.loadtxt(DATA / "profile-xy-mm.txt")
    with (DATA / "run158-cooling.csv").open(encoding="utf-8") as stream:
        holes = list(csv.DictReader(stream))
    with (DATA / "run158-wall.csv").open(encoding="utf-8") as stream:
        points = list(csv.DictReader(stream))
    # Rotate the original NASA X,Y axes so the chord fits a wide figure.
    a = np.deg2rad(59.89)
    rotate = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
    origin = p[p[:, 0].argmin()]
    outline = (p - origin) @ rotate
    fig, ax = plt.subplots(figsize=(10.5, 4.8), layout="constrained")
    fig.set_facecolor("#f3f5ef")
    ax.set_facecolor("#f3f5ef")
    ax.set_aspect("equal")
    ax.add_patch(Polygon(outline, closed=True, fc="#d6dfd7", ec="#344841", lw=1.15, zorder=1))
    for row in holes:
        xy = np.array([float(row["x_flexcompute_mm"]), float(row["y_flexcompute_mm"])])
        cx, cy = (xy - origin) @ rotate
        radius = float(row["diameter_mm"]) / 2
        ax.add_patch(Circle((cx, cy), radius, ec="#405e64", fc="#edf6f4", lw=1, zorder=2))
        ax.text(cx, cy, row["hole_id"], color="#28464a", ha="center", va="center",
                size=min(6.5, 2.7 * radius))
    samples = np.array([probe_position(p.tolist(), row["side"], float(row["x_over_axial_chord"]), 78.16)
                        for row in points])
    xy = (samples - origin) @ rotate
    tw = [float(row["Tw_K"]) for row in points]
    norm = Normalize(25 * np.floor(min(tw)/25), 25 * np.ceil(max(tw)/25))
    ax.scatter(xy[:, 0], xy[:, 1], s=25, c=tw, cmap="inferno", norm=norm,
               edgecolor="#fafbf8", linewidth=.5, zorder=3)
    ax.set_xlim(outline[:, 0].min()-5, outline[:, 0].max()+5)
    ax.set_ylim(outline[:, 1].min()-5, outline[:, 1].max()+5)
    ax.axis("off")
    bar = fig.colorbar(ScalarMappable(norm=norm, cmap="inferno"), ax=ax, orientation="horizontal",
                       fraction=.06, aspect=55, pad=.02, shrink=.53)
    bar.set_label("Teplota povrchu podle termočlánků NASA [K]", labelpad=5)
    bar.outline.set_linewidth(.5)
    bar.ax.tick_params(labelsize=9)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(args.output, dpi=160, bbox_inches="tight", pad_inches=.18)
    plt.close(fig)


if __name__ == "__main__":
    main()
