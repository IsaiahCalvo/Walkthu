# Independent offscreen geometry bridge qualification

The final generated worker passed an independent real-consumer qualification.
Moving the exact generated program into a Node worker preserved all 309 outputs
while the parent kept servicing its 10ms heartbeat. The same program in a direct
VM blocked that heartbeat for up to832ms. This supports isolating geometry from
recording controls; it does not establish Expo Go, WebView or phone performance.

The tested implementation is `d2e0afc6`; its actual generated IIFE is128,465B,
SHA-256 `763cbe9632cf6afa9434c69770c30b1ab4cee956362967e678c31406c263c88e`.
The earlier source snapshot in `source-review-v1.json` remains historical.

## Actual results

Exactly305 canonical public reads were used in each realm: nominal201, fresh
prefix101, empty1 and frozen2. Four additional existing authored60-point scene
reads exercised actual bootstrap/PnP. All309 normalized outputs matched between
thread and direct execution; the fresh101 prefix matched its nominal prefix.
Both realms produced zero public gauges and one authored positive gauge. This
run does not reproduce the separate partial-support three-pose research path.

| Actual Node heartbeat | Worker thread | Direct VM |
| --- | ---: | ---: |
| p99 gap |21.22ms |812.39ms |
| Maximum gap |24.70ms |832.39ms |
| Gaps above125ms |0 |36 |
| Callbacks while a read was pending |340 |0 |

The test used the same generated IIFE and input payloads. VM/context/runtime
costs differ, so this is an isolation observation, not a compute speedup or phone
latency estimate. Geometry still incurs real work. PNG, GL readback, frontend
feature extraction, bridge rendering, React scheduling and hardware were not
executed by this qualification.

The independent authored actual-PnP stale-receipt regression also passed. A
recent enqueue cannot make an old original readback receipt current. Its source
now uses the repository-relative implementation import, not a temporary path.

The finite supervisor finished successfully in26.53s. All69 frozen source/tool/
input pins held before and after; known inner process epochs and groups were
absent. Sampled own RSS peaked at246,124,544B; cgroup conservative memory peaked
at6,439,788,544B; all three OOM counters remained zero. There were94 resource
samples, maximum gap0.759s. Sampling is best effort. Outer wrapper PID/epoch was
not independently captured and remains unknown. The checked supervisor contains
the exact180s/1GiB/CPU1 admission and cleanup policy; no full gate reran.

See `actual-proof.json` for hashes, process/resource scope and source inputs;
`actual-generated-program-timings.json` contains only safe counts/timings/hashes.
Original journals, full raw calibration-bearing plan and stdout remain external
at the paths recorded in the proof. No trace, coordinates or calibration matrix
is committed here.

## Source findings and fixes

Independent review of the first program found currentness was measured only
from enqueue, excluding earlier frontend delay. The owner preserved an actual
RED at `fce20e79` and fixed it in `c412beb2`. The final host uses both queue age
and original same-parent-JS-realm readback receipt age. Negative/expired ages
cannot authorize a current gauge; expiry includes prequeue time. Raw receipts
and unknown native acquisition remain unchanged.

A second finding was child effect cleanup irreversibly disposing a parent-owned
bridge. The final child lease only detaches its own transport and callbacks;
parent owns disposal. The final available→helloId→ready exchange also handles
reattachment to the same document without requiring a new availability event.
Old callbacks and duplicate acknowledgments cannot authorize a successor source.

Review also requested a narrow worker render boundary around optional native
WebView failures. The final source includes that boundary, preserving camera
summary siblings inside the enclosing recorder. The owner's27-control result
includes retained-lease/handshake and ReactDOM throwing-render coverage; that is
separate evidence, not our own native render execution.

Exact read/header/model/owner/estimator-source joins, finite consistent arbitrary
transforms, FIFO32/one flight, explicit overflow/ack timeout, retired generation
handling, new-read/suspension withdrawal and lazy native module resolution are
present. Main-wrapper source imports bridge/model/generated text, and only the
isolated program imports the actual numerical consumer. HTML has no network
capability. Native Go availability/version and actual thread/process scheduling
remain unverified on a device.

## Reproduction and evidence limits

`freeze-realms.py` freezes a final generated module, manifest inputs, independent
control and sealed canonical journals. `run-realms.py` first runs the independent
staleness control, then `realms.mjs` under finite sampled resource/process guards.
`realm-thread.mjs` supplies only transport globals; it does not replace numerical
functions. The exact frozen plan SHA is
`9370cb67b4ad33e56e0cd0b520b25843c9a39f376bc390b9c2974a545275a31a`.

`research-port.mjs` declares every wire-label change: public protocol/source/
frame labels become separately named research worker envelopes. Original feature
coordinates/IDs/states/K and receipt numerical values are preserved. All original
source/frame/clock/calibration sidecars remain unchanged externally. No
partial-observed input is promoted. Existing authored public receipt clocks are
validation metadata, not measured current Expo time; the public workload bypasses
the host's currentness gate and cannot qualify native capture or current display.
The independent host control separately checks that boundary.

Next executable work: complete the final stock-Go-compatible Metro/package checks
and preserve optional-worker absence handling. Keep the synchronous path held.
Then qualify the actual offscreen WebView lifecycle and recording-control
responsiveness on available native execution, without depending on a new phone
walk. Continue camera frontend/carry-heading qualification and public partial
support separately; this zero-public-pose workload does not solve tracking.
