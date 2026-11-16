import sys, os, pcbnew
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
FP="/usr/share/kicad/footprints"
mm=pcbnew.FromMM
W,H = 44.0, 48.0
b = pcbnew.BOARD()
b.SetCopperLayerCount(2)
ds=b.GetDesignSettings()
ds.SetCopperLayerCount(2)
ds.SetBoardThickness(mm(0.8))
# JLCPCB-friendly rules
ds.m_TrackMinWidth=mm(0.127); ds.m_MinClearance=mm(0.127); ds.m_ViasMinSize=mm(0.45); ds.m_MinThroughDrill=mm(0.2)
nc=ds.m_NetSettings.m_DefaultNetClass
nc.SetTrackWidth(mm(0.2)); nc.SetClearance(mm(0.127)); nc.SetViaDiameter(mm(0.6)); nc.SetViaDrill(mm(0.3))
def seg(x1,y1,x2,y2):
    s=pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetLayer(pcbnew.Edge_Cuts)
    s.SetStart(pcbnew.VECTOR2I(mm(x1),mm(y1))); s.SetEnd(pcbnew.VECTOR2I(mm(x2),mm(y2))); s.SetWidth(mm(0.1)); b.Add(s)
for a in [(0,0,W,0),(W,0,W,H),(W,H,0,H),(0,H,0,0)]: seg(*a)
nets={}
def net(n):
    if n not in nets:
        ni=pcbnew.NETINFO_ITEM(b,n); b.Add(ni); nets[n]=ni
    return nets[n]
# placement: ref -> (x, y, rot, side)
PL = {
 "U4": (22.0, 7.2, 0, "F"),     # ESP32 module; antenna hangs over the top edge (no copper under it)
 "J1": (40.4, 36.0, 90, "F"),    # USB-C, opening at bottom edge
 "U1": (29.6, 36.0, 90, "F"), "R3": (26.0,34.4,0,"F"), "R4": (26.0,37.6,0,"F"),
 "R17": (34.5, 27.6, 0, "F"), "R18": (34.5, 28.8, 0, "F"), "R1": (33.6, 31.0, 0, "F"), "R2": (33.6, 41.0, 0, "F"),
 "U2": (14.0, 41.0, 0, "F"), "R5": (14.0,44.0,0,"F"), "C1": (10.6,41.0,90,"F"), "C2": (17.4,41.0,90,"F"),
 "D1": (30.0, 45.6, 0, "F"), "R6": (33.4, 45.6, 0, "F"),
 "J2": (22.0, 44.6, 0, "F"),
 "SW1": (41.5, 15.0, 90, "F"),
 "U3": (35.5, 24.0, 0, "F"), "C3": (35.5, 21.2, 0, "F"), "C4": (31.8, 24.0, 90, "F"),
 "R7": (29.6, 31.0, 90, "F"), "R8": (30.8, 31.0, 90, "F"), "C5": (32.0, 31.0, 90, "F"),
 "C6": (11.0, 17.0, 90, "F"), "C7": (11.0, 13.8, 90, "F"), "R9": (9.6, 21.8, 0, "F"), "C8": (9.6, 23.0, 0, "F"),
 "R10": (9.6, 24.2, 0, "F"), "SW2": (5.0, 21.0, 90, "F"),
 "SW3": (6.5, 33.0, 0, "F"),
 "D2": (41.0, 3.6, 90, "F"), "R11": (41.0, 7.0, 90, "F"),
 "D3": (33.6, 3.6, 90, "F"), "R14": (33.6, 7.0, 90, "F"),
 "D4": (36.0, 3.6, 90, "F"), "R15": (36.0, 7.0, 90, "F"),
 "D5": (38.4, 3.6, 90, "F"), "R16": (38.4, 7.0, 90, "F"),
 "U8": (14.5, 26.0, 0, "F"), "C16": (14.5, 29.2, 0, "F"),
 "R12": (27.0, 24.0, 90, "F"), "R13": (28.2, 24.0, 90, "F"),
 "U5": (22.0, 27.5, 0, "F"), "C9": (19.0, 27.0, 90, "F"), "C10": (19.0, 29.6, 90, "F"), "C11": (25.0, 27.0, 90, "F"),
 "U6": (6.0, 10.0, 0, "F"), "C12": (6.0, 12.2, 0, "F"), "C13": (3.6, 9.6, 90, "F"), "C15": (8.6, 9.6, 90, "F"),
 "U7": (6.0, 40.5, 0, "F"), "C14": (8.6, 40.5, 90, "F"),
 "TP1": (11,35.5,0,"B"),"TP2": (13.5,35.5,0,"B"),"TP3": (16,35.5,0,"B"),"TP4": (18.5,35.5,0,"B"),"TP5": (21,35.5,0,"B"),"TP6": (23.5,35.5,0,"B"),"TP7": (26,30.5,0,"B"),
 "H1": (3.2, 3.2, 0, "F"), "H2": (3.2, 44.8, 0, "F"),
}
for ref,p in design.P.items():
    lib,name=p["fp"].split(":")
    fp=pcbnew.FootprintLoad(f"{FP}/{lib}.pretty",name)
    assert fp, p["fp"]
    fp.SetReference(ref); fp.SetValue(p["value"]); fp.SetFPID(pcbnew.LIB_ID(lib,name))
    b.Add(fp)
    x,y,rot,side=PL[ref]
    if side=="B": fp.Flip(fp.GetPosition(), False)
    fp.SetOrientationDegrees(rot); fp.SetPosition(pcbnew.VECTOR2I(mm(x),mm(y)))
    fp.Reference().SetVisible(False)
    seen=set()
    for pad in fp.Pads():
        n=p["pads"].get(pad.GetNumber())
        if n: pad.SetNet(net(n)); seen.add(pad.GetNumber())
    missing=set(p["pads"])-seen
    assert not missing,(ref,missing)
b.BuildConnectivity()
out=sys.argv[1]
pcbnew.SaveBoard(out,b)
print("saved",out,len(nets),"nets")
