# Gyro-seeded LK experiment — SOURCE ONLY / UNRUN

The canonical tracker/vendor/identity adapter, product assets, shared leaf and
all completed iteration/resolution experiments remain unchanged. This namespace
implements a licensed optional initial-flow branch, checked DoubleSphere ray
projection, calibrated causal relative rotation, and an independent pixel-only
tracker. No pose/heading is derived from the initialization guess.

## Source intervention and ownership

seeded-lk.mjs is the exact original JSfeat LK factory extracted with CRLF→LF
normalization, cv dependency explicit. Its only numeric change is an optional
initial_xy array at the highest pyramid level. Default null executes the exact
original prev_x/prev_y statements. The declared extraction/diff is mechanically
checked, with MIT and OpenCV LK notices retained. rotation-seed.mjs adapts
Basalt BSD3 DoubleSphere formulas/domain checks with its full license retained.
No global cv monkey patch, source eval or canonical modification occurs.

tracker.mjs is a separately diffed original tracker. No-profile mode must produce
byte-identical original result packets. When a separately provided profile and
current raw-motion owner are available, the forward LK seed projects prior rays
with R_i_c^T D^T R_i_c. Backward seeds inverse-project the ACTUAL forward LK output
through the inverse rotation; original from-coordinates are never substituted
as backward measurements. All LK status/eigen/window/iteration/epsilon,1px FB,
border,min8/.5 retention and all unchanged30/30/.05+8/3 backend gates remain.
Only measured LK outputs reach the existing FeatureObservationAdapter.

Profile identity independently binds exact provided calibration hash, camera/
IMU frames, clock ID/epoch, image transform and dimensions. Motion binds the
current callback identity; a mismatched raw scope cannot be stored as a past
endpoint for a later frame. Raw clock rollback makes seed continuity unavailable
until an explicit reset/fresh owner. Image/source resets clear the seed origin.
Constructor profiles and output matrices are owned copies. Per-instance bounded
safe counters expose available/unavailable/invalid guesses, actual projected
forward/backward points, fallback points and counter overflow; they never enter
position qualification. Missing profile/clock/extrinsic/bracket falls back to
unchanged zero-flow initialization, with explicit unavailability.

## Integration and numerical input protocol

Raw gyro vectors stay rad/s and in the declared author-corrected IMU frame;
provided exported data are not affine-corrected a second time. Zero residual bias
is an explicit unmeasured prior, not calibrated physical truth. No accelerometer
gravity, orientation/heading or phone clock mapping is inferred.

Exactly ordered nonnegative int64 nanosecond strings are subtracted as BigInt
before small differences convert to seconds. A bounded128-sample window and
maximum250ms frame interval suffice. Zero-order hold integrates chronological
actual samples at/before the current target, clipping first/last intervals to
image endpoints. The last angular-rate sample integrated for positive duration
is reported separately from an endpoint sample merely read/validated. Prior sample and all held gaps/tails must be <=10ms; no missing
endpoint is extrapolated indefinitely. Already-ingested first-later sample time
is retained but its angular rate is NOT read for current integration. Nonfinite,
wrong-unit/frame or >100rad/s consumed gyro is invalid, never clamped. The100rad/s
bound is a predeclared numerical input cap; it is not learned from public motion.
DoubleSphere invalid/out-of-view guesses fall back per point, never clamp into
valid image support. Physical accuracy and acquisition authority remain unknown.

## Authored checks, NOT RUN

Fourteen Node controls: exact disabled packet parity through translation,
occlusion/blank/reseed, zero-gyro original/ID parity, real LK on signed authored
rotation plus inverse backward flow and analytic correspondence error, future
rate invariance, scope/clock/reset behavior, frozen/blank/gap negatives; exact LK
source-diff proof; irregular/noncommuting SO3/sign/extrinsic math, DS ray/domain
checks, exact NS overflow/clock/bias/unit negatives and provided profile binding.
Four Python controls require exact201/101 denominators, future-tail/missing/
extra rejection and first-difference retention plus both610-query cell counts.
No public images, sensor rows or GT have been read for these authored controls.
Rasters test software geometry, not a physically validated camera simulator.

Commands after coordinated lease (18 controls total):

```sh
node --test experiments/gyro-seeded-flow/rotation-seed.test.mjs experiments/gyro-seeded-flow/tracker.test.mjs
python3 -m unittest discover -s experiments/gyro-seeded-flow -p 'test_*.py' -v
```

## Prospective fixed public comparison, NOT RUN

baseline16 versus gyro16 only, each first201 chronological room1 images +fresh
first101/empty1/frozen2:8 cases610 source queries. Both config15/sixteen attempts,
provided320x240 INTER_AREA DS calibration, original module9224/host8a4 and strict
leaf5a1d remain. No quota/O3/resolution combination. Selection is chronological,
not GT; no GT access/tuning. public-source-delta.patch records the complete
mechanical change from the completed iteration-budget driver/supervisor. The
producer is byte-identical to the prior checked producer. New driver retains
bounded exact incoming ABI tapes and current-only raw observation/seed metadata
externally. The bounded past sample window is causal; only backend ingestion
still receives the existing actual first-later row.

Fresh source/config-specific worlds, explicit instance ownership, raw consumed
versus ingested checks and sticky source/support/provider loss are unchanged.
Full201/101 causal logical parity excludes only the same four host timing fields;
missing/extra tails fail. Input digests must agree between methods. All8 case
and2 prefix denominators start not-executed before preflight. Unknown/failure
never passes as no-change. No pose or registration auto-recovers after loss.

Proposed one coordinated CPU2:600s whole,590 execution alarm;201-case150s,
101-case100s and negative35s, always limited by remaining total. Fresh /tmp path,
2GiB available reserve, pre-case768MiB aggregate admission plus current four32MiB
files and small metadata (<900MiB); monitored bounds, not a filesystem quota.
No app/mobile/browser latency qualification. Node heap256MiB, actual module512MiB,
raw/tape32MiB/file and1MiB/row. No new dependency/download/compiler or owner walk.
No execution until root resource release and actual authored source checks.

```sh
timeout --kill-after=5s 600s python3 experiments/gyro-seeded-flow/run.py --plan-sha256 PLAN_SHA256 --output /tmp/walkthu-gyro-seeded-flow-external/FRESH_UUID
```

All failed/partial results must remain. No post-result changes to seeding,
profiles, thresholds, image counts or capacity without a separate recorded plan.
