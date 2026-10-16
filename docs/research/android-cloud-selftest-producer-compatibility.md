# Final producer compatibility and next guest command

Read-only compatibility checking matches the committed Mono producer at
`6a13b9d` (source through `e985a61`, `609b6d7`, `40272f9`) and Activity's menu/native
producer at `7078be7` (menu `d50a6de`). No collector correction was needed.

The actual authored helper's default marker was serialized in Node v24.19.0;
the native producer's literal default object was separately serialized. The
existing Python collector accepted **15 authored fields** and **19 native
fields**, with both default predicates correctly **UNKNOWN**. The authored
source was imported, but no check was started: no Android, WebView, Worker,
WASM, camera or acquired input executed. Exact committed-vs-current byte
identities, serializer output hashes and the actual 1.041 s / exit-0 result
are retained in `results/producer-compatibility/`. CPU3 was used while Physical's
CPU1 scoring remained separate; this was not a quiet-host or latency test.
The prior 43 parser/workflow controls remain unchanged and are not reclassified
as an Android run.

Source workflow details checked:

- The parent keeps the `Indoor cloud self-test` title while mounting either
  mode. `Run authored Worker check` explicitly mounts the fixture; native v2
  is absent in that mode. The enabled close control is exactly `Close`.
- Native v2 reports three per-channel successes after fulfilled true native
  promises/current generation/transport; the collector separately requires
  frame and IMU positives. Retired counts null out; the collector freezes the
  acquired outcome before its explicit Stop.
- The authored helper emits the agreed prefix/schema and stable bounded run ID.
  Its completed state follows real processor initialization and two fulfilled
  frame results with actual corroborated consumption. Its source also checks
  the real dispose witness and `stop().stopped === true` with
  `nativeQualified === false` before setting completion.
- The collector does not confuse these authored packets/clocks/models with
  acquired CameraX metadata. An observed native missing model stays UNKNOWN;
  a native failure stays failed even after an independently positive authored
  result. The whole run is nonzero unless all required lanes pass.

The pending x86_64 build `c28353d3-1c92-41dd-858c-f560b2f3406a` has the matching
fixture/helper/menu/native producer source hashes in its `source_before` record
(the `.d.mts` declaration is not in the build source inventory). At observation
it was still running and its APK field was null. This is a source handoff, not
proof of packaged code, successful assembly or installed behavior. The root
build/inspector owns those checks.

After root's APK inspection and guest CPU/resource release, run the following
from `/workspace/scratch/indoor-android-cloud-selftest`. The receipt supplies the
actual completed build's path/hash; the command refuses a pending/failed build
rather than inventing an artifact. It has **not** been executed at this checkpoint.

```sh
taskset -c 2 env PYTHONDONTWRITEBYTECODE=1 python - <<'PY'
import json, os, sys
from pathlib import Path
receipt = Path('/workspace/scratch/android-local-apk-delivery/builds/c28353d3-1c92-41dd-858c-f560b2f3406a/receipt.json')
build = json.loads(receipt.read_text())
if build['status'] != 'passed' or build['abi'] != 'x86_64' or not build['self_test_requested'] or not build['apk']:
    raise SystemExit('Finished inspected x86_64 self-test APK required; guest not launched')
apk = build['apk']
os.execv(sys.executable, [sys.executable, 'experiments/android-cloud-runtime/run.py',
    '--run-id', 'cloud35-final-producers-v1', '--boot-seconds', '600',
    '--apk', apk['path'], '--apk-sha256', apk['sha256'],
    '--activity', 'com.kalvoe.walkthu.indoor/.MainActivity'])
PY
```

If this build fails and root produces another verified artifact, retain the
failed receipt and bind that new path/hash explicitly. The guest uses the
already extracted official AOSP35 x86_64 SDK, isolated private network/adb,
software TCG, kernel stdout and isolated `-skip-adb-auth`. No binary download,
account, customer document or owner phone is required. Original four failed
boots remain immutable. Review the new real kernel output before selecting a
longer finite software boot allowance; no new boot success or universal TCG
failure is asserted here.
