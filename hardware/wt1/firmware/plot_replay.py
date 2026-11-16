import json, sys, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
r = json.load(open(sys.argv[1])); out = sys.argv[2]
fig, axs = plt.subplots(1, 2, figsize=(16, 5.5))
for f, ax in enumerate(axs):
    for w in r["plan"]["walls"]: ax.plot([w[0], w[2]], [w[1], w[3]], "k-", lw=1.5)
    t = [p for p in r["truth"] if p["floor"] == f]; ax.plot([p["x"] for p in t], [p["y"] for p in t], "g.", ms=2, label="true")
    l = [p for p in r["live"] if p["floor"] == f]; ax.plot([p["x"] for p in l], [p["y"] for p in l], "b-", lw=0.8, label="live")
    s = [p for p in r["smoothed"] if p["floor"] == f]; ax.plot([p["x"] for p in s], [p["y"] for p in s], "r-", lw=1, label="after walk")
    ax.set_xlim(-5, 45); ax.set_ylim(29, -5); ax.set_aspect("equal"); ax.set_title(f"Floor {f+1}"); ax.legend(loc="lower right")
plt.tight_layout(); plt.savefig(out, dpi=80)
