# Android camera metadata-to-video geometry boundary

IMPLEMENTED AND CHECKED:55/55 authored geometry/negative controls and narrow
TypeScript checks passed. Base23dac12. No native module/app/controller/shared
files changed, and no phone/Android class/compiler/real-frame/estimator hardware
run occurred in this lane. The executed pure leaf is ready for capture-adapter
integration; it is not a claim of delivered Android metric tracking.

The code in experiments/android-camera-calibration/calibration.ts returns owned
frozen source metadata plus a conditional video geometry candidate only for a
source-qualified narrow subset. A current frame scope is supplied independently;
exact source timestamp, result/image scope and opaque optical-frame epoch must
match. All pose, native capture/hardware, camera-to-IMU and walking authority stay
null/false. Failure/UNKNOWN cannot reuse a previous K or clear tracking loss.
An eventual adapter must keep the original capture event/journal as well as this
whitelisted decision; incomplete malformed inputs may have raw:null.

## Concrete source findings and supported implementation

Official cached CameraX1.5.1 ImageInfo says its sensor-to-buffer matrix maps
SENSOR_INFO_ACTIVE_ARRAY_SIZE coordinates to image buffer coordinates. The same
interface returns `new Matrix()` by default. The concrete ImageAnalysis pipeline
uses CameraUseCaseAdapter's populated centered sensor-to-buffer transform through
ImageAnalysisAbstractAnalyzer and ImmutableImageInfo, but a bare identity value
cannot prove that provenance. The leaf accepts only the concrete populated source
profile and positive-axis affine scale/translation; current native events lack it.
A profile string is still a future trusted-adapter assertion, not binary evidence.

Official AOSP Android16 CaptureResult.LENS_INTRINSIC_CALIBRATION instead uses
PRE_CORRECTION-local coordinates. Distortion is applied before adjusting to ACTIVE
coordinates. FAST/HIGH_QUALITY processing does not establish an exact inverse;
its crop metadata correction is explicitly only approximate linear scaling.
The supported subset therefore requires equal zero-origin ACTIVE/PRE rectangles,
result correction OFF, raw five-coefficient Brown-Conrady model, default pixel
mode, ratio1/full sensor crop, no rotate-and-crop, no EIS/OIS or extension. Missing
or unsupported combinations stay UNKNOWN. No focal length or size is guessed. The supplied affine must also match the
pinned centered uniform CameraX source geometry within separately declared
Float32 scale-relative/translation-cancellation arithmetic bounds. Supplied
values are not snapped and no optical accuracy is inferred.

Camera2 locates source pixel(x,y)'s center at(x+.5,y+.5). The native gray sampler
selects `left+floor((2*x+1)*cropWidth/(2*outputWidth))`. For an integer ratio q the
actual sampled edge-coordinate center is `left+floor(q/2)+.5+q*x`. Even q differs
from an ideal continuous resize by half a source pixel. For noninteger q, floor
creates a nonuniform lattice, so the leaf abstains from producing a single K.
It never substitutes a different filtering kernel. Explicit actual quarter
rotations and horizontal mirrors compose with that exact raster, including
non-square/anisotropic sampling. Upright orientation metadata alone has no effect.

The model preserves all[k1,k2,k3,p1,p2] distortion terms; forward camera-ray
projection is implemented. It does not label nonzero-distorted output as a plain
pinhole or silently drop k3/tangential coefficients. An algebraic affine ray inverse in finiteDouble arithmetic
is available for zero distortion; nonzero inverse is explicitly unsupported and
needs a separately validated backend model. This is usable projection/qualification
logic, not a promise of drop-in support by every existing estimator lens class.

Lens pose reference remains separate: PRIMARY_CAMERA shares Android sensor axes
but not the IMU origin; UNDEFINED may contain default facing/zero values;
AUTOMOTIVE uses another origin; GYROSCOPE names the primary gyro, not necessarily
the actual streamed sensor. Raw reference/quaternion/translation are retained,
and no identity/zero pose becomes camera-to-IMU extrinsics. Timing, actual IMU
binding, axis convention/carry heading and native-build qualification remain open.

Current native modulee6110c2 is frozen during its separate API compile. It emits
raw matched result K/distortion/crop and source/crop/stride/rotation metadata but
not ACTIVE/PRE, sensor-to-buffer provenance/matrix, modes or lens pose reference.
Its present mirroring is unknown. Therefore current events remain UNKNOWN; this
leaf does not quietly promote existing raw fields. Activity owns a later additive
native metadata slice, and root owns the eventual consumer/provider integration.

## Sources, rights and next executable task

Two bounded official AOSP-mirror source reads at android-16.0.0_r1 returned200,
732,083 bytes total, no retries. Observed SHA256 pins and URLs are in
source-acquisition.json. They are observed content identities, not publisher
signatures or runtime attestations. Cached official CameraX1.5.1 source JARs retain
verified published SHA256; selected member identities/necessary Apache2 quotes
are in source-evidence.json. Original leaf/tests are MIT, upstream sources remain
Apache2 and are not vendored/relicensed. No binaries/datasets/customer material,
paid SDK/service/AI, new owner walk or mandatory separate survey was introduced.

Independent source review passed before execution, followed by the actual
routine outcomes below. Controls
cover known ray invariance, center offsets, all rotations/reflections, non-square
sampling, raw scopes and exact timestamps, stale/default/unsupported metadata,
distortion/pose reference separation, overflow/getter/mutation failure. No Android
hardware/estimator accuracy follows. After actual numerical results, capture's
separate additive metadata adapter can consume this schema with original raw
Camera2 integer values preserved; it must not guess enum ordinals or claim
current frame geometry from an unrelated/default matrix.

## First actual routine invocation: tool-entry failure retained

Source20dc76c/freeze0522a4ea was executed once under the reviewed60s routine
lease. The bundle child exited1 because the installed esbuild/bin/esbuild entry
is ELF, while the prepared command incorrectly passed it to Node. Node's actual
SyntaxError is retained. This was a launcher assumption error, not a calibration
algorithm/test failure. At that first failure all55 authored controls and typecheck were UNRUN.

Actual bundle wall2.548391103s; ledger-close lower bound7.420025720s, terminal
post-publication lower bound7.422579543s; outer exit1, no child/group remained.
Original receipt/ledger/log and source snapshots stay unchanged. There was no
automatic retry or source edit during execution. The exact final exit tail is
unmeasured, not asserted zero.

Root authorized only a source-only mechanical correction before a later separate
lease: invoke the same pinned ELF directly. Its ELF magic and exact expected SHA
were checked without executing it. Geometry, controls and numerical protocol
bytes are unchanged. The one-shot continuation uses fresh output/receipt/ledger
paths and at most52.577420457 new seconds, adding prior observed7.422579543s to
the original60s cumulative routine allowance. No new source-audit loop, tests,
native/frame/customer/private data or retries occurred during this preparation.

## Actual corrected geometry controls

Parent separately authorized the exact committed0f0af1e correction and new
freeze735201c0/plan8a5c75e3. Direct pinned ELF bundling exited0, the explicit TAP
run passed55/55 tests with zero failed/cancelled/skipped, and narrow TypeScript
checking exited0. Geometry, test cases and numerical protocol are byte-identical
to the independently reviewed source20dc76c. Existing source/tool guards stayed
unchanged; no extra retry, fixture or numeric-threshold change occurred.

Bundle/test/type inclusive child durations were1.202699291s/2.066653095s/
4.014237529s. Continuation ledger-close lower bound12.634875743s and terminal
post-publication lower bound12.636866298s remain distinct. Adding the retained
failed7.422579543s gives terminal-observed20.059445841s of the original60s
cumulative routine cap. Actual outer exit0 and all tracked groups/owned children
were absent after cleanup. These are honest same-process elapsed lower bounds;
the final stdout/return/interpreter exit tail is not claimed measured. Original
failed receipt/ledger/log remain untouched alongside this separate continuation.

Controls actually exercise identity and nonidentity CameraX map composition,
odd/even integer sampling and anisotropic/non-square crops, all quarter rotations
and mirror combinations, Brown-Conrady radial/tangential order and the explicit
nonzero-distortion inverse abstention. Stale/source/result/optical scope, missing
modes, ACTIVE/PRE mismatch, default/contradictory maps, small-scale consistency
bounds, unknown pose references, malicious accessors, nonfinite overflow, mutation
and no-movement-authority cases passed. These authored cases validate software
math/guards, not lens accuracy or an installed native API/binary.

The external compiled test bundle SHA256 is
daecf3af3d2dface9d60f58bc712ce58903c83956138c544d6398c0f1e7e8f66.
Only source, controlled TAP/type logs, receipts/hashes and derived metadata enter
Git. No binary, camera image, private trace or raw customer material is published.
Current Android capture events still remain UNKNOWN for this boundary until the
separate native owner supplies the required matched raw metadata/provenance.
The next implementation is that additive capture metadata slice and a scoped
consumer call retaining raw Camera2 enum values/event provenance; corrected K
alone does not grant camera–IMU, capture timing, metric pose or walking authority.

## Production shared promotion: source checkpoint before package execution

The tested algorithm is now copied without a byte change into the shared package
as android-video-calibration.ts. All55 controls are reused in the shared test
file with only framework and relative-import substitutions. The experiment and
its frozen source/receipts are untouched. A scoped adjacent MIT notice covers
only these new shared files. Root granted ownership of the explicit barrel
exports; Android-prefixed aliases avoid generic Matrix3/CalibrationDecision
public names. No native producer/controller/app wiring changed.

Source equivalence proof (not a substitute for the upcoming shared checks):

```json
{
  "production_algorithm_bytes_identical": "3ec03f48fa2e68887235859bae10bd78d169f114048315e4104c2ffc13f77544",
  "experiment_algorithm_path": "experiments/android-camera-calibration/calibration.ts",
  "production_algorithm_path": "packages/shared/src/indoor/android-video-calibration.ts",
  "original_test_sha256": "3efab35018666a9e17a76c47c483b2b3a20d64d172c7f459b4287b27da2f6e9c",
  "vitest_test_sha256": "60075baf5a163091c3a744896898b73125517d9bb16a551dec40de80001a4fde",
  "normalization": "Only node:test\u2192Vitest test import and ./calibration\u2192./android-video-calibration import; reverse substitutions restore exact original test bytes. All55 cases/fixtures/assertions unchanged.",
  "normalized_test_sha256": "3efab35018666a9e17a76c47c483b2b3a20d64d172c7f459b4287b27da2f6e9c",
  "barrel_sha256": "0b7ebf7d628ebf250585d082f82ab1c53747df41c6343c0524a4f95f4787d632",
  "source_identity_limit": "Algorithm file bytes coincide; paths, framework, source snapshot/build scope differ. Prior experiment runtime is not a production-package runtime result.",
  "production_tests_and_types": "UNRUN awaiting new root CPU lease"
}
```

Next routine lease proposal: focused55 Vitest cases with one worker plus full
shared noEmit typecheck in one<=60s serial supervised stage, using installed
dependencies only. This is a new package/framework context; old experiment55pass
does not claim those new checks already ran. Existing calibration, clock, IMU,
hardware, metric pose and walking-authority limits remain exactly unchanged.

Prepared routine supervisor (unexecuted): /tmp/walkthu-android-shared-checks.py,
SHA256f229ab006344e6f5753ab7d32fea9aedf70bcadec4d5c9f2b9fdb8e5bd9c3e2b.
Exact invocation after root lease:
`PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python /tmp/walkthu-android-shared-checks.py`.
It reuses the approved hash-bound Linux Budget/cleanup helper, verifies new
module/test/barrel pins before/after, runs exactly55 one-worker Vitest cases and
full shared noEmit types under60s inclusive, and refuses stale receipts/retry.
It creates only an ignored worktree node_modules selector to existing installed
dependencies; no package/lockfile/install changes. Actual JSON/logs remain in
external android-camera-calibration-shared-checks until sanitized results are
recorded in this report. It does not touch any frozen experiment source/evidence.

## Actual production shared checks

The production copy now passes the same55 controls in the actual shared Vitest
framework and full shared noEmit typecheck. This was a separately authorized
one-worker routine against committedcdb1b21/864caad, not an inference from the
earlier Node experiment. Both actual children exited0, all55 tests passed with
zero failures/pending, and the new module/test/barrel guards stayed unchanged.
No other tests or private/customer/native input ran in this stage.

Ledger-close elapsed16.534279881s and observed post-publication elapsed
16.537816973s are separately retained lower bounds, both within60s. The actual
outer process exited0; all owned processes/groups were absent after cleanup.
The same-process final stdout/return/interpreter tail is unmeasured. The ignored
worktree dependency selector reused installed packages without package/lockfile
changes. No experimental source/evidence was changed for production promotion.

Sanitized exact result and commands:

```json
{
  "source_commits": [
    "cdb1b21fee520bb63452a47ac0c9ae79c8067c31",
    "864caad"
  ],
  "outer_actual_exit_code": 0,
  "actual_tests": 55,
  "passed_tests": 55,
  "failed_tests": 0,
  "pending_tests": 0,
  "source_unchanged": true,
  "source_sha256": {
    "packages/shared/src/indoor/android-video-calibration.ts": "3ec03f48fa2e68887235859bae10bd78d169f114048315e4104c2ffc13f77544",
    "packages/shared/src/indoor/android-video-calibration.test.ts": "60075baf5a163091c3a744896898b73125517d9bb16a551dec40de80001a4fde",
    "packages/shared/src/index.ts": "0b7ebf7d628ebf250585d082f82ab1c53747df41c6343c0524a4f95f4787d632"
  },
  "commands": [
    {
      "command": [
        "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node",
        "/workspace/scratch/indoor-runtime/node_modules/vitest/vitest.mjs",
        "run",
        "--config",
        "/workspace/scratch/indoor-android-camera-calibration/packages/shared/vitest.config.ts",
        "src/indoor/android-video-calibration.test.ts",
        "--maxWorkers",
        "1",
        "--reporter",
        "verbose",
        "--reporter",
        "json",
        "--outputFile",
        "/workspace/scratch/android-camera-calibration-shared-checks/vitest.json"
      ],
      "actual_exit_code": 0,
      "wall_s": 4.490069888997823,
      "active_group_members_after_cleanup": 0,
      "active_owned_processes_after_cleanup": 0,
      "log_sha256": "2a739de14650818873036d8aff5de9c7e8ee97232a141ddb5811207846b59df9"
    },
    {
      "command": [
        "/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node",
        "/workspace/scratch/indoor-runtime/node_modules/typescript/bin/tsc",
        "--noEmit",
        "-p",
        "/workspace/scratch/indoor-android-camera-calibration/packages/shared/tsconfig.json"
      ],
      "actual_exit_code": 0,
      "wall_s": 11.59718975800206,
      "active_group_members_after_cleanup": 0,
      "active_owned_processes_after_cleanup": 0,
      "log_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    }
  ],
  "ledger_close_wall_lower_bound_s": 16.534279881001567,
  "post_publication_wall_lower_bound_s": 16.537816972995643,
  "cap_s": 60,
  "within_budget": true,
  "no_child_running": true,
  "evidence_sha256": {
    "execution.json": "d623858596ab2f7a2cf595d16147be125a34090a24dfbffc935562b700738f80",
    "budget.json": "a5cd13298730b52f234275dc7efdc679a046e1e70fd009239d43986abdaf57d0",
    "vitest.json": "893bb9571277cef4e842bcbd2c7998f19a87a9bebb184311228823a07a60c697",
    "tests.log": "2a739de14650818873036d8aff5de9c7e8ee97232a141ddb5811207846b59df9",
    "types.log": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  "physical_qualification": null
}
```

This validates package reuse and export typing, not native Camera2 behavior,
physical lens accuracy, clock alignment, camera–IMU binding or tracking accuracy.
Current native events still abstain until the additive producer supplies the
required source-matched metadata. Root owns that integration; this shared leaf
is now a checked reusable dependency with all movement authority disabled.
