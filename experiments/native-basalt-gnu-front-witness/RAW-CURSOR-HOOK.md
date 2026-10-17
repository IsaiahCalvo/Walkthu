# Private post-seal raw cursor hook

`analysis-core.ts` exports `analyzeRecords(records, input)`. This is source-only
and has not yet been typechecked or executed. `records` is the actual saved
GNUv2 consumer protocol, not synthesized native events. Before invoking it,
the future bounded caller must independently verify the complete runtime
receipt/terminal/actual tool exit, actual executable and PID, full input/model
file pins, source closure and saved protocol hash. No GT argument exists.

The input's admission supplies actual process ID, file-image digest, actual
model bytes and declaration before the first frame. Creation responses come
from actual create/creation records. Expected target/capture/ordinal/gray hash
and consumed timestamp come from the already sealed601 case. A diagnostic
packet never supplies its own expected inputs or current frontend keys.

Every emission validates the separate prebackend witness, the unchanged raw
native proof cursor, exact target/first-later consumption and native monotone
receipt/emission clock. Explicit finite diagnostic poses require finite3/4
components. These checks do not establish physical accuracy or IMU/camera
hardware binding. The unchanged strict provider AND geometric model qualifier
is a separate causal cursor. It is invoked only through its first retirement;
later rows are retained as `policy:'retired'`, no candidate or policy revival.

Optional `input.onRawVerified(value)` receives a deep-copied/frozen object:

```ts
{
  index: number,
  diagnosticOutput: unknown, // actual current fully checked diagnostic output
  nativeContext: unknown,   // actual independently admitted preframe context
  registration: unknown,    // actual creation registration
  policyDecision: SavedDecision
}
```

The per-decision callback also receives a deep-frozen private copy before it can
be used for carry samples or normalization. A callback cannot mutate eligibility,
inject a candidate into a retired row or rewrite the internal policy decision.
The source has13 authored adapter controls in `analysis.test.ts`, including that
mutation fault, all601 accounting after retirement, false-close rejection, old
ABI rejection and independent model/PID/current-clock/gray/witness faults. They
are currently unrun and do not claim native/hardware measurements.

This callback is suitable for a PRIVATE normalization side channel. It is
called after current raw/witness checks and the same-frame policy decision.
For the seven-string metric scope, use actual admitted context fields
`source_clock`, `clock_epoch`, `frame_epoch`, `artifact_sha256`,
`calibration_sha256`, `config_sha256`, and
`processing_implementation_sha256` (the metric schema names the last one
`processing_sha256`). Do not substitute caller-provided scope or derive a
hardware/error claim from these software fields.

For policy normalization, a row with `policy:'retired'` maps to `retired`.
Otherwise `retireRequired:true` maps to `lost` even when the old strict result
itself was conditional and the geometric AND withdrew eligibility. Remaining
rows use the actual `strictState` (`waiting` or `conditional`). Preserve both
strict and model reasons; do not rewrite historical strict verdicts. Raw finite
post-loss positions are diagnostic only and never become AND candidates.

Initialization/solver-class interpretation belongs to the source-backed metric
adapter; this hook deliberately does not infer initialization from a finite
position. A normalized pose must remain null unless that adapter verifies its
own required source initialization/certificate/finite facts. The provided metric
parser can reject incomplete facts; the source cursor is not a hardware proof.

Callback outputs remain **partial until completion**. No completed601 seal may
be published until all601 proofs, actual native retirement, exact footer/EOF,
the caller's post-stream hash/source checks and owned cleanup succeed. Full
native retirement is checked by the complete raw cursor. It is never attributed
to an earlier-retired policy cursor. Failed partial rows must be retained and
marked incomplete; GT access remains forbidden until an independently checked
completion seal exists.

`analyzeRecords` also returns all601 decisions and carry samples (positions only
from actual AND-eligible candidates). Existing `.5/1m` authored two-fix readiness
tests can use those samples later; their logical query schedule is not a source
to host clock calibration or a measured physical walking claim. Short-prefix
runs return no full native retirement claim and never execute another estimator.
The fixed future prefixes remain `[1,8,32,128,300]`.
