# Independent source review: trial continuity producer and consumer

No current blocker remains in the scoped producer9aad8f7e and consumer17facae1
contract. This is source review, not an actual estimator/module certificate or
physical recovery result. Only this new audit namespace was written.

The concrete integration finding was an incompatible registration sequence type:
the C++ producer emits numeric `frame_sequence_at_registration:0`, while the
initial uncommitted consumer required string `"0"`. That would reject every
actual registration. Dense aligned its decoder and fixture to numeric zero and
required the producer's `physical_same_world:null` field. The final exact C++
registration and certificate field sets match the consumer's strict field sets.
No immutable initial consumer hash was captured, so this audit does not invent
one. The finding and its resolution are retained in `audit.json`.

The reviewed source supports these limited conclusions:

- `prepare.py:24-50` adds an internally allocated worker generation, first-world,
  frame-begin/end and per-trial backup/accept/returned-restore hooks at unique
  original source anchors. The actual registered wrapper initializes after
  collector registration. No first-output learning of ownership is needed.
- `core.h:23-74` rejects stale generation, repeated initialization/world events,
  unfinished frames, skipped/duplicate trials, false or incomplete snapshots and
  unmatched restore accounting. Counts reconcile against original optimizer
  iterations/rejections before a certificate is complete.
- `snapshot.h:30-75` compares finite exact stored scalar bytes for public current
  and linearized poses/states/deltas and landmark parameters, host/observation
  identities and coordinates. The original `imu_types.h` getters/backup/restore
  and `landmark_database.h` parameter restore were inspected. This does not
  compare unused private caches, arbitrary padding, the whole estimator or a
  complete frame rollback. Previously accepted steps and marginalization remain.
- `continuity_collector.h:39-128` binds creation registration, actual collector
  epochs, handle, model/processing context and emission target/consumed evidence.
  Reused addresses cannot acquire the old internally owned generation.
- `certificate.ts:9-47` additionally requires independently admitted module
  identity and model/owner context, exact per-emission registration, sequence+1,
  target/consumed/source scopes and trial counts. Missing/partial certificates
  after admission become fatal through the policy rather than fillable history.
- `policy.ts:45-92` preserves current owner checks, the old positive/geometric
  gates, every gap row, mature pre-gap host identities, four future healthy
  emissions and the anchored one-second deadline. Source gap/consumed limits
  remain in `positive-source.ts:147`. Startup warmup is no-pose, and reentry is a
  separate opt-in experimental result: the old sticky-loss provider is not revived.

Nineteen small static assertions bind eight producer Git blobs/freeze, unique
original hook anchors and wrapper order, plus exact producer/consumer wire
fields. Five consumer Git blobs are recorded. No project module was imported,
source preparation entry run, test/compiler launched, or public row/GT read by
this audit. Owner-authored controls remain separate evidence. A verified new
artifact, actual loader registration and complete emitted certificates are still
required before any runtime admission; the source token itself cannot attest a
dishonest caller, physical same-world continuity or accuracy. Product defaults
and old policy results remain unchanged.
