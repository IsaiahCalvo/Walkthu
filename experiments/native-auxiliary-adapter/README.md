# Native auxiliary candidates

This opt-in experiment converts the actual `IndoorCaptureController` validated
`NativeAuxiliaryBatch` into immutable journal observations and pressure events.
The pure adapter preserves the capture controller, core pressure model and tracking
policy. The separately implemented mobile/viewer integration installs its optional
processor port and a distinct auxiliary transport; see
`docs/research/native-auxiliary-adapter/integration-results.md`. The original24
adapter controls and scoped types passed; later integration evidence is recorded
there. No Android/device execution was performed for this integration.

`createNativeAuxiliaryAdapter(owner)` needs an independently admitted live native
session, registration epoch, viewer owner, and host/source clock scopes. Supply a
new monotone `NativeAuxiliaryReceipt` per validated batch. The adapter never learns
its current owner from the first incoming packet. `close()` permanently retires
that adapter; create another only after independently admitting a new session.

The output preserves original decimal nanoseconds (including values beyond safe
JavaScript integers), Android-device vector axes, per-registration IDs, global
observation ordinals, raw units/vectors, native receipt time, and reported loss
counters. Gaps in the shared ordinal do not imply dropped auxiliary samples.
Magnetic uT becomes T; pressure hPa becomes Pa. No heading, placement transform,
physical sensor independence, floor, world position, or measurement covariance is
created. Requested periods are not observed rates. Reported Android accuracy enums
are preserved without interpreting them as calibrated physical error.

Pressure events may enter the existing core as raw unmapped observations. They do
not create its relative-height baseline without a bounded clock mapping and an
explicit user location fix. A mapping requires an actual clock-read bracket in the
same host time basis plus explicit rate evidence. Missing rate evidence leaves
both mapped session time and mapping error null. Even a conditional API clock
mapping does not measure acquisition error. Its raw evidence remains in the output.

`createNativeAuxiliaryProcessorPort` is a synchronous optional sink boundary. It
contains its own sink errors, permanently retires only the optional adapter on an
exception or async sink, and never issues native ACKs or invokes the VIO backend.
The existing controller performs the independent auxiliary ACK after return. An ACK
therefore does not prove a durable journal append or backend consumption.

All 24 authored tests and scoped types **PASS** on Node22. The initial22/24 fixture failure and later type-narrowing failure are retained in results; three attempts consumed88.628s of the original120s bound, all groups absent and fresh OOM delta0. They include calls through the real
controller validator, unit/clock/owner failures, immutable raw provenance,
privacy/accessor rejection, whole-batch atomicity, optional sink failure isolation,
and existing core pressure baseline behavior. Fixtures are authored DTOs, not
Android device measurements.

With the existing dependencies
linked into this isolated checkout, the fixed commands from its root are:

```
node node_modules/vitest/vitest.mjs run --config experiments/native-auxiliary-adapter/vitest.config.mts --reporter=json --outputFile=EXTERNAL/vitest.json
node node_modules/typescript/bin/tsc --project experiments/native-auxiliary-adapter/tsconfig.json
```

Use an owned subreaper/process cleanup helper, a finite 120-second combined bound,
and external logs/receipt. The type target is ES2020 to check the actual existing
mobile controller (which contains bigint literals); this is not a new public shared
barrel export. No dependency installation, device/API build, browser, private trace,
or public numerical replay is needed for these checks.
