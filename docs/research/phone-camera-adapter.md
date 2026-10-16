# Native phone-lab camera summaries at the shared boundary

This change connects the existing recording event types `camera-observation` and
`camera-status` to `PhoneLabAdapter`. It preserves typed candidate/status evidence;
it does not supply VIO, metric displacement, walking direction, physical floor,
activity, a device-independent calibration, or a camera acquisition timestamp.

## Inputs and API

The implementation starts from feature snapshot `347d252` and the frozen native
camera/status change `0fd6177de8f626968c74ce958a438cd38ffb1d7c` (equivalent local
cherry-pick `c8c4d37`). The input is the recorder's existing
`{type, elapsedMs, data}` envelope and explicit recording event index. No database,
recording inbox, phone-lab publishing, QR, raw IMU or native source change is part
of this adapter change.

`PhoneLabAdapterResult.cameraCandidate` is additive and nullable. A valid candidate
contains the recording identity/index/receipt clock and a typed `observation`
whose original `kind` is `camera-pixel-candidate` or `camera-status`. Its
`qualification` is `conditional-api-profile`, and `nativeBuildId` stays null.
There is no verified installed Expo Go binary in this experiment.

Pixel candidates retain the fixed 160 by 120 pixel output frame, quality and
interval counts, stable coordinate `frameId`, capture epoch, read count and
callback sequence, exact normalized UV/row-flip transform, unknown source aspect,
physical sensor orientation/mirroring, and null calibration/native capture
identity/pose fields. `callbackSequence` and `readAttempts` are JavaScript read
ordinals, never hardware frame identifiers. RGBA/image buffers, feature tracks,
device IDs and arbitrary new fields are rejected rather than copied or treated
as known profile extensions.

The receipt clock is the raw `expo-js-performance` clock with its source epoch.
The separate recording `elapsedMs` clock and payload `receivedSessionMs` survive
independently. Neither raw performance receipt nor a readback before/after range
is camera acquisition time. No source-to-recording clock alignment, timing error
bound, intrinsics, extrinsics, physical up, signed heading or metric scale is
invented. Null status clocks and null status session receipt remain null; the
recording receipt is not substituted into those fields.

Shared output consists only of a camera `signal-status` event. `available` means
a valid seeded/tracked pixel-candidate summary, with reason
`phone-camera-pixel-evidence-only-acquisition-unknown`. This is not available
position/heading/VIO. Native status `off`, `requesting`, `warming`, `suspended` and
`unknown` remain distinct in the typed observation and map to shared `unknown`;
`denied`, `failed` and `unsupported` retain those shared states. Permission granted
alone maps to `warming`/unknown. A valid unknown pixel candidate also stays unknown.

## Validation and bounded state

The adapter validates the exact frozen schema, known status/reason values, finite
nonnegative clocks no larger than `Number.MAX_SAFE_INTEGER` milliseconds, safe
integer ordinals, at most 80 feature counts, consistent retained ratios, known
pixel dimensions/units, null unknown geometry, exact source transform, and
nonnegative readback interval. Counts must cover the current summary state and
cannot exceed new read attempts. Missing prior summary coverage is exposed as
`unobservedReadAttempts`; unseen images/states are not reconstructed. The interval
aggregates do not establish uninterrupted tracking between summaries.

Fixed state slots retain one source session, latest status clock, latest payload
session receipt, capture generation/read-count/clock, and retirement state. No
map of arbitrary camera identities/epochs grows with the recording. Same-epoch
read ordinals and camera receipt clocks must increase; status source clocks and
payload session receipt cannot roll backward. Null status clocks do not erase
watermarks. Source frame generation must advance after off/loss retires a capture
epoch; later warming cannot resurrect the old capture. A new adapter is required
for a new recording session. Distinct raw source epochs remain distinct; no
cross-epoch performance-to-acquisition alignment is claimed.

Malformed recognized camera events emit failed/unknown camera status with no
candidate, generic IMU observation or activity input. An invalid outer envelope
without usable recording receipt/index returns the existing invalid-envelope
result; the adapter does not invent an event time to emit status. The untouched
raw recording remains the caller's responsibility. Validated bounded objects are
copied, so later caller mutation cannot rewrite a returned candidate.

## Reproducible evidence

The new test executes the committed native `createCameraObservationPipeline`,
`buildCameraStatus`, and actual pinned JSfeat FAST/LK tracker against authored
160 by 120 deterministic translated grayscale texture rendered through fake GL
readback. Seventeen controller read attempts produce three summaries (first
seeded, later interval tracked evidence). These summaries and the real status
builder outputs are passed through `PhoneLabAdapter`, rather than replacing the
native summaries with a second mock schema. No owner trace, customer document,
real camera, native permission dialog or physical motion is exercised.

Frozen input SHA-256:

| File | SHA-256 |
| --- | --- |
| `experiments/iphone-motion-check/camera-observations/pipeline.js` | `e44bb7ed53a14bed61fbeeaa5fbb1a2153e8e5560edf74792a51fa9a23128cd8` |
| `experiments/iphone-motion-check/camera-observations/status.js` | `e1d1da60f6971ff5ffa56186c054fc4ecb697ec68c17f1707a055a2e28be442e` |
| `experiments/visual-features/tracker.js` | `7b474021b23abf4991044565bea8ae9ff1625f807d35eba888a23186385e9be9` |
| `experiments/visual-features/vendor/jsfeat-selected.cjs` | `a98e8a339fe7b9557efd9ba29a3998ba8c99ca0c24333fc190f0935951ecbb97` |

Tests cover every native status, null status clocks, unsafe/fractional counts,
unknown schema/pixel/track/device payloads, false acquisition/calibration/unit
claims, rollback and epoch retirement, omitted summaries, mutation isolation and
IMU interleaving. Existing IMU observation arrays and acceleration sample ordinals
are unchanged. No private trace is reread; its aggregate audit counts are not
recomputed or claimed as new evidence here.

Final verification on 2026-10-16:

- `timeout 300 npm run test -w @walkthrough/shared -- --maxWorkers=2`: **228
  tests passed, 19 files**, 10.65 seconds. This includes 48 camera decoder tests
  and 35 existing/interleaving phone-lab tests.
- Shared typecheck, build and scoped lint passed. `git diff --check` passed.
- Independent read-only review ran the two targeted files: **83 tests passed**.
  It found a JSON array-to-string coercion defect before handoff: `["tracked"]`
  could bypass tracked-state quality checks. Strict string enum validation now
  rejects it; the exploit and two other non-string states are retained as
  regressions. No further concrete decoder blocker was found.
- Full `npm run verify` was attempted. Shared tests passed; in the web phase,
  three `walkthrough-authorization-postgres.test.ts` tests failed after 45.9
  seconds. The parent already records these PostgreSQL baseline timeouts. The
  owned verify process tree was stopped at this known failure; the remaining
  web/mobile/bundle/full-build gates are **not claimed passed** by this run.
  Integration-wide verification follows the parent's shared-index export.

Final source SHA-256:

| File | SHA-256 |
| --- | --- |
| `packages/shared/src/indoor/phone-lab-camera.ts` | `da5277d9dd9bbc174d11af94e2226130d6d83e135cd51cf9a8cf7ad9afd25923` |
| `packages/shared/src/indoor/phone-lab-camera.test.ts` | `f2e68ea9cdd374a7082ba81ba923f014cf45ef6a1bdd9217909bae31cdc82225` |
| `packages/shared/src/indoor/phone-lab.ts` | `550e0089ec378c91124212fd11a1e349e0ff9121f412f854b06e47beaa74b2b2` |
| `packages/shared/src/indoor/phone-lab.test.ts` | `766418b12518bc1ced6485e345c93d754a0a3d6ee7da62520ad43d0327bcc874` |

Parent integration now exports the additive camera types from the shared package
and consumes `cameraCandidate` in the aggregate-only local audit CLI. Its actual
native-status-builder smoke test accepted 4/4 synthetic events, retaining three
camera statuses and zero pose/native acquisition mappings; see
[the publication and integration evidence](phone-camera-release.md). Unknown
geometry remains explicit in estimator eligibility. Actual calibrated causal geometry remains a separate estimator lane;
these summaries contain no correspondences or calibration with which to solve it.
