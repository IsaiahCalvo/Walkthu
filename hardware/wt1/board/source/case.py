"""WT-1 case, v0.3: a card (about 52.6 x 92.3 x 7.7 mm). Battery beside the board instead of under it.
Frame: board coordinates (x right, y down the board drawing), z up from the back of the card.
v0.3: 0.5 mm thicker (the cell bay goes from 5.3 to 5.8 mm so the pouch has room to swell), USB-C opening moved with the
connector, sealed vent chamber with a membrane seat over the pressure and humidity sensors, light-sensor window,
locating ring for the vibration motor, flat patch for the pairing QR label. Usage: case.py [out-dir]"""
import cadquery as cq, os, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else "out/case"
WALL = 1.2; FLOOR = 1.0; LID = 0.9; R = 6.0
BAT = dict(x0=-5.5, x1=44.5, y0=49.4, y1=83.4, t=5.8)   # 503450 cell: 5.0 + 0.2 tolerance + 0.5 swell room + 0.1 foam pad
X0, X1 = BAT["x0"] - WALL - 0.2, 44.55 + WALL            # USB-C front sits against the right wall
Y0, Y1 = -5.7 - 0.4 - WALL, BAT["y1"] + 0.4 + WALL
H = FLOOR + BAT["t"] + LID                                # 7.7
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
rib = rib.cut(cq.Workplane("XY").center(19.5, 48.9).rect(7, 2).extrude(H))
body = body.union(rib)
HOLES = [(3.2, 3.2), (3.2, 44.8)]
for x, y in HOLES:   # board standoffs + M1.6 screw pilot
    body = body.union(cq.Workplane("XY").workplane(offset=FLOOR).center(x, y).circle(2.0).extrude(Z_BOARD - FLOOR))
    body = body.cut(cq.Workplane("XY").workplane(offset=0.4).center(x, y).circle(0.65).extrude(H))
for x, y in [(42.5, 2.0), (42.5, 46.5), (22, 47.3)]:     # extra board rests
    body = body.union(cq.Workplane("XY").workplane(offset=FLOOR).center(x, y).rect(2, 2).extrude(Z_BOARD - FLOOR))
# right wall: USB-C (J1 centre y=32.5, ~1.6 above board top) and power slide (SW1 y=15)
body = body.cut(cq.Workplane("YZ", origin=(X1 - WALL - 0.5, 0, 0)).center(32.5, Z_TOP + 1.6).slot2D(9.4, 3.6, 90).extrude(WALL + 2))
body = body.cut(cq.Workplane("YZ", origin=(X1 - WALL - 0.5, 0, 0)).center(15, Z_TOP + 0.7).rect(5.0, 1.8).extrude(WALL + 2))
# mic port under U8 (port at 14.5, 25.3) and a lanyard slot at the battery end
body = body.cut(cq.Workplane("XY").workplane(offset=-0.1).center(14.5, 25.31).circle(0.6).extrude(FLOOR + 0.5))
# flat patch on the back for the pairing QR label (14 x 14 mm sticker or laser mark), over the battery bay
body = body.cut(cq.Workplane("XY").workplane(offset=-0.1).center(cx + 8, 66).rect(14.4, 14.4).extrude(0.25))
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
# light windows: battery bar (D3-D5) + status (D2) on the top edge, charge light D1 (22.1, 29.4), light sensor U12 (4.0, 26.8);
# thin 0.3 mm skin left so light glows through (print the lid in a light-passing plastic, or fit a clear plug at U12)
for (x, y, d) in [(33.6, 3.6, 1.3), (36.0, 3.6, 1.3), (38.4, 3.6, 1.3), (41.0, 3.6, 1.3), (22.1, 29.4, 1.3), (4.0, 26.8, 2.2)]:
    lid = lid.cut(cq.Workplane("XY").workplane(offset=Z_IN - 0.1).center(x, y).circle(d / 2).extrude(LID - 0.2))
# vent chamber over the pressure sensor U7 (11.6, 40.6) and humidity sensor U11 (15.6, 40.6): a wall from the lid down to
# 0.5 mm above the board (a 0.5 mm foam gasket closes the gap), so squeezing the card cannot change the air the sensors see.
VX, VY = 13.5, 40.6
wall = (cq.Workplane("XY").workplane(offset=Z_TOP + 0.5).center(VX, VY).rect(7.8, 3.4).extrude(Z_IN - Z_TOP - 0.5 + 0.05)
        .cut(cq.Workplane("XY").workplane(offset=Z_TOP + 0.5).center(VX, VY).rect(6.6, 2.2).extrude(Z_IN - Z_TOP)))
lid = lid.union(wall)
# two 0.8 mm vent holes to the outside, and a 0.25 mm seat on the inside of the lid for a 6 x 2 mm stick-on ePTFE membrane
lid = lid.cut(cq.Workplane("XY").workplane(offset=Z_IN - 0.05).center(VX, VY).rect(6.2, 2.0).extrude(0.3))
for (x, y, d) in [(VX - 0.8, VY, 0.8), (VX + 0.8, VY, 0.8)]:
    lid = lid.cut(cq.Workplane("XY").center(x, y).circle(d / 2).extrude(H + 1))
# boot pinhole (SW2 36.0, 20.4)
lid = lid.cut(cq.Workplane("XY").center(36.0, 20.4).circle(0.6).extrude(H + 1))
# locating ring for the 8 mm coin vibration motor, stuck to the inside of the lid over the motor driver (centre 36, 13.2)
lid = lid.union(cq.Workplane("XY").workplane(offset=Z_IN - 0.8).center(36.0, 13.2).circle(4.8).circle(4.2).extrude(0.8 + 0.05)
                .cut(cq.Workplane("XY").workplane(offset=Z_IN - 0.9).center(36.0, 17.5).rect(3, 3).extrude(1.0)))   # gap for the wires
# shallow wordmark
try:
    txt = cq.Workplane("XY").workplane(offset=H - 0.25).center(cx + 4, 66).text("walkthru", 5.2, 0.4, kind="bold", halign="center", valign="center")
    txt = txt.mirror("XZ", (cx + 4, 66, 0))   # renders and prints read the right way once y is flipped to "up"
    lid = lid.cut(txt)
except Exception as e:
    print("text skipped:", e)
os.makedirs(OUT, exist_ok=True)
for name, obj in [("wt1-card-base", base), ("wt1-card-lid", lid)]:
    cq.exporters.export(obj, f"{OUT}/{name}.step"); cq.exporters.export(obj, f"{OUT}/{name}.stl", tolerance=0.02, angularTolerance=0.1)
print(f"clear height over the board {Z_IN - Z_TOP:.1f} mm (module 3.1, USB-C 3.2, battery plug 2.9, motor 2.7 over 1.3 mm parts = 4.0)")
print(f"outer {Wd:.1f} x {L:.1f} x {H:.1f} mm; seam z={SPLIT:.1f}; board bay {44}x{48}, battery bay {BAT['x1']-BAT['x0']}x{BAT['y1']-BAT['y0']}")
