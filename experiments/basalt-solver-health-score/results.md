# Raw solver convergence and position error after strict provider loss

The single postsealed diagnostic completes in **4.545193445s/180s**, with 16/16 synthetic controls passing, both complete 601-row input streams admitted, frozen source and input hashes unchanged, exit 0 and no remaining scoring process. Source was committed as `97aea234` / freeze `27267b9e…` **before this lane read either pose stream or the reference**. No estimator, frontend, image, Worker or native process was rerun.

These are raw 659 solver poses, **not eligible provider positions**. All strict waiting/conditional/lost states remain unchanged. GT had already been exposed in development; the published eligibility/solver counts were known before scoring. This is neither held out nor blind.

## Fixed scope and denominators

Each profile retains all 601 queries, raw poses and reference associations. Each uses one fixed first-eligible SE3 anchor with reference position **and orientation**, scale 1, then its full predeclared suffix through 600. Reference orientation is unavailable from one physical position fix. No later fit, scale, reanchor, top-k selection, missing-pose fill, alternative fix or candidate revival occurs. The two profiles have different anchors/suffixes; the table is not a profile ranking.

| Declared profile | All601 provider waiting / conditional / lost | All601 solver warmup / converged / budget / max-damping | Fixed scored suffix | Scored / unknown |
|---|---:|---:|---|---:|
| tracking240 | 79 / 1 / 521 | 4 / 583 / 4 / 10 | 79..600 | 522 / 0 |
| exploratory480 | 34 / 274 / 293 | 4 / 593 / 2 / 2 | 34..600 | 567 / 0 |

Tracking240's only eligible row 79 is the forced alignment anchor, so it supplies no independent eligible-position error sample. Strict loss starts at 80 with a budget-exhausted solve. Exploratory480 is eligible34..307 and first loses eligibility at 308 with maximum damping. The raw solver continues emitting all 601 poses in both cases. Revision0 binds emission revision; it is not a full optimizer-state restore certificate.

## Position error under the unchanged single alignment

All distances below are millimetres. The fixed suffix statistics exclude the forced anchor in the RMSE column; the complete aggregates also preserve anchor-included statistics and every empty/unknown category.

| Profile / fixed scope | Rows | Position RMSE | Maximum error | Error at 600 |
|---|---:|---:|---:|---:|
| tracking240 suffix after forced anchor | 521 | 52.036 | 106.979 | 106.353 |
| tracking240 strict-lost AND solver-converged | 515 | 52.270 | 106.979 | — |
| tracking240 strict-lost AND max-damping | 5 | 27.153 | 60.647 | — |
| tracking240 strict-lost AND budget-exhausted | 1 | 2.905 | 2.905 | — |
| exploratory480 suffix after forced anchor | 566 | 21.616 | 56.658 | 55.702 |
| exploratory480 strict-lost AND solver-converged | 291 | 28.081 | 56.658 | — |
| exploratory480 strict-lost AND max-damping | 2 | 10.622 | 12.005 | — |
| exploratory480 strict-lost AND budget-exhausted | 0 | null | null | — |

At tracking240 loss 80, position error is 2.905mm and the consecutive raw step is 2.387mm. At600 the error is 106.353mm: error-norm growth after loss is 103.449mm. Across all 521 lost rows, adjacent vector step-error RMSE is 2.525mm and maximum 7.861mm; raw-step maximum 78.649mm and reference-step maximum 79.258mm.

At exploratory480 loss 308, position error is 12.005mm and the raw step is 64.566mm. At600 the error is 55.702mm: error-norm growth after loss is 43.697mm. Across all 293 lost rows, adjacent vector step-error RMSE is 2.565mm and maximum 8.000mm; raw-step maximum 77.307mm and reference-step maximum 79.258mm. Consecutive steps are assigned to the current row's category even when the preceding row belongs to a different category. No threshold was selected to label a step as a jump.

Solver categories occupy different times; their RMSEs do not rank solver behavior or attribute error causally.

The results distinguish numerical convergence from both positional error and provider eligibility. Accumulated error persists among post-loss converged outputs. Strict loss is not a claim that raw pose emission stops, and convergence does not revive the provider. These oracle-aligned development numbers establish no prospective recovery policy, field accuracy, physical up, walking heading, arbitrary carry, native phone MVP or whole-building qualification. No 480 phone output profile exists.

## Evidence and limits

`results/completed/aggregate.json` contains all fixed suffix/solver/provider/lost×solver statistics, full601 category counts, pre-anchor counts, zero/missing denominators and forced-anchor exclusions. Exact argv, source/input before-and-after hashes, caps, controls, child/outer observations and no-process proof are retained beside it. `external-inventory.json` binds the saved per-query state/error traces, which stay external with original raw poses and reference; none is copied into Git.

The native producer's sealed operational result remains complete 1410/8 with source guards/cleanup, while its **exact independent producer outer wall remains null**. The scorer preserves that timing limitation. Source metadata snapshots bind direct `T_w_i.translation()` / WXYZ serialization from actual 659. The reference CSV already describes the IMU body; no camera extrinsic lever arm is applied a second time. Closed reference brackets are <=20ms with no extrapolation. Raw camera/IMU source clocks are exact author-common int64 nanoseconds, not a measured native-phone-to-host clock mapping.

Reference: TUM-VI room1, CC BY4.0, [dataset source](https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset). Provided public calibration and floor-nearest raster approximation are not Android camera calibration. No app/provider policy, defaults, thresholds, native source, production, lab, QR or inbox changed.
