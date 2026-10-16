# Runnable cloud Android boot and smoke

A new isolated runner is ready under `experiments/android-cloud-runtime/run.py`.
No emulator/guest/adb process has been launched by this stage. The current native
APK assembly owns the heavy CPUs; boot remains held for the parent’s explicit
release and actual memory headroom.

The next command, from `/workspace/scratch/indoor-android-cloud-runtime`, is:

```sh
PYTHONDONTWRITEBYTECODE=1 taskset -c 2 python experiments/android-cloud-runtime/run.py --run-id cloud35-first
```

It uses the already verified official x86_64 AOSP35 image and emulator under
`/tmp/walkthu-android-cloud-runtime/sdk`, without modifying those tools or global
HOME/SDK/adb state. Mutable state/logs/receipts use a fresh one-shot directory in
`/tmp/walkthu-android-cloud-runtime/boot-runs/`. An owned Linux user/network
namespace isolates the guest and private adb server from external interfaces;
only loopback is enabled. The actual namespace probe **exited0 in0.026853s** and
observed only loopback in `/proc/net/dev`, so this route is available here.
No kernel/global network/firewall settings were changed. Metrics are disabled
at emulator launch; guest Wi-Fi/data are disabled before optional app smoke.

The boot phase is600s, followed by120s smoke,15s owned cleanup and5s publication
allowance. Guest RAM is2GiB/one core, with software TCG/GPU, no window/audio or
snapshots and only a synthetic camera. Writable allocated bytes are monitored
against1GiB, with1GiB per-file OS limits,512MiB userdata and64MiB cache. The monitor
is not a hard atomic directory quota. A whole-cgroup15GiB stop guards memory;
it includes shared file cache and other jobs, so it does not replace the
parent’s admission decision. Owned process groups and adopted children are
terminated/reaped on success, timeout or failure, with actual receipts.

Four pure controls **passed**: bounded AVD settings, arm64-only rejection,
missing corresponding x86-library rejection and exact APK digest/inventory
semantics. The first invocation took0.561866s. After correcting the interface
check to read the current namespace’s `/proc/net/dev`, the unchanged four
controls passed again in0.825911s. Including the namespace probe, actual measured
subprocess cost was1.414629s under the allowed brief60s slot. These controls do
not prove cleanup under injected failures or guest compatibility.

Initial smoke records ABI/API, uptime, SystemWebView and SurfaceFlinger output.
The runner can later install an exact SHA-pinned x86_64 APK and launch its exact
activity, preserving installation/process/log evidence. The current arm64-only
build is not assumed installable. App startup or WebView package presence alone
cannot prove offline camera→Worker→conditional-viewer execution. No hardware,
position, floor, walking heading, physical clock mapping or sensor accuracy is
qualified. Raw guest/host observations stay distinct, and runtime logs remain
external for sanitized later reporting.
