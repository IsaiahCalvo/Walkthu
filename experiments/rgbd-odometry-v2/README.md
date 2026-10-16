# Causal RGB-D v2: freshness rejection and bounded reference reuse

This is an executed OpenCV camera-motion experiment, not a qualified phone/building
pose provider. It derives KLT/PnP metric motion from RGB and previously observed
depth; no supplied pose or ground truth enters estimation. It depends on the
hash-pinned, immutable sibling v1 implementation. V1 and its failed frozen-image
results are unchanged.

The separately frozen [protocol](protocol.md) declares exact repeated-pixel
rejection, a 250 ms old 3D reference limit, no automatic new origin after loss,
and bounded historical ORB/3D/PnP relocalization diagnostics. Even two-keyframe
consensus **always remains unknown/null**: authored repeated-scene aliases pass
those geometry gates. No fake origin/metric recovery is published.

Use the same free external environment as v1, with `numpy==2.2.6` and
`opencv-python-headless==4.12.0.88`. No dependency is vendored; see v1 licensing
and dependency notice details. Example commands from the repository root:

```sh
python -m unittest discover -s experiments/rgbd-odometry-v2 -v
python experiments/rgbd-odometry-v2/acquire_xyz.py --cache /external/tum-v2
python experiments/rgbd-odometry-v2/replay_v2.py \
  --cache /external/tum-v1 --xyz-cache /external/tum-v2 \
  --output /external/rgbd-v2-aggregates.json --budget-seconds 600
```

The separate author xyz archive has an observed checksum in [xyz-source.json](xyz-source.json),
pinned before evaluation. Acquisition permits one 448,204,271-byte anonymous HTTPS
archive within 500 MB, safe extraction within 2 GiB/20,000 members outside Git,
and verifies every previously extracted file before replay. These are observed
hashes, not publisher signatures. Never commit raw images, depth, source rows,
truth, estimated coordinate arrays, caches or environments.

The runner executes desk and planar as known regression data, then the untouched
xyz test. Each has unaltered and frozen-first-RGB controls. It caps total image
replay wall time at 600 s and retains all source queries in denominators, including
any unprocessed queries if the compute budget is exhausted. Ground truth is
opened only after outputs, using the unchanged v1 nearest-past 20 ms scorer with no
future origin, global fit, fitted scale or endpoint correction. Source hashes are
checked before/after execution. Raw provider clock strings/frame epochs/reference
clocks remain in local runtime records; only hashes and derived aggregates are
committed. Origin qualification metadata contains association ages/counts, not
source timestamp/coordinate rows.

[Results and evidence limits](../../docs/research/rgbd-odometry-v2-results.md).
The driver has no qualified native capture ID or build, physical-up, floor,
walking heading or page metric registration. Changed pixels do not establish
capture freshness; exact repeated pixels can be legitimate stationary views and
are conservatively refused. No automatic map recovery or phone accuracy claim.
