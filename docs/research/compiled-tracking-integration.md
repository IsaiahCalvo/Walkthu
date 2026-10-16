# Compiled estimator and actual-viewer integration

The actual viewer now journals persistent current-frame feature identities from
its real video/Canvas/JSfeat pipeline. Separately, the original Basalt estimator
executes calibrated stereo/mono feature-and-IMU fixtures, and its actual inertial
component executes in WebAssembly in Chromium. These are implemented pieces of
the tracking pipeline; they do not yet form a qualified live phone position
provider. Physical pose/floor remains separate from browsing and page links.

## Current integration result — 2026-10-16 12:28 UTC

The exact-time cue is exported through the shared API. A newer full CI run on
36bcce2 exposed ES2017-incompatible BigInt literals in that public import path.
Rooteb0b054 replaces28 literals with equivalent constructors without changing
arithmetic or targets;19 cue tests and full shared/web types pass in90.095s.
[Exact failure, source audit and passing local checks](indoor-final-integration/activity-bigint-compatibility/report.md)
are retained. Full CI38900058149 subsequently passes on2eeef44 in552s; exact currentc66c203
application/dependency/scripts/workflow objects match. [Its actual evidence](indoor-final-integration/ci-38900058149/report.md)
retains the source boundary and deliberate cancellation of a redundant later run.
New native/mobile integration still needs its own fresh full verification.

The [existing private cadence and public-prefix method](motion-private-cadence-results.md)
now executes:1,613 native/receipt/vector bit-preserving acceleration samples,
conditional20Hz cadence,2,182 matching reference/shared prefix decisions and
zero contract violations. All six phases/eight controls pass with76.054/180s
cumulative observed time and no child remaining. Periodic/low-variation/unknown
windows remain diagnostics, not movement or pose truth; no raw trace is in Git.

The [Go bridge diagnostic](../../experiments/go-webview-vio-bridge/results/diagnostic-102114ad/report.md)
passes21 controls and completes one real estimator transaction, then fails the
second on1091.6ms frontend work under the unchanged1s bound. Planned frames retain
1 complete/1 timed out/4 unexecuted. Secondary late-telemetry failure and the
older unknown-partial/zombie attempt remain visible. This diagnostic’s current
owned groups are absent. Worker frontend integration is active source work.

The [GT-free OpenVINS observer](openvins-innovation-diagnostics-controls.md)
passes21 Python controls plus a separately compiled/executed authored C++ owner
lifetime control (5.036/20s and4.450/20s). These do not compile the upstream hooked
observer or execute its public capture; those are the next distinct steps.

Actual mobile camera composition passes46 tests plus full mobile types, but its
first real offline Metro export fails resolving an existing NetInfo dependency
through this isolated checkout’s nested node_modules symlink. A minimal exact
local package-layout repair is being prepared; no source/dependency version
change follows. Android API compilation is resuming from exact prior harness/
cache after its third600s bootstrap timeout. Native module/app changes remain
isolated until the relevant compilation/integration checks complete. The live
phone pipeline is still unqualified; the Goal is active and no owner walk is
required. Canonical execution handoff is `docs/agents/indoor-continuation.md`.

## Earlier result — 2026-10-16 11:43 UTC

The existing GitHub full `verify:lint` job passes on46ad99c, whose apps/packages/
root dependency Git objects match localdf1757f exactly. LocalV5 was intentionally
stopped after that discovery, preserving passed:false/exit-15 and zero final
owned descendants; earlier V4 failures remain. [CI/source evidence and limits](indoor-final-integration/ci-38893077304/report.md)
record the exact workflow/API results. No individual CI log counts are inferred
from its unavailable zero-byte log response.

[All six OpenVINS public commands completed](openvins-public-runtime-results.md),
but none met calibration-recovery thresholds; .5online's0.569m suffix RMSE is not
permission to select a seed from known results. Its [independent actual audit](openvins-public-runtime-final-audit.md)
passes3,738 checks with clock/availability and diagnostic limits retained. The
[20Hz activity comparison](motion-20hz-admission-results.md) also completes,
including original timeout/duplicate work:464.349/600s and430 independent checks.
Negative-query activation24.88% and standing-cycling86.29% prevent walking or
position authority. Shared exact-time integration is a separate source lane.

Android capture has actual Kotlin/51-helper-control proof, but real Android API
compile/mounting is pending. SDK57 Go source includes a WebView route; its bounded
actual-WASM transport probe is not yet executed. Neither source evidence nor
these benchmark diagnostics closes unknown live camera K/acquisition/extrinsics.
The page-linking product path is already integrated; the usable cross-device
tracking Goal remains active. All older sections below retain historical states.

## New shared integration and capture execution — 12:04 UTC

The exact-time20/50Hz cue is now public shared API, with19 authored tests/full
shared typecheck passing33.119/60s and a separate root export typecheck passing
14.707s. The full CI checkpoint above predates this addition. This remains a
periodicity diagnostic, with physical authorities null; native Double bits and
exact fractions preserve representation rather than acquisition precision.
Private cadence/differential and provider wiring remain separate tasks.

Go's12 contract controls pass. Its actual real-estimator Chromium attempt fails
on a1000ms nominal-case transaction; partial completed counts are unknown,
empty/frozen unexecuted and zombie-only strict cleanup failure preserved. See
`experiments/go-webview-vio-bridge/results/execution-f2bc1e72/report.md`. A separate
subreaper/stage-timing diagnostic retains those inputs and deadlines, still unrun.

Android's first two real-API attempts reached Gradle but stopped before classes:
first direct sockets bypassed required cloud proxy; then our four-slot relay
returned503 during resolver concurrency. Cumulative381.903s retained/zero owned
processes. Managed TLS and all three fixed official POMs now pass; finite32-slot
admission and verified existing-tool reuse are the next compile method. The
actual mobile JSfeat consumer passes20 focused tests and full mobile types in
34.438s, unmounted until API build.
No new phone walk, paid service, QR/lab/inbox change or production merge occurs.

## Executed implementation

| Piece | Result | Boundary |
| --- | --- | --- |
| [Actual viewer consumer](viewer-feature-observation-integration.md) | Real frontend → bounded identity adapter → existing engine/local journal; parent reran 40 focused tests | No image upload, backend acknowledgement, calibration, metric pose or walking heading |
| [Current feature identity adapter](feature-observation-identity.md) | 26 parent-rerun controls; source clocks, frame/epoch, retired IDs and current watermark retained | Software feature lifetime is not a native frame or world-frame landmark |
| [Original Basalt stereo/mono estimator](../../experiments/basalt-runtime/authored/results.md) | Three candidate executions exit 0; 120 mechanically supported nominal outputs per calibrated case; empty visual control has zero supported outputs | Ideal noiseless authored pixels/IDs and known calibration; all native-qualified position counts remain zero |
| [Actual Basalt WebAssembly component](basalt-wasm-results.md) | Native 488, Node/browser 506 assertions each; maximum native/WASM difference 0 | Two zero-gyro fixtures; not full VIO, arbitrary carry, Expo Go or phone accuracy |
| [Angular component follow-up](basalt-wasm-results.md#actual-nonzero-gyro-follow-up) | Five rotating fixtures: 1,140 native / 1,185 Node and browser assertions each; maximum native/WASM difference 2.22e-16 | Ideal authored gyro/force, not physical carry, walking direction or full VIO |
| [Bounded browser/Expo DOM contract](go-vio-runtime-parent.md) | Exact decimal source ns and separate receipt/consumption acknowledgement; 16 contract tests | Source capability and cloud browser evidence do not identify an installed phone binary |
| [Actual-estimator carry controls](basalt-carry-controls-results.md) | Ten fixed cases pass; 14 parent controls and independent 1,761-check raw-row audit pass | Ideal calibrated features/IMU; wrong gravity can still produce plausible supported poses |
| [Full VIO WASM port stage 1](basalt-vio-wasm-results.md) | Six real objects compiled; original 900-second deadline retained | Partial build only: no linked module, source-row execution or full-estimator WASM result |
| [Full VIO WASM stage 2](basalt-vio-wasm-results.md) | Actual 4,370,034B full-estimator module; all five Node/native authored cases pass, 545 finite states | Separately bounded incremental build, offline batch scheduling; no live/phone qualification |
| [Actual full-estimator browser host](basalt-vio-browser-results.md) | Five offline Chromium cases, 545 outputs, Node/browser numerical differences zero; both causal prefixes unchanged | Known authored calibration/features; empty vision authorizes zero; no capture/phone accuracy inferred |
| [Original-image public replay](basalt-public-replay-results.md) | Five actual candidates finish; stereo/mono each support a 25.601-second prefix, low-resolution and empty/frozen controls support zero | Known recording calibration; conservative loss latch stays unknown afterward; no whole-walk or phone accuracy |
| [Online calibration source paths](online-calibration-source-audit.md) | Parent verifies 37 pinned files, 32 path assertions and five rejected plumbing mutations | Source audit only; supplied models/priors remain necessary; inspected OpenVINS startup calibration copy-back is unfinished |
| [Actual JSfeat→Basalt replay](jsfeat-basalt-replay-results.md) | Real frontend/current IDs feed original backend; 941 nominal outputs, 2 supported | Known regression calibration, then conservative loss; empty/frozen zero; insufficient sustained availability |
| [Scaled-grid replay](basalt-lowres-grid-results.md) | Grid40→11 increases current IDs from7–19 to11–74; 4/941 supported | Only0.450s support; density alone does not qualify continuity; original baseline preserved |
| [IMU device-envelope replay](basalt-device-envelope-results.md) | Fixed200/100/20Hz retention each emits941 finite/zero supported states; 2,923 independent row checks | Visual baseline already fails; thinned timing also violates gates; no rate-effect accuracy claim |

The authored estimator records actual popped IMU source time before upstream
temporary timestamp substitution. All 363 outputs consume an IMU sample 2.5 ms
after their image target. That delay remains explicit; a queued future input is
not falsely reported as target-time availability. World-from-IMU frame wording
describes the actual transform. Tiny fixture errors are not building accuracy.

The WASM component calls unchanged upstream preintegration and prediction math.
The 2,771,440-byte external artifact has SHA-256
`3a692acc6a722969f10feba73bf4792507abe011d5067ea8c49579b93e7cd391`.
Its observed 16 MiB linear memory is not an enforced maximum. The original
successful checker has a documented stale-result risk after external termination;
the separately versioned checked-runner repair is now independently reviewed
and integrated. The frozen successful run and its evidence remain unchanged.
A fresh owned pending receipt precedes work; output/hash/validator failures
cannot exit 0. Parent reran all 10 orchestration controls. One active runner per
output prefix remains required; SIGKILL can require supervisor child cleanup.

Parent integration verified all 43 entries in the authored-estimator and WASM
source/result manifests. Their manifest SHA-256 values are respectively
`91d5e863c5b6725541608b4bcc47b66d827125cd3fb135c51d0ea62b1c4a7fbe`
and `bcb1ec669f8a32fe2364089f8291a7006139256337d2605b8991a4dfe2180384`.
The parent also reran all 10 authored estimator scorer/harness controls.
The additive angular manifest's 16 current source/report/result entries were
also verified in the parent. Its SHA-256 is
`e314b58bad3394d13a023dac841dc52a9593f2194c53f7c80c97b9a313476895`.
The separate angular build took 70.018 seconds and its browser orchestration
2.599 seconds; neither duration is phone throughput. Maximum authored analytic
position/velocity error was 5.356e-6 within the frozen 2e-5 midpoint bound.

## Application verification

The required `VITEST_MAX_WORKERS=1 timeout --signal=TERM 1200s npm run
verify:lint` reached production build after passing lint, 228 shared tests,
1,975 web tests, 172 mobile tests, 11 Node bundle-audit checks, all three workspace
typechecks and the shared build. The web suite took 1,011.57 seconds. There were
no test failures in that invocation. Previously observed PostgreSQL fixture
timeouts did not recur in this run; this does not establish future absence.

The command exited 1 because Turbopack rejected dependencies symlinked outside
its configured filesystem root. No production client-bundle audit ran after
that failure. Existing installed dependencies were then copied inside this
isolated checkout, without changing package manifests, lockfiles, application
configuration or the original workspace. The separate `npm run build` then
exited 0: Turbopack compiled in 38.5 seconds, its TypeScript stage finished in
39.6 seconds, and all 18 static pages were generated. The subsequent production
client-bundle audit also exited 0 across its four routes, with no heavy entry
markers. These completed tail stages use the integrated viewer consumer source.
[Exact evidence](indoor-final-integration/validation.json) preserves both the
original failure and successful tail; no single-command full-gate pass is claimed.

The broad test snapshot predates the new viewer identity consumer. Its three
affected suites were rerun after integration: all 40 tests passed in 4.08 seconds.
This is a scoped follow-up, not a second complete 1,975-test invocation. Logs and
their hashes are retained under `indoor-final-integration/`.

Two newer actual browser camera cases (desktop/mobile) execute current IDs in
the viewer journal: each has seven frontend packets, three tracked/identified
packets and seven unknown acquisition clocks. Current pixel membership and
provenance are checked; backend consumption and world frame remain null.
The browser does not independently establish one-to-one/cross-frame identity
correctness; the separate 26/40 authored controls cover software continuity.
No physical identity, odometry or phone accuracy is inferred. The independently
reviewed aggregate contains counts and hashes, no image or feature coordinates.

The page-link picker now exposes existing links, occupied edges and pending
floor through stable accessible descriptions. Twelve affected tests pass in
the parent. Two actual desktop/mobile host scenarios also pass persistence,
restoration, readonly and revision actions. However, the server log records a
React hydration transform mismatch on reload, not captured by the old harness's
`pageerror` listener. That warning is retained explicitly; source investigation
and a console-error regression are underway. This is not a clean-console claim.
All browser images and journals are authored synthetic fixtures and remain local.

The subsequent [saved-session source fix](viewer-session-hydration-followup.md)
restores the saved tool/page/zoom/transform after a matching first hydration
render, retaining the canvas and preventing default cache writes. Its parent
red browser run fails on the old source; the new desktop/mobile host runs both
pass with empty console-error lists. Parent reran 29 hook/parser tests. Two
camera cases and three XR/manual cases subsequently reach their passing assertion
artifacts; their combined shell exit was not retained after a later session poll
reported an unknown ID, so that exit remains unknown. No physical accuracy
follows. The completed production build exits 0 in 129.455 seconds on application
tree `4fe37f78815d7cce275c0a734dcd3bac0567ffdd`; its client-bundle audit exits 0.
These are separate follow-up phases, not a newly repeated full test command.

Actual carry execution used the original native estimator once across ten
fixtures (24.006 seconds). Stationary yaw/roll produced no translation direction;
straight motion with an independently yawing phone retained direction within
0.343 degrees. The independent audit recomputes all raw support/clock/pose/direction
aggregates without importing the generator/scorer: 1,210 finite states, 1,019
mechanically supported, 779 known-convention authored-qualified, zero native
positions. Wrong gravity still has 120 plausible supported poses. Only the
authored source-physics oracle rejects those; deployed detection is not claimed.

The observed roughly 20 Hz private capture matched its explicitly requested
50 ms interval (`App.js` and the existing first-capture audit). It does not prove
a device/Expo Go ceiling. A separately frozen device-envelope lane will compare
200/100/20 Hz retained public IMU with identical camera input, preserving the
existing gap/delay gates and unknown native capture/build/calibration.

## Work continuing without an owner walk

The first licensed TUM-VI room1 replay, ideal calibrated carry controls and
hydration-safe actual-viewer restoration are completed and integrated. Parent
verifies all 52 public-replay publication entries and reruns its 12 controls;
the [aggregate receipt](indoor-final-integration/public-replay-parent.json)
does not claim another raw residual audit. Original high-resolution stereo/mono
support only 513/2,821 queries each, with respective prefix translation RMSE
0.01232/0.01502 m. At 25.701 seconds, shared IDs fall below the unchanged gate;
later finite/high-feature outputs stay unknown. Low-resolution support is 0/941.
Grid40 can replenish only 12 cells at 160×120, compared with 144 at 512×512;
this is a concrete starvation mechanism, not proof that input lacks texture.
Separate frozen lanes test grid11, actual JSfeat→backend observations and
200/100/20 Hz source retention. Room1 is now regression data, not held-out evidence.

The separately bounded full-estimator WASM stage 2 now links and executes all
five authored cases, with545 outputs and native parity within2.065e-14m. Its
746.366-second build retains the first exception-ABI link failure; the reviewed
driver-only compiler amendment leaves math units unchanged and actual throw/
malformed controls fail hard. The same module executes all five cases in offline
Chromium, with Node/browser numerical differences0 and both first61 prefixes
unchanged. Browser candidate orchestration27.346s, supervisor34.388s; these are
cloud authored runs, not phone latency. Stage1 remains an unchanged partial run.
Compiler handoffs are coordinated. The first full-port attempt records a possible
overlap caused by a process-boundary handoff race; universal nonoverlap is not
claimed. Later handoffs wait for a complete attempt exit. Protocols/budgets precede data or expensive
execution. Public images, raw trajectories, private recordings, tool archives
and compiled binaries stay outside Git.

The actual viewer page-link workflow and device-local transactional persistence
remain integrated. No adjacency is interpreted as a metric transform. The
stable v0.4 phone lab, compatible runtime, QR and private inbox are unchanged by
this checkpoint. No new phone test, paid service/build, AI, customer upload,
hourly reminder or production merge is required or performed.

The reliable cross-device MVP remains unfinished. The actual JSfeat→backend
connection is executed, but only2/941 nominal queries qualify; grid11 improves
density yet only4/941 qualify. Empty/frozen controls remain zero. The completed
cadence comparison cannot isolate accuracy: every case already lacks sufficient
visual support;100Hz has five lookahead violations and20Hz violates the20ms gap
bound throughout. Preserve these failures rather than lowering gates.

Parent integration verifies121 source/publication entries across these four
lanes and reruns22 full-port,10 JS integration,14 envelope,6 grid and2 real-JS
controls. An initial default-Python JS test invocation fails importing the
already-installed cv2; the exact documented cached scientific interpreter passes,
without install or source change. Both logs remain in
[the parent receipt](indoor-final-integration/browser-runtime-lanes-parent.json).

Next code is a genuinely incremental one-target estimator kernel, graph/solver
support telemetry plus a fixed continuity contract, source-backed stock-Go
capture/clock admission, and an isolated OpenVINS initialization experiment.
Current observations must retain actual consumed watermarks and frame lifecycle;
capture/calibration/carry unknowns cannot become a qualified pose. Batch/browser
parity or public calibrated replay alone does not complete live phone tracking.


## Persistent kernel and source-clock implementation

The incremental target-at-a-time kernel now executes the existing authored
cases on native and WASM. Native: 15 API controls, seven subprocess controls,
five cases/545 states, zero missing targets and unchanged causal prefixes.
WASM: eight subprocess controls (including 14 API cases inside the normal
control), five cases/545 states, exact batch-WASM parity and exact 61-query
prefixes. Native/WASM maximum translation difference is 3.684e-12 authored m.
These are ideal calibrated fixtures, not phone accuracy. Native eligibility is
zero. The first compiler timeout and separately bounded stage 2 are retained.
Source and complete evidence: [incremental report](basalt-vio-incremental-results.md).

The [persistent ABI source](../../experiments/basalt-vio-reactor/README.md)
initializes a real engine once and uses explicit IMU ingress, one pending
camera, yield-on-missing-lookahead, immutable emissions and explicit EOF/reset.
All source and host nanoseconds cross JavaScript as canonical decimal strings;
ingestion and consumption remain separate. Camera retry identity excludes the
transport request counter. Missing clocks, revised emissions and unsupported
eligibility are rejected. Actual numerical C ABI execution is delivered below; the nine earlier
real-WASI/mock-ABI host checks and fourteen caller/transport checks remain
separately labelled boundary evidence.

The [device-profile experiment](jsfeat-device-profiles.md) completes 3,845
queries, but higher resolution does not deliver sustained tracking: 156/1,201
supported queries at both 320×240 and 512×384, followed by loss after 7.750 s;
160×120 supports ten queries. Empty/frozen controls qualify zero. The 389-check
independent final publication audit is additive and preserves the original
pending snapshot. No repeated run or threshold tuning is claimed. The separately frozen causal replenishment candidate also fails to extend
support: 156/1,201 nominal queries, despite additional feature packets. Its
1,443-query run and independent 428-check audit are retained in
[jsfeat-replenishment-results.md](jsfeat-replenishment-results.md); no tuning
or canonical frontend promotion follows that negative result.

The [capture contract](go-vio-capture-contract.md) records clock/processing
unknowns explicitly. Exact mechanical rounding is not acquisition precision;
receipt-domain intervals do not map CoreMotion or camera exposure timestamps.
The [continuity audit](basalt-continuity-results.md) retains all 11 prior output
sets and separates descriptive raw-tail accuracy from provider support. Counts
alone cannot recover a lost frame, and future observer health is not fabricated.

Parent verifies 98 source/publication entries and reruns 84 authored controls.
The [parent receipt](indoor-final-integration/persistent-preflight-parent.json)
records exact commands and evidence limits; no duplicate raw replay, application
source change, lab/QR/inbox update, paid build or owner phone walk occurred.
The Goal continues through actual persistent browser execution and capability-
gated application integration; a report alone is not completion.


## Actual persistent browser execution delivered

The [persistent reactor](basalt-vio-reactor-results.md) now compiles and runs the
real incremental engine in Node and Chromium, one source input/ACK/pump at a
time. Both emit all 545 states, positions and orientations agree exactly across
runtimes (quaternions compared up to sign), native error stays below 3.684e-12
ideal authored metres, and 244 prefix comparisons remain unchanged. Real
malformed-input, waiting and duplicate controls pass; native qualification stays
zero. The actual build takes 110.818 s; final Node/browser supervisors exit 0 in
28.760/38.536 s. Independent review passes 365 actual checks and 53 publication
hashes. The initial empty-fixture preflight failure and Chromium CDP timeout are
retained, including the first failed browser's unknown partial-emission count.

Parent verifies 100 current incremental/reactor publication leaves and reruns
18 current incremental source controls. Exact receipts are in
[indoor-final-integration/persistent-actual-parent.json](indoor-final-integration/persistent-actual-parent.json).
The earlier 98-leaf/84-test preflight receipt is a historical checkpoint before
the separately committed kernel stage 2, not a claim about unchanged source.

The remaining actual-viewer connection cannot use invented inputs: its current
camera source exposes no calibrated intrinsics/extrinsics/acquisition and its
new browser IMU ingress remains unqualified for source acquisition and pairing.
The real motion-capture source is integrated in the existing panel and bounded
local journal, with 64 focused tests, web types and scoped lint passing in its
author checkout. Parent actual browser checks now pass camera+motion 2/2 and
page links 2/2, zero console/page errors, with an independent 208-check audit.
These are authored inputs in desktop/mobile-sized Chromium, not phone hardware.
The first mixed authored/native-empty callback fixture failure is preserved;
the harness-only repair leaves app source and expected gates unchanged. The
first new full application gate was interrupted exit130 after three observed
failures; no completed web suite or later-stage pass is claimed. A focused
PostgreSQL timeout diagnosis led to a scoped15s DB test budget, preserving all
SQL/assertions; all23 PG/note tests pass afterward. It preserves permissions, raw
units, event timestamps and separate receipts without authorizing a reactor
create or a metric pose. The source/calibration/carry limitation is concrete;
no paid SDK, guessed benchmark calibration or new owner walk is substituted.


## Actual graph-support counterexamples

The [native observer](basalt-support-observer-results.md) executes all 726 authored
queries and four malformed admission probes. It retains unchanged math object
bytes and exposes actual pre/post graph counts and solver status. Its real audit
passes 170 checks and all 80 publication hashes match. Empty vision produces 100
converged outputs while graph landmarks remain zero. The first 40 nominal mono
queries have no landmarks, including 19 converged outputs. Counts and solver
convergence are diagnostic, never geometric inlier/observability or recovery
proof. Incremental observer integration is prepared separately; no existing
reactor threshold, qualification or loss latch is changed.


## Native online-calibration build boundary

The [OpenVINS source and original build evidence](openvins-calibration-results.md)
is integrated with its failed configuration attempts and final original-budget
timeout. Real dependency discovery/configuration now succeeds; 27/36 target
objects are complete, nine source units and two links remain. All seven original
attempts total 858.883 s. No driver, loader/smoke/rejection or sensor replay result
exists. The original cleanup receipt retains its false no-children flag; a later
read-only process audit finds zero live workers and an orphan zombie. Independent
review passes 615 checks, and parent rehashes all 85 publication leaves. A proposed
separate 600-second exact-cache continuation must first freeze actual header/
system include closure, reject cache drift or planned rebuild/regeneration, and
wait for app verification CPU release. It does not reset the original budget or
backdate qualification of historical headers.


## Standard WebXR unknown-state implementation

[The actual provider fix](webxr-unknown-state-results.md) prevents absent or
malformed quality/visibility from authorizing tracking. A prior pose is retired
immediately even when the bad frame repeats or rolls back its prediction time.
Lifecycle invalidation uses null source ordering and records raw clocks/frame
metadata independently. All49 focused tests and scoped lint pass; independent
source review agrees. The actual viewer browser run passes three scenarios,
including dot removal and fresh-source recovery without silently reusing retired
map alignment. Two explicit present-location fixes restore alignment after loss.
The first harness automatic-recovery assumption failed and is retained. This is
authored standard-XR simulation, not physical phone qualification. The next full
app gate is prepared, not started; current types/build are still outstanding.

[Free iOS host source investigation](ios-free-native-xr-hosts.md) positively finds
current free arbitrary-URL hosts, but30 original-bundle checks expose transform,
DOM-overlay and native-quality/reset gaps. A free listing does not qualify a
hardware provider or attest its store binary. No automatic legacy-host adapter,
paid native build, customer upload or owner walk was substituted.


## Current actual viewer usability repairs and fresh gate

See [cancelled starts](webxr-cancelled-start-results.md) and
[registration guidance](indoor-registration-progress-results.md):57provider +
41engine/11panel focused tests pass with shared types/scoped lint. Full web
typing in the focused allowance timed out, not passed. Existing estimator math,
floor and admission gates remain unchanged. The new actual Chromium run passes
four scenarios in125.338719s at sourcee6a34da/apps a76936a3...; actual late native
grant cannot publish over a restarted session. Only sanitized counts/booleans
and attempt identity are in viewer-ux-browser-*.json. Full verify:lint v3 completed at39ce76a in749.663903s/exit1: lint/233shared
pass,2053web pass and four explicit framework timeouts. Mobile/types/build were
not reached. Both earlier interrupted attempts remain committed. A serial replay
retained one timeout; three local test deadlines/comments were repaired without
changing SQL/assertions/global settings. The exact same four targets plus scoped
lint now pass in49.101s; this is not a whole-application pass.

Optional reusable physical levels are now implemented and pass94 focused tests,
22 affected reruns, shared/web types and scoped lint; actual browser/IDB checks
remain pending. Durable session archive wiring is under source review, unexecuted.
Current native active/queued stages and source-reviewed frontend admission are in
the canonical continuation. New one-worker combined gate v4 is prepared, not run.


## Current integrated recording and physical-level behavior

The actual viewer now has optional reusable physical levels and a bounded durable
device-local journal archive. Creating/binding/browsing pages does not relocate
the person. Only an explicit selected-level location tap creates a physical fix.
Reload retains local catalog/recordings while starting a fresh live engine; saved
recordings never restore old poses. Archive exports distinguish actual click-time
sequence M from archive horizon N and preserve gaps/unknown future suffix.

Corrected archive checks pass52tests, web types, scoped lint and syntax in134.147s;
initial failures are retained. Actual Chromium passes5viewer/XR and2camera/motion
functional cases in124.950s; real IDB/reload/scope/gzip behavior is audited. The
executed supervisor is still failed due one adopted running process after leaders
stopped; bounded cleanup ends with zero. No whole-wrapper/hardware claim follows.
Independent actual metadata audit checks15606 assertions/44 artifact hashes; only
sanitary aggregates and proof identities are committed.

The real incremental estimator now compiles and runs native/Node/Chromium with
787states each and all35 baseline/cross-runtime/causal-prefix comparisons passing.
An original30s scorer timeout is retained; a separately reviewed continuation
finishes with46.831s cumulative cost. Complete observer metadata exposes100
converged optimizations on121zero-graph empty packets, reinforcing that counts
and convergence cannot authorize tracking or recovery. Native qualification is0.
Canonical continuation tracks the pending full v4 app gate and native lanes.

## Complete V4 gate and bounded database-fixture repair

The exact one-worker `npm run verify:lint` V4 finished on084a98d in1309.046s,
exit1. Lint/235shared/2111web tests passed; three functional PostgreSQL cases
timed out at15/15/5s. All294web files ran; mobile/types/build were not reached.
Application/package/root dependency identities stayed unchanged and owned cleanup
finished with zero descendants. Exact receipt, log and classification are under
`indoor-final-integration/motion-integrated-gate-v4*`; earlier pending statements
above are historical.

The integrated repair centralizes only the eight direct-PGlite files into a
serial30s test/hook project; ordinary unit5s/10s and explicit20/30/60s cases stay.
Actual Vitest discovery proves294unique files=286unit+8DB,162DBcase identities
and their exact budgets; inherited include/group-order errors were caught before
execution. The same three failed cases and scoped lint then pass54.034s, no
SQL/assertion/lock changes. See `indoor-db-integration-focused/summary.json` and
its checksummed exact artifacts. Full V5 is prepared, not yet run.

## Fixed native frontend parity and current metadata admission

The original native build failures remain unchanged. The separate frontend
post-compilation authority passed full artifact/source-closure review, then all
seven mandatory jobs:160 FAST and56 grid comparisons pass; six whole ordered
ID0/affine streams (48frames/1507observations each) are byte-identical. Its
conservative charge is2.589705/30s. The independent115-check actual audit
reconciles complete bytes, logs and receipts without a numerical rerun. See
`experiments/basalt-browser-frontend/results/postbuild-runtime-report.md`. The
large exact artifact audit is retained with GitHub generated-file folding.

OpenVINS passes the separate12-control/current-metadata stage in11.008570/120s,
including mandatory post-write timing and949 independent actual checks. Its old
native stage remains failed and1508.860450s charged. The concrete six-case
public runner is source-reviewed, with601/401/200 queries, first-later IMU
availability and a read-only603-member reconciliation to the checksummed TAR.
Its17 controls/public cases are not yet run. No hardware qualification follows.
