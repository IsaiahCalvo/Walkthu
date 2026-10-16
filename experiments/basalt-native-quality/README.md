# Native initial surviving-host quality

UNRUN source, intended for import by the actual owned generic321a native factory. No app or pipeline is changed here. No estimator/GT/dataset/native/Worker execution is part of these focused controls.

```ts
const filter = await createNativeInitialQuality({
 enabled: true, profile, admission: backendSession.admission,
 providerOwner, softwareArtifact: SOFTWARE_ARTIFACT,
 processing: {id: PROCESSING_ID, implementationSha256: PROCESSING_IMPLEMENTATION_SHA256},
 isCurrent: () => thisOwnerIsStillCurrent,
});
const prepared = filter.prepareCamera({sequence: actualProcessedCameraOrdinal,
 sourceNs: clock.value, captureId: frame.token, observations: [features]});
// A null result is explicit missing-owned-model UNKNOWN; it emits no packet/candidate.
if (prepared) {
 const response = session.call(prepared.camera); // frozen own PREABI IDs AND pixel tuples
 const output = session.call({action: 'pump'});
 // Existing actual pump integrity checks and imu.commit(output.consumed_imu_ns) run FIRST.
 const strict = provider.accept({diagnosticOutput: output.diagnostic_output,
  expectedCaptureId: frame.token, expectedTargetNs: clock.value});
 const quality = filter.complete({ticket: prepared.ticket,
  actualConsumedNs: output.consumed_imu_ns,
  diagnosticOutput: output.diagnostic_output, providerResult: strict});
 // Publish only quality.candidate if eligible. retireRequired withdraws/retire the
 // existing owner and awaits its real ABI/Worker disposal; filter.close owns no ABI.
}
```

`profile`, admission and providerOwner must be the independently reconstructed actual loader inputs/fulfilled registration. The helper copies them synchronously before hashing, checks exact321a software witness, actual file SHA256/resolution, current native scope, processing implementation, registration epochs/initial state and the three distinct restart identities. It cannot prove a caller is the real factory by structural data alone; only the existing trusted Worker/asset/loader path supplies this evidence. Test fixtures are deliberately authored admission-shaped data, never claimed actual creates.

An opaque per-instance one-flight ticket binds PREABI observations to the matching actual pump. A foreign/stale ticket is ignored without reading payload getters or poisoning the live transaction. Current failures retire permanently; there is no reentry, prospective provider, solver-gap exception, changed convergence or revival of an old strict result. Candidate data must exactly match the unchanged strict provider/current actual emission and remains conditional with all physical/accuracy/up/heading authority unknown. Missing geometry may wait before first eligibility; any eligibility loss afterward retires the source.

`model-quality.ts` is mechanically ported from the tested surviving-host leaf. Residual math and1px/.5px/8-host/3-transition checks are unchanged. Explicit native-only guard adaptations are: full exact native profileRestartKey up to the existing16,384-codeunit canonicalUTF8 contract; and consumed grid time>=target, matching the existing native pipeline/strict provider rather than requiring the public raw-first-later assumption. The consumed time is never replaced by available future raw IMU. All old leaves/defaults/verdicts remain unchanged. `verify_derivation.py` reverses every declared adaptation byte-exactly.

Focused source plan:24 existing model controls plus40 new native adapter controls (including expanded field loops), reverse-byte proof, isolated TypeScript. One Node process/512MiB heap, CPU4;180s whole with150s shared work+10cleanup+20post, .5s conservative cgroup15GiB/OOM/tmp512MiB/output64MiB watch. Forecast768MiB own plus2GiB concurrent is an estimate, not a quota. No native/WASM replay or artifact download. Actual checks/results will be saved separately after a resource lease.
