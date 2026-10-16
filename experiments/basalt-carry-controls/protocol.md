# Frozen ideal carry/heading controls using the actual Basalt estimator

Freeze before generating any input/truth rows. No new sensor dataset, download,
phone walk, app/QR/deployment changes or estimator compilation. Reuse read-only
original native authored candidate `basalt_authored_estimate`, SHA256
`dc95f80ce50e539f76c242123d8353b38e2be1fe07ae1d11fadd36847702ace6`,
original shipped tumvi_512 DS calibration/config and pinned NumPy2.2.6 venv.
Candidate source/observer/build provenance remains the earlier authored lane.
It accepts events/calibration/config/output only, never truth or this motion
generator. Do not change original generator, estimator, optimizer or results.

New standalone Python generator, scorer and bounded runner live in this folder.
No native compiler is needed. Before run parent reviews this protocol and source
guards. Total candidate execution cap120s; each case<=20s within the remaining
total. Generation<=180s total, input/truth/output disk<=256MiB, no stale outputs:
fresh external run-ID directory/pending receipt, exact input/source/binary hashes,
process-group timeout and explicit nonzero/partial/missing/failed states.
No trajectories, feature rows, images or compiled binaries go into Git.

## Fixed source and geometry

Same exact authored nanosecond source as existing generator: IMU from1000000000ns
at200Hz through index1201; camera121 frames at1002500000+i*50000000ns (20Hz).
Include the IMU sample beyond the last camera. Preserve actual consumed watermark
and host emission/receipt separately; expected off-grid lookahead2.5ms. Source to
host mapping/null native build remain unknown; no target-time-only claim.

World gravity g=(0,0,-9.81)m/s². Pose is T_world_IMU, extrinsic T_IMU_camera;
world camera=T_world_IMU*T_IMU_camera. First1s stationary. For u=max(t-1,0),
straight position x=.25*(u-sin(u)), y=z=0; velocity .25*(1-cos(u));
acceleration .25*sin(u). Independently rotating phone uses s=u/5 clipped[0,1],
S=10s³-15s⁴+6s⁵ and dS/dt=(30s²-60s³+30s⁴)/5. Yaw ψ=A*S,
roll φ=B*S; R_world_body=Rz(ψ)Rx(φ). Body gyro=(φdot,ψdot*sinφ,ψdot*cosφ).
Calibrated specific force=Rᵀ*(a_world-g). Invert exact shipped affine calibration
calibrated=(I+M)*raw-bias; assert reconstruction. No arbitrary repeated correction.

Static world landmarks: six signed coordinate faces in the initial camera0
optical frame, depths4/6m, seven×five grids with tangential coordinates
.2*(ix-3)*depth and .2*(iy-2)*depth;420 landmarks total. Transform through original
T_IMU_camera0 once. No map walls/AI/features learned from truth. Stable exact IDs
and noiseless DS subpixel projections (12px image margin) are ideal frontend
observations, never phone image evidence. Projection formula/source-domain guard
must match unchanged upstream DoubleSphereCamera; independently check unprojection
ray reprojection and rigid-camera transform closure before estimator execution.

## Ten fixed cases

1. stationary-yaw: position0, yaw amplitudeπ/2, roll0.
2. stationary-roll: position0, yaw0, roll amplitudeπ/3.
3. straight-fixed: straight position, no body rotation.
4. straight-yaw: straight position, yawπ/2, roll0.
5. straight-yaw-roll: straight position, yawπ/2, rollπ/4.
6. co-rotated-basis: same physical camera/world motion as5, new body basis Q=Rz(π/2)
   mapping new body into old. R'=RQ, f'=Qᵀf, ω'=Qᵀω, T'_body_camera=QᵀT_body_camera.
   Rotate bias vectors Qᵀ too, assert shipped scale matrices zero/isotropic noise;
   retain exact source times/intrinsics. Truth body rotation changes by Q; world
   position/camera rays must stay invariant. This is a basis control, not a second
   independent physical walk.
7. wrong-gravity: case5 visuals/truth but force uses Rᵀ*(a_world+g).
8. wrong-frame: case5 visuals/truth but force=(a_world-g) without Rᵀ.
9. empty-visual: case5 IMU, every visual list empty.
10. lost-visual: case5, visual lists empty from camera index60 onward.

Cases7/8 intentionally violate the declared calibrated source physics. Independent
reconstruction guards must detect them. Record finite states and raw mechanical
support unchanged; do not assume Basalt rejects these inputs or claim a deployed
app can detect wrong conventions from truth. Their qualified simulation count is
zero regardless of plausible output; this is distinct from the candidate's
reported mechanical support count and from native qualification (always zero).

## Independent guards and predeclared pass/failure thresholds

Before execution: finite orthonormal SO3/det1<=1e-10; numerical central difference
of R vs analytic R*hat(gyro) and position derivatives<=1e-6 (exclude clip joins);
raw affine reconstruction<=1e-10; positive force reconstruction to world accel
<=1e-9 and negative convention violations>1m/s² at some retained sample;
camera/world transform closure<=1e-10, DS unproject/reproject<=1e-7px and bearing
direction<=1e-9. Paired case5/6 projection/world-camera equality<=1e-9. Preserve
guard failures; no estimator run when generator calibration/projection guards fail.

Scorer opens truth only after candidate exit. Single first-emitted-origin
alignment using its exact source target, never later restart, fitted endpoint,
scale, global trajectory rotation or trajectory fit. Mechanical gates remain
original: finite, valid monotonic source/capture/frame,30 current/persistent IDs,
bbox area>=.05, no latched loss, consumed target..target+10ms, revision0.
Independently recompute support and expose all121-query/missing/unsupported
denominators. Any missing/malformed/clock/revision violation is retained failure.

Positive cases1..6: >=100 mechanically eligible/scorable states each; maximum
position error<=.10m, maximum rotation error<=5deg. Stationary1/2: maximum aligned
translation from origin<=.05m and zero available travel-direction windows.
Travel direction is atan2 of estimated XY displacement over trailing500ms only,
using10 consecutive camera intervals all mechanically eligible, distance>=.025m;
otherwise unknown. No phone-yaw substitution and no walking-state claim.
For moving3..6: at least20 scored direction windows whose truth displacement is
>=.05m; median angular error<=10deg, maximum<=20deg; yaw-vs-travel separation>=30deg
in at least10 windows for4/5. Preserve all available/unscorable/low-motion windows.
Pair5/6: >=100 matching eligible queries; maximum world-position difference<=.05m,
canonical original-body rotation difference<=3deg after removing Q from6.

Negative7/8: invalid source convention must be detected, zero qualified simulation
and native positions; retain raw mechanical/numerical outcomes as diagnostics.
Empty9: zero mechanical/qualified states. Loss10: zero mechanically eligible states
at/after index60 and no direction window spanning/following that loss. All cases:
native-qualified positions0, no source-host mapping/physical-up/carry accuracy.
Thresholds are fixed before any generated inputs/results; no post-result tuning.

This stage tests actual estimator/control plumbing with ideal calibrated feature
IDs and independently rotating phone geometry. It neither observes pedestrian
walking nor qualifies real carry, native camera clocks/calibration, monocamera,
phone hardware, floor, indoor accuracy, image frontend or cloud/Go deployment.
The next task is actual image/source synchronization and calibrated carry-data
validation, preserving these controls and failure cases rather than rewriting them.
