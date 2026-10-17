# Sealed authored portable8-point / OpenCV5-point comparison

SOURCE ONLY. Neither the eight metadata controls nor any numerical comparison has run. The original37 bootstrap controls are mandatory. Tracking has now reported their actual33/37 failure (including both required positives); no admission exists, so this comparison remains blocked. The failure is not re-labelled as reference qualification. A justified future algorithm/control correction requires an explicit new source/plan freeze. No camera/public-reference/customer trace is read. No app, algorithm, gate, source clock, default or model is changed.

The portable algorithm remains exact c3884b55253b1a87c023a673f0aed147fe376683. This harness imports its unchanged protected fixture and initializer files only after checking their source pins. The independent reference is the already cached opencv-python-headless4.12.0.88 / OpenCV4.12.0 with NumPy2.2.6. There is no installation or download fallback. Stored selected interpreter/library hashes come from the earlier monocular-v2 manifest; current bytes/versions are unverified until a future bounded lease. These selected files are not complete transitive DSO/ABI/OS attestation.

## Fixed cohort and procedure

All ten cases contain the same60 source feature IDs and the actual fixture K `[400,0,320;0,410,240;0,0,1]` at640×480. The exact scene() helper produces the pixels; no re-created adjusted geometry is substituted. The cases are nonplanar clean, exact first12 mismatches, planar clean, planar first12 outliers, static, rotation-only, small-baseline, unrelated all60, and two separately authored fixed0.15px perturbations of the nonplanar and rotation-only cases. The mismatch/outlier transforms and seeds match the original initializer controls. The noisy variants are explicitly new diagnostics, not covered by the old37 proof. No outliers are removed before either estimator.

1. Require the actual37 source/TAP/owner/root-tool chain, including both named numerical positive tests. A worker's passed flag alone cannot admit execution. The independently observed tool event is a trusted ROOT boundary, not a cryptographic hardware attestation.
2. Generate and durably seal all600 input pairs/K and a separate authored analytic pose file. Generation imports fixtures only; neither solver runs before this seal.
3. Run unchanged portable solveTwoView on the sealed frozen pairs. Seal its full results before proceeding. It does not read the analytic pose file.
4. Run cached findEssentialMat/recoverPose on exactly those pairs/K, all600 included. Seal its outputs without reading analytic poses.
5. Only then open the analytic pose file and score each full-cohort result. Required portable positives must accept and existing degenerate cases must abstain. Both required reference positives must return a finite relative pose. No error threshold is tuned or fitted. No retry, case reselection or noisy-case promotion is allowed.

Portable RANSAC/policy remains unchanged. The reference uses fixed seed504, RANSAC probability0.999, threshold1px, maxIters1000, recoverPose distance threshold100 and one OpenCV/BLAS thread. These are distinct8-point and5-point estimators, with different masks and fixed thresholds; identical inputs do not make their algorithm identities identical. OpenCV returning a pose for a planar/static/rotation case does not qualify a portable bootstrap.

Convention: `X_current = R X_anchor + t`. Rotation error uses this camera transform directly. Translation is oriented unit direction only; analytic zero translation remains unobservable. No scale/rotation alignment, metre/up/heading error, physical camera calibration, map readiness or phone/generalization claim is made. worldFromCurrent is checked against `[R^T,-R^T t]`, not fitted to truth.

All four OpenCV E decompositions retain full-input and explicit-mask cheirality/reprojection counts and analytic diagnostics. Actual portable four support counts are retained when exposed. An early portable rejection exposes no E/four hypotheses: those remain unavailable. Independent OpenCV decomposition of an accepted portable E is labelled separately, uses all60 pixels, and cannot reconstruct the hidden original JS inlier mask or hidden rejected hypotheses.

## Execution contract (HELD)

`plan.json` binds this source, thirteen unchanged ordinal source files, the reviewed v4 owner, the scoped process observer, the exact original control plan and historical runtime metadata. It deliberately does not include itself in its own hash map. The external caller supplies its exact plan SHA and a fresh ROOT admission JSON. `released:false` requires an external lease; it is not an execution-readiness claim.

After the37 bootstrap controls prerequisite and this harness's eight metadata controls are actually admitted, the prospective comparison command is:

```sh
timeout --signal=TERM --kill-after=5 125 taskset -c 1 PYTHON -B SOURCE/run.py \
  --execute --plan-sha256 PLAN_SHA \
  --controls-admission ROOT_ADMISSION --controls-admission-sha256 ADMISSION_SHA \
  --other-growth-bytes ROOT_DECLARED_BYTES --reserve-basis ROOT_DECLARED_BASIS \
  --output /workspace/scratch/ordinal-monocular-opencv-comparison-external/actual-FRESH_UUID
```

`PYTHON` and `SOURCE` are the exact paths in plan.json. Work105s, cleanup7s, publication5s and tail3s form the inclusive120s owner cap. External timeout125s only ensures kill/reap and can never make a late result pass. Stage caps are10s input sealing,35s portable,40s reference,15s scoring. Python reference/scorer AS2GiB is virtual address space, not RSS. Node22 heap128MiB uses unlimited inherited AS for its VM. Shared forecast is own1280MiB plus explicit joint future growth under15GiB anon+shmem+kernel, OOM delta0, sample0.5s; forecast is not a kernel RSS quota. tmp floor512MiB, workspace live floor128MiB, initial workspace384MiB, total output16MiB and per-file2MiB; all outputs/temp are fresh workspace paths. No child numerical work can start before prerequisite/byte/tool checks. Actual caller terminal/exit/elapsed and all owned group/adopted absence remain necessary after the receipt. Unknown observation or cleanup failure fails the attempt.

Future pure metadata controls (unrun): create a fresh workspace fixture directory and run the pinned stdlib Python with CPU1, AS128MiB,30s child/35s whole and an independently admitted128MiB growth forecast plus joint reserves. Command: `COMPARISON_TEST_FIXTURE_ROOT=FRESH_WORKSPACE_DIR PYTHON -B -m unittest discover -s SOURCE -p test_seals.py -v`. Exactly eight methods, no numerical module import, no skip. This is a prospective command, not actual guarded completion evidence.

Only sanitized aggregate counts/errors and byte inventories may enter Git. Pixel pairs, analytic pose matrices and per-feature reconstructed outputs stay external. An eventual completed comparison is authored software geometry evidence, not sustained tracking, an Android execution or a learned/public-data result.
