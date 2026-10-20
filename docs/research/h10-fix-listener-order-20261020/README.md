# Authored fix dispatch ordering

Actual H10-D passes integration/responsiveness but has no plan registration.
The moving case has 19 tracking replies, including 14 confirmable replies during
fix-A. One authored DOM click produces zero Worker confirmation requests.

The instrumentation listener is registered inside the Worker constructor before
the controller assigns its message handler. Real Chromium runs the queued
microtask between these listeners. The controller has not yet cleared its pending
frame, so its confirmation guard refuses. This is a harness scheduling defect;
no production controller guard is weakened.

The harness now dispatches on a zero-delay task and rechecks the original
1,000ms source-age limit. The original 3,000ms arm timeout remains. Multiple
eligible replies cannot consume an arm twice; delayed/stale replies can still
fail. Only actual Worker confirmation requests/replies count as confirmation.

Four native Chromium controls use the actual old/new camera-input source and
actual input-ledger source. The Worker reply and point classifier are explicitly
scheduler-only stubs. Old source dispatches before the controller listener; new
source dispatches after it. Stale sources and expired arms refuse. This does not
qualify estimator output, real app registration, geometry, hardware or walking.

Command: Node22, heap256MiB, CPU2, outer35s/killtail10s; Chromium1217 from the
existing Playwright installation, four controls, exit0. `controls.cjs` records
source hashes and accepts WALKTHU_PLAYWRIGHT_MODULE/WALKTHU_CHROMIUM paths.
Baseline is Git ebd73b3c. Original independent listener-order probe repeated
three times with the same ordering. Source-only independent review agrees;
no estimator, clock, frame, motion, geometry or numerical gate changed.

Actual follow-up F captures one real Worker confirmation request/reply with
`fix-captured` and one anchor. Later fixes, registration and projection remain
unavailable. Moving timer1396.1ms fails original<1000ms; whole output accounting
also fails before a worker receipt. Separate posthoc source guards and restoration
pass, never repairing those failures. D/F delivered frame timing differs; they
are not a controlled same-input estimator comparison. DOM dispatch alone must
never be relabelled as alignment. Raw D ledgers are privately
retained with exact hashes; only safe aggregates appear in the sibling summary.
