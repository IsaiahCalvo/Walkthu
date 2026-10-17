# Opt-in mobile camera-gauge consumer

Current qualified consumer source: `4d4ae04b`. The identical 49 controls pass
after the owner-reader fix; earlier failures and their evidence remain below.

`apps/mobile/src/indoor/live-gauge/consumer.mjs` consumes the actual existing
camera pipeline's construction-time `localFeatureSource`. The capture owner
must call `attachPipeline(pipeline)` before starting that exact pipeline, and
route its one-argument `onLocalFeatures(read)` callback to the same consumer.
`attachPipeline` and feature callbacks return `undefined`; they do not return
teardown functions or asynchronous work. The capture component separately owns
both lifecycles and closes the consumer before stopping/replacing the pipeline.

Construction is inert. `enabled:false` never reads the producer or current owner.
An enabled consumer requires the exact six-field app owner object and a current
owner reader, a separately declared 160×120 camera model, and the producer's
explicit processing-source declaration. Missing declarations/models fail closed
as unavailable. No calibration, camera readiness, native frame, acquisition
clock, physical up, metric scale, floor or walking heading is inferred.

There is exactly one `createOwnedLivePlanSession` underneath the consumer. That
session owns the existing causal frame port, streaming bootstrap, fixed-map PnP,
third-view checks and optional three-fix registration. The consumer neither
accepts caller poses nor creates a second map. Every delivered read invalidates
the preceding confirmation opportunity before any caller descriptors are read.
Owner/producer identity is checked before and after caller boundaries. Changed
owners, reentrant actions, malformed streams, lost tracking, asynchronous UI
sinks and explicit close withdraw current outputs and prevent revival.

Only a current internally computed PnP event on an explicitly chosen physical
level can offer `canConfirmCurrent`. The opaque confirmation object remains
private to the consumer. `confirmHere({fixEventId,page})` can consume that current
opportunity once. An initial “I am here” before a pose cannot silently attach to
a later seed. Level changes and registration reset clear the opportunity.
Three eligible current confirmations on the same asset revision/page can produce
a conditional mapping of future gauge poses to that page; page browsing and
page adjacency are not input to the physical state. Snapshots contain no camera
pose, confirmation ticket, source packet or projected point.

The published camera result is an arbitrary unit-baseline gauge. It is separate
from the existing metric/native protocol; it must not populate metric position,
physical floor or walking-direction fields. Real phone camera/model calibration,
continuous availability, image latency, carry heading and hardware accuracy
remain unqualified. The existing public-image negative results still apply.

## Durable evidence archive

Exact original plans, runners, summaries, authored Node output, source-pin
manifest and labelled actual-tool metadata for all four executions are now
[archived in Git](indoor-live-gauge-evidence/README.md). Historical `/tmp` paths
below preserve the original execution identities; their bytes no longer depend
on that runtime surviving. No tests or measurements were rerun for archival.

## First attempt: preserved failed authored control

The first bounded Node check covers 19 consumer lifecycle/adversarial controls,
19 unchanged live-frame owner controls and 10 unchanged root composition
controls. The authored scene is synthetic and executes the actual numerical
bootstrap/PnP/session code with the actual producer construction-scope object;
there is no GPU, native camera, recorded customer data or phone run in this
check. Inputs are frozen in external plan
`/tmp/indoor-live-gauge-evidence/plan.json`, SHA-256
`46b1c1d1b75002355ae3535ba2b185a2d22bf47cc538c5fd85d5a7f37e4c504e`.
The plan pins 30 source/runtime/declaration/package files, including the actual
Node executable. The first actual attempt FAILED: Node v24.19.0 ran all 48 tests, with 47 passing
and one failing, tool exit 1; full Bash `time -p` was 5.43 seconds and the bounded
observer measured 5.367365535 seconds. The new consumer three-fix test incorrectly
mapped equal percentage slopes onto a 1000×800 page, which authors an anisotropic
triangle. The unchanged similarity registration correctly refused it. All 19
root live controls, all 10 composition controls and the other 18 consumer
controls passed. The original failed source, plan, Node output and summary remain
preserved; no application success is claimed.

Source pre/post hashes held. The observer sampled a peak owned group RSS of
88,346,624 bytes and shared usage of 611,512,320 bytes, with all three OOM counter
deltas zero. The owned process group was absent after completion; four observed
PID/start epochs were recorded. Sampling is best effort, not a claim of continuous
resource coverage. Summary SHA-256:
`24f1d12690698d8c87f1550cb8cdc7f1f63b2bbefe052b6730ee8fde70beebbd`;
Node output SHA-256:
`84e16e6a9fdeb64af10a20130425e392156624f9d512a7b32797b034e5be79bd`.
Observer source SHA-256:
`47772ca95be649239f2438d6be528d959aa7da9566b54cb75c9a86d5c6107c45`.
No successful app mount or full mobile check is claimed.

The separate capture-component integration must preserve its existing camera,
recording, permission, teardown and opt-in behavior. No App default, stable Expo
QR, dedicated phone lab, native metric protocol or production deployment changes
are included here. Full mobile types and the repository gate are still required
after capture integration.

## First-attempt input identities

Baseline source commit: `ba12f2fadcabbb644d38a45871e3e94d1c10ca10`.
The untracked consumer source is captured by its exact hashes below and by the
commit containing this evidence. Runtime closure inputs were pinned before
execution. No recorded real-world images or coordinates were consumed.

| Input | Bytes | SHA-256 |
| --- | ---: | --- |
| `/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node` | 125989464 | `bc17c508ffeed0ec622934f9b7fa72f8e78da65350e63c3eceb56fa688aa5e12` |
| `apps/mobile/package.json` | 1534 | `b311a8d16a78f17d6778cf5d31cf79b55321305bd55aebd5f15f0dd26b974c72` |
| `apps/mobile/src/indoor/live-gauge/consumer.d.mts` | 3617 | `622397c0e0b23770c8a7ca7b4d067b27c7a6efe0d5197bada895813d335a360a` |
| `apps/mobile/src/indoor/live-gauge/consumer.mjs` | 9919 | `fcebbffb872993815c6a15671f7e37a18b50b7c4a4d74d7c8dbcc8e7556eb7e3` |
| `apps/mobile/src/indoor/live-gauge/consumer.test.mjs` | 14021 | `750e38dfdcac7c378c5032b9e3a3875c72e7ae05d041b2fe20153d0dd8bfdac3` |
| `experiments/iphone-motion-check/camera-observations/local-feature-port.js` | 6018 | `d0e80f246b3b9c84c64ddf708fffc3c5b71be61c827af8d2317bd4f50dc9e15b` |
| `experiments/iphone-motion-check/camera-observations/pipeline.js` | 12837 | `fef14291f52638983495f77e30849b7bbc9ede545f4c9a5074d9c1a3b88bb32d` |
| `experiments/ordinal-monocular-live-session/feature-port.mjs` | 6027 | `3e14540ea7489ea908aea57b7c079cad63ff4f4fc6dc53a038b1fa193cd13b62` |
| `experiments/ordinal-monocular-live-session/session.mjs` | 4606 | `727e4fcabc0faca61cad97ac701ed59d73bbb93fe9407d6bbfa01d4578144353` |
| `experiments/ordinal-monocular-live-session/session.test.mjs` | 13778 | `08bf3287bad54bd873e9ce4a64d31b00c749c1bcf316bd8158eba2937dbcb807` |
| `experiments/ordinal-monocular-map-extension/candidates.mjs` | 6092 | `a3b4cc0e42e9053d9386ae0fa725137308674594c1322c70f38ee4c1437a357b` |
| `experiments/ordinal-monocular-map-third-view/third-view.mjs` | 10291 | `df9658952e6211ec70cebd1d23da2de3cd35d2a75c6a984f4e2c50dcf3d28017` |
| `experiments/ordinal-monocular-plan-session/live-session.mjs` | 5548 | `6e3ddc3971af8b2a0f1dd326e8edb59e18b106295d20a12ea92bb2e4e7877174` |
| `experiments/ordinal-monocular-plan-session/live-session.test.mjs` | 7767 | `00a08e42f63db35ab4fa3f1f6e6e2fa4d6872e162c8ffe58f730daf665a24cad` |
| `experiments/ordinal-monocular-plan-session/session.mjs` | 7977 | `dc0db05678218e6d25cbd6e5b5202e62c4dfe52c0157a4b31fee6eb97bd61466` |
| `experiments/ordinal-monocular-streaming-bootstrap/bootstrap.mjs` | 5829 | `67bbd6a02c210b7e0125bb9f5a5e44b13af79597715843de4bbcae69766a7618` |
| `experiments/ordinal-monocular-streaming-bootstrap/frame-owner.mjs` | 8789 | `6281108e0a6b8026b6607e0abbc17d45627be3b543f002b6094ad6bfa2f82a41` |
| `experiments/ordinal-monocular-streaming-tracking/tracker.mjs` | 11800 | `fb022d16f73b5337f3f576a4776635819b10a5187a491391a76cb4f7038bf72d` |
| `experiments/ordinal-monocular-tracking-v2/covariance-rank.mjs` | 2225 | `6c2b0e9a1282b9fd37ec2613c05c8fca7375a490f71d32b3c268c2d94f756835` |
| `experiments/ordinal-monocular-tracking-v2/linalg12.mjs` | 1685 | `fc3c55f611b642971c43e5128dcf97b1a09184f167de2a98de93fc91d37563b3` |
| `experiments/ordinal-monocular-tracking-v2/pnp.mjs` | 11194 | `91dd3d59ccf5c38b8747d5638630cc72d26ac3e0b6416c767c3d8bd604492b53` |
| `experiments/ordinal-monocular-vo/contract.mjs` | 7859 | `c7d0f2b4e227eb17d4684c9682af341e1ed61bfc3b7580cfc0353ad514d57b4f` |
| `experiments/ordinal-monocular-vo/fixtures.mjs` | 2507 | `d165f37e2f53fe20c33deb226805a232cf2d88bb10707b8199a3de549a93e764` |
| `experiments/ordinal-monocular-vo/linalg.mjs` | 4216 | `ff577d8d9d2bca85ea14d0d89cb3e3881a4bb39a102eae65fd26580275b9d563` |
| `experiments/ordinal-monocular-vo/vendor/jsfeat-linalg.cjs` | 43665 | `22d6371fa2a719ab305ecbbe6c5225f147fcf0b0027c7a928fb15fffc1340ee7` |
| `experiments/ordinal-monocular-vo-v2/initializer.mjs` | 14812 | `32cb611c6b2431f34f03e394dee39b4b4b1ee6658fb66aed1e39a65c4cf9458d` |
| `experiments/ordinal-monocular-vo-v2/linalg.mjs` | 4961 | `24bb449548f2c889f07566e035a135ab07e9ce44eb98a2dcb3fc8e7524997b36` |
| `experiments/ordinal-streaming-lineage/lineage.mjs` | 5036 | `d1bea709a980cb057efacb401ac9966cfa393a089c91cec8c45eb5c1765753cf` |
| `experiments/ordinal-three-fix-plan-registration/registration.mjs` | 11367 | `847e869f1ec827f65dc6f0f43534653722e2516bead262df92e9dba25a02c6a2` |
| `package.json` | 1942 | `d2e6425cc94e3a5d9216a6ad7f9456c4d47b50622b0165347939399c83faa48a` |

## Authored triangle correction

The new consumer test now converts a constant 100-pixels-per-authored-world-unit
scale separately through `page.width` and `page.height`. It preserves the actual
1000×800 page, three-fix/future-projection assertions and numerical thresholds.
The previous equal percentage slopes, failed source and artifacts remain in the
preceding commit. Production consumer and all 29 existing root controls are
unchanged. A fresh bounded test was executed with the corrected fixture, as recorded below.

## Corrected actual result: 48 controls pass

At source `bc1c11a3`, the same 48 controls ACTUALLY passed: 19 mobile consumer
controls plus the unchanged 19 live-owner and 10 composition controls. Tool exit
was 0 (session 61753, terminal output c91472); Node v24.19.0 TAP reported 48 tests,
48 passes, zero failures/skips/cancellations. Full Bash `time -p` invocation to
exit was 5.75 seconds (0.01-second display precision); the observer interval was
5.683996282 seconds. This is authored synthetic geometry and app lifecycle
qualification, not phone/GPU performance or calibration qualification.

The test now validates the complete real consumer path: exact construction
source, sequential feature reads, internally estimated current poses, three
current fix confirmations and a subsequent projected point on the authored
rectangular page. The initial tap, reset, physical-level change, lost stream,
replacement owner, descriptor-time owner replacement, reentrant callback and
throwing/asynchronous UI controls preserve unknown/withdrawn states. No external
seed, pose, automatic floor, metric scale or walking-heading authority is added.

The corrected attempt used an explicit TAP reporter so the exact-count output
parser matches the actual Node version. The first original pretty-reporter
attempt/output is preserved. Source hashes held before and after the run. The
owned process group 3085 was absent at completion. Four observed PID/start epochs
were recorded; individual post-run epoch checks were not part of the observer.
A later explicit lookup (tool 90cd86) found all four PIDs absent. No outer
Bash/observer PID identity was captured, and no broader process-absence claim
is made. Peak sampled owned group RSS was 91,525,120 bytes;
peak sampled shared cgroup usage was 970,276,864 bytes. All three OOM counters
were unchanged. The 50-ms observer is best effort and does not prove continuous
resource coverage. Admission retained the stated 256-MiB owned allowance,
6-GiB concurrent reserve and 15-GiB shared ceiling, CPU 3, 35-second work bound,
40-second outer timeout and 1-MiB output cap. No threshold or bound was reduced.

Exact command:

```sh
time -p timeout 40s python -B /tmp/indoor-live-gauge-evidence/corrected/run.py
```

| Artifact | SHA-256 |
| --- | --- |
| `/tmp/indoor-live-gauge-evidence/corrected/plan.json` | `cd67a93de1f2baba141253d45c960a522534a87f2e7007bc1c2879ddb583a356` |
| `/tmp/indoor-live-gauge-evidence/corrected/run.py` | `43c95a2310281aae856306cabda6b880159fa14bdc3450abb2612ce77665d029` |
| `/tmp/indoor-live-gauge-evidence/corrected/summary.json` | `24698c517ba64178c17b458c39b79fa762d0bf890d1466132e79a8402af12077` |
| `/tmp/indoor-live-gauge-evidence/corrected/node-output.txt` | `2e91e1037ac3792743f425add6b5c742721984c9aeff01410039a8a3efbea726` |

Corrected input identities differ from the first-attempt table only in the
consumer test and plan baseline head:

| Input | Bytes | SHA-256 |
| --- | ---: | --- |
| `apps/mobile/src/indoor/live-gauge/consumer.test.mjs` | 14127 | `acf241469a61b367e43be934455e87b505e616729c73d1c9766520cf666fff21` |

Next executable task: integrate this consumer into the actual opt-in mobile
capture component, close it before pipeline teardown/replacement, then run the
combined producer/capture/consumer controls, full mobile types and the current
repository verification gate. This consumer commit alone does not deliver the
product goal and does not change the App default, Expo QR or phone lab.

## Evidence boundary for package resolution

The 30-file pre/post manifest includes root and mobile package metadata but
omitted the nearest `experiments/iphone-motion-check/package.json` for the
CommonJS pipeline import. That file was present in the isolated worktree and
unchanged from baseline `ba12f2fa`, verified after the run against its Git blob:
1241 bytes, SHA-256 `41e090966a04137877d8585f8dfca1ce489062669dcaa0466e7baf2709b88032`.
Its content was not independently hashed before the run. Do not describe the
30-file guard as a complete package-resolution freeze. Include this package
file in the next combined producer/capture/consumer qualification. This limit
does not change the observed 48 test outcomes or confer app/runtime qualification.

## Owner-reader source audit: genuine 48/49 RED

Root source review identified an additional callback after the final owner copy:
`held()` copied the final owner and then invoked `getCurrentOwner()` once more
for identity alone. That trailing callback could mutate fields on the same owner
pointer, allowing a current event to publish before the post-publication guard
withdrew it. A new behavioral control mutates the owner during this lookup and
asserts that no non-withdrawn publication observes the changed owner. Legitimate
publications before mutation remain allowed; the control does not require a
particular post-fix number of lookups or prohibit valid prior status.

The unchanged consumer with this added control ACTUALLY failed: 49 tests ran,
48 passed and precisely the new owner-reader control failed, with no skips or
cancellations. Tool exit 1 (session 2714, terminal output 182280); full Bash
`time -p` was 10.21 seconds and observer elapsed 10.108774497 seconds. The failure
recorded a non-withdrawn event whose owner had already changed. Previous 48-pass
source and artifacts remain preserved and are not current-source qualification.

All 31 source/runtime/package pins held before and after execution, including the
nearest pipeline package omitted by the older 30-file manifest. The owned group
4218 and all four recorded PID/start epochs were absent at the observer's final
check. Peak sampled group RSS was 89,722,880 bytes; peak shared usage was
1,053,831,168 bytes; all three OOM deltas were zero. Bounds and source of the
best-effort observer remain as stated above; there is no global atomic-security
claim for arbitrary caller-controlled Proxy callbacks.

| RED artifact | SHA-256 |
| --- | --- |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-red/plan.json` | `13001b613b759a3190bc2e76dd1fc15c57af82aded90091fbb2884e42bc58791` |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-red/run.py` | `19b6606bde575b94ed8af22d2e2256e2e18ac8b5fc8082a6e469e1f01c0c1506` |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-red/summary.json` | `62023a94afced384a6582cf8d61c0f03f8ad15a61f39a59b16d83f2a2cc0b84d` |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-red/node-output.txt` | `0436843b37548ab86cde7e3c5d3f921ee120902f895ad2d612e61dd153c5a4b7` |

New control input SHA-256: `fc7ee230aa51e6938d1748e46cecde99a6c63feb5dcf2ad5b545c76987bd62a6`.
The production fix must finish with the last owner lookup followed by its data
copy/validation, with no additional owner-reader callback afterward. The external
pointer recheck after pipeline descriptor inspection must remain. A fresh exact
freeze and the identical 49 controls are required before qualification.

## Final owner-reader fix: identical 49 controls pass

Production commit `4d4ae04b` removes only the unvalidated trailing owner-reader
callback. The post-pipeline inspection lookup remains, followed by the exact
owner identity and copied-field validation. There is no callback after that final
copy in `held()`. The new test and every earlier assertion remain byte-identical
to the 48-pass/1-fail RED attempt. This addresses the demonstrated app owner-reader
mutation; it does not claim atomic security against every arbitrary Proxy or
concurrent caller behavior.

All 49 controls ACTUALLY passed (20 consumer + 19 live owner + 10 composition):
Node v24.19.0 TAP reported 49 passes, zero failures/skips/cancellations. Tool exit
was 0 (session 95188, terminal output ca0402), full Bash `time -p` was 16.36 seconds
and observer elapsed 16.253098032 seconds. CPU contention is included in the
observed time; this is not a phone latency benchmark.

All 31 source/runtime/package identities held before and after the run. The
owned process group 4532 and all four recorded PID/start epochs were absent at
the observer's final check. Peak sampled owned group RSS was 92,000,256 bytes;
peak sampled shared usage was 1,923,670,016 bytes; all three OOM deltas were zero.
The same CPU 3, 35-second work/40-second outer timeout, 256-MiB owned group RSS,
6-GiB concurrent reserve, 15-GiB shared ceiling and 1-MiB output cap remained.
Sampling remains best effort and outer Bash/observer epoch absence is unproven
by this observer. The execution tool did observe its command terminate.

Exact command:

```sh
time -p timeout 40s python -B /tmp/indoor-live-gauge-evidence/owner-lookup-green/run.py
```

| GREEN artifact | SHA-256 |
| --- | --- |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-green/plan.json` | `bacbdd250169d6704030a425c14fa2a5c1b469ff9525fd7e7b66202c9b573535` |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-green/run.py` | `da74fc88ce08adc408e89f85d955154d024cb1b44e4c580bd9fe5b012383310d` |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-green/summary.json` | `5c8c34026112238a70a334ba0e85b9294bdcc1f6a7cffa681337cc3433f68624` |
| `/tmp/indoor-live-gauge-evidence/owner-lookup-green/node-output.txt` | `0c30cfa2e41614e0a9fa5a24c8881e0fe0ad93c4044cd33ad1f407279ebfe7df` |

The RED→GREEN manifest differs only in `consumer.mjs`, now 9,876 bytes, SHA-256
`9c1b21353f41d7c3767e2491f8c9c1e412d8b0c706de9292b79d912559f63130`.
The new 49-control test source SHA-256 is
`fc7ee230aa51e6938d1748e46cecde99a6c63feb5dcf2ad5b545c76987bd62a6`.
The preserved first-attempt manifest plus the nearest package identity and these
explicit consumer/test identities reconstruct all 31 pinned input bytes. The
remaining executable next step is still actual opt-in capture mounting and
combined producer/capture/consumer controls plus full mobile types. This source
and authored qualification do not complete the owner goal.
