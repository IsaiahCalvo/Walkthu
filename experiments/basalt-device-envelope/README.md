# Basalt configured-device-envelope replay

Read [the frozen protocol](protocol.md). This compares the same original public
monocamera image/frontend/estimator input at three causally retained IMU densities.
It does not emulate a particular phone or establish hardware sampling limits.
Original experiment code uses [MIT](LICENSE); Basalt/dependencies retain their
licenses and the reused TUM-VI author data is CC BY4 (Schubert et al.,IROS2018).

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/basalt-device-envelope -p 'test_*.py' -v
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/basalt-device-envelope/run.py --public-source /workspace/scratch/indoor-basalt-public-replay/experiments/basalt-public-replay --external /workspace/scratch/basalt-device-envelope-external
```

The original five public cases must finish before data access. This adapter's
protocol/source must be frozen/reviewed before its actual run. It uses existing
read-only native binary/source/data caches; no compiler/download/install is needed
for replay. Source clocks/sample rows are retained verbatim; discarded samples
are not averaged/interpolated. Narrow candidate roots contain no GT path. All
three candidates exit before this lane loads the independent reference/scorer.

Output files live in a fresh external UUID directory with pending/failure receipts.
Raw rows/images/indices/times and native logs stay external. Complete execution
with zero diagnostic-supported poses is an explicit unknown/negative result,
not an accuracy claim. Source20ms-gap/10ms-delay gates are never relaxed.

The source investigation distinguishes lab request50ms, observed49.793ms native
interval, native setters/Android permission throttling, and unknown installed Go
build.15 bounded primary files(406,650bytes) are hashed in the source identities;
full third-party source/doc bodies stay outside Git.

The actual frozen comparison completed once: all three native cases exited 0 in
41.033 seconds combined and emitted 941 finite states each, with zero supported
poses. The unchanged grid-40 frontend stayed below 30 current/shared IDs; the
approximately 100 Hz thinning also produced five >10 ms lookaheads, while all
approximately 20 Hz outputs exceeded the 20 ms consumed-gap bound. These are
preserved failure/unknown results, not demonstrated phone hardware limits or
rate-effect accuracy. See [the report](../../docs/research/basalt-device-envelope-results.md)
and [aggregate evidence](results/replay.json); raw rows stay external.
