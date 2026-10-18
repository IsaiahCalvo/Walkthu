# Exact next task: immutable streaming resource policy

Design only, based on source at canonical `2a70fb373b505cd7fd9a632fdac3f9e7bf51c04a`. No product/test changes or runtime commands are authorized by this note. Complete H9 qualification before selecting this implementation as a new source candidate. The existing4096 cliff is an engineering limit, not a hardware blocker. No30-minute reliability or usability claim follows from changing it.

## API and validated values

Add `experiments/ordinal-monocular-streaming-bootstrap/resource-policy.mjs` (MIT, alongside the existing retained license). Export:

```js
export const LEGACY_STREAMING_RESOURCES = Object.freeze({
  protocol: 'walkthu-streaming-resource-policy/v1',
  maxAcceptedFrames: 4096,
  maxReceivedCalls: 8192,
  maxSuccessfulFixEvents: 4096,
});
export function ownStreamingResourcePolicy(value = LEGACY_STREAMING_RESOURCES) { /* strict copy */ }
```

The resolver accepts only a plain data record with exactly these4 own data properties, no symbols/accessors/unknown fields. Validate exact protocol, safe integer accepted1..1,000,000, safe integer calls accepted..2,000,000, safe integer successful-fix capacity1..min(4096,accepted). Return an independently owned frozen copy; never freeze or retain caller memory. Reject explicitnull. Do not add geometry, timing, anchor-window or source-epoch knobs. In-module references to the resolved snapshot must be immutable. Optional diagnostic exposure is additive and explicitly labels count/resource authority.

Preserve exact existing options-record contracts by adding an optional **second argument**, rather than adding a field to the strict `options` object:

```js
createStreamingFrameOwner(options, resources)
createStreamingMonocularBootstrap(options, resources)
createStreamingCameraTracker(options, resources)
createPlanTrackingSession(options, resources)
```

Private tracker factory becomes `createTracker(options, provide = null, resources)`. The public plain tracker calls `createTracker(options, null, resources)`; do not accidentally interpret the policy as an optional recovery-capability callback. Resolve once at each public boundary before constructing mutable owners; forward the same effective values through plan→tracker→bootstrap→owner and tracker's independent all-frame owner. Frame owner forwards `maxAcceptedFrames` to lineage as `maxFrames`. The lineage's existing validated bound already permits1,000,000; its alive/high-water rules need no change. Revalidating/copying at public inner boundaries is acceptable and cheap; no constructor can silently drop a selected policy.

Replace only lifetime/call guards: owner's4096 guard, bootstrap accepted/received guards, tracker accepted/received guards. Keep exported legacy policies describing their default values. Do not replace global policy references to anchor/window/solver/geometry with caller values. In particular, retain bootstrap64-frame anchor window,64 retained frames,4095 solver attempts,1 solver/current; tracker80 map/80 pending features; ordinal/read/skipped maximum1,000,000; IDs2,147,483,647; every clock/lineage/geometry/future-view rule. The independent bootstrap search budget can still fail before the longer session completes. No automatic restart on that failure is introduced.

## Browser selection and duration limit

Only `browser-gauge/runtime.mjs` selects the longer profile. Import the derived resolver (not the original experiment path), construct an immutable local policy with accepted1,000,000/calls2,000,000/fix capacity4096, and pass it as the second argument to both persistent ingress and initial/fresh plans. Keep it outside the strict camera construction object. `restartMap()` must reuse that same frozen policy and current explicit physical-level selection without changing original raw source ordinals, clocks, epochs or ingress watermarks.

The camera requests `frameRate:{ideal:15,max:15}` in `browser-camera-frames.ts`. That is a device request, not an independently validated source/delivery-rate ceiling: the runtime accepts independently monotonic callbacks; animation fallback and injected browser environments have no wall-clock rate guard. Therefore65536 is not selected based on an assumed12/15Hz rate. The conservative1,000,000 profile stays within the existing ordinal/lineage ceiling, but still proves only finite count capacity. Raw callback ordinal advances even for undelivered frames; sufficiently many dropped callbacks can reach the ordinal ceiling before the accepted-read capacity. No epoch rebasing or rate/clock fabrication can extend it. Actual30-minute/two-correction qualification remains a later measured gate.

## Explicit replay-memory bound

Both plan session and browser runtime already have a successful-fix-ID Set. Add a size guard based on the immutable policy before a new successful fix can mutate anchors/registration or be appended. Keep existing duplicate detection ahead of the capacity guard so a replay remains identifiable at capacity. Validate IDs/page/ticket under existing contracts; invalid inputs never occupy capacity. The kernel returns an explicit `fix-event-capacity-exhausted` action reason; the wrapper returns a distinct browser capacity status with no new confirmation/fix authority. One-shot wrapper latest-ticket consumption stays unchanged. Never evict, clear on explicit registration reset, clear on physical-level change, clear global IDs on map recovery, or use a probabilistic replay filter. Runtime global capacity can exhaust before a fresh plan's local capacity; this is intentional whole-capture protection. Existing registration remains subject to its normal validity checks; capacity rejection cannot invent a new fix or registration.

This yields at most4096 retained bounded strings in each Set, with plan-session fix IDs already limited to256 characters. It is a structural bound, not a byte-exact heap forecast. Small custom policy capacities enable exact boundary tests without admitting thousands of annotations. Raising the accepted-frame limit does not raise retained fix-ID memory. A monotonic fix-sequence protocol would be a separate future change, not part of this task.

## Source-generation sequence

1. In an isolated source worktree, implement the new original module and the4 original constructors/call chains, their focused tests and wrapper selection/cap. Commit original source with `[skip ci]`; record that exact source commit.
2. Set `BASE` in `apps/web/src/components/viewer/indoor-tracking/browser-gauge/derive-kernel.py` to that exact committed source SHA. Its `git show BASE:experiments/...` input must include the new module/imports; uncommitted source is not generator input.
3. From repository root execute the existing generator command, under a separately admitted bounded plan:

   `python3 -B apps/web/src/components/viewer/indoor-tracking/browser-gauge/derive-kernel.py`

4. The current generator recursively follows relative imports from plan session and materializes the new policy module automatically. It updates derived kernel bodies, `kernel/sources.json`, `processing-id.mjs` and complete `license-notices.mjs`. `BROWSER_KERNEL_SHA256` remains SHA256 of exact manifest bytes, not a claimed hardware/capture attestation. Retain the two declared protocol/receipt substitutions and exact external-vendor reuse; review every generated difference. No new vendor bytes or license replacement is needed.
5. Verify exact inverse/provenance and guarded derived/original fixture behavior on the new committed source. The new base and resource-policy scope must be recorded truthfully. `numericalChanges:false` can describe unchanged pure geometry, but add explicit resource-policy-change metadata/scope so it cannot imply identical resource limits or full runtime identity. Commit generated artifacts and evidence separately, with `[skip ci]`.

## Exact falsifiers and bounded check order

- **Resolver/default API:** omitted argument and explicit legacy policy have identical outputs and terminal boundaries; unknown/symbol/accessor/missing field, null, noninteger/out-of-range values, call cap below accepted and fix capacity above accepted reject before source admission. Mutating caller policy after construction cannot change any nested owner or later recovery.
- **Prefix equivalence:** feed the exact same authored accepted/failed geometry prefix to legacy and longer policies. Compare all source/current identifiers, seed, PnP counts/results, anchors, registration/projection and all qualification flags through the original boundary, excluding only explicit resource diagnostics. The first policy-dependent difference is resource exhaustion, never geometric acceptance. Pin the authored inputs; never fit to ground truth or update a threshold.
- **Small exact bounds:** configuredN owner/tracker/lineage acceptN, then rejectN+1 with exact original failure domain; received-call cap terminally stops direct repeated calls. Bootstrap anchor eviction/window and4095 solver cap remain unchanged regardless of longer resource policy. Confirm each nested owner reports/uses the selected accepted limit; a forgotten inner4096 is a regression.
- **Real owner beyond4096:** at least4097 chronological valid reads with continued IDs; exact skipped raw ordinals and receipt/source epochs persist. After the old boundary independently inject retired-ID resurrection, receipt rollback, duplicate/backward ordinal, processing/model/context conflict; each must remain terminal. Inspect bounded alive≤80/high-water counters rather than accumulating every returned snapshot in the test harness.
- **Real numerics beyond4096:** public tracker consumes pinned actual two-view/PnP geometry (not a mocked solver), then at least4097 numerical deliveries in the same map. Assert actual successfulPnPFrames/actualPnPCalls beyond4096, sourceCurrent endpoint and stable valid gauge; no acceptance based on repeated status-only/empty reads. Exact tiny motion must stay above existing numerical degeneracy constraints; use already qualified authored geometry, not threshold tuning. Because4097 real PnP calls may exceed the ordinary small-test lease, forecast/admit a distinct bounded replay envelope; never pretend a fast owner loop establishes numerical endurance.
- **Runtime recovery and replay:** after the old boundary, genuine losses/reseeds require fresh geometry/current PnP/3 fixes, numerical map names stay distinct, raw ingress history survives, and every old ticket/fix ID rejects. Change physical level/null while restartPending and recover twice. Small fix capacity survives registration reset/level change/recovery, rejects new IDs distinctly at cap, and never increases Set size or creates authority.
- **Later actual usability:** source/owner/numerical count checks alone do not complete30 minutes. Only a separately admitted existing-browser/public/private replay can record actual elapsed time, accepted/dropped/raw callback counts, two genuine corrections, resource bounds and evidence limits. No new phone walk, paid service, customer upload or H9 fixture/rate retuning.
