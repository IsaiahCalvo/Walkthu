# Require actual frame and IMU acknowledgments

This corrects the full-pipeline predicate in collector checkpoint `196c84a`.
Its all-channel ACK controls and earlier four failed boots remain unchanged:
positive frame input plus a positive aggregate ACK count proves neither a frame
ACK nor an IMU ACK. The old record was transport activity, not frame-ACK proof.
No Android runtime success is claimed here.

The collector now accepts `walkthu-cloud-worker-status/v2`: the original sixteen
primitive fields plus `frameAckSuccesses`, `imuAckSuccesses` and
`auxiliaryAckSuccesses` (each nullable). These are produced by Activity's separate
app change after the actual channel's native promise resolves true and the
controller generation/transport still match. Full Worker path observation
requires frame ACK successes **and** IMU ACK successes above zero, alongside
actual ready/fulfilled frame/consumed-grid evidence, zero failures and consistent
totals. The auxiliary count remains optional and unknown when absent; it cannot
substitute for either required channel. All-channel success is still diagnostic.
The raw IMU ABI command count stays null and is not inferred from a record count.
The exact old v1 schema remains parseable but **insufficient/UNKNOWN** for this
predicate. A same-run schema/counter/source change cannot manufacture a fresh
pass.

Capture UI collection likewise requires both the original accepted-frame/total
ACK line and the separate line `Frame ACK successes N · IMU ACK successes N ·
failures N`. Both channels must be positive, failure totals must agree, and known
channel totals cannot exceed the aggregate. A frame ACK pending while only IMU
or auxiliary ACKs resolve remains unknown. Stop/menu results still describe UI
lifecycle, not native CLOSED proof or tracking accuracy.

Actual changed-source checks, logs and hashes are retained under
`experiments/android-cloud-runtime/results/selftest-channel-acks/`. The initial
full 40-control run passed in 1.145 s whole, including a real owned/adopted child
cleanup. It tests v1 insufficiency, frame/IMU separation, malformed/contradictory
counts, rewinds, partial failure/unknown publication and bounded input parsing.
A final optional-auxiliary amendment is checked separately in the same directory;
its null never blocks already demonstrated frame + IMU ACKs. The final changed
parser controls pass **32/32** in 1.332 s whole; the 9 unchanged runner/config/
actual-cleanup controls remain covered by the first run. These are 41 distinct
final controls across two retained executions, not a single 41-test invocation.
All source hashes were unchanged during each actual call. All inputs are
authored fixtures; predicate results do not claim an Android/Worker execution.
Concurrent root jobs shared resources, so timing is not device qualification.

## Actual next boot

`--boot-seconds` now expresses a finite declared task allowance up to 1800 s,
default 600 s. `--prior-boot-seconds` charges retained failed work **within that
same declared task**. There is no global assertion that all historical cloud
boot work must fit 600 s. Earlier failed task receipts/costs remain historical,
not silently reset or renamed. The outer timeout follows the selected finite
allowance plus the unchanged 120 s smoke and cleanup/publication bounds.

No longer boot is selected merely because adb was offline: the earlier TCG run
had no `-show-kernel`, so kernel/guest boot progress was unknown. The next attempt
must first retain real kernel stdout using the reviewed new flags. If this shows
continued slow software-guest progress rather than a panic/terminal tool failure,
a subsequent explicitly declared finite 1800 s task/continuation can be chosen
using that actual evidence, with all prior costs/results retained. This source
change prepares the parameter and its finite/prior-cost controls; it does not
claim new kernel observations or launch a guest.

After root releases resources and supplies the finished inspected x86_64 self-test
APK containing v2 producer, the exact CLI shape is:

```sh
taskset -c 2 env PYTHONDONTWRITEBYTECODE=1 python experiments/android-cloud-runtime/run.py \
  --run-id cloud35-selftest-channel-v2 --boot-seconds 600 \
  --apk /ABSOLUTE/INSPECTED-SELFTEST-X86_64.apk \
  --apk-sha256 EXACT_INSPECTED_APK_SHA256 \
  --activity com.kalvoe.walkthu.indoor/.MainActivity
```

The real APK path/hash remain required inputs, not invented output. Kernel/host
and native/Worker clocks are separate; no position, camera/IMU, floor, walking
heading or physical accuracy qualification follows from this self-test.
