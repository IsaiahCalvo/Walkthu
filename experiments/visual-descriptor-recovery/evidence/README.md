# Actual authored matcher checks — 2026-10-17

The actual Node ESM module and same 19 authored `node:test` cases executed
twice in the isolated checkout `/tmp/walkthu-descriptor-matcher`.
No V8-source transformation or simulated Node loader was used.

## Corrected attempt: PASS

[attempt2/proof.json](attempt2/proof.json) records Node 24.19.0, exact executable
and three input hashes before/after, argv, current child PID/start ticks,
exit 0, 25s deadline, unchanged OOM counters and process-group absence.
All 19 tests passed. Child wall time was 0.139961351s. The conservative sum of
supervisor and maximum-child RSS high-water marks was 76,931,072 bytes,
below the 128MiB own admission. This is not simultaneous sampled memory or
phone throughput. The exact [supervisor](attempt2/run.py) uses 1MiB blocks for
source/executable hashing; its own hash is in the proof. Paths in the
supervisor describe the original execution and are not a portable launcher.

Source SHA-256:
- matcher.mjs: `e4fa50a1f8538f02a049b24c86fb8ac0127063004689aab7e885300299c39c91`
- matcher.test.mjs: `b8e697fbf6bff1b3edd63c81822c63e93e4a930420ff6d857e9eb1355e0963d1`
- README.md: `17b0aedf91b58ac64578821f596a7fbe158a2becc40bc0c9c904998984ceae79`

The same-run stdout and empty stderr are preserved beside each proof.
These evidence files were copied afterward and were not inputs to the tests.
No full application verification or lint ran from this dependency-free sparse
checkout. That broad integration gate remains the parent task's responsibility.

## Original attempt: domain PASS; resource admission FAILED

[attempt1/proof.json](attempt1/proof.json) is the original unmodified record.
It records 19 passing tests, child exit 0 and source pre/post equality.
It does not contain an overall pass verdict. Its post-test executable hash
used one whole-file allocation and the supervisor reached 133,376KiB RSS,
exceeding the 128MiB own forecast. Therefore this attempt does NOT establish a
successful whole bounded execution, despite the domain tests passing.
The original inline supervisor was not saved as a standalone file; no
reconstruction is presented as its original bytes.

The corrected supervisor changed only hashing/allocation and evidence
accounting. The exact matcher, tests, README and Node executable hashes
remained unchanged. The repeated 19 tests were justified by the concrete
resource failure; no favorable threshold or test changes were made.

Both attempts use authored binary arrays only. They do not qualify images,
descriptor extraction, real revisit false positives, PnP, old-map recovery,
physical position, floor, carry heading or phone runtime.
