import sys,pcbnew
mm=pcbnew.FromMM
b=pcbnew.LoadBoard(sys.argv[1])
b.SetCopperLayerCount(4); b.GetDesignSettings().SetCopperLayerCount(4)
b.SetLayerType(pcbnew.In1_Cu, pcbnew.LT_POWER); b.SetLayerType(pcbnew.In2_Cu, pcbnew.LT_POWER)
b.SetLayerName(pcbnew.In1_Cu,"In1.Cu"); b.SetLayerName(pcbnew.In2_Cu,"In2.Cu")
W,H=44.0,48.0
def zone(layer,netname,pri=0):
    z=pcbnew.ZONE(b); z.SetLayer(layer); z.SetNet(b.FindNet(netname))
    o=z.Outline(); o.NewOutline()
    for x,y in [(0.3,0.3),(W-0.3,0.3),(W-0.3,H-0.3),(0.3,H-0.3)]: o.Append(mm(x),mm(y))
    z.SetAssignedPriority(pri); z.SetMinThickness(mm(0.2)); z.SetThermalReliefGap(mm(0.25)); z.SetThermalReliefSpokeWidth(mm(0.3))
    z.SetLocalClearance(mm(0.2)); b.Add(z); return z
zone(pcbnew.In1_Cu,"GND"); zone(pcbnew.In2_Cu,"+3V3")
pcbnew.SaveBoard(sys.argv[2],b)
print(pcbnew.ExportSpecctraDSN(b,sys.argv[3]))
