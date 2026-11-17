"""Walkthru Tracker v1 (WT-1) rev v0.3: parts and wiring. Single source of truth.
Each part: ref -> (footprint, value, mpn, {pad: net}). Unlisted pads are no-connect.
fit: "all" = on every board, "DNP" = footprint only, anything else = build note (see README prototype plan).
What changed from v0.2 and why: ../../CHANGES-v0.3.md"""
R0402="Resistor_SMD:R_0402_1005Metric"; C0402="Capacitor_SMD:C_0402_1005Metric"; C0603="Capacitor_SMD:C_0603_1608Metric"; C0805="Capacitor_SMD:C_0805_2012Metric"
SOT23="Package_TO_SOT_SMD:SOT-23"; SOD323="Diode_SMD:D_SOD-323"
P = {}
def part(ref, fp, value, mpn, pads, desc="", fit="all"):
    P[ref] = dict(fp=fp, value=value, mpn=mpn, pads=pads, desc=desc, fit=fit)
def R(ref, val, a, b, desc="", fit="all"): part(ref, R0402, val, f"0402 {val} 1%", {"1":a,"2":b}, desc, fit)
def C(ref, val, a, b, fp=C0402, desc="", fit="all"):
    diel = "C0G" if val.endswith("p") else "X5R/X7R"
    size = {C0603: "0603", C0805: "0805"}.get(fp, "0402")
    part(ref, fp, val, f"{size} {val} {diel}", {"1":a,"2":b}, desc, fit)

# ---- USB-C in, ESD ----
usb = {p:"VBUS" for p in ("A4","B4","A9","B9")}
usb.update({p:"GND" for p in ("A1","B1","A12","B12","S1")})
usb.update({"A5":"CC1","B5":"CC2","A6":"USB_DP_C","B6":"USB_DP_C","A7":"USB_DN_C","B7":"USB_DN_C"})
part("J1","Connector_USB:USB_C_Receptacle_HRO_TYPE-C-31-M-12","USB-C","HRO TYPE-C-31-M-12",usb,"Charging and firmware updates")
R("R1","5.1k","CC1","GND","USB-C sink ID"); R("R2","5.1k","CC2","GND","USB-C sink ID")
part("U1","Package_TO_SOT_SMD:SOT-23-6","USBLC6-2SC6","ST USBLC6-2SC6",
     {"1":"USB_DN_C","6":"USB_DN_C","3":"USB_DP_C","4":"USB_DP_C","2":"GND","5":"VBUS"},"USB ESD protection")
R("R3","22","USB_DN_C","USB_DN","USB series"); R("R4","22","USB_DP_C","USB_DP","USB series")
# Dock pads on the back for a later charging dock. D6 is not fitted, so the VBUS pad is dead until a dock exists
# (a live 5 V pad on the outside of the case would be a short risk). Fit D6 when the dock is designed.
part("DP1","TestPoint:TestPoint_Pad_2.5x2.5mm","DOCK+","dock pad",{"1":"VBUS_DOCK"},"Future dock: +5 V in (gold pad, back of board)")
part("DP2","TestPoint:TestPoint_Pad_2.5x2.5mm","DOCK-","dock pad",{"1":"GND"},"Future dock: ground (gold pad, back of board)")
part("D6",SOD323,"B5819WS","B5819WS Schottky 40 V 1 A",{"1":"VBUS","2":"VBUS_DOCK"},"Dock input diode. Not fitted until a dock exists","DNP")  # pad1=K

# ---- Battery charger with power path: TI BQ24072 (VQFN-16). Needs no firmware. ----
# Pins per TI SLUS810: 1 TS, 2-3 BAT, 4 CE (low = charge on), 5 EN2, 6 EN1, 7 PGOOD, 8 VSS, 9 CHG, 10-11 OUT, 12 ILIM,
# 13 IN, 14 TMR, 15 TD, 16 ISET, pad VSS. CE, EN1, EN2, TD each have a ~285k pull-down inside.
# EN2=0, EN1=1 -> 500 mA USB input limit. EN1 follows VBUS through R20 so it loads nothing when unplugged.
# TMR open -> default safety timers (30 min pre-charge, 5 h fast charge). TD low -> charge ends at 10 % of the set current.
part("U2","Package_DFN_QFN:QFN-16-1EP_3x3mm_P0.5mm_EP1.7x1.7mm_ThermalVias","BQ24072","TI BQ24072RGTR",
     {"1":"BAT_NTC","2":"VBAT","3":"VBAT","4":"GND","5":"GND","6":"CHG_EN1","7":"USB_PGOOD_N","8":"GND","9":"CHG_OD",
      "10":"VSYS","11":"VSYS","12":"CHG_ILIM","13":"VBUS","15":"GND","16":"CHG_ISET","17":"GND"},
     "Li-Po charger with power path, battery temperature input and safety timer")
R("R5","2.2k","CHG_ISET","GND","Charge current 400 mA (890 / 2.2k = 405 mA)")
R("R19","3.3k","CHG_ILIM","GND","Charger input limit resistor (must be fitted; 1610 / 3.3k = 490 mA if EN2 mode is ever used)")
R("R20","100k","VBUS","CHG_EN1","Charger 500 mA input mode when USB is in")
C("C1","4.7u","VBUS","GND",C0603,"Charger input"); C("C2","4.7u","VBAT","GND",C0603,"Charger battery pin")
R("R21","10k","BAT_NTC","GND","Stand-in for the cell's temperature sensor. Fit ONLY for a 2-wire cell or bench supply","DNP")
part("D1","LED_SMD:LED_0603_1608Metric","Orange","0603 orange LED",{"1":"CHG_LED_K","2":"VBUS"},"Charging light")  # pad1=K
R("R6","1k","CHG_LED_K","CHG_OD","Charge LED")
# The charge light runs from 5 V, so CHG_OD floats near 3.5 V when not charging. D7 lets the ESP32 see "low = charging"
# without 5 V ever reaching an unpowered pin (the v0.2 back-power path).
part("D7",SOD323,"BAT54WS","BAT54WS Schottky 30 V 0.2 A",{"1":"CHG_OD","2":"CHG_N"},"Blocks 5 V from the charge-status pin")  # pad1=K
R("R22","100k","+3V3","CHG_N","Charge status pull-up"); R("R23","100k","+3V3","USB_PGOOD_N","USB-present pull-up")
part("J2","Connector_JST:JST_SH_SM03B-SRSS-TB_1x03-1MP_P1.00mm_Horizontal","Battery","JST SM03B-SRSS-TB",
     {"1":"VBAT","2":"BAT_NTC","3":"GND"},
     "Li-Po 503450 with protection board and 10k NTC, 3 wires, 1.0 mm JST-SH (1 A per pin). Pin 1 = + (red), 2 = NTC, 3 = - (black). Marked on silk")

# ---- Fuel gauge: MAX17048 on the cell side, address 0x36 ----
# TDFN-8: 1 CTG=GND, 2 CELL, 3 VDD, 4 GND, 5 ALRT (open drain, active low), 6 QSTRT=GND, 7 SCL, 8 SDA, pad GND.
part("U9","Package_DFN_QFN:TDFN-8-1EP_2x2mm_P0.5mm_EP0.8x1.2mm","MAX17048","ADI MAX17048G+T10",
     {"1":"GND","2":"VBAT","3":"VBAT","4":"GND","5":"GAUGE_ALRT_N","6":"GND","7":"I2C_SCL","8":"I2C_SDA","9":"GND"},
     "Battery fuel gauge: true percent, works while charging")
C("C17","100n","VBAT","GND",desc="U9 VDD (0.1 uF per datasheet)"); R("R24","100k","+3V3","GAUGE_ALRT_N","Gauge alert pull-up")
# Old voltage divider kept as an unfitted fallback (now on the cell, not after the switch).
R("R7","1M","VBAT","VBAT_SENSE","Fallback battery divider","DNP"); R("R8","1M","VBAT_SENSE","GND","Fallback battery divider","DNP")
C("C5","100n","VBAT_SENSE","GND",desc="Fallback battery divider",fit="DNP")

# ---- 3.3 V regulator. The slide switch now drives its enable pin (micro-amps), not the battery line ----
part("U3","Package_TO_SOT_SMD:SOT-23-5","XC6220B331MR","Torex XC6220B331MR-G",
     {"1":"VSYS","2":"GND","3":"LDO_EN","5":"+3V3"},"3.3 V, 1 A low-dropout regulator")
C("C25","4.7u","VSYS","GND",C0603,"Charger output, at the chip"); C("C3","22u","VSYS","GND",C0603,"Regulator input (22u 0603, 10 V X5R: a 10u 0603 keeps only ~5u at 4 V; with C25 this gives the XC6220 its 10u in)"); C("C4","10u","+3V3","GND",C0603)
part("SW1","Button_Switch_SMD:SW_SPDT_PCM12","Power","C&K PCM12SMTR",{"1":"VSYS","2":"LDO_EN","3":"GND"},"On/off slide switch (signal level)")
R("R25","1M","LDO_EN","GND","Regulator off by default (1M, not 100k: 100k would waste 37 uA while on)")
C("C18","100n","LDO_EN","GND",desc="Switch debounce")

# ---- ESP32-S3 module (Wi-Fi scan + Bluetooth LE + 16 MB flash) ----
# Module pin -> GPIO. Not used: 15 (IO3 strap), 16 (IO46 strap), 26 (IO45 strap), 28-30 (IO35-37, PSRAM).
esp = {"1":"GND","40":"GND","41":"GND","2":"+3V3","3":"EN",
       "13":"USB_DN","14":"USB_DP","27":"BOOT",
       "39":"VBAT_SENSE",          # IO1 / ADC1_CH0 (fallback divider, not fitted)
       "38":"USB_PGOOD_N",         # IO2 (RTC): low = USB power present. Wake source
       "4":"IMU_INT1","5":"MAG_INT","6":"GAUGE_ALRT_N",   # IO4, IO5, IO6 (RTC)
       "7":"BTN_MARK",             # IO7 (RTC): button, wake source
       "12":"I2C_SDA","17":"I2C_SCL",   # IO8, IO9
       "18":"I2S_SCK","19":"I2S_WS","20":"I2S_SD",   # IO10-12 microphone
       "21":"MIC_EN_N",            # IO13: low = microphone powered
       "22":"IMU2_INT1",           # IO14 (RTC): second motion sensor, motion wake
       "8":"XTAL_32K_P","9":"XTAL_32K_N",   # IO15, IO16: 32.768 kHz crystal (these two pins only)
       "10":"LED_B2","11":"LED_B3",   # IO17, IO18 battery bar (unchanged)
       "23":"CELL_WAKE",           # IO21 (RTC): reserved, test pad
       "31":"LED_STATUS","32":"LED_B1",   # IO38, IO39 (moved off IO15/IO16)
       "33":"HAPTIC",              # IO40: high = vibration motor on
       "34":"CHG_N",               # IO41: low = charging
       "35":"CELL_EN",             # IO42: reserved, test pad
       "24":"CELL_TX","25":"CELL_RX",   # IO47, IO48: reserved spare UART, test pads
       "37":"UART_TX","36":"UART_RX"}
part("U4","RF_Module:ESP32-S3-WROOM-1","ESP32-S3-WROOM-1-N16R8","Espressif ESP32-S3-WROOM-1-N16R8",esp,
     "Brain + radios. Pre-certified module (FCC/CE), so the board needs no radio certification of its own")
C("C6","10u","+3V3","GND",C0603); C("C7","100n","+3V3","GND")
R("R9","10k","+3V3","EN","Enable pull-up"); C("C8","1u","EN","GND",desc="Power-on reset delay")
R("R10","10k","+3V3","BOOT","Boot strap pull-up")
part("Y1","Crystal:Crystal_SMD_3215-2Pin_3.2x1.5mm","32.768k","Epson FC-135 32.768 kHz 7 pF",
     {"1":"XTAL_32K_P","2":"XTAL_32K_N"},"Slow clock: lets Bluetooth sleep between packets (0.23 mA instead of 3.3 mA)")
C("C19","6.8p","XTAL_32K_P","GND",desc="Crystal load (7 pF crystal starts more easily than 12.5 pF; ~3.5 pF stray; trim on board #1)")
C("C20","6.8p","XTAL_32K_N","GND",desc="Crystal load")
part("SW2","Button_Switch_SMD:SW_SPST_PTS810","Boot","C&K PTS810SJM250SMTRLFS",{"1":"BOOT","2":"GND"},"Hold at power-on to load firmware")
part("SW3","Button_Switch_SMD:SW_SPST_TL3342","Mark","E-Switch TL3342F160QG",{"1":"BTN_MARK","2":"GND"},"Press = 'I am here' / start-stop")
R("R26","100k","+3V3","BTN_MARK","Button pull-up, so wake from sleep never depends on firmware")
part("D2","LED_SMD:LED_0603_1608Metric","Green","0603 green LED",{"1":"LED_K","2":"+3V3"},"Status light")
R("R11","1k","LED_K","LED_STATUS","Status LED (active low)")
# I2C at 400 kHz. Up to 8 parts on the bus (~90 pF with traces): 4.7k gives ~360 ns rise (limit 300 ns), 2.2k gives ~170 ns.
R("R12","2.2k","+3V3","I2C_SDA","I2C pull-up (400 kHz)"); R("R13","2.2k","+3V3","I2C_SCL","I2C pull-up (400 kHz)")

# ---- Sensors (all on one I2C bus). Addresses: 0x68 IMU, 0x6A second IMU, 0x30 magnet, 0x5C pressure,
#      0x36 fuel gauge, 0x29 light, 0x44 temperature/humidity. No two the same. ----
# ICM-42688-P motion sensor (accel + gyro), LGA-14 2.5x3. Pin map per TDK DS-000347 rev1.x: pin1 AP_SDO/AD0=GND (0x68), pins 2,3 reserved NC, pin7 GND,
# pin10 RESV must NOT go to GND -> VDDIO, pin11 RESV float, pin12 CS high = I2C.
part("U5","Package_LGA:LGA-14_3x2.5mm_P0.5mm_LayoutBorder3x4y","ICM-42688-P","TDK ICM-42688-P",
     {"1":"GND","4":"IMU_INT1","5":"+3V3","6":"GND","7":"GND","8":"+3V3","10":"+3V3","12":"+3V3","13":"I2C_SCL","14":"I2C_SDA"},
     "6-axis motion sensor: steps, turns, tilt")
C("C9","100n","+3V3","GND",desc="U5 VDD"); C("C10","2.2u","+3V3","GND",desc="U5 VDD bulk"); C("C11","100n","+3V3","GND",desc="U5 VDDIO")
# LSM6DSV16X second-source motion sensor, same LGA-14 2.5x3 outline, address 0x6A (pin 1 SA0 = GND).
# Mode 1 per ST datasheet: 2, 3 to GND; 5 VDDIO; 6, 7 GND; 8 VDD; 9 INT2 open; 10, 11 open; 12 CS high = I2C.
part("U10","Package_LGA:LGA-14_3x2.5mm_P0.5mm_LayoutBorder3x4y","LSM6DSV16X","ST LSM6DSV16XTR",
     {"1":"GND","2":"GND","3":"GND","4":"IMU2_INT1","5":"+3V3","6":"GND","7":"GND","8":"+3V3","12":"+3V3","13":"I2C_SCL","14":"I2C_SDA"},
     "Second motion sensor to compare on real walks","boards 4 and 5 only")
C("C21","100n","+3V3","GND",desc="U10 VDD"); C("C22","100n","+3V3","GND",desc="U10 VDDIO")
# MMC5983MA magnetometer, LGA-16 3x3, address 0x30. Pins per MEMSIC datasheet: 1 SCL, 2 VDD, 4 CS (high = I2C), 5 SDO open,
# 9 GND, 10 CAP (10 uF for the SET/RESET pulse), 11 GND, 13 VDDIO, 15 INT (active high), 16 SDA. Others no-connect.
part("U6","Package_LGA:LGA-16_3x3mm_P0.5mm","MMC5983MA","MEMSIC MMC5983MA",
     {"1":"I2C_SCL","2":"+3V3","4":"+3V3","9":"GND","10":"MAG_CAP","11":"GND","13":"+3V3","15":"MAG_INT","16":"I2C_SDA"},
     "3-axis magnet sensor: compass + building magnetic fingerprint")
C("C12","10u","MAG_CAP","GND",C0603,"U6 SET/RESET cap (keep within 2 mm)"); C("C13","1u","+3V3","GND",desc="U6 VDD"); C("C15","100n","+3V3","GND",desc="U6 VDDIO")
# LPS22DF pressure, address 0x5C
part("U7","Package_LGA:ST_HLGA-10_2x2mm_P0.5mm_LayoutBorder3x2y","LPS22DF","ST LPS22DFTR",
     {"1":"+3V3","2":"I2C_SCL","3":"GND","4":"I2C_SDA","5":"GND","6":"+3V3","8":"GND","9":"GND","10":"+3V3"},
     "Air pressure: Floor changes, stairs, elevators. Sits under the case vent")
C("C14","100n","+3V3","GND",desc="U7 VDD")
# SHT40 temperature + humidity, address 0x44. DFN-4: 1 SDA, 2 SCL, 3 VDD, 4 VSS. Beside the pressure sensor, under the same vent.
part("U11","Sensor_Humidity:Sensirion_DFN-4_1.5x1.5mm_P0.8mm_SHT4x_NoCentralPad","SHT40","Sensirion SHT40-AD1B-R2",
     {"1":"I2C_SDA","2":"I2C_SCL","3":"+3V3","4":"GND"},"Room temperature and humidity at the vent")
C("C23","100n","+3V3","GND",desc="U11 VDD")
# LTR-303ALS-01 light sensor, address 0x29. 1 VDD, 2 NC, 3 GND, 4 SCL, 5 INT (open, no pin left for it), 6 SDA.
part("U12","OptoDevice:Lite-On_LTR-303ALS-01","LTR-303ALS","Lite-On LTR-303ALS-01",
     {"1":"+3V3","3":"GND","4":"I2C_SCL","6":"I2C_SDA"},"Light level: indoors or outdoors, in a pocket or not")
C("C24","100n","+3V3","GND",desc="U12 VDD")

# ---- Microphone (I2S, digital), now with its power switched ----
# ICS-43434 bottom-port; port hole goes through the board and the case floor. L/R=GND -> left slot.
part("U8","Sensor_Audio:InvenSense_ICS-43434-6_3.5x2.65mm","ICS-43434","TDK InvenSense ICS-43434",
     {"1":"I2S_WS","2":"GND","3":"GND","4":"I2S_SCK","5":"MIC_VDD","6":"I2S_SD"},"Digital microphone: backup audio of the walk")
C("C16","100n","MIC_VDD","GND",desc="U8 VDD")
part("Q1",SOT23,"AO3401A","AOS AO3401A",{"1":"MIC_EN_N","2":"+3V3","3":"MIC_VDD"},"Microphone power switch (P-channel): off in sleep")  # 1 G, 2 S, 3 D
R("R27","100k","+3V3","MIC_EN_N","Microphone off by default")

# ---- Vibration motor: 8 mm coin motor stuck inside the lid, two wires to MP1/MP2 ----
part("MP1","TestPoint:TestPoint_Pad_1.5x1.5mm","MOTOR+","motor pad",{"1":"+3V3"},"Vibration motor red wire")
part("MP2","TestPoint:TestPoint_Pad_1.5x1.5mm","MOTOR-","motor pad",{"1":"MOTOR_N"},"Vibration motor black wire")
part("Q2",SOT23,"AO3400A","AOS AO3400A",{"1":"HAPTIC","2":"GND","3":"MOTOR_N"},"Vibration motor driver (N-channel)")  # 1 G, 2 S, 3 D
R("R28","100k","HAPTIC","GND","Motor off by default")
part("D8",SOD323,"BAT54WS","BAT54WS Schottky 30 V 0.2 A",{"1":"+3V3","2":"MOTOR_N"},"Motor flyback diode")  # pad1=K
part("M1","","Motor","8 mm coin vibration motor, 3 V, 2.0-2.7 mm thick, wire leads",{},
     "Buzz to confirm a press without looking. Hand-fitted: stuck inside the lid, wires to MP1/MP2","hand-fit")

# ---- Battery bar: 3 green LEDs, active low ----
for i in (1,2,3):
    part(f"D{2+i}","LED_SMD:LED_0603_1608Metric","Green","0603 green LED",{"1":f"LED_B{i}_K","2":"+3V3"},f"Battery bar {i}/3")
    R(f"R{13+i}","2.2k",f"LED_B{i}_K",f"LED_B{i}","Battery bar LED")

# ---- Test pads (bottom) and mounting ----
for i,(n) in enumerate(["+3V3","GND","UART_TX","UART_RX","EN","BOOT","VBAT"]):
    part(f"TP{i+1}","TestPoint:TestPoint_Pad_D1.0mm",n,"test pad",{"1":n},"Factory test / recovery")
# Reserved for a possible later modem (no modem in v0.3): spare UART, power enable, wake, and the system rail.
for i,(n) in enumerate(["CELL_TX","CELL_RX","CELL_EN","CELL_WAKE","VSYS"]):
    part(f"TP{i+8}","TestPoint:TestPoint_Pad_D1.0mm",n,"test pad",{"1":n},"Reserved: spare UART, enable and wake for a later add-on; VSYS for current measurement")
part("H1","MountingHole:MountingHole_2.2mm_M2","M2","",{},"Case screw")
part("H2","MountingHole:MountingHole_2.2mm_M2","M2","",{},"Case screw")

# One short end of the board (y >= ANT_Y, the battery end) is kept free of copper pour and of parts taller than 1 mm,
# so a later revision could turn it into an antenna clearance zone. Only the two vent sensors sit there.
ANT_Y = 38.0
I2C_ADDR = {"U5":0x68,"U10":0x6A,"U6":0x30,"U7":0x5C,"U9":0x36,"U12":0x29,"U11":0x44}
