# Proposed delayed-output contract (no executed sensor replay)

This records a source-derived follow-up contract before any TUM-VI sensor/GT
row access. It does not replace the frozen protocol's strict target-time-only
qualification or claim a measured output lag.

Pinned `sqrt_keypoint_vio.cpp` consumes the first IMU sample at/after the initial
image to initialize gravity (lines185–200). For later frames it pops the first
sample after the image target. If the last integrated IMU time is still before
that target (rather than an exact IMU/image-time match), it temporarily changes
the later sample's timestamp to the image target, integrates its acceleration/gyro
values, then restores the original time (lines242–255). Waiting for that acquisition permits online delayed causal
output. It does not establish target-time-only/current-time causality.

An instrumented headless adapter must record, without altering original samples:

- Raw camera target time, raw consumed IMU times (including the later sample),
  source clock/epoch IDs, and the applied temporary integration target separately.
- Camera/IMU ingestion watermarks separately from actual algorithm consumption.
- Maximum actually consumed acquisition watermark at each emission, output target,
  host monotonic emission/receipt clocks, and measured sensor-to-host mapping with
  error bounds; unmapped clocks must not be subtracted or assigned fake zero lag.
- Stable IMU body/origin frame, camera extrinsic/calibration hashes, source reset,
  native capture/build identity and unknown uncertainty/physical-up qualification.
- Distinct emission ID and target revision ID. Current state output is copied
  after optimization (`measure`, lines484–492); visualization additionally contains
  optimized older window states (lines495–510). Do not promote those historical
  revisions as new current positions or rewrite a prior journal decision.
- Empty/weak visual support and inertial-only propagation as explicit quality
  states, independent of finite pose output. Phone yaw is not walking direction.

The stock dataset runner loads truth before processing and performs final
`alignSVD` unconditionally. Its saved trajectory copies emitted state poses rather
than the full visualized historical window, but it omits emission receipt times,
consumed raw-IMU watermarks and revision qualification. Neither a final trajectory
file nor the printed fitted ATE qualifies this contract. A new loader must make
GT unavailable to the estimator process and retain source CSV/exposure metadata;
only a separate later scorer may access truth. Room1 calibrated corrections must
not be applied twice; exposure start/mid/end semantics remain unknown here.
