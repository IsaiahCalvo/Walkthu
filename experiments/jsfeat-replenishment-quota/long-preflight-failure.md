# First actual comparison attempt: disk admission failure, zero queries

The exact d107ae3e plan was launched after parent CPU2 handoff. It exited1 in
5.106421287s with all12 cases/2715 source queries NOTEXECUTED and zero owned
children.37 source/runtime identities were verified. No Node producer, reactor,
public image/IMU value or GT row was processed. Original receipt/runtime pins
are retained byte-identically under results/long-preflight-disk-failure.

The original catch saved ValueError without its message. Control flow narrows
this to case admission after runtime-pins persistence, before setting first case
pending. The attempt has only13KiB, below384MiB; subsequent free-space metadata
was1,945,284,608B, below the declared2,147,483,648B reserve. This supports disk
reserve as the cause. The later measurement is not invented as an exact sample
at failure time. Source/client/estimator success is not inferred.

The only amendment adds actual free/required byte metadata before each disk
check and retains a bounded allowlist of our static failure reasons. No disk
reserve, runtime budget, source prefix, tracker/gate, input, transform, backend,
candidate or score policy changed. No source-level stale-success path was used:
all original cases remain unexecuted, whole passedfalse.

Next action is parent-owned reversible staging/cache space recovery. Never
delete unrelated files or lower the reserve to make this run start. A later
changed-source attempt must use the new caller-pinned plan hash and a fresh
external directory, preserving this failure. No unchanged replay or GT access
was performed. Apps/packages/visualfeatures/native-worker guarded trees remain
untouched during the parent's full verification/native compilation.
