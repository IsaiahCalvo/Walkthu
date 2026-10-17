# Optional 320 capture source audit

Scope: independent read-only review of the root's uncommitted optional output
profile change in `/workspace/scratch/indoor-streaming-tracker`, based on the
`265ed171` integration tree. No tests, builds, numerical modules, camera input
or replay were executed in this audit. The implementation owner owns validation
and all source changes. This document does not claim phone accuracy or native
readback qualification.

## Finding before correction

**P2: the summary decoder permits output-grid changes inside one capture epoch.**

Reviewed `packages/shared/src/indoor/phone-lab-camera.ts` SHA256:
`3f0809acc015c6555309ea3be664666438593076c3134282c246cb7c06ca3577`.
At lines136–138 each observation independently accepts either the160×120 grid
and its UV formula or the320×240 grid and its UV formula. At lines145–148 the
same-epoch check holds only clock/read counters. At lines160–161 the accepted
state stores ordinal, receipt and read count, with no held output grid.

A valid160 summary followed by a valid320 summary with the same epoch/frameId,
advancing readAttempts/callbackSequence/receipts and valid summary counts passes
those source conditions. This merges different output coordinate frames under
one source identity. The real pipeline binds a profile at construction and
allocates a new capture epoch when the React effect replaces that pipeline; it
cannot legitimately emit this transition inside one epoch.

Required correction: hold the accepted grid for the current capture epoch;
reject a same-epoch dimension/profile change before mutating accepted state.
Accept a profile change under a fresh legitimate capture epoch. Add sequential
regressions for both directions, and retain the original profile after a rejected
change. Root acknowledged this finding and is implementing the correction.

This is a source-derived finding, not an executed regression result. The audit
will separately record source review of the correction below.

## Other reviewed behavior

- `resolveReadbackProfile` defaults to the exact existing160×120 profile. Its
  explicit whitelist additionally permits320×240; unsupported names fail before
  tracker/GL allocation. Both returned profile objects and their table are frozen.
- Renderer allocation, viewport, readPixels buffer and row-flip dimensions use
  the same resolved grid. The existing GL sampling equations do not invent native
  dimensions, a measured crop, distortion correction or calibrated intrinsics.
- The pipeline's construction source, tracker frame, local-port metadata, DTO
  bounds and summary UV formulas use the selected dimensions. Each grid has a
  distinct local pixel transform. The default exported config remains160×120,
 8Hz maximum read-attempt rate and1000ms summary interval.
- The live port requires the separately supplied model dimensions to match the
  grid's transform. Its DTO and ordinal owner preserve actual coordinates; there
  is no implicit conversion of a160 model or its K to320. Calibration/native
  identities and acquisition clock remain unknown/unqualified.
- The consumer still checks the immutable producer identity, complete owner
  identity and current delivery order. Physical floor, page registration,
  annotations, pressure and history code are outside the implementation diff.
- The new seven controls exercise default/whitelist semantics, declared framebuffer
  dimensions/row order, actual FAST/LK through authored pixel readback, the real
  consumer's authored320 geometry, explicit model mismatch and midstream grid
  withdrawal. Their GL is authored/mocked; they do not test native camera timing,
  Expo GL platform behavior, physical calibration or trajectory accuracy.
- The shared decoder additions check valid320 summaries and invalid mixed grids
  or stale160 UV formulas. They initially missed the sequential same-epoch grid
  change described above. Existing default pipeline/live/consumer controls remain
  in their original files and should be run by the owner with the new controls.

Other initial source hashes:

| Source | SHA256 |
| --- | --- |
| `readback-profile.js` | `4661c5b740ffdd1b24ea92817cc4c455892908fcfa3a71d44e50497802ea08d4` |
| `pipeline.js` | `49fd7d1ad22afdeeb4f5748594b70e62e084de3d022fe1a171d7776185e21386` |
| live `feature-port.mjs` | `0dcdadcee90acb83de219284f9b6a3903b363b4d7b7edba99e22ce8e12f819dc` |

No other actionable source defect was identified in this review. This is not a
runtime pass; root's targeted controls, shared tests and mobile types remain the
verification dependency.
