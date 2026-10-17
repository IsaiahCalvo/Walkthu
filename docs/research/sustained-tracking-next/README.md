# Next sustained-tracking experiment: reuse the original Basalt frontend

The next implementation is an independently declared **original Basalt normalized
patch SE2 frontend feeding the current ordinal camera tracker**. Keep the actual
FIRST0–200 virtual320 pixels/K, six-point PnP24, geometry and future-view insertion
unchanged. New ownership: `experiments/basalt-feature-to-ordinal/**`. No app default
or geometry policy changes. This is a relative-camera experiment, not the MVP.

Partial60 has three poses172–174. At175,23/45 old-map IDs disappear;27 current
features contain22 mapped points in four image cells. Low12 passes count but stops
at the six-cell veto before DLT/RANSAC/refinement. Neither motion blur nor deficient
pose rank was measured. Six cells and24 matches are engineering guards, **not
owner requirements or a mathematical impossibility proof**. Quota80 yielded only
two poses, so another capacity sweep has no supporting result.

`BasaltFrontendClient.call` already exposes full six-float affines and original
IDs including0, raw source-ns strings, scope and ordinal. Its original Flow uses
normalized patch intensity, SE2 rotation/translation and forward/backward recovery;
JSFeat currently uses translation-only LK. Reuse the whole frozen mature frontend,
not individually tuned grid, pyramid or recovery thresholds. A new owner withholds
new detections until their next actual successful flow, preserves full raw state,
never relabels its quality as JSFeat LK and never truncates output to fit80. Raw
source-clock sidecars remain distinct from the ordinal geometry's null capture
clock. Repeated pixels retire to unknown, preserving recording freshness uncertainty.

The compiled WASI module is3,271,389B, SHA256
`fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9`.
Its historical `/tmp/.../frontend.wasm` is now missing. The independently hashed
existing APK asset copy remains available under `/workspace/scratch/native-worker-assets-external/owned-worker-packet-materialize-v1/assets/apk-assets/walkthu-generic-flow-assets/frontend.wasm`.
No compile or install is needed. Existing `wasi/host.js` and `wasi/client.mjs` are
actual executable interfaces; authored160/240 pinhole profiles previously worked.
The new adapter now has10 authored controls PASS (Bash1.60s), including actual
module translation/exposure36 continued points,1° rotation35 and blank0. Actual
SAME305 PASS (Bash17.10s),503 heldpins, full101 causal equality,305 original
pixel/header/K comparisons, empty/frozen0poses and owned groups absent/OOM0.
Availability is a negative result: seed96→13124points, ONE pose132, lost133 with
23/24 mapped matches despite33 continued features. No point is inserted. Frontend
remains observed all200 later nominal reads and has54 continued features at175.
Counts/spread/rank are not interchangeable;133 fails before geometry/spread checks.
Proofs and raw external inventory are in `experiments/basalt-feature-to-ordinal/results`.

Original native/old WASI pipelines reported168 conditional positions on a DIFFERENT
INTER_AREA/DS raster and VIO backend. Those are not outcomes on current virtual
pixels. Native/WASI numerical parity remains FAILED25/48 packets under original
criteria. Preserve that label. Full VIO at an old slow frame spent7.3ms in Flow
versus579.5ms in backend camera/pump, with scheduling uncertainty; reusing only Flow
does not inherit either old availability or phone latency. Source files, licenses,
prior evidence and exact new module availability are pinned in `review-inputs.json`.

Basalt is BSD3; extracted OpenCV scalar FAST is Apache2 plus Rosten BSD3; wrappers
are MIT. Retain existing notices and host dependency notices. No proprietary SDK,
GPL solver adoption, paid service, customer document or new phone walk is needed.

Bounded qualification: meaningful authored ownership/ID/clock/reset/repeated/blank,
rotation/brightness/translation and adverse correspondence controls, plus exact
source invariance, ≤45s/512MiB. Then one SAME305 run (201+fresh101+empty1+frozen2),
≤180s/1GiB CPU3, exact original image/header/K parity except new declared processing,
full feature/geometry causal prefix equality and no negative poses. Raw pixels,
coordinates, affines and poses stay external. Report seeding, retained mapped IDs,
coverage, independent births, loss and all unknowns; no GT tuning or favourable start.

## Conditioning assessment (separate shadow investigation)

`solveFixedMapPnP` rejects occupancy before `fitDLT`/`linearize`. At175 its design
singular spectrum, refined pose and normal matrix are therefore UNKNOWN. A genuine
conditioning investigation can run a separately labeled, non-authoritative shadow
solver that observes both occupancy vetoes but keeps all other guards and records
normalized design/pose Jacobian spectra. This would be a distinct experimental
graph, never a canonical acceptance or silent six-cell relaxation.

Use unit-balanced, whitened residual Jacobians; naive Hessian condition numbers mix
gauge translation and radians and change under map rescaling. Ceres2.2 primary
covariance documentation specifies `Jᵀ S⁻¹ J`, full-rank/inverse versus pseudoinverse
and similarity-gauge treatment. Current map points are themselves uncertain and
correlated, so fixed-map unit-pixel covariance is conditional, not physical error
bars. A tiny covariance cannot reject coherent wrong repeated constellations: the
existing authored12/24 adverse case fits the wrong pose on consecutive frames.

Before replacing an occupancy rule, independently authored held-out scenes must
test four-cell well-conditioned geometry, six-cell degenerate depth, collinear/
planar cases, anisotropic pixel noise, coherent wrong associations, and map-scale/
image-grid translation invariance. Predeclare dimensionless conditioning/error
criteria from those scenes before reading175 shadow outputs. No candidate threshold
is justified by current175 alone. The current proposal changes the frontend first;
there is no demonstrated immutable capture limitation preventing that cloud test.

## Preserve the stronger existing full-VIO route

The camera-only experiment above is not evidence to replace full Basalt VIO.
`docs/research/iteration-translation-score.md` records125/201 conditional positions,
6.20s/1.287m eligible public-reference path,7.440mm RMSE for baseline16 and4.762mm
for quota60x16, with43 unknown tail queries retained. The fixed first-candidate
alignment uses reference orientation unavailable from one user tap. This is real
short conditional public-rig translation evidence, substantially stronger than
one or three unscored arbitrary-gauge monocular poses. Same source indices do not
mean same photometry/camera/IMU evidence; old AREA/DS+IMU and current virtual320
camera-only pipelines are distinct treatments.

Full VIO should remain the preferred algorithm when current capture supplies
camera calibration, exact frame acquisition clock and camera/IMU synchronization/
extrinsics. Current Go57 source exposes no acquisition timestamp/intrinsics/frame
counter through its camera API, and browser/RN sensor receipts cannot fill those
unknowns. Android Camera2/native capture providers already exist; authored current
metadata/model packets reach real frontendfd775+generic backend321a in software.
Their unmeasured engineering priors and actual-device qualification stay explicit.
There is no general claim that Android cannot supply the required evidence.

The same offscreen WebView/Worker work can host the existing
`createGenericOriginalFlowNativeFactory` and `createOriginalFlowInputAdapter`,
retaining verified local assets, raw IMU bracketing, profile/context identities,
accepted-support/convergence policy and poisoned retirement. This does not require
rewriting VIO or feeding camera-only ordinal receipts as acquisition timestamps.
Old browser runs completed305 and168 conditional candidates under rolling policy
but FAILED UI250 despite all RPC900/frame1000 deadlines passing; the max frame's
backend579.5ms was measured, not attributed solely to computation. No physical Go
or Android timing guarantee follows, and the current recording worker is not yet
full-VIO qualified merely because it isolates the JS solver.

Concrete integration task: reuse current isolated-worker ingress with an explicit
capability-selected full-VIO factory (no automatic fallback authority). For provided
rig cloud replay use existing `worker-source-v3/createPublicFlowPipeline` with its
actual provided files/source ns and659 identity. For current Android use generic
`createGenericOriginalFlowNativeFactory`321a and `createOriginalFlowInputAdapter`.
Do not relabel public TUM VI packets as acquired Android Camera2 packets. Run the
existing sealed raw camera+IMU/ABI tapes through the public worker and require
full numerical/source/continuity equality, full101 causal prefix, negative retirement
and main heartbeat responsiveness. Then join an available actual native provider
to its current model/clock contract; Go's missing fields remain unavailable. Keep
camera-only as a separately labeled degraded capability and never claim it equals
the stronger125-position public benchmark. No additional phone walk is required
to build and replay this integration.

The authorized fixed SE2×EXISTING support12 cross-ablation now actually PASS305
(Bash5.71s):14/201 poses132–145,0.650s, six independent third-view insertions. This
establishes actual component interoperability and improves camera-only availability,
while remaining shorter/weaker than full VIO. At14620 mapped points fail the existing
six-cell guard with5 cells; rank/refinement were not executed. All305 sealed inputs,
133 unaffected canonical outputs and fresh101 full causal outputs are exact;
negatives0poses,51 heldpins, groups absent/OOM0. Known coherent wrong-ID acceptance
from the inherited12/24 authored controls is retained. No default/gate change.
