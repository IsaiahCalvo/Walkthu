# Existing private trace: actual exact-input API equivalence passed

The new `PhoneLabAdapter.activityTimeBinInput` consumer reproduces the prior
manually reconstructed bridge on the complete retained private recording. All
6,567 envelopes were processed; all 1,613 accepted acceleration inputs preserve
the original native seconds, receipt milliseconds and g-vector bits. Every common
input field, every query and every complete post-callback candidate state matched
exactly. No additional phone walk, trace retrieval, upload, physical labels,
threshold change or product-source change was needed.

All 763 complete windows match the known prior result: 366 provisional periodic
dynamic-magnitude candidates, 122 low-variation candidates and 275 ambiguous /
unknown windows. There are also 39 startup partial-window outputs and the one
initial context reset: 803 emitted outputs total, with 810 accepted source
callbacks emitting no new query. All 4,954 unrelated callbacks leave the activity
state unchanged. The private recording contained no relevant acceleration failure
reset; those failures were exercised in the separate authored controls. The
recording reports zero dropped envelopes; this does not attest lossless lower
level/native acquisition.

The old/new lineage difference remains explicit. The previous manual bridge used
`adapter_epoch: "identity"`; the new API uses the existing caller recording epoch,
`"one-existing-recording"`. Both actual values were validated before comparing
the other input fields and the three cue provenance lineage slots. No normalized
lineage value entered either candidate. Raw source clock identity/epoch, frame,
sample index, original binary64 encoding, feature values, query boundaries,
status/reason/reset fields and unknown authority values were exactly compared
with zero tolerance. This establishes semantic equivalence under that declared
lineage distinction, not identical serialized provenance objects.

## Actual sequence and frozen inputs

The native esbuild bundle completed first; its actual input metadata contained
only pinned source files. All twelve new authored controls then passed before
any private body/hash access. They cover mixed gyro ignore, receipt independence,
missing native clock, unit/platform conflicts, native rollback, acceleration
failure, invalid envelopes and user labels, and deliberately corrupt the new
source time/vector to prove mismatch detection. Assertions and failures use
constant codes only. The private comparison phase finally opened the one retained
file, checked the exact expected hash before parsing, parsed every event, and
rechecked the source and authorization metadata afterward.

Actual source HEAD: `37be7eb6`; shared product source remains the previously
qualified `bd63f4dc` implementation. The original CPU 0 owner and disabled plan
remain unchanged. A distinct owner differs only by its literal CPU 0 to CPU 3
affinity line. Its body is
`833950d9b23c690dee1b8dfd4be8a8f1cae740fc91e70036ebc582a79399d4b6`.

- Exact runtime plan: `3400895cb02c8abe57e1ba623aeb3a8261f21592d8a98c97d4619490ad6934e4`
- 743-pin source freeze: `4fc608fcd6c991eddb7cdf0289f3c8d28286012feea731bbf767cd75306d3323`
- Retained 1,759,280 B source: `f2347fd70993b812338eb6d045ea123c38aed54ee62d7dc25e5cefd047015fc1`
- Executed bundle: `29232c86ad64768b9107c798a08cbaf19e6b4a21366a10562f9442922a6dd738`

From `/tmp/indoor-partial-policy`, the actual command was:

```sh
time -p timeout -k 2s 30s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B experiments/accessible-signal-integration-next/private-run-cpu3.py experiments/accessible-signal-integration-next/private-equivalence-runtime-plan-v1.json 3400895cb02c8abe57e1ba623aeb3a8261f21592d8a98c97d4619490ad6934e4
```

The command exited zero. Whole Bash was 5.41 s; owner was 5.302919 s. Build,
authored and private phases exited zero in 0.187216, 1.134120 and 1.629050 s
respectively. Combined peak owned RSS was 69,099,520 B, below 128 MiB. The
declared CPU 3 owner uses 64 MiB Node heaps, 20 s work / 30 s whole and a new
external 4 MiB output envelope. No dependency was installed/copied. All 743
source/tool/metadata body pins and the installed dependency alias held before,
after and at final guard. OOM deltas were zero. The supervisor preserved raw
memory.current and full memory.stat separately and admitted conservative anon +
shmem + kernel + dirty + writeback + unevictable, own RSS/output, concurrent growth
1,536 MiB and inside reserve 1 GiB under strict 15 GiB. No cache reclamation was
assumed. OS/stdlib/DSO closure is not attested.

All six recorded process epochs / five groups were independently absent after
return. The live scan already found no matching owner, so independent live
capture or observed live CPU affinity is not claimed. These are actual software
execution/source identity checks, not native phone timing/build certification.

- Execution receipt: `6cfd2c81cc625f0626bddb8987d965f23ff8db2db1bc117f982703323a93b9b1`
- Safe private aggregate: `5ff39db8b01c7e09535f1735ff5f5d630313b1e8ad442aa3dea5b7d6cfc462f2`
- Terminal: `c78f0100afe0507ed016278ba13a9dbbd684acb6c295bcc3a927541ec65ea3e1`
- Publication: `b1afb63a282eabbea87be1a0e14e8eaa406c5c72513a87ecedadadcaa34893fc`

Only an audited safe-field aggregate, build input metadata and source/resource/
process receipts are committed under `results/private-equivalence-v1/`. No raw
rows, native/receipt values, bit strings, vectors, coordinates, private paths,
per-row output, child logs or test failure values are published. Raw source,
authorization metadata and all external outputs remain preserved. No lab, QR,
inbox, deployment, capture or sensor provider was changed.

## Scope and next task

This is a known-regression source-contract integration result. The comparison is
against the prior bridge, not independent position/walking/stationarity ground
truth. Overlapping windows are not independent trials. Low variation and periodic
magnitude do not authorize walking, zero velocity, carry, heading, scale, pose,
floor or physical FPR; all corresponding authority fields remain null. Source /
receipt origins, native precision/build and source-to-session mapping remain
unqualified. Camera and magnetic reference gates remain separate and unchanged.

The new exact adapter input is now qualified on authored mixed streams and the
complete existing trace. Root should preserve this actual evidence alongside its
combined shared tests/types/build and final application gate. A later live
diagnostic consumer must retain the same explicit distinction between unrelated
callbacks and relevant acceleration failures, and qualify its own native source
frame, raw clock representation and observed cadence. That next consumer must not
promote the provisional cue into a displacement or tracking-loss recovery proof.
