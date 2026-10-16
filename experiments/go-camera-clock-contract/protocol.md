# Stock-Go exposed camera clocks and optional lag hypotheses

Source-only audit pinned Expo SDK57 package gitHeads; installed Go identity remains
unknown. Reuse existing sources and fetch at most1MiB of free primary source bodies;
no new binaries/datasets/device walk, app/lab/native changes or publish. Source,
license and acquisition hashes will be retained; source bodies stay external.

Original diagnostic implementation: compare independent camera-only rotational
speed norms with gyro speed norms under candidate constant coordinate shifts.
Inputs carry raw time units/clock epochs and host receipt observations. Use only
samples already received by the query; piecewise-linear gyro brackets must also
already have arrived. This is delayed past-window hypothesis fitting, not a
current-acquisition-time or target-time-only estimate. Use the same visual query
rows for every candidate, bounded512samples/stream and201candidate offsets.
A field-of-view/K/rotation provider and stable-delay assumption are still needed;
no gyro-fused VIO rotations may be used as independent visual evidence.

For a later existing-public TUMVIroom1 regression (not executed in this stage):
freeze one camera-only bearing/rotation frontend before rows/labels, use the
existing verified source/calibration and unchanged <=8Hz160x120 input. Never use
VIO/groundtruth rotations as estimator observations. Sweep fixed shifts
-250..250ms/10ms, max gyro bracket100ms, min8shared pairs. Evaluate authored known
constant70ms delay against separate +/-40ms jitter, repeated frames, periodic /
stationary motion and prefix truncation. Reference camera timestamps are held
out of the scorer inputs, then used only to assess the induced observation
relation. Compare both original200Hz and causal20Hz gyro retention without
interpolating source-event identities. All known-recording results would be
regression evidence; no new independent phone or public heldout trial claim.

This stage executes only authored conformance controls. Always output null
camera-to-IMU acquisition mapping/error bound and nativeQualified:false, even
when correlation is perfect. A constant fitted lag cannot bound variable
latency, exposure semantics, source-frame freshness or unexposed capture clocks.
All physical position/floor/heading authorities stay absent.
