# Source review: explicit terminated-app release

Reviewed the root-owned uncommitted `layout.py` and `controls-handoff.py` snapshots on 2026-10-20. Review is source-only: no app checkout edits, numerical/application tests, process creation, signal or cleanup actions. Root owns implementation and execution. The original interrupted verification remains unsuccessful; this review does not change its receipt.

## Conclusion

No blocking semantic defect in the proposed explicit `walkthu-linux-terminated-app-release/v1` admission. A Linux process observed in state `Z` for the exact PID/start epoch has already exited; it cannot execute, spawn descendants or mutate the application again. It may remain unreaped without becoming absent. Treating that epoch as terminated while explicitly retaining its zombie identity permits a separately owned future browser run without claiming perfect cleanup or a successful earlier verifier.

The branch requires `allOwnedEpochsTerminated` true, `allOwnedEpochsAbsent` false and `originalVerificationPassed` false. It continues to verify the original receipt path and digest. Every listed current same-epoch process must both be named in `unreapedZombieEpochs` and have kernel state `Z`. Live, stopped, sleeping, uninterruptible, unknown-state or malformed readable stat entries fail rather than being treated as dead. Non-FileNotFound proc read errors propagate. An absent PID or different start epoch cannot be the old executing process. Once a process is a zombie it cannot revive; a later PID reuse also cannot revive the old epoch.

The legacy branch still requires true absence and rejects any readable same-epoch process, including zombies. The new admission does not relax camera, estimation, timer, geometry, resource or final verification gates.

## Required ownership boundary

`terminal()` only checks the epochs supplied by its caller. It does not discover unlisted children, detached descendants, other process groups or newly launched writers. A fresh complete app/process-group/descendant scan and an exclusive handoff remain required before constructing and using the release binding. In particular, the orphan npm group currently reported as running cannot be released merely because its supervisor died. This remains a root execution prerequisite, not a guarantee added by the new schema.

There is the ordinary check/use race with unrelated writers; retain the existing exclusive app lease. Observe all owned descendants as terminated before release, so no known surviving parent can spawn another writer after its check. Never use this schema to label an interrupted gate pass or delete its pending receipt.

## Control assessment and small improvements

The proposed control forks a real child, observes the child in `Z`, and reaps it in `finally`; this is appropriate and does not intentionally leave a new zombie. Source visibly checks acceptance, omission, live-process, claimed-original-pass and strict-legacy rejection. The exact tuple membership predicate also rejects a wrongly listed zombie, but an explicit wrong-tuple assertion would make that claim directly exercised.

The implementation does not reject extra zombie-list tuples that are not among `knownOwnedEpochs`. Those extras do not authorize any listed live process, but they can make evidence inaccurate. Prefer requiring the zombie-list set to be a subset of known epochs and constructing it only from actually observed same-epoch `Z` entries. This is metadata hardening, not a discovered concurrency bypass.

Snapshot hashes at initial review:
- `layout.py`: `fa875dee0e5b3acbb2d0adbdafeb59c3a94c85aa8f0e622f57529a449378746a`
- `controls-handoff.py`: `e59197bcbe109c39e9f3802d6f447dcef0615641522a755f6ab67a8665dd9388`

## Follow-up source review

Both small suggestions are implemented in the current root-owned delta: zombie tuples must be a subset of declared known epoch tuples, and the real-child control explicitly rejects both a wrong start tuple and an extra tuple outside that scope. The subset check happens before per-epoch admission and filesystem mutation. These changes resolve the earlier metadata/coverage notes without relaxing legacy absence or live-process rejection. No new source blocker found; the external fresh writer/descendant scan and exclusive lease remain required.

Root reports five controls passing in 0.427s on CPU1 with the child reaped. This reviewer reread the delta and hashed the two bodies, but did not execute or independently attest that test run.

Follow-up body hashes:
- `layout.py`: `be53b2b1a62da1b4c1714ca895c3d137c439380bb49a446de7a11eef20d5fa44`
- `controls-handoff.py`: `a606a8ebb50178f64cba59d623ddbac4dbb6fe53972c518870fd23a7a473bdb8`
