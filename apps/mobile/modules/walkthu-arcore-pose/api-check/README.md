# Actual artifact and next real-API check

Artifact-only acquisition completed with exit0:359,243-byte official1.57.0 AAR,
40-byte publisherSHA1,359,283 total response-body bytes/5MB. AAR SHA256
`df53bb8ea8e3a9f32e256b91909959d60b2e4c60d8fcc56b905b4c3e926f5c72`
matches publisherSHA1 `5b2d56484ef921219522f4c3526b9792bd694242`.252 ZIP
members declare1,142,921 uncompressed bytes; not extracted at acquisition. Saved
receipt observation1.113151s, terminal post-write lower bound1.116021s; exact
process-exit tail unmeasured. No SDK code was loaded, compiled or run. The AAR
contains ARM/x86 native client libraries as well as classes; all remain external
and under Google's Additional Terms, not the original wrapper MIT license.

The later compile is UNRUN and needs root's exclusive CPU lease. It uses **no
Gradle, APK build, mocked SDK, native library execution or shared-cache writes**.
Existing actual API9 baseline supplies JDK17, Kotlin2.1.20, Android36 android.jar,
compiled Expo55 API classes and selected real RN/AndroidX dependencies. Expected
hashes come from its actual terminal receipt, verified again in this attempt.
JDK regular files and legal-link targets are guarded. The ARCore classes.jar is
extracted only into a fresh dedicated external prefix after admission. Pure
controls have no ARCore/Android classpath. A direct actual compiler then compiles
all four production Kotlin files against real APIs. This does not validate the
production Gradle/manifest merge, APK delivery, SDK session or hardware.

Four fixed serial commands and exact inputs are in `execution-plan.json`:
compile pure controls45s, run exact63 controls10s, real API compile65s, narrow
TS boundary35s, all inside a fresh180s inclusive ceiling including repeated
guards/cleanup/publication. The prior1.116021s artifact observation is a separate
network-only stage and remains recorded, not silently treated as API execution.
The proven Linux subreaper helper records actual child exits and group cleanup.
Any failed command remains failed; no automatic retry. Later commands retain
not-executed state. SDK/customer/phone sensor rows are never inputs.

Execution command after root lease:

```
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python apps/mobile/modules/walkthu-arcore-pose/api-check/run.py --expected-plan-sha256 <exact reviewed execution-plan.json SHA256>
```

The selected Node/compiler entries are pinned; TS imports the existing installed
dependency tree, not an exhaustively hashed type-declaration closure. The
ignored worktree node_modules symlink points read-only at those existing deps.
No app/controller/active capture file is edited. Caller camera lease still does
not prove cross-module release: the future real consumer must remain unable to
start until a source-backed native camera broker is integrated.
