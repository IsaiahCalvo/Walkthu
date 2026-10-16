# Frozen RGB-D v2 capture/reference pilot

Declare before any v2 benchmark result or untouched Freiburg1 xyz image/trajectory
inspection. V1 remains immutable and its failures remain published. Desk/planar
are **known regression data**, not independent validation. The untouched test is
the author `rgbd_dataset_freiburg1_xyz.tgz`, 448,204,271 bytes. One additional
download is capped at 500,000,000 bytes, extraction at 2 GiB/20,000 members outside
Git, with observed SHA-256 pinned before evaluation. Same primary TUM CC BY 4.0
grant and attribution as v1; inspect included notices before performance replay.
No publisher-signed archive digest is claimed. Reuse the external pinned OpenCV
4.12.0.88 / NumPy2.2.6 environment; at most about ten CPU-minutes of full replays.

## Frozen changes, not retuning

Reuse v1's exact timestamp parser, past-depth40ms association, source calibration
525/525/319.5/239.5, PNG/5000 already corrected, KLT/PnP/depth thresholds and
first-origin-only nearest-past GT20ms scorer. No truth enters the estimator, no
future RGB/depth, scale fit, endpoint constraint, gravity or map wall assumption.

1. Hash decoded uint8 RGB grayscale bytes before motion processing. There is no
   validated native capture identity in this dataset. Any exact repeated hash in
   the current context emits unknown/null pose even if timestamp, filename or
   caller metadata changed. Retain all hashes up to 65,536 unique frames; after
   capacity is exhausted, remain unknown rather than evict freshness history and
   admit a replay. This conservative gate can reject legitimate stationary frames;
   it proves neither freshness of changed pixels nor resistance to modified replay.
2. A valid previous RGB+3D reference can estimate a new, distinct RGB without
   current depth. Keep that same reference for at most250ms and require successive
   RGB gaps≤100ms. Its original RGB/depth timestamps and resulting ages remain
   visible. Do not fabricate a fresh depth timestamp or integrate a stationary
   prediction. A new valid current depth can redetect reference points at the
   accepted current pose. Exact repeated pixels are never promoted as movement.
3. Feature/PnP loss, invalid/backward RGB time, an unbounded RGB gap or expired
   reference removes active tracking. **Do not create a new world origin on loss.**
   Only an explicit changed source clock/frame epoch starts a separately labeled
   new origin; clock watermarks are keyed by clock epoch, not frame epoch, so a
   frame reset alone cannot authorize clock rollback. Retain at most16 clock epoch
   watermarks, refusing excess contexts. Browsed plans/user annotations are not inputs.
4. Keep up to8 past keyframes, adding one per15 accepted depth-backed tracking
   updates. ORB has600 features/defaultWTA2, Hamming kNN ratio<.7 and unique reverse
   best matches. Require40 correspondences/inliers, inlier ratio≥.6, reprojection
   median≤1.5px, image hull area≥.1 of640×480 and≥6 occupied4×3 image cells;
   require3D covariance smallest/largest eigenvalue≥.001. Reuse v1 PnP motion
   bounds relative to each keyframe. Two distinct past keyframes must agree in
   the SAME origin frame within.15m/5degrees. These are **relocalization candidates
   only**, always unknown/null pose, because appearance aliases can satisfy
   geometry and this lane has no independent revisit/capture qualification.
   No oracle origin, old reference pose or candidate pose masquerades as recovery.

All output uncertainty remains unknown. Camera optical y is not physical up;
no building-floor/walking-heading/plan registration or phone qualification.
Past frame hashes and descriptor geometry are diagnostics, not calibrated confidence.

## Predeclared runs and adversarial checks

Actual known-regression runs: desk and planar unaltered plus frozen-first-RGB.
Untouched xyz: unaltered plus frozen-first-RGB, same frozen settings. Every source
RGB query stays in denominators. Score first-origin camera errors only where a
past GT anchor/query exists within20ms; do not invent an anchor if origin is before
the first reference. V2 has one origin per actual source epoch and cannot improve
metrics by oracle-reanchoring after feature loss. Compare to unchanged v1 results
on known inputs; do not call that independent performance or tune after xyz.

Synthetic tests cover full frozen bytes despite changed metadata/time, changed
pixels not proving freshness, missing/future/invalid current depth with a valid
past reference, reference age/gap bounds, zero-depth startup, caller immutability,
clock rollback and frame/clock epochs, capacity limits, actual ORB/3D/PnP
relocalization candidates and repeated-scene false positives. Even an accepted
candidate must produce null position. No further parameter changes after results.
