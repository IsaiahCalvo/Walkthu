# Actual solver-budget comparison

All16 cases and1220 source queries completed in399.677418s/900 on logical CPU2.
The strict gates stayed unchanged. The16-attempt variant moved both frontend
methods past their first8-attempt solver failures, then both lost conditional
tracking at the same source frame158 because FB-consistent tracks became scarce.
This improves this bounded software regression; it does not deliver a long walk.

| Frontend | Maximum attempts | First201 candidates | Candidate indices | First loss | Reason |
|---|---:|---:|---|---:|---|
| Canonical baseline | 8 | 106 | 34–139 | 140 | Optimizer exhausted without convergence |
| Canonical baseline | 16 | 125 | 33–157 | 158 | Pixel-flow support retired |
| Quota60 | 8 | 109 | 34–142 | 143 | Optimizer exhausted without convergence |
| Quota60 | 16 | 125 | 33–157 | 158 | Pixel-flow support retired |

All four independent first101 prefixes exactly matched101/101 logical records,
including source/consumed clocks, identity, graph, solver and candidate poses;
only the four declared host receipt/emission timing fields were excluded. All
four cells had identical input digests for each case. All8 empty/frozen controls
completed with0 candidates and actual source-poison retirement. The first201
and independent101 spans overlap; their candidate counts are separate experiments,
not additional unique trajectory coverage.

## Exact first-loss evidence

Original8 reproduces prior sealed losses140/143. Both have complete observer
metadata and no clock/order/drop faults, positive visual support, but actual
finish converged=false/terminated=false after8 attempts (0/1 rejections).

At158, baseline16 has previous44, forward43 and FB-retained17 (ratio.38636).
Quota16 has previous60, forward59, retained27 (ratio.45). Both are below the
unchanged.5 frontend ratio and30 original support requirement; the adapter emits
no current observations. Kernel current/persistent counts and bbox are0,
support_lost=true, pre/post graph counts0. Raw source_valid=true describes the
accepted image/source contract and does not override lost tracking. The solver
actually converged/terminated: baseline5 attempts/2 rejects; quota6/2. Thus this
first failure is not solver exhaustion. Last157 candidate lineage is32/34 with
3 supported transitions. No later observations restore the sticky lost provider.
No current mature-lineage value is inferred after an earlier rejection gate.

The actual finish histogram reaches16 attempts in both new cells, confirming the
inclusive7→15 runtime factor. Every other original config byte is unchanged.
No tolerance, ID/count/coverage/landmark transition, source clock, revision,
registration or recovery policy changed. No app/default asset changed.

## Inputs, evidence and limits

Source checkpoint b9527db; plan SHA256
5ada39f161240e8cf3c5908458939748d1c1eb04a2c4781b3442e1fb947bec7f.
Actual observed module922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f,
host8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223.
The provided original config is exact3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d.
The same author-corrected public TUMVI room1 inputs,320x240 INTER_AREA transform,
provided DS/pixel-center calibration and exact paired IMU through first-later
sample were used. The prior archive/index/rights/source pins remain in plan.json;
no download or ground-truth read/selection/score was performed.

Actual13 authored controls passed9.788145s/120:7 Python and6 Node tests, preserving
exact config bytes, inclusive budget, full/missing/extra prefix denominators,
calibration math and exact pre-call ABI snapshots/failed-write suppression.
Their receipt SHA256 is2c3afdccb7643e59ce1da0276c820e2c8111d4b4f87430d2e5a496509fd688ad.
Control publication9be807aca8ee6bfa3a78fe6a1375253f1d7516e038e53d92f1716816331da9f6.

Numerical external directory:
/tmp/walkthu-basalt-iteration-budget-external/d3042135-8c46-4f7d-8cc3-7cbd7532a65b.
Receipt ID d9f6d13c-74f4-41c2-95e8-f92928eeecae, SHA256
908a439078f77cc3333d93784e05689c97a6a2aeff837282f84726725b4d52c0.
All53 source/runtime pins match before/after. Every case/final owned-child list
is empty; an independent exact-module /proc scan found0 active Node/producer/
supervisor processes. Post-seal metadata extraction took5.498502s/30 and made no
subprocesses or numerical replay. Its output SHA256 is
5db0cf9ae400d6507e0355414f99f81d28ddd758c98987634ec7c81a8608f912.

The supervisor receipt,16 small summaries, sanitized metadata and133 external
file identities are committed; raw frames, IMU/observations/poses and ABI tapes
remain external. The21-artifact noncircular publication manifest is
306d58b079a1a03fba99f51417d31e756e64ab5fc270ffd4961dcd2c938b166c.
The frozen source protocol/plan saying UNRUN records its pre-execution state;
this separate actual report/receipts establish completion. Prior573.686s failed
long trial and5.106s disk-preflight failure are retained in their original folders.

Every new case has an exact bounded external pre-call ABI tape with actual
calibration/config strings, scope, returned handle, source_valid and ordered
attempted commands. Complete footer is required. The original7 nominal baseline
tape SHA256 is afdf6219a44239caf3cab7717f7ac0e7658d8b679a0cd5804a31269d1bdabc0a
(1,231,617B); original7 quota tape is
3e3b9dcc37814ba064b99f0df09b603908c2dc26d31fa98047bd663fedfc89ae
(1,273,512B). Each has2403 attempted calls: create1,IMU1999,camera201,pump201,
finish1. Internal host.dispose is separately identified, not reconstructed.
These permit the separately frozen O3 parity investigation; config15 tapes are
an independent algorithm factor and must not be passed as original7 evidence.

Root checks onCPU0,1 and native compilation onCPU3 ran concurrently. Tape and
source hashing costs are included. No mobile/browser900/1000/250ms responsiveness,
hardware accuracy, physical gravity, walking direction, floor or carry-heading
qualification follows. Runtime consumer calibration/model assumptions remain
conditional and unmeasured. No world/registration resumes after a loss.

Next bounded implementation: inspect the real licensed JSfeat LK initial-flow
API and feasibility of calibrated causal gyro-rotation seeding. This must use
actual clock/extrinsic/projection semantics, never guessed walking direction or
relaxed current gates. Current native120-square results are a separate profile
and cannot borrow the320x240 availability here.
