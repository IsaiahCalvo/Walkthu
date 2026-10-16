# Declared before opening benchmark rows or result tables

This source-audit lane will not open any benchmark sensor/pose rows or public
benchmark result table, run a dataset estimator, compile, or acquire new data.
Source code/configuration and already recorded rights/cache manifests are allowed.
The following future experiment is a hypothesis, not a result.

H1: a source-audited online visual-inertial calibrator can refine an explicitly
supplied approximate camera-intrinsics prior on the already acquired TUM-VI
prefix, while preserving failure/unknown states. This does not hypothesize that
unknown camera model, image crop, camera/IMU clock domains, extrinsic frame,
rolling shutter or arbitrary pedestrian carry become observable automatically.

After source qualification and a separately authorized bounded execution protocol,
compare three fixed focal seeds f_x/W = f_y/H in {0.25, 0.5, 1.0}, centered principal
point ((W-1)/2,(H-1)/2) and zero distortion, using the correct source-declared
camera model. Compare each with calibration frozen vs refinement enabled. Keep
separately disclosed exact publisher camera/IMU extrinsics and time relationship
in this first intrinsics-only ablation; that is not calibration-free positioning.
Do not select a seed using held-out truth. A focal ratio does not uniquely specify
a physical FOV when model/distortion/crop are unknown. Record model and pixel
transform assumptions, rather than labeling these guesses measured calibration.

Freeze executable revision, config, exact data prefix, seed conventions, CPU/disk
caps and scoring/support thresholds before any actual benchmark replay. Use one
fixed causal prefix for refinement, a later held-out suffix for scoring, and the
same first-emitted-origin-only alignment for all comparisons; no per-seed
trajectory/scale fit or later origin. Preserve every query, initialization/loss,
actual consumed watermark and native/source qualification state. Score both
parameter recovery against publisher calibration and held-out pose support/error;
small pose error alone is not a calibration certificate. A failure is useful and
must not trigger post-result seed/threshold changes. Use no new owner walk.

H2 (separate later experiment, not conflated with H1): online extrinsic and
time-offset refinement from deliberately perturbed priors can converge only if
input frames and acquisition clock relationship are supplied and sufficiently
exciting motion exists. Unknown clocks/capture timing remain unavailable; optimizer
covariance or a finite pose must not invent those source contracts.
