# Future-only visual feature continuity

`ContinuousVisualFeatureTracker` is an opt-in, production-compatible subclass
inside the already imported `experiments/visual-features` Metro root. Its only
runtime imports are the existing canonical tracker and pinned JSfeat bundle.
Constructing the canonical class, app defaults, lab and QR remain unchanged.
The declaration `visual-feature-continuous-quota60-v1` identifies software
processing separately from source coordinates, native capture identity, clocks,
camera calibration and physical position. It is not an acquisition attestation.

The local FAST helper is an exact copy of the existing MIT
`jsfeat-replenishment/tracker.mjs` function with only `export` removed. The
source control verifies the actual function text. Existing MIT and vendored
JSfeat/OpenCV notices apply. FAST20, border12, spacing8, maximum80 initial
points, LK parameters, 1px forward/backward gate, minimum8 tracks and .5
retention remain unchanged. Initial seeding is unchanged. After inherited
`accept` succeeds with `tracked`, deterministic detections fill only the future
pool to60. Every current output object, track coordinate, error and inherited
quality field is returned unchanged. There is no same-frame ID for a new
detection: only a later actual validated flow reaches the unchanged
`FeatureObservationAdapter`, which continues matching IDs or mints new ones.
Existing pools above60 are neither truncated nor reordered.

The60 target reuses the previously authored quota derived from30 current
support/.5 retention. It limits denominator dilution, but cannot preserve every
occlusion, establish a mature geometric map or repair an already unknown read.
In particular, it does **not** revive the original public905 read199 or provide
an explanation for that read's loss. Real causal comparison and the independent
failure diagnostic remain necessary. Do not reinterpret a newly reseeded pool
as continuity of old IDs or walking heading.

## Actual authored validation

Source commit `ea7178cd`; frozen plan SHA256
`4900518d718f2630073c836b9921afd9f38fade491484d3fa85c968f37c17ba5`.
The Node binary and imported sources are pinned in
`continuous-tracker-plan.json`. Actual command used Node
`--max-old-space-size=96 --test experiments/visual-features/continuous-tracker.test.js`
through the committed Python supervisor, CPU3,35s work/45s whole allowance,
256KiB output,6GiB other-work reservation, strict15GiB shared ceiling,
512MiB temporary and128MiB workspace floors. External Bash `time -p` reported
**2.47s** at .01s display precision; tool exited0. All **7 controls passed**:

- Unchanged initial seeding and first tracked output versus canonical code.
- Actual FAST/LK31 carried points survive authored new-region occlusion under60,
  while the existing naive80 variant fails the unchanged retention gate.
- Future additions receive new monotonic IDs only after subsequent real flow;
  carried points retain exact coordinates and IDs.
- Frozen, blank, clock rollback and gap retain unknown/clear semantics.
- Exact licensed helper copy and local import boundary.
-20 authored reads match the existing quota60 implementation byte-for-byte.
- Authored rotation yields pixel evidence only; explicit reset retires old IDs
  and never resurrects them after reseeding.

Source pre/post checks held. OOM/oom_kill/oom_group_kill counters all stayed0.
Known Node and test PID epochs and process group were absent at completion;
postcheck also confirms the Python supervisor epoch absent. Original outer
Bash PID/start identity was not captured and remains **unknown**. This run's
RSS watch covers the Node process group, peak240,631,808B, with maximum sampled
gap.105412s; historical supervisor RSS was not included, so whole-job peak and
combined own-RSS enforcement are **unknown**. Do not claim continuous capture
or a whole-job memory ceiling from these samples. Raw TAP, receipt and explicit
postcheck are retained under `continuous-tracker-actual-v1-*`.

No public camera images/real traces were decoded, no bootstrap/PnP estimator
was run, no phone timing/accuracy was measured and no app/type/build gate ran
in this lane. The focused result establishes the mechanical authored behavior,
not sustained real-world tracking or product delivery.

## Next executable task

After source audit, independently declare this processing identity in the
existing public replay producer and compare a frozen same-start causal prefix
against canonical code. Preserve every original source-clock/frame and prior
failure. Report first divergence, actual retained ratio, additions, qualified
old/new IDs, geometry/pose availability and empty/frozen false-positive results.
If this later qualifies, a separately owned explicit app opt-in can construct
this class in place of the canonical class without changing Metro roots; keep
defaults and the stable lab/QR untouched until current product checks pass.
