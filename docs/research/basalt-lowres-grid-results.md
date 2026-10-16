# Lowres Basalt spatial-density variant: more features, still no continuity

The original grid was mechanically too coarse for160×120 input. A single
predeclared configuration change, grid40→11, increased the observed current ID
range from7–19 to11–74. It did **not deliver usable tracking**: only **4/941
queries (0.425%) over0.450s of a141.004s recording** passed the unchanged source
diagnostic. The fixed loss latch remained unknown thereafter. All native-qualified
counts stay zero. No grid search, gate relaxation or rerun followed this result.

## Fixed change and exact result

Original source `FrameToFrameOpticalFlow::addPoints` passes one new point per
unoccupied detector cell. Shipped grid is40, not50. Before FAST/border/existing-
track rejection,512×512 has144 cells;160×120 at grid40 has12. Existing tracks may
migrate/share cells, so12 bounds new detections per pass, not total tracked IDs.

The separately versioned scalar setting is
`round(40 * sqrt((160/512)*(120/512))) = 11`: approximate transformed cell-area
preservation with the original scalar API, not exact anisotropic axis-spacing
preservation. Nominal cell count becomes140. Border19, pattern51, pyramid levels3,
all other frontend/backend parameters and every source-support gate stayed fixed.
Generated JSON differs from original config in exactly that one numeric key.

Source/config/runtime were committed in b8e54b235646e67b95cacf013af897443719eed2
before any variant output was generated. Independent preflight rehashed220 leaves
(9 own,207 original,4 local imported helpers), checked the one-key change and six
mechanical tests. CPU was held until the prior JSfeat whole-attempt release;
no new compiler, dependency/data download, owner walk or phone change occurred.

| Fixed lowres case | Finite / selected | Diagnostic supported | Supported span | Wall time |
|---|---:|---:|---:|---:|
| Nominal entire source | 941 /941 | 4 | 0.450024s | 14.0425s |
| Empty pixels first121 selected | 121 /121 | 0 | unknown | 2.3801s |
| Frozen pixels first121 selected | 121 /121 | 0 | unknown | 3.0146s |

All three candidates and scorer exited0; wall19.437231s stayed within the separate
120s cap. All220 source/runtime/import hashes remained unchanged. No missing,
unexpected, malformed, revised or output-contract-violating states occurred. The
whole process completed before an explicit no-child CPU handoff to the unchanged
original-grid sparse-IMU experiment. There are no further variant runs.

Nominal current IDs reached30 in840/941 queries; shared IDs reached30 in449/941.
Its only supported interval began at elapsed0.750117s and ended1.200141s. At
elapsed1.350146s, shared IDs29 (current35, bbox0.28054) tripped the original
permanent continuity latch. Later445 queries recovered the mechanical feature
conditions; those remain unknown, with no same-world recovery proof or reanchor.
More points and finite states do not establish observability or continuity.

Four supported samples had translation RMSE0.039042m/max0.052433m and rotation
RMSE0.119891°. **Four poses over0.45s cannot qualify phone or whole-run accuracy.**
First-emitted-origin-only SE3 alignment and nearest-past<=20ms reference are
unchanged. First reference lag1.435275ms; supported maximum1.576135ms. No trajectory,
scale, endpoint, later-origin or restart fit was used. GT entered only after all
three candidate processes finished, never candidate input.

The nominal141.004s interval retained941 of2,821 source frames (1,880 skipped),
median150.005ms between retained source images: approximately6.67Hz under the
causal<=8Hz cap. The two controls cover first121 *retained lowres* frames,
18.001101s each; they are not the original public experiment's121 frames at20Hz.
Empty/frozen each produced121 finite states but no supported position. The
repeat/source guard remained active; these controls alone do not prove exhaustive
visual false-positive rejection or native capture identity.

This still uses the calibrated rig's original roughly200Hz IMU. Nominal actual
consumed-source lookahead median2.575176ms/max5.010913ms, maximum consumed IMU gap
5.036ms. Original10ms lookahead/20ms gap gates were unchanged. The output estimates
an older image target at the observed consumed-source watermark. Native
acquisition uncertainty, source-to-host mapping, camera/IMU calibration/build,
physical up, phone accuracy and walking direction remain unqualified. Source
rig calibration and pixel-center transform are not native Go calibration evidence.

## Exact evidence and scope

| Artifact | SHA256 |
|---|---|
| Final pre-run variant freeze | 580330f212014441966472cf8f58e251315f07ed2eb1106a4fa18608dfadba3f |
| Derived grid11 configuration | 098d186780055ecceabb13c597c6a8b769237c7d0956f3fb900a6d44d6b67792 |
| Reused executed binary | 725d8f173399d252c192d0a8f11b8e02bc2f56823331dab15ea02d8c24a78255 |
| Public input archive | 20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f |
| Actual three-case aggregate | 7823e5e46722fb9b940494de9a9e4fc09e5fd7cbda028998bfd3531be9526da0 |
| Preflight independent audit | fe11cd86809137f722633885bf3737a0ae5dc81ba54e823552f25a603765c305 |

Run62e3815a3993452bb164e843f8a0d902. Exact commands, exits, raw-output hashes,
provenance, actual intervals, delayed-output statistics and relative support spans
are in `experiments/basalt-lowres-grid/results/replay.json`; pre-reference metadata
is retained in `results/execution-before-truth.json`. Six authored tests cover
configuration identity, source-cell calculation, unexpected-grid rejection, budget
exhaustion and raw-output path rejection including other worktrees/symlink aliases.
Pre-data mechanical import-hash, notice and output-privacy amendments are retained;
none changes the method/config/gates. The later report/result metadata is outside
the frozen executable inputs. Independent final review verifies source/aggregate/
publication consistency, not a separate raw-coordinate RMSE computation.

Input is the same licensed public CC BY4 TUM-VI room1; it is **known regression
data**, not a new independent held-out evaluation after the original result.
Attribution and observed local native GPL codec-closure limits remain in the
original public replay notices/report. Native binary stays external and
undistributed, not in the app/browser/Expo bundle. Derived Basalt configuration
retains its BSD3 notice; only original harness is scoped MIT. No raw imagery,
IMU, poses, GT, coordinate rows, runtime matrices, binaries or caches are committed.
Original five-case results, grid40 configuration and independently frozen
200/100/20Hz-envelope baseline are unchanged. No app/QR/lab/production changes.

The next task is a separately declared source-graph continuity/observability
investigation, described in `experiments/basalt-lowres-grid/next-task.md`. On this known input,
spatial-density correction alone did not restore continuous supported tracking.
