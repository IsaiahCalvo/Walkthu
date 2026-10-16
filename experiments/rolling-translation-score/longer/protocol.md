# Prospective longer development assessment

Freeze this method before opening any producer pose or reference rows. The
producer is Mono's exact683e1de/381297759... plan, fixed1410 queries/eight cases:
both original Basalt and JS frontend nominal601, fresh prefix101, empty1 and
frozen2. This scorer consumes BOTH entire nominal601 streams only after the
whole producer is terminal and byte-sealed. Failed/partial producer admission
stays failed without opening pose/reference rows; no truncated substitute or
rerun estimator. Exact external terminal observation, whole receipt, both raw/
summary/calibration/config hashes are an externally supplied input binding,
not editable scoring parameters. A binding is created only after terminal seal.
No producer source edits, source sensor/image access or K/seed selection here.

This is the same room1 development sequence and already GT-exposed prefix, not
new blind/heldout data. Existing IMU-frame reference correction and compiled659
T_w_i position/WXYZ quaternion provenance remain unchanged. Do not apply camera/
marker extrinsics again. Reuse the unchanged fixed-first-candidate SE3 scale1
math and immediate closed<=20ms reference brackets, no clock/scale/yaw/trajectory
fit or reference feed to the estimator. The only alignment for each method is
its own FIRST conditional candidate; common comparisons retain that same anchor,
including if the first candidate differs between methods. Never re-anchor a
common window. Raw source epochs/exact int64 ns must match the admitted candidate
and actual diagnostic output; mixed clock/world/frame/instance or sticky-loss
recovery rejects the stream. Positions after loss remain unavailable.

Each full601 denominator includes waiting/lost/unscorable states. Candidate
counts/ranges derive from the sealed provider, never from error thresholds. No
expected candidate interval is chosen after results. Compare ALL exact indices
conditional in both streams; report the complete intersection/ranges, reference
availability, forced anchors and statistics without selecting better segments.
Empty intersection stays unknown. Full-span translation retains the same math;
common translation uses the same per-method fixed alignment and no later fit.

Direction uses the exact frozen CausalChord500ms/50mm implementation unchanged:
latest already accepted sample at-or-before currentNs minus500ms, backward sample
hold, no future estimate interpolation; actual interval reported. Source gaps
above100ms, index gaps, rollback, owner/epoch change or loss after a pose require
new explicit helper; bounded64 history. Unknown history/sub50mm estimate stays
unknown. Reference norm>=50mm and bounded endpoint brackets are offline scoring
criteria only; GT never gates causal direction. Report all601, common candidate
indices, entire common causal-direction and common scored-angle intersections,
missing/abstention reasons and degree statistics. This is 3D displacement-chord
direction, never phone yaw, facing or person walking heading, physical up, carry,
two-fix plan-registration, native/live or whole-building qualification.

Before real rows, run32 controls:10 new complete601/parser/common-fixed-anchor/
intersection controls,12 unchanged geometry controls and10 unchanged causal
chord controls. --controls-only uses no real inputs,18s execution/20s inclusive.
The assessment runs controls again before admission,170s execution/180s inclusive
plus a separate185s outer TERM2/KILL2 cleanup watchdog. Pure Pythonstdlib on
existing pinned Python3.12, CPU1 brief shared with root full gate; no quiet-host
performance inference. Freeze/import closure plus input binding, producer and
selected input bytes rechecked before/after; receipt time is lower bound and
mandatory terminalstdout observes after final receipt write. Preserve producer's
own lower-bound/final timing limits honestly; score does not retrospectively
qualify its900s cap. Publish aggregate counts/errors/hash receipts only, no raw
poses/reference/directions or alignment vectors. No product/provider promotion.

Source-only commands (fresh output directories, exact future input binding):

    /workspace/scratch/rgbd-odometry-venv/bin/python experiments/rolling-translation-score/longer/run.py --controls-only --output <fresh-external-controls> --freeze-sha256 <frozen-source-sha>
    /workspace/scratch/rgbd-odometry-venv/bin/python experiments/rolling-translation-score/longer/run.py --output <fresh-external-score> --freeze-sha256 <frozen-source-sha> --binding <sealed-external-binding.json> --binding-sha256 <exact-binding-sha>

TUM VI attribution: Schubert et al., IROS2018, CC BY4.0,
https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset. No sensor/reference
rows redistributed. Experiment code MIT; existing equations unchanged.
