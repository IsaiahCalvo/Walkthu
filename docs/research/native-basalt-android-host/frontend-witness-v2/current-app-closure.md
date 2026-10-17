The next qualification uses the actual production checkout at `/workspace/scratch/indoor-runtime`: its full mobile tsconfig, its current module/selector ES2022 configuration, 54 explicitly enumerated files under its unchanged installed production lint rules, and its installed production Expo/Metro Android resolver and transforms. No existing authored controls or unchanged ES2017 scope are rerun. The mock cleanup processor now provides the required no-op reset; that narrow fixture delta is reversible and the failed parent receipt remains separate.

Frozen plan: `cfc935fe7e1076eda1d84058f0082c21dc5b3bb30ab0a4f14761e671c6fda6f3`, 26,362 inputs / 387,117,299 bytes, 973 installed packages. Current 20-source processing `9da62b1b...` and asset manifest `26771ae7...` are independently checked. Every previously controlled production body is compared with actual ROOT. The plan lists all 54 lint paths and every installed input. Declared but absent `expo-updates` and `jsfeat` are reported separately; actually imported dependencies remain mandatory. No package is borrowed from the independent Android build checkout.

Commands run sequentially: actual full mobile types (Node heap1024 MiB, child100s), current module ES2022 (384 MiB,80s), lint (384 MiB,90s), actual Metro bundle (512 MiB,240s). Whole600s/work570s with independent GNU595s TERM+5s KILL and Bash time-p. Sampled owned RSS1.25 GiB, engineering physical estimate1.5 GiB; neither is an allocation reservation. Installed Metro's maxWorkers1 uses an in-process transform worker; all descendants remain subject to owned-process guards. Proposed concurrent reserve2,013,265,920 bytes accounts Dense1.5 GiB, root256 MiB and safety128 MiB. Fresh admission remains mandatory.

The original prospective metadata plan21b7841c used the historical `/tmp` output root. Fresh free space546,185,216 bytes left only9,314,304 bytes above the512 MiB reserve, below the16 MiB declared output cap. No JS command was run under it. The final research-only copied runner changes exactly that output-root literal to `/workspace/scratch/native-basalt-current-app-closure-external`, proved reversible to the reviewed API supervisor. The adjacent verification helper is byte-identical. All timing, memory, OOM, `/tmp`512 MiB, overlay128 MiB, source, output, publication and owned-process guards remain unchanged. No source/raw/cache data is removed or relocated.

Metro retains production resolution and records the actual CryptoJS4.2 core `crypto:false` browser result rather than installing a resolver alias. Only maxWorkers1, no shared transform cache, an owned file-map cache and the build-entry watch folder are added. Lint imports the unchanged actual production rule export with ROOT as the base for these explicit cross-workspace paths; fixes, caches and rule suppression are disabled. Every requested file must actually be linted.

This plan does not evaluate its bundle, invoke JNI/Service/WASM/Basalt, read sensor/reference data or prove Android runtime/accuracy. The actual optional mobile selector requires independently packaged registry admission plus matching native module capability; the registry remains null, so no native V2 candidate path is advertised until real runtime evidence exists.

Proposed invocation, execution still requires the parent resource lease:

```sh
{ time -p /usr/bin/timeout --signal=TERM --kill-after=5s 595s \
 /workspace/scratch/rgbd-odometry-venv/bin/python -B \
 apps/mobile/modules/walkthu-native-basalt/metro-check/run.py \
 --plan apps/mobile/modules/walkthu-native-basalt/metro-check/source-plan.json \
 --expected-plan-sha256 cfc935fe7e1076eda1d84058f0082c21dc5b3bb30ab0a4f14761e671c6fda6f3 \
 --minor-reserve-bytes 2013265920; }
```

The caller must additionally retain its actual tool exit, monotonic elapsed duration, stdout/stderr and the receipt's final source/resource/owned-group observations. A successful type or lint child cannot replace a failed whole receipt.
