"""A warehouse, 60 x 40 m: one office block in a corner, the rest open. The walker goes up and down
rack aisles that are NOT on the plan, so walls barely help. One Floor."""
from bld_common import wall_with_doors, make_page, svg
W, H = 60.0, 40.0
FLOOR_HEIGHT = 8.0
FLOORS = 1
PX_PER_M = 22.0
PAGE_W, PAGE_H, ORIGIN_PX, to_pct = make_page(W, H, PX_PER_M)

def walls():
    w = [(0, 0, W, 0), (W, 0, W, H), (W, H, 0, H), (0, H, 0, 0)]
    w += wall_with_doors(12, 0, 12, 10, [5])
    w.append((0, 10, 12, 10))
    return [tuple(float(v) for v in s) for s in w]

COLUMNS = [(x, y) for x in range(0, 61, 12) for y in (0, 20, 40)] + [(x, y) for x in (24, 32, 40, 48) for y in range(8, 34, 4)]  # steel racks
APS = [(0, 6, 5), (0, 30, 20), (0, 55, 5), (0, 55, 35), (0, 10, 35)]
BEACONS = []
START = (6.0, 5.0)
ROUTE = [
    ("pause", 12, "start"),
    ("walk", [(6, 5), (12, 5), (16, 5), (20, 5), (20, 35)]),
    ("pause", 15, "node:Camera aisle 1"),
    ("walk", [(20, 35), (28, 35), (28, 5), (36, 5), (36, 35)]),
    ("pause", 15, "node:Camera aisle 3"),
    ("walk", [(36, 35), (44, 35), (44, 5), (55, 5), (55, 35)]),
    ("pause", 18, "node:Dock door reader|mark"),
    ("walk", [(55, 35), (30, 37), (5, 35), (5, 15), (16, 12), (16, 5), (12, 5), (6, 5)]),
    ("pause", 10, "end"),
]
def plan_svg(name): return svg(walls(), PAGE_W, PAGE_H, ORIGIN_PX, PX_PER_M, f"Warehouse, {name}", [(6, 5, "Office"), (35, 20, "Racking (not drawn)")])
