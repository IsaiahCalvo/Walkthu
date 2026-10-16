# Indoor tracking foundation: integrated evidence

October 15, 2026. Six delegated lanes delivered reviewable code/research and
were integrated on `feature/indoor-foundation`. This is an experimental
foundation; reliable building-wide x/y positioning is still unresolved.

## What can run without another owner walk

- [Device API boundary](device-api-contract.md): capability, permission, clock,
  unit, frame and correlated-stream contracts across Apple, Android, Windows
  and browser families. Runtime hardware qualification remains necessary.
- [Real-data cloud replay](indoor-replay-results.md): both approximately
  29-minute public Android recordings, plus the existing private iPhone input.
  Future reference labels stay outside the estimator.
- [Actual open-source execution](runnable-indoor-engines.md): pinned MIT
  x-io Fusion and IndoorFusionNav components, not just repository descriptions.
  Existing iPhone orientation replay uses causal past-only joins.
- [Fusion failure experiments](fusion-experiments.md): 500 synthetic runs and
  explicit counterexamples for carry direction, false matches, radio outliers,
  missing data and pressure recalibration.
- [Vendor/public methods](indoor-vendor-techniques.md): online natural
  landmarks, magnetic mapping, floor transitions and opportunistic ranging,
  with prerequisites separated from marketing claims.
- [Page-link prototype](page-link-interaction.md): four edge controls, searchable
  thumbnail picker, reciprocal neighbors, replacement/unlink review, loops,
  unknown-floor states and revision binding. Synthetic fixtures; no production
  persistence or schema/viewer changes.

## Integrated validation

The aggregate script's final core/UI run passed **96 checks**: 21 device
contract, 15 replay, 39 fusion, 3 causal orientation-join and 18 page-link
model/UI/real-sheet-adapter tests. Synthetic replay and 100-seed/five-variant
fusion execution also passed. Scoped page-link lint passed in its lane.

Independent integration execution also passed the actual public scoring03
replay, pinned upstream C/Python probes and private iPhone orientation replay.
A separate complete scoring04 run passed. These runs execute the mechanisms;
passing does not mean the estimator achieves the desired product accuracy.

Desktop/mobile Chromium checks exercised loop creation, reciprocal navigation,
replacement cancellation, known/unknown floors, unlink, Escape and opener
focus restoration. There were no page/console errors or horizontal overflow.
No physical phone, native Android/iPad/Surface or background/locked-phone
qualification was performed in this iteration.

Repository `npm run typecheck` passed for shared, web and mobile after
integration. Required `npm run verify` was attempted: all 82 shared tests
passed, then unchanged web PostgreSQL suites failed in
`walkthrough-authorization-postgres.test.ts` (transaction/cutover tests) and
`pdf-first-page-preview-postgres.test.ts` (exact storage-object finalization).
The full run was stopped after those baseline failures. Its later build and
bundle gates therefore did not run; full verification is not claimed.

## Results that constrain the next implementation

Both real long recordings match 49/50 sparse later floor labels with the same
assumed 3.5 m storey height. **All later x/y positions remain unknown.** The
recordings share a competition environment, and pressure drift breaks this
baseline. No 98% positioning claim follows from that floor-label result.

Actual upstream PDR treats phone yaw as travel direction; actual upstream EKF
can accept a terrible fix. More synthetic cues improve one metric while
worsening another. The private iPhone orientation variants disagree without
an independent reference. Keep these failures visible instead of promoting
every detected signal into a reliable position measurement.

Independent review found and fixed SI conversion overflow and stale pressure
being rebound to a newly confirmed floor. Regression checks cover both.
Physical floor, edited sheet and equipment nodes remain separate.

## Continue from here

The subsequent bounded run delivered a causal magnetic candidate detector,
optional Wi-Fi gate, native/receipt clock comparisons, sparse-label feature
audit and causal PCA axis candidate. Its integrated offline gate passed 165
checks, including 87 new magnetic/carry checks; all public replay suites passed.
The original 18 page-link checks/browser QA above were not rerun because no
application files changed. See [the follow-up results](magnetic-revisit-replay.md)
for the actual failures and unscorable online pairs. Native-time handling fixes
receipt quantization; it does not establish improved positioning accuracy.

The next run [audited the actual logger and connected real attitude/gravity
inputs](ipin-axis-replay-results.md) under an explicit conditional source model.
Strict physical qualification stays unavailable. The unchanged PCA gates return
axes at only 0.120%/0.203% of observed-sample queries in the two recordings, too
sparse for a main heading provider; signed walking heading remains unknown.
An independent [fresh first-fix replay](entrance-start-ablation.md) removes all
preparation readings/history and radio. Provisional matches still lack enough
reference evidence to score correctness. The integrated core gate now passes
**198 checks**. Neither follow-up changes application files or reruns browser QA.

The [fixed frequency-selective comparison](frequency-axis-comparison.md) now
returns antipodal axes at 37.224%/35.440% of the same real-data queries, with
exact reproduction of the sparse PCA baselines and **226 focused checks**
passing. Neither method is simultaneously available at any query. The selected
frequency median sits at the 1 Hz lower grid boundary; hand shaking and a DC
step can pass the gates. This increases conditional output availability without
establishing walking activity, signed heading or position. Constants were not
retuned after the comparison; no app/browser/physical verification is added.

The subsequent [page-link focus integration](page-link-focus-integration.md)
adds a reusable real-SheetEntry viewer leaf and optional after-Pin toolbar slot,
with the owner's revised small controls, animated fit, thumbnail picker and
Survey-style temporary scrollbar. **53 focused UI/model/toolbar checks**, scoped
lint, web typecheck and desktop/mobile-width Chromium interactions pass.
Selected-state screenshots and hashes are committed. Activation remains in the
development route with synthetic session state; the production PDF focus host
and authenticated persistence are still open. Required full verification was
attempted: 82 shared tests passed, then five unchanged PostgreSQL authorization
tests failed; the process was stopped and downstream gates did not finish.
No new replay or positioning accuracy result is claimed for this UI-only slice.

The [frozen axis-control matrix](axis-false-activity-controls.md) now runs 420
authored noise/alias/handling trials and reproduces byte-for-byte across two
invocations. **237 focused checks and all 12 aggregate gates pass**. The fixed
frequency method also emits axes on colored noise, stationary handling and
ideal-sampling aliases; this reinforces unknown activity/direction rather than
establishing a physical false-positive rate. Candidates were not retuned. The
[new HAPT primary-source audit](dense-motion-source-audit.md) identifies free
CC BY 4.0 dense activity intervals for an independent causal eligibility replay,
with waist-mounting, nominal clocks and absent attitude/pose explicitly limited.
No app, original recording or private trace was changed/read by this follow-up.

Use [the durable continuation instructions](../agents/indoor-continuation.md)
and `python scripts/run-indoor-checks.py --web` after dependency setup. Next
work is bounded HAPT acquisition/contract verification and a predeclared causal
activity-eligibility replay, speed/reversal revisit comparisons
in fresh first-fix mode, and production
page-link integration through an owned adapter. Owner phone testing adds
evidence later; it does not block those tasks. The owner requested Goal-driven
work; the hourly indoor automation is now paused. See the
[Goal prompt and actual tool limits](../agents/indoor-goal.md). No Goal creation
or continuous-runtime guarantee is claimed.
