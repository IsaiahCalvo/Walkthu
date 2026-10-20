# Reuse complete authored Worker inputs

This small diagnostic consumes H10's sealed external authored-input ledger and
actual response trace. It decodes the original complete argument graphs and
feeds them, unchanged and in recorded order, into a fresh original runtime per
Worker. It requires exact equality with every retained actual response field.
The codec, kernel, runtime, inputs and diagnostic are hashed before/after.

Each Worker stops before its first confirmation because the ledger does not
record the Worker's actual monotonic times. A returned post with no response
also ends that prefix; later delivery is never invented. Counts distinguish
these exclusions. This cannot establish confirmation timing, browser throughput,
physical tracking, or parity of response fields the browser did not retain.

Run with Node22:

```sh
node experiments/browser-ledger-causal-replay/replay.mjs SOURCE_ROOT LEDGER TRACE NEW_EXTERNAL_OUTPUT
```

Raw results, source clocks, IDs and geometry remain in the external output.
Only its safe aggregate and exact hashes may enter Git. The four authored
controls exercise the actual codec/runtime, tampered-response rejection,
incomplete-capture rejection and missing-response/confirmation prefix limits.
They pass. Actual sealed H10 endpoint input replay passes all184posts/172frames across5Workers, with exact recorded response projection and no excluded confirmations or unmatched posts. See docs/research/mvp-cloud-20261020/results/endpoint-causal-a.
The interrupted first H10 attempt exported none and cannot be reconstructed.

No application or numerical kernel is changed. Original numerical code retains
its existing scoped license; this new diagnostic is MIT.
