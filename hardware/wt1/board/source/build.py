"""Places every part of design.py on the 44 x 48 mm board (no tracks yet). Usage: build.py out.kicad_pcb"""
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
# placement: ref -> (x, y, rot, side). y runs down the board; y >= design.ANT_Y (38) is the antenna-reserve end.
PL = {
 # ESP32 module; antenna hangs over the top edge (no copper under it). Supply caps at pin 2, reset parts at pin 3.
 "U4": (22.0, 7.2, 0, "F"), "C6": (10.4, 1.8, 0, "F"), "C7": (10.9, 3.4, 0, "F"), "R9": (8.8, 5.3, 0, "F"), "C8": (8.8, 6.5, 0, "F"),
 # 32.768 kHz crystal right at module pins 8 and 9 (IO15, IO16)
 "Y1": (10.0, 11.47, 90, "F"), "C19": (7.6, 10.1, 0, "F"), "C20": (7.6, 12.85, 0, "F"),
 # magnet sensor: left edge, far from the battery, USB-C, charger, regulator, motor and LEDs
 "U6": (4.6, 14.4, 0, "F"), "C12": (7.4, 15.6, 270, "F"), "C13": (1.6, 14.2, 90, "F"), "C15": (5.2, 10.9, 0, "F"),
 "R12": (10.6, 15.9, 0, "F"), "R13": (17.55, 21.6, 90, "F"),          # I2C pull-ups at the module pins
 # light sensor (lid window above it) and the microphone power switch
 "U12": (4.0, 26.8, 0, "F"), "C24": (4.0, 28.7, 0, "F"),
 "Q1": (9.4, 27.6, 0, "F"), "R27": (9.4, 25.25, 0, "F"),
 "SW3": (6.5, 33.0, 0, "F"), "R26": (11.9, 30.4, 90, "F"),
 # microphone and the two motion sensors, mid-board
 "U8": (14.5, 24.6, 0, "F"), "C16": (14.5, 27.4, 0, "F"),
 "U5": (22.0, 25.5, 0, "F"), "C9": (19.0, 25.0, 90, "F"), "C10": (19.0, 27.6, 90, "F"), "C11": (25.0, 25.0, 90, "F"),
 "U10": (28.4, 25.5, 0, "F"), "C21": (31.2, 26.0, 90, "F"), "C22": (28.0, 27.9, 0, "F"),
 # boot button at module pin 27, regulator, slide switch
 "SW2": (36.0, 20.4, 0, "F"), "R10": (32.3, 20.3, 90, "F"),
 "SW1": (41.5, 15.0, 90, "F"), "R25": (37.6, 10.9, 0, "F"),
 "U3": (36.3, 24.3, 0, "F"), "C3": (33.0, 23.9, 90, "F"), "C4": (39.4, 23.9, 90, "F"), "C18": (34.2, 26.75, 0, "F"),
 # lights on the top edge
 "D2": (41.0, 3.6, 90, "F"), "R11": (41.0, 7.0, 90, "F"),
 "D3": (33.6, 3.6, 90, "F"), "R14": (33.6, 7.0, 90, "F"),
 "D4": (36.0, 3.6, 90, "F"), "R15": (36.0, 7.0, 90, "F"),
 "D5": (38.4, 3.6, 90, "F"), "R16": (38.4, 7.0, 90, "F"),
 # vibration motor driver; the motor itself sticks to the lid above this area (centre about 36, 13.2)
 "Q2": (36.2, 13.5, 0, "F"), "R28": (33.0, 12.6, 90, "F"), "D8": (36.3, 16.3, 0, "F"), "MP1": (33.0, 14.8, 0, "F"), "MP2": (33.0, 17.3, 0, "F"),
 "R22": (33.4, 10.4, 0, "F"),
 # USB-C, opening at the right edge
 "J1": (40.4, 32.5, 90, "F"), "U1": (32.8, 32.5, 90, "F"), "R1": (34.2, 28.2, 0, "F"), "R2": (34.2, 29.5, 0, "F"),
 "R3": (31.0, 29.9, 0, "F"), "R4": (31.0, 28.7, 0, "F"), "D6": (41.8, 26.0, 0, "F"),
 # battery connector (plug enters from the battery end), charger with its charge light, fuel gauge
 "J2": (19.5, 34.5, 0, "F"), "R21": (19.5, 30.6, 0, "F"),
 "U2": (26.6, 34.3, 0, "F"), "C2": (23.7, 33.6, 90, "F"), "C25": (29.8, 33.9, 90, "F"),
 "R5": (24.3, 31.3, 180, "F"), "C1": (27.0, 31.2, 180, "F"), "R19": (29.5, 31.3, 0, "F"),
 "R20": (25.9, 37.1, 0, "F"), "R23": (27.9, 37.1, 0, "F"),
 "D1": (22.1, 29.4, 0, "F"), "R6": (24.7, 29.4, 180, "F"), "D7": (27.4, 29.4, 0, "F"),
 "U9": (14.2, 33.2, 180, "F"), "C17": (14.6, 31.2, 0, "F"), "R24": (11.7, 32.6, 90, "F"),
 "R7": (14.9, 35.6, 0, "F"), "R8": (12.9, 35.6, 0, "F"), "C5": (11.3, 36.3, 90, "F"),
 # vent sensors: the only parts in the antenna-reserve end (both under 1 mm tall, fed by tracks, no pour)
 "U7": (11.6, 40.6, 0, "F"), "C14": (8.8, 40.6, 90, "F"), "U11": (15.6, 40.6, 0, "F"), "C23": (17.9, 40.6, 90, "F"),
 # test pads and dock pads on the back
 "TP1": (11,35.5,0,"B"),"TP2": (13.5,35.5,0,"B"),"TP3": (16,35.5,0,"B"),"TP4": (18.5,35.5,0,"B"),"TP5": (21,35.5,0,"B"),"TP6": (23.5,35.5,0,"B"),"TP7": (23.3,30.6,0,"B"),
 "TP11": (24.4,21.8,0,"B"),"TP8": (26.4,21.8,0,"B"),"TP9": (28.4,21.8,0,"B"),"TP10": (30.4,21.8,0,"B"),"TP12": (31.5,31.5,0,"B"),
 "DP1": (26.0, 4.6, 0, "B"), "DP2": (18.0, 4.6, 0, "B"),
 "H1": (3.2, 3.2, 0, "F"), "H2": (3.2, 44.8, 0, "F"),
}
for ref,p in design.P.items():
    if not p["fp"]: continue          # hand-fitted parts with no footprint (the motor)
    lib,name=p["fp"].split(":")
    fp=pcbnew.FootprintLoad(f"{FP}/{lib}.pretty",name)
    assert fp, p["fp"]
    fp.SetReference(ref); fp.SetValue(p["value"]); fp.SetFPID(pcbnew.LIB_ID(lib,name))
    b.Add(fp)
    x,y,rot,side=PL[ref]
    if side=="B": fp.Flip(fp.GetPosition(), False)
    fp.SetOrientationDegrees(rot); fp.SetPosition(pcbnew.VECTOR2I(mm(x),mm(y)))
    fp.Reference().SetVisible(False)
    if p["fit"]=="DNP":
        fp.SetAttributes(fp.GetAttributes() | pcbnew.FP_EXCLUDE_FROM_BOM | pcbnew.FP_EXCLUDE_FROM_POS_FILES)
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
