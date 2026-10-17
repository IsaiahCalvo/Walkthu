# Postseal moving-path/compact proxies and full-query coverage audit

Source prepared only. No authored controls, cached decision/category/reference
reads, classifier replay or public-data scoring has run in this experiment.
Existing policy/defaults, old sealed outputs and source receipts are unchanged.

The actual v2 cohort is **NCLT2012-01-08**, not IPIN/TUMVI. Its delayed rule
suppressed every old retained candidate:27 unconfirmed and3 contradicted.
The existing reference adapter establishes only negative queries: every
causally eligible enrolled full-window box must be at least8m away. Its
`not-established-as-negative` label does not establish a positive. Rejecting
everything cannot qualify a useful detector.

The new code independently seals all1374 ordered outcomes and their original
predictions, including every abstention, before opening even the already saved
categories. It verifies the original decision seal and real owner/tool evidence.
`coverage.py` preserves every status/reason/category and stage denominator;
missing or reordered rows, promoted abstentions and invented positive categories
fail. It reports physical positive recall and population FPR as unknown.

The original prepared compact criterion is retained but explicitly limited:
**the maximum Euclidean distance between any points of the two ENTIRE
conservative3D reference boxes must be at most1.0m**, includingZ. This excludes
a PERFECT moving revisit whenever the window's diameter exceeds1m. It is a
**compact co-location proxy, NOT general moving-revisit recall**. The old e0ff83f5
source/plan remains historical and unexecuted; no result has been relabeled.

The new, separately preregistered `ordered_curve.py` criterion admits moving
paths: normalize each window's exact source start/end to phases0/1, then compare
the query curve with the old curve in fixed forward AND reverse order. A pair
is positive if **at least one direction's maximum paired3D distance is≤1m over
the ENTIRE windows**. There are exactly two fixed correspondences, not DTW,
optimized offsets, selected endpoints, fitted phase maps or a threshold sweep.
Actual candidate direction must belong to the supported directions to count as
a correct selected retrieval; opposite-direction candidates are exposed.

All reference knots strictly inside each window and the two interpolated window
boundaries form the source-derived piecewise-linear curve. Normalized knot
phases use exact rational source-time fractions. Comparison traverses the UNION
of both knot calendars; it never replaces them with a sparse sample grid.
Between consecutive union knots both curves, and their difference, are affine.
The Euclidean norm is convex, so checking interval endpoints bounds the entire
declared piecewise-linear interval. Interpolation remains binary64, with no
guaranteed physical or outward-rounding error bound. Nonfinite arithmetic stays
unknown. Fixed normalized phase can still reject a real geometric revisit with
different within-window speed profiles; it is a declared proxy, not general
route recognition.

Both criteria are fixed before reference access. The existing adapter supplies outside boundary brackets and
requires full-window support with no reference gap over100ms; its exact source
SHA is mandatory. Original source clock/frame and whole-window30s enrollment
separation are retained. No clock fit, position alignment, interpolation across
missing data or reference error bound is invented. Overlapping boxes alone are
not a positive. Failed phase correspondence is indeterminate, not an8m negative;
missing support remains unknown. Numerical comparisons are the declared binary64 benchmark,
not an independently bounded physical-location statement.

One shared traversal includes **every eligible one of171 enrolled windows for
every one of1374 queries**, at most234,954catalog pairs, computing both proxies.
It does not select only
40 original/30 clique-retained candidates. A query is a provided-reference
positive if at least one eligible full-window pair satisfies1m; a negative needs
complete coverage and8m separation from ALL eligible entries. Other unknown
entries do not erase an established positive pair. A confirmed candidate is a
correct proxy retrieval only if its actual selected enrolled window satisfies
the positive criterion. Wrong selections remain failures even when another
catalog entry is positive. Stage counts distinguish original/clique/delayed
retrievals, abstentions, selected-pair suppression and indeterminate selections.
If the strict criterion finds zero positives, recall is **null**, never1or0.
The original unchanged8m label summary must reconcile independently. Outputs
`compact-colocation-proxy.json` and `ordered-curve-proxy.json` remain distinct;
metric keys explicitly name compact co-location or direction-checked ordered
curve, and neither is physical/general revisit recall.

If the minimum distance between the conservative boxes is>1m, no fixed phase
can meet≤1m, so phase work is safely pruned (without changing the8m negative
rule). Conversely compact upper≤1m proves both fixed directions. Other covered
pairs receive exact union-knot traversal. The fixed work limits are2,000,000
reserved cached knots (including reversed curves) and8,000,000 direction/union
endpoint evaluations. Source timestamps/poses come only from the exact pinned
adapter's owned immutable `_times`/`_poses` tuples; this is a reviewed source
coupling, not acceptance of arbitrary caller reference packets. Exceeding any
work or160s time bound **fails the entire audit**: no partial recall, silent
pair truncation or conversion of unprocessed pairs into unknown labels. Actual
cost and completion under these bounds remain unmeasured until a later lease.

Reference access is strictly postseal. `worker.py` writes and fsyncs an
all-query pre-category seal, then writes a reference-open intent before calling
the unchanged checksummed trajectory reader. The reader hashes the actual
provided reference while reading; its dev/inode/size/mtime/ctime identity is
checked afterward and after publication. Raw rows, query IDs and poses stay
external; only aggregate counts/hashes may enter Git. A partial reference read
or failed final guard cannot yield an accepted completion receipt.

This is a **provided-reference developmental proxy**, not independent physical
ground truth. The trajectory uses odometry/inertial sources, and clock/origin/
covariance errors are not guaranteed bounds. Near entire windows do not prove
identical routes, carry, floor correctness or magnetic uniqueness. Windows and
enrolled entries share observations and are correlated. Existing cohort/results
have already been inspected; no untouched heldout or population-FPR claim is
available. There is no online correction or policy change.

The authored controls exercise perfect moving revisits spanning>1m (ordered
positive, compact false), reversed direction, wrong claimed direction, union
interior-knot counterexamples, safe remote pruning, hard work-limit refusal,
positive/negative/indeterminate3D boxes, missing
coverage, exact all-query denominators, zero emissions, wrong selected catalog
entries, causal separation and100ms gaps. One imports the hash-checked ACTUAL v2
guard: ordered remote aliases still become sequence-confirmed, but the separate
reference proxy records them as negative rather than positive evidence. This is
a mechanics counterexample, not public positive qualification. Controls are
UNRUN and open source bodies only, never cached sensor/reference data.

The requested IPIN/TUMVI alternatives lack the same authority at this boundary:

- IPIN's existing scorer labels only endpoints within1s of sparse references;
  same-floor≤3m is compatible, not a complete7.5s window or unique-place label.
  Its offline `pair_audit.py` selects windows USING reference endpoints and
  explicitly cannot measure online retrieval recall. The saved native candidate
  evidence has no independently scored endpoint pairs. Full-window route/place
  correspondence and an independent causal cohort are missing.
- The inspected TUMVI replay source provides camera/IMU/pose contexts, but no
  declared magnetic feature-to-NCLT/IPIN clock/frame/catalog correspondence.
  Joining its poses to these magnetic queries would invent a cross-recording
  authority. No such join is implemented or proposed.

No new walk, survey, download, data learning or future enrollment is requested.
The existing NCLT full-catalog postseal proxy is the concrete next executable
falsifier. `plan.json` records exact historical input identities obtained from
source plans; they have NOT been freshly verified against cached bodies here.
Its input hashes must hold in the later resource-supervised execution.

`controls_owner.py` is the child-free authored-control owner:35s whole/34s
alarm, CPU1/128MiB virtual AS and own forecast, fresh joint growth reservation
explicitly supplied by root,0.5s shared15GiB/OOM0/tmp512MiB/workspace128MiB
watch,132MiB initial workspace admission,4MiB output/1MiB file caps, workspace
TMPDIR, exact22-test discovery/no skips, actual scoped child absence and source
pre/post guards. A matched receipt, actual outer tool exit0 and≤35s observed
whole wall are required. Its source has not run. The watcher is best effort;
AS is not an observed RSS reservation. No cached data/reference bodies open.

Prospective controls, **after a separate root lease**, from the root checkout
(replace the hash, explicit current concurrent reserve and fresh output UUID):

```sh
timeout --signal=TERM --kill-after=5 35 taskset -c 1 \
  /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B \
  /workspace/scratch/indoor-runtime/experiments/learned-revisit-positive-qualification-v1/controls_owner.py \
  --execute --plan-sha256 EXACT_PLAN_SHA --minor-reservation-mib ROOT_DECLARED_MIB \
  --output /workspace/scratch/learned-revisit-positive-qualification-v1-external/controls-FRESH-UUID
```

Prospective actual worker, **after controls and a separate exclusive root
lease plus existing owned resource supervisor**, with a fresh workspace output:

```sh
timeout --signal=TERM --kill-after=10 180 taskset -c 1 \
  /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B \
  /workspace/scratch/indoor-runtime/experiments/learned-revisit-positive-qualification-v1/worker.py \
  --execute --plan-sha256 EXACT_PLAN_SHA --output /workspace/scratch/learned-revisit-positive-qualification-v1-external/actual-FRESH-UUID
```

Worker160s/2GiB virtual AS; whole180s/owned cleanup+publication20s; CPU1;
3,200MiB incremental forecast inherited conservatively from the prior actual
full-reference join, not a measured smaller claim. The external supervisor must
watch every0.5s:15GiB conservative shared memory, zero OOM change, tmp512MiB,
workspace128MiB plus output admission8MiB, output8MiB/per-file1MiB, exact source
and input guards, actual exit0/terminal/receipt and absent owned groups. It must
include all concurrent forecast growth; no execution while guest/heavy lease is
exclusive. The worker itself has160s alarm, AS/file limits and no child launch.
No runtime authorization is encoded by `released:false` or by this command.

Original code is MIT. Public NCLT-derived evidence remains subject to ODbL1.0/
DbCL1.0; IPIN source data are CC BY4.0 (Joaquín Torres-Sospedra et al.). Source
code does not relicense data. No public/raw data is copied into this namespace.
