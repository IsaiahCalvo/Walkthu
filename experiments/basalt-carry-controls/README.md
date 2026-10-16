# Actual native Basalt carry controls

This independently generated calibrated simulation feeds the existing original
Basalt estimator binary. It does not implement a toy yaw integrator or qualify a
real phone. Read [the frozen protocol](protocol.md) before execution. All original
Python/tests/docs here use [MIT](LICENSE); Basalt and dependencies retain their
own licenses and source/build pins from `experiments/basalt-runtime`.

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/basalt-carry-controls -p 'test_*.py'
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/basalt-carry-controls/run.py --external /workspace/scratch/basalt-carry-controls-external
```

The protocol and exact code must be frozen/reviewed before generating inputs.
No dependency install or compiler is needed. Candidate input paths exclude truth;
scoring occurs after candidate exit with only a first-emitted rigid-origin anchor.
Frames, source IMU consumption, unknown host mapping, loss and unsupported counts
stay explicit. File rows/binaries stay external; commit scalar aggregate evidence.

Exit0 means all frozen controls and execution integrity passed. Complete execution
with a failed control publishes `controls-failed`/exit2; execution/preflight errors
publish failure/exit1. A pending interrupted receipt is never a completed result.
All eligibility is known authored simulation support; native qualification is0.
