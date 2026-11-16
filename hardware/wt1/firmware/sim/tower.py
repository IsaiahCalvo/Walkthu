"""A small office tower plate, 30 x 30 m, three Floors: a core in the middle (elevator and stairs),
a ring corridor, offices around it. Elevator up two Floors, stairs down one."""
from bld_common import wall_with_doors, make_page, svg
W, H = 30.0, 30.0
FLOOR_HEIGHT = 4.0
FLOORS = 3
PX_PER_M = 30.0
PAGE_W, PAGE_H, ORIGIN_PX, to_pct = make_page(W, H, PX_PER_M)

def walls():
    w = [(0, 0, W, 0), (W, 0, W, H), (W, H, 0, H), (0, H, 0, 0)]
    # core 11..19
    w += wall_with_doors(11, 11, 11, 19, [15]); w += wall_with_doors(19, 11, 19, 19, [15])
    w += [(11, 11, 19, 11), (11, 19, 19, 19)]
    w.append((15, 11, 15, 19))                                   # elevator | stairs
    # ring corridor outer wall 8..22
    w += wall_with_doors(8, 8, 22, 8, [15]); w += wall_with_doors(8, 22, 22, 22, [15])
    w += wall_with_doors(8, 8, 8, 22, [15]); w += wall_with_doors(22, 8, 22, 22, [15])
    # office partitions to the outside
    w += [(0, 8, 8, 8), (0, 22, 8, 22), (22, 8, 30, 8), (22, 22, 30, 22)]
    return [tuple(float(v) for v in s) for s in w]

ELEVATOR = {"x": [11, 15], "y": [11, 19]}
STAIRS = {"x": [15, 19], "y": [11, 19]}
COLUMNS = [(x, y) for x in (0, 8, 22, 30) for y in (0, 8, 22, 30)] + [(11, 11), (19, 11), (11, 19), (19, 19)]
APS = [(f, x, y) for f in range(3) for (x, y) in ((4, 15), (26, 15), (15, 4), (15, 26))]
BEACONS = [(f, 9.5, 9.5) for f in range(3)]
OTHER_FLOOR_NODE = (26.0, 26.0)
START = (9.5, 15.0)
ROUTE = [
    ("pause", 12, "start"),
    ("walk", [(9.5, 15), (11, 15), (13, 15)]),
    ("pause", 5, "elevator_wait"),
    ("elevator", 8.0),
    ("pause", 3, "elevator_arrive"),
    ("walk", [(13, 15), (11, 15), (9.5, 15), (9.5, 9.5), (20.5, 9.5), (20.5, 15), (22, 15), (26, 15)]),
    ("pause", 18, "node:Reader suite 300"),
    ("walk", [(26, 15), (22, 15), (20.5, 15), (20.5, 20.5), (15, 20.5), (15, 22), (15, 26)]),
    ("pause", 15, "node:Camera suite 320|mark"),
    ("walk", [(15, 26), (15, 22), (15, 20.5), (20.5, 20.5), (20.5, 15), (19, 15), (17.8, 15), (17.8, 17.5)]),
    ("stairs", [(17.8, 17.5), (16.2, 17.5)], 8.0, 6.0),
    ("walk", [(16.2, 17.5), (16.2, 12.5)]),
    ("stairs", [(16.2, 12.5), (17.8, 12.5)], 6.0, 4.0),
    ("walk", [(17.8, 12.5), (17.8, 15), (19, 15), (20.5, 15), (20.5, 9.5), (15, 9.5), (15, 8), (15, 4)]),
    ("pause", 8, "node_other_floor:Panel on Floor 1 (customer remark)"),
    ("pause", 12, "node:Camera suite 210"),
    ("walk", [(15, 4), (15, 8), (15, 9.5), (9.5, 9.5), (9.5, 15), (8, 15), (4, 15)]),
    ("pause", 12, "end"),
]
def plan_svg(name): return svg(walls(), PAGE_W, PAGE_H, ORIGIN_PX, PX_PER_M, f"Office tower, {name}", [(13, 15.3, "Elev"), (17, 15.3, "Stair")])
