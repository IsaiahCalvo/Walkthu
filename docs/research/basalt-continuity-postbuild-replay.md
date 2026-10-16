# Continuity producer: executable post-build handoff

Heavy build and replay are **held while the guest/full checks run**. The complete
estimator, bridges and240 wrapper/module remain retained partial results;480 is
not built. None of the commands below has run the missing compiler or emitted a
new certificate. All five prior failed phases remain recorded.

The new source-only build plan is
`/tmp/walkthu-basalt-solver-health-external/continuity-build-plan-replay-closure-v8.json`,
SHA256 `05cd21b9dadf864f5572982471ee1f24630e6fe4c97b46afcf727d9dac173fc3`.
Compared with the retained2958afbe plan, ALL compiler arguments, configs, profiles,
cache identities and exact completed-object reuse declarations are identical.
Only replay orchestration, its source freeze and a new authored test differ.
There is no estimator/bridge/240 recompilation: the one remaining480 wrapper has
300s; SDK verification180s; build900s whole/840s execution. The same15GiB
conservative cgroup/OOM/disk watchdog and512MiB reserve remain. Observed scheduling
stalls and earlier missed poll intervals remain limits, not an OS quota claim.

The source handoff JSON is
`experiments/basalt-solver-health/results/continuity-postbuild-handoff/handoff.json`,
SHA256 `a6e45e063510013c6f99ba4a97b304d56a874ea75d85899a7d65c9a0fa1f1f9c`.
Its noncircular publication SHA is
`9153fed2b31857d0d4ecfab4701c3098fc842d7789690ef98fa6eb9ef2e630d3`.
It contains the exact next build command, all known public input hashes, output
paths and post-build command template. New480 module/receipt/raw hashes remain
null until their actual bytes exist. The future240 relink must equal retained
module SHA `cd743aab243362c29b72794a593d2a262cc1f490ef7fe7f571e158a2fe144e23`.

A concrete source bug was fixed before replay: the old sealer accepted a past
successful receipt and then pinned whichever source bytes existed afterward.
`plan_replay.py` now requires the caller's exact build-plan/receipt hashes, a
complete successful current build, every planned/reuse step, actual timing and
module identities, and equality of the ENTIRE build source_before/source_after
maps to the plan. It verifies every current source/model/cache hash and tool
alias, then carries that closure into replay's before/after guards. There are
**no exclusions**, including no orchestration/test exclusions. It refuses failed
or partial receipts. The sealer is standard-library metadata code; after the
successful480 artifact, no external C++/SDK compiler is invoked by the replay
path. Node's normal WebAssembly compilation is part of actual runtime execution.

Sixteen authored metadata controls passed initially in0.984095829s, then after
the narrow command emitter addition in0.841383854s/30. Final source/tool hashes
matched and the child group was absent. They cover header/model/tool/module drift,
missing before/after maps, conflicting manifests, partial steps/reuse, failed
receipts, missing profile, invalid timing and missing exact240 relink. Fixture
module bytes are explicitly NOT WASM and are never instantiated. The nine Python
files also parse. These controls are not actual artifact/runtime/recovery proof.
Final receipt SHA is
`d28c41c4eef1fcf1c1b5abba989475ba0db42ebd942ee31cd482d683c3cf396b`;
control publication SHA is
`0d47cb6e23381eeb27ae2cfdae0d10bb171e9ae7469d0f378826684a17658470`.

## After actual successful build and resource release

The exact prospective output directory is
`/tmp/walkthu-basalt-solver-health-external/continuity-build-bc34f2b5-9526-4de3-91be-ff35967d7a92`.
Use the build command in handoff.json once the parent releases CPU/resources.
After actual terminal success, compute/pin its real receipt SHA. Then run:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -B \
  /workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/continuity/plan_replay.py \
  --build-plan /tmp/walkthu-basalt-solver-health-external/continuity-build-plan-replay-closure-v8.json \
  --build-plan-sha256 05cd21b9dadf864f5572982471ee1f24630e6fe4c97b46afcf727d9dac173fc3 \
  --build-receipt /tmp/walkthu-basalt-solver-health-external/continuity-build-bc34f2b5-9526-4de3-91be-ff35967d7a92/receipt.json \
  --receipt-sha256 ACTUAL_SUCCESSFUL_RECEIPT_SHA256 \
  --output /tmp/walkthu-basalt-solver-health-external/continuity-replay-plan-2f237bbe.json \
  --command-json /tmp/walkthu-basalt-solver-health-external/continuity-replay-command-2f237bbe.json \
  --run-output /tmp/walkthu-basalt-solver-health-external/continuity-replay-2f237bbe-ced9-4b54-8c3a-266f8c763a91
```

`ACTUAL_SUCCESSFUL_RECEIPT_SHA256` is deliberately not invented here. Replace it
only with the actual sealed receipt digest. The helper writes an exact argument
array in command-json, including the newly computed replay-plan SHA; it never
starts runtime. After runtime resource release, execute that array from its
recorded cwd. No further C++ build, frontend regeneration, image acquisition or
GT read belongs to this phase.

| Runtime stage | Bound | Meaning |
| --- | --- | --- |
| Actual artifact/ABI/lifecycle controls |45s|Six separately authored empty-vision emissions plus fatal lifecycle/source/clock controls |
| tracking240 |225s|Exactly601 chronological public emissions and601 exact numerical/certificate checks |
| exploratory480 |225s|Exactly601 chronological public emissions and601 exact numerical/certificate checks |
| Whole runtime |600s/540s execution|Guards/cleanup reserve;512MiB Node heap,192MiB/raw case,32MiB/tape case,1MiB/raw row,512MiB total output,512MiB disk reserve |

The producer denominator is **1,202 public emissions**, plus the separately
labelled six authored emissions. Dense's downstream **202 prefix comparisons**
are two independent101-row PURE CONSUMER evaluations of the already sealed
first101 emissions. They are not202 additional estimator queries, fresh data,
future truth, recovery or physical validation. Both601 cases remain mandatory;
no missing tail is silently removed. Logical numeric parity excludes only the
existing host receipt/emission fields and signed-zero JSON canonicalization;
there is no nonzero tolerance or solver/gate change. Each old strict verdict is
retained separately; this producer does not recompute, repair or revive it.

## Expected external inventory and Dense handoff

Root outputs: receipt.json, actual-controls.json, actual-controls.txt,
tracking240.txt and exploratory480.txt. Each profile directory contains:

- raw.jsonl:601 actual diagnostics, exact creation-bound certificates, original
  sealed source envelope and separately labelled original strict verdict;
- actual-abi-tape.jsonl: complete ordered PRECALL create/IMU/camera/pump/finish
  packets, exact loaded file strings/hashes and terminal footer;
- actual-creation-admission.json: fulfilled create-before-first-input TRANSPORT
  evidence and independently assigned module-instance token;
- report.json:601 parity/certificate denominators and actual finish/destroy
  retirement, with EOF finished and no discarded pending camera.

Raw poses, tape values and coordinates stay external. Only actual file digests,
counts, failure/scope limits and sanitized receipts enter Git. Output digests are
unknown before the terminal seal; handoff.json records their exact expected
paths and this unknown state. The successful build/replay plans and receipts,
actual module hashes, source proof, full dependency maps and external inventory
then go to Dense's independently produced current-byte compiled-closure review.
The prepared-source proof is lineage ONLY; it is never renamed an independent
review or used alone to grant consumer admission.

Certificate equality is limited to the explicitly captured PUBLIC numerical
state/pose/delta/landmark/observation fields. It does not cover private inactive
caches, damping/history, marginal priors, IMU state or reverse indices. Restore
is trial-local: earlier accepted steps, triangulation and later marginalization
are not rolled back. Same-world physical truth, observability, uncertainty,
accuracy, walking heading, hardware qualification and recovery remain unknown.
The existing strict lost state and all positive source/support/geometry gates
remain unchanged; a later opt-in consumer result is a separate experiment.


Independent source review9cb032c54 is referenced in handoff.json with exact
README/audit hashes. It accepts only the narrow selected-public-field contract;
it is not compiled-artifact admission. Its actual header harness documents the
private inactive-cache/history/reverse-index omissions and a core-only synthetic
world-target mismatch (event2 target200 then firstframe100). The current pinned
source passes the same curr_frame target to establishment/measurement, so the
review found no composed bypass. The optional core hardening patch is NOT
applied; no new numerical build, solver change or gate was introduced. This
review cannot replace future actual module/certificate/parity evidence.
