"""Puts the router's tracks and vias on the board and adds the outer GND pours. Usage: apply_routes.py in.kicad_pcb routes.json out.kicad_pcb"""
import sys,os,json,pcbnew
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
mm=pcbnew.FromMM
b=pcbnew.LoadBoard(sys.argv[1]); r=json.load(open(sys.argv[2]))
LAY={0:pcbnew.F_Cu,1:pcbnew.B_Cu}
merged=[]
for t in r["tracks"]:
    L,x1,y1,x2,y2,w,n=t
    if merged:
        m=merged[-1]
        if m[0]==L and m[6]==n and abs(m[3]-x1)<1e-6 and abs(m[4]-y1)<1e-6:
            d1=(round((m[3]-m[1])/max(abs(m[3]-m[1]),abs(m[4]-m[2]),1e-9),3),round((m[4]-m[2])/max(abs(m[3]-m[1]),abs(m[4]-m[2]),1e-9),3))
            d2=(round((x2-x1)/max(abs(x2-x1),abs(y2-y1)),3),round((y2-y1)/max(abs(x2-x1),abs(y2-y1)),3))
            if d1==d2: m[3],m[4]=x2,y2; continue
    merged.append(list(t))
for L,x1,y1,x2,y2,w,n in merged:
    t=pcbnew.PCB_TRACK(b); t.SetStart(pcbnew.VECTOR2I(mm(x1),mm(y1))); t.SetEnd(pcbnew.VECTOR2I(mm(x2),mm(y2)))
    t.SetWidth(mm(w)); t.SetLayer(LAY[L]); t.SetNet(b.FindNet(n)); b.Add(t)
seen=set()
for x,y,n in r["vias"]:
    if (round(x,3),round(y,3)) in seen: continue
    seen.add((round(x,3),round(y,3)))
    v=pcbnew.PCB_VIA(b); v.SetPosition(pcbnew.VECTOR2I(mm(x),mm(y))); v.SetWidth(mm(0.6)); v.SetDrill(mm(0.3))
    v.SetNet(b.FindNet(n)); b.Add(v)
for f in b.GetFootprints():
    if f.GetReference()=="U4": f.SetZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
# GND pours on outer layers (they stop at the antenna-reserve end)
W,H=44.0,design.ANT_Y
for layer in (pcbnew.F_Cu,pcbnew.B_Cu):
    z=pcbnew.ZONE(b); z.SetLayer(layer); z.SetNet(b.FindNet("GND"))
    o=z.Outline(); o.NewOutline()
    for x,y in [(0.3,0.6),(W-0.3,0.6),(W-0.3,H-0.3),(0.3,H-0.3)]: o.Append(mm(x),mm(y))
    z.SetMinThickness(mm(0.2)); z.SetLocalClearance(mm(0.25)); z.SetThermalReliefGap(mm(0.25)); z.SetThermalReliefSpokeWidth(mm(0.3))
    z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS); b.Add(z)
filler=pcbnew.ZONE_FILLER(b); filler.Fill(b.Zones())
pcbnew.SaveBoard(sys.argv[3],b)
print(len(merged),"segments",len(seen),"vias")
