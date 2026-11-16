"""WT-1 design checks (the nearest thing this folder has to an electrical rules check).
  check.py netlist            checks design.py alone: pins, addresses, pull-ups, back-power paths, charger settings
  check.py board wt1.kicad_pcb   adds distance and layout checks on the routed board
Prints one line per check. Exit code 1 if any line says FAIL."""
import sys, os, math, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
P = design.P; bad = 0
def say(ok, msg):
    global bad
    if ok is False: bad += 1
    print(("ok   " if ok else "FAIL " if ok is False else "note ") + msg)
nets = collections.defaultdict(list)
for ref, p in P.items():
    for pad, n in p["pads"].items(): nets[n].append((ref, pad))
fitted = lambda ref: P[ref]["fit"] != "DNP"
# ESP32-S3-WROOM-1 module pin -> GPIO (Espressif module datasheet, table 3-1)
MOD = {4:4,5:5,6:6,7:7,8:15,9:16,10:17,11:18,12:8,13:19,14:20,15:3,16:46,17:9,18:10,19:11,20:12,21:13,22:14,23:21,24:47,25:48,26:45,
       27:0,28:35,29:36,30:37,31:38,32:39,33:40,34:41,35:42,36:44,37:43,38:2,39:1}
gpio = {MOD[int(pad)]: n for pad, n in P["U4"]["pads"].items() if int(pad) in MOD}
net_gpio = {n: g for g, n in gpio.items()}

def netlist():
    # 1. every net reaches at least two pins
    single = [n for n, v in nets.items() if len(v) < 2]
    say(not single, f"every net joins at least two pins ({len(nets)} nets)" + (f": single-pin {single}" if single else ""))
    # 2. ESP32 pin rules
    say(not any(g in gpio for g in (35, 36, 37)), "GPIO35-37 (octal PSRAM inside the N16R8 module) are not used")
    say(not any(g in gpio for g in range(26, 33)), "GPIO26-32 (module flash) are not on module pins and not used")
    say(not any(g in gpio for g in (3, 45, 46)), "strapping pins GPIO3, GPIO45, GPIO46 are left open")
    say(gpio.get(0) == "BOOT", "strapping pin GPIO0 is used only for BOOT (10k pull-up + button)")
    say(gpio.get(15) == "XTAL_32K_P" and gpio.get(16) == "XTAL_32K_N", "32.768 kHz crystal is on GPIO15 / GPIO16 and nothing else is")
    say(len(nets["XTAL_32K_P"]) == 3 and len(nets["XTAL_32K_N"]) == 3, "crystal nets carry only the crystal, one load cap each and the module pin")
    say(gpio.get(19) == "USB_DN" and gpio.get(20) == "USB_DP", "USB data on GPIO19 / GPIO20")
    for n in ("BTN_MARK", "USB_PGOOD_N", "IMU_INT1", "IMU2_INT1", "GAUGE_ALRT_N", "CELL_WAKE"):
        say(net_gpio.get(n, 99) <= 21, f"wake-capable signal {n} is on an RTC pin (GPIO{net_gpio.get(n)})")
    say(1 <= net_gpio.get("VBAT_SENSE", 0) <= 10, f"fallback battery ADC is on ADC1 (GPIO{net_gpio.get('VBAT_SENSE')}), usable with Wi-Fi on")
    free = [g for g in list(range(0, 22)) + list(range(38, 43)) + [47, 48] if g not in gpio and g not in (3,)]
    say(None, "pin budget: " + ", ".join(f"IO{g}={gpio[g]}" for g in sorted(gpio)))
    say(None, f"free GPIO after v0.3: {free if free else 'none'} (GPIO3, 45, 46 are straps; 35-37 PSRAM; 43/44 are the UART test pads)")
    # 3. I2C addresses
    on_bus = sorted({r for r, _ in nets["I2C_SDA"]} & {r for r, _ in nets["I2C_SCL"]} - {"U4"})
    say(set(on_bus) == set(design.I2C_ADDR), f"every part on the I2C bus has an address listed: {on_bus}")
    a = design.I2C_ADDR; dup = [x for x, c in collections.Counter(a.values()).items() if c > 1]
    say(not dup, "I2C addresses are all different: " + ", ".join(f"{r} {P[r]['value']} 0x{a[r]:02X}" for r in sorted(a, key=a.get)))
    # 4. I2C pull-ups and rise time at 400 kHz (fast mode: rise <= 300 ns, sink <= 3 mA)
    kohm = lambda v: float(v.replace("k", "").replace("M", "")) * (1000 if "M" in v else 1)
    for n in ("I2C_SDA", "I2C_SCL"):
        pu = [r for r, _ in nets[n] if r.startswith("R") and "+3V3" in P[r]["pads"].values()]
        r_k = kohm(P[pu[0]]["value"]) if len(pu) == 1 else 0
        c_pf = 7 * len(on_bus) + 5 + 25          # ~7 pF a part, ESP32 pin, ~25 pF of track (measured length is checked in board mode)
        tr = 0.8473 * r_k * c_pf
        say(len(pu) == 1 and tr <= 300 and 3.3 / r_k <= 3.0, f"{n}: one {P[pu[0]]['value']} pull-up, est. {c_pf} pF -> rise {tr:.0f} ns (limit 300), sink {3.3/r_k:.1f} mA (limit 3)")
    # 5. pull-ups / pull-downs that must exist in hardware
    def pulled(n, rail):
        return any(r.startswith("R") and fitted(r) and rail in P[r]["pads"].values() for r, _ in nets[n])
    for n, rail in (("BTN_MARK", "+3V3"), ("USB_PGOOD_N", "+3V3"), ("CHG_N", "+3V3"), ("GAUGE_ALRT_N", "+3V3"), ("EN", "+3V3"), ("BOOT", "+3V3"),
                    ("MIC_EN_N", "+3V3"), ("HAPTIC", "GND"), ("LDO_EN", "GND"), ("CC1", "GND"), ("CC2", "GND")):
        say(pulled(n, rail), f"{n} has a fitted resistor to {rail}")
    # 6. back-power: no fitted resistor, capacitor or forward diode from an always-live net into an ESP32 pin
    live = {"VBUS", "VBAT", "VSYS", "VBUS_DOCK", "CHG_OD", "CHG_LED_K"}
    hits = []
    for ref, p in P.items():
        if ref == "U4" or not fitted(ref) or len(p["pads"]) != 2: continue
        a_, b_ = p["pads"]["1"], p["pads"]["2"]
        for src, dst, src_pad in ((a_, b_, "1"), (b_, a_, "2")):
            if src in live and dst in net_gpio:
                if ref.startswith("D") and src_pad == "1": continue      # diode pad 1 is the cathode: it blocks this direction
                hits.append(f"{ref} {src}->{dst}")
    say(not hits, "no path from USB or battery power into an ESP32 pin when the 3.3 V rail is off" + (f": {hits}" if hits else " (D7 blocks the charge-light node)"))
    say(set(P["SW1"]["pads"].values()) == {"VSYS", "LDO_EN", "GND"} and "VBAT" not in P["SW1"]["pads"].values(), "slide switch drives the regulator enable, not the battery line")
    say(P["U8"]["pads"]["5"] == "MIC_VDD" and P["Q1"]["pads"] == {"1": "MIC_EN_N", "2": "+3V3", "3": "MIC_VDD"}, "microphone power goes through Q1 (off when MIC_EN_N is high or floating)")
    # 7. charger settings (TI BQ24072 datasheet: K_ISET 890 typ 797-975, K_ILIM 1610)
    ri = kohm(P["R5"]["value"]) * 1000; rl = kohm(P["R19"]["value"]) * 1000
    say(590 <= ri <= 8900 and 380 <= 890 / ri * 1000 <= 420, f"charge current {890/ri*1000:.0f} mA typical ({797/ri*1000:.0f}-{975/ri*1000:.0f}) from R5 {P['R5']['value']}")
    say(1100 <= rl <= 8000, f"charger ILIM resistor fitted ({P['R19']['value']}, {1610/rl*1000:.0f} mA); input mode is the fixed 500 mA USB setting (EN2 low, EN1 = USB present)")
    u2 = P["U2"]["pads"]
    say(u2["4"] == "GND" and u2["5"] == "GND" and u2["15"] == "GND" and "14" not in u2, "charger: CE low (charge on), EN2 low, TD low (termination on), TMR open (default 5 h safety timer)")
    say(u2["1"] == P["J2"]["pads"]["2"] and not fitted("R21"), "charger TS pin goes to the cell's NTC on J2 pin 2; R21 stand-in is not fitted")
    say(P["U9"]["pads"]["2"] == "VBAT" and P["U9"]["pads"]["3"] == "VBAT", "fuel gauge is powered from the cell side (keeps tracking with the switch off)")
    dnp = sorted(r for r in P if P[r]["fit"] == "DNP"); var = sorted(r for r in P if P[r]["fit"] not in ("all", "DNP"))
    say(None, f"not fitted: {dnp}; build notes: " + ", ".join(f"{r} ({P[r]['fit']})" for r in var))

HEIGHT = {"J1": 3.2, "J2": 2.9, "U4": 3.1, "SW1": 1.4, "SW2": 2.5, "SW3": 2.0, "U3": 1.3, "U1": 1.45, "Q1": 1.1, "Q2": 1.1, "U6": 1.0, "U8": 1.0,
          "U2": 1.0, "U9": 0.8, "U5": 0.91, "U10": 0.83, "U7": 0.8, "U11": 0.54, "U12": 0.7, "Y1": 0.9, "D6": 1.0, "D7": 1.0, "D8": 1.0}
def board(path):
    import pcbnew
    T = pcbnew.ToMM; b = pcbnew.LoadBoard(path)
    fps = {f.GetReference(): f for f in b.GetFootprints()}
    pos = lambda r: (T(fps[r].GetPosition().x), T(fps[r].GetPosition().y))
    # a. everything connected
    b.BuildConnectivity(); un = b.GetConnectivity().GetUnconnectedCount(False)
    say(un == 0, f"all pads connected ({un} open connections)")
    # b. antenna-reserve end
    A = design.ANT_Y
    inside = sorted(r for r, f in fps.items() if f.GetBoundingBox(False, False).GetBottom() > pcbnew.FromMM(A) and not r.startswith("TP"))
    tall = [r for r in inside if HEIGHT.get(r, 0.6) > 1.0]
    say(not tall, f"antenna-reserve end (y >= {A:.0f} mm): parts reaching into it {inside}, none over 1 mm tall" + (f" EXCEPT {tall}" if tall else ""))
    worst = 0
    for z in b.Zones():
        if z.GetIsRuleArea(): continue
        for L in z.GetLayerSet().Seq():
            poly = z.GetFilledPolysList(L)
            if poly.OutlineCount(): worst = max(worst, T(poly.BBox().GetBottom()))
    say(worst <= A, f"no copper pour below y = {worst:.2f} mm (reserve starts at {A:.0f})")
    # c. magnet sensor distances
    mx, my = pos("U6")
    def dist_fp(r):
        bb = fps[r].GetBoundingBox(False, False)
        dx = max(T(bb.GetLeft()) - mx, 0, mx - T(bb.GetRight())); dy = max(T(bb.GetTop()) - my, 0, my - T(bb.GetBottom()))
        return math.hypot(dx, dy)
    for r, what in (("J1", "USB-C"), ("J2", "battery connector"), ("U2", "charger"), ("U3", "regulator"), ("MP1", "motor pads"), ("SW1", "slide switch"), ("D3", "nearest LED")):
        say(dist_fp(r) >= 10, f"magnet sensor to {what} ({r}): {dist_fp(r):.1f} mm (rule: 10 or more)")
    say(48.0 + 1.4 - my >= 10, f"magnet sensor to the battery bay: {48.0 + 1.4 - my:.1f} mm")
    pw = {"VBUS", "VBAT", "VSYS", "MOTOR_N", "VBUS_DOCK", "CHG_LED_K", "LED_K", "LED_B1_K", "LED_B2_K", "LED_B3_K"}
    def seg_d(t):
        x1, y1, x2, y2 = T(t.GetStart().x), T(t.GetStart().y), T(t.GetEnd().x), T(t.GetEnd().y)
        vx, vy = x2 - x1, y2 - y1; L2 = vx * vx + vy * vy
        u = 0 if L2 == 0 else max(0, min(1, ((mx - x1) * vx + (my - y1) * vy) / L2))
        return math.hypot(mx - x1 - u * vx, my - y1 - u * vy)
    near = collections.defaultdict(lambda: 1e9); length = collections.defaultdict(float)
    for t in b.GetTracks():
        n = t.GetNetname()
        if isinstance(t, pcbnew.PCB_VIA): continue
        near[n] = min(near[n], seg_d(t)); length[n] += T(t.GetLength())
    for n in sorted(pw & set(near)):
        say(near[n] >= 10, f"magnet sensor to nearest {n} track: {near[n]:.1f} mm (rule: 10 or more)")
    mod2 = [p for p in fps["U4"].Pads() if p.GetNumber() == "2"][0]
    say(None, f"magnet sensor to the module's 3.3 V pin (bursts up to ~350 mA, fed through the inner plane): {math.hypot(T(mod2.GetPosition().x)-mx, T(mod2.GetPosition().y)-my):.1f} mm")
    # d. I2C bus load from the real track length (about 0.12 pF per mm over the plane)
    on_bus = len(design.I2C_ADDR)
    for n in ("I2C_SDA", "I2C_SCL"):
        c = 7 * on_bus + 5 + 0.12 * length[n]; r_k = 2.2
        say(0.8473 * r_k * c <= 300, f"{n}: {length[n]:.0f} mm of track -> about {c:.0f} pF -> rise {0.8473*r_k*c:.0f} ns with 2.2k (limit 300 ns at 400 kHz)")
    for n in ("XTAL_32K_P", "XTAL_32K_N"):
        say(length[n] <= 8, f"{n} track length {length[n]:.1f} mm (keep under 8)")
    say(None, "track length, mm: " + ", ".join(f"{n} {length[n]:.0f}" for n in ("VBUS", "VBAT", "VSYS", "USB_DP", "USB_DN")))

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "netlist"
    print(f"** WT-1 v0.3 {mode} check **")
    netlist() if mode == "netlist" else board(sys.argv[2])
    print(f"** {bad} failed **")
    sys.exit(1 if bad else 0)
