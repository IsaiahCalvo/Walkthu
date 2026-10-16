# Executable estimator checkpoint, 2026-10-16

This checkpoint advances the actual viewer/runtime foundation; it does not
complete reliable arbitrary-carry indoor tracking. No new owner walk, paid
service/build, production merge, raw trace publication or lab/QR replacement.

## Executed improvements and retained failures

- [Basalt source build](basalt-runtime-results.md): original BSD-3-Clause
  estimator/linearization sources build and link headlessly, nine unchanged
  upstream preintegration tests plus 432 authored guards pass. A real estimator
  invocation emits 20 finite states with no visual observations; the consumer
  qualifies zero positions. State availability cannot imply visual tracking.
  A separately predeclared calibrated stereo/mono/empty feature+IMU stage is active.
- [Monocular v2](monocular-odometry-v2-results.md): temporal/rotation gates reject
  all three prior authored rotation-only false initializations. Nonplanar authored
  translation retains 17/30 poses. All 540 planned v2 public queries complete;
  untouched-for-monocular xyz returns 164/180 poses over 5.43 s, orientation RMSE
  0.945 degrees. Scale stays unknown. Desk availability drops 176/180 to 22/180;
  planar abstains. The fixed 300-second command exits 2 because six matched-v1
  planar baseline queries remain unprocessed. No rerun or threshold retuning.
- [Dense magnetic pilot](dense-magnetic-pose-results.md): actual permitted BROAD
  magnetic/optical input, 19 controls and independent review. Four informative
  verification queries all ambiguous, zero proposals; 162 missing optical rows
  remain unknown. Less than a metre of reference coverage supplies no distant
  negative support and no FPR.
- [NCLT reference stressor](nclt-magnetic-reference-results.md): fixed robot
  recording, 235,795,292 acquired bytes, 35.63-second replay. All 40 frozen-history
  verification candidates conflict with dense reference proxies; continual mode
  has 33 conflicts and one unknown. Zero of 1,297 covariance timestamps join the
  dense timestamps exactly, so graph-node scoring remains entirely unknown.
  Dense reference is source-correlated/interpolated; timing/calibration/lever-arm
  error is unknown. This is a conditional counterexample to automatic magnetic
  fixes, not a population or independently calibrated FPR. ODbL/DbCL notice and
  freely available complete alteration methods accompany derived aggregates;
  original code remains MIT.
- [Final RGB-D audit](rgbd-odometry-v2-final-audit.md) reconciles all six saved runs,
  source hashes and counts, without claiming a new residual/image replay.

## Runtime delivery and actual application gate

[Phone v0.4](phone-camera-release.md) remains live through the existing URL and
byte-identical QR, default-off camera capture with bounded summaries/status and
no images/tracks saved or uploaded. Native recording decoding, shared export and
exact aggregate audit are integrated. No additional phone publication occurred
in this checkpoint. Actual viewer page links/local persistence, manual fixes,
conditional WebXR and separate camera observations remain integrated.

[PostgreSQL fixtures](postgres-gate-diagnostic.md) now separate bounded startup
from assertion deadlines and split independent multi-database negative scenarios.
SQL, rejection/sentinel/recovery assertions and production schema/config remain
unchanged. All 17 extracted scenarios pass. Completed earlier runs have all 36
account/authorization cases passing; the latest annotation run is 37/38 because
one fresh WASM database startup exceeds its 30-second hook budget. These are
separate runs, not a combined full passing gate. SDK source already caches
compiled modules, so explicit recompilation caching is not a justified fix.

The parent is running `VITEST_MAX_WORKERS=1 timeout --signal=TERM 1200s npm run
verify:lint` on the integrated fixture source. Lint and 228 shared tests pass;
web tests are still running at this checkpoint. Exit/downstream gates are not
yet available and no full-app pass is claimed. Its final output must be saved
before handoff. This source change justifies this new full attempt; the prior
attempt was stopped 143 after old-source PostgreSQL failures.

Parent integration checks reran all 19 dense-pilot and 21 NCLT controls. Every
selected declared file hash matches: BROAD 13, initial Basalt 34, monocular v2
19 nested source/dependency entries and NCLT 16. These are current-file identity
checks, not independent reacquisition, trajectory residual recomputation, phone
execution or long-walk qualification.

## Next concrete implementation

1. Execute the predeclared actual Basalt feature+IMU driver, with separate source
   ingestion/consumption/emission watermarks and off-grid timestamp control.
   Preserve unsupported visual output, stereo-vs-mono and calibrated-vs-native
   distinctions; do not admit unsupported finite states as metric positions.
2. Connect real FAST/LK track identities to bounded current-frame VIO observations;
   an isolated adapter lane is active. Never backfill older poses using later
   observations or infer calibration/heading from pixel motion.
3. Reuse the source-verified Expo DOM transport for a bounded on-device backend
   boundary. Cloud WASM/iframe tests are not installed-Go/WKWebView proof; native
   acquisition/intrinsics/extrinsics and actual compiled backend execution remain
   separate required evidence. No live app change or mandatory paid native build.
4. Preserve the magnetic counterexamples; only a separately frozen veto/context
   qualification may follow. No retuning these same outcomes into held-out claims.
