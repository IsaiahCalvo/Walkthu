"""Makes the board 4-layer and adds the inner GND and +3V3 planes. Usage: prep_route.py in.kicad_pcb out.kicad_pcb out.dsn
The planes stop short of the antenna-reserve end (y >= design.ANT_Y), and a rule area there forbids any copper pour."""
import sys,os,pcbnew
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
mm=pcbnew.FromMM
b=pcbnew.LoadBoard(sys.argv[1])
b.SetCopperLayerCount(4); b.GetDesignSettings().SetCopperLayerCount(4)
b.SetLayerType(pcbnew.In1_Cu, pcbnew.LT_POWER); b.SetLayerType(pcbnew.In2_Cu, pcbnew.LT_POWER)
b.SetLayerName(pcbnew.In1_Cu,"In1.Cu"); b.SetLayerName(pcbnew.In2_Cu,"In2.Cu")
W,H=44.0,design.ANT_Y
def zone(layer,netname,pri=0):
    z=pcbnew.ZONE(b); z.SetLayer(layer); z.SetNet(b.FindNet(netname))
    o=z.Outline(); o.NewOutline()
    for x,y in [(0.3,0.3),(W-0.3,0.3),(W-0.3,H-0.3),(0.3,H-0.3)]: o.Append(mm(x),mm(y))
    z.SetAssignedPriority(pri); z.SetMinThickness(mm(0.2)); z.SetThermalReliefGap(mm(0.25)); z.SetThermalReliefSpokeWidth(mm(0.3))
    z.SetLocalClearance(mm(0.2)); b.Add(z); return z
zone(pcbnew.In1_Cu,"GND"); zone(pcbnew.In2_Cu,"+3V3")
# antenna-reserve end: no pour on any copper layer (tracks and the two vent sensors are allowed)
k=pcbnew.ZONE(b); k.SetIsRuleArea(True); k.SetZoneName("ANT_RESERVE: no pour, no parts over 1 mm")
ls=pcbnew.LSET(); [ls.AddLayer(l) for l in (pcbnew.F_Cu,pcbnew.In1_Cu,pcbnew.In2_Cu,pcbnew.B_Cu)]; k.SetLayerSet(ls)
k.SetDoNotAllowCopperPour(True); k.SetDoNotAllowTracks(False); k.SetDoNotAllowVias(False); k.SetDoNotAllowPads(False); k.SetDoNotAllowFootprints(False)
o=k.Outline(); o.NewOutline()
for x,y in [(0,design.ANT_Y),(44.0,design.ANT_Y),(44.0,48.0),(0,48.0)]: o.Append(mm(x),mm(y))
b.Add(k)
pcbnew.SaveBoard(sys.argv[2],b)
print(pcbnew.ExportSpecctraDSN(b,sys.argv[3]))
