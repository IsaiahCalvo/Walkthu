import sys,pcbnew
b=pcbnew.LoadBoard(sys.argv[1])
for f in b.GetFootprints():
    f.Value().SetVisible(False); f.Reference().SetVisible(False)
    r=f.Reference(); r.SetTextSize(pcbnew.VECTOR2I(pcbnew.FromMM(0.6),pcbnew.FromMM(0.6))); r.SetTextThickness(pcbnew.FromMM(0.1))
# board label
t=pcbnew.PCB_TEXT(b); t.SetText("Walkthru Tracker WT-1 v0.2"); t.SetLayer(pcbnew.B_SilkS)
t.SetPosition(pcbnew.VECTOR2I(pcbnew.FromMM(33),pcbnew.FromMM(4))); t.SetTextSize(pcbnew.VECTOR2I(pcbnew.FromMM(1),pcbnew.FromMM(1))); t.SetMirrored(True); b.Add(t)
for txt,x,y in [("+",20.3,42.3),("BAT",24.6,42.3)]:
    p=pcbnew.PCB_TEXT(b); p.SetText(txt); p.SetLayer(pcbnew.F_SilkS); p.SetPosition(pcbnew.VECTOR2I(pcbnew.FromMM(x),pcbnew.FromMM(y)))
    p.SetTextSize(pcbnew.VECTOR2I(pcbnew.FromMM(0.8),pcbnew.FromMM(0.8))); p.SetTextThickness(pcbnew.FromMM(0.15)); b.Add(p)
pcbnew.ZONE_FILLER(b).Fill(b.Zones())
pcbnew.SaveBoard(sys.argv[2],b)
