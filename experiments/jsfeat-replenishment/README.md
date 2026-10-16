# Causal feature replenishment, isolated candidate

This experiment subclasses the unchanged actual canonical JSfeat tracker.
Original accept/validation/LK flow runs first. On a successful tracked packet,
keep every existing point, append current FAST20 detections separated by8px,
cap80 future points. Additions emit neither observations nor IDs until a later
original forward/backward flow validates them. The unchanged adapter preserves
exact coordinate lineage and assigns fresh monotone IDs. Canonical/app files
remain unchanged. See protocol.md for exact frozen semantics and provenance.

Fixed known regression:320×240 first1201 source-cadence samples, empty/frozen121.
Reuse already compiled native wrapper, no C++ compile. No public pixels/outputs
until immutable source freeze and independent pre-data review, then explicit
parent CPU handoff. One frozen candidate attempt; no result-tuned retry.

Existing tools, no installs:

```sh
node --test experiments/jsfeat-replenishment/test_tracker.mjs
/workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/jsfeat-replenishment -p 'test_*.py'
```

All original backend gates/loss latches and first-origin/past-only/no-fit scorer
remain. All three candidates exit before truth opens. Synthetic replay receipt/
presentation ms is not native capture or host acquisition. Rawsource-ns remains
exact independently. Native-qualified positions always0; this known regression
cannot establish phone speed or robust recovery. All public images/coordinates/
feature/pose/reference rows/native binaries/logs stay external. TUM-VI and
upstream licenses/attribution remain unchanged; no app/phone release.
