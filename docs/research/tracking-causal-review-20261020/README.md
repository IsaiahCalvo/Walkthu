# Causal browser tracking source review, 2026-10-20

Reviewed `d7409a4974395d8e522712c7c0c81e1b9b54a97a` on isolated branch
`review/tracking-causal-20261020`. Only this new documentation directory is
written. The frozen delivery/results worktrees are untouched. This is a bounded
source review, with selected source hashes in [source-evidence.json](source-evidence.json).
No image replay, estimator, build, large guard, old artifact reconstruction or
new owner walk ran. Historical results below are read from committed reports;
their external raw bodies were not independently revalidated here. The current
H10 browser result is pending and is not inferred from these sources.

## Findings and exact branches

1. **The live detector pool only shrinks within a cohort.**
   `apps/web/src/components/viewer/indoor-tracking/camera-observations.ts:2`
   imports `VisualFeatureTracker`, and line 111 constructs it. In
   `experiments/visual-features/tracker.js:97–114`, FAST runs only when
   `previous` is absent. Lines 128–135 filter existing points and replace the
   pool with survivors. No successful tracked read adds points. Therefore a
   cohort can remain frontend-valid at 8–23 features while being unable to
   initialize geometry, which needs 24 common IDs. This is a source-proven
   availability mechanism, not proof that it caused the pending H10 failure.

2. **Consistency loss destroys correspondence identity before geometry.**
   `tracker.js:134` clears `previous` if retained count is below eight or ratio
   below .5; lines 32–38 own that clear/failure behavior.
   `feature-observations.js:168–173` emits no observations and retires all active
   IDs on unknown/seeded. Lines 195–205 continue IDs only through exact surviving
   pixel correspondence; new tracks receive new monotonic IDs. Retired IDs
   cannot be recovered by retaining a pose or relabeling a seed.

3. **Current absence handling is already repaired at the runtime boundary.**
   `browser-gauge/runtime.mjs:114–130` always validates ingress but withholds
   post-seed nonobserved reads from numerical tracking. Lines 151–154 issue no
   current confirmation, pose or projection on that path. A later actual
   observed cohort still reaches PnP; `kernel/ordinal-monocular-streaming-tracking/tracker.mjs:108–118`
   matches only existing map IDs and loses on a genuine failed solve. Runtime
   lines 144–145 close that map and schedule a new map generation. Reapplying
   the old empty-input/sticky-loss fix would not restore actual feature support.

4. **Bootstrap inventory is separate from detector attrition.**
   `kernel/ordinal-monocular-streaming-bootstrap/bootstrap.mjs:49–62` retains
   an accepted-frame window of 64, selects the first/oldest anchor with at least
   24 current common IDs, and runs at most one unchanged solve per current read.
   A rejected oldest eligible pair prevents trying another eligible anchor on
   that same read. An old low-parallax, planar or rotation-explained cohort can
   consequently monopolize proposals until eviction. That is a possible policy
   limitation, not an observed H10 cause. Below 24 current/common IDs, changing
   anchor selection cannot help. The geometry correctly rejects rotation-only,
   dominant homography and insufficient parallax in
   `kernel/ordinal-monocular-vo-v2/initializer.mjs:124–151`.

5. **New pixel support does not immediately become old-map support.**
   In `kernel/ordinal-monocular-streaming-tracking/tracker.mjs:108–155`, PnP
   runs from the old map first. Only after success are absent landmarks pruned,
   earlier pending births checked, and new births prepared from the immediately
   preceding independently accepted PnP frame. The seed does not populate
   `previousAccepted` (lines 90–106); this starts only at line 155. Future-only
   additions therefore require independent later poses and adequate baseline
   before they can replace old landmarks. More frontend points alone cannot
   authorize those poses. PnP's unchanged minimum is 24 matches
   (`kernel/ordinal-monocular-tracking-v2/pnp.mjs:5,124`).

## Existing candidates and retained negatives

The future-only `ContinuousVisualFeatureTracker` already exists in
`experiments/visual-features/continuous-tracker.js:34–46`: it delegates to the
original tracker, leaves the current output intact, and tops up the next pool to
60 after a successful tracked read. New detections acquire identity only after
a later genuine flow through the unchanged adapter. Its seven authored controls
passed, as recorded in `docs/research/visual-feature-continuity.md`.

It is **not a demonstrated tracking repair**. The actual same-start public
comparison in `docs/research/ordinal-monocular-continuous-replay.md` retained
192 tracked, five seeded and four unknown reads in FIRST201; the first loss
remained read 158. At read 199, 58/60 passed forward flow but only 27/60 survived
all per-track checks, so the unchanged .5 ratio gate correctly withheld the
cohort. A real 38-landmark seed at 198 then produced zero successful PnP poses.
Do not promote the existing partial-tracker variant: changing cohort admission
would violate this task's no-relaxed-threshold constraint.

The opt-in windowed landmark-birth candidate in
`experiments/ordinal-monocular-windowed-map/README.md` retains eight accepted
PnP frames and passed sixteen authored controls, including an adjacent-baseline
starvation comparator. Its actual sealed 305-input replay still produced exactly
three poses at 172–174; eight pending births at 174 could not be checked because
old-map PnP failed at 175. It is mechanically useful but likewise not a
demonstrated real availability repair. It affects post-seed map replacement,
not the oldest-anchor bootstrap policy.

For the separate original public run, the committed exclusion audit in
`docs/research/public-frontend-absence-next/README.md` establishes one genuine
pose at 215, unknown/zero observations at 216, and seeded/zero at 217. It infers
`insufficient-consistent-tracks` and at most 25 survivors from 51 previous
points; those counts/reason were not directly logged. Fixed 50 ms source receipts
and different injectively encoded gray rasters exclude receipt-gap/repeated-
pixel explanations for that particular read. Forward/backward failure details,
blur, motion and physical cause remain unknown. That evidence must not be
substituted for the pending browser ledger.

## Exact next causal experiment: replay existing Worker inputs first

The H10 source already records the complete argument graph before each actual
Worker post. `docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs:74–88`
clones and losslessly encodes the complete arguments, including init/model,
frame sidecars, actual observations, processing identity and ordered controls.
Its codec preserves numeric values, object graph identity and null prototypes.
Lines 92–99 distinguish returned posts from throws and expose completeness,
sealing and failures. `harness-v10/scenario.cjs:45–51` writes each external
`*-actual-worker-inputs.json` and marks an active source at seal incomplete.
A post return is not proof of Worker delivery; join it to actual response rows.

**Yes, a complete posted-input prefix can drive the original runtime directly
without camera/frontend rerun.** Construct one fresh runtime per recorded Worker,
decode the complete argument array with the existing codec, and pass its first
argument unchanged to `accept` in recorded order. Preserve original init,
processing/model/context, source receipt points, callback ordinals, observations,
request IDs and all controls. Do not change frontend states, fill missing reads,
normalize source clocks or substitute synthetic feature cohorts. Replay is a
numerical causal diagnostic; it does not establish browser throughput or viewer
confirmation parity.

Before execution, independently seal source/ledger bodies, verify schema,
complete/sealed status, no ledger failures or pending/throw outcomes, init-first
ordering and one exact request/response join per claimed delivered transaction.
An interrupted file may support only an explicitly bounded prefix ending at the
last verified response; no missing cleanup tail, later input or second case is
inferred. Root reports the first current H10 attempt was interrupted by output-
accounting ENOENT during Turbopack cache deletion, with the second case unstarted.
This is an infrastructure interruption; its scientific outcome remains unknown.
The repaired rerun belongs to the existing delivery owner.
The delivery owner subsequently confirmed that attempt-a exported no ledger:
`inputLedgerFile` is absent, `inputLedger` is null and capture failed with Error.
Consequently no sealed posted-input prefix from that attempt is available for
replay. Do not reconstruct it. Wait for the repaired run's genuinely sealed
external ledger before freezing any diagnostic execution.

For ordinary frame/level/reset replay with no confirmations, `now` does not
change geometric decisions. Confirmation behavior additionally depends on
Worker monotonic time and parent receipt-age proof. Do not claim exact age or
confirmation parity from pre-post duration fields: replay those only if their
actual clock inputs are independently retained; otherwise classify confirmation
results as outside the comparison. The runtime's private geometry is replayed,
not injected. Existing response diagnostics distinguish ingress from numerical
delivery and actual PnP counter deltas.

The first diagnostic must reproduce the unmodified d740 runtime branch sequence
on the retained prefix, then inspect its bootstrap proposals by a source-only
observational wrapper: current support, selected anchor ordinal/common count,
unchanged solver reason, retained window and map generation. Require exact
unmodified runtime outcomes before using that observer. Keep raw arguments,
source clocks, feature IDs, coordinates and poses external; publish only counts,
branch classes, exact source/artifact hashes and comparison conclusions.

Only an actual repeated-oldest-anchor rejection with at least 24 common points
justifies a one-candidate anchor experiment. In that case, prospectively rotate
through eligible retained anchors with the same 64-frame inventory and at most
one unchanged solve/current. Preserve all geometric gates and choose no anchors
from reference poses or favorable outcome search. A rejected geometry result
never becomes accepted by policy. Compare against the same exact full input
prefix, including every waiting/lost/empty row. No inspected bootstrap copy
already implements this candidate; no improvement is claimed.

If instead valid cohorts fall below 24, record detector inventory attrition;
quota60 is an existing mechanical candidate with a retained negative real replay,
not a recommended general repair. If the first barrier is unknown consistency,
repeated pixels or receipt gaps, an anchor change cannot repair that input.
Retain no-current output. The immediately necessary work is branch diagnosis,
not integrating another theoretical replenishment or partial-flow policy.

Busy-dropped Worker callbacks also must not be equated with frontend receipt
gaps: `camera-observations.ts:76–77` runs tracker/adapter before controller delivery;
`controller.ts:104–111` can drop that later delivery while busy. Bootstrap counts
accepted numerical deliveries, while its source ordinals remain original.

After a justified candidate wins this same-input comparison, the existing exact
H10 scenes/window/viewer test is still required for delivered behavior. Require
current later independent PnP, unchanged empty/frozen/rollback and stale-fix
negatives, no retired-ID resurrection and all map generations in denominators.
A seed, source guard or authored top-up test alone is insufficient. No new replay
harness or numerical execution was added by this source review.
