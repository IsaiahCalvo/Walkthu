"""Silk labels, the antenna-reserve outline and a final zone fill. Usage: finish.py in.kicad_pcb out.kicad_pcb"""
import sys,os,pcbnew
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
mm=pcbnew.FromMM
b=pcbnew.LoadBoard(sys.argv[1])
for f in b.GetFootprints():
    f.Value().SetVisible(False); f.Reference().SetVisible(False)
    r=f.Reference(); r.SetTextSize(pcbnew.VECTOR2I(mm(0.6),mm(0.6))); r.SetTextThickness(mm(0.1))
def text(txt,x,y,layer,size=0.8,thick=0.15,mirror=False):
    p=pcbnew.PCB_TEXT(b); p.SetText(txt); p.SetLayer(layer); p.SetPosition(pcbnew.VECTOR2I(mm(x),mm(y)))
    p.SetTextSize(pcbnew.VECTOR2I(mm(size),mm(size))); p.SetTextThickness(mm(thick)); p.SetMirrored(mirror); b.Add(p)
# board label
text("Walkthru Tracker WT-1 v0.3",22,10,pcbnew.B_SilkS,1.0,0.15,True)
# battery plug: pin 1 = +, pin 2 = temperature sensor, pin 3 = -
for txt,x,y in [("+ T -",19.5,29.0),("BAT",14.3,37.4),("MOT",35.0,20.2),("+",31.9,18.6)]:
    text(txt,x,y,pcbnew.F_SilkS)
# back: dock pads and reserved pads
for txt,x,y in [("DOCK +5V",26.0,15.4),("DOCK GND",18.0,15.4),("WK TX RX EN",27.4,24.6),("VSYS",33.0,28.6)]:
    text(txt,x,y,pcbnew.B_SilkS,0.8,0.12,True)
# antenna-reserve end, drawn on the comments layer
for x1,y1,x2,y2 in [(0,design.ANT_Y,44,design.ANT_Y)]:
    s=pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetLayer(pcbnew.Cmts_User)
    s.SetStart(pcbnew.VECTOR2I(mm(x1),mm(y1))); s.SetEnd(pcbnew.VECTOR2I(mm(x2),mm(y2))); s.SetWidth(mm(0.15)); b.Add(s)
text("ANTENNA RESERVE: no copper pour, no part over 1 mm tall",22,46.6,pcbnew.Cmts_User,0.8,0.12)
pcbnew.ZONE_FILLER(b).Fill(b.Zones())
# A GND pad whose thermal spokes are cut by nearby tracks gets fewer than 2 spokes ("starved thermal").
# Those pads, and only those, are joined to the pour solid instead. Repeat until the check finds none.
import re,tempfile
rep=os.path.join(tempfile.mkdtemp(),"drc.txt")
fixed=set()
for _ in range(4):
    pcbnew.WriteDRCReport(b,rep,pcbnew.EDA_UNITS_MILLIMETRES,False)
    hits=set(re.findall(r'\[starved_thermal\].*?\n(?:.*\n)*?\s+@\([^)]*\): (?:PTH )?[Pp]ad (\S+) \[[^\]]*\] of (\S+)',open(rep).read()))
    if not hits: break
    fps={f.GetReference():f for f in b.GetFootprints()}
    for num,ref in hits:
        for p in fps[ref].Pads():
            if p.GetNumber()==num: p.SetZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
    fixed|=hits
    pcbnew.ZONE_FILLER(b).Fill(b.Zones())
print("solid zone joins:",sorted(f"{r}.{n}" for n,r in fixed))
pcbnew.SaveBoard(sys.argv[2],b)
