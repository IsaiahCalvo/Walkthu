"""The made-up test building: two Floors, same layout, 40 x 24 m. Metres, page frame (x right, y down)."""
W, H = 40.0, 24.0
FLOOR_HEIGHT = 4.0
PX_PER_M = 36.0
PAGE_W, PAGE_H = 1600, 960
ORIGIN_PX = (80.0, 48.0)

def _wall_with_doors(x1, y1, x2, y2, doors):
    """horizontal or vertical wall split by door gaps (centre, width 1.0)"""
    segs = []
    if y1 == y2:
        cuts = sorted(doors); a = x1
        for c in cuts:
            segs.append((a, y1, c - 0.5, y1)); a = c + 0.5
        segs.append((a, y1, x2, y2))
    else:
        cuts = sorted(doors); a = y1
        for c in cuts:
            segs.append((x1, a, x1, c - 0.5)); a = c + 0.5
        segs.append((x1, a, x2, y2))
    return segs

def walls():
    w = []
    w += [(0, 0, W, 0), (W, 0, W, H), (W, H, 0, H), (0, H, 0, 0)]
    w += _wall_with_doors(0, 10, W, 10, [4, 12, 20, 28, 35.5])     # corridor north wall
    w += _wall_with_doors(0, 13, W, 13, [5, 15, 25, 35])           # corridor south wall
    for x in (8, 16, 24, 32):
        w.append((x, 0, x, 10))
    for x in (10, 20, 30):
        w.append((x, 13, x, H))
    w.append((36, 2.5, 36, 8.5))       # stair centre wall (switchback)
    w.append((2.2, 10, 2.2, 10.6)); w.append((2.2, 12.4, 2.2, 13))   # elevator door frame
    return [tuple(float(v) for v in s) for s in w]

STAIRS = {"x": [32, 40], "y": [0, 10]}
ELEVATOR = {"x": [0, 2.2], "y": [10, 13]}

# Wi-Fi access points: (floor, x, y, name)
APS = [(0, 5, 5), (0, 20, 5), (0, 35, 18), (0, 12, 18), (0, 28, 11.5), (0, 37, 5), (0, 2, 20),
       (1, 6, 18), (1, 18, 5), (1, 33, 18), (1, 24, 11.5), (1, 12, 5), (1, 38, 21), (1, 30, 4)]

def to_pct(x, y):
    return (ORIGIN_PX[0] + x * PX_PER_M) / PAGE_W, (ORIGIN_PX[1] + y * PX_PER_M) / PAGE_H

def plan_svg(floor_name):
    ox, oy = ORIGIN_PX; s = PX_PER_M
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{PAGE_W}" height="{PAGE_H}" viewBox="0 0 {PAGE_W} {PAGE_H}">',
           f'<rect width="{PAGE_W}" height="{PAGE_H}" fill="#ffffff"/>']
    # stairs hatch and elevator box
    sx0, sy0 = ox + 32 * s, oy
    for i in range(12):
        y = oy + 1 + i * 0.75 * s
        if y < oy + 10 * s - 4:
            out.append(f'<line x1="{ox+33*s}" y1="{y:.1f}" x2="{ox+39.5*s}" y2="{y:.1f}" stroke="#cbd5e1" stroke-width="2"/>')
    out.append(f'<rect x="{ox+0.2*s}" y="{oy+10.3*s}" width="{1.8*s}" height="{2.4*s}" fill="none" stroke="#64748b" stroke-width="2"/>')
    out.append(f'<line x1="{ox+0.2*s}" y1="{oy+10.3*s}" x2="{ox+2*s}" y2="{oy+12.7*s}" stroke="#64748b" stroke-width="2"/>')
    out.append(f'<line x1="{ox+2*s}" y1="{oy+10.3*s}" x2="{ox+0.2*s}" y2="{oy+12.7*s}" stroke="#64748b" stroke-width="2"/>')
    for (x1, y1, x2, y2) in walls():
        out.append(f'<line x1="{ox+x1*s:.1f}" y1="{oy+y1*s:.1f}" x2="{ox+x2*s:.1f}" y2="{oy+y2*s:.1f}" stroke="#0f172a" stroke-width="6" stroke-linecap="square"/>')
    labels = [(4, 5, "101"), (12, 5, "102"), (20, 5, "103"), (28, 5, "104"), (36.5, 9.2, "Stair"),
              (5, 19, "111"), (15, 19, "112"), (25, 19, "113"), (35, 19, "114"), (1.1, 11.6, "Elev")]
    for x, y, t in labels:
        name = t if not t[0].isdigit() else (t if floor_name.endswith("1") else "2" + t[1:])
        out.append(f'<text x="{ox+x*s:.0f}" y="{oy+y*s:.0f}" text-anchor="middle" font-family="Arial" font-size="22" fill="#475569">{name}</text>')
    out.append(f'<text x="{ox}" y="{oy-14}" font-family="Arial" font-size="26" fill="#0f172a">Test building, {floor_name}  (scale 1 m = {s:.0f} px)</text>')
    out.append('</svg>')
    return "\n".join(out)
