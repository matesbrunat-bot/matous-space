"""Plot the COMSOL temperature inside the solid on its exported grid."""
import argparse
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import Normalize
from matplotlib.tri import Triangulation
from matplotlib.patches import Circle
import numpy as np

from run import DATA, csv_rows


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("field", type=Path)
    ap.add_argument("output", type=Path)
    args = ap.parse_args()
    # COMSOL writes its table metadata in lines beginning with %.
    with args.field.open(encoding="utf-8-sig") as stream:
        first = next(line for line in stream if line.strip() and not line.startswith("%"))
    delim = "," if "," in first else None
    values = np.loadtxt(args.field, delimiter=delim, comments="%", encoding="utf-8-sig")
    if values.shape[1] != 9 or not np.isfinite(values).all():
        raise ValueError("Expected nine finite nodal coordinates and temperatures per triangle")
    nodes, connectivity = np.unique(values.reshape(-1, 3), axis=0, return_inverse=True)
    x, y, temp = nodes.T
    triangles = connectivity.reshape(-1, 3)
    profile = np.loadtxt(DATA / "profile-xy-mm.txt")
    outline = np.vstack((profile, profile[0]))
    holes = [(float(row["x_flexcompute_mm"]), float(row["y_flexcompute_mm"]), float(row["diameter_mm"])/2)
             for row in csv_rows("run158-cooling.csv")]
    origin = profile[profile[:, 0].argmin()]
    a = np.deg2rad(59.89)
    def rotate(px, py):
        return (px-origin[0])*np.cos(a) - (py-origin[1])*np.sin(a), (px-origin[0])*np.sin(a)+(py-origin[1])*np.cos(a)
    sx, sy = rotate(x, y)
    mesh = Triangulation(sx, sy, triangles)
    px, py = rotate(outline[:, 0], outline[:, 1])
    fig, ax = plt.subplots(figsize=(10.5, 4.8), layout="constrained")
    fig.set_facecolor("#f3f5ef")
    ax.set_facecolor("#f3f5ef")
    ax.set_aspect("equal")
    vmin = 25*np.floor(temp.min()/25)
    vmax = 25*np.ceil(temp.max()/25)
    levels = np.linspace(vmin, vmax, 81)
    filled = ax.tricontourf(mesh, temp, levels=levels, cmap="inferno", norm=Normalize(vmin, vmax))
    ax.tricontour(mesh, temp, levels=np.arange(vmin+25, vmax, 25),
                  colors="#ffffff", alpha=.38, linewidths=.5)
    for cx, cy, r in holes:
        ax.add_patch(Circle(rotate(cx, cy), r, fc="#f3f5ef", ec="#354641", lw=.5))
    ax.set_xlim(px.min()-5, px.max()+5)
    ax.set_ylim(py.min()-5, py.max()+5)
    ax.axis("off")
    bar = fig.colorbar(filled, ax=ax, orientation="horizontal", fraction=.06, aspect=55,
                       pad=.02, shrink=.53, ticks=np.arange(vmin, vmax+1, 50))
    bar.set_label("Vypočtená teplota oceli [K]", labelpad=5)
    bar.outline.set_linewidth(.5)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(args.output, dpi=160, bbox_inches="tight", pad_inches=.18)
    plt.close(fig)


if __name__ == "__main__":
    main()
