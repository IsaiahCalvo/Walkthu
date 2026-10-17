# Streaming preauthority bootstrap — source only

This is a new, bounded bootstrap identity, not a change to the original sixteen-
frame bootstrap or its recorded negative replay. All 53 proposed authored methods
are unrun: 26 in the unchanged monotonic lineage utility plus 27 here. No camera,
public images, numerical module or application has executed in this stage.

`createStreamingMonocularBootstrap(options)` requires the original six owned
camera/source declarations plus the explicit stronger subset declaration
`featureLineageContract:'monotonic-mint/v1'`. Its new owner/policy/output protocols
identify that stronger behavior. Raw frames keep their original ordinal/v1
protocol, exact original request sequence/ID, source read ordinal, skipped count
and receipt bracket. No new request IDs, rebased owner or synthetic capture time
are produced. The original camera-model validation is unchanged: developer-
declared pinhole K, explicitly unmeasured zero distortion, unknown physical axes.
A future public DS-derived model requires its own reviewed provenance port.

`frame-owner.mjs` is a byte-reversible port of the original contract, with deltas
in `owner-port.json`. All model/frame/receipt/data validation runs before the
lineage utility's atomic mint commit. Its returned status must be `accepted`.
Only then does the chronological owner commit its watermark. Failure, close and
reentrancy are terminal; interrupted input cannot publish an inner proposal or
commit after close. The utility preserves genuine ID0, requires every newly
minted ID to exceed the previous high water, and permits existing alive IDs in
any array order. Empty input retires alive IDs without forgetting the high water.
This selects a declared Go monotonic-mint source subset; it does not attest an
allocator or preserve the old arbitrary-ID contract's behavior. Our frame
validator explicitly retains the original 31-bit ID bound; the utility's general
default is separately configurable and makes no inherent 31-bit source claim.

The bootstrap owns up to 64 actual eligible past frames from the last 64 accepted
source requests. On each accepted current frame, it deterministically selects
the oldest retained anchor with at least 24 genuinely common current IDs and
calls the unchanged `ordinal-monocular-vo-v2/initializer.mjs::solveTwoView` once.
All unmatched current inputs still advance the independent source watermark.
Anchors expire causally, without looking at future frames, labels or geometry.
Missing/insufficient geometry waits; a solver rejection remains a rejection;
an unexpected numerical error is terminal failed, never a positive or geometric
certificate. The pure solver, rank/parallax/cheirality/spread/planarity gates,
RANSAC iterations, and SVD arithmetic thresholds are unchanged.

There are at most 4096 accepted frames, 8192 received calls and 4095 solver calls
per owner, with one solver call per current frame. Waiting through a stationary
prefix is therefore longer than sixteen frames but is not infinite and is not
expressed as fabricated seconds or Hz. Source IDs, model, pixel transform, clocks
and requests cannot change during the lifetime. No retired-ID set accumulates:
the utility retains at most 80 active IDs and one monotonic high water.

A genuine accepted result emits exactly one local proposal object with the full
owned anchor and current frame, original geometry policy, actual points and
relative camera transform. It immediately completes/closes bootstrap and drops
the anchor window. Snapshots, repeated calls and close cannot reemit it or start
a new map. There is no seed/solver injection setter. The proposal remains unit-
baseline arbitrary camera geometry: it is not a tracking pose, consumed map,
metres, physical up, floor, walking heading, native/acquisition clock or hardware
qualification. `sourceCurrent` is populated only by the current accepted call;
`lastConsumedSource` is explicitly a held watermark. All raw capture timestamps
and native identities remain null.

A future tracker must run its own complete chronological source owner from the
same session start and consume this actual current internal proposal. It cannot
instantiate the old first-sequence-one bootstrap after the prefix, renumber
frames, accept a caller's verified seed or automatically reseed after a map is
lost. Existing public replay, PnP and default Go mounting remain unchanged.

Controls include eighty-frame stationary waiting then genuine motion, real
rolling anchor identities, ID0, churn beyond the old 1280-retired-ID capacity,
empty/retired identity refusal, skipped ordinal preservation, foreign current
context, prefix equality, one-only proposal, ownership mutation, reentrant input,
close-during-read and finite 4096-frame empty lifetime. Analytic receipt values
establish order only; they are not source camera times or an 8 Hz/100 ms model.
Execution needs a fresh root lease and owned full-import/source/tool plan.
