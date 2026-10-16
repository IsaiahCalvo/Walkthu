# Frozen source continuity and existing-output tail audit

This additive exploratory audit is frozen before inspecting unscored numeric
pose tails. Room1 is an already known regression, not held-out evidence. Previous
lanes inspected aggregate counts and count/clock/latch metadata; this audit must
not imply their unsupported poses were previously qualified. No new image,
IMU, dataset, download, compilation or candidate execution. Existing source and
raw outputs remain read-only. Only scalar aggregates, source locations and hashes
enter Git; no images, feature/pose/reference rows or raw logs.

Audit all eleven existing cases in the completed original-public (five), grid11
(three) and actual-JSfeat (three) receipts, whole sequences/prefixes exactly as
already executed. No result-selected case, prefix, origin, scale or trajectory
fit. Freeze receipt paths/hashes, all actual raw-output hashes and source/backend
pins before any numeric tail inspection. Reuse the exact independent public
scorer's pose/metadata/clock conventions and original calibrated mocap reference.
All original candidate receipts must prove completion before reference access.

Maintain all original reported supported counts and loss latches byte-for-byte.
NEW descriptive residual groups are explicitly unsupported exploratory evidence:
(1) all finite source-valid temporal-contract-valid outputs; (2) that same group
after the original wrapper loss flag; (3) that group meeting the unchanged
30-current/30-shared/.05-bbox feature subset, ignoring only the wrapper latch
for descriptive grouping. These groups NEVER grant eligibility or recovery.
Empty/repeated source-invalid outputs remain unscorable. Nearest-past reference
within20ms, no interpolation; source int64 unchanged. Only the FIRST emitted
finite, source-valid, originally non-lost, clock/revision/frame-valid pose may
anchor; no later origin. Anchor fixed even across subsequent gaps/loss. Preserve
all missing association, malformed/nonfinite/order/source/clock failures.

Raw finite output is not graph/optimizer health. Source audit distinguishes
initialized state, world reset, map landmarks, current graph connectivity,
triangulation, geometric inliers, solver numeric validity/convergence/accepted
step and unconditional output emission. Existing original outputs do not record
most of these; missing health must stay unknown. No source math changes.

Implement a separate causal recovery CONTRACT CHECKER with authored controls;
it is not an actual observer or positioning provider. Keep30 current IDs,30
shared IDs, bbox>=.05, <=250ms camera gap and original clock/source gates. Soft
visual loss may enter a pending recovery state, but requires three consecutive
same-world-epoch evidence packets containing >=30 distinct observer-proven,
triangulated, geometrically verified current landmark IDs also present in the
last qualified pre-loss anchor graph; no retired/reused IDs or new-world reset.
Require explicit original optimizer numeric validity, convergence and accepted
step (not mere initialized/finite/measurement-return true), plus genuine source
health provenance. These extra conservative requirements are frozen experimental
contract choices, not calibrated confidence thresholds. No invented observation
may satisfy them on old outputs. Clock, nonfinite, revision, world/source reset,
repeated/empty source failure remain terminal unknown in that world epoch.
Graph/optimizer telemetry or geometric verification missing => no recovery.

Authored controls cover collapse, repeated/empty pixels, missing graph/solver,
new unrelated IDs, false reused-ID bridge, numeric/solver rejection, clock/gap,
world reset, interrupted recovery streak and a fully declared synthetic valid
bridge. Synthetic bridge success qualifies only the contract checker, never the
native/public/phone estimator. Upstream observer implementation is a separate
owned lane; do not fabricate its evidence or assume visual point_ids are IDs.

Bounds: <=120s total offline scoring, <=8MiB new derived artifacts, <=20000 pose
rows/case, <=500000 reference rows, no C++ or replay. Freeze code/policy before
numeric pose-tail access; execute authored tests first, then fresh pending receipt,
verify all frozen hashes before and after. Failures nonzero with explicit failed
receipt, never reuse cached success. Parent/core have queued runtime work; this
lane does only bounded offline analysis after release/coordination.

Source-derived ingress requirement: internal measure() narrows size_t feature IDs
to int, so the contract checker bounds genuine graph IDs to INT32_MAX even though
OpticalFlowResult exposes size_t. Claimed shared IDs must equal the actual prior
current-set intersection; continuous tracking also requires >=30 verified graph
IDs shared with its last qualified graph. IDs alone, including visualization
point_ids (source emits literal1), cannot establish geometric graph continuity.

Pre-tail mechanical audit amendment (numeric tails still unopened): initial
freeze is preserved at results/initial-predata-freeze.json. Every scoring attempt
has a fresh UUID, per-run receipt, explicit eleven-case not-executed denominator,
fresh pending-false latest receipt and preserved prior receipt history. Result
folders are created inside fail-closed handling and each derived receipt<=1MiB.
SIGALRM enforces the120s bound even inside a case. Strict Python int (not float
or bool) source/consumption/steady ns, maximum-gap and revision fields precede
all conversions/scoring; bad first clocks cannot borrow a later origin.
The contract checker additionally binds immutable source_clock, clock_epoch and
frame_epoch, rejecting missing/changed provenance. Its first current packet must
declare no shared prior IDs; only a later corroborated intersection can establish
initial declared-health support. Synthetic controls explicitly prime that
unqualified first packet and never invent hidden prior tracking context.
