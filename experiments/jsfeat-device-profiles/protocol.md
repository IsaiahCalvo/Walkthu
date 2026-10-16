# Fixed source-cadence JSfeat device profiles: before new outputs

Known TUM-VI room1 regression only, not held-out evidence. No new data, download,
customer input, phone execution or distribution. Existing camera calibration,
extrinsics and already-corrected IMU are dataset-only, not phone calibration.
Source pins, exact profile policy/code and budgets freeze before any new profile
outputs. Canonical tracker.js, feature-observations.js and JSfeat stay unchanged,
including80current IDs, FAST/LK gates, identity retirement and loss behavior.

Five actual cases, fixed before execution:
- Camera0 original source cadence, first1201 source images:160x120 nominal.
- Same first1201 source images/cadence:320x240 nominal.
- Same first1201 source images/cadence:512x384 nominal.
-320x240 empty pixels: first121 original source images/cadence.
-320x240 repeated first-image pixels: same first121 original source times/IMU.
No decimation, interpolation, result-selected prefix or error-selected change.
Actual cadence/intervals are reported, not rounded to a fictitious exact20Hz.
An authored512x512 invalid-dimension test preserves canonical maxHeight480;
there is no sixth expensive candidate and no weakening of frontend limits.
Basalt's original512x512 calibration/native capability is a separate fact.

No raster staging. Existing Python OpenCV4.12.0 decodes ONE source uint16 512x512
PNG, converts float64, INTER_AREA resizes to the declared width/height, then
clip(floor(value/256),0,255) uint8. One framed header/pixel message goes over a
private pipe to the ACTUAL JSfeat module; Python cannot decode its next source
image until JS processing, identity adaptation and external feature append ACK.
The ACK is software pipeline backpressure/ingestion, never backend consumption
or acquisition. No315MB raster dump, no image output in Git. Bound IPC headers,
payloads, source count and dimensions; propagate EOF/malformed/child failures.

Pixel centers x'=(x+.5)*width/512-.5,y'=(y+.5)*height/512-.5; fx/fy scale by the
corresponding independent factors, cx/cy use the same transform. DS xi/alpha and
extrinsics unchanged. Pin/verify authored projection tests at all three declared
sizes. Only calib_accel_bias/calib_gyro_bias affine parameters become identity,
so exported calibrated IMU is not corrected twice; original online bias states
remain unchanged. No resampling or timestamp editing of source IMU.

Raw camera ns remain exact decimal text/BigInt/native int64. JS receipt and
presentation use explicitly SYNTHETIC elapsed-source replayms, not host/native
acquisition. Capture/media/nativeFrameId remain unknown/null. Source index,
packet ordinal and adapter ingestion are independent of actual backend raw-popped
IMU source watermark and steady emission/receipt. Preserve first-later-IMU
lookahead and source ordering, not a target-time-only/current-position claim.

A new small native wrapper feeds actual current JS IDs to original compiled
SqrtKeypointVioEstimator<double>, requiring explicit declared width/height on
its API and every feature packet. No backend rebuild or math/config tuning.
Internal IDs must fit int because original measure() narrows size_t IDs. All
original support gates remain30current,30shared,.05bbox, camera gap<=250ms,
finite/order/revision0, consumed raw IMU target..target+10ms, max popped IMU gap
<=20ms, steady emission<=receipt, and conservative source/loss latches. Pixel
empty/repeated/source invalidity is never treated as support. No recovery or
metric/native promotion from new profiles; native-qualified counts always0.

All five candidate processes exit before the same exact original independent
scorer opens truth. First emitted source-valid clock/frame-valid non-lost origin
only, nearest-past<=20ms, no interpolation/future association, scale/trajectory/
endpoint fit or later origin. Retain failed/missing/unsupported/source-invalid,
clock/order/nonfinite/revised/unscorable counts and all negative controls.
Known regression outcomes cannot justify a tuned retry or phone-speed claim.

Proposed frozen caps: ONE small native wrapper serial compile<=180s, only after
incremental then OpenVINS owners explicitly release the compiler/CPU queue;
never rebuild original backend. Staging+all frontend processes<=240s total;
native selftests+all five native candidates<=240s total; new disk<=128MiB,
per-child regular file<=32MiB, bounded per-phase disk reservations. No decoded
image files. Fresh UUID/pending-false/per-run receipts, all five not-executed
case denominators, prior receipt history, fail-closed exits and source/tool/hash
verification pre/post. All raw images/features/poses/reference/runtime logs stay
external; only derived aggregates, hashes, source and authored tests enter Git.

Pre-output mechanical amendment: retain the first source freeze at
results/initial-predata-freeze.json. Check the actual bytecount of each feature
append before ACK; a partial regular-file write fails without authorizing the
next decode. Handle ACK-channel errors explicitly and terminate the producer.
These transport guards do not change frontend math, profiles, gates or scoring.

Pre-run resource audit amendment, before public profile outputs: preserve the
pre-review sourcefreeze. Owned process-group cleanup escalates after TERM/grace
even if the leader already exited; no active owned descendant may survive a
timeout or normal leader exit. Reaping/grace is bounded3s plus1s KILL drain and
counts against observed phase wall time; failures do not silently extend caps.
Camera-index count/field caps apply during parsing, before materializing rows.
Malformed output after an actual child exit is recorded as failed-output, never
not-executed; unspawned cases retain their explicit denominator/state.

Cleanup reserve clarification: each command reserves4s INSIDE its remaining
inclusive phase budget before allowing execution (3s TERM/grace +1s KILL drain).
If <=4s remains, no child is spawned. Actual wall time, execution timeout flag,
cleanup reservation and absence of active owned group members are recorded.
No extra replay/compile budget is granted for cleanup and timeout never passes.
