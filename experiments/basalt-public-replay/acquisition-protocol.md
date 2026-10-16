# Public original Basalt image+IMU replay: bounded acquisition/build task

Frozen before room1 sensor/GT access in this lane. Extend the already frozen
next-public-replay-protocol.md SHA256 a5348f38ed057cd0a3c9e9078a8283358c8b4162582fc5050d64a73f2767eb9e.
No parameter tuning from room1 outcomes. Own only experiments/basalt-public-replay
and docs/research/basalt-public-replay-results.md. Existing Basalt stages immutable.

New external prefix /workspace/scratch/basalt-public-replay-external; immutable
read-only source/dependency reuse /workspace/scratch/basalt-runtime-external.
Initial free disk22482513920 bytes (>20GiB), no room1 archive/images present.
No public sensor acquisition yet. Existing author sidecar only is metadata.

Separate task caps: tools/dependency download <=500000000 bytes compressed,
extraction <=2147483648 bytes (2GiB); one serial -j1 build <=900s total attempt
wall time, track killed/failed attempts. Sensor archive <=2000000000 bytes,
safe extraction <=6442450944 bytes (6GiB); only fixed TUM-VI room1 512_16 archive,
no other sessions. New candidate replay compute budget <=600s total across three
nominal cases and empty/frozen controls. No paid tooling, uploads or owner walk.

Inspect Debian trixie amd64 package metadata/binaries first, never apt-install or
modify system packages. Bounded primary Packages.xz+Release/InRelease metadata,
verify Debian archive signature if existing keyring supports it and verify index
hash against Release before selecting package records. Prefer minimal core,
imgproc, features2d and OpenGV development/runtime binaries, with exact package
version/URL/size/SHA256 and packaged copyright/license audits. Extract only to
external prefix with member/path/size validation. No broad GUI build. If binary
ABI/dependency path fails, preserve precise failure and declare a separate free
source/frontend variant before spending new budget or evaluating it.

Before room1 acquisition, inspect author page CC BY4 grant, author MD5, expected
size1707110400 bytes; compute raw SHA256 and verify MD5. Safe extraction/no links,
no path escapes/devices, total expanded cap and disk reserve checked. Inspect
included notices before use. Preserve full raw timestamps, image center-of-exposure,
already-calibrated exported IMU and IMU-frame aligned GT; do not apply corrections
or raw calibration offsets twice. Candidate never receives GT path/rows.

Actual runtime code/support gates, raw clock/frame/dependency hashes, causal pixel
transform, delayed consumed-source watermark and independent scorer contract must
be frozen before sensor/GT rows or output errors are opened. Original source
algorithm/config/thresholds unchanged. Native positions remain unqualified. No
accuracy from finite states, known stereo baseline, host speed or perfect IDs.
