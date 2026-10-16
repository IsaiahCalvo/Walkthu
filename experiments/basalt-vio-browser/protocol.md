# Bounded actual full-estimator browser host

Declared before source acquisition, reading stage2 event/pose rows or browser
execution. This is a separate integration experiment, not an extension of the
completed full-port build deadline. Root owns only this directory and
`docs/research/basalt-vio-browser-results.md`; no app/phone/QR/inbox changes.

Use the unchanged stage2 WASM module and its five already authored input cases.
Verify every reused source/input/module identity against the completed stage2
receipt before candidate execution. No rebuild or new dataset. Candidate gets
only its input/calibration/config files in a new in-memory WASI filesystem, never
native/Node output or truth. Source ns stay decimal text/int64 in the estimator;
do not parse them as JS numbers. Compare browser outputs only after all candidate
executions complete. Preserve raw consumption versus ingestion, prediction/
receipt clocks, frame/epoch/revision and missing/failed states.

Investigate `bjorn3/browser_wasi_shim` at
`b068ec2c22d68581c48f2592f8cca1681bf71a98`. Read license and actual source first;
stop if rights or required browser APIs are incompatible. Anonymous primary
source transfer only, at most 2 MiB compressed and 10 MiB extracted, no npm install
or paid tool. Reuse installed esbuild/Playwright/Chromium. Keep exact upstream
notices and source hashes. Host may implement the same explicit C++ exception
imports as hard failures, never fake unwind/results. Reject unknown imports.

No compiler. Bundle/source preparation at most 120 seconds total. Browser
estimator cases at most 120 seconds total and 30 seconds each, one at a time,
after other owners release candidate CPU. Reuse the five original cases only;
do not tune algorithm, gates or parity tolerances. Also run normal and deliberate
throw controls plus malformed input before estimator cases; each at most five
seconds. Actual browser memory maximum512MiB/initial64MiB/stack8MiB stays linked
unchanged. Module maximum64MiB, inputs32MiB, per-output/log16MiB; total new local
artifacts128MiB. Reserve before allocation/write, timeouts terminate owned browser
processes. Fresh UUID pending/failed/success receipts, command failures nonzero;
no stale successful receipt or silently omitted failed case.

Native/Node/browser comparison requires exact source targets, consumed ns,
revision, finite and eligibility categories. Use unchanged full-port tolerances:
translation1e-3m and orientation0.01degree against native; prefix and future
first61 component difference<=1e-10 with quaternion-sign equivalence. Report
Node/browser numerical differences too. No fit/reanchor or ground-truth input.
Empty vision must authorize zero poses. Preserve host clock differences as
different runtime receipts, not acquisition latency or native accuracy.

Git receives only original host code, pinned notices/identities, tests and
derived aggregates. Raw feature/IMU/pose rows, module, tool archives and authored
calibration matrices remain external. Browser parity is offline authored source
execution, not live incremental processing, physical Go, walking/floor/unknown-K
qualification or a delivered tracking MVP. Next task is a bounded incremental
kernel/actual frontend boundary after verified host execution.
