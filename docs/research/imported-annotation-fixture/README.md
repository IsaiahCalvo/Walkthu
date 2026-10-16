# Imported annotation metadata fixture investigation

Source `0954e4d3` changes only the first `use-pdf-imported-annotations.test.tsx`
case. It calls the real hook's load function through `renderHook` and awaits its
actual promise in RTL `act`. All original assertions remain: one mapped result,
one metadata request, display intent and left20 at scale2. New assertions check
that simultaneous calls share the same promise and a settled repeat still uses
the cache. The product hook and other 12 cases are unchanged.

Root full v10 reported this case failed at 6288ms (file 8902ms). Its final error
trace was unavailable during this investigation, so timeout versus assertion is
unclassified. That original full failure remains retained; these local results
do not turn the old full run into a pass. No deterministic product race was
reproduced: the untouched 13-case file passed under its original limits.

A source-confirmed diagnostic run retained the original fixture and measured:

| Phase | Observed milliseconds in that one run |
| --- | ---: |
| Render | 183.801 |
| First accessible-role query | 1161.958 |
| Two clicks together | 16.424 |
| Wait for mapped state visibility | 737.458 |
| Final assertions | 2.746 |

The direct stdout marker and distinct test title confirm the instrumented source
ran. This identifies avoidable DOM-query/polling work in a metadata/cache hook
test. It does not establish the cause of the full 6288ms failure or a product
performance regression. The final fixture instead observes the actual async
contract directly; no button wiring in the synthetic harness is under test here.
The other 12 harness-based appearance/edit/lifecycle cases still exercise that UI.

Actual separate attempts, all with the unchanged 5s case/10s hook limits:

| Attempt | Result | Post-receipt wall / allowance |
| --- | --- | --- |
| Untouched file | 13/13 passed | 17.214920s / 180s |
| Console-marker profile | 1 passed,12 skipped; phase markers unavailable | 37.697243s / 120s |
| Direct stdout profile | 1 passed,12 skipped; source marker/timings captured | 17.845947s / 120s |
| Final changed file | 13/13 passed | 14.570856s / 180s |
| Final single-file ESLint | exit0 | 12.341645s / 90s |

The first console-profile command passed but did not capture its markers. No
phase attribution or source-resolution failure is inferred from that absence.
Both temporary source patches are retained, and neither instrumentation variant
is present in the final test. Each attempt's JSON/log records exact argv, CWD,
selected source hashes, bounds and final scoped cleanup. All selected hashes
stayed unchanged during execution; all own groups/children were absent at the
terminal observations. Final source Git blobs are in `results.json`.

This was a sparse isolated checkout from a621 using the active root dependency
symlinks as requested. Node22/Vitest4.1.10 ran one worker on CPU2 after Dense's
release, while root full v10 and other scheduled lanes shared the host. The
reported71ms final case is one test observation, not a controlled speedup or
product latency claim. No timeout was increased. No root/product edits, full
types/build/combined gate, browser, native acquisition or public data run occurred.
Root owns integration and the subsequent whole-application result.
