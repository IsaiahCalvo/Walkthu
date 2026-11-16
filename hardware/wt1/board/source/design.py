"""Walkthru Tracker v1 (WT-1) rev v0.2: parts and wiring. Single source of truth.
Each part: ref -> (footprint, value, mpn, {pad: net}). Unlisted pads are no-connect."""
R0402="Resistor_SMD:R_0402_1005Metric"; C0402="Capacitor_SMD:C_0402_1005Metric"; C0603="Capacitor_SMD:C_0603_1608Metric"
P = {}
def part(ref, fp, value, mpn, pads, desc=""):
    P[ref] = dict(fp=fp, value=value, mpn=mpn, pads=pads, desc=desc)
def R(ref, val, a, b, desc=""): part(ref, R0402, val, f"0402 {val} 1%", {"1":a,"2":b}, desc)
def C(ref, val, a, b, fp=C0402, desc=""): part(ref, fp, val, f"{'0603' if fp==C0603 else '0402'} {val} X5R/X7R", {"1":a,"2":b}, desc)

# ---- USB-C in, ESD ----
usb = {p:"VBUS" for p in ("A4","B4","A9","B9")}
usb.update({p:"GND" for p in ("A1","B1","A12","B12","S1")})
usb.update({"A5":"CC1","B5":"CC2","A6":"USB_DP_C","B6":"USB_DP_C","A7":"USB_DN_C","B7":"USB_DN_C"})
part("J1","Connector_USB:USB_C_Receptacle_HRO_TYPE-C-31-M-12","USB-C","HRO TYPE-C-31-M-12",usb,"Charging and firmware updates")
R("R1","5.1k","CC1","GND","USB-C sink ID"); R("R2","5.1k","CC2","GND","USB-C sink ID")
part("U1","Package_TO_SOT_SMD:SOT-23-6","USBLC6-2SC6","ST USBLC6-2SC6",
     {"1":"USB_DN_C","6":"USB_DN_C","3":"USB_DP_C","4":"USB_DP_C","2":"GND","5":"VBUS"},"USB ESD protection")
R("R3","22","USB_DN_C","USB_DN","USB series"); R("R4","22","USB_DP_C","USB_DP","USB series")

# ---- Battery charger ----
part("U2","Package_TO_SOT_SMD:SOT-23-5","MCP73831-2-OT","Microchip MCP73831T-2ACI/OT",
     {"1":"CHG_STAT","2":"GND","3":"VBAT","4":"VBUS","5":"PROG"},"Li-Po charger, 4.2 V")
R("R5","2k","PROG","GND","Charge current 500 mA"); C("C1","4.7u","VBUS","GND",C0603); C("C2","4.7u","VBAT","GND",C0603)
part("D1","LED_SMD:LED_0603_1608Metric","Orange","0603 orange LED",{"1":"CHG_LED_K","2":"VBUS"},"Charging light")  # pad1=K
R("R6","1k","CHG_LED_K","CHG_STAT","Charge LED")
part("J2","Connector_JST:JST_SH_SM02B-SRSS-TB_1x02-1MP_P1.00mm_Horizontal","Battery","JST SM02B-SRSS-TB",
     {"1":"VBAT","2":"GND"},"Li-Po 503450 (~1000 mAh, 5 mm), 1.0 mm JST-SH, 2.9 mm tall. Pin 1 = + (marked on silk); order the cell with red lead on pin 1")
part("SW1","Button_Switch_SMD:SW_SPDT_PCM12","Power","C&K PCM12SMTR",{"1":"VSYS","2":"VBAT","3":"SW_NC"},"On/off slide switch")

# ---- 3.3 V regulator ----
part("U3","Package_TO_SOT_SMD:SOT-23-5","XC6220B331MR","Torex XC6220B331MR-G",
     {"1":"VSYS","2":"GND","3":"VSYS","5":"+3V3"},"3.3 V, 1 A low-dropout regulator")
C("C3","10u","VSYS","GND",C0603); C("C4","10u","+3V3","GND",C0603)
R("R7","1M","VSYS","VBAT_SENSE","Battery level divider"); R("R8","1M","VBAT_SENSE","GND","Battery level divider")
C("C5","100n","VBAT_SENSE","GND")
R("R17","10k","VBUS","VBUS_SENSE","USB power sense divider (5 V -> 3 V)"); R("R18","15k","VBUS_SENSE","GND","USB power sense divider")

# ---- ESP32-S3 module (Wi-Fi scan + Bluetooth LE + 16 MB flash) ----
esp = {"1":"GND","40":"GND","41":"GND","2":"+3V3","3":"EN",
       "13":"USB_DN","14":"USB_DP","27":"BOOT",
       "39":"VBAT_SENSE",   # IO1 / ADC1_CH0
       "12":"I2C_SDA","17":"I2C_SCL",   # IO8, IO9
       "4":"IMU_INT1","5":"MAG_DRDY",   # IO4, IO5 (pressure sensor is polled, no interrupt line)
       "7":"BTN_MARK","8":"LED_STATUS",   # IO7 (also deep-sleep wake), IO15
       "9":"LED_B1","10":"LED_B2","11":"LED_B3",   # IO16-18 battery bar
       "38":"VBUS_SENSE",   # IO2: USB power present (charging)
       "18":"I2S_SCK","19":"I2S_WS","20":"I2S_SD",   # IO10-12 microphone
       "37":"UART_TX","36":"UART_RX"}
part("U4","RF_Module:ESP32-S3-WROOM-1","ESP32-S3-WROOM-1-N16R8","Espressif ESP32-S3-WROOM-1-N16R8",esp,
     "Brain + radios. Pre-certified module (FCC/CE), so the board needs no radio certification of its own")
C("C6","10u","+3V3","GND",C0603); C("C7","100n","+3V3","GND")
R("R9","10k","+3V3","EN","Enable pull-up"); C("C8","1u","EN","GND",desc="Power-on reset delay")
R("R10","10k","+3V3","BOOT","Boot strap pull-up")
part("SW2","Button_Switch_SMD:SW_SPST_PTS810","Boot","C&K PTS810SJM250SMTRLFS",{"1":"BOOT","2":"GND"},"Hold at power-on to load firmware")
part("SW3","Button_Switch_SMD:SW_SPST_TL3342","Mark","E-Switch TL3342F160QG",{"1":"BTN_MARK","2":"GND"},"Press = 'I am here' / start-stop")
part("D2","LED_SMD:LED_0603_1608Metric","Green","0603 green LED",{"1":"LED_K","2":"+3V3"},"Status light")
R("R11","1k","LED_K","LED_STATUS","Status LED (active low)")
R("R12","4.7k","+3V3","I2C_SDA","I2C pull-up"); R("R13","4.7k","+3V3","I2C_SCL","I2C pull-up")

# ---- Sensors (all on one I2C bus) ----
# ICM-42688-P motion sensor (accel + gyro), LGA-14 2.5x3. Pin map per TDK DS-000347 rev1.x: pin1 AP_SDO/AD0=GND (0x68), pins 2,3 reserved NC, pin7 GND,
# pin10 RESV must NOT go to GND -> VDDIO, pin11 RESV float, pin12 CS high = I2C.
part("U5","Package_LGA:LGA-14_3x2.5mm_P0.5mm_LayoutBorder3x4y","ICM-42688-P","TDK ICM-42688-P",
     {"1":"GND","4":"IMU_INT1","5":"+3V3","6":"GND","7":"GND","8":"+3V3","10":"+3V3","12":"+3V3","13":"I2C_SCL","14":"I2C_SDA"},
     "6-axis motion sensor: steps, turns, tilt")
C("C9","100n","+3V3","GND",desc="U5 VDD"); C("C10","2.2u","+3V3","GND",desc="U5 VDD bulk"); C("C11","100n","+3V3","GND",desc="U5 VDDIO")
# LIS2MDL magnetometer, address 0x1E
part("U6","Package_LGA:LGA-12_2x2mm_P0.5mm","LIS2MDL","ST LIS2MDLTR",
     {"1":"I2C_SCL","3":"+3V3","4":"I2C_SDA","5":"MAG_C1","6":"GND","7":"MAG_DRDY","8":"GND","9":"+3V3","10":"+3V3"},
     "3-axis magnet sensor: compass + building magnetic fingerprint")
C("C12","220n","MAG_C1","GND",desc="U6 set/reset cap"); C("C13","100n","+3V3","GND",desc="U6 VDD"); C("C15","10u","+3V3","GND",C0603,desc="U6 VDD bulk")
# LPS22DF pressure, address 0x5C
part("U7","Package_LGA:ST_HLGA-10_2x2mm_P0.5mm_LayoutBorder3x2y","LPS22DF","ST LPS22DFTR",
     {"1":"+3V3","2":"I2C_SCL","3":"GND","4":"I2C_SDA","5":"GND","6":"+3V3","8":"GND","9":"GND","10":"+3V3"},
     "Air pressure: Floor changes, stairs, elevators")
C("C14","100n","+3V3","GND",desc="U7 VDD")

# ---- Microphone (I2S, digital) ----
# ICS-43434 bottom-port; port hole goes through the board and the case floor. L/R=GND -> left slot.
part("U8","Sensor_Audio:InvenSense_ICS-43434-6_3.5x2.65mm","ICS-43434","TDK InvenSense ICS-43434",
     {"1":"I2S_WS","2":"GND","3":"GND","4":"I2S_SCK","5":"+3V3","6":"I2S_SD"},"Digital microphone: backup audio of the walk")
C("C16","100n","+3V3","GND",desc="U8 VDD")
# ---- Battery bar: 3 green LEDs, active low ----
for i in (1,2,3):
    part(f"D{2+i}","LED_SMD:LED_0603_1608Metric","Green","0603 green LED",{"1":f"LED_B{i}_K","2":"+3V3"},f"Battery bar {i}/3")
    R(f"R{13+i}","2.2k",f"LED_B{i}_K",f"LED_B{i}","Battery bar LED")

# ---- Test pads (bottom) and mounting ----
for i,(n) in enumerate(["+3V3","GND","UART_TX","UART_RX","EN","BOOT","VBAT"]):
    part(f"TP{i+1}","TestPoint:TestPoint_Pad_D1.0mm",n,"test pad",{"1":n},"Factory test / recovery")
part("H1","MountingHole:MountingHole_2.2mm_M2","M2","",{},"Case screw")
part("H2","MountingHole:MountingHole_2.2mm_M2","M2","",{},"Case screw")
