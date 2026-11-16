# Walkthru Tracker WT-1, v0.2

A card-sized device the salesperson wears on a lanyard, belt clip or in a pocket. It records how they move through a building and sends it to Walkthru over Bluetooth, so each photo, note and audio clip gets a "you were here" spot on the plan. No camera. Linear: KAL-643 (device), KAL-645 (Walkthru side).

**Status:** designed and tested in simulation only. Nothing has been ordered or built.

## What changed from v0.1

| | v0.1 | v0.2 |
| --- | --- | --- |
| Shape | 50 × 58 × 13.5 mm puck | **52.6 × 92.3 × 7.2 mm card** (battery beside the board, not under it) |
| Weight (estimate) | ~40 g | **~35 g** (cell ~19 g, board ~4 g, printed case ~12 g) |
| Board | 1.6 mm, 44 × 48 mm | 0.8 mm, 44 × 48 mm, 4 layers |
| Microphone | none | **TDK ICS-43434** digital mic, port in the case floor |
| Battery indicator | none | **3-light battery bar** on the top edge (shows 3 s after any press, pulses while charging) |
| Battery plug | 2 mm JST-PH | 1 mm JST-SH (2.9 mm tall), **"+" printed beside pin 1** |
| USB power sense | none | divider to IO2, so it knows when it's charging and never sleeps on the charger |
| Motion sensor wiring | pins 10/11 to GND (wrong) | **fixed against TDK's datasheet**: pins 1, 6, 7 GND; 5, 8, 10, 12 to 3.3 V; 2, 3, 9, 11 open |

## How it's used

- **Pair once:** open a walk in the Walkthru phone app, tap *Find tracker*. The closest tracker is on top. Tap *Use this one*, its lights blink, tap *Yes, pair it*. The phone shows its normal Bluetooth "Pair" prompt the first time.
- **Start and stop:** it follows the walk recording on its own. Without the phone, hold the button 1.5 s to start or stop.
- **"I am here":** a short press marks your exact spot. The tracker snaps to it from that moment on.
- **Battery:** press once to see the battery bar. The phone app also shows the percentage.
- **Out of range:** it keeps recording into its own memory (about an hour) and catches up when the phone is back.
- **Sleep:** after 10 minutes idle and unplugged it powers down; the button or USB wakes it.

## Battery life (estimate, to be measured)

1000 mAh cell. Tracking with Wi-Fi and Bluetooth scanning uses roughly 60 to 90 mA, so **about 11 to 16 hours** of walking. The mic adds little on its own, but streaming its audio over Bluetooth costs more; it is off unless the walk asks for it. Asleep it draws well under 0.1 mA, so it lasts months on a shelf.

## Test results (simulation)

The firmware's real logic runs on a computer against simulated sensors, sends real Bluetooth-format packets, and Walkthru's tracker code turns them into a path. Test building: 40 × 24 m, two Floors, stairs and an elevator. Each walk: 275 s, 146 m, up the stairs, down the elevator, 5 Nodes (one dropped on another Floor's Page), one "I am here" press, and a 45 s Bluetooth drop. Nine walks, including 3× worse sensors and a plan drawn 2% off scale. Full table: `sim-results/sweep.csv`.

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

## Files

| Path | What it is |
| --- | --- |
| `firmware/core/` | Device logic in plain C: states, button, battery bar, packet format, audio compression. Runs the same on the device and in the simulator |
| `firmware/esp32/` | ESP-IDF v5.3 project: sensors, Wi-Fi scan, Bluetooth (encrypted, bonded), flash memory, mic, sleep. `host-check/` syntax-checks it against the IDF headers without the full toolchain |
| `firmware/sim/` | Building and walk simulator (`walk_sim.py`), and the program that feeds it through the firmware (`sim_main.c`) |
| `firmware/test/` | 30 firmware checks (`make test`) |
| `firmware/sweep.sh` | Runs all 9 walks end to end through Walkthru's tracker |
| `board/` | KiCad 7 board, parts list with likely LCSC numbers, wiring table (the schematic as a table), positions for machine assembly, design-rule report (0 errors) |
| `board/source/` | Scripts that rebuild the board, route it, export it and build the case |
| `board/render/` | Blender scene for the product pictures |

Walkthru side: `packages/shared/src/tracker/` (packet decoding, clock fit, motion, particle-filter tracker, pairing), `apps/web/src/app/tracker-lab/` (Nightly page with pairing and walk replay) and `apps/mobile/src/features/tracker/` (phone card and real-Bluetooth adapter).

Gerbers, case STL/STEP and the pictures are in the project files under `hardware/tracker-v2/`.

## Before ordering

Done in v0.2:
1. Motion sensor pins checked and fixed.
2. Battery lead order: "+" on the silk; order the cell with the red lead on pin 1.
3. Likely LCSC part numbers added for the main parts (marked "confirm").
4. Case heights: module 3.1 mm, USB-C 3.2 mm, battery 5.0 mm (+0.3 mm room) all fit in 7.2 mm.

Still open:
1. Confirm LCSC stock and numbers for the parts left blank.
2. Get a real quote (rough guess: $80 to $150 for 5 assembled boards).
3. Print the case once and check the button feel and the light windows.
4. v0.3: a power-path circuit so running while charging doesn't confuse the charger.

## Next steps once approved

1. Order 5 boards and a few 503450 cells, print the cases.
2. Flash the firmware over USB-C from the Mac.
3. Add `react-native-ble-plx` in a development build (Expo Go can't do Bluetooth) and pass a `BlePlxTrackerTransport` to the tracker card.
4. Walk a real building with a known route and compare.
