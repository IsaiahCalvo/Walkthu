# Compiled estimator and actual-viewer integration

The actual viewer now journals persistent current-frame feature identities from
its real video/Canvas/JSfeat pipeline. Separately, the original Basalt estimator
executes calibrated stereo/mono feature-and-IMU fixtures, and its actual inertial
component executes in WebAssembly in Chromium. These are implemented pieces of
the tracking pipeline; they do not yet form a qualified live phone position
provider. Physical pose/floor remains separate from browsing and page links.

## Executed implementation

| Piece | Result | Boundary |
| --- | --- | --- |
| [Actual viewer consumer](viewer-feature-observation-integration.md) | Real frontend → bounded identity adapter → existing engine/local journal; parent reran 40 focused tests | No image upload, backend acknowledgement, calibration, metric pose or walking heading |
| [Current feature identity adapter](feature-observation-identity.md) | 26 parent-rerun controls; source clocks, frame/epoch, retired IDs and current watermark retained | Software feature lifetime is not a native frame or world-frame landmark |
| [Original Basalt stereo/mono estimator](../../experiments/basalt-runtime/authored/results.md) | Three candidate executions exit 0; 120 mechanically supported nominal outputs per calibrated case; empty visual control has zero supported outputs | Ideal noiseless authored pixels/IDs and known calibration; all native-qualified position counts remain zero |
| [Actual Basalt WebAssembly component](basalt-wasm-results.md) | Native 488, Node/browser 506 assertions each; maximum native/WASM difference 0 | Two zero-gyro fixtures; not full VIO, arbitrary carry, Expo Go or phone accuracy |
| [Bounded browser/Expo DOM contract](go-vio-runtime-parent.md) | Exact decimal source ns and separate receipt/consumption acknowledgement; 16 contract tests | Source capability and cloud browser evidence do not identify an installed phone binary |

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
a separately versioned checked-runner repair is under independent review. The
frozen successful run and its evidence are retained rather than overwritten.

Parent integration verified all 43 entries in the authored-estimator and WASM
source/result manifests. Their manifest SHA-256 values are respectively
`91d5e863c5b6725541608b4bcc47b66d827125cd3fb135c51d0ea62b1c4a7fbe`
and `bcb1ec669f8a32fe2364089f8291a7006139256337d2605b8991a4dfe2180384`.
The parent also reran all 10 authored estimator scorer/harness controls.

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

## Work continuing without an owner walk

Disjoint isolated worktrees now advance the original Basalt image frontend and
fixed licensed TUM-VI room1 replay, a separately bounded full-estimator WASM
scheduling port, and nonzero-gyro component parity after the checked-runner fix.
Compilation lanes are serialized. Protocols/budgets precede data or expensive
execution. Public images, raw trajectories, private recordings, tool archives
and compiled binaries stay outside Git.

The actual viewer page-link workflow and device-local transactional persistence
remain integrated. No adjacency is interpreted as a metric transform. The
stable v0.4 phone lab, compatible runtime, QR and private inbox are unchanged by
this checkpoint. No new phone test, paid service/build, AI, customer upload,
hourly reminder or production merge is required or performed.

The reliable cross-device MVP remains unfinished. Next integration must feed
current observations into an actual backend with explicit consumption and frame
lifecycle, retaining unknown output when capture clocks/calibration/carry are
unqualified. A batch port or public calibrated replay alone cannot complete the
live phone requirement.
