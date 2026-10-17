# Completed fixed public replay

The corrected attempt completed all 185 transactions in four fresh worlds, with actual tool exit 0 and 31.304647363 seconds outer elapsed time. All 454 source pins held, all four child groups and the known outer PID/start identity were absent, and all three OOM counters remained zero. The five syntax assertions passed before admission. The earlier syntax-failed attempt remains unchanged in `../first-failed`.

This is a complete software replay with **zero pose availability over 121 nominal queries**. The nominal stream waited for 16 queries and then retired for 105 with `bootstrap-frame-budget`; the fresh 61-query prefix was exact. Empty and frozen inputs produced no poses. Every world had no seed, zero landmarks, and zero actual PnP calls. Frames continued through extraction and local-port admission after core retirement; only 17 requests were consumed by the nominal core.

Actual Go tracker/feature adapter/local-port and VO bootstrap code, plus the Python PNG decoder and provided-DS-to-virtual-pinhole remap, executed. The generic receipt's `runtime_executed:false` is an inherited native-API constant: no native library, Android Service, Expo, camera acquisition or UI ran here. It does not negate this actual JS execution. No GT was opened. Metric scale, physical up, walking direction, hardware calibration and steady tracking remain unknown.

`safe-aggregate.json` contains counts and state/reason labels only. Raw rows, pixels, model values and summaries remain external, with their sizes and opaque hashes in `external-inventory.json`. Original source frames 0–120, the fresh 0–60 prefix, the 16-frame bootstrap limit and 128-request tracker limit were unchanged. This result provides no accuracy, phone or native-runtime qualification.
