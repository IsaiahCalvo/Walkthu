"""A test building made from wall lines pulled off a real plan (BUILDING=from_walls PLAN_JSON=walls.json).
The JSON holds {"walls": [[x1,y1,x2,y2],...] in metres, optional "outline": [[x,y],...], optional "seed"}.
A walk is planned through the free space: a few far-apart stops, shortest way between them that keeps
clear of walls, a pause and a Node at each stop. Customer plans stay outside the repo; only this code lives here."""
import heapq, json, math, os, random
from bld_common import make_page, svg

_d = json.load(open(os.environ["PLAN_JSON"]))
_w = [tuple(float(v) for v in w) for w in _d["walls"]]
_x0 = min(min(w[0], w[2]) for w in _w); _y0 = min(min(w[1], w[3]) for w in _w)
_W = [(a - _x0, b - _y0, c - _x0, d - _y0) for a, b, c, d in _w]
W = max(max(w[0], w[2]) for w in _W); H = max(max(w[1], w[3]) for w in _W)
FLOOR_HEIGHT = 4.0; FLOORS = 1
PX_PER_M = max(6.0, min(30.0, 1600.0 / max(W, H)))
PAGE_W, PAGE_H, ORIGIN_PX, to_pct = make_page(W, H, PX_PER_M)
def walls(): return list(_W)

# ---- free-space grid ----
C = 0.25; CLEAR = float(os.environ.get("PLAN_CLEAR", "0.35"))
NX, NY = int(W / C) + 1, int(H / C) + 1
blocked = bytearray(NX * NY)
def _mark(x1, y1, x2, y2):
    n = int(math.hypot(x2 - x1, y2 - y1) / (C / 2)) + 1; r = int(math.ceil(CLEAR / C))
    for i in range(n + 1):
        cx, cy = int((x1 + (x2 - x1) * i / n) / C), int((y1 + (y2 - y1) * i / n) / C)
        for dx in range(-r, r + 1):
            for dy in range(-r, r + 1):
                if 0 <= cx + dx < NX and 0 <= cy + dy < NY and dx * dx + dy * dy <= r * r + 1: blocked[(cy + dy) * NX + cx + dx] = 1
for w in _W: _mark(*w)
_poly = [(p[0] - _x0, p[1] - _y0) for p in _d["outline"]] if _d.get("outline") else None
def _inside(x, y):
    if not _poly: return 1 < x < W - 1 and 1 < y < H - 1
    ins = False
    for i in range(len(_poly)):
        (xi, yi), (xj, yj) = _poly[i], _poly[i - 1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: ins = not ins
    return ins
for j in range(NY):
    for i in range(NX):
        if not blocked[j * NX + i] and not _inside(i * C, j * C): blocked[j * NX + i] = 1
# biggest connected free region
comp = [0] * (NX * NY); sizes = {}; cid = 0
for s in range(NX * NY):
    if blocked[s] or comp[s]: continue
    cid += 1; comp[s] = cid; st = [s]; n = 0
    while st:
        u = st.pop(); n += 1; ux, uy = u % NX, u // NX
        for vx, vy in ((ux + 1, uy), (ux - 1, uy), (ux, uy + 1), (ux, uy - 1)):
            if 0 <= vx < NX and 0 <= vy < NY:
                v = vy * NX + vx
                if not blocked[v] and not comp[v]: comp[v] = cid; st.append(v)
    sizes[cid] = n
_big = max(sizes, key=sizes.get); FREE_M2 = sizes[_big] * C * C
_cells = [s for s in range(NX * NY) if comp[s] == _big]
def _astar(a, b):
    bx, by = b % NX, b // NX; openq = [(0, a)]; g = {a: 0.0}; came = {}
    while openq:
        _, u = heapq.heappop(openq)
        if u == b: break
        ux, uy = u % NX, u // NX
        for dx, dy, c in ((1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)):
            vx, vy = ux + dx, uy + dy
            if not (0 <= vx < NX and 0 <= vy < NY): continue
            v = vy * NX + vx
            if blocked[v] or (dx and dy and (blocked[uy * NX + vx] or blocked[vy * NX + ux])): continue
            ng = g[u] + c
            if ng < g.get(v, 1e18): g[v] = ng; came[v] = u; heapq.heappush(openq, (ng + math.hypot(vx - bx, vy - by), v))
    path = [b]
    while path[-1] != a: path.append(came[path[-1]])
    return path[::-1]
def _los(a, b):
    ax, ay, bx, by = a % NX, a // NX, b % NX, b // NX; n = int(max(abs(bx - ax), abs(by - ay)) * 2) + 1
    return all(not blocked[int(round(ay + (by - ay) * i / n)) * NX + int(round(ax + (bx - ax) * i / n))] for i in range(n + 1))
def _pull(path):
    out = [path[0]]; i = 0
    while i < len(path) - 1:
        j = len(path) - 1
        while j > i + 1 and not _los(path[i], path[j]): j -= 1
        out.append(path[j]); i = j
    return out
_r = random.Random(int(_d.get("seed", 1)))
_stops = [_r.choice(_cells)]
NSTOPS = int(os.environ.get("PLAN_STOPS", "6"))
while len(_stops) < NSTOPS:  # far apart: best of 30 random picks each time
    _stops.append(max((_r.choice(_cells) for _ in range(30)), key=lambda c: min(math.hypot(c % NX - s % NX, c // NX - s // NX) for s in _stops)))
_stops.append(_stops[0])
_pt = lambda c: (round((c % NX) * C, 2), round((c // NX) * C, 2))
START = _pt(_stops[0])
ROUTE = [("pause", 12, "start")]
for k in range(len(_stops) - 1):
    ROUTE.append(("walk", [_pt(c) for c in _pull(_astar(_stops[k], _stops[k + 1]))]))
    last = k == len(_stops) - 2
    ROUTE.append(("pause", 10 if last else 15, "end" if last else f"node:Device {k + 1}" + ("|mark" if k == NSTOPS // 2 else "")))
_step = max(8.0, max(W, H) / 5)
COLUMNS = [(x * _step, y * _step) for x in range(int(W / _step) + 1) for y in range(int(H / _step) + 1)]
APS = [(0, _pt(c)[0], _pt(c)[1]) for c in (_r.choice(_cells) for _ in range(8))]
BEACONS = [(0, _pt(c)[0], _pt(c)[1]) for c in (_r.choice(_cells) for _ in range(2))]
def plan_svg(name): return svg(_W, PAGE_W, PAGE_H, ORIGIN_PX, PX_PER_M, f"Real plan, {name}")
