"""A one-Floor school, 80 x 50 m: an 80 m corridor, classrooms both sides, a cross corridor to the
south entrance and a 30 x 24 m gym (open space, nothing to hold the path). Long walk, about 12 minutes."""
from bld_common import wall_with_doors, make_page, svg
W, H = 80.0, 50.0
FLOOR_HEIGHT = 4.0
FLOORS = 1
PX_PER_M = 18.0
PAGE_W, PAGE_H, ORIGIN_PX, to_pct = make_page(W, H, PX_PER_M)

def walls():
    w = [(0, 0, W, 0), (W, 0, W, H), (W, H, 0, H), (0, H, 0, 0)]
    w += wall_with_doors(0, 23, W, 23, [5, 15, 25, 35, 45, 55, 65, 75])          # corridor north wall
    w += wall_with_doors(0, 26, 38, 26, [5, 15, 25, 35])                          # corridor south wall, west part
    w += wall_with_doors(41, 26, W, 26, [65], width=2.0)                          # east part: gym double door
    w.append((0, 11, W, 11))                                                      # back of the north classrooms
    for x in range(10, 80, 10): w.append((x, 11, x, 23))
    for x in (10, 20, 30): w.append((x, 26, x, 38))
    w.append((0, 38, 38, 38))
    w += [(38, 26, 38, H), (41, 26, 41, H)]                                       # cross corridor to the entrance
    w.append((50, 26, 50, H))                                                     # gym west wall
    return [tuple(float(v) for v in s) for s in w]

COLUMNS = [(x, y) for x in range(0, 81, 10) for y in (11, 23, 26, 38)]
APS = [(0, 5, 17), (0, 25, 17), (0, 45, 17), (0, 65, 17), (0, 15, 32), (0, 39.5, 40), (0, 65, 38), (0, 78, 24.5), (0, 2, 24.5)]
BEACONS = [(0, 20, 24.5), (0, 60, 24.5)]
START = (39.5, 47.0)
ROUTE = [
    ("pause", 12, "start"),
    ("walk", [(39.5, 47), (39.5, 24.5), (5, 24.5), (5, 23), (5, 17)]),
    ("pause", 18, "node:Camera room 101"),
    ("walk", [(5, 17), (5, 23), (5, 24.5), (25, 24.5), (25, 26), (25, 32)]),
    ("pause", 15, "node:Speaker room 113"),
    ("walk", [(25, 32), (25, 26), (25, 24.5), (65, 24.5), (65, 26), (65, 30), (55, 44), (75, 44)]),
    ("pause", 20, "node:Gym camera|mark"),
    ("walk", [(75, 44), (75, 30), (60, 36), (65, 28), (65, 26), (65, 24.5), (75, 24.5), (75, 23), (75, 17)]),
    ("pause", 15, "node:Reader room 108"),
    ("walk", [(75, 17), (75, 23), (75, 24.5), (45, 24.5), (45, 23), (45, 15)]),
    ("pause", 12, "node:Clock room 105"),
    ("walk", [(45, 15), (45, 23), (45, 24.5), (39.5, 24.5), (39.5, 47)]),
    ("pause", 10, "end"),
]
LABELS = [(5, 17, "101"), (25, 17, "103"), (45, 17, "105"), (75, 17, "108"), (25, 32, "113"), (65, 40, "Gym"), (39.5, 44, "Entry")]
def plan_svg(name): return svg(walls(), PAGE_W, PAGE_H, ORIGIN_PX, PX_PER_M, f"School, {name}", LABELS)
