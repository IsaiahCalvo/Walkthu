# Future descendant ownership correction

The original685c build compiled all22 translation units and passed its source/static ELF checks, but its process sampler covered registered process groups and direct subreaper children. Descendants in independent process groups could be absent from the4GiB RSS sum. That resource assertion remains UNKNOWN. The original runner, plan and receipt are unchanged.

`ownership.py` takes a process-table snapshot, computes transitive descendant ownership across all process groups, and remembers exact PID/start identities until they exit. Reparented children remain owned; PID reuse and unrelated matching process groups do not confer ownership. Zombies remain visible for actual wait/reap. Ledger overflow or root identity loss is fatal. This remains sampled coverage and cannot certify transient between-poll processes.

`runner.patch` is a reversible preview for a separately pinned future supervisor. It changes only membership enumeration and removes group-wide signals based on stale group numbers. Existing PID/start-checked signals, subreaper, waitpid, resource/source guards and terminal checks remain. A future executable plan must pin the patched runner and helper; this source patch is not a new build lease.

Fourteen authored graph/parser controls are defined in `test_ownership.py`; AST/source derivation only has run. `controls-plan.json` proposes a small guarded control stage, not compiler reexecution. No control pass or RSS enforcement fix is claimed until that stage executes.
