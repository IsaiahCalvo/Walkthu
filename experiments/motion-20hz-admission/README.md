# Source-cadence activity admission

This source checkpoint is prepared, not executed. The separate research report
records actual status. It is an activity experiment and explicit cadence adapter,
never a walking/heading/displacement/position authority or complete tracking MVP.

`admission.py` uses 40 completed 100ms source-clock bins; profiles20/50Hz are
explicit. `retention.py` derives a separate causal20Hz regression stream by
choosing actual latest-past50Hz samples without retimestamping. `pipeline.py`
keeps native/distributed identity and derived retention paths separate. API:
`MotionActivityAdmissionPipeline(20)` for genuine20Hz conditional source-clock
input; `(20, derived_from_50hz=True)` only for the public50Hz retention experiment.
Clock/frame/unit provenance and unknown physical/session mapping remain explicit.

The unchanged original50Hz candidate is a reference, not silently reused on
20Hz. See protocol.md (declaration committed before target data access), LICENSE
for scoped original MIT code, and the report for HAPT exclusion/HARTH attribution.

After independent source review and parent's exclusive CPU release ONLY:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/motion-20hz-admission/supervise.py --phase controls
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/motion-20hz-admission/supervise.py --phase replay
```

Controls have one cumulative60s budget (24 authored tests plus21 negative/control
cases), public replay/scoring one cumulative240s budget. Failed actual costs
persist; interrupted pending attempts cannot silently reset. Public data cannot
open until the same frozen controls have actually passed/terminated. The process
helper has stronger2GiB+128MiB free reservation in addition to the declared source
minimum. Each executable child has OS32MiB file limits, raw output accounting
reserves32MiB metadata inside256MiB stage ceiling. No downloads or dependencies.
Only cached checksummed S024/S025/S026/S027 are allowed, separate predictions
before labels; raw inputs/decisions/source timestamps stay outside Git.

Public acquisition can test a known body-mounted source after causal retention.
It cannot qualify actual20Hz phone hardware, native acquisition/receipt mapping,
anti-alias filtering, handheld carry, walking direction or physical stationarity.

The pre-data source-review amendment preserves exact measured-window/raw-scope
identity, retains method-specific used-source metadata and tests a nonzero-axis
turn. Independent observed-source evaluation slots count missing/late/sealed
cues as UNKNOWN without padding measurements or backfilling historical queries.
Raw watermark scopes are separate from derived adapter window epochs; ninth raw
scope seals rather than evicts. See amendment-source-review.md and initial audit.
