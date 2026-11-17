# WT-1 changes, v0.2 to v0.3

On paper only. Nothing is ordered or built. Every current, hour and price here comes from datasheets or rough guesses. None is measured.

Source reports (research round of 2026-11-16): `power.md`, `sensors.md`, `cellular.md`, `code-review.md`, `phone.md`. The board is rebuilt from `board/source/design.py` by `board/source/run.sh`.

## What changed

| # | v0.2 | v0.3 | Why | Source |
| --- | --- | --- | --- | --- |
| 1 | No modem | Still no modem. Reserved only: the battery end of the board (last 10 mm) has no copper pour and no part over 1 mm; test pads for a spare UART (IO47, IO48), an enable (IO42), a wake line (IO21) and the system rail; a 1 A cell and a 1 A connector | The phone already carries the data link, and finding a lost tracker is done in the app | cellular.md |
| 2 | MCP73831 charger (U2), load on the battery pin, 500 mA | TI BQ24072RGTR with power path, 405 mA (R5 2.2k), 500 mA USB limit, cell temperature input, 5 h safety timer. Needs no firmware | The old charger never saw "full" while the tracker ran, had no timer and no temperature input, and a flat cell could boot-loop | power.md 0, 4 |
| 3 | Battery percent from a 1M/1M divider on the ADC | MAX17048 fuel gauge (U9) on the cell, address 0x36, alert line to IO6. Divider kept as unfitted pads (R7, R8, C5) | A voltage reading is 10 to 20 % wrong and useless while charging | power.md 3 |
| 4 | No slow crystal; LEDs on IO15 and IO16 | 32.768 kHz crystal (Y1, Epson FC-135, 7 pF load) on IO15/IO16 with two 6.8 pF caps (was the 12.5 pF part with 18 pF; see "Free checks" below). Status LED moved to IO38, battery-bar LED 1 to IO39 | Bluetooth light sleep drops from about 3.3 mA to 0.23 mA, and the device clock stops drifting | power.md 0, code-review.md |
| 5 | Slide switch in the battery line | Slide switch drives the regulator's enable pin (1M pull-down, 100 nF) | The switch now carries micro-amps, not radio peaks. The cell still charges with the switch off | power.md 0 |
| 6 | Microphone always powered | Microphone power goes through Q1 (AO3401A), off unless IO13 is driven low | Saves 12 uA asleep, and the mic is truly off when not recording | power.md 0 |
| 7 | 2-pin battery plug | 3-pin JST-SH (SM03B): +, NTC, -. Cell: 503450 with protection board and 10k NTC | The charger stops when the cell is too hot or cold | power.md 2 |
| 8 | Button pin had no resistor | 100k pull-up (R26) on the button | Wake from sleep no longer depends on firmware pulls | code-review.md H1 |
| 9 | 10k/15k divider from USB 5 V into IO2 | Divider removed. IO2 reads the charger's "USB present" pin (open drain, low = USB). Charge state on IO41 behind a diode (D7) | With the 3.3 V rail off, 5 V could feed the ESP32 through its pin. A check in `check.py` now looks for any such path | code-review.md M6 |
| 10 | No dock pads | Two gold pads on the back (5 V, ground) and an unfitted diode D6 | A charging dock can come later with no new board. The 5 V pad stays dead until D6 is fitted, so it is safe on the outside of the case | power.md 5 |
| 11 | Case 7.2 mm, 0.3 mm room for the cell | **Case 7.7 mm, same 503450 cell.** Cell bay 5.8 mm: 5.0 cell, 0.2 tolerance, 0.5 swell room, 0.1 foam | See "Cell and case" below | power.md 2 |
| 12 | One motion sensor | Second footprint U10 for ST LSM6DSV16X (0x6A, interrupt on IO14), fitted on boards 4 and 5 only | Real walks decide if it earns its place | sensors.md 1 |
| 13 | LIS2MDL magnet sensor (0x1E) | MEMSIC MMC5983MA (0x30), on the left edge | 7 times lower noise, and it removes its own offset | sensors.md 2 |
| 14 | Pressure sensor under two open holes beside the button | Pressure sensor moved 12 mm from the button, in a walled chamber with a foam gasket and a seat for an ePTFE membrane | A squeeze on the case can no longer look like a Floor change | sensors.md 3 |
| 15 | No light sensor | Lite-On LTR-303ALS (U12, 0x29) under a lid window | Indoors or outdoors, pocket or not | sensors.md 6 |
| 16 | No humidity sensor | Sensirion SHT40 (U11, 0x44) in the vent chamber | Room conditions, and it helps correct the pressure sensor | sensors.md 6 |
| 17 | No buzz | 8 mm coin motor stuck in the lid, driven by Q2 (AO3400A) from IO40, with a flyback diode | Confirms a press without looking | sensors.md 6 |
| 18 | No pairing mark | Flat 14 mm patch on the back of the case for a QR label | Pairing with no guessing | sensors.md 6, phone.md |
| 19 | I2C at 1 MHz with 4.7k pull-ups | I2C at 400 kHz, pull-ups 2.2k (R12, R13) | 1 MHz was out of spec. At 400 kHz with 7 parts on the bus, 4.7k gives about 360 ns rise (limit 300); 2.2k gives about 170 ns | code-review.md H3 |
| 20 | Boot button far from its pin; reset parts far from theirs | Boot button beside module pin 27; reset parts beside pin 3; module supply caps at pin 2 | Shorter tracks, and it frees the left edge for the magnet sensor | layout |
| 21 | One cap at the regulator input | 4.7 uF at the charger output (C25) plus 22 uF at the regulator (C3; was 10 uF, see "Free checks") | The charger datasheet wants its output cap at the chip | TI datasheet |

## Where a decision met a datasheet

These are the places where the plan as written did not hold. Each one is settled as shown.

| Decision | What the datasheet says | What v0.3 does |
| --- | --- | --- |
| 100k pull-down on the regulator enable | 100k from a 3.7 V line wastes 37 uA all the time the switch is on. That is as much as the rest of the sleeping board | 1M (3.7 uA). The switch also ties the pin hard to ground when off |
| Light sensor for the 100/120 Hz flicker cue | Neither part named in the report can see flicker. LTR-303 measures over 50 ms or more; VEML7700 over 25 ms or more (and it is 3 mm tall) | LTR-303 fitted for light level only. The flicker cue needs a different part and a free pin. **Not in v0.3** |
| NFC tag footprint "if it fits" | The chip fits. The coil (about 15 x 15 mm with no copper near it) does not: the only copper-free area is the antenna reserve, beside the battery pouch | **Not reserved.** The QR label does the pairing job. A stick-on NFC tag inside the lid would need no board change |
| 1 uF on the fuel gauge | MAX17048 datasheet asks for 0.1 uF | 0.1 uF (C17) |
| Charger "EN1 high" | EN1 has a 285k pull-down inside. Tied to the system rail it would drain 13 uA from the cell for ever | EN1 follows USB 5 V through 100k (R20), so it draws nothing when unplugged |
| Charge light on the charger's status pin, same pin to the ESP32 | The light runs from 5 V, so the pin floats near 3.5 V when not charging. That would be a new back-power path | Diode D7 between the status pin and IO41 |
| "A cell and connector rated for 1 A" | Done: 503450 at 1C is 1 A; JST-SH is 1 A a pin. The board's own battery tracks are 0.3 mm, sized for today's 0.4 A | A modem revision would have to redraw those tracks anyway |
| Second motion sensor on 2 of 5 boards | The usual low-cost assembly service fits either 2 or all 5 of an order, with one parts list per order | See the prototype plan in the README: fit by hand on two boards, or place a second small order |
| MMC5983MA supply | Needs 2.8 to 3.6 V | Fine on the 3.3 V rail. Its SET/RESET cap (10 uF, C12) sits beside the chip |

## Cell and case: the pick

**Keep the 503450 cell (about 1000 mAh). Make the case 7.7 mm thick, up from 7.2 mm.**

- 0.3 mm of room was too little. A pouch cell can grow half a millimetre over its life, and a cell pressed by its case is the unsafe kind.
- Half a millimetre is not felt on a lanyard card.
- The thinner 453450 cell would fit 7.2 mm, but it holds about 13 % less and at 1C gives under 1 A, which misses the 1 A reserve.
- The extra height is also what lets the 2.7 mm motor sit in the lid over the board (4.7 mm clear, 4.0 needed).

Still open: the bay is exactly 50 mm long. Many "503450" cells are 51 to 53 mm with the protection board folded on. Get the vendor's drawing before printing the case. If no cell fits 50 mm, the card grows from 52.6 to about 54 mm wide.

## Firmware must follow

Pins are ESP32-S3 GPIO numbers. Firmware 0.3 (BOOT event, crash-safe flash ring, watchdog, battery steps, optional command ack, I2C at 400 kHz) was written for the v0.2 pins. Of the list below, only `esp32/main/board.h` has been brought up to date so far (see "Where the firmware stands" at the end of this section).

| Signal | v0.2 | v0.3 | What firmware must do |
| --- | --- | --- | --- |
| Status LED | IO15 | **IO38** | Change the pin. Still active low |
| Battery-bar LED 1 | IO16 | **IO39** | Change the pin. Still active low. LEDs 2 and 3 stay on IO17 and IO18 |
| 32.768 kHz crystal | none | IO15, IO16 | Never configure these two pins as GPIO. Select the external 32 kHz crystal as the slow clock and as the Bluetooth sleep clock. Check at boot that it started; fall back to the internal clock and report it if not |
| USB present | IO2, high = USB (divider) | IO2, **low = USB** (charger PGOOD, open drain, 100k pull-up on the board) | Flip the sense. Wake on low. Use this, not battery voltage, to decide "never sleep on the charger" |
| Charging | guessed from voltage | **IO41, low = charging** (100k pull-up on the board) | New input. Full = USB present and IO41 high. Not an RTC pin: it cannot wake the chip, and does not need to |
| Fuel gauge | none | I2C 0x36, alert on **IO6** (low = alert, RTC pin) | Read percent, cell voltage and charge rate from the gauge. Stop reading the ADC |
| Battery ADC | IO1, 1M/1M divider | IO1, divider not fitted | Do not use. Only for a board where R7, R8, C5 are fitted by hand |
| Button | IO7, pull-up from firmware | IO7, 100k pull-up on the board | Nothing required. Wake on low still works; button and USB can now share one "any low" wake |
| Magnet sensor | LIS2MDL, 0x1E, data-ready on IO5 | **MMC5983MA, 0x30**, interrupt on IO5 (active high) | New driver: 18-bit data, SET/RESET pair to remove offset, product-id check. Read it while the LEDs and motor are off |
| Second motion sensor | none | LSM6DSV16X at **0x6A**, interrupt on **IO14** (RTC pin) | Probe at boot. It is missing on boards 1 to 3: then turn on the pin's pull-down or leave the input off |
| Light sensor | none | LTR-303ALS at **0x29** | New driver. No interrupt line (no pin left) |
| Temperature and humidity | none | SHT40 at **0x44** | New driver. Reads warm inside the case: correct it |
| Microphone power | always on | **IO13 low = on** (off when high or floating) | Drive low, wait for the mic to start, then start I2S. Before switching off, stop the I2S clocks and drive SCK, WS low, or they feed the unpowered mic |
| Vibration motor | none | **IO40 high = on** (100k pull-down on the board) | Short pulses (50 to 200 ms). Ignore motion and magnet samples during a pulse and about 50 ms after. No buzz when the battery is very low |
| I2C speed | 1 MHz | **400 kHz** | Set `scl_speed_hz = 400000` for every part |
| Power switch | cuts the battery | turns the 3.3 V regulator off | Power can vanish at any moment as before, so the backlog pointers must be saved to flash. The gauge and charger keep running with the switch off |
| Reserved pads | none | IO47 (TX), IO48 (RX), IO42 (enable), IO21 (wake) | Leave as inputs with pull-downs. Do not use for anything else |
| Board version | none | no pin spare | Tell v0.3 from v0.2 by finding the gauge at 0x36 |
| Deep sleep | LED pins float | same, on the new pins | Hold LED pins high (or isolate them) in sleep, and hold IO13 high and IO40 low |

I2C addresses on the bus: 0x29 light, 0x30 magnet, 0x36 gauge, 0x44 humidity, 0x5C pressure, 0x68 motion, 0x6A second motion. No two are the same.

Pin budget: every usable GPIO is now taken. Left over are only IO3, IO45, IO46 (boot straps, kept open) and IO35 to IO37 (used inside the module by its memory).

### Where the firmware stands (checked 2026-11-16)

`esp32/main/board.h` was still the v0.2 plan: it drove the status LED and battery LED 1 on IO15 and IO16, which on v0.3 are the crystal pins. It now holds the v0.3 plan:

| Define | Pin | Was |
| --- | --- | --- |
| `PIN_LED_STATUS`, `PIN_LED_B1` | IO38, IO39 | IO15, IO16 |
| `PIN_XTAL_32K_P`, `PIN_XTAL_32K_N` | IO15, IO16 (never GPIO) | none |
| `PIN_GAUGE_ALRT` | IO6 | none |
| `PIN_VBUS_SENSE` | IO2, now low = USB | IO2, high = USB |
| `PIN_CHG_N` | IO41 | none |
| `PIN_MIC_EN_N` | IO13 | none |
| `PIN_HAPTIC` | IO40 | none |
| `PIN_IMU2_INT1` | IO14 | none |
| `PIN_CELL_TX`, `_RX`, `_EN`, `_WAKE` | IO47, IO48, IO42, IO21 | none |
| `I2C_ADDR_*` | 0x29, 0x30, 0x36, 0x44, 0x5C, 0x68, 0x6A | literals in `sensors.c` |

Unchanged and correct: I2C on IO8/IO9, motion interrupt IO4, magnet interrupt IO5, button IO7, LEDs 2 and 3 on IO17/IO18, I2S on IO10 to IO12, ADC on IO1. `sensors.c` now takes the motion and pressure addresses from `board.h`. `make test` (246 checks) and `host-check/check.sh` both pass after the change.

Still to do before firmware runs right on a v0.3 board (each is code, not a pin define):

Done since: `board.c` now reads IO2 low as USB and wakes from deep sleep on IO2 low (RTC pull-up on), reads the cell from the MAX17048 (VCELL, register 0x02) when the gauge answers at 0x36 and falls back to the ADC divider on a v0.2 board, and takes charging from IO41 (low = charging). `make test` and `host-check/check.sh` pass.

1. `sensors.c`: the magnet driver is still the LIS2MDL one on 0x1E. It reports a magnet fault on v0.3 until an MMC5983MA driver is written. It was left on 0x1E on purpose: pointing LIS2MDL register writes at another chip is worse than a clean "missing".
2. New: 32 kHz crystal as the slow clock (sdkconfig), mic power on IO13, motor on IO40, second motion sensor probe on 0x6A, light and humidity drivers, sleep holds for IO13 and IO40.

## Free checks (KAL-690, 2026-11-17)

Free tools other hardware makers use before ordering were run on this design: an ngspice model of the power path (cell, charger path, regulator, radio and motor bursts), KiCad's own design-rule check, an ESP-IDF build of the firmware, a QEMU boot, and the host tests under AddressSanitizer and UndefinedBehaviorSanitizer. What changed:

| What the check found | Change |
| --- | --- |
| Power model: with an aged cell (0.3 ohm) and radio plus motor at once, the 3.3 V rail sags under 3.2 V below about 3.5 V at the cell. The firmware ran on to 3.40 V. | Firmware stops cleanly at 3.50 V (2 s in a row) and will not start a walk under 3.60 V without USB power. Rule in `wt_core.c`: the motor must never buzz during a radio scan or below about 3.6 V. |
| The gauge was fitted but its own charge percent (register 0x04) was never read; the percent came from a voltage table. | New `hal_batt_soc()`. The firmware uses the gauge percent when there is a gauge, the voltage table otherwise. The voltage stop stays as a safety net. |
| Gauge voltage maths: `raw * 78125` overflows 32 bits above about 4.29 V, so a full cell read wrong. | Now `raw * 5 / 64` (the same 78.125 uV step). |
| C3, 10 uF 0603: at 4 V bias such a part keeps only about 5 uF, under the regulator datasheet's 10 uF. | 22 uF, 0603, 10 V X5R. With C25 (4.7 uF) on the same line that gives the regulator its 10 uF at 4 V. An 0805 keeps more, but moving to it broke the auto-routing, so the footprint stays 0603. |
| Y1: the FC-135 can be up to 70 kOhm, the ESP32-S3's limit, and the 12.5 pF version is the hardest to start. | 7 pF version, with 6.8 pF caps (2 x (7 - 3.5 pF stray)). Its LCSC number is not filled in yet: find it before ordering. |
| The STEP export has no part bodies (KiCad's 3D library is not installed here, and `run.sh` hides that error). | Not fixed. Do not use `wt1-board.step` for a fit check. Part heights were checked from the KiCad models by hand instead: SW1 under the motor still fits (4.2 of 4.7 mm). |

`make test` (now with gauge tests), the sanitizer run and the ESP-IDF build pass. The ESP-IDF Python tools were installed from PyPI because Espressif's download server is blocked here.

## Unproven until real hardware

1. Every current and every hour of battery life. Measure with a current profiler on board 1.
2. That the 32.768 kHz crystal (7 pF part) starts and stays within tolerance with 6.8 pF caps. The right value depends on the board's stray capacitance.
3. That Bluetooth really reaches light sleep between packets with Wi-Fi scans and a Bluetooth scan also running.
4. The MMC5983MA footprint. KiCad's generic 16-pin 3 x 3 mm pattern is used; check it against MEMSIC's drawing before ordering. Same for LTR-303 and the BQ24072 pad.
5. Magnet sensor readings next to the module's shield, the case screw (use brass or A2 stainless), the crystal and the tact switches. The motor's magnet is 30 mm away but is a permanent magnet.
6. The vent: that the membrane passes pressure changes fast enough, that the gasket seals, and that a squeeze no longer shows.
7. SHT40 and the pressure sensor reading warm inside the case, and how much the charger heats them.
8. Charger heat in a closed 7.7 mm case at 405 mA (about 0.5 W in the chip, up to 0.8 W on an empty cell).
9. The cell: real size with its protection board, NTC value and wire order (+, NTC, -), 1 A rating.
10. The light sensor behind a thin plastic skin: how much light gets through, and whether the LEDs leak into it.
11. The motor: strength through the lid, the dip on the 3.3 V rail when it starts, and how much it shakes the motion sensors.
12. Microphone start-up after its power is switched, and no clicks or back-feeding through the I2S pins.
13. Deep-sleep current (datasheet sum: about 45 to 50 uA with the switch on, about 12 uA with it off).
14. The antenna reserve. It is at the battery end because the other short end holds the Wi-Fi antenna. A cellular antenna there would sit beside the battery and would likely work badly; the report itself says a real cellular version needs a longer board.
15. The board was routed by the project's own small auto-router, not by a person. It passes the design-rule check, but nobody has looked at return paths, the crystal's neighbours or the USB pair. Have a person review it before ordering.
16. The LCSC part numbers and prices. All are "likely; confirm".
