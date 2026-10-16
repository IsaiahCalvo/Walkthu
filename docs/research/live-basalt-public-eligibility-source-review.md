# Live Basalt public eligibility source review

A concrete shared-adapter bug prevents a conditional candidate even if the first
121 room1 inputs would develop adequate visual geometry. The adapter incorrectly
requires at least five full states on every attempted optimization. Actual Basalt
uses five states only to begin optimization, then deliberately marginalizes to a
smaller rolling window. This is an adapter semantics error, not evidence that the
backend graph is permanently empty or a reason to lower any visual support gate.

This review reads root878023a source, its saved public failure aggregates and
already cached original implementation/configuration. No replay, test, compile,
source import, new data, image/IMU/pose/GT row read or customer document access
was performed. The parent subsequently authorized an isolated source correction
and focused authored checks; those are recorded separately when complete.

## Why the five-state test is wrong

The actual observed estimator at
`/workspace/scratch/basalt-incremental-support-external/port/sqrt_keypoint_vio.cpp`
loads `max_states = config.vio_max_states` at line169. Its exact compiled observer
exports `attempted = opt_started || frame_states.size() > 4` and current
`frame_states.size()` at lines1143–1149. The source then sets `opt_started=true`
and retains that state across later solves. `active_states` counts full
pose/velocity/bias states; marginalized pose-only keyframes live separately in
`frame_poses` and are not included in that number.

The provided config (SHA2563b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d)
is byte-identical to `/workspace/scratch/basalt-vio-wasm-external/cases-stage2/mono/config.json`.
Its serialized `value0` keys are:

| Actual config key | Value |
| --- | ---: |
| `config.vio_max_states` | 3 |
| `config.vio_max_kfs` | 7 |
| `config.vio_min_frames_after_kf` | 5 |
| `config.vio_new_kf_keypoints_thresh` | 0.7 |
| `config.vio_min_triangulation_dist` | 0.05 |
| `config.vio_max_iterations` | 7 |

Marginalization runs once `opt_started` is true and full-state count reaches3.
At the first five-state solve, `states_to_remove = 5 - 3 + 1 = 3`; the first3
full states are erased or converted to pose-only keyframes. Two full states
remain. The next camera adds one state, so the next actual attempted solve has
`active_states=3`, even though `attempted=true` and its full numerical event
protocol can be valid. Source lines686–723 and1036–1049 establish this without
reading output poses or running the solver. Thereafter the same rolling count
can repeat. The observer does not label this warmup.

Both the original shared source and its later55cc support-gate amendment still
contain `count(begin.active_states) < 5`, returning terminal
`solver-window-incomplete`. The three supported graph transitions cannot
accumulate before this rejection. Even stereo input would not repair that
misinterpretation. A source-authored fixture that always supplied5 active states
masked this mismatch; its prior50 passing cases do not prove compatibility with
the real marginalization schedule.

The narrow correction is to require a positive bounded safe-integer active-state
count only when the actual observer says optimization was attempted, while
retaining complete ordered finite linearizations, normal finish/convergence,
source ownership, consumption, revisions, fault/loss checks and all visual gates.
Startup must continue to require actual mature graph lineage; no caller may
infer initialization or observability merely from a state count. The regression
should exercise valid startup5 followed by marginalized3→3→3 with persistent
current source/graph support, and still reject zero/unknown count, incomplete
solver data, empty graph or any missing original visual gate.

## Related solver-event semantics confirmed in the same source

The bounded follow-up reads the actual optimizer loop, not raw output rows:

- The outer loop at1228 starts with `it=0`, `terminated=false`, `converged=false`
  and runs while `it <= vio_max_iterations && !terminated`. The inner LM loop
  retries damping without relinearizing. Accepted attempts increment `it`
  at1492; rejected attempts increment both `it` and `it_rejected` at1524–1525.
  Source line numbers refer to the exact observed CPP hash in the table.
- Thus maximum-iteration exhaustion can produce a complete `false/false`
  finish, including `it_rejected == it` if every attempt was rejected. It is
  nonconvergence, not malformed metadata. Startup should remain unknown and
  reset its qualifying streak; an already conditional source must still lose.
- Actual convergence sets both flags true after an accepted step. A converged
  finish with terminationfalse or no accepted attempt remains malformed.
- Linearization hooks occur at the start of each outer loop. Inner rejections
  can advance `it` more than once before the next relinearization, so valid
  labels can be0,2 rather than0,1,2. The actual collector requires first0 and
  strict increase; it does not require contiguous indices. Every attempt
  advances `it`, so the finish iteration counter must still exceed the last
  linearization label. That original guard remains.

The source correction therefore mirrors the actual boolean/counter/ordering
contract while preserving numeric validation and requiring normal convergence
for any candidate. It does not turn max-iteration exhaustion into tracking.
Authored regressions cover all-rejected and partly accepted exhausted startup,
post-candidate loss, sparse ordered relinearization, contradictory/nonboolean
flags, impossible rejected counts and duplicate indices. No estimator equations,
module bytes, calibration or support thresholds change.

## What the public failure does and does not show

The saved first attempt planned184 transactions over121 unique source indices,
but dispatched only3 nominal frames and completed2 transport transactions. All3
actual9224 emissions were finite and had complete observer packets. All3 were
`optimizer-warmup`, with no attempted optimization or pre/post LMDB association.
One emission met30current/30persistent/.05bbox support, establishing that those
frontend gates are not impossible at this256×256 prefix resolution. It does
not establish eight mature landmarks or sustained eligibility.

The third frame hit the unchanged1001ms transaction watchdog after its actual
Worker/iframe/kernel work had completed; later diagnostic persistence/completion
was not observed before the deadline. The cleanup/trace witness blocked the
remaining181 dispatches. Therefore118 remaining nominal source indices, all60
prefix pairs and all negative-control cases lack actual execution evidence in
that attempt. Zero mature associations across these first3 warmup frames cannot
be extrapolated to121 samples or called permanent graph failure. The active-state
bug is a separate source proof, not a diagnosis of the observed transport timeout.

## Camera, calibration, IMU and graph path

No additional guaranteed wiring mismatch was identified in this bounded read:

- The replay explicitly creates `mode:'mono'`, uses only cam0 CSV/images, retains
  only the first DS intrinsic/resolution and matching first camera-to-IMU
  extrinsic. It does not feed a stereo calibration while claiming two images.
- Exact q2 BOX averages source2×2 uint16 pixels then quantizes to gray8. Its
  focal lengths divide by2 and centers become `(c-0.5)/2`, matching the integer
  pixel-center BOX transform. DS xi/alpha and matching extrinsics remain.
- The known author export is already affine-corrected; existing public native
  source explicitly zeros the shipped affine IMU correction to avoid applying
  it twice. The new producer preserves that convention, not an uncalibrated
  phone assumption. Gyro CSV columns map to rad/s, acceleration columns to
  m/s² with gravity. Provided calibration has two512×512 DS cameras,200Hz
  IMU,9/12 affine parameter shapes and zero camera-time offset.
- The producer preserves exact int64 nanoseconds and sends current-target plus
  first strictly later IMU. The pipeline groups acceleration/gyro by the same
  source timestamp and feeds real IMU before the camera. Existing strict
  consumed watermark/gap checks remain. No host clock is recast as acquisition.
- Actual optical-flow frame identity is stable, while capture IDs distinguish
  images. The known mistaken per-image frameId smoke was already diagnosed
  separately; source context does not inherently reseed every public frame.
- The actual observer tests current measurement IDs against `lmdb`, before
  triangulation/optimization and after optimization/marginalization. It does
  not manufacture graph support from frontend counts or optimizer convergence.

Mono triangulation still needs sufficient estimated camera translation: original
`measure()` skips candidate pairs below the configured0.05m baseline and requires
finite positive inverse depth below3. With an empty first seeded frame it can
legitimately begin with an empty keyframe. New mono keyframe selection also
requires `frames_after_kf > 5`; before such a keyframe and sufficient baseline,
zero graph is expected. This is an algorithm condition, not a reason to relax it
or assume that the real room1 prefix contains adequate excitation. This review
does not read raw motion/GT rows to answer that remaining empirical question.
The original canonical tracker also has a fixed80-feature bound and no live
replenishment in this path; known low-resolution long-run availability is weak.
That risk remains after correcting the categorical adapter rejection.

## Next executable task

First fix/test the repeated-startup-count mistake and keep30current/30persistent/
.05coverage plus8mature-LMDB identities across3 supported transitions unchanged.
Then refresh the exact Worker source binding/native assets after root's frozen
application gate ends. On the separately authorized public method, remove only
the research diagnostic persistence dependency from completion while retaining
one bounded pending diagnostic and a durable drain before producer ACK/next
input. Preserve the original failed attempt and every product deadline.

Complete the same fixed121/60/1/2 experiment with source/clock/graph/optimizer
denominators intact. Report first graph formation, attempted-state-count sequence,
original-gate support, mature lineage and candidate counts independently. A
complete121 run may still legitimately abstain; no support/solver threshold,
calibration value, image selection or motion label should change to manufacture
a result. No physical accuracy or phone qualification follows from a candidate.

## Exact read inputs

| Source/result blob | SHA256 |
| --- | --- |
| `experiments/native-worker-vio/public-observer-check/results/public-first/report.md` | `a7892ee1380ba5dcc8bd6f8a856b9193b201a3b8e1b7a0c00dcb45db3b81f58e` |
| `experiments/native-worker-vio/public-observer-check/results/public-first/analysis.json` | `daba44787efafb290f19a4163e557d83a6944e12da900dda754440426f17d3c3` |
| `experiments/native-worker-vio/public-observer-check/results/public-first/browser.json` | `48873d10370282455e5aa25cc039c2b59f76c070c6540b1e3528408617868668` |
| `experiments/native-worker-vio/public-observer-check/plan.json` | `19b8ea026d3fabaee05e0842bc4d3b748922a88bca705890616962b5f5b0f877` |
| `experiments/native-worker-vio/public-observer-check/pipeline.mjs` | `63dd72d8477a4ea5dd0919724dac395c91478103ec80f4b59f52b836f3e55251` |
| `experiments/native-worker-vio/public-observer-check/producer.py` | `56a227280ac67818274db465886fd7d8f81d481e599dc05a8a70333d9307389b` |
| `experiments/native-worker-vio/public-observer-check/stream.cjs` | `f38923a2b23c9e9e2494d798c36ab8febb814e6441cf419ab929a28c317c3af4` |
| `experiments/native-worker-vio/public-observer-check/entry.mjs` | `7976282e2391d7fe2019e768aeed8b9985ff9fe104895043b4d2d1e137be6677` |
| `experiments/public-worker-vio/pipeline.mjs` | `3086ddde2d97491b88ef6ece296fb3f185acdf20bdb55c70bd31a3845c99c62b` |
| `experiments/basalt-incremental-support/integration.patch` | `43297f34a4ec21ba7a7f1412aaf413715e677eeed51347fec2cd55b899030769` |
| `experiments/basalt-support-observer/graph_observer.inc` | `7f40478213d9909dd2d473d56ebf503a03f81fd898ee119f251a24f3e7fc0494` |
| `experiments/visual-features/tracker.js` | `7b474021b23abf4991044565bea8ae9ff1625f807d35eba888a23186385e9be9` |
| `experiments/visual-features/feature-observations.js` | `90a3c603238e6496835249c4ffa92280e5c5813f5d92d85aad691b78f26a941b` |
| `/workspace/scratch/basalt-incremental-support-external/port/sqrt_keypoint_vio.cpp` | `584631d11fce636774536a60fde9a842118ecdfc55ad24a0afda27106ca51142` |
| `/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json` | `3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d` |
| `/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_ds_calib.json` | `6286c43a43b2cce8f4c3974765106a8da13c357b888d4a5c44f085616e96a04c` |
| `878023a:packages/shared/src/indoor/basalt-provider-state.ts` | `bdb5f4d2ead1c04cdceb4dc1d5e5bdeabdb49a28d411f7e66bb39d8fdd453f54` |
| `55ccbe0:packages/shared/src/indoor/basalt-provider-state.ts` | `bdb5f4d2ead1c04cdceb4dc1d5e5bdeabdb49a28d411f7e66bb39d8fdd453f54` |

Dataset archive/CSV identities are taken from the already frozen plan, not
re-read sensor contents: archive20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f;
cam0 CSV95420d52db3c4f392d7df8a4b562abb353b7b8db0d4f73fb76a3031330bd5ddb;
IMU CSV8cd471ca2c1425260534228fbe0f3e27bd6711199dfce7c971447cdf184569e2.

## Completed isolated correction and checks

The review source correction is now implemented in commits0982862 and53b5e9e:
positive current state count with actual attempted solves, strict first0/
increasing linearization indices (gaps allowed), real boolean finish flags and
counters, and complete nonconvergence routed to startupwaiting/post-candidate
loss. All original30/30/.05 and8mature-ID/3supported-transition gates, numerical
validation, source ownership, exact clocks and unknown physical fields remain.
The actual final leaf SHA256 is
`5a1daf097593b33ebff05ebf0ad1450a58b190ad7ee96a5ee1c8231adca07d55`.

The final65 authored tests, full shared types and public-barrel-plus-leaf ES2017
types all pass. Test stage2.788843s, shared types13.822409s, public types8.927502s;
execution25.567935s, cleanup0.261022s, whole25.985317s within110+10/120s. All63
source/config inputs and4 tools match before/after; original and final owned
process sets are empty. Root quiet PDF and Physical UI checks could overlap by
explicit authorization, so no isolated runtime-speed inference is made.

Final receipt SHA256:
`004ad9878504892de5c8d9a125c4645f82e6a26f13ed152604d87214b25fb3eb`.
Final aggregate SHA256:
`1acdbda536ba5c3befce57b4fed6cbd914b6d357bfa6d7b55dcfc91e5c5f9192`.
The earlier55-case rolling-window-only pass is retained separately (48.380390s,
receiptf3d4f881adf021d1fc29dfba548f1e46e931ed1fc585efe00eb5f4a1392c9962).
Its source precedes the complete solver-semantics refinement; that pass is not
borrowed as proof of the final source. No actual test failure occurred in this
isolated correction lane.

Small exact receipts/freezes/runners/stdout/aggregates are committed under
`packages/shared/src/indoor/basalt-provider-state-results/solver-final65` and
`rolling-window-first55`. Full Vitest JSON remains external and hash-pinned;
logs contain authored test names/static compiler output, not sensor rows. No
new source replay, estimator execution, phone walk, hardware/physical calibration
or121-sample candidate availability is claimed. JS runtime owner has the final
source hash and explicit CPU release to refresh assets and execute the separately
authorized unchanged public method.
