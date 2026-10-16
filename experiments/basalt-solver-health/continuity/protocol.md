# Source-owned trial continuity, version 1 (prospective)

This is a new experimental producer. Existing artifacts, strict sticky-loss
providers, thresholds and app defaults remain unchanged. No estimator/data replay
has run for this certificate. Authored protocol controls are not numerical or
hardware qualification.

## Actual source paths

Pinned observed estimator60054bc has a fresh-only `initialize(bg,ba)` and rejects
explicit-pose initialize. Its `initialized` flag is written false by construction
and true once at the first causal frame. There is no in-place reset/reinitialize
path. Replacing an estimator requires actual wrapper destroy/create, a new
internal handle, a never-reused caller world epoch and new source-owned generation.

The prepared copy adds a monotone native generation to the nested IncrementalWorker,
assigned only when that worker is allocated by initialize. Every hook carries
that generation. Adding this nested field changes worker allocation size but
not the outer estimator's unique_ptr or trailing-member layout. Fresh estimator
and wrapper compilation plus cached-unit dependency/ABI preflight are mandatory.
No numerical equation changes. Full source stripping restores the original bytes.

Actual wrapper order is constructor -> support/residual/continuity registration
-> initialize -> creation reply. The initialize hook therefore never auto-registers
an unknown callback. Source-owned counters and registry generations are distinct;
old-source-generation callbacks cannot attach to a later object at a reused address.

## Creation admission (before any emitted frame)

The actual create reply adds `continuity_registration`, contract
`basalt-trial-continuity-registration-v1`, with:

- complete; engine_generation; source_owned_engine_generation; world_generation;
- frame_sequence_at_registration=0; initialization_count=1; world_establishment_count=0;
- actual observer_local_instance_epoch and diagnostic_owner_epoch, read from
  registered collectors through additive read-only accessors;
- internal handle, source_clock, clock_epoch, frame_epoch, restart_key;
- context {calibration_sha256, config_sha256, image_processing_identity} from
  the independently verified artifact manifest used to compile the wrapper.

Generation/epoch/ns fields are canonical decimal strings. Host admission must
independently bind a unique MODULE INSTANCE token, exact module/host/file hashes,
processing and actual creation registration before accepting any later row.
Generation1 from a different module cannot be admitted by learning its first output.
The context constants do not verify files themselves: actual loader pre/post file
hash guards remain mandatory. Missing/partial registration is unavailable, never
learned from the first pose. No physical same-world or acquisition claim exists.

## Actual frame certificate

Every emitted row, including warmup, adds `solver_continuity` contract
`basalt-trial-continuity-v1`. It includes the exact admitted registration,
engine/source-owned generation, monotone frame_sequence, target_ns,
consumed_raw_imu_ns, handle/scopes, observer/residual epochs, emission revision,
init/world-establishment counts, and phase sealed-post-optimize-and-marginalize-emission.

The new source hook begins before PRE graph and ends after optimize/marginalize.
Each actual backup is followed by exactly one accepted or returned-restore hook.
Trial indices must be contiguous; counts must match the original optimizer finish:
backups=iterations=accepted+restores; restores=rejected_iterations=exact equal restores.
Warmup requires zero trials and no finish. A dropped event, wrong owner/generation,
wrong target, duplicate, nonfinite/capped snapshot, mismatch or incomplete event
permanently disables this producer's certificate. Consumers must also require
original observer metadata_complete and full source/clock/geometric positives.

## What exact equality means

Immediately after backup and immediately after rejected restore, an explicit
finite-field snapshot captures:

- ordered frame-state IDs, linearization flags/deltas, linearized and current
  pose/velocity/gyro-bias/accel-bias values;
- ordered pose IDs/timestamps, linearization flags/deltas and linearized/current poses;
- sorted LMDB IDs, stored direction/inverse-distance, host IDs, observation keys/coordinates.

The snapshots compare exact stored scalar bytes, including signed zero. Raw
snapshots are never serialized. Cap is1MiB per snapshot,64 active states/poses,
4096 landmarks,4096 observations per landmark; cap/invalid means UNKNOWN, no truncation.
Only counters and maximum snapshot byte size are emitted. Snapshot memory is
trial-local. This does not compare unused private caches or arbitrary object
padding; `state_equality_scope` names the actual public numerical fields.
Restore is trial-only. Earlier accepted steps, pre-frame associations,
triangulation and post-optimization marginalization are not rolled back.

## Validation and later replay boundary

First compile/run authored controls for reinit, world reset, stale generations,
missing restore, wrong target, duplicate frame, malformed/incomplete events,
nonfinite/overflow snapshots and exact inequality. Actual artifact must then
show unchanged original numerical outputs, complete certificates on every row,
actual creation bindings, source reset rejection and fresh-module identity.

Support/residual collector accessors change class definitions; compile BOTH
bridges freshly with the same prepared headers. Never mix an old-class bridge
object with this wrapper. Reuse other cached math only after exact source/dependency
and layout preflight. A new bounded build/replay plan must freeze artifact/source,
input tapes, cases, clocks, comparisons and caps before execution. No GT input.

Even a complete certificate does not certify residual quality, observability,
physical accuracy, restored whole-frame state or permission to revive a provider.
Dense's separate experimental consumer still requires every gap row, unchanged
source/support/geometry, eight mature pre-gap host identities and four future
healthy emissions within the declared1s interval. Strict product loss stays lost.

## Actual destruction and prospective finite phases

The actual destroy response adds `continuity_retirement`, contract
`basalt-trial-continuity-retirement-v1`, with retired/complete, admitted registration,
source/registry generations, last sequence/target, init/world counts and unknown
physical same-world. The wrapper also reports actual eof_finished and
pending_camera_discarded. A discarded pending camera makes completeness false;
cleanup still retires it. No internal host-dispose call is synthesized into the
external pre-call ABI tape. A successful full replay requires the actual destroy
response with601 frames accounted and no pending discard.

Standalone28 core +30 collector controls passed on9aad before this additive
retirement method; changed collector tests must run again on the final method.
Build is900 whole/840 execution, one heavy estimator compile plus fresh support
and residual bridges and two context-bound wrappers. Compiler AS cap6GiB,
output256MiB and filesystem reserve512MiB; thresholds are monitored/admitted
resource bounds, not product performance. Original module whole-byte relink,
13 saved cached-header exclusion proofs and actual VioConfig preprocessor closure
are required before estimator compilation. All actual dependency hashes are
checked; no unproved affected object reuse. SDK27 is existing/free, no acquisition.

A separate600 whole/540 execution phase has actual lifecycle controls45s and
exact601×2 replay cases225s each. Public denominator1202; authored API controls
add six empty-vision emissions plus reset/clock/scope failure actions, all
separately recorded. Raw rows cap1MiB,192MiB per case and512MiB total; raw poses,
source sidecars and exact ABI tapes stay external. All original numerical output
must match exactly except declared host times/signed-zero JSON and NEW diagnostic
extensions. No provider is run or revived by this producer. Old source input and
old provider results are retained only as labelled sealed context, not newly
computed eligibility. No GT. Both phases require source/input postchecks, finite
cleanup, all denominators retained and truthful failed/unexecuted states.
