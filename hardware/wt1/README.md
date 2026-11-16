# Walkthru Tracker WT-1, v0.3

A card-sized device the salesperson wears on a lanyard, belt clip or in a pocket. It records how they move through a building and sends it to Walkthru over Bluetooth, so each photo, note and audio clip gets a "you were here" spot on the plan. No camera. Linear: KAL-643 (device), KAL-645 (Walkthru side).

**Status:** designed and tested in simulation only. Nothing has been ordered or built. Every current, hour and price below is from datasheets or a rough guess, not measured.

The full list of v0.3 changes, with the reason for each, is in [`CHANGES-v0.3.md`](CHANGES-v0.3.md).

## The device

| | v0.3 |
| --- | --- |
| Shape | **52.6 × 92.3 × 7.7 mm card** (0.5 mm thicker than v0.2, so the cell has room to swell) |
| Weight (estimate) | about 36 g (cell ~19 g, board ~4 g, printed case ~12 g, motor ~1 g) |
| Board | 44 × 48 mm, 0.8 mm thick, 4 layers (inner layers: ground plane and 3.3 V plane). Routed by the project's own router; design-rule check 0 errors |
| Brain and radios | Espressif ESP32-S3-WROOM-1 (Wi-Fi scan, Bluetooth LE), with a 32.768 kHz crystal so Bluetooth can sleep between packets |
| Sensors | Motion TDK ICM-42688-P; magnet MEMSIC MMC5983MA; air pressure ST LPS22DF and humidity Sensirion SHT40 in a sealed vent chamber; light Lite-On LTR-303ALS; microphone TDK ICS-43434 (switched off unless recording); footprint for a second motion sensor (ST LSM6DSV16X, boards 4 and 5 only) |
| Power | 503450 Li-Po (about 1000 mAh, 3 wires with temperature sensor), TI BQ24072 charger with power path (405 mA), MAX17048 fuel gauge for a true percent, USB-C, slide switch on the regulator enable |
| Feedback | Status light, 3-light battery bar, 8 mm coin motor in the lid for a buzz on press |
| Pairing | Flat patch on the back of the case for a QR label |
| Parts cost (rough guess) | about $24 per board for boards 1 to 3, $27 with the second motion sensor. Cell, case and assembly not included. v0.2 was about $16 |

## How it's used

- **Pair once:** open a walk in the Walkthru phone app, tap *Find tracker*, or scan the QR label. Tap *Use this one*, its lights blink, tap *Yes, pair it*. The phone shows its normal Bluetooth "Pair" prompt the first time.
- **Start and stop:** it follows the walk recording on its own. Without the phone, hold the button 1.5 s to start or stop.
- **"I am here":** a short press marks your exact spot, and the tracker buzzes once. The tracker snaps to it from that moment on.
- **Battery:** press once to see the battery bar. The phone app shows the percentage from the fuel gauge. It warns at 15 %, goes to minimum mode at 5 % (slower scans, microphone off), and stops cleanly at 2 % or under 3.40 V.
- **Out of range:** it keeps recording into its own flash memory and catches up when the phone is back. The record survives a crash or a sudden power cut.
- **Sleep:** after 10 minutes idle and unplugged it powers down; the button or USB wakes it. The slide switch turns it fully off; the cell still charges with the switch off.

## Battery life (estimate, to be measured)

1000 mAh cell. Tracking with Wi-Fi and Bluetooth scanning uses roughly 60 to 90 mA, so **about 11 to 16 hours** of walking. The 32 kHz crystal lets Bluetooth light-sleep at about 0.23 mA instead of 3.3 mA between packets. Asleep it should draw about 45 to 50 uA with the switch on and about 12 uA with it off (datasheet sums).

## Test results (simulation)

The firmware's real logic runs on a computer against simulated sensors, sends real Bluetooth-format packets, and Walkthru's tracker code turns them into a path. Test building: 40 × 24 m, two Floors, stairs and an elevator. Each walk: 275 s, 146 m, up the stairs, down the elevator, 5 Nodes (one dropped on another Floor's Page), one "I am here" press, and a 45 s Bluetooth drop. Nine walks, including 3× worse sensors and a plan drawn 2% off scale. Full table: `sim-results/sweep.csv`. These runs are from v0.2; the v0.3 sensor changes are not in the simulator yet.

| | Result |
| --- | --- |
| Spot error after the walk | 0.8 to 1.0 m on average; 9 in 10 points within 1.4 to 1.7 m |
| Spot error live, during the walk | 1.5 to 2.2 m on average (worst in the first ~45 s, before it knows which way you face) |
| Right Floor | 97% of the time; stairs and elevator found on every walk |
| Photo / note spots | within 1.5 m on every walk |
| Bluetooth | 0 lost packets, including the 45 s drop (caught up from memory) |
| Clock line-up with the phone | within 2.3 ms |
| Without the plan's walls and Nodes | ~16 m off. The plan is what makes it work. |

Real buildings will be worse than this. Wi-Fi and magnetic matching are recorded but not used yet; they are the next things to add once real walks exist.

## Firmware 0.3

`make test` in `firmware/` runs **246 checks**, all passing. New in 0.3:

- A BOOT event tells the app why the tracker started (power on, crash, watchdog, brown-out, wake).
- Crash-safe flash ring (`core/wt_store.c`): the backlog survives a crash or a power cut mid-write.
- Watchdog on the main loop: a hang of 5 s resets the chip, and the BOOT event says so.
- Battery steps: warn at 15 %, minimum mode at 5 % (slower scans, mic off), clean stop at 2 % or under 3.40 V for 2 s.
- Optional `WT_CMD_ACK`, so the app knows a command arrived.
- I2C at 400 kHz (1 MHz was out of spec).

The firmware is not yet ready for a v0.3 board. `esp32/main/board.h` now has the v0.3 pins, but `board.c` still reads USB power the v0.2 way round and reads the battery from a divider that is not fitted, and there are no drivers yet for the new magnet sensor, gauge, light and humidity sensors, motor or crystal. The list is in `CHANGES-v0.3.md`, "Firmware must follow".

## Files

| Path | What it is |
| --- | --- |
| `CHANGES-v0.3.md` | What changed from v0.2 and why, what the firmware must follow, what only a real board can prove |
| `firmware/core/` | Device logic in plain C: states, button, battery steps, packet format, flash ring, audio compression. Runs the same on the device and in the simulator |
| `firmware/esp32/` | ESP-IDF v5.3 project: sensors, Wi-Fi scan, Bluetooth (encrypted, bonded), flash memory, mic, sleep. `host-check/` syntax-checks it against the IDF headers without the full toolchain |
| `firmware/sim/` | Building and walk simulator (`walk_sim.py`), and the program that feeds it through the firmware (`sim_main.c`) |
| `firmware/test/` | 246 firmware checks (`make test`) |
| `firmware/sweep.sh` | Runs all 9 walks end to end through Walkthru's tracker |
| `board/` | KiCad 7 board, parts list with likely LCSC numbers, wiring table (the schematic as a table), positions for machine assembly, design-rule report, netlist and board checks |
| `board/source/` | Scripts that rebuild the board from `design.py`, route it, check it, export it and build the case. `sh board/source/run.sh <build-dir>` does it all |
| `board/render/` | Blender scene for the product pictures (still the v0.2 scene) |

Walkthru side: `packages/shared/src/tracker/` (packet decoding, clock fit, motion, particle-filter tracker, pairing), `apps/web/src/app/tracker-lab/` (Nightly page with pairing and walk replay) and `apps/mobile/src/features/tracker/` (phone card and real-Bluetooth adapter).

Gerbers, the board STEP model, board pictures, the case STL/STEP and a case picture are in the project files under `hardware/tracker-v3/`.

## Before ordering

Done in v0.3:
1. Power path charger, so running while charging no longer confuses the charger.
2. Fuel gauge, temperature-checked cell, 0.5 mm swell room for the cell.
3. Back-power check: `check.py` looks for any path from USB or the cell into an ESP32 pin with the 3.3 V rail off. None found.
4. Board passes the design-rule check with 0 errors, and the netlist and board checks with 0 failures.

Still open:
1. Get the cell vendor's drawing. The bay is exactly 50 mm long; many "503450" cells are 51 to 53 mm with the protection board folded on.
2. Check the MMC5983MA, LTR-303ALS and BQ24072 footprints against the makers' drawings (KiCad's generic patterns are used).
3. Have a person review the routing (the crystal's neighbours, the USB pair, return paths) before ordering.
4. Confirm LCSC stock and numbers; all are "likely; confirm".
5. Get a real quote for 5 assembled boards (v0.2's rough guess was $80 to $150; v0.3 has more parts).
6. Decide how to fit the second motion sensor on only boards 4 and 5 (by hand, or a second small order).
7. Print the case once and check the button feel, the light windows, the vent seal and the motor seat.
8. Bring the firmware up to the v0.3 pins and parts (see `CHANGES-v0.3.md`).

What only a real board can prove is listed at the end of `CHANGES-v0.3.md` (currents, crystal start-up, vent response, charger heat, motor shake, mic start-up and more).

## Next steps once approved

1. Order 5 boards and a few 503450 cells that fit the 50 mm bay, print the cases.
2. Flash the firmware over USB-C from the Mac.
3. Add `react-native-ble-plx` in a development build (Expo Go can't do Bluetooth) and pass a `BlePlxTrackerTransport` to the tracker card.
4. Walk a real building with a known route and compare.
