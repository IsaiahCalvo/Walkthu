# ARM64 assembly reached dependency dexing, then its original deadline

This attempt **failed and produced no APK**. The build watcher's original
deadline raised `TimeoutExpired`; the terminal receipt records
**3,587.840495 seconds under the original 3,600-second cap**. The last task header
is `:app:mergeExtDexRelease`, and the last log entry is a nonincremental D8
transform of `bcprov-jdk15to18-1.81.jar`. No compiler/source error, disk-full
message or Gradle success/failure banner was recorded at that point. This
identifies the termination mechanism and observed stage, not a claim that this
dependency is defective.

`receipt.json` is the exact original terminal receipt. It contains no Gradle
`exit_code`, so this audit does not invent one from cleanup signals. Its wall
field is measured before final receipt publication, not an independently timed
process-return tail. The old deadline, failed status and partial outputs were
preserved; this auditor did not retry the build.

## Completed and retained work

The exact 2,721,673-byte `gradle.log` records Metro bundling **940 modules in
116,093 ms**, writing the bundle and invoking Hermes. The retained bundle file
has size 2,178,504 bytes. Kotlin and Java task headers are followed by D8 tasks;
the last is external dependency dex merging. Every actual configure/build CMake
task header names `arm64-v8a`; none names another ABI.

The source/output metadata snapshot records one bundle plus 89 `.so` entries in
generated/intermediate output folders. These are **entries, not 89 distinct new
native compilation targets**; some are copied/prebuilt or repeated intermediate
artifacts. Their combined recorded sizes are 458,408,156 bytes. Their contents
were deliberately not broadly rehashed while a separate browser replay owned
the quiet runtime slot, so current partial binary identities and individual
native target completion are not attested by this audit. All partial files stay
external; no binary, cache, source or output was removed.

The expected `app/build/outputs/apk/release/app-release.apk` does not exist and
the terminal receipt's `apk` is null. Consequently the committed read-only APK
inspector, signature/package/ABI validation and embedded Expo manifest/config/
fingerprint extraction were **not executed**. There is no installable or
signed-artifact success claim.

## Identity, resources and cleanup

The isolated APK source tree remained at
`2d879d7f73a0af2202f57e1c990b007dd2756837`. An independent small post-exit check
hashed all **241 recorded source inputs, 2,429,898 bytes**, and every input still
matched the build receipt. The build's before/after maps for all seven external
VIO assets agree exactly with manifest
`e5cd3a83e7da0d49cc0ed6cf3d4d0a3679c1b7fa014f2ce9a8ceb065bf9629ae`.
Runner and asset-verifier guards also remained true. This is the recorded source
and asset scope, not a new complete SDK/node-module/dependency closure audit.

The exact resource records are retained:

- `resource-split.json`: CPU2 reserved for the separate software emulator;
  native processes moved from CPUs0–3 to CPUs0,1,3.
- `verification-resource-split.json`: recorded sharing with the full verification
  work, with native threads moved to CPU3.
- `restored-resource-split-0383fdaa-ab21-4e27-afe8-6fb1a66a1eb5.json`: root's
  authorized restoration to CPUs0,1,3 near the deadline. Original PID/start-tick
  identities 260960/260964/261004 and each thread were checked adjacent to the
  affinity syscall; 114 threads across those three processes were updated and
  read back. CPU2 was excluded. No deadline, source, asset, runner or four-CPU
  ceiling was changed.

These overlapping workloads and affinity changes preclude treating build timing
as isolated performance evidence. No unrelated process, including root's
separate tool-inventory audit, was included in the affinity restoration.

The terminal cleanup reports 23 observed owned processes and **zero active owned
processes afterward**; no adopted children remained. The three original known
process identities were also absent in a subsequent read-only check. The proof
is scoped to this run's owned groups/subreaper children; it makes no global or
historical PID1-zombie absence claim. `terminal-reconciliation.json` preserves
that distinction. Disk space was monitored, no `No space left on device` error
was logged, and the final snapshot had available space; no stronger unobserved
minimum-space claim is made.

## Next executable task, after root's quiet replay

An ordinary separately bounded incremental `assembleRelease` can reuse the
retained Gradle/D8/native/Metro outputs. It must create a fresh receipt and keep
this failed attempt unchanged. The existing single-ABI build entry is
`experiments/android-local-apk/build.py assembleRelease --abi arm64-v8a`, with
the same explicitly supplied reviewed VIO asset directory. No automatic retry,
cache deletion or deadline extension was performed here. Success still requires
the build to terminate, cleanup/source/asset guards to pass, and the committed
read-only inspector to verify the actual APK hash, all seven packaged assets,
sole native ABI, package and signature.

This artifact base excludes later root self-test/lifecycle fixes; a future build
must identify its actual source revision. `self_test_requested` was false.
Neither assembly progress nor APK inspection would establish device execution,
camera/IMU correctness, physical tracking accuracy or hardware qualification.
There was no paid build service, production merge, QR/inbox change or customer
trace access.
