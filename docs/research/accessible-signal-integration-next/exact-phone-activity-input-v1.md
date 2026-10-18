# Preserve accessible acceleration source representation at the adapter boundary

The bounded implementation adds `PhoneLabAdapterResult.activityTimeBinInput`,
using a new leaf beside the existing indoor modules. The helper is actually
called by the real adapter for accepted native-clock acceleration. It exposes
the original native binary64 seconds and original g-vector directly to the
unchanged `IndoorActivityTimeBinCandidate`. The legacy `activityInput` and its
milliseconds remain unchanged. No provider, estimator threshold, browser/native
capture, UI, magnetic result or physical page state is modified.

The existing private cadence audit already qualified the conditional 20 Hz
source contract and preserved native/receipt/vector bits. Its adapter-to-cue
conversion was embedded in the audit harness. The shared adapter otherwise
offered only legacy `nativeSeconds * 1000` for activity: interpreting that
rounded binary64 millisecond value as the original source coordinate is wrong.
For example, supplied native `.3` seconds represents
5404319552844595 / 18014398509481984 source-seconds, whereas supplied binary64
`300` milliseconds represents exactly 3/10. These lie on different sides of the
declared exact bin edge. No new private trace access is needed to test this.

The helper retains the observation's existing clock ID/epoch and physical device
frame, with the caller's existing recording epoch as adapter epoch. It does not
invent native nanoseconds, a clock alias, session mapping, acquisition precision,
sensor independence or hardware attestation. Source-domain availability stays
null; receipt values never become acquisition time. It clones the original g
values rather than reversing an SI conversion, and does not alias mutable output
vectors or nested source clocks. All return branches initialize the new field to
null; only the existing conditional native-second acceleration branch populates
it. Missing/invalid clocks, foreign units/frames, mapped aliases and other sensors
stay unavailable to this acceleration interface.

The new field is a source contract candidate, not cadence qualification. A
consumer chooses the unchanged 20/50 Hz candidate explicitly; its existing
observed-cadence/gap and forty-bin gates decide whether a diagnostic can be
emitted. Low variation and periodic magnitude remain provisional labels; walking,
zero velocity, heading, scale, position, floor and native hardware authority stay
null. Camera qualification remains independently negative where recorded.

## Consumer distinction and authored checks

An unrelated gyro/magnetic/pressure callback also has a null acceleration input.
That null is not an acceleration gap. The tested consumer recipe is:

1. Invalid or globally out-of-order envelopes call the candidate's existing
   `resetExternal` contract.
2. `activityStatus.status === "not-applicable"` produces no acceleration query.
3. A present exact input calls `candidate.accept(input)`.
4. Relevant acceleration failure or missing native input calls `resetExternal`.

The mixed-sensor test runs the actual adapter with a valid gyro between every
acceleration, proves its complete cue sequence equals an acceleration-only
stream, then verifies a relevant acceleration error withdraws the old window.
This avoids converting every auxiliary callback into an activity reset.

Twelve authored integration cases are written but **UNRUN**. They cover direct
adapter-to-unchanged-candidate consumption at variable 20 Hz, separate 20/50 Hz
profiles, the exact `.3` source edge, original Double/g bits including negative
zero/subnormal time, receipt separation, explicit null failure/unrelated returns,
unit/platform/rollback refusals, mutation isolation, mixed-sensor reset handling,
past-prefix invariance, and inability to create engine pose/floor state. The old
phone adapter is saved as a pinned test-only baseline. A pre-transform loads that
literal old source only during RED; no tracked source is changed during a run.
Its exact missing `source_time` assertion must fail, followed by twelve GREEN
passes. No private samples or ground-truth labels are loaded by this check.

## Source freeze and proposed execution

Audit reference: canonical `82a8ddf78ce39f9e24dacb43cd9d4426d7d53abc`.
The reviewed existing adapter/candidate bytes are identical in this isolated
worktree's parent, so their unchanged dependencies were materialized from that
fixed commit without altering them. The new write set is only the helper, its
tests, minimal adapter wiring and these two evidence prefixes.

Source-only preparation froze 736 source/tool/package bodies, 186,819,702 B,
including the actual installed Node/Vite/Vitest/esbuild runtime dependency graph
selected for the node environment (46 packages). No package was installed.
The source freeze is `dfe1120b52f942b2b7d5edc9051abee77f2069ed3c5eff34324b0055b9ce77ef`.
Preparation peaked at 50,151,424 B, below the authorized 48 MiB source-only limit.
Unselected peers and OS/stdlib/DSO closure are not attested. The Node dependencies
are reached through one pinned isolated-worktree alias to the existing install.

`focused-disabled-plan-v1.json` leaves runtime disabled and other-growth unset.
The proposed focused RED/GREEN command uses one fork, no file parallelism, CPU 0,
combined owned RSS 384 MiB and a 60 s whole/50 s work bound. Node heaps are capped
at 128 MiB each; V8's virtual address cage is not a physical memory allowance.
Fresh memory accounting charges anon + shmem + kernel + dirty + writeback +
unevictable, own RSS, new output/cache 8 MiB, fresh concurrent growth and inside
reserve 1 GiB below strict 15 GiB, retaining raw memory.current/full stat. A new
external cache and output directory are required. Execution remains subject to
root admission; no tests/build/imports have yet run. Full shared tests/types/build
belong to the parent's final integration gate.

The other accessible paths were checked against current source rather than
researched again: native raw IMU already has a separately qualified capture/VIO
consumer; pressure reaches the core but unknown web/native mapping correctly
blocks a physical baseline; magnetic vectors remain candidates in their raw
journal; browser motion remains unqualified acquisition/frame diagnostics. None
of those restrictions is relaxed by this exact activity-input bridge.
