import sys,json,pcbnew
T=pcbnew.ToMM
b=pcbnew.LoadBoard(sys.argv[1])
out={"pads":[],"holes":[]}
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
json.dump(out,open(sys.argv[2],"w"))
print(len(out["pads"]))
