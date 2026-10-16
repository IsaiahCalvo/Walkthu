# Actual full-estimator browser execution

The original Basalt full VIO module now executes in offline Chromium through a
real licensed WASI host. All five frozen authored cases pass native/Node/browser
parity and causal-prefix checks. This is an executed browser integration step;
it is **not a live provider or physical phone accuracy qualification**.

## Actual results

Chromium147.0.7727.15, one isolated worker/module/filesystem per case, no network
requests or page errors. Candidate files contain only the pinned authored events,
calibration and config. All five candidates exit0 before the separate Python
comparison opens any Node/native reference. Source nanoseconds remain raw text
in JS and int64 in the estimator; comparison parses exact Python integers.

| Case | Finite / expected | Authored eligible | Browser estimator call | Observed initial/final memory |
|---|---:|---:|---:|---:|
| Stereo |121/121|120|3.532s|64/64MiB|
| Mono |121/121|120|4.361s|64/64MiB|
| Empty vision |121/121|0|0.975s|64/64MiB|
| Stereo prefix |61/61|60|1.789s|64/64MiB|
| Stereo with future mutation |121/121|60|3.650s|64/64MiB|

There are545 finite outputs and360 authored-eligible outputs; **zero native-
qualified positions**. All Node/browser position and quaternion differences are
exactly0. The three native comparisons retain the source port's maximum
translation difference2.065e-14 authored metres, within the unchanged1e-3m and
0.01degree tolerances. Both first61 prefix comparisons have exactly0 position/
sign-invariant quaternion component difference, within the frozen1e-10 limit.
There are no missing, extra, duplicate, revised or clock/category mismatches.
Empty vision still emits finite states but authorizes zero positions.

The normal control returns0. Actual throw-in-catch and malformed-input controls
produce terminal named host exception errors. These are **not browser process
exit1 or implemented catch/unwind behavior**. Exception ABI imports never return
fake values. The unchanged original numerical code executes only on normal paths.

Candidate orchestration takes27.346s, including workers/transfers/module setup;
the bounded whole host supervisor takes34.388s and exits0. Estimator-call durations
above are worker performance-clock intervals, not sensor latency or phone speed.
Observed64MiB initial/final memory does not measure peak memory; the unchanged
linked maximum is512MiB. No clock mapping to acquisition is inferred.

## Implementation, rights and controls

The4,370,034B module is the actual completed stage2 artifact, SHA256
`f42f6def28a5b4fd5770440fb3a35f4f232e3a3452638f37152dc4f8657dc91d`.
No recompilation, estimator/gate/tolerance change, truth fit or reanchor occurred.
The preserved original source port and driver-only exception compatibility
amendment remain documented in [the full-port report](basalt-vio-wasm-results.md).

The host imports unchanged `browser_wasi_shim` at
`b068ec2c22d68581c48f2592f8cca1681bf71a98`, licensed MIT OR Apache-2.0 (MIT selected;
both notices retained). One872,670B archive, SHA256
`08bdc4e823ae59dba42ef4bce60959f11ba0a98a5c5ad88bc76e6323dd5c43f1`,
supplies90,108B selected regular runtime source/notices. Initial license-name404
and unrelated test-symlink extraction rejection are retained in the source receipt;
no retry transfer or followed link. Existing local esbuild0.28.1 bundles the host
without npm installation. No new application dependency or binary distribution.

Four actual-shim bounds/import tests and four exact-clock/parity fault controls
pass. Guards reject reference/traversal/new paths, input writes, unsafe/sparse
file growth, unknown imports and native-qualified flags. Candidate output files
are capped before writes at16MiB, all input at32MiB, total new artifacts128MiB;
only the reviewed actual module imports are admitted. A fresh UUID receipt and
all five cases/three controls precede execution. Per-worker deadlines terminate
workers; an external165s supervisor bounds browser startup/transport/shutdown
and cleans the owned process group. Preparation is externally bounded120s.
No deadline fired. The host/bundle/source identities are rechecked, and comparison
also rechecks every frozen imported parity-helper source.

Independent pre-run review found concrete control-identity, omitted timeout-case,
outer-deadline and scorer-source gaps. They were repaired before any candidate.
Its eight independently run authored controls pass. Final independent review
passes111 source/aggregate checks, explicitly **without another raw residual
calculation, scorer execution or replay**. Its SHA256 is
`7bdc3bf060326e74d34e88814ea7f2b3e988869e3a055cdd45980ede08565699`.

Exact source/protocol, receipts, comparisons and identities live in
`experiments/basalt-vio-browser/` and its publication manifest. Run identity
`b44356f3-ee1f-4f4b-b0a3-2ff028daddc8`; supervisor
`4e27fa5f-1d08-4fec-8a4d-2e23fbf97273`. Raw authored feature/IMU/pose rows, module,
input matrices and tools remain outside Git. A trailing diagnostic process search
returned1 because no process matched; the scoring command itself returned0.
A separate exact-executable scan confirms no remaining owned host/browser process.

## Next executable integration

Replace the batch-only deferred worker with a separately frozen incremental
kernel: persist original worker locals; yield without consuming a target until
its contiguous IMU support is available; pump one target to one immutable emitted
state; distinguish explicit EOF, duplicate, source failure, loss and fresh reset.
Keep the original measure/optimization/marginalization suffix byte-identical and
rebuild every genuinely affected unit. Compare incremental/native/browser output
and future-input controls before wiring real live callbacks.

Source support/optimizer telemetry also needs real qualification. Current finite
callbacks and current-ID counts do not prove visual observability or safe recovery.
Neither browser parity nor a supplied-calibration fixture resolves stock-Go camera
K/aspect/exposure/capture identity, IMU extrinsics/clock mapping, physical up,
arbitrary carry, walking direction, floors or unknown calibration. These fields
remain explicit unknowns. Stable phone lab/QR/inbox and actual-viewer page links
are unchanged; no new owner walk, payment, customer upload or production merge.
