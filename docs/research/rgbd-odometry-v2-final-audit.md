# Independent final RGB-D v2 aggregate audit

A separate read-only final audit verified all source/manifest/report hashes and
reconciled all six cases: 3,752 queries, zero omissions, 1,380 tracked = 973 scored
+ 407 unscorable, combined wall time 309.097230779 s. XYZ has 797 tracked = 794
scored + 3 unscorable in one origin; all three frozen controls remain zero
tracked. It verified first-origin/past-only scorer code and the planar missing
origin reference. It did not rerun images or independently recompute residuals,
RMSE or output digest from raw trajectories; those remain prior execution
outputs. See [exact review](../../experiments/rgbd-odometry-v2/results/independent-final-audit.json),
SHA-256 `8e5f9219e571ba80606b540a6cabe3e53e46b5bf305b03fd7a5e567ec898dbe5`.

The original benchmark report and validation manifest remain byte-preserved.
This supplemental audit does not replace the original run hashes.
