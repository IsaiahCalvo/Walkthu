# Read-only audit of the user's iPhone motion recording

Audited October 15, 2026. Source: the attached `walkthu-motion-1792095641025.json`. Raw measurements remain in the attachment location and were not published, copied into Git, or sent to external services. This report contains derived statistics only. Device fields are the recording's own reported metadata, not independently verified hardware identification.

## Result

This is a usable **short foreground sensor-capture recording**, not yet an indoor-positioning accuracy test. It establishes real changing motion, calibrated magnetic and barometric observations on the user's phone. The four identical counts of 1,613 do **not** mean the app copied a single reading into four counters. Each stream has distinct measured contents, regular timing and changing values. Some streams share native sampling clocks and underlying sensors, so they also must not be treated as four independent positioning witnesses.

- Format: `walkthu-motion-check/v1`.
- Reported device: iPhone 17 Pro Max, iOS 27.0, Expo SDK 57 / Expo Go short foreground experiment.
- Duration from explicit stop event: **80.310 seconds**. Wall-clock start/end differ by 80.309 seconds, consistent within rounding.
- Total events: **6,567**. Recorded dropped-event count: **0**. Global receipt timestamps are nondecreasing.
- App-state events: only initial `active`. This trace contains no recorded background/inactive transition, so it cannot establish screen-lock or background continuity.
- Checkpoints: six `Turn`, two `Stopped walking`, one `Back at start`, plus initial `test-start`. They describe user actions; they are not independently surveyed coordinates, distances or turn angles.

## Counts, rates, gaps and uniqueness

Rates below use `(count - 1) / (last receipt time - first receipt time)` and exclude startup delay. Receipt gaps measure JavaScript callback timing; native acquisition timing is examined separately.

| Stream | Count | Effective rate | Median receipt gap | Largest receipt gap | Distinct measured payloads |
| --- | ---: | ---: | ---: | ---: | ---: |
| Acceleration | 1,613 | 20.084 Hz | 49.792 ms | 58.232 ms | 1,613 xyz vectors |
| Gyroscope | 1,613 | 20.084 Hz | 49.793 ms | 58.215 ms | 1,613 xyz vectors |
| Calibrated magnetometer | 1,613 | 20.083 Hz | 49.789 ms | 58.703 ms | 1,613 xyz vectors |
| Device motion | 1,613 | 20.083 Hz | 49.787 ms | 58.566 ms | 1,613 combinations of acceleration/rotation/rotation-rate values |
| Uncalibrated magnetometer | 2 | 0.020 Hz | 49,997.078 ms | 49,997.078 ms | 2 xyz vectors |
| Barometer | 74 | 0.932 Hz | 1,070.885 ms | 1,505.124 ms | Not used as a uniqueness criterion |
| Step callbacks | 27 | Event driven | 2,550.172 ms | 12,751.901 ms | Cumulative counts can legitimately repeat |

All 1,613 accel, gyro and calibrated-magnetic vectors are distinct, with no identical adjacent vector pair. Motion-payload uniqueness above excludes timestamps. Therefore equal counts have a straightforward sampling explanation: each high-rate stream delivered approximately 20 samples per second over the same capture window.

The recorded requested interval was 50 ms. Median native intervals for all four regular streams are **49.793 ms**, and their maximum native gap is under **49.796 ms**. No long sensor-acquisition gap is evident in these high-rate streams. Callback gaps of up to 58.7 ms exceed native gaps slightly; callback scheduling is not identical to acquisition timing.

## Native timestamps and correlated measurements

- Acceleration and gyroscope native timestamps match at every corresponding sample: **1,613/1,613**.
- Calibrated magnetometer and motion native timestamps also match **1,613/1,613**.
- The latter pair is approximately 4.98 ms later than the corresponding accel/gyro pair.
- Motion contains nested acquisition timestamps, with `interval: 0.05`; preserve those instead of using only JavaScript receipt time.
- If native seconds and the captured initial monotonic clock share an origin, accel/gyro/calibrated-magnetic apparent receipt delay is normally about 5.6 ms (largest under 15 ms).
- Under that same common-origin assumption, barometer receipt time is approximately **1.59–2.75 seconds after its native timestamp**, with a median 2.745 seconds. Its first native timestamp precedes session start by about 0.573 seconds. This is a timing/initial-sample provenance concern to inspect in native/API semantics; it is not proven actual hardware transport latency. Preserve both timestamps and do not silently force barometer acquisition time to callback time.

Acceleration includes gravity and is recorded in **g**; motion acceleration is in **m/s²**. Gyro is **rad/s**; motion rotation rate is **degrees/s**. They are related physical signals with different units/processing, not independent votes. Any fusion/replay must normalize units explicitly and preserve frame definitions.

## What the readings show, and what they do not

### Motion and steps

Acceleration magnitude ranges **0.292–1.909 g**, median 1.000 g. Gyroscope magnitude ranges **0.000885–4.580 rad/s**, median 0.636 rad/s. These are changing sensor measurements compatible with movement and device rotation; they do not identify the travel path.

The final cumulative step report is **83**. The first callback already reports **5** at 0.457 seconds. Several callbacks repeat counts (including 8 and 40); **never sum the callback counts**. The ending value should be described as “83 reported steps,” not independently verified footsteps or exactly 83 steps after pressing Start. Startup detection/batching semantics require checking before deriving a session distance. Timestamped callback gaps are not proof of missing footsteps, since the values are cumulative and updates event driven.

### Magnetic field

Calibrated vector magnitude ranges **26.465–52.476 µT**, median **44.761 µT**. This proves a changing usable magnetic stream was captured. Changes may reflect environment, calibration, orientation-dependent sensor effects or proximity to metal; no reference location or independent heading exists here to identify their cause. This recording alone cannot establish a recognizable magnetic loop closure.

The uncalibrated stream delivered just two readings about **49.9968 native seconds apart**. Their magnitudes are around **949–956 µT**, substantially different from the calibrated stream, and must not be mixed as if equivalent. The almost exactly 50-second interval is a strong **time-unit/configuration implementation lead**, given the requested 50-ms setting; the JSON alone cannot prove the bug's location. Check the installed Expo iOS module's interpretation of update interval and record actual observed rate. Do not diagnose hardware unavailability: it reported available and returned readings.

### Pressure/elevation

Pressure ranges **1021.887894–1021.940308 hPa**, span **0.052414 hPa**. Relative altitude ranges **−0.417488 to +0.015854 m**, with final **−0.110977 m** relative to the first observation. These small changes do not substantiate a several-metre floor transition. The trace cannot determine a physical floor number. The back-at-start checkpoint and near-start altitude also do not prove the computed horizontal route returned correctly, since no horizontal route was calculated.

## Permissions and missing inputs

The recording stores `motion: granted` and `steps: granted`, and all seven listed sensor availability flags are true. **Whether iOS displayed a new permission prompt is not recorded.** Already-granted permission may require no new prompt; do not claim either a request failure or a permission reset from this file. Request/check status, expose it in the UI, and explain it plainly.

No location events or independently measured floor-plan coordinates are present. This audit prints no geographic coordinates. No actual Wi-Fi/BLE scan data is present. Metadata explicitly marks arbitrary iOS Wi-Fi scans and Expo Go BLE scanning unsupported by this runtime. Therefore no radio positioning claim follows from this test.

## Practical changes supported by the evidence

1. Show **live changing values and observed Hz**, plus availability/permission status, rather than presenting equal counters without context.
2. Fix or diagnose the **50-second uncalibrated-magnetometer sampling** issue using installed native source; distinguish requested interval from achieved rate.
3. Preserve native acquisition timestamps, callback receipt timestamps, units and sensor provenance; investigate barometer timestamp offset before fusion.
4. Label step totals as reported cumulative counts; preserve startup count and never sum callbacks.
5. Display checkpoints on a simple elapsed-time timeline. Their labels are useful annotations, not surveyed ground truth.
6. Keep capture evidence separate from localization evidence. This data supports developing replay and checking regularity. Accuracy, heading-to-travel relation, magnetic matching, correct room/floor tracking and screen-lock continuity remain untested.
