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


def read_triangles(path):
    # COMSOL writes its table metadata in lines beginning with %.
    with path.open(encoding="utf-8-sig") as stream:
        first = next(line for line in stream if line.strip() and not line.startswith("%"))
    delim = "," if "," in first else None
    values = np.loadtxt(path, delimiter=delim, comments="%", encoding="utf-8-sig", ndmin=2)
    if values.shape[1] != 9 or not np.isfinite(values).all():
        raise ValueError("Expected nine finite nodal coordinates and temperatures per triangle")
    return values.reshape(-1, 3, 3)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("field", type=Path)
    ap.add_argument("output", type=Path)
    ap.add_argument("--subtract", type=Path, help="subtract temperatures on the identical exported element mesh")
    args = ap.parse_args()
    elements = read_triangles(args.field)
    interval, cmap, label = 25, "inferno", "Vypočtená teplota oceli [K]"
    if args.subtract:
        reference = read_triangles(args.subtract)
        if not np.array_equal(elements[:, :, :2], reference[:, :, :2]):
            raise ValueError("Temperature differences require matching triangle vertices in the same order")
        elements[:, :, 2] -= reference[:, :, 2]
        interval, cmap, label = 10, "viridis", "Teplotní rozdíl v oceli [K]"
    nodes, connectivity = np.unique(elements.reshape(-1, 3), axis=0, return_inverse=True)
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
    vmin = interval*np.floor(temp.min()/interval)
    vmax = max(vmin+interval, interval*np.ceil(temp.max()/interval))
    levels = np.linspace(vmin, vmax, 81)
    filled = ax.tricontourf(mesh, temp, levels=levels, cmap=cmap, norm=Normalize(vmin, vmax))
    ax.tricontour(mesh, temp, levels=np.arange(vmin+interval, vmax, interval),
                  colors="#ffffff", alpha=.38, linewidths=.5)
    for cx, cy, r in holes:
        ax.add_patch(Circle(rotate(cx, cy), r, fc="#f3f5ef", ec="#354641", lw=.5))
    ax.set_xlim(px.min()-5, px.max()+5)
    ax.set_ylim(py.min()-5, py.max()+5)
    ax.axis("off")
    bar = fig.colorbar(filled, ax=ax, orientation="horizontal", fraction=.06, aspect=55,
                       pad=.02, shrink=.53, ticks=np.arange(vmin, vmax+1, 2*interval))
    bar.set_label(label, labelpad=5)
    bar.outline.set_linewidth(.5)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(args.output, dpi=160, bbox_inches="tight", pad_inches=.18)
    plt.close(fig)


if __name__ == "__main__":
    main()
