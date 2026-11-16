"""WT-1 case, v0.2: a card (about 52 x 92 x 7.2 mm). Battery beside the board instead of under it.
Frame: board coordinates (x right, y down the board drawing), z up from the back of the card."""
import cadquery as cq, os
WALL = 1.2; FLOOR = 1.0; LID = 0.9; R = 6.0
BAT = dict(x0=-5.5, x1=44.5, y0=49.4, y1=83.4, t=5.3)   # 503450 cell (5.0 mm) + 0.3 swell room
X0, X1 = BAT["x0"] - WALL - 0.2, 44.55 + WALL            # USB-C front sits against the right wall
Y0, Y1 = -5.7 - 0.4 - WALL, BAT["y1"] + 0.4 + WALL
H = FLOOR + BAT["t"] + LID                                # 7.2
Z_BOARD = FLOOR + 0.3                                     # board underside (only flat test pads below)
Z_TOP = Z_BOARD + 0.8
Z_IN = H - LID
SPLIT = Z_TOP + 0.6
cx, cy, Wd, L = (X0 + X1) / 2, (Y0 + Y1) / 2, X1 - X0, Y1 - Y0

shell = cq.Workplane("XY").center(cx, cy).rect(Wd, L).extrude(H).edges("|Z").fillet(R).faces(">Z or <Z").edges().fillet(1.6)
inner = cq.Workplane("XY").workplane(offset=FLOOR).center(cx, cy).rect(Wd - 2 * WALL, L - 2 * WALL).extrude(H - FLOOR - LID).edges("|Z").fillet(R - WALL)
body = shell.cut(inner)
# divider rib between board bay and battery bay (keeps the cell off the parts), with a gap for the wires at J2
rib = cq.Workplane("XY").workplane(offset=FLOOR).center(cx, 48.9).rect(Wd - 2 * WALL, 0.8).extrude(Z_IN - FLOOR)
rib = rib.cut(cq.Workplane("XY").center(22, 48.9).rect(7, 2).extrude(H))
body = body.union(rib)
HOLES = [(3.2, 3.2), (3.2, 44.8)]
for x, y in HOLES:   # board standoffs + M1.6 screw pilot
    body = body.union(cq.Workplane("XY").workplane(offset=FLOOR).center(x, y).circle(2.0).extrude(Z_BOARD - FLOOR))
    body = body.cut(cq.Workplane("XY").workplane(offset=0.4).center(x, y).circle(0.65).extrude(H))
for x, y in [(42.5, 2.0), (42.5, 46.5), (22, 47.3)]:     # extra board rests
    body = body.union(cq.Workplane("XY").workplane(offset=FLOOR).center(x, y).rect(2, 2).extrude(Z_BOARD - FLOOR))
# right wall: USB-C (J1 centre y=36, ~1.6 above board top) and power slide (SW1 y=15)
body = body.cut(cq.Workplane("YZ", origin=(X1 - WALL - 0.5, 0, 0)).center(36, Z_TOP + 1.6).slot2D(9.4, 3.6, 90).extrude(WALL + 2))
body = body.cut(cq.Workplane("YZ", origin=(X1 - WALL - 0.5, 0, 0)).center(15, Z_TOP + 0.7).rect(5.0, 1.8).extrude(WALL + 2))
# mic port under U8 (port at 14.5, 26.7) and a lanyard slot at the battery end
body = body.cut(cq.Workplane("XY").workplane(offset=-0.1).center(14.5, 26.71).circle(0.6).extrude(FLOOR + 0.5))
body = body.cut(cq.Workplane("XY").workplane(offset=-0.1).center(X0 + 4.2, Y1 - 4.2).slot2D(6, 2.4, 45).extrude(H + 1))

cut_hi = cq.Workplane("XY").workplane(offset=SPLIT).center(cx, cy).rect(Wd + 10, L + 10).extrude(H)
base = body.cut(cut_hi); lid = body.intersect(cut_hi)
lip = (cq.Workplane("XY").workplane(offset=SPLIT - 1.0).center(cx, cy).rect(Wd - 2 * WALL - 0.1, L - 2 * WALL - 0.1).extrude(1.0).edges("|Z").fillet(R - WALL)
       .cut(cq.Workplane("XY").workplane(offset=SPLIT - 1.0).center(cx, cy).rect(Wd - 2 * WALL - 1.4, L - 2 * WALL - 1.4).extrude(1.0).edges("|Z").fillet(R - WALL - 0.7)))
lid = lid.union(lip)
# lid posts press the board onto its standoffs (screws from the back)
for x, y in HOLES:
    lid = lid.union(cq.Workplane("XY").workplane(offset=Z_TOP + 0.05).center(x, y).circle(1.8).extrude(Z_IN - Z_TOP))
    lid = lid.cut(cq.Workplane("XY").workplane(offset=Z_TOP).center(x, y).circle(0.7).extrude(2.5))
# the button: a round flexure pad over SW3 (6.5, 33), 9 mm, with a ring of light-pipe-free cut and a nub
bx, by = 6.5, 33.0
ring = cq.Workplane("XY").workplane(offset=Z_IN - 0.1).center(bx, by).circle(5.0).circle(4.4).extrude(LID + 0.3)
bridge = cq.Workplane("XY").workplane(offset=Z_IN - 0.1).center(bx - 4.7, by).rect(1.0, 3.0).extrude(LID + 0.3)
lid = lid.cut(ring.cut(bridge))
lid = lid.union(cq.Workplane("XY").workplane(offset=Z_TOP + 2.5).center(bx, by).circle(1.2).extrude(Z_IN - Z_TOP - 2.5 + 0.05))
lid = lid.cut(cq.Workplane("XY").workplane(offset=H - 0.3).center(bx, by).sphere(6).translate((0, 0, 5.8)))  # soft dish
# light windows: battery bar (D3-D5) + status (D2) on the top edge, charge light D1; thin 0.3 mm skin left so light glows through
for (x, y, d) in [(33.6, 3.6, 1.3), (36.0, 3.6, 1.3), (38.4, 3.6, 1.3), (41.0, 3.6, 1.3), (30.0, 45.6, 1.3)]:
    lid = lid.cut(cq.Workplane("XY").workplane(offset=Z_IN - 0.1).center(x, y).circle(d / 2).extrude(LID - 0.2))
# boot pinhole (SW2 5,21), pressure vent over the barometer (U7 6,40.5)
for (x, y, d) in [(5.0, 21.0, 1.2), (6.0, 40.5, 0.8), (7.2, 40.5, 0.8)]:
    lid = lid.cut(cq.Workplane("XY").center(x, y).circle(d / 2).extrude(H + 1))
# shallow wordmark
try:
    txt = cq.Workplane("XY").workplane(offset=H - 0.25).center(cx + 4, 66).text("walkthru", 5.2, 0.4, kind="bold", halign="center", valign="center")
    txt = txt.mirror("XZ", (cx + 4, 66, 0))   # renders and prints read the right way once y is flipped to "up"
    lid = lid.cut(txt)
except Exception as e:
    print("text skipped:", e)
os.makedirs("out/case", exist_ok=True)
for name, obj in [("wt1-card-base", base), ("wt1-card-lid", lid)]:
    cq.exporters.export(obj, f"out/case/{name}.step"); cq.exporters.export(obj, f"out/case/{name}.stl", tolerance=0.02, angularTolerance=0.1)
print(f"outer {Wd:.1f} x {L:.1f} x {H:.1f} mm; seam z={SPLIT:.1f}; board bay {44}x{48}, battery bay {BAT['x1']-BAT['x0']}x{BAT['y1']-BAT['y0']}")
