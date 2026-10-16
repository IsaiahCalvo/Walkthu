# Basalt solver termination and retained state

Maximum damping here follows rejected, cost-increasing trial steps. It is an explicit upstream nonconvergence outcome. No numerical correction or permission to recover a lost provider is established by this investigation.

## All 601 frames, including the lost suffix

| Native raster, grid40, config15 | Warmup | Converged | Budget exhausted | Maximum damping |
|---|---:|---:|---:|---:|
| 240 square | 4 | 583 | 4 | 10 |
| Exploratory 480 square | 4 | 593 | 2 | 2 |

The 240 provider first loses eligibility at index 80: persistent support 27 is below 30 and the solver exhausts 16 attempts. Its 520 later frames include 515 converged and five maximum-damping outcomes. The 480 provider loses at 308 with maximum damping; 309–463 converge, 464 reaches maximum damping, and 465–600 converge. All 1,202 recorded outputs passed the checked target/consumed/available clocks, finite/revision/source contracts. All reported linearizations are numerically valid, with no increase between consecutive outer-loop mixed costs. That does not certify physical accuracy, geometric observability, or recovery.

Exact category ranges, histograms and source hashes are in `experiments/basalt-solver-health/results/all601-solver-metadata.json`. The metadata projection took 1.356s/120 and five authored protocol controls passed. No reference trajectory was read by this lane. Separately communicated GT-based development score aggregates arrived after this causal method was frozen; they were not used to select frames or change equations, gates, tolerances or seeds.

## Actual upstream state and convergence semantics

Pinned upstream `0f3b2b52c807f70ff4e2973ce253c73329eea7bc` and the compiled 659 observer source agree. Rejected trials invoke backup/restore for frame states, frame poses and landmark direction/inverse-distance. Earlier accepted steps remain. This is not a rollback of the whole frame, new triangulation or later marginalization. `optimize_and_marg` still marginalizes and `measure` publishes the retained state. Emission revision 0 is not a state-restoration certificate.

The LM acceptance test requires positive predicted decrease and positive actual relative decrease. Only an accepted step can converge through the 1e-6 cost or 1e-4 increment tolerances. A rejected step is restored, damping increases, and exceeding maximum lambda produces `converged:false, terminated:true`. Exhausting the inclusive config15 budget gives 16 attempts and false/false. Neither outcome is reclassified as converged here.

Graph PRE is before triangulation/optimization; POST follows optimization and marginalization. They are not matched per-iteration inlier sets. VIO outlier filtering remains TODO. The mixed visual/IMU/bias/prior cost is not pixel health. The `vio_use_lm:false` flag does not disable this implemented loop.

Lambda resets each frame, while lambda_vee resets only after accepted steps. Although that retained history warrants care, all 12 maximum-damping frames in the 601 records contain at least one accepted step. No lambda_vee fix is justified by these observations.

## Implemented and executed causal diagnostic

The original 659 wrapper unconditionally forces `vio_debug=false`; changing only the runtime file cannot enable its existing EVAL diagnostics. The new research wrapper changes that clamp only under `WALKTHU_SOLVER_DEBUG`. All 15 numerical objects and the original bridge are reused unchanged. Relinking the old wrapper reproduced the original 659 module byte for byte before compiling the new wrapper. No numerical equations, provider gates, app settings or release assets changed.

The new module SHA256 is `060d48b8576e401693cb7cbdd53e25b7c2f78a607bed6e034fa294bc2ee568b8` (4,658,690 bytes). Its build completed in 111.688s/600, with exact SDK verification, nine source controls and five actual module controls: import/export identity, debug-off suppression, debug-on EVAL with empty vision unqualified, invalid-source poisoning and clock rollback failure. Source postchecks passed; no owned children remained. SDK/math flags and hard-fail imports remain as originally declared.

The frozen test replays exact pre-call ABI tapes for the first 310 chronological cameras of each raster, including actual source clocks and IMU calls. Only the debug flag changes. All 620 outputs match the original recorded numerical output, excluding only the declared host receipt/emission fields and JSON signed-zero representation. No nonzero numerical tolerance is allowed. Original EVAL logs are assigned to actual pump indices and their step/rejection counts checked against observer finishes. Real source/clock failure controls remain unchanged.

Actual replay completed in 44.360s/600 (postpublication checkpoint 44.362s), tool exit 0, CPU affinity 3, source/input postchecks passed, all groups absent and owned list empty. Both 310-frame prefixes completed and disposed successfully. This is an offline diagnostic, not a browser latency or phone qualification.

| First 310 frames | Converged | Budget exhausted | Maximum damping | Accepted trials | Rejected trials |
|---|---:|---:|---:|---:|---:|
| 240 square | 293 | 4 | 9 | 1,149 | 223 |
| 480 square | 303 | 2 | 1 | 1,077 | 59 |

Both include four warmup frames. All 282 rejected trials have negative actual f_diff and positive predicted l_diff; none are INVALID or nonfinite. Of those, 173 have a rounded increment norm below 1e-4. Every maximum-damping final trial in this prefix has a small increment and increased actual cost. At 480 index 308, the original rounded log reports f_diff −1.6184e-4, l_diff 0.064210 and increment norm 1.27e-6. Its maximum-damping finish remains false/true with nine trials/seven rejects. Small size alone cannot bypass the source's acceptance test.

These logs distinguish cost increase from model-invalidity/nonfinite solves; they do not locate the responsible visual, IMU, bias or marginal-prior component. Two maximum-damping frames outside the first 310 (240 index 359, 480 index 464) have metadata only. The actionable next causal extension is to record those existing cost components before/after the same trial and verify restoration at a fixed rejected state, with unchanged equations and exact baseline output parity. Do not increase tolerances, accept rejected steps or revive providers from this rounded diagnostic alone.

## Preserved failures and evidence

Three earlier attempts remain in `history/`: a 7.764s replay failed on live −0 versus persisted JSON 0; a 7.004s replay matched five outputs before exposing the forced debug clamp; a 22.613s build stopped before new compilation because the original relink output basename changed the WASM custom name section. Repairs preserve all nonzero output comparisons, remove only the research debug clamp, and use the original `reactor.wasm` basename so whole-byte equality remains mandatory. They are separate failed attempts, not included in the successful phase timings.

Safe receipts, scalar aggregates, control logs and external file hashes are in `results/debug-causal-prefix/`. Raw poses, EVAL stdout/stderr, exact step traces and ABI tapes remain external. `summarize_trace.py` makes a bounded post-seal scalar projection in 0.684s. Exact separate outer inclusive stopwatches are unavailable; reported timings are actual supervisor/checkpoint measurements. No GT fitting, physical accuracy, floor, heading, hardware or recovery claim is made. Existing sticky loss and all 30/30/.05/8/3 gates remain unchanged.
