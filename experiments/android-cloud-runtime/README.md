# Cloud Android software-runtime probe

`run.py` has executed an actual bounded TCG attempt; Android boot remains UNKNOWN.
See `docs/research/android-cloud-runtime-boot.md` for retained failures/results.
The selected official tools/image were previously extracted and verified. This
runner leaves those read-only and creates only a fresh owned boot directory.

The historical initial no-APK command was (its directory now exists; do not rerun):

```sh
PYTHONDONTWRITEBYTECODE=1 taskset -c 2 python experiments/android-cloud-runtime/run.py --run-id cloud35-first
```

Run IDs are one-shot: an existing directory causes rejection. No automatic retry.
The outer receipt records namespace-launch failure too. User+network namespace
support is required; failure returns before starting any guest. Only loopback is
brought up, so the guest and dedicated adb server cannot contact external hosts.
This requirement has not been tested in this cloud. The runner never falls back
to an online guest. It never changes global HOME, host adb, SDK configuration or
kernel settings. Private adb runs on loopback port5039 in that namespace.

Boot deadline600s includes preparation/polling. Smoke gets120s after boot, followed
by15s owned cleanup and up to5s publication allowance. Retained failed boot
cost is supplied via `--prior-boot-seconds`; the600s boot allowance is cumulative.
The first actual attempt chain exhausted it; another boot needs a new explicitly
bounded task, never a silent reset. The task records actual
host monotonic times; raw guest uptime is kept separate, without fabricated
mapping to camera/sensor timestamps. Actual API35 minimum 2560MiB guest RAM, one guest core, software
TCG, software GPU, no snapshots, no window/audio/metrics; emulated back camera
only. Owned writable files are monitored against1GiB allocated with8GiB logical per-file
OS limit; violations stop the probe. The namespace-private AVD tmpfs advertises
8GiB capacity for the required6GiB sparse logical userdata. This is monitored rather than an atomic disk
quota. The cgroup safety stop is15GiB for anon+shmem+kernel estimate, plus any new
OOM event. Both total current and the estimate are retained, without an
exclusive-RSS claim.
The parent must admit based on actual headroom; no boot alongside the current
four-core APK compilation is authorized.

Initial smoke records actual ABI/API, guest uptime, WebView package/service and
SurfaceFlinger output; these are inventory, not proof of Worker/WASM execution.
An optional later artifact can be passed with `--apk /external/app.apk
--apk-sha256 EXACT --activity exact.package/.MainActivity`. ZIP inventory rejects
arm64-only/missing corresponding x86 JNI artifacts before installation; actual
install/start/process and bounded logcat are then checked. No APK currently
exists in this runner. App process startup does not prove the offline VIO chain.

Logs/receipts stay outside Git in
`/tmp/walkthu-android-cloud-runtime/boot-runs/RUN_ID`. They may later contain app
logs; only sanitized aggregates/hashes should be committed. Any boot timeout,
unsupported namespace, absent WebView or missing APK remains failure/unknown.
No physical camera, tracking accuracy, walking direction, floor, calibration,
ARCore, native timing or realtime phone qualification follows from this probe.

Pure controls (no tools/guest):

```sh
PYTHONDONTWRITEBYTECODE=1 taskset -c 3 python -m unittest discover -s experiments/android-cloud-runtime -p test_run.py -v
```
