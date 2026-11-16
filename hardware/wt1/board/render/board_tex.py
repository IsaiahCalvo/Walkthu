# Board texture (top) + part boxes for the Blender scene
import pcbnew, json, matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon
T = pcbnew.ToMM
b = pcbnew.LoadBoard("wt1.kicad_pcb")
fig = plt.figure(figsize=(44 / 25.4 * 2, 48 / 25.4 * 2), dpi=25.4 * 20 / 2)
ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, 44); ax.set_ylim(48, 0); ax.axis("off")
ax.add_patch(plt.Rectangle((0, 0), 44, 48, color="#14161a"))
for t in b.GetTracks():
    if t.GetLayer() != pcbnew.F_Cu: continue
    if isinstance(t, pcbnew.PCB_VIA):
        ax.add_patch(plt.Circle((T(t.GetPosition().x), T(t.GetPosition().y)), 0.3, color="#2a2f36")); continue
    ax.plot([T(t.GetStart().x), T(t.GetEnd().x)], [T(t.GetStart().y), T(t.GetEnd().y)], color="#232830", lw=T(t.GetWidth()) * 20 * 72 / 25.4 * 25.4 / 72 * 1.0, solid_capstyle="round")
parts = []
for f in b.GetFootprints():
    for p in f.Pads():
        if not p.IsOnLayer(pcbnew.F_Cu): continue
        o = p.GetEffectivePolygon().Outline(0)
        ax.add_patch(Polygon([[T(o.CPoint(i).x), T(o.CPoint(i).y)] for i in range(o.PointCount())], color="#c9a64a"))
    if f.GetLayer() == pcbnew.F_Cu and f.GetReference()[0] not in "HT":
        bb = f.GetCourtyard(pcbnew.F_CrtYd).BBox()
        parts.append(dict(ref=f.GetReference(), x0=T(bb.GetLeft()), y0=T(bb.GetTop()), x1=T(bb.GetRight()), y1=T(bb.GetBottom()), val=f.GetValue()))
for x, y in [(3.2, 3.2), (3.2, 44.8)]:
    ax.add_patch(plt.Circle((x, y), 1.1, color="#c9a64a")); ax.add_patch(plt.Circle((x, y), 0.8, color="#000000"))
ax.text(33, 46.6, "WT-1 v0.2", color="#d8dde3", fontsize=5, ha="center")
fig.savefig("render/board_top.png", facecolor="#14161a")
json.dump(parts, open("render/parts.json", "w"))
print(len(parts), "parts")
