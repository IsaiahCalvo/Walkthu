# Collect actual offline cloud app results

This slice implements a runnable cloud self-test collector, not an Android result.
The earlier four failed boots and their source identities remain unchanged in
`android-cloud-runtime-boot.{json,md}`. Authentication was a possible explanation
for the fourth attempt's offline adb transport, not a demonstrated cause. No
new guest boot, APK install, Worker execution or hardware qualification is claimed
by this checkpoint.

## Implementation and observable contract

`experiments/android-cloud-runtime/run.py` retains the owned user/network/mount
namespace, private adb server, software TCG, sparse userdata, 600 s boot / 120 s
smoke / 15 s cleanup bounds, allocated-data/memory/OOM guards and process-group /
adopted-child cleanup. It now requests kernel stdout (`-show-kernel`) and skips
guest adb authentication (`-skip-adb-auth`) **only after** checking that the
namespace has exactly the loopback interface. Accounts, customer inputs and an
external interface are absent. Host adb, HOME, global SDK and host firewall stay
unchanged. Kernel progress and guest uptime are not mapped to host clocks.
Boot-property/connect probes are individually bounded by 30 s within the existing
boot deadline; timeout remains unknown, not evidence that Android failed to boot.
Kernel progress/panic booleans and log hashes survive cleanup even on failure.

The installed official emulator's `-help-all` actually exited 0 in 0.146 s and
advertises both flags. The primary GPL-2.0 QEMU glue forwards skip-adb-auth and
routes show-kernel to the serial/virtconsole. URL, source hash, selected launcher
hash and observed help hash are retained in `results/selftest-collector/flag-evidence.json`.
No upstream source/binary is vendored or relicensed.

With an exact x86_64 APK hash and activity, the runner grants only camera
permission, uses `am start -S` for a fresh app process, then drives the **real**
self-test UI through UIAutomator. It derives taps from enabled clickable nodes
inside the exact application package, rather than guessed screen coordinates.
Each dump has a new filename; XML/node/string/counter sizes and observation count
are bounded. Partial observations are saved before the next command.

A completed collection requires all of:

1. The actual local `Indoor cloud self-test` screen, then explicit capture start.
2. Positive accepted-frame and successful-native-ACK totals, with zero ACK
   failures. ACK totals cover all native channels, not specifically frame ACKs
   and not estimator consumption.
3. Capture Stop/Close and an observed return to the menu.
4. Explicit experimental Basalt opt-in and Start camera.
5. The accessible `WALKTHU_WORKER_STATUS ` JSON marker, protocol
   `walkthu-cloud-worker-status/v1`, observed ready after real initialization,
   positive completed frames, positive last consumed derived-grid records, and
   positive native ACK successes with zero failures. Raw IMU ABI command count
   remains null: consumed grid records are a separate observation.
6. Stop camera withdraws opt-in, then Close returns to the menu. These are
   observed UI lifecycle results; they do not assert native CLOSED callbacks.

Activity's disjoint app producer exposes the actual processor/controller
observations. The collector accepts its exact 16-field schema and preserves null
unknowns. Missing markers, missing model/IMU evidence, process IDs, visible
candidate totals, mount, kernel progress and initialization alone cannot pass.
Explicit errors, malformed diagnostics, duplicate conflicting markers, counter
rewinds and unexpected source-generation changes fail. After an observed result,
explicit stop retires the evidence scope; reset markers cannot be admitted as a
new successful run. Physical accuracy, camera/IMU calibration, source-to-host
clock mapping, walking direction, floor and sustained tracking remain unknown.

## Actual checks

`results/selftest-collector/controls-v1.*` preserves the initial common-schema
28-test run (0.773 s). After matching the producer's full null/readiness/grid/ACK
schema, `controls-v2.*` records **32/32 passing** tests (7.611 s whole; 6.612 s
unittest body), unchanged source hashes and exit 0. These cover XML bounds,
malformed/foreign/ambiguous UI, guessed-tap rejection, nulls, counter/source
changes, startup vs actual completion predicates, stop-scope retirement,
unknown/failed partial publication, bounded polling, APK ABI inventory and a
real adopted sleeping child killed/reaped by the runner cleanup. Fixture inputs
are authored; their predicate results are not fake Android success. The tests
ran while root native/fullgate/frontend jobs shared resources, so durations are
not responsiveness qualifications. A final source-failure amendment adds native
failed/denied versus unsupported controls; the changed parser's **26/26** tests
pass in 3.064 s whole with unchanged final source hashes (`controls-v3.*`). The
8 unchanged run/config/actual-cleanup controls remain from v2; these are 34
distinct covered controls across the final files, not a claimed single 34-test
run. All three retained invocations plus flag help cost 11.595 s, below the
ordinary 60 s allowance. No unrelated full-suite rerun was attempted.

## Next actual command

After root releases guest CPU/resources **and** supplies the finished inspected
x86_64 self-test APK containing Activity's marker, run from this checkout:

```sh
taskset -c 2 env PYTHONDONTWRITEBYTECODE=1 python experiments/android-cloud-runtime/run.py \
  --run-id cloud35-selftest-kernel-auth-v1 \
  --apk /ABSOLUTE/INSPECTED-SELFTEST-X86_64.apk \
  --apk-sha256 EXACT_INSPECTED_APK_SHA256 \
  --activity com.kalvoe.walkthu.indoor/.MainActivity
```

The APK path/hash are required inputs still pending the real build; they are not
invented in this report. This is a separately authorized new boot task, not a
retroactive pass or reset of the old failed cumulative 600 s experiment. If an
attempt within the new allowance fails, supply its retained actual cost via
`--prior-boot-seconds` before any explicitly authorized mechanical continuation.
No automatic replay/retry or hidden timeout extension occurs. Receipt/commands,
UI XML, kernel/logcat and cleanup stay in the owned external run directory.
Publish only sanitized aggregates/hashes, never key material/raw sensor inputs.
