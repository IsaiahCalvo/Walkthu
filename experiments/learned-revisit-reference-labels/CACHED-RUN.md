# One cached cross-modal negative-label attempt

Status: **source prepared; this runner and its 16 new controls have not run**.
The previous adapter's 25 authored controls passed separately. Root must release
the cached-run CPU slot after the active browser heartbeat stage. There is no
automatic execution or retry from this document.

## Fixed inputs and predictions

Only cached NCLT 2012-01-08 `ms25.csv`, `groundtruth_2012-01-08.csv` and
`cov_2012-01-08.csv` are used, with the already measured hashes in
`cached-policy.json`. No downloads, new session, private trace, extraction,
parameter learning, PCA, threshold tuning or clock-offset fitting occurs.

The driver executes the original `engine.Index`, `emit_windows`, `informative`
and original DTW implementation from hash-checked **cached source bytes**. The
first source-time half enrolls informative windows; no held-out window can
enroll. At the first held-out query, the actual retained index is snapshotted
and checked unchanged after every query. No held-out training or feature fitting
occurs. The original midpoint, whole-window 30-second separation, stride,
information rule, DTW threshold, ambiguity rule and direction convention remain.

Every complete verification window is retained, including low-information,
ambiguous and no-match abstentions. Crossing windows have their own denominator;
they are never padded into a complete held-out query. Source-invalid windows
remain the original generator's reset/count behavior; no measurement is invented.
On this fixed input the original saved aggregate provides an admission check:
2,751 total windows, 171 retained informative training windows, 1,374 complete
verification windows and three crossing windows. The historical 40 candidates,
277 ambiguous and 107 no-match queries plus 950 low-information queries account
for all 1,374. Every original frozen diagnostic field must agree before labels
are opened. This is aggregate parity; old individual candidate records are not
available for a claim of byte-identical historical pair parity.

The full training/query metadata is serialized and SHA-sealed externally before
the trajectory or covariance file is stat'ed, hashed or opened. A candidate's
actual forward-END or reverse-START source anchor must identify exactly one
enrolled window; nearest-window repair is forbidden. The label trajectory and
covariance correspondence must use that exact sealed batch object.

## Labels and honest denominators

The accepted reference adapter constructs conservative full-window boxes for
the provided piecewise-linear body trajectory, including both boundary brackets
and every interior pose. Missing boundary/position or any reference gap over
100 ms gives UNKNOWN. **Every** eligible retained training window is labeled,
not only the matcher-selected window. A query is a nominal reference negative
only if its entire box remains at least 8 m from all eligible training boxes.
All negative-query abstentions remain in the denominator. Nonnegative/overlapping
boxes are not automatically true revisits. No label feeds back into matching.

Covariance nodes use a separate official-nearest correspondence with actual
lower/upper/selected row IDs, original integral UTIME microseconds and signed
sampling delta. Out-of-range nodes remain UNKNOWN; no extrapolation or epoch
mapping. Reported covariance is approximate quality, not verified PSD or a
guaranteed physical/clock error bound. This new tier never rewrites the old
0/1,297 exact-row join failure, nor the old 40/40 correlated proxy result.

The published graph uses lidar/RTK/odometry and no magnetic place descriptor is
specified as its input. Dense poses are odometry-interpolated, with shared
inertial hardware and unknown clock/reference/sensor-origin errors. Consequently
results are a conditional cross-modal provided-reference benchmark. Population
FPR, independent instrument noise, hardware truth, arbitrary-phone performance,
heading authority and automatic correction remain unqualified/unauthorized.

## Bounds, receipts and retention

- One attempt only, including failed admission: exclusive claim under the fixed
  external root. A later experiment requires an explicitly separate source task;
  this command never retries a failed attempt.
- 300 seconds from entry, including setup, controls, magnetic replay, labels,
  postchecks, hashing, cleanup and publication. Work/child termination begins at
  280 seconds, leaving 20 seconds for cleanup and metadata. No work can start
  with an exhausted budget. The same early monotonic clock is passed to worker.
- Durable STARTED state before each of five phases: new authored orchestration
  controls; all magnetic predictions; provided trajectory labels; official
  nearest-node correspondence; postguards and aggregate. A killed/failed phase
  cannot be presented as a complete favorable subset.
- Future controls run once inside this same attempt before public data. The
  unchanged previous 25 controls are not repeated. Sixteen new controls cover
  frozen-index mutation, retained low-information/crossing denominators, reverse
  anchors, explicit unknown node correspondence, strict batch binding, deadline
  aborts, changed bytes, atomic receipts and inclusive output saturation.
- Worker: one process, BLAS/OMP threads fixed to one, 2 GiB address-space limit,
  32 MiB file limit, no core dump. Signal file <=64 MiB/300,000 rows; actual
  fixed-source row denominator 269,979. Reference <=128 MiB/1,000,000 rows,
  covariance <=1 MiB/4,096 rows. Expected all 1,297 covariance nodes required.
- External attempt tree <=64 MiB, individual file strictly <32 MiB, <=32 files,
  no symlinks. Reaching a limit fails closed, even if a child reports success.
  Original cached input files are retained in place and are not duplicate outputs.
- Dedicated process group plus Linux subreaper; signal/reap only the new owned
  group and adopted children. Record actual child exit separately from timeout.
  Initial unexpected residue, final zombie/live residue, unknown launch outcome
  or unknown cleanup prevents PASS; cleanup never strengthens historical claims.
- Before/after source/policy identities, pre-read and post-read signal hashes,
  full trajectory/covariance read hashes and all post-read input hashes must
  agree. No raw sample, pose, covariance, per-window time or coordinate output
  enters Git. Retain predictions, node correspondence, worker log, phase receipt
  and aggregate externally; only sanitized aggregate evidence may be committed.
- Mandatory captured terminal stdout observes elapsed time after durable final
  receipt. Receipt timestamps are honestly named lower bounds; the final process
  return tail is unmeasured. A final cap check rejects late success. The caller
  must retain actual outer exit/duration and confirm process absence before
  treating a future run as completed. No recursive self-fsync timing claim.

## Future exact command (held)

Use the existing NumPy-capable Python environment; no installation is performed:

```
/workspace/scratch/rgbd-odometry-venv/bin/python \
  experiments/learned-revisit-reference-labels/run_cached.py \
  --execute --expected-policy-sha256 <committed cached-policy.json SHA256>
```

Raw and per-window artifacts live only at
`/workspace/scratch/learned-revisit-reference-run-external/<UUID>/`.
This repository contains the complete transformation method, not a distributed
coordinate database. NCLT data: ODbL 1.0/DbCL 1.0; see the parent README and
`../nclt-magnetic-reference/DATA-NOTICE.md`. Original driver code is MIT.
