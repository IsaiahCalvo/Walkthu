import sys,json,pcbnew
T=pcbnew.ToMM
b=pcbnew.LoadBoard(sys.argv[1])
out={"pads":[],"holes":[],"keepouts":[]}
for f in b.GetFootprints():
    for p in f.Pads():
        layers=[]
        if p.IsOnLayer(pcbnew.F_Cu): layers.append(0)
        if p.IsOnLayer(pcbnew.B_Cu): layers.append(1)
        polys=[]
        for L in layers:
            ps=p.GetEffectivePolygon()
            o=ps.Outline(0)
            polys=[[T(o.CPoint(i).x),T(o.CPoint(i).y)] for i in range(o.PointCount())]
        hole=None
        if p.GetDrillSize().x>0: hole=[T(p.GetPosition().x),T(p.GetPosition().y),T(max(p.GetDrillSize().x,p.GetDrillSize().y))/2]
        out["pads"].append(dict(ref=f.GetReference(),num=p.GetNumber(),net=p.GetNetname(),layers=layers,poly=polys,
            x=T(p.GetPosition().x),y=T(p.GetPosition().y),hole=hole,npth=p.GetAttribute()==pcbnew.PAD_ATTRIB_NPTH))
# rule areas inside footprints that forbid tracks (for example under the humidity sensor)
for f in b.GetFootprints():
    for z in f.Zones():
        if not (z.GetIsRuleArea() and z.GetDoNotAllowTracks()): continue
        o=z.Outline().Outline(0)
        out["keepouts"].append(dict(ref=f.GetReference(),layers=[i for i,L in enumerate((pcbnew.F_Cu,pcbnew.B_Cu)) if z.IsOnLayer(L)],
            poly=[[T(o.CPoint(i).x),T(o.CPoint(i).y)] for i in range(o.PointCount())]))
# KiCad saves footprints in a random order (by their ids); sort so the router sees the same input every build
out["pads"].sort(key=lambda p:(p["ref"],p["num"],p["x"],p["y"])); out["keepouts"].sort(key=lambda z:(z["ref"],z["poly"]))
json.dump(out,open(sys.argv[2],"w"))
print(len(out["pads"]))
