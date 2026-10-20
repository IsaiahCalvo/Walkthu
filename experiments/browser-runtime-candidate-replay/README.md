# Qualify the integrated viewer runtime on retained inputs

This experiment compares the integrated PnPv4/private-map-retry viewer Worker
runtime with the previous browser runtime on the complete retained H10-C moving
case. It does not provide camera observations to the app.

`prepare.py NEW_EXTERNAL_DIRECTORY` materializes the exact cc50 browser runtime,
its derived kernel and vendor closure from Git. It verifies consumed current
source against a148 and freezes all baseline/current/harness source hashes.
No installed app or dependency is changed. The old runtime's processing identity
is 50511148; the intentional candidate identity is a174126c.

Run Node22 on CPU1 with a 512MiB heap:

```sh
node --max-old-space-size=512 experiments/browser-runtime-candidate-replay/replay.mjs SOURCE_PINS_JSON SOURCE_PINS_SHA256 PRIVATE_LEDGER PRIVATE_TRACE NEW_EXTERNAL_OUTPUT
```

The unchanged existing causal replay first requires exact agreement with every
retained baseline response projection. Its original complete per-Worker prefixes
stop before a confirmation or a returned post lacking a Worker response. The
candidate then receives exactly those same prefixes, regardless of its outcomes.
Only the top-level `processingImplementationSha256` on init/frame changes. Frame
graphs, source clocks, owner/source identities, models, features and order remain
unchanged; every decoded original is compared with an independent pre-call copy.
No confirm command, replacement pixel, feature, source time or fix is fabricated.

The CLI writes private raw comparisons externally and a separate safe aggregate.
The three small controls cover exclusive identity migration, wrong/missing
identity refusal and candidate-outcome-independent prefix coverage. Existing
causal replay retains the complete-ledger, exact-response, confirmation and
missing-response checks.

`receipt-span.py PRIVATE_RAW_COMPARISON SHA256` derives only the aggregate
receipt-point span of the longest consecutive actual tracking-frame run. It
keeps source epochs/domains and map generations separate and breaks on every
nontracking frame. A receipt interval is not an acquisition interval or travel
distance.

`failure-counts.py PRIVATE_RAW_COMPARISON SHA256` separately whitelists bounded
integer support counters and retry/terminal reasons. It preserves event order
without publishing feature, Worker or frame IDs, raw clocks or coordinates.

The resulting flags/poses establish software availability on generated cloud
imagery. They do not establish original browser throughput, currentness in the
fixed confirmation windows, registration, walking direction, metric scale,
phone accuracy or reliable indoor tracking. Fixed captured features also cannot
measure changed-policy frontend feedback in a live browser. Original kernel and
vendor licenses remain unchanged; this harness is MIT.
